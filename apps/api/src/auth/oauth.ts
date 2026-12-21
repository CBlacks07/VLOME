/**
 * Connexion par Google ou Discord. Actif seulement si les identifiants de l'application sont renseignés chez
 * l'hébergeur (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET, DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET) et si JWT_SECRET
 * est défini : les jetons de passage sont signés avec un secret dérivé, pour ne jamais valoir un jeton de session.
 */
export type Provider = 'google' | 'discord';

export interface ExternalProfile { providerId: string; email: string; firstName: string; lastName: string; pseudo: string }

const CONFIG = {
  google: { authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', me: 'https://openidconnect.googleapis.com/v1/userinfo', scope: 'openid email profile' },
  discord: { authorize: 'https://discord.com/oauth2/authorize', token: 'https://discord.com/api/oauth2/token', me: 'https://discord.com/api/users/@me', scope: 'identify email' },
} as const;

const credentials = (p: Provider) => ({
  id: process.env[`${p.toUpperCase()}_CLIENT_ID`]?.trim() || '',
  secret: process.env[`${p.toUpperCase()}_CLIENT_SECRET`]?.trim() || '',
});

export const isProvider = (p: string): p is Provider => p === 'google' || p === 'discord';
export function oauthSecret(): string | null {
  const s = process.env.JWT_SECRET?.trim();
  return s && s !== 'dev-only-change-me' ? `${s}:oauth` : null;
}
export function providerEnabled(p: Provider): boolean {
  const c = credentials(p);
  return !!(c.id && c.secret && oauthSecret());
}

export const redirectUri = (p: Provider) =>
  `${(process.env.API_PUBLIC_URL?.trim() || 'https://api.miabe-esport.community').replace(/\/$/, '')}/api/auth/oauth/${p}/callback`;

export function authorizeUrl(p: Provider, state: string): string {
  const q = new URLSearchParams({ client_id: credentials(p).id, redirect_uri: redirectUri(p), response_type: 'code', scope: CONFIG[p].scope, state });
  return `${CONFIG[p].authorize}?${q}`;
}

/** Profil renvoyé par le fournisseur ; refusé si l'adresse e-mail n'est pas vérifiée chez lui. */
export function readProfile(p: Provider, data: Record<string, unknown>): ExternalProfile | null {
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const verified = p === 'google' ? data.email_verified === true : data.verified === true;
  const providerId = str(p === 'google' ? data.sub : data.id), email = str(data.email).toLowerCase();
  if (!verified || !providerId || !email) return null;
  if (p === 'google') return { providerId, email, firstName: str(data.given_name), lastName: str(data.family_name), pseudo: '' };
  return { providerId, email, firstName: '', lastName: '', pseudo: str(data.global_name) || str(data.username) };
}

export async function fetchProfile(p: Provider, code: string): Promise<ExternalProfile | null> {
  const c = credentials(p);
  const res = await fetch(CONFIG[p].token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, grant_type: 'authorization_code', code, redirect_uri: redirectUri(p) }),
  });
  const token = (await res.json().catch(() => null)) as { access_token?: string } | null;
  if (!res.ok || !token?.access_token) return null;
  const me = await fetch(CONFIG[p].me, { headers: { Authorization: `Bearer ${token.access_token}` } });
  if (!me.ok) return null;
  return readProfile(p, (await me.json()) as Record<string, unknown>);
}
