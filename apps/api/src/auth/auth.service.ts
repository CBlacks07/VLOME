import { cleanDisciplines } from '../associations/disciplines';
import { parseBirthDate, parsePhone } from './profile-fields';
import { authorizeUrl, fetchProfile, oauthSecret, Provider, providerEnabled } from './oauth';
import { BadRequestException, ConflictException, Injectable, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { MailService, escapeHtml } from '../mail/mail.service';
import { uniqueClubSlug } from '../common/slug';
import { MembershipService } from '../associations/membership.service';

interface UserRow { id: string; email: string; displayName: string; role: string; passwordHash: string; organizerStatus?: string; clubStatus?: string; clubRequested?: string | null; clubBlocking?: boolean; avatarUrl?: string | null; }

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'miabeapeto@miabe-esport.community';
// Sans ADMIN_PASSWORD fourni, mot de passe aléatoire affiché une seule fois au démarrage : un mot
// de passe par défaut écrit en clair dans le dépôt ouvre l'administration à quiconque le connaît.
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || randomBytes(9).toString('base64url');

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(private prisma: PrismaService, private jwt: JwtService, private mail: MailService, private membership: MembershipService) {}

  /** Crée un compte ADMIN par défaut au démarrage s'il n'en existe aucun. */
  async onModuleInit() {
    const admin = await this.prisma.user.findFirst({ where: { role: 'ADMIN' } });
    if (admin) return;
    const email = ADMIN_EMAIL.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) return;
    const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await this.prisma.user.create({ data: { email, passwordHash, displayName: 'Admin Miabe', role: 'ADMIN' } });
    console.log(`[Miabe] Compte ADMIN créé -> ${email} / ${ADMIN_PASSWORD} (à changer)`);
  }

  private sign(u: UserRow) {
    return this.jwt.sign({ sub: u.id, email: u.email, role: u.role });
  }
  private safe(u: UserRow) {
    return { id: u.id, email: u.email, displayName: u.displayName, role: u.role, organizerStatus: u.organizerStatus, clubStatus: u.clubStatus, clubRequested: u.clubRequested ?? null, clubBlocking: !!u.clubBlocking, avatarUrl: u.avatarUrl ?? null };
  }

  async register(dto: { disciplines?: string[]; birthDate?: string; gender?: string; country?: string; district?: string; firstName?: string; lastName?: string; oauthTicket?: string; email?: string; password?: string; displayName?: string; role?: string; city?: string; favoriteGame?: string; phone?: string; clubId?: string; associationName?: string; website?: string; description?: string; organizerNote?: string }) {
    const external = dto.oauthTicket ? this.readTicket(dto.oauthTicket, 'signup') : null;
    const email = external ? external.email! : (dto.email || '').trim().toLowerCase();
    // Sans mot de passe saisi (inscription Google / Discord) : une valeur aléatoire ; « Mot de passe oublié » permet d'en choisir un.
    const password = external && !dto.password ? randomBytes(32).toString('base64url') : dto.password || '';
    if (!email || password.length < 6) {
      throw new BadRequestException('Email et mot de passe (au moins 6 caractères) requis.');
    }
    const identity = { firstName: (dto.firstName || '').trim(), lastName: (dto.lastName || '').trim() };
    if (!identity.firstName || !identity.lastName) throw new BadRequestException('Indique ton prénom et ton nom.');
    const phone = parsePhone(dto.phone);
    const details = {
      birthDate: parseBirthDate(dto.birthDate), gender: dto.gender || null,
      country: (dto.country || '').trim() || null, district: (dto.district || '').trim() || null,
    };
    const linked = external ? { [`${external.p}Id`]: external.pid } : {};
    const exists = await this.prisma.user.findUnique({ where: { email } });
    if (exists) throw new ConflictException('Cet email est déjà utilisé.');
    const passwordHash = await bcrypt.hash(password, 10);
    const role = dto.role === 'ORGANIZER' ? 'ORGANIZER' : dto.role === 'ASSOCIATION' ? 'ASSOCIATION' : 'PLAYER'; // ADMIN jamais auto-attribué
    // Compte association : il pilote un club (créé ici, en attente de validation par l'équipe Miabe).
    if (role === 'ASSOCIATION') return this.registerAssociation({ ...dto, phone }, email, passwordHash, { ...identity, ...details, ...linked });
    // Joueur : le club se CHOISIT dans la liste des clubs validés ; c'est l'association du club qui valide l'adhésion.
    const chosenClub = role === 'PLAYER' && dto.clubId ? await this.prisma.club.findFirst({ where: { id: dto.clubId, status: 'APPROVED', ownerId: { not: null } }, select: { id: true, name: true } }) : null;
    if (role === 'PLAYER' && dto.clubId && !chosenClub) throw new BadRequestException('Club introuvable : choisis un club de la liste.');
    const u = await this.prisma.user.create({
      data: {
        email, passwordHash, displayName: (dto.displayName || '').trim() || email.split('@')[0], role, ...identity, ...details, ...linked,
        city: (dto.city || '').trim() || null,
        favoriteGame: (dto.favoriteGame || '').trim() || null,
        phone,
        // Un compte ORGANIZER doit être validé par l'admin avant de pouvoir créer un tournoi
        // (voir TournamentsService.create) — la demande peut être accompagnée d'une note.
        ...(role === 'ORGANIZER' ? { organizerStatus: 'PENDING', organizerNote: (dto.organizerNote || '').trim() || null } : {}),
      },
    });
    if (role === 'PLAYER') await this.joinRoster(u.id, u.displayName, u.city, chosenClub?.id);
    await this.sendWelcome(u, role, chosenClub);
    return { token: this.sign(u), user: this.safe(u) };
  }

  /** Inscription d'une association : compte ASSOCIATION + son club en attente de validation par l'équipe Miabe. */
  private async registerAssociation(dto: { disciplines?: string[]; displayName?: string; city?: string; phone?: string; associationName?: string; website?: string; description?: string }, email: string, passwordHash: string, extra: Record<string, unknown>) {
    const name = (dto.associationName || '').trim();
    if (name.length < 2) throw new BadRequestException("Indique le nom de l'association.");
    const website = (dto.website || '').trim();
    if (website && !/^https?:\/\//i.test(website)) throw new BadRequestException('Le site web doit commencer par http:// ou https://');
    if (await this.prisma.club.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } })) {
      throw new ConflictException('Une association porte déjà ce nom. Si c\'est la tienne, contacte l\'équipe Miabe.');
    }
    const slug = await uniqueClubSlug(this.prisma, name);
    const u = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email, passwordHash, ...extra, displayName: (dto.displayName || '').trim() || name, role: 'ASSOCIATION', city: (dto.city || '').trim() || null, phone: (dto.phone || '').trim() || null },
      });
      await tx.club.create({
        data: { name, slug, status: 'PENDING', disciplines: cleanDisciplines(dto.disciplines), city: (dto.city || '').trim() || null, website: website || null, description: (dto.description || '').trim() || null, contactEmail: email, ownerId: user.id },
      });
      return user;
    });
    await this.sendWelcome(u, 'ASSOCIATION', null, name);
    return { token: this.sign(u), user: this.safe(u) };
  }

  /** E-mails automatiques de l'inscription : accusé de réception au nouvel inscrit, et prévenance de ceux qui ont une décision à prendre
   *  (équipe Miabe pour un organisateur/une association, association pour un joueur qui demande son club). Best-effort : jamais bloquant. */
  private async sendWelcome(u: { email: string; displayName: string }, role: string, chosenClub: { id: string; name: string } | null, associationName?: string) {
    const name = escapeHtml(u.displayName);
    try {
      if (role === 'ORGANIZER') {
        await this.mail.send(u.email, 'Ta demande d\'organisateur est bien reçue — Miabe Esport', this.mail.layout('Demande reçue',
          `<p>Bonjour ${name},</p><p>Ton compte est créé. Pour créer des tournois, il doit d'abord être <b>validé par l'équipe Miabe</b> : nous examinons ta demande et tu reçois un e-mail dès qu'elle est traitée. En attendant, tu peux utiliser tout le site comme un joueur.</p>`));
        await this.mail.notifyTeam(`Nouvelle demande d'organisateur : ${u.displayName}`, 'Demande d\'organisateur à valider', `<p><b>${name}</b> (${escapeHtml(u.email)}) demande à devenir organisateur.</p>`, { label: 'Ouvrir l\'administration', url: `${this.mail.siteUrl}/#profil/organisateurs` });
      } else if (role === 'ASSOCIATION') {
        await this.mail.send(u.email, 'Ton association est bien reçue — Miabe Esport', this.mail.layout('Demande reçue',
          `<p>Bonjour ${name},</p><p>Le compte de l'association <b>${escapeHtml(associationName)}</b> est créé. L'équipe Miabe l'examine avant de l'intégrer à la liste des clubs : tu reçois un e-mail dès que c'est fait, et tu pourras alors valider l'adhésion de tes joueurs et afficher tes tournois sur ton site.</p>`));
        await this.mail.notifyTeam(`Nouvelle association à intégrer : ${associationName}`, 'Association à intégrer', `<p>L'association <b>${escapeHtml(associationName)}</b> (${escapeHtml(u.email)}) demande à être intégrée.</p>`, { label: 'Ouvrir l\'administration', url: `${this.mail.siteUrl}/#profil/clubs` });
      } else {
        await this.mail.send(u.email, 'Bienvenue sur Miabe Esport', this.mail.layout('Bienvenue sur Miabe Esport',
          `<p>Bonjour ${name},</p><p>Ton compte est créé : tu peux t'inscrire aux tournois, suivre tes matchs en direct, grimper dans les classements et commander à la boutique.</p>${chosenClub ? `<p>Ta demande pour rejoindre <b>${escapeHtml(chosenClub.name)}</b> a été transmise à l'association : le club apparaîtra sur ta fiche dès qu'elle l'aura acceptée.</p>` : ''}`,
          { label: 'Voir les tournois', url: `${this.mail.siteUrl}/#tournois` }));
      }
    } catch { /* best-effort */ }
  }

  /** Fiche « base de joueurs » du nouveau compte Joueur, puis demande d'adhésion au club choisi. Best-effort : ne doit
   *  jamais faire échouer l'inscription. */
  private async joinRoster(userId: string, name: string, city: string | null, clubId?: string) {
    try {
      await this.membership.linkNewAccount(userId, name, city);
      if (clubId) await this.membership.request(userId, clubId);
    } catch (e) {
      console.error('[Miabe] Liaison base de joueurs impossible (inscription non bloquée) :', e);
    }
  }

  /* ---------- Mot de passe oublié ---------- */

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  /**
   * Envoie un lien de réinitialisation. Répond TOUJOURS la même chose, que l'adresse existe ou non :
   * une réponse différenciée permettrait à un tiers de savoir qui est inscrit sur la plateforme.
   */
  async forgotPassword(email: string) {
    const normalized = (email || '').trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email: normalized } });
    if (user) {
      // Les demandes précédentes encore valides sont invalidées : un seul lien actif à la fois.
      await this.prisma.passwordReset.updateMany({
        where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() },
      });
      const token = randomBytes(32).toString('base64url');
      await this.prisma.passwordReset.create({
        data: {
          userId: user.id,
          tokenHash: this.hashToken(token),
          expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 heure
        },
      });
      const url = `${this.mail.siteUrl}/#reset=${token}`;
      await this.mail.send(
        user.email,
        'Réinitialise ton mot de passe — Miabe Esport',
        this.mail.layout(
          'Réinitialisation de ton mot de passe',
          `<p>Bonjour ${escapeHtml(user.displayName)},</p>
           <p>Tu as demandé à réinitialiser le mot de passe de ton compte Miabe Esport. Ce lien est valable <b>une heure</b> et ne peut servir qu'une fois.</p>
           <p>Si tu n'es pas à l'origine de cette demande, ignore simplement ce message : ton mot de passe reste inchangé.</p>`,
          { label: 'Choisir un nouveau mot de passe', url },
        ),
      );
    }
    return { sent: true };
  }

  /** Consomme un jeton valide et remplace le mot de passe. */
  async resetPassword(token: string, password: string) {
    const row = await this.prisma.passwordReset.findUnique({
      where: { tokenHash: this.hashToken(token) },
      include: { user: true },
    });
    if (!row || row.usedAt || row.expiresAt < new Date()) {
      throw new BadRequestException('Ce lien de réinitialisation est invalide ou a expiré. Refais une demande.');
    }
    const passwordHash = await bcrypt.hash(password, 10);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: row.userId }, data: { passwordHash } }),
      this.prisma.passwordReset.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    ]);
    // Connexion immédiate : l'utilisateur vient de prouver qu'il contrôle l'adresse e-mail.
    return { token: this.sign(row.user), user: this.safe(row.user) };
  }

  async login(dto: { email?: string; password?: string; linkTicket?: string }) {
    const id = (dto.email || '').trim();
    const password = dto.password || '';
    let u: Awaited<ReturnType<typeof this.prisma.user.findUnique>> = null;
    if (id.includes('@')) {
      const byMail = await this.prisma.user.findUnique({ where: { email: id.toLowerCase() } });
      if (byMail && (await bcrypt.compare(password, byMail.passwordHash))) u = byMail;
    }
    if (!u) {
      // Pseudo : le nom affiché n'est pas unique, on retient le compte dont le mot de passe correspond
      // (plafonné pour ne pas transformer la route en boucle de hachages).
      const candidates = await this.prisma.user.findMany({ where: { displayName: { equals: id, mode: 'insensitive' } }, take: 5 });
      for (const c of candidates) {
        if (await bcrypt.compare(password, c.passwordHash)) { u = c; break; }
      }
    }
    if (!u) throw new UnauthorizedException('Identifiants invalides.');
    // Rattachement demandé après une tentative par Google / Discord : seulement si l'adresse est bien celle du compte.
    if (dto.linkTicket) {
      const t = this.readTicket(dto.linkTicket, 'link');
      if (t.email === u.email) await this.prisma.user.update({ where: { id: u.id }, data: { [`${t.p}Id`]: t.pid } });
    }
    return { token: this.sign(u), user: this.safe(u) };
  }

  /* ---------- Google / Discord ---------- */

  private ticket(payload: object, expiresIn: '2m' | '10m' | '15m' | '30m') {
    return this.jwt.sign(payload, { secret: oauthSecret()!, expiresIn });
  }

  private readTicket(token: string, kind: 'state' | 'login' | 'link' | 'signup') {
    const secret = oauthSecret();
    try {
      const t = this.jwt.verify<{ kind: string; p: Provider; pid?: string; email?: string; sub?: string; n?: string }>(token, { secret: secret || 'indisponible' });
      if (!secret || t.kind !== kind) throw new Error('kind');
      return t;
    } catch {
      throw new BadRequestException('Cette demande a expiré : recommence avec le bouton Google ou Discord.');
    }
  }

  oauthProviders() {
    return { google: providerEnabled('google'), discord: providerEnabled('discord') };
  }

  /** Départ vers le fournisseur : `nonce` est aussi posé en cookie, pour n'accepter le retour que sur le même navigateur. */
  oauthStart(provider: Provider) {
    const nonce = randomBytes(16).toString('base64url');
    return { nonce, url: authorizeUrl(provider, this.ticket({ kind: 'state', p: provider, n: nonce }, '10m')) };
  }

  /** Retour du fournisseur : connexion, rattachement à confirmer par mot de passe, ou inscription à compléter. */
  async oauthReturn(provider: Provider, code: string, state: string, nonce: string): Promise<string> {
    const s = this.readTicket(state, 'state');
    if (s.p !== provider || !nonce || s.n !== nonce) throw new BadRequestException('Retour de connexion non reconnu.');
    const profile = await fetchProfile(provider, code);
    if (!profile) throw new BadRequestException("Adresse e-mail non vérifiée ou accès refusé.");
    const site = this.mail.siteUrl;
    const known = await this.prisma.user.findFirst({ where: { [`${provider}Id`]: profile.providerId }, select: { id: true } });
    if (known) return `${site}/#oauth=${this.ticket({ kind: 'login', p: provider, sub: known.id }, '2m')}`;
    const base = { p: provider, pid: profile.providerId, email: profile.email };
    const sameEmail = await this.prisma.user.findUnique({ where: { email: profile.email }, select: { id: true } });
    if (sameEmail) return `${site}/#oauthlink=${this.ticket({ kind: 'link', ...base }, '15m')}`;
    return `${site}/#oauthnew=${this.ticket({ kind: 'signup', ...base, firstName: profile.firstName, lastName: profile.lastName, pseudo: profile.pseudo }, '30m')}`;
  }

  async oauthSession(token: string) {
    const t = this.readTicket(token, 'login');
    const u = await this.prisma.user.findUnique({ where: { id: t.sub! } });
    if (!u) throw new UnauthorizedException('Compte introuvable.');
    return { token: this.sign(u), user: this.safe(u) };
  }
}
