/* =========================================================
   @vlome/engine — Moteur de tournoi Survival Challonge (TS)
   Logique pure, sans dépendance : réutilisable web + API.
   Portage TypeScript du moteur éprouvé de Survival Challonge.
   ========================================================= */

export interface Player { id: string; name: string; club: string; }

export interface Scoring {
  survWin: number;      // victoire en poule Survival
  loserWin: number;     // victoire en poule des perdants (repêchage)
  poolFinalWin: number; // victoire en finale de poule
  finalsWin: number;    // victoire en phase finale
  championBonus: number;// bonus champion du tournoi
  streakBonus: number;  // bonus "striker" — série de streakLength victoires d'affilée dans une poule
}

export const BYE = '__bye__';
/** Longueur de série qui déclenche le bonus striker : 3 OU 5 victoires d'affilée, au choix de
 * l'organisateur à la création (pas les deux en même temps sur un même tournoi) — voir Tournament.streakLength. */
export type StreakLength = 3 | 5;
export const DEFAULT_STREAK_LENGTH: StreakLength = 5;

export interface BracketMatch { id: string; a: string | null; b: string | null; winner: string | null; bye: boolean; sa?: number; sb?: number; sets?: SetScore[]; leg?: number;
  /** Journée (format Ligue, Tournament.leagueRounds) : numéro de ronde selon la méthode du cercle,
   *  distinct de `leg` (aller/retour d'un Round Robin complet) — voir buildRoundRobin/roundRobinSchedule. */
  round?: number; }
export interface Bracket {
  rounds: BracketMatch[][];
  /** Petite finale (3e place), entre les deux perdants de demi-finale — seulement s'il existe une
   *  vraie demi-finale (4 participants ou plus dans l'arbre). null tant qu'elle n'est pas jouable,
   *  et pour les arbres trop petits pour en avoir une (2-3 participants). */
  thirdPlace: BracketMatch | null;
  /** Matchs de classement : jusqu'à quelle place on départage les éliminés (8 ou 16) — absent : 3e place seulement. */
  maxPlace?: number;
  /** Place jouée par le vainqueur de cet arbre (1 pour l'arbre principal, 5, 9 ou 13 pour un arbre de classement). */
  basePlace?: number;
  /** Arbres de classement, créés quand un tour est entièrement joué : ses perdants s'y affrontent. */
  subs?: { round: number; bracket: Bracket }[];
}

export type PoolPhase = 'pending' | 'survival' | 'losers' | 'poolFinal' | 'double' | 'single' | 'roundrobin' | 'done';
/**
 * Mode de déroulement de chaque poule (phase 1 du format Survival) :
 * - survival (par défaut, historique) : le vainqueur reste sur le terrain et enchaîne les challengers,
 *   perdants repêchés dans un mini-bracket, finale de poule entre le survivant et le rescapé du repêchage.
 * - double : la poule est jouée comme un mini-bracket à double élimination (mêmes primitives que la
 *   phase finale). Les rencontres du bracket vainqueurs comptent comme `survWin`, celles du bracket
 *   perdants comme `loserWin`, la grande finale de poule (+ reset éventuel) comme `poolFinalWin` —
 *   réutilise le barème existant sans nouveau champ.
 */
/** Mode de jeu à l'intérieur d'une poule. 'roundrobin' (chacun affronte tous les autres de sa
 * poule) est la phase de groupes classique, ouverte à tous les formats à phase finale ;
 * 'survival' et 'double' restent les deux modes historiques du format Survival. */
/** Mode de poule. Hors Survival : 'roundrobin', ou le bracket du format principal — 'double' (chaque poule est un
 *  mini-bracket double élimination) / 'single' (chaque poule est un mini-bracket à élimination directe). */
export type PoolFormat = 'survival' | 'double' | 'single' | 'roundrobin';

export const DEFAULT_QUALIFY_PER_POOL = 2;
/** Borne le nombre de qualifiés par poule (au moins 1, défaut 2). Aucun plafond selon le mode de
 * poule : Round Robin, Survival classique et Double élimination produisent tous un classement
 * complet de la poule (voir poolFinishOrder pour les deux derniers) — la seule vraie limite est
 * l'effectif de chaque poule, que chaque appelant applique déjà (slice()/Math.min() sans
 * dépassement). */
export function clampQualifyPerPool(v?: number): number {
  return Math.max(1, Math.round(Number(v) || DEFAULT_QUALIFY_PER_POOL));
}

export interface Pool {
  id: string; name: string;
  playerIds: string[]; order: string[];
  phase: PoolPhase;
  wSurvivor: string | null; wIndex: number; wLosers: string[]; wChampion: string | null;
  wStreak: number; wBestStreak: Record<string, number>;
  lBracket: Bracket | null; lChampion: string | null;
  top1: string | null; top2: string | null;
  /** Bracket double élimination de la poule — seulement si le tournoi utilise poolFormat 'double'. */
  dbracket: DoubleFinals | null;
  /** Bracket à élimination directe de la poule — seulement si le tournoi utilise poolFormat 'single'. */
  sbracket: Bracket | null;
  /** Rencontres de la poule en mode 'roundrobin' — chacun affronte tous les autres de sa poule. */
  rrmatches: BracketMatch[] | null;
  /** Qualifiés de la poule, dans l'ordre du classement — généralise top1/top2 à N qualifiés (voir
   *  Tournament.qualifyPerPool). Vide sur d'anciennes données : retomber sur top1/top2. */
  qualified: string[];
  /** Classement arrêté à la main par l'organisateur (poule finalisée) — il prime sur tout classement calculé. */
  finalOrder?: string[];
  /** Série de victoires en cours par joueur dans cette poule (matchs de stage 'survival' uniquement,
   *  remise à 0 dès une défaite) — sert au bonus striker, pour les deux modes de poule. */
  streaks: Record<string, number>;
  /** Joueurs ayant déjà touché le bonus striker dans cette poule (une seule fois chacun). */
  streakAwarded: Record<string, boolean>;
}

export type Stage = 'survival' | 'losers' | 'poolFinal' | 'finals' | 'championBonus' | 'streakBonus' | 'adjust';

export interface LogEntry {
  /** Détail des sets quand le match en comptait plusieurs. */
  sets?: SetScore[];
  id: string; poolId: string; stage: Stage;
  a: string | null; b: string | null; winner: string;
  pts: number; ts: number; reason?: string;
  sa?: number; sb?: number; // scores FT du match (côté a / côté b)
  // Identifiant du match dans t.finals (reportFinals/reportSwiss) — absent pour les matchs de poule
  // (adressés par poolId + Engine.currentMatch, pas besoin d'un identifiant séparé) et pour les
  // entrées qui ne sont pas un vrai duel (bonus, ajustement). Sert à correctResult() pour ré-adresser
  // précisément le bon match une fois l'état restauré à l'instant d'avant son résultat original.
  matchId?: string;
}

export type Status = 'setup' | 'live' | 'finished';

/** Score d'un set : [côté A, côté B]. */
export type SetScore = [number, number];
/** Points d'un classement de championnat / Swiss (hors Survival). */
export interface LeaguePoints { win: number; draw: number; loss: number; bye: number }
export const DEFAULT_LEAGUE_POINTS: LeaguePoints = { win: 3, draw: 1, loss: 0, bye: 3 };
/** Critère principal d'un championnat : points, victoires, manches gagnées, % de manches, différence de manches,
 *  points (buts) marqués, différence de points. */
export type RankBy = 'points' | 'wins' | 'games' | 'gamePct' | 'gameDiff' | 'scored' | 'pointDiff';
export const RANK_BY: RankBy[] = ['points', 'wins', 'games', 'gamePct', 'gameDiff', 'scored', 'pointDiff'];
/** Comment plusieurs sets désignent le vainqueur : le plus de sets gagnés, ou le total cumulé (aller-retour). */
export type SetsMode = 'sets' | 'aggregate';

export type FinalsFormat = 'single' | 'double' | 'roundrobin' | 'survival';

/**
 * Format principal du tournoi (phase de poules) :
 * - survival (par défaut, rétrocompatible) : poules Survival + repêchage + finale de poule, cagnotte pilotée par le barème.
 * - single/double/roundrobin : le tournoi ENTIER est directement un bracket/round-robin (pas de poules) —
 *   réutilise telle quelle la structure et les fonctions déjà écrites pour la phase finale de Survival.
 * - swiss : appariement par rondes selon le classement courant, sans réutiliser matchs déjà joués quand c'est possible.
 * - battle_royale : parties à N joueurs classées du 1er au dernier, points par palier (pas de duels 1v1).
 * Le barème détaillé (survWin/loserWin/poolFinalWin) ne concerne QUE le format survival ; les autres formats
 * utilisent simplement scoring.finalsWin comme "points par victoire/partie" et scoring.championBonus au sacre.
 */
export type TournamentFormat = 'survival' | 'single' | 'double' | 'roundrobin' | 'swiss' | 'battle_royale' | 'league';

export interface SingleFinals { format: 'single'; bracket: Bracket; }
export interface RoundRobinFinals { format: 'roundrobin'; players: string[]; matches: BracketMatch[]; }
export interface DoubleFinals {
  format: 'double';
  wb: BracketMatch[][]; lb: BracketMatch[][];
  gf: BracketMatch; gf2: BracketMatch | null;
  wbChampion: string | null; lbChampion: string | null;
  // Entrée scindée (voir buildDoubleElimSeeded, qualifiersSplit) : le bracket perdants a un tour "-1"
  // fictif déjà peuplé par les qualifiés "bottom" — chaque appel ultérieur à propagateDouble (voir
  // reportFinals) doit continuer à router avec le même décalage que celui posé à la construction,
  // sinon les tours suivants retombent sur le routage historique et perdent des perdants en route.
  // Absent (undefined) sur d'anciennes données ou un bracket construit par buildDoubleElim : traiter
  // comme false.
  seeded?: boolean;
  /** Poule en double élimination qui qualifie au moins deux joueurs : pas de finale de poule, les vainqueurs des deux
   *  tableaux sont 1er et 2e. Absent sur les poules lancées avant cette règle (elles gardent leur finale). */
  noFinal?: boolean;
}
/** Une ronde = les matchs de cette ronde (appariements). Les rondes précédentes sont conservées pour l'historique/l'affiche. */
export interface SwissFinals { format: 'swiss'; rounds: BracketMatch[][]; roundCount: number; }
/** kills : nombre d'éliminations par joueur dans cette partie (rempli avec le classement, voir
 * reportBattleRoyale) — absent/vide tant que la partie n'est pas jouée, ou pour d'anciennes parties
 * enregistrées avant l'ajout du bonus d'élimination. */
export interface BRGame {
  id: string; ranking: string[] | null; kills?: Record<string, number> | null;
  /** Free For All par séries : les joueurs de CETTE série (absent : tout le monde joue la partie). */
  playerIds?: string[]; round?: number; heat?: number;
  /** Course : temps de chaque joueur classé, en secondes. */
  times?: Record<string, number> | null;
}
/** Classement d'un format à plusieurs : aux points de placement, au meilleur temps, ou au temps cumulé. */
export type BrRank = 'points' | 'best' | 'total';
export interface BattleRoyaleFinals {
  format: 'battle_royale'; games: BRGame[]; pointsTable: number[]; killPoints: number; rank?: BrRank;
  /** Élimination par tours : les `advance` premiers de chaque série passent au tour suivant, jusqu'à une série finale. */
  advance?: number; heatSize?: number;
}
/** Phase finale en mode Survival (poules en Round Robin uniquement — voir startFinalsSurvivalPool) :
 *  simple marqueur, les données réelles (joueurs, matchs, classement) vivent dans t.pools[0], une
 *  "grande poule" réunissant tous les qualifiés, jouée et rapportée exactement comme n'importe
 *  quelle poule (reportResult, poolId). Son top1, une fois done, devient directement le champion. */
export interface SurvivalFinals { format: 'survival'; }
export type Finals = SingleFinals | DoubleFinals | RoundRobinFinals | SwissFinals | BattleRoyaleFinals | SurvivalFinals;

export interface Tournament {
  id: string; createdAt: number; finishedAt?: number;
  name: string; game: string; date: string; place: string;
  pointsPerPlayer: number; nbPools: number;
  /** Format principal — absent sur d'anciennes données stockées : toujours traiter undefined comme 'survival'. */
  format: TournamentFormat;
  players: Player[];
  disqualified: string[];
  scoring: Scoring;
  pools: Pool[];
  /** Mode des poules (phase 1) — ne concerne que le format 'survival'. Absent sur d'anciennes données : traiter comme 'survival'. */
  poolFormat: PoolFormat;
  /** Nombre de joueurs qualifiés par poule pour la phase finale — au moins 1, borné en pratique par
   *  l'effectif de la plus petite poule, quel que soit le mode de poule (voir poolQualified). Absent
   *  sur d'anciennes données : traiter comme 2 (top1 + top2, comportement historique). */
  qualifyPerPool: number;
  /** Longueur de série pour le bonus striker (3 ou 5 victoires d'affilée) — un seul palier actif par
   * tournoi. Absent sur d'anciennes données : traiter comme DEFAULT_STREAK_LENGTH (5). */
  streakLength: StreakLength;
  status: Status;
  log: LogEntry[];
  points: Record<string, number>;
  finals: Finals | null;
  finalsFormat: FinalsFormat;
  champion: string | null;
  /** Format de manche appliqué à tous les matchs du tournoi (poules et phase finale) — purement
   *  informatif pour le moteur (un match reste tranché par un simple vainqueur + score sa/sb) : sert
   *  à afficher "Bo3"/"Course à 10" et à indiquer quand une manche est jouable. Absent sur d'anciennes
   *  données : traiter comme Bo1 (comportement historique, un match = un score final). */
  matchFormat: MatchFormat;
  /** Départage des égalités de victoires par différence de buts/manches (Round Robin — poules et
   *  phase finale) — activé par défaut. Désactivé, seules les victoires comptent (les scores sa/sb
   *  restent saisis et affichés, juste ignorés pour le classement). Absent sur d'anciennes données :
   *  traiter comme true (comportement historique). */
  countGoalDiff: boolean;
  /** Critères de départage des égalités de victoires (Round Robin — poules et phase finale), DANS L'ORDRE où ils
   *  s'appliquent : 'h2h' confrontation directe, 'gd' différence de buts/manches, 'gf' buts/manches marqués,
   *  'ga' buts/manches encaissés (moins = mieux). Liste vide : seules les victoires comptent. Absent sur d'anciennes
   *  données : déduit de countGoalDiff (voir effectiveTiebreakers). */
  tiebreakers?: Tiebreaker[];
  /** Battle Royale (format 'battle_royale' uniquement) : barème réglable avant lancement — palier de
   *  points par classement de partie (index 0 = 1er) et bonus par élimination. Consommés une seule
   *  fois, au lancement, dans finals.pointsTable/killPoints (voir launchTournament) — comme
   *  countGoalDiff/matchFormat, plus modifiables une fois le tournoi lancé (poules déjà constituées,
   *  parties déjà jouées). Absents sur d'anciennes données : traiter comme DEFAULT_BR_POINTS / 1. */
  brPointsTable?: number[];
  brKillPoints?: number;
  /** Joueurs par série (Free For All) — absent ou 0 : tous dans la même partie. */
  brHeatSize?: number;
  brRank?: BrRank;
  /** Free For All à élimination : qualifiés par série (0 ou absent : tout le monde rejoue, les résultats se cumulent). */
  brAdvance?: number;
  /** Phases de poules précédentes, quand l'organisateur en enchaîne plusieurs (la phase en cours reste dans `pools`). */
  stages?: Pool[][];
  /** Matchs de classement en élimination simple, hors Survival : 3 (petite finale seule), 8 ou 16. */
  placementMax?: number;
  /** Barème de championnat et de Swiss (hors Survival) — absent : 3 / 1 / 0, exempt = victoire. */
  league?: LeaguePoints;
  /** Critère principal du championnat — absent : les points. */
  rankBy?: RankBy;
  /** Nombre de fois que chacun affronte chacun en championnat (1 = aller simple). */
  rrLegs?: number;
  /** Format Ligue (poolFormat 'roundrobin' uniquement) : limite la poule à ce nombre de journées au lieu
   *  d'un round robin complet — chacun n'affronte alors qu'un adversaire différent par journée (méthode
   *  du cercle), pas la totalité des autres. Absent, 0, ou ≥ effectif-1 : round robin complet (comportement
   *  historique inchangé). Ignoré avec rrLegs (les deux combinés n'ont pas de sens défini). */
  leagueRounds?: number;
  setsMode?: SetsMode;
  /** Départage manuel posé par l'organisateur : à égalité parfaite, la plus grande valeur passe devant. */
  manualOrder?: Record<string, number>;
  /** Pile d'annulation (états JSON précédents) — interne, jamais renvoyée telle quelle à l'API. */
  _undo?: string[];
}

/** 'bo' (Best of N, N impair) : le premier à (N+1)/2 manches gagne. 'ft' (First To N) : le premier
 *  à N points/manches gagne, N libre (course, pas de majorité à calculer). */
export type MatchFormat = { mode: 'bo' | 'ft'; value: number };
export const DEFAULT_MATCH_FORMAT: MatchFormat = { mode: 'bo', value: 1 };
/** Borne un format de manche : Bo1/3/5/7/9 pour "bo", 1 à 99 pour "ft". */
export function clampMatchFormat(v?: Partial<MatchFormat> | null): MatchFormat {
  const mode = v?.mode === 'ft' ? 'ft' : 'bo';
  if (mode === 'ft') return { mode, value: Math.max(1, Math.min(99, Math.round(Number(v?.value) || 10))) };
  const bo = Math.round(Number(v?.value) || 1);
  const allowed = [1, 3, 5, 7, 9];
  return { mode, value: allowed.includes(bo) ? bo : 1 };
}
/** Nombre de manches à remporter pour gagner un match dans ce format — la majorité en Bo (Bo3 → 2),
 *  la valeur elle-même en Ft (Ft10 → 10). */
export function winsNeeded(f: MatchFormat): number {
  return f.mode === 'ft' ? f.value : Math.ceil(f.value / 2);
}
/** Étiquette courte affichée sur les match(s) et l'en-tête de phase — "Bo3", "Ft10". */
export function matchFormatLabel(f: MatchFormat): string {
  return f.mode === 'ft' ? `Ft${f.value}` : `Bo${f.value}`;
}

/** Critères de départage disponibles (voir Tournament.tiebreakers). */
export type Tiebreaker = 'h2h' | 'gd' | 'gf' | 'ga' | 'wins';
export const TIEBREAKERS: Tiebreaker[] = ['h2h', 'gd', 'gf', 'ga', 'wins'];
/** Nettoie une liste de critères reçue de l'extérieur : valeurs connues, sans doublon, ordre conservé. undefined si ce n'est pas un tableau. */
export function normalizeTiebreakers(v: unknown): Tiebreaker[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: Tiebreaker[] = [];
  for (const k of v) if ((TIEBREAKERS as unknown[]).includes(k) && !out.includes(k as Tiebreaker)) out.push(k as Tiebreaker);
  return out;
}
/** Critères réellement appliqués : la liste choisie, sinon (anciennes données) le comportement historique selon countGoalDiff. */
export function effectiveTiebreakers(t: Pick<Tournament, 'countGoalDiff' | 'tiebreakers'>): Tiebreaker[] {
  return normalizeTiebreakers(t.tiebreakers) ?? (t.countGoalDiff === false ? [] : ['gd', 'gf', 'h2h']);
}
/** Vrai si au moins un critère chiffré (écart/marqués/encaissés) est actif — pilote l'affichage de la colonne « Diff. ». */
export function usesScoreTiebreak(tbs: Tiebreaker[]): boolean {
  return tbs.some((k) => k !== 'h2h');
}
type TbStat = { gd: number; gf: number; ga: number; beat: Set<string>; wins?: number };
/** Compare deux joueurs à égalité de victoires selon les critères actifs (négatif = x devant). 0 = toujours à égalité. */
function tbCompare(tbs: Tiebreaker[], x: string, y: string, st: Record<string, TbStat>): number {
  for (const k of tbs) {
    let c = 0;
    if (k === 'gd') c = st[y].gd - st[x].gd;
    else if (k === 'gf') c = st[y].gf - st[x].gf;
    else if (k === 'ga') c = st[x].ga - st[y].ga;
    else if (k === 'wins') c = (st[y].wins || 0) - (st[x].wins || 0);
    else if (k === 'h2h') c = (st[y].beat.has(x) ? 1 : 0) - (st[x].beat.has(y) ? 1 : 0);
    if (c) return c;
  }
  return 0;
}

const POOL_NAMES = 'ABCDEFGHIJKL'.split('');
const MAX_UNDO = 25;

export function uid(): string {
  return 'id' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- Création ---------- */

export function newTournament(cfg: Partial<Tournament> = {}): Tournament {
  return {
    id: uid(), createdAt: Date.now(),
    name: cfg.name || 'Tournoi sans nom',
    game: cfg.game || '', date: cfg.date || '', place: cfg.place || '',
    pointsPerPlayer: cfg.pointsPerPlayer || 5,
    nbPools: cfg.format === 'league' ? Math.max(1, Math.round(cfg.nbPools || 1)) : cfg.nbPools || 2,
    format: cfg.format || 'survival',
    players: [],
    disqualified: [],
    scoring: cfg.scoring || { survWin: 1, loserWin: 0.5, poolFinalWin: 1.5, finalsWin: 2, championBonus: 3, streakBonus: 0 },
    pools: [],
    // Le mode de poule "survival" (le vainqueur enchaine, les perdants repeches) est la marque de
    // fabrique du format Survival : il ne doit jamais s'appliquer par defaut a un autre format —
    // ceux-la recoivent une vraie phase de groupes "normale" (Round Robin) quand rien n'est precise.
    poolFormat: cfg.format === 'league' ? 'roundrobin' : cfg.poolFormat || ((cfg.format === 'survival' || !cfg.format) ? 'survival' : 'roundrobin'),
    qualifyPerPool: clampQualifyPerPool(cfg.qualifyPerPool),
    streakLength: cfg.streakLength || DEFAULT_STREAK_LENGTH,
    status: 'setup', log: [], points: {}, finals: null,
    // Par défaut la phase finale suit le format principal quand celui-ci en est un (single/double/
    // roundrobin) — l'organisateur reste libre de choisir un format de phase finale différent (voir
    // CreateTournamentDto.finalsFormat), ce défaut ne s'applique que si rien n'est précisé.
    finalsFormat: cfg.format === 'league' ? 'single' : cfg.finalsFormat || (cfg.format === 'double' || cfg.format === 'roundrobin' ? cfg.format : 'single'),
    matchFormat: clampMatchFormat(cfg.matchFormat),
    ...(normalizeTiebreakers(cfg.tiebreakers) ? { tiebreakers: normalizeTiebreakers(cfg.tiebreakers) } : {}),
    countGoalDiff: normalizeTiebreakers(cfg.tiebreakers) ? usesScoreTiebreak(normalizeTiebreakers(cfg.tiebreakers)!) : (cfg.countGoalDiff ?? true),
    brPointsTable: cfg.brPointsTable && cfg.brPointsTable.length ? cfg.brPointsTable.slice(0, 24) : DEFAULT_BR_POINTS.slice(),
    brKillPoints: cfg.brKillPoints ?? 1,
    brHeatSize: cfg.brHeatSize,
    brRank: cfg.brRank,
    brAdvance: cfg.brAdvance,
    placementMax: cfg.placementMax,
    ...(cfg.league ? { league: normalizeLeaguePoints(cfg.league) } : {}),
    ...(cfg.rankBy && RANK_BY.includes(cfg.rankBy) ? { rankBy: cfg.rankBy } : {}),
    ...(cfg.rrLegs ? { rrLegs: clampLegs(cfg.rrLegs) } : {}),
    ...(cfg.leagueRounds ? { leagueRounds: Math.max(1, Math.round(cfg.leagueRounds)) } : {}),
    ...(cfg.setsMode ? { setsMode: cfg.setsMode === 'aggregate' ? 'aggregate' as const : 'sets' as const } : {}),
    champion: null, _undo: [],
  };
}

/** Une ligue créée avant que le format n'existe était un « survival » en championnat (leagueRounds posé) : on la reclasse. */
export function upgradeLegacyLeague(t: Tournament): void {
  if (t.format === 'survival' && t.leagueRounds) t.format = 'league';
}

export function clampLegs(v?: number): number { return Math.max(1, Math.min(3, Math.round(Number(v) || 1))); }
export function normalizeLeaguePoints(v?: Partial<LeaguePoints> | null): LeaguePoints {
  const n = (x: unknown, d: number) => { const k = Number(x); return Number.isFinite(k) ? Math.max(0, Math.min(999, Math.round(k * 100) / 100)) : d; };
  return { win: n(v?.win, 3), draw: n(v?.draw, 1), loss: n(v?.loss, 0), bye: n(v?.bye, n(v?.win, 3)) };
}
export function leaguePoints(t: Tournament): LeaguePoints { return t.league ? normalizeLeaguePoints(t.league) : DEFAULT_LEAGUE_POINTS; }

/** Nettoie des sets saisis (au plus 15, scores entiers positifs). undefined s'il n'y a rien d'exploitable. */
export function normalizeSets(v: unknown): SetScore[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.slice(0, 15).filter((x) => Array.isArray(x) && x.length === 2 && x.every((n) => Number.isFinite(Number(n))))
    .map((x) => [Math.max(0, Math.round(Number((x as number[])[0]))), Math.max(0, Math.round(Number((x as number[])[1])))] as SetScore);
  return out.length ? out : undefined;
}
/** Score d'un match à partir de ses sets : un seul set = son score ; plusieurs = sets gagnés, ou total cumulé. */
export function scoreFromSets(t: Tournament, sets: SetScore[]): [number, number] {
  if (sets.length === 1) return [sets[0][0], sets[0][1]];
  if (t.setsMode === 'aggregate') return sets.reduce<[number, number]>((acc, [a, b]) => [acc[0] + a, acc[1] + b], [0, 0]);
  return [sets.filter(([a, b]) => a > b).length, sets.filter(([a, b]) => b > a).length];
}
/** Manches gagnées et points marqués d'un match, pour les départages. */
function matchTotals(m: { sa?: number; sb?: number; sets?: SetScore[] }): { ga: number; gb: number; pa: number; pb: number } {
  const sa = m.sa || 0, sb = m.sb || 0;
  if (!m.sets || m.sets.length < 2) return { ga: sa, gb: sb, pa: sa, pb: sb };
  return {
    ga: m.sets.filter(([a, b]) => a > b).length, gb: m.sets.filter(([a, b]) => b > a).length,
    pa: m.sets.reduce((n, [a]) => n + a, 0), pb: m.sets.reduce((n, [, b]) => n + b, 0),
  };
}

/** Nombre de rondes Swiss standard pour n joueurs (assez pour départager, sans exploser la durée). */
export function swissRoundCount(nPlayers: number): number {
  return Math.max(3, Math.ceil(Math.log2(Math.max(2, nPlayers))));
}

export const DEFAULT_BR_POINTS = [15, 12, 10, 8, 6, 4, 2, 1];

export function parseEntry(raw: string): { name: string; club: string } {
  let name = String(raw).trim(), club = '';
  const at = name.lastIndexOf('@');
  if (at > 0) { club = name.slice(at + 1).trim(); name = name.slice(0, at).trim(); }
  return { name, club };
}

export function setPlayers(t: Tournament, names: string[]): void {
  const seen: Record<string, boolean> = {};
  t.players = [];
  names.forEach(raw => {
    const { name, club } = parseEntry(raw);
    if (!name) return;
    const k = name.toLowerCase();
    if (seen[k]) return;
    seen[k] = true;
    t.players.push({ id: uid(), name, club });
  });
}

/** Ajoute un joueur — uniquement avant le lancement (les poules ne sont pas encore figées). */
export function addPlayer(t: Tournament, raw: string): Player | null {
  if (t.status !== 'setup') return null;
  const { name, club } = parseEntry(raw);
  if (!name) return null;
  if (t.players.some(p => p.name.toLowerCase() === name.toLowerCase())) return null;
  const p: Player = { id: uid(), name, club };
  t.players.push(p);
  return p;
}

/** Retire un joueur — uniquement avant le lancement. */
export function removePlayer(t: Tournament, playerId: string): boolean {
  if (t.status !== 'setup') return false;
  const before = t.players.length;
  t.players = t.players.filter(p => p.id !== playerId);
  return t.players.length < before;
}

/** Déplace un joueur dans l'ordre du roster — uniquement avant le lancement. Pour les formats
 * sans poules (single/double/roundrobin/swiss), cet ordre EST le tirage au sort : buildBracket et
 * buildDoubleElim apparient sur t.players tel quel (1er vs dernier, 2e vs avant-dernier…), donc
 * réordonner ici change réellement les oppositions du 1er tour. */
export function movePlayerOrder(t: Tournament, playerId: string, dir: -1 | 1): boolean {
  if (t.status !== 'setup') return false;
  const i = t.players.findIndex(p => p.id === playerId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= t.players.length) return false;
  [t.players[i], t.players[j]] = [t.players[j], t.players[i]];
  return true;
}

/** Rebrasse aléatoirement l'ordre du roster — uniquement avant le lancement (voir movePlayerOrder). */
export function shufflePlayerOrder(t: Tournament): boolean {
  if (t.status !== 'setup') return false;
  t.players = shuffle(t.players);
  return true;
}

/** Renomme un joueur — à tout moment (y compris en direct : coquille repérée pendant le tournoi).
 * Refuse un nom déjà porté par un autre participant : setPlayers/addPlayer interdisent déjà les
 * homonymes à la saisie, et les classements agrégés le sont par nom (voir leaderboard côté API) —
 * deux « Alice » dans le même tournoi cumuleraient leurs points sur une seule ligne. */
export function renamePlayer(t: Tournament, id: string, newName: string): { ok: boolean; reason?: 'not-found' | 'empty' | 'duplicate' } {
  const p = t.players.find(x => x.id === id);
  if (!p) return { ok: false, reason: 'not-found' };
  const nm = String(newName).trim();
  if (!nm) return { ok: false, reason: 'empty' };
  if (t.players.some(x => x.id !== id && x.name.toLowerCase() === nm.toLowerCase())) return { ok: false, reason: 'duplicate' };
  p.name = nm;
  return { ok: true };
}

/** Modifie le club affiché d'un joueur — à tout moment. */
export function setPlayerClub(t: Tournament, id: string, club: string): boolean {
  const p = t.players.find(x => x.id === id);
  if (!p) return false;
  p.club = String(club).trim();
  return true;
}

export function playerName(t: Tournament, id: string | null): string {
  const p = t.players.find(x => x.id === id);
  return p ? p.name : '?';
}

/* ---------- Historique (annuler) ---------- */

/** Empile un instantané de l'état courant (hors pile elle-même) avant une action mutante. */
function snapshot(t: Tournament): void {
  const stack = t._undo || (t._undo = []);
  t._undo = [];
  const snap = JSON.stringify(t);
  t._undo = stack;
  t._undo.push(snap);
  if (t._undo.length > MAX_UNDO) t._undo.shift();
}

/** Restaure l'état précédent (dernier résultat, ajustement, changement de barème…) — l'appelant doit remplacer sa référence par la valeur retournée. */
export function undo(t: Tournament): Tournament | null {
  if (!t._undo || !t._undo.length) return null;
  const snap = JSON.parse(t._undo.pop()!) as Tournament;
  snap._undo = t._undo;
  return snap;
}

/** Corrige le résultat d'un match DÉJÀ joué, identifié par l'id de son entrée de journal (t.log) —
 *  score et/ou vainqueur erronés saisis par erreur. Contrairement à undo() (annule seulement la toute
 *  dernière action), une correction peut viser n'importe quel match du journal : elle restaure le
 *  tournoi dans l'état exact d'avant CE match précis (via la pile d'annulation), puis y réapplique le
 *  résultat corrigé à sa place. Tout ce qui s'est joué après ce match dans l'ancien déroulé disparaît
 *  avec — remis à "à rejouer", en cascade, sans logique de dépendances à maintenir par format : la
 *  pile d'annulation capture déjà l'état complet, quel que soit le format.
 *  Repose sur la même pile que undo() (25 actions au maximum) : au-delà, retourne null (trop ancien).
 *  L'appelant doit remplacer sa référence par la valeur retournée, comme pour undo(). */
export function correctResult(t: Tournament, logEntryId: string, newWinnerId: string, newSa = 0, newSb = 0): Tournament | null {
  const idx = t.log.findIndex(l => l.id === logEntryId);
  if (idx < 0) return null;
  const entry = t.log[idx];
  if (!entry.a || !entry.b) return null; // pas un vrai duel (bonus striker, championBonus, ajustement admin…) : rien à corriger
  if (newWinnerId !== entry.a && newWinnerId !== entry.b && newWinnerId !== DRAW) return null;
  if (isIndependentMatch(t, entry)) return correctInPlace(t, idx, newWinnerId, newSa, newSb);
  const stack = t._undo || [];
  // Plusieurs instantanés consécutifs peuvent partager la même longueur de journal (une action qui ne
  // journalise rien entre deux matchs, ex. launchTournament) : il faut le DERNIER qui correspond, pas
  // le premier — celui immédiatement avant que ce match précis soit poussé au journal.
  let foundIdx = -1;
  for (let i = 0; i < stack.length; i++) {
    const len = (JSON.parse(stack[i]) as Tournament).log.length;
    if (len === idx) foundIdx = i;
  }
  if (foundIdx < 0) return null; // trop ancien : hors de portée de la pile d'annulation
  const snap = JSON.parse(stack[foundIdx]) as Tournament;
  snap._undo = stack.slice(0, foundIdx); // tout ce qui suit (y compris ce match) est réécrit à partir d'ici
  const ok = entry.poolId === 'finals'
    ? (snap.finals?.format === 'swiss' ? reportSwiss(snap, entry.matchId || '', newWinnerId, newSa, newSb) : reportFinals(snap, entry.matchId || '', newWinnerId, newSa, newSb))
    // Un match de poule saisi hors de son tour est ré-adressé par son identifiant, sinon on écrirait sur le match du moment.
    : reportResult(snap, entry.poolId, newWinnerId, newSa, newSb, undefined, undefined,
      entry.matchId && snap.pools.some(p => p.id === entry.poolId && poolMatch(p, entry.matchId!)) ? entry.matchId : undefined);
  return ok ? snap : null;
}

/** Championnat (poule ou phase finale) : aucun match ne décide d'une autre affiche, on peut en corriger un sans toucher aux
 *  autres. Exception : une poule dont la phase finale est déjà lancée ou dont le classement a été arrêté à la main. */
function isIndependentMatch(t: Tournament, entry: LogEntry): boolean {
  if (!entry.matchId) return false;
  if (entry.poolId === 'finals') return t.finals?.format === 'roundrobin' && t.finals.matches.some(m => m.id === entry.matchId);
  const pool = t.pools.find(p => p.id === entry.poolId);
  return !t.finals && !!pool && !pool.finalOrder && !!pool.rrmatches?.some(m => m.id === entry.matchId);
}

function correctInPlace(t: Tournament, idx: number, winnerId: string, sa: number, sb: number): Tournament | null {
  const entry = t.log[idx];
  const finals = entry.poolId === 'finals';
  const decided = decideWinner(!!t.format && t.format !== 'survival', entry.a!, entry.b!, winnerId, sa, sb);
  if (!decided) return null;
  snapshot(t);
  const pool = t.pools.find(p => p.id === entry.poolId);
  const match = finals
    ? (t.finals as { matches: BracketMatch[] }).matches.find(m => m.id === entry.matchId)!
    : pool!.rrmatches!.find(m => m.id === entry.matchId)!;
  match.winner = decided; match.sa = sa; match.sb = sb; delete match.sets;
  entry.winner = decided; entry.sa = sa; entry.sb = sb; delete entry.sets;

  if (pool && !finals) {
    // Bonus de série : ils dépendent de l'enchaînement des résultats, on les rejoue pour cette poule.
    t.log = t.log.filter(l => !(l.poolId === pool.id && l.stage === 'streakBonus'));
    pool.streaks = {}; pool.streakAwarded = {};
    const length = t.streakLength || DEFAULT_STREAK_LENGTH;
    for (const l of t.log.filter(x => x.poolId === pool.id && x.a && x.b)) {
      if (l.winner === DRAW) { pool.streaks[l.a!] = 0; pool.streaks[l.b!] = 0; continue; }
      pool.streaks[l.winner] = (pool.streaks[l.winner] || 0) + 1;
      pool.streaks[l.winner === l.a ? l.b! : l.a!] = 0;
      if (pool.streaks[l.winner] >= length && t.scoring.streakBonus > 0 && !pool.streakAwarded[l.winner]) {
        pool.streakAwarded[l.winner] = true;
        t.log.push({ id: uid(), poolId: pool.id, stage: 'streakBonus', a: l.winner, b: null, winner: l.winner, pts: t.scoring.streakBonus, ts: l.ts, reason: `Série de ${length} victoires` });
      }
    }
    // Poule déjà terminée : le classement, donc les qualifiés, peut avoir changé.
    if (pool.phase === 'done') { pool.phase = 'roundrobin'; checkPoolRoundRobinDone(t, pool); }
  } else if (t.champion) {
    // Championnat terminé : le titre suit le classement corrigé.
    const first = rrRanking(t)[0]?.id;
    const bonus = t.log.find(l => l.stage === 'championBonus');
    if (first && first !== t.champion) {
      t.champion = first;
      if (bonus) { bonus.a = first; bonus.winner = first; }
    }
  }
  recomputePoints(t);
  return t;
}

/** Remet le tournoi à l'état "à lancer" (garde joueurs, config des poules et barème). */
export function resetTournament(t: Tournament): void {
  snapshot(t);
  t.pools = [];
  delete t.stages;
  t.finals = null;
  t.champion = null;
  t.log = [];
  t.points = {};
  t.disqualified = [];
  t.status = 'setup';
  delete t.finishedAt;
}

/* ---------- Barème (déplafonné) ---------- */

export function scoringBounds(key: keyof Scoring): { min: number; max: number } {
  return key === 'championBonus' || key === 'streakBonus' ? { min: 0, max: 999 } : { min: 0.25, max: 999 };
}

/** Resynchronise tous les points déjà attribués avec le barème courant (après setScoring, ou pour rattraper une correction). */
export function recomputePoints(t: Tournament): void {
  const pts: Record<string, number> = {};
  t.log.forEach(l => {
    if (l.winner === DRAW) { l.pts = 0; return; }
    let p: number;
    if (l.stage === 'adjust') p = l.pts;
    else if (l.stage === 'championBonus') { p = t.scoring.championBonus; l.pts = p; }
    else if (l.stage === 'streakBonus') { p = t.scoring.streakBonus; l.pts = p; }
    else { p = stagePoints(t, l.stage); l.pts = p; }
    pts[l.winner] = Math.round(((pts[l.winner] || 0) + p) * 100) / 100;
  });
  t.players.forEach(pl => { if (pts[pl.id] === undefined) pts[pl.id] = 0; });
  t.points = pts;
}

/** Modifie une valeur du barème (à tout moment) puis resynchronise les points déjà distribués. */
export function setScoring(t: Tournament, key: keyof Scoring, value: number): boolean {
  if (!(key in t.scoring)) return false;
  snapshot(t);
  const b = scoringBounds(key);
  t.scoring[key] = Math.min(b.max, Math.max(b.min, Number(value) || b.min));
  recomputePoints(t);
  return true;
}

/** Bonus/pénalité manuel (peut être négatif), tracé dans le journal avec un motif. */
export function manualAdjust(t: Tournament, playerId: string, delta: number, reason?: string): boolean {
  if (!t.players.some(p => p.id === playerId)) return false;
  const d = Math.round((Number(delta) || 0) * 100) / 100;
  if (!d) return false;
  snapshot(t);
  t.log.push({ id: uid(), poolId: 'admin', stage: 'adjust', a: playerId, b: null, winner: playerId, pts: d, ts: Date.now(), reason: reason || '' });
  recomputePoints(t);
  return true;
}

/* ---------- Poules ---------- */

export function balancedSizes(nPlayers: number, nbPools: number): number[] {
  const nb = Math.max(1, Math.min(nbPools, Math.max(nPlayers, 1)));
  const base = Math.floor(nPlayers / nb), extra = nPlayers % nb;
  return Array.from({ length: nb }, (_, i) => base + (i < extra ? 1 : 0));
}

export function distributePools(t: Tournament): void {
  const nb = Math.max(1, Math.min(t.nbPools, t.players.length));
  const mixed = shuffle(t.players.map(p => p.id));
  const pools: Pool[] = [];
  for (let i = 0; i < nb; i++) {
    pools.push({
      id: uid(), name: 'Poule ' + POOL_NAMES[i], playerIds: [], order: [], phase: 'pending',
      wSurvivor: null, wIndex: 0, wLosers: [], wChampion: null, wStreak: 0, wBestStreak: {},
      lBracket: null, lChampion: null, top1: null, top2: null,
      dbracket: null, sbracket: null, streaks: {}, streakAwarded: {},
      rrmatches: null, qualified: [],
    });
  }
  mixed.forEach((pid, i) => pools[i % nb].playerIds.push(pid));
  t.pools = pools;
}

/** Rebrasse l'ordre de passage d'une poule (avant lancement). */
export function shuffleOrder(pool: Pool): void {
  pool.order = shuffle(pool.playerIds);
}

/** Déplace un joueur dans l'ordre de passage d'une poule (avant lancement) : dir = -1 (monte) ou +1 (descend). */
export function moveInOrder(pool: Pool, index: number, dir: number): boolean {
  const j = index + dir;
  if (index < 0 || index >= pool.order.length || j < 0 || j >= pool.order.length) return false;
  [pool.order[index], pool.order[j]] = [pool.order[j], pool.order[index]];
  return true;
}

/** Déplace un joueur vers la poule adjacente (avant lancement) — rééquilibre manuellement l'effectif
 * des poules après la répartition automatique équilibrée, qui ne peut pas deviner qu'un organisateur
 * veut par exemple qualifier plus de monde d'une poule en particulier. `dir` = -1 (poule précédente
 * dans t.pools) ou +1 (poule suivante). Ajouté en fin d'ordre de la poule cible. Refuse de vider une
 * poule (au moins 1 joueur doit y rester) et refuse hors du statut 'setup'. */
export function movePlayerToPool(t: Tournament, playerId: string, poolId: string, dir: number): boolean {
  if (t.status !== 'setup') return false;
  const idx = t.pools.findIndex(p => p.id === poolId);
  if (idx < 0) return false;
  const targetIdx = idx + (dir < 0 ? -1 : 1);
  if (targetIdx < 0 || targetIdx >= t.pools.length) return false;
  const from = t.pools[idx];
  const to = t.pools[targetIdx];
  if (!from.playerIds.includes(playerId)) return false;
  if (from.playerIds.length <= 1) return false;
  from.playerIds = from.playerIds.filter(id => id !== playerId);
  from.order = from.order.filter(id => id !== playerId);
  to.playerIds.push(playerId);
  to.order.push(playerId);
  return true;
}

/** Nouvelle phase de poules avec les qualifiés de la précédente (hors Survival, avant la phase finale). */
export function nextPoolStage(t: Tournament, nbPools: number): boolean {
  if (t.format === 'survival' || t.status !== 'live' || t.finals || !allPoolsDone(t)) return false;
  const ids = qualifiers(t);
  const nb = Math.floor(nbPools);
  if (nb < 1 || ids.length < nb * 2) return false;
  snapshot(t);
  const stage = (t.stages || []).length + 2;
  (t.stages || (t.stages = [])).push(t.pools);
  const pools: Pool[] = Array.from({ length: nb }, (_, i) => ({
    id: uid(), name: `Phase ${stage} · Poule ${POOL_NAMES[i]}`, playerIds: [], order: [], phase: 'pending' as PoolPhase,
    wSurvivor: null, wIndex: 0, wLosers: [], wChampion: null, wStreak: 0, wBestStreak: {},
    lBracket: null, lChampion: null, top1: null, top2: null, dbracket: null, sbracket: null, streaks: {}, streakAwarded: {},
    rrmatches: null, qualified: [],
  }));
  // Serpentin : les mieux classés sont répartis dans des poules différentes.
  ids.forEach((id, i) => { const row = Math.floor(i / nb), col = i % nb; pools[row % 2 ? nb - 1 - col : col].playerIds.push(id); });
  pools.forEach(p => { p.order = p.playerIds.slice(); });
  t.pools = pools;
  launch(t);
  return true;
}

export function launch(t: Tournament): void {
  t.pools.forEach(p => {
    if (!p.order.length) p.order = shuffle(p.playerIds);
    if (t.poolFormat === 'roundrobin') initPoolRoundRobin(p, t.rrLegs, t.leagueRounds);
    else if (t.poolFormat === 'double') initPoolDouble(p, clampQualifyPerPool(t.qualifyPerPool) >= 2);
    else if (t.poolFormat === 'single') initPoolSingle(p);
    else initSurvival(p);
  });
  t.players.forEach(p => { t.points[p.id] = t.points[p.id] || 0; });
  t.status = 'live';
}

/** Lance une poule en mini-bracket double élimination (poolFormat 'double') — mêmes primitives que la phase finale. */
function initPoolDouble(pool: Pool, twoQualify = false): void {
  if (pool.order.length < 2) { pool.top1 = pool.order[0] || null; pool.phase = 'done'; return; }
  // Compact : un maximum de joueurs alignés dès le 1er tour du bracket vainqueurs (pas d’exempt tant que l’effectif est pair), comme le format principal Double élimination.
  pool.dbracket = buildDoubleElim(pool.order, false, true);
  // Avec deux joueurs il n'y a pas de tableau des perdants : le match unique fait déjà office de finale.
  if (twoQualify && pool.dbracket.lb.length) pool.dbracket.noFinal = true;
  pool.phase = 'double';
  checkPoolDoubleChampion(pool); // couronne immédiatement les cas triviaux (2 joueurs : grande finale déjà en bye)
}

/** Poules lancées avant la suppression de la finale de poule : on la retire tant qu'elle n'a pas été jouée, avec la même
 *  condition qu'au lancement (au moins deux qualifiés et un tableau des perdants). Sans effet sur les autres poules. */
export function dropPoolFinals(t: Tournament): void {
  if (clampQualifyPerPool(t.qualifyPerPool) < 2) return;
  for (const pool of t.pools || []) {
    const f = pool.dbracket;
    if (!f || f.noFinal || !f.lb.length || f.gf.winner) continue;
    f.noFinal = true;
    checkPoolDoubleChampion(pool);
  }
}

/** Lance une poule en mini-bracket à élimination directe (poolFormat 'single') : mêmes primitives que le Bracket
 *  simple / la finale de poule Survival. Classement d'arrivée : finaliste, puis points gagnés dans la poule. */
function initPoolSingle(pool: Pool): void {
  if (pool.order.length < 2) { pool.top1 = pool.order[0] || null; pool.qualified = pool.order.slice(0, 1); pool.phase = 'done'; return; }
  pool.sbracket = buildBracket(pool.order, true);
  pool.phase = 'single';
  checkPoolSingleDone(pool); // couronne d'emblée les cas triviaux (effectif réduit à des exempts)
}

/** Fin du mini-bracket à élimination directe d'une poule : le vainqueur de la finale est top1, l'autre finaliste top2. */
function checkPoolSingleDone(pool: Pool): void {
  const b = pool.sbracket;
  if (!b || pool.phase !== 'single') return;
  const champ = bracketChampion(b);
  if (!champ) return;
  const fin = b.rounds[b.rounds.length - 1][0];
  pool.top1 = champ;
  pool.top2 = fin.a === champ ? fin.b : fin.a;
  if (pool.top2 === BYE) pool.top2 = null;
  pool.phase = 'done';
}

/** Détecte la fin du mini-bracket double élim d'une poule (avec reset éventuel) et pose top1/top2. */
function checkPoolDoubleChampion(pool: Pool): void {
  const f = pool.dbracket;
  if (!f || pool.phase !== 'double') return;
  if (f.noFinal) {
    if (f.wbChampion && f.lbChampion) { pool.top1 = f.wbChampion; pool.top2 = f.lbChampion; pool.phase = 'done'; }
    return;
  }
  if (!f.gf.winner) return;
  if (f.gf.winner === f.gf.a) { pool.top1 = f.gf.a; pool.top2 = f.gf.b; pool.phase = 'done'; }
  else if (f.gf2 && f.gf2.winner) { pool.top1 = f.gf2.winner; pool.top2 = f.gf2.winner === f.gf2.a ? f.gf2.b : f.gf2.a; pool.phase = 'done'; }
  else if (!f.gf2) f.gf2 = { id: uid(), a: f.gf.a, b: f.gf.b, winner: null, bye: false };
}

/** Lance une poule en mini round robin (poolFormat 'roundrobin') : chacun affronte tous les autres
 *  de sa poule — ou, format Ligue (maxRounds posé), seulement un adversaire différent par journée
 *  jusqu'à maxRounds (voir buildRoundRobin). Le classement de poule désigne ensuite les qualifiés
 *  (voir qualifyPerPool), identiquement dans les deux cas : checkPoolRoundRobinDone ne regarde que
 *  si toutes les rencontres générées ont un résultat, jamais leur nombre. */
function initPoolRoundRobin(pool: Pool, legs = 1, maxRounds?: number): void {
  if (pool.order.length < 2) {
    pool.top1 = pool.order[0] || null;
    pool.qualified = pool.order.slice(0, 1);
    pool.phase = 'done';
    return;
  }
  pool.rrmatches = buildRoundRobin(pool.order, legs, maxRounds).matches;
  pool.phase = 'roundrobin';
}

export interface LeagueRow { id: string; wins: number; draws: number; losses: number; played: number; gd: number; gf: number; gamesWon: number; gamesLost: number; pts: number }

/** Classement d'un championnat : points (3 par victoire, 1 par nul), puis les critères de départage choisis, puis les
 *  victoires et les points du tournoi. Sans nul, l'ordre est le même qu'un classement aux victoires. */
function leagueTable(t: Tournament, ids: string[], matches: BracketMatch[]): LeagueRow[] {
  const wins: Record<string, number> = {}, draws: Record<string, number> = {}, played: Record<string, number> = {}, st: Record<string, TbStat> = {};
  const gw: Record<string, number> = {}, gl: Record<string, number> = {};
  ids.forEach(id => { wins[id] = 0; draws[id] = 0; played[id] = 0; gw[id] = 0; gl[id] = 0; st[id] = { gd: 0, gf: 0, ga: 0, beat: new Set(), wins: 0 }; });
  matches.forEach(m => {
    if (!m.winner || !m.a || !m.b || !st[m.a] || !st[m.b]) return;
    played[m.a]++; played[m.b]++;
    if (m.winner === DRAW) { draws[m.a]++; draws[m.b]++; }
    else if (st[m.winner]) { wins[m.winner]++; st[m.winner].wins = wins[m.winner]; st[m.winner].beat.add(m.winner === m.a ? m.b : m.a); }
    if (m.sa != null && m.sb != null) {
      const x = matchTotals(m);
      gw[m.a] += x.ga; gl[m.a] += x.gb; gw[m.b] += x.gb; gl[m.b] += x.ga;
      st[m.a].gd += x.pa - x.pb; st[m.b].gd += x.pb - x.pa;
      st[m.a].gf += x.pa; st[m.b].gf += x.pb;
      st[m.a].ga += x.pb; st[m.b].ga += x.pa;
    }
  });
  const lp = leaguePoints(t);
  const losses = (id: string) => played[id] - wins[id] - draws[id];
  const pts = (id: string) => Math.round((wins[id] * lp.win + draws[id] * lp.draw + losses(id) * lp.loss) * 100) / 100;
  const metric: Record<RankBy, (id: string) => number> = {
    points: pts, wins: (id) => wins[id], games: (id) => gw[id], gamePct: (id) => (gw[id] + gl[id] ? gw[id] / (gw[id] + gl[id]) : 0),
    gameDiff: (id) => gw[id] - gl[id], scored: (id) => st[id].gf, pointDiff: (id) => st[id].gd,
  };
  const main = metric[t.rankBy || 'points'] || pts;
  const tbs = effectiveTiebreakers(t);
  const manual = (id: string) => t.manualOrder?.[id] || 0;
  return ids.slice()
    .sort((x, y) => main(y) - main(x) || tbCompare(tbs, x, y, st) || manual(y) - manual(x) || wins[y] - wins[x] || (t.points[y] || 0) - (t.points[x] || 0))
    .map(id => ({ id, wins: wins[id], draws: draws[id], losses: losses(id), played: played[id], gd: st[id].gd, gf: st[id].gf, gamesWon: gw[id], gamesLost: gl[id], pts: pts(id) }));
}

/** Classement d'une poule round robin : victoires, puis différence de manches, puis points acquis.
 *  "played" (matchs joués) et la défaite qui s'en déduit (played - wins) sont exposés pour un vrai
 *  tableau de championnat (# / Équipe / J / G / P / Pts) plutôt qu'une seule colonne victoires. */
export function poolRRRanking(t: Tournament, pool: Pool): LeagueRow[] {
  const rows = leagueTable(t, pool.order.length ? pool.order : pool.playerIds, pool.rrmatches || []);
  const manual = pool.finalOrder;
  return manual ? rows.sort((a, b) => manual.indexOf(a.id) - manual.indexOf(b.id)) : rows;
}

/** Arrête le classement d'une poule à la main (avant la phase finale), même si tous ses matchs ne sont pas joués :
 *  abandon, retard, égalité à trancher. Les matchs restants ne sont plus à jouer ; « Annuler » revient en arrière. */
export function finalizePool(t: Tournament, poolId: string, order: string[]): boolean {
  if (t.status !== 'live' || t.finals) return false;
  const pool = t.pools.find(p => p.id === poolId);
  if (!pool || pool.phase === 'done') return false;
  if (order.length !== pool.playerIds.length || new Set(order).size !== order.length || !order.every(id => pool.playerIds.includes(id))) return false;
  snapshot(t);
  pool.finalOrder = order.slice();
  const ranked = order.filter(id => !t.disqualified.includes(id));
  pool.qualified = ranked.slice(0, clampQualifyPerPool(t.qualifyPerPool));
  pool.top1 = ranked[0] || null;
  pool.top2 = ranked[1] || null;
  pool.phase = 'done';
  return true;
}

/** Fin d'une poule round robin : toutes les rencontres jouées — classement, qualifiés, top1/top2. */
function checkPoolRoundRobinDone(t: Tournament, pool: Pool): void {
  if (pool.phase !== 'roundrobin') return;
  const ms = pool.rrmatches || [];
  if (!ms.length || !ms.every(m => m.winner || m.bye)) return;
  const rank = poolRRRanking(t, pool).map(r => r.id).filter(id => !t.disqualified.includes(id));
  pool.qualified = rank.slice(0, clampQualifyPerPool(t.qualifyPerPool));
  pool.top1 = rank[0] || null;
  pool.top2 = rank[1] || null;
  pool.phase = 'done';
}

function initSurvival(pool: Pool): void {
  if (pool.order.length < 2) { pool.top1 = pool.order[0] || null; pool.phase = 'done'; return; }
  pool.phase = 'survival';
  pool.wSurvivor = pool.order[0];
  pool.wIndex = 1;
  pool.wStreak = 0;
}

/**
 * Point d'entrée unique du lancement, quel que soit le format. Le format survival garde
 * exactement le comportement historique (poules). Les autres formats n'ont pas de poules :
 * le tournoi entier est directement la structure de compétition (bracket, rondes Swiss, parties BR).
 */
/** Formats à phase finale qui acceptent une phase de groupes optionnelle en amont. */
export const POOLED_FORMATS: TournamentFormat[] = ['single', 'double', 'roundrobin'];
/** Le tournoi passe-t-il par une phase de groupes ? Survival en a toujours ; les formats à phase
 *  finale en ont une dès que l'organisateur demande plus d'une poule. */
export function usesPools(t: Tournament): boolean {
  if (t.format === 'survival' || t.format === 'league' || !t.format) return true; // la Ligue a toujours sa poule (unique)
  return POOLED_FORMATS.indexOf(t.format) >= 0 && (t.nbPools || 1) > 1;
}

export function launchTournament(t: Tournament): void {
  if (t.format === 'survival' || !t.format) { launch(t); return; }
  // Phase de groupes optionnelle : si l'organisateur a demandé plusieurs poules, on les joue
  // d'abord ; les qualifiés se retrouvent ensuite en phase finale dans le format choisi par
  // l'organisateur (t.finalsFormat — libre, indépendant du format principal : des poules en
  // Bracket simple peuvent très bien envoyer leurs qualifiés vers une finale en Double élimination).
  // Ne JAMAIS l'écraser ici : newTournament() le fait déjà correspondre au format principal par
  // défaut si rien n'a été précisé, donc l'écraser reviendrait à annuler silencieusement tout choix
  // explicite fait à la création ou modifié ensuite (voir TournamentsService.update).
  if (usesPools(t)) {
    if (!t.pools.length) distributePools(t);
    // Chaque poule est jouée dans son mode (round robin, ou mini-bracket double / simple élimination selon le
    // format principal) ; les qualifiés rejoignent ensuite la phase finale. (L'ancien « bracket unique fusionné »,
    // qui sautait la phase de poules, n'est plus proposé — voir launchGroupedDoubleElim, conservé pour les
    // tournois déjà lancés sous ce mode.)
    launch(t);
    return;
  }
  snapshot(t);
  t.pools = []; // pas de poules hors survival — efface une éventuelle répartition prévisualisée avant le lancement
  const ids = t.players.map(p => p.id);
  t.players.forEach(p => { t.points[p.id] = t.points[p.id] || 0; });
  // Posé AVANT le montage du format : un format qui se termine immédiatement (ex. Swiss à
  // effectif impair réduit à des exempts) doit pouvoir écraser ce 'live' par 'finished' via
  // finishFinals — pas l'inverse.
  t.status = 'live';
  if (t.format === 'swiss') {
    t.finals = { format: 'swiss', rounds: [], roundCount: swissRoundCount(ids.length) };
    generateSwissRound(t); // peut déjà couronner le champion (cascade interne) pour un très petit effectif
  } else if (t.format === 'battle_royale') {
    const nGames = Math.max(1, t.nbPools || 3); // réutilise nbPools comme "nombre de parties" pour ce format (pas de poules ici)
    const heatSize = t.brHeatSize && t.brHeatSize >= 2 ? Math.floor(t.brHeatSize) : 0;
    const advance = t.brAdvance && heatSize ? Math.max(1, Math.min(Math.floor(t.brAdvance), heatSize - 1)) : 0;
    t.finals = {
      format: 'battle_royale',
      games: advance ? knockoutRound(ids, 1, heatSize) : buildBrGames(ids, nGames, t.brHeatSize),
      ...(advance ? { advance, heatSize } : {}),
      ...(t.brRank && t.brRank !== 'points' ? { rank: t.brRank } : {}),
      pointsTable: t.brPointsTable && t.brPointsTable.length ? t.brPointsTable : DEFAULT_BR_POINTS,
      killPoints: t.brKillPoints ?? 1,
    };
  } else if (t.format === 'roundrobin') {
    const rr = buildRoundRobin(ids, t.rrLegs);
    t.finals = { format: 'roundrobin', players: rr.players, matches: rr.matches };
    checkFinalsChampion(t); // couronne immédiatement les cas triviaux (0-1 match, ex. 1-2 joueurs)
  } else if (t.format === 'double') {
    t.finals = buildDoubleElim(ids, false, true);
    checkFinalsChampion(t);
  } else {
    t.finals = { format: 'single', bracket: withPlacements(t, buildBracket(ids, true)) };
    checkFinalsChampion(t);
  }
}

/** Parties d'un format à plusieurs. En séries, chaque manche répartit tout le monde, en décalant d'une manche à
 *  l'autre pour qu'on ne retombe pas toujours contre les mêmes. */
export function buildBrGames(ids: string[], rounds: number, heatSize?: number): BRGame[] {
  const size = heatSize && heatSize >= 2 && heatSize < ids.length ? Math.floor(heatSize) : 0;
  const games: BRGame[] = [];
  for (let r = 0; r < rounds; r++) {
    if (!size) { games.push({ id: uid(), ranking: null, kills: null }); continue; }
    const count = Math.ceil(ids.length / size);
    const heats: string[][] = Array.from({ length: count }, () => []);
    ids.forEach((id, i) => heats[(i + r * Math.floor(i / count)) % count].push(id));
    heats.forEach((playerIds, h) => games.push({ id: uid(), ranking: null, kills: null, playerIds, round: r + 1, heat: h + 1 }));
  }
  return games;
}

/** Un tour d'élimination : les joueurs répartis en séries de `size` au plus (une seule série = la finale). */
function knockoutRound(ids: string[], round: number, size: number): BRGame[] {
  const count = Math.max(1, Math.ceil(ids.length / size));
  const heats: string[][] = Array.from({ length: count }, () => []);
  ids.forEach((id, i) => heats[i % count].push(id));
  return heats.map((playerIds, h) => ({ id: uid(), ranking: null, kills: null, playerIds, round, heat: h + 1 }));
}

/** Tour terminé : la série unique couronne son premier ; sinon les premiers de chaque série jouent le tour suivant. */
function advanceKnockout(t: Tournament, f: BattleRoyaleFinals): void {
  const round = f.games[f.games.length - 1].round!;
  const current = f.games.filter(g => g.round === round);
  if (!current.every(g => g.ranking)) return;
  if (current.length === 1) { finishFinals(t, current[0].ranking![0] ?? null); return; }
  // Au moins un éliminé par série, sinon un petit effectif ne se réduirait jamais.
  const lists = current.map(g => g.ranking!.filter(id => !t.disqualified.includes(id)).slice(0, Math.max(1, Math.min(f.advance!, (g.playerIds?.length ?? 2) - 1))));
  const next: string[] = [];
  for (let rank = 0; rank < f.advance!; rank++) lists.forEach(l => { if (l[rank]) next.push(l[rank]); });
  if (next.length < 2) { finishFinals(t, next[0] ?? current[0].ranking![0] ?? null); return; }
  f.games.push(...knockoutRound(next, round + 1, f.heatSize!));
}

/** Active les matchs de classement demandés (hors Survival, dont la cagnotte ne les prévoit pas). */
function withPlacements(t: Tournament, bracket: Bracket): Bracket {
  if (t.format && t.format !== 'survival' && (t.placementMax || 3) > 3) { bracket.maxPlace = t.placementMax; propagateBracket(bracket); }
  return bracket;
}

/** Toutes les rencontres d'un arbre : tours, petite finale et arbres de classement. */
export function bracketMatches(b: Bracket): BracketMatch[] {
  return b.rounds.flat()
    .concat(b.thirdPlace ? [b.thirdPlace] : [])
    .concat(...(b.subs || []).map(s => bracketMatches(s.bracket)));
}

/* ---------- Bracket générique (élimination directe) ---------- */

function nextPow2(n: number): number { let p = 1; while (p < n) p *= 2; return p; }

/** Ordre de placement standard d'un arbre à `size` places, construit par miroirs successifs :
 *  chaque paire de places somme à size+1, si bien que les têtes de série 1 et 2 ne peuvent se
 *  rencontrer qu'en finale. C'est aussi ce qui RÉPARTIT les exempts : avec 23 joueurs sur 32 places,
 *  les 9 places vides tombent aux quatre coins de l'arbre au lieu d'être toutes groupées en tête
 *  (l'appariement naïf i / P-1-i les entassait dans la moitié haute). */
function seedSlots(size: number): number[] {
  let arr = [1, 2];
  while (arr.length < size) {
    const sum = arr.length * 2 + 1;
    const next: number[] = [];
    for (const seed of arr) { next.push(seed); next.push(sum - seed); }
    arr = next;
  }
  return arr;
}

/** @param compact Si vrai, personne n'est exempt au 1er tour tant que l'effectif de CE tour est pair
 *  — appariement séquentiel (1v2, 3v4…), un seul exempt tournant au tour suivant dès qu'un effectif
 *  intermédiaire devient impair (jamais au 1er tour si l'effectif de départ est pair). Sinon (défaut),
 *  comportement historique : complété à la puissance de 2 supérieure par placement en tête de série
 *  (seedSlots), les exempts nécessaires concentrés au 1er tour. Utilisé pour le format principal
 *  Bracket simple (launchTournament/startFinals) ET pour le bracket de repêchage Survival
 *  (pool.lBracket, voir startLosers) : dans les deux cas un maximum de joueurs joue dès le 1er tour. */
export function buildBracket(ids: string[], compact = false): Bracket {
  const q = ids.slice();
  let round0: BracketMatch[];
  if (compact) {
    round0 = [];
    for (let i = 0; i < q.length; i += 2) {
      const a = q[i] ?? null;
      const b = q[i + 1] ?? null;
      const m: BracketMatch = { id: uid(), a, b, winner: null, bye: !a || !b };
      if (m.bye) m.winner = a || b;
      round0.push(m);
    }
  } else {
    // Minimum 2 places : à un seul participant, nextPow2 renvoie 1 et le tour initial appariait le
    // joueur avec lui-même au lieu de le déclarer exempt.
    const P = Math.max(2, nextPow2(q.length));
    const slots = seedSlots(P); // le n-ième participant de la liste est la tête de série n
    round0 = [];
    for (let i = 0; i < P / 2; i++) {
      const a = q[slots[2 * i] - 1] ?? null;
      const b = q[slots[2 * i + 1] - 1] ?? null;
      const m: BracketMatch = { id: uid(), a, b, winner: null, bye: !a || !b };
      if (m.bye) m.winner = a || b;
      round0.push(m);
    }
  }
  const rounds: BracketMatch[][] = [round0];
  let size = round0.length;
  while (size > 1) {
    const nextSize = Math.ceil(size / 2);
    const round: BracketMatch[] = Array.from({ length: nextSize }, () => ({ id: uid(), a: null, b: null, winner: null, bye: false }));
    // Effectif impair (compact uniquement, jamais en historique où chaque tour est déjà une
    // puissance de 2) : le dernier match du tour précédent n'a pas de "partenaire" pour ce tour-ci —
    // son vainqueur avance seul, exempt structurel résolu dès qu'il est connu (voir resolveBye,
    // appelé par propagateBracket).
    if (size % 2 === 1) round[nextSize - 1].b = BYE;
    rounds.push(round);
    size = nextSize;
  }
  // Une demi-finale n'existe que si le round precedant la finale compte deux matchs (P >= 4) —
  // a P = 2 il n'y a que la finale, personne a departager pour la 3e place.
  const semis = rounds.length >= 2 ? rounds[rounds.length - 2] : null;
  // Egalement absente si l'une des deux demi-finales est un bye (ex. 3 participants -> P=4, une
  // demi n'a qu'un seul vrai joueur) : il n'y aurait alors qu'un seul perdant reel a en departager,
  // jamais deux -> mieux vaut ne pas creer un match qui resterait pour toujours injouable.
  // Bracket compact : l’exempt d’un tour de taille impaire n’est pas encore marque `bye` a ce stade
  // (il ne l’est qu’a la propagation, quand son unique joueur arrive) mais son 2e emplacement vaut deja
  // BYE : sans ce test, une « petite finale » fantome etait creee pour 6, 10, 12 joueurs…
  const isByeMatch = (m: BracketMatch) => m.bye || m.a === BYE || m.b === BYE;
  const thirdPlace = semis && semis.length === 2 && !isByeMatch(semis[0]) && !isByeMatch(semis[1])
    ? { id: uid(), a: null, b: null, winner: null, bye: false } : null;
  const bracket: Bracket = { rounds, thirdPlace };
  propagateBracket(bracket);
  return bracket;
}

export function propagateBracket(bracket: Bracket): void {
  const rounds = bracket.rounds;
  // resolveBye avant de propager : un tour compact (voir buildBracket) peut avoir un match pré-câblé
  // exempt (b: BYE, vainqueur inconnu à la construction) — résolu dès que son unique participant réel
  // arrive du tour précédent. Traité tour par tour, dans l'ordre : chaque tour ne peut recevoir un
  // gagnant que du précédent, déjà traité, donc une seule passe suffit à tout faire cascader.
  for (let r = 0; r < rounds.length; r++) {
    rounds[r].forEach((m) => resolveBye(m));
    if (r + 1 >= rounds.length) continue;
    rounds[r].forEach((m, i) => {
      if (m.winner) {
        const target = rounds[r + 1][Math.floor(i / 2)];
        if (i % 2 === 0) placeSlot(target, 0, m.winner); else placeSlot(target, 1, m.winner);
      }
    });
  }
  // Petite finale : les deux perdants de demi-finale, des que les deux resultats sont connus. Un
  // demi decide par un bye (pas de vrai 4e participant) ne fournit pas de perdant legitime.
  if (bracket.thirdPlace && rounds.length >= 2) {
    const semis = rounds[rounds.length - 2];
    if (semis.length === 2) {
      const loserOf = (m: BracketMatch) => (m.winner && !m.bye ? (m.winner === m.a ? m.b : m.a) : null);
      bracket.thirdPlace.a = loserOf(semis[0]);
      bracket.thirdPlace.b = loserOf(semis[1]);
    }
  }
  // Matchs de classement : les perdants d'un tour entièrement joué s'affrontent pour les places qui suivent les survivants.
  if (bracket.maxPlace && bracket.maxPlace > 3) {
    for (let r = 0; r < rounds.length - 2; r++) {
      const start = (bracket.basePlace || 1) + rounds[r].length;
      if (start >= bracket.maxPlace || bracket.subs?.some(s => s.round === r) || !rounds[r].every(m => m.winner)) continue;
      const losers = rounds[r].map(m => (m.bye ? null : m.winner === m.a ? m.b : m.a)).filter((id): id is string => !!id && id !== BYE);
      if (losers.length < 2) continue;
      const sub = buildBracket(losers, true);
      sub.basePlace = start;
      sub.maxPlace = bracket.maxPlace;
      (bracket.subs || (bracket.subs = [])).push({ round: r, bracket: sub });
    }
    bracket.subs?.forEach(s => propagateBracket(s.bracket));
  }
}

export function bracketChampion(bracket: Bracket | null): string | null {
  if (!bracket || !bracket.rounds.length) return null;
  const last = bracket.rounds[bracket.rounds.length - 1][0];
  return last.winner || null;
}

export function nextBracketMatch(bracket: Bracket | null): { match: BracketMatch } | null {
  if (!bracket) return null;
  for (const round of bracket.rounds)
    for (const m of round)
      if (m.a && m.b && !m.winner && !m.bye) return { match: m };
  return null;
}

/* ---------- Match courant ---------- */

export interface CurrentMatch { a: string; b: string; stage: Stage; streak: number; matchId?: string; }

export function currentMatch(pool: Pool): CurrentMatch | null {
  if (pool.phase === 'survival') return { a: pool.wSurvivor!, b: pool.order[pool.wIndex], stage: 'survival', streak: pool.wStreak };
  if (pool.phase === 'losers') {
    const nm = nextBracketMatch(pool.lBracket);
    return nm ? { a: nm.match.a!, b: nm.match.b!, stage: 'losers', streak: 0, matchId: nm.match.id } : null;
  }
  if (pool.phase === 'poolFinal') return { a: pool.wChampion!, b: pool.lChampion!, stage: 'poolFinal', streak: 0 };
  if (pool.phase === 'roundrobin') {
    // Toutes les rencontres d'une poule round robin sont équivalentes : même catégorie de points
    // que le bracket vainqueurs (survWin), et elles alimentent donc aussi le bonus striker.
    const m = (pool.rrmatches || []).find(x => x.a && x.b && !x.winner && !x.bye);
    return m ? { a: m.a!, b: m.b!, stage: 'survival', streak: pool.streaks[m.a!] || 0, matchId: m.id } : null;
  }
  if (pool.phase === 'single') {
    // Mini-bracket à élimination directe : tous les matchs au tarif « victoire en poule » (survWin).
    const nm = nextBracketMatch(pool.sbracket);
    return nm ? { a: nm.match.a!, b: nm.match.b!, stage: 'survival', streak: pool.streaks[nm.match.a!] || 0, matchId: nm.match.id } : null;
  }
  if (pool.phase === 'double') {
    const f = pool.dbracket; if (!f) return null;
    const playable = (arr: BracketMatch[]) => arr.find(x => x.a && x.b && !x.winner && !x.bye && x.a !== BYE && x.b !== BYE);
    // Bracket vainqueurs → survWin, bracket perdants → loserWin, grande finale (+ reset) → poolFinalWin : mêmes catégories que le mode Survival classique.
    let m = playable(f.wb.flat()); let stage: Stage = 'survival';
    if (!m) { m = playable(f.lb.flat()); stage = 'losers'; }
    if (!m && !f.noFinal) { m = playable(f.gf2 ? [f.gf, f.gf2] : [f.gf]); stage = 'poolFinal'; }
    return m ? { a: m.a!, b: m.b!, stage, streak: pool.streaks[m.a!] || 0, matchId: m.id } : null;
  }
  return null;
}

function stagePoints(t: Tournament, stage: Stage): number {
  const s = t.scoring;
  return ({ survival: s.survWin, losers: s.loserWin, poolFinal: s.poolFinalWin, finals: s.finalsWin } as Record<string, number>)[stage] || 0;
}

function award(t: Tournament, playerId: string, pts: number): void {
  t.points[playerId] = Math.round(((t.points[playerId] || 0) + pts) * 100) / 100;
}

/* ---------- Matchs nuls ---------- */

/** « Vainqueur » d'un match nul : le match est joué, personne ne l'a gagné. */
export const DRAW = '__draw__';
/** Points d'un classement de championnat (hors barème Survival). */
export const LEAGUE_WIN = 3;
export const LEAGUE_DRAW = 1;

/** Le nul n'existe que dans les formats à points (championnat : poule ou phase finale en Round Robin), jamais dans un arbre
 *  à élimination ni en Swiss, et jamais en Survival (son barème récompense uniquement des victoires). La Ligue, championnat
 *  suivi de playoffs, l'autorise dans sa poule — pas dans ses playoffs. */
export function drawsAllowed(t: Tournament, poolId: string): boolean {
  if (t.format === 'survival' || !t.format) return false;
  if (poolId === 'finals') return t.finals?.format === 'roundrobin' || t.finals?.format === 'swiss';
  const pool = t.pools.find(p => p.id === poolId);
  return !!pool && pool.phase === 'roundrobin';
}

/** Vainqueur retenu pour un score saisi : le côté qui a le plus de manches ; à égalité, seul un nul explicite et autorisé
 *  passe (null = saisie refusée). Sans score, le vainqueur désigné (forfait, clic sur un nom). */
function decideWinner(allowDraw: boolean, a: string, b: string, winnerId: string, sa: number, sb: number): string | null {
  if (winnerId === DRAW) return allowDraw && sa === sb ? DRAW : null;
  if (sa || sb) return sa === sb ? null : sa > sb ? a : b;
  return winnerId === a || winnerId === b ? winnerId : null;
}

/** Une rencontre précise d'une poule, encore à jouer — pour saisir un score sans attendre que ce soit « son tour ».
 *  Seuls les formats dont les rencontres sont connues d'avance le permettent (championnat, bracket de poule) ; en
 *  Survival et en repêchage, chaque affiche dépend du résultat de la précédente. */
export function poolMatch(pool: Pool, matchId: string): CurrentMatch | null {
  const open = (m: BracketMatch | undefined): m is BracketMatch => !!m && !!m.a && !!m.b && !m.winner && !m.bye && m.a !== BYE && m.b !== BYE;
  const found = (m: BracketMatch | undefined, stage: Stage): CurrentMatch | null =>
    open(m) ? { a: m.a!, b: m.b!, stage, streak: pool.streaks[m.a!] || 0, matchId: m.id } : null;
  if (pool.phase === 'roundrobin') return found((pool.rrmatches || []).find(x => x.id === matchId), 'survival');
  if (pool.phase === 'single') return found(pool.sbracket?.rounds.flat().find(x => x.id === matchId), 'survival');
  if (pool.phase === 'double') {
    const f = pool.dbracket; if (!f) return null;
    const wb = f.wb.flat().find(x => x.id === matchId);
    if (wb) return found(wb, 'survival');
    const lb = f.lb.flat().find(x => x.id === matchId);
    if (lb) return found(lb, 'losers');
    return f.noFinal ? null : found([f.gf, ...(f.gf2 ? [f.gf2] : [])].find(x => x.id === matchId), 'poolFinal');
  }
  return null;
}

/* ---------- Résultat (poules) ---------- */

export function reportResult(t: Tournament, poolId: string, winnerId: string, sa = 0, sb = 0, reason?: string, sets?: SetScore[], matchId?: string): { winnerId: string; loserId: string; pts: number; stage: Stage } | null {
  const pool = t.pools.find(p => p.id === poolId);
  if (!pool) return null;
  const m = matchId ? poolMatch(pool, matchId) : currentMatch(pool);
  if (!m) return null;
  const played = normalizeSets(sets);
  if (played) [sa, sb] = scoreFromSets(t, played);
  const decided = decideWinner(drawsAllowed(t, pool.id), m.a, m.b, winnerId, sa, sb);
  if (!decided) return null;
  winnerId = decided;
  const drawn = winnerId === DRAW;

  snapshot(t);
  const loserId = drawn ? '' : winnerId === m.a ? m.b : m.a;
  const pts = drawn ? 0 : stagePoints(t, m.stage);
  if (!drawn) award(t, winnerId, pts);
  t.log.push({ id: uid(), poolId, stage: m.stage, a: m.a, b: m.b, winner: winnerId, pts, ts: Date.now(), sa, sb, ...(played ? { sets: played } : {}), ...(m.matchId ? { matchId: m.matchId } : {}), ...(reason ? { reason } : {}) });

  // Bonus striker : série de t.streakLength (3 OU 5, un seul palier actif par tournoi) victoires
  // d'affilée sur le "bracket vainqueurs" de la poule (stage 'survival', que la poule soit en mode
  // classique ou double élim) — une seule fois par joueur dans la poule.
  if (drawn) { pool.streaks[m.a] = 0; pool.streaks[m.b] = 0; }
  else if (m.stage === 'survival') {
    pool.streaks[winnerId] = (pool.streaks[winnerId] || 0) + 1;
    pool.streaks[loserId] = 0;
    const streak = pool.streaks[winnerId];
    const streakLength = t.streakLength || DEFAULT_STREAK_LENGTH;
    if (streak >= streakLength && t.scoring.streakBonus > 0 && !pool.streakAwarded[winnerId]) {
      pool.streakAwarded[winnerId] = true;
      award(t, winnerId, t.scoring.streakBonus);
      t.log.push({ id: uid(), poolId, stage: 'streakBonus', a: winnerId, b: null, winner: winnerId, pts: t.scoring.streakBonus, ts: Date.now(), reason: `Série de ${streakLength} victoires` });
    }
  }

  if (pool.phase === 'roundrobin') {
    const match = (pool.rrmatches || []).find(x => x.id === m.matchId);
    if (match) { match.winner = winnerId; if (sa || sb || drawn) { match.sa = sa; match.sb = sb; } if (played) match.sets = played; }
    checkPoolRoundRobinDone(t, pool);
  } else if (pool.phase === 'single') {
    const match = pool.sbracket?.rounds.flat().find(x => x.id === m.matchId);
    if (match) { match.winner = winnerId; if (sa || sb) { match.sa = sa; match.sb = sb; } if (played) match.sets = played; propagateBracket(pool.sbracket!); }
    checkPoolSingleDone(pool);
  } else if (pool.phase === 'double') {
    const f = pool.dbracket!;
    const match = ([] as BracketMatch[]).concat(f.wb.flat(), f.lb.flat(), [f.gf], f.gf2 ? [f.gf2] : []).find(x => x.id === m.matchId);
    if (match) { match.winner = winnerId; if (sa || sb) { match.sa = sa; match.sb = sb; } if (played) match.sets = played; propagateDouble(f); }
    checkPoolDoubleChampion(pool);
  } else if (m.stage === 'survival') {
    pool.wLosers.push(loserId);
    if (winnerId === pool.wSurvivor) pool.wStreak++;
    else { pool.wSurvivor = winnerId; pool.wStreak = 1; }
    pool.wBestStreak[winnerId] = Math.max(pool.wBestStreak[winnerId] || 0, pool.wStreak);
    pool.wIndex++;
    if (pool.wIndex >= pool.order.length) { pool.wChampion = pool.wSurvivor; startLosers(pool); }
  } else if (m.stage === 'losers') {
    const nm = nextBracketMatch(pool.lBracket);
    if (nm) { nm.match.winner = winnerId; propagateBracket(pool.lBracket!); }
    const champ = bracketChampion(pool.lBracket);
    if (champ) { pool.lChampion = champ; pool.phase = 'poolFinal'; }
  } else if (m.stage === 'poolFinal') {
    pool.top1 = winnerId; pool.top2 = loserId; pool.phase = 'done';
  }
  // Phase finale en mode Survival (voir startFinalsSurvivalPool) : cette poule EST la phase finale,
  // contrairement aux poules de qualification normales — reportResult() ne couronne jamais de
  // champion pour celles-ci (checkFinalsChampion() n'est appelé que par reportFinals), donc il faut
  // le faire explicitement ici dès que cette poule particulière est résolue.
  if (t.finals && t.finals.format === 'survival' && pool.phase === 'done' && pool.top1) {
    finishFinals(t, pool.top1);
  }
  return { winnerId, loserId, pts, stage: m.stage };
}

function startLosers(pool: Pool): void {
  const losers = pool.wLosers.slice();
  if (losers.length === 0) { pool.top1 = pool.wChampion; pool.phase = 'done'; }
  else if (losers.length === 1) { pool.lChampion = losers[0]; pool.phase = 'poolFinal'; }
  else {
    pool.phase = 'losers';
    // Compact : un maximum de joueurs alignés dès le 1er tour (pas d’exempt tant que l’effectif est pair), comme le bracket simple.
    pool.lBracket = buildBracket(losers, true);
    const champ = bracketChampion(pool.lBracket);
    if (champ) { pool.lChampion = champ; pool.phase = 'poolFinal'; }
  }
}

/* ---------- Phase finale (3 formats) ---------- */

export function allPoolsDone(t: Tournament): boolean {
  return t.pools.length > 0 && t.pools.every(p => p.phase === 'done');
}

/** Ordre d'arrivée complet d'une poule Survival classique ou Double élimination terminée : les deux
 *  finalistes d'abord (top1 puis top2, désignés par la finale de poule / la grande finale), puis tous
 *  les autres par points gagnés DANS cette poule (journal : survWin/loserWin/poolFinalWin, bonus
 *  striker compris — jamais t.points, qui continue de bouger en phase finale), puis victoires, puis
 *  ordre de passage. Même critère que le tableau de classement affiché (poolRanking côté API) : on ne
 *  voit pas un ordre et n'en qualifie pas un autre. Sert à qualifier plus de deux joueurs par poule
 *  dans ces deux modes (le Round Robin a son propre classement, voir poolRRRanking). */
export function poolFinishOrder(t: Tournament, pool: Pool): string[] {
  if (pool.finalOrder) return pool.finalOrder.slice();
  const ids = pool.order.length ? pool.order : pool.playerIds;
  const pts: Record<string, number> = {}, wins: Record<string, number> = {};
  t.log.forEach(l => {
    if (l.poolId !== pool.id) return;
    pts[l.winner] = (pts[l.winner] || 0) + l.pts;
    if (l.a && l.b) wins[l.winner] = (wins[l.winner] || 0) + 1;
  });
  const finalists = [pool.top1, pool.top2].filter((id): id is string => !!id);
  // Hors Survival, pas de barème : victoires, puis différence de manches, puis confrontation directe.
  const survival = t.format === 'survival' || !t.format;
  const st: Record<string, TbStat> = {};
  ids.forEach(id => { st[id] = { gd: 0, gf: 0, ga: 0, beat: new Set() }; });
  t.log.forEach(l => {
    if (l.poolId !== pool.id || !l.a || !l.b || !st[l.a] || !st[l.b]) return;
    if (st[l.winner]) st[l.winner].beat.add(l.winner === l.a ? l.b : l.a);
    const sa = l.sa || 0, sb = l.sb || 0;
    st[l.a].gd += sa - sb; st[l.b].gd += sb - sa;
  });
  const compare = (x: string, y: string) => survival
    ? (pts[y] || 0) - (pts[x] || 0) || (wins[y] || 0) - (wins[x] || 0)
    : (wins[y] || 0) - (wins[x] || 0) || tbCompare(['gd', 'h2h'], x, y, st);
  const rest = ids.filter(id => !finalists.includes(id))
    .map((id, i) => ({ id, i }))
    .sort((x, y) => compare(x.id, y.id) || x.i - y.i)
    .map(x => x.id);
  return [...finalists, ...rest];
}

/** Qualifiés d'une poule pour la phase finale, dans l'ordre de classement, au plus qualifyPerPool
 *  (borné par l'effectif de la poule). Round Robin : liste posée à la fin de la poule
 *  (checkPoolRoundRobinDone). Survival classique / Double élimination : dérivée à la demande de
 *  l'ordre d'arrivée (poolFinishOrder), donc valable aussi pour d'anciennes poules déjà terminées.
 *  Un joueur disqualifié est passé et remplacé par le suivant du classement. */
export function poolQualified(t: Tournament, pool: Pool): string[] {
  const n = clampQualifyPerPool(t.qualifyPerPool);
  if (pool.qualified && pool.qualified.length) return pool.qualified.slice(0, n);
  if (pool.phase !== 'done') return [];
  return poolFinishOrder(t, pool).filter(id => !t.disqualified.includes(id)).slice(0, n);
}

export function qualifiers(t: Tournament): string[] {
  const perPool = t.pools.map(p => poolQualified(t, p));
  // Un joueur disqualifié ne doit jamais accéder à la phase finale, même s'il a
  // terminé top1/top2 de sa poule via un forfait adverse antérieur.
  // Serpentin : les 1ers dans l'ordre des poules, les 2es en ordre inverse, etc. — évite que deux
  // qualifiés d'une même poule se retrouvent systématiquement du même côté du bracket.
  // Borné par la plus grande liste réellement qualifiée (pas par `n`, qui n'a plus de plafond
  // arbitraire depuis clampQualifyPerPool) : sinon un qualifyPerPool démesuré ferait tourner cette
  // boucle pour rien après que perPool s'est déjà tarie.
  const cap = perPool.reduce((m, q) => Math.max(m, q.length), 0);
  const out: string[] = [];
  for (let rank = 0; rank < cap; rank++) {
    const row = perPool.map(q => q[rank]).filter(Boolean) as string[];
    out.push(...(rank % 2 === 1 ? row.reverse() : row));
  }
  return out.filter(id => !t.disqualified.includes(id));
}

/** Têtes de série des playoffs d'une ligue jouée en plusieurs poules. Les qualifiés sont rangés rang par rang (tous les 1ers,
 *  puis tous les 2es…), la rangée étant décalée d'un cran de plus à chaque rang selon l'arrangement essayé : on retient celui
 *  qui oppose le moins possible deux joueurs d'une même poule au premier tour (aucun avec deux poules, au mieux sinon). */
function leagueSeeds(t: Tournament): string[] {
  const perPool = t.pools.map(p => poolQualified(t, p).filter(id => !t.disqualified.includes(id)));
  if (perPool.length < 2) return qualifiers(t);
  const poolOf = new Map<string, number>();
  t.pools.forEach((p, i) => p.playerIds.forEach(id => poolOf.set(id, i)));
  const cap = perPool.reduce((m, q) => Math.max(m, q.length), 0);
  let best: string[] = [], bestConflicts = Infinity;
  for (let shift = 0; shift < perPool.length; shift++) {
    const ids: string[] = [];
    for (let rank = 0; rank < cap; rank++) {
      const row = perPool.map(q => q[rank]).filter((id): id is string => !!id);
      const k = row.length ? (rank * shift) % row.length : 0;
      ids.push(...row.slice(k), ...row.slice(0, k));
    }
    const conflicts = buildBracket(ids, false).rounds[0].filter(m => !m.bye && m.a && m.b && poolOf.get(m.a) === poolOf.get(m.b)).length;
    if (conflicts < bestConflicts) { best = ids; bestConflicts = conflicts; }
  }
  return best;
}

/** Comme qualifiers(), mais scindé en deux moitiés — voir startFinals (finalsFormat 'double') et
 *  buildDoubleElimSeeded : les mieux classés de chaque poule ("top", moitié supérieure arrondie au-
 *  dessus si effectif impair) entrent dans le bracket vainqueurs comme d'habitude ; les moins bien
 *  classés ("bottom") entrent DIRECTEMENT dans le bracket perdants, comme s'ils avaient déjà perdu
 *  une fois — évite de rejouer d'entrée les confrontations déjà vues en poule, et récompense la
 *  meilleure moitié de poule par un vrai avantage (une défaite de plus en réserve) plutôt qu'un
 *  simple ordre de tête de série. Chaque moitié est ordonnée poule par poule, rang par rang (A,B,C,D,
 *  A,B,C,D…) avant le placement en tête de série (seedSlots, dans buildDoubleElimSeeded) : deux
 *  qualifiés d'une même poule ne peuvent donc jamais se retrouver l'un contre l'autre au 1er tour de
 *  leur moitié. */
export function qualifiersSplit(t: Tournament): { top: string[]; bottom: string[] } {
  const perPool = t.pools.map(p => poolQualified(t, p));
  const topPerPool = perPool.map(q => q.slice(0, Math.ceil(q.length / 2)));
  const bottomPerPool = perPool.map(q => q.slice(Math.ceil(q.length / 2)));
  const interleave = (rows: string[][]): string[] => {
    const cap = rows.reduce((m, r) => Math.max(m, r.length), 0);
    const out: string[] = [];
    for (let rank = 0; rank < cap; rank++) rows.forEach(row => { if (row[rank]) out.push(row[rank]); });
    return out;
  };
  const isQualified = (id: string) => !t.disqualified.includes(id);
  return {
    top: interleave(topPerPool).filter(isQualified),
    bottom: interleave(bottomPerPool).filter(isQualified),
  };
}

/** Calendrier round robin par journées (méthode du cercle) : une place fixe, les autres tournent d'un
 *  cran à chaque ronde — chaque ronde, tout le monde joue une fois et jamais deux fois le même
 *  adversaire sur l'ensemble des rondes renvoyées. Effectif impair : une place "repos" par ronde,
 *  retirée du résultat (indices ≥ n). Renvoie des index (0-based) dans `ids`, jamais plus de n-1 rondes
 *  (n pair) ou n rondes (n impair, une place de repos par ronde). Même algorithme que la fonction du
 *  même nom côté web (Spa.tsx, regroupement d'affichage) — gardé identique pour qu'un calendrier
 *  limité ici (format Ligue) corresponde exactement au regroupement par journée affiché là-bas. */
function roundRobinSchedule(n: number): [number, number][][] {
  const size = n % 2 === 0 ? n : n + 1;
  const arr = Array.from({ length: size }, (_, i) => i);
  const rounds: [number, number][][] = [];
  for (let r = 0; r < size - 1; r++) {
    const round: [number, number][] = [];
    for (let i = 0; i < size / 2; i++) {
      const a = arr[i], b = arr[size - 1 - i];
      if (a < n && b < n) round.push([a, b]);
    }
    rounds.push(round);
    arr.splice(1, 0, arr.pop()!); // rotation : la place 0 reste fixe, les autres tournent
  }
  return rounds;
}

/** Calendriers construits à la main (pas une formule générique) pour les effectifs de Ligue où la
 *  méthode du cercle générique ne correspond pas à ce qui a été réglé avec l'organisateur — 3 journées
 *  de 2 manches chacune (6 manches au total, un adversaire différent par manche), pas 1 manche par
 *  journée. Indices 0-based, position dans `ids` (déjà mélangé avant le tirage de la poule — voir
 *  distributePools/shuffleOrder). Round 6 (2e manche de la 3e journée) oppose volontairement les rangs
 *  adjacents (1-2, 3-4…) — décidé tel quel, pas un sous-produit de l'algorithme. Prend le pas sur
 *  `leagueRounds`/maxRounds pour l'effectif concerné : le nombre de journées n'est alors plus réglable
 *  (toujours 3, voir buildRoundRobin), seul `rrLegs` (aller-retour) reste un choix de l'organisateur. */
const LEAGUE_FIXED_SCHEDULES: Record<number, [number, number][][]> = {
  16: [
    [[0, 15], [4, 11], [1, 14], [5, 10], [2, 13], [6, 9], [3, 12], [7, 8]],
    [[0, 4], [11, 15], [1, 5], [10, 14], [2, 6], [9, 13], [3, 7], [8, 12]],
    [[0, 10], [7, 13], [1, 11], [6, 12], [2, 8], [5, 15], [3, 9], [4, 14]],
    [[0, 7], [10, 13], [1, 6], [11, 12], [2, 5], [8, 15], [3, 4], [9, 14]],
    [[0, 8], [1, 9], [2, 10], [3, 11], [4, 12], [5, 13], [6, 14], [7, 15]],
    [[0, 1], [8, 9], [2, 3], [10, 11], [4, 5], [12, 13], [6, 7], [14, 15]],
  ],
};
function leagueFixedSchedule(n: number): [number, number][][] | null { return LEAGUE_FIXED_SCHEDULES[n] || null; }

/** Round robin complet (chacun affronte tous les autres, `legs` fois), ou — `maxRounds` posé (format
 *  Ligue) — soit la table figée de l'effectif (voir LEAGUE_FIXED_SCHEDULES, prioritaire), soit à défaut
 *  seulement les `maxRounds` premières journées de roundRobinSchedule : chacun n'affronte alors qu'un
 *  adversaire différent par journée, pas la totalité des autres (« match direct »). Dès que `legs`
 *  dépasse 1 (aller-retour), la ligue joue en revanche le round robin complet, `legs` fois : la limite
 *  de journées (figée ou non) ne s'applique plus (répéter des journées déjà couvertes n'aurait pas de sens). */
function buildRoundRobin(ids: string[], legs = 1, maxRounds?: number): { players: string[]; matches: BracketMatch[] } {
  if (maxRounds && maxRounds > 0 && clampLegs(legs) === 1) {
    const fixed = leagueFixedSchedule(ids.length);
    const schedule = fixed || roundRobinSchedule(ids.length).slice(0, Math.floor(maxRounds));
    const matches: BracketMatch[] = [];
    schedule.forEach((round, ri) => {
      round.forEach(([ia, ib]) => { matches.push({ id: uid(), a: ids[ia], b: ids[ib], winner: null, bye: false, round: ri + 1 }); });
    });
    return { players: ids.slice(), matches };
  }
  const matches: BracketMatch[] = [];
  const n = clampLegs(legs);
  for (let leg = 1; leg <= n; leg++)
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        // Un tour sur deux, les côtés sont inversés (match retour).
        const [a, b] = leg % 2 === 0 ? [ids[j], ids[i]] : [ids[i], ids[j]];
        matches.push({ id: uid(), a, b, winner: null, bye: false, ...(n > 1 ? { leg } : {}) });
      }
  return { players: ids.slice(), matches };
}

/** Classement round robin : victoires, puis les critères de départage choisis (voir Tournament.tiebreakers), puis points.
 *  La confrontation directe ne tranche qu'entre deux joueurs qui se sont affrontés — un blocage à 3+ retombe sur le
 *  critère suivant, comme la plupart des règlements amateurs qui n'ouvrent pas de mini-poule. */
export function rrRanking(t: Tournament): LeagueRow[] {
  if (!t.finals || t.finals.format !== 'roundrobin') return [];
  return leagueTable(t, t.finals.players, t.finals.matches);
}

function placeSlot(m: BracketMatch, slot: 0 | 1, val: string | null): boolean {
  const key = slot ? 'b' : 'a';
  if (m[key] == null && val != null) { m[key] = val; return true; }
  return false;
}

function resolveBye(m: BracketMatch): boolean {
  if (m.winner) return false;
  const aB = m.a === BYE, bB = m.b === BYE;
  const aR = !!m.a && !aB, bR = !!m.b && !bB;
  if (aR && bB) { m.winner = m.a; m.bye = true; return true; }
  if (bR && aB) { m.winner = m.b; m.bye = true; return true; }
  if (aB && bB) { m.winner = BYE; m.bye = true; return true; }
  return false;
}

/** @param adjacentPairing Pairage séquentiel (ids[2i]/ids[2i+1]) au lieu du placement par tête de
 *  série habituel — utilisé pour le bracket de poules fusionné (voir groupedDoubleElimIds) : la
 *  liste y est déjà construite pour que des voisins immédiats appartiennent à la même poule, un
 *  placement par tête de série mélangerait les poules dès le 1er tour au lieu de les laisser se
 *  résoudre en interne avant de se rencontrer. */
function buildDoubleElim(ids: string[], adjacentPairing = false, compact = false): DoubleFinals {
  if (compact && ids.length >= 3) return buildDoubleElimCompact(ids);
  const P = Math.max(2, nextPow2(ids.length));
  const seeds = ids.slice();
  while (seeds.length < P) seeds.push(BYE);
  const R = Math.round(Math.log2(P));
  const mk = (): BracketMatch => ({ id: uid(), a: null, b: null, winner: null, bye: false });
  const wb: BracketMatch[][] = [];
  const r0: BracketMatch[] = [];
  if (adjacentPairing) {
    for (let i = 0; i < P / 2; i++) r0.push({ id: uid(), a: seeds[2 * i], b: seeds[2 * i + 1], winner: null, bye: false });
  } else {
    const slots = seedSlots(P);
    for (let i = 0; i < P / 2; i++) r0.push({ id: uid(), a: seeds[slots[2 * i] - 1], b: seeds[slots[2 * i + 1] - 1], winner: null, bye: false });
  }
  wb.push(r0);
  let size = P / 2;
  for (let r = 1; r < R; r++) { size = size / 2; wb.push(Array.from({ length: size }, mk)); }
  const lb: BracketMatch[][] = [];
  const lbCount = Math.max(0, 2 * R - 2);
  for (let e = 0; e < lbCount; e++) {
    const k = Math.floor(e / 2);
    const s = Math.max(1, P / Math.pow(2, k + 2));
    lb.push(Array.from({ length: s }, mk));
  }
  const fin: DoubleFinals = { format: 'double', wb, lb, gf: mk(), gf2: null, wbChampion: null, lbChampion: null };
  propagateDouble(fin);
  return fin;
}

/** Double élimination "compacte" (format principal Double élimination, comme buildBracket(ids, true)
 *  pour le Bracket simple) : appariement séquentiel, tout le monde joue dès le 1er tour sauf un éventuel
 *  exempt isolé (effectif impair), au lieu de compléter à la puissance de 2 avec une grappe d'exempts
 *  (21 joueurs → 32 places = 11 exempts pour 5 duels). Un tour de taille impaire fait avancer son dernier
 *  vainqueur seul (BYE en 2e case, résolu par resolveBye).
 *
 *  Bracket perdants : mêmes règles de routage que la version classique (propagateDouble, seeded = false)
 *  mais dimensionné à partir des tailles réelles w[k] du bracket vainqueurs — les deux tours lb[2k] et
 *  lb[2k+1] comptent w[k+1] matchs (le lb[0] accueille les perdants du tour 0 deux par deux, chaque
 *  lb impair un perdant du tour k+1 par match). Un effectif impair d'un tour laisse une case BYE dans
 *  le match suivant (dernier match du lb[0] ou d'un tour de fusion). */
function buildDoubleElimCompact(ids: string[]): DoubleFinals {
  const mk = (): BracketMatch => ({ id: uid(), a: null, b: null, winner: null, bye: false });
  const round0: BracketMatch[] = [];
  for (let i = 0; i < ids.length; i += 2) round0.push({ id: uid(), a: ids[i], b: ids[i + 1] ?? BYE, winner: null, bye: false });
  const wb: BracketMatch[][] = [round0];
  for (let size = round0.length; size > 1;) {
    const next = Math.ceil(size / 2);
    const round = Array.from({ length: next }, mk);
    if (size % 2 === 1) round[next - 1].b = BYE;
    wb.push(round);
    size = next;
  }
  const R = wb.length;
  const lb: BracketMatch[][] = [];
  for (let e = 0; e < Math.max(0, 2 * R - 2); e++) lb.push(Array.from({ length: wb[Math.floor(e / 2) + 1].length }, mk));
  if (lb.length && round0.length % 2 === 1) lb[0][lb[0].length - 1].b = BYE;
  for (let e = 1; e + 1 < lb.length; e += 2) if (lb[e].length % 2 === 1) lb[e + 1][lb[e + 1].length - 1].b = BYE;
  const fin: DoubleFinals = { format: 'double', wb, lb, gf: mk(), gf2: null, wbChampion: null, lbChampion: null };
  propagateDouble(fin);
  return fin;
}

/** Double élimination à entrée scindée (voir qualifiersSplit) : `topIds` entre dans le bracket
 *  vainqueurs comme d'habitude, `bottomIds` entre DIRECTEMENT dans le bracket perdants (1er tour),
 *  comme s'ils avaient déjà perdu une fois.
 *
 *  Le bracket perdants est dimensionné exactement comme celui d'une double élimination classique à
 *  2×Ptop participants (Ptop = puissance de 2 du bracket vainqueurs), sauf que son tout premier tour
 *  — qui recevrait normalement les perdants d'un "tour -1" fictif du bracket vainqueurs — est peuplé
 *  directement par les qualifiés "bottom". propagateDouble(fin, true) route alors chaque tour réel du
 *  bracket vainqueurs un cran plus loin dans le bracket perdants (voir son commentaire) pour laisser
 *  la place à ce tour supplémentaire. Dégénère naturellement en double élimination classique quand
 *  `bottomIds` est vide (tous les matchs du 1er tour perdants sont alors des exempts BYE vs BYE,
 *  résolus instantanément par resolveBye — les perdants du bracket vainqueurs s'y retrouvent alors
 *  entre eux exactement comme avant). */
function buildDoubleElimSeeded(topIds: string[], bottomIds: string[]): DoubleFinals {
  const Ptop = Math.max(2, nextPow2(topIds.length));
  const seedsTop = topIds.slice();
  while (seedsTop.length < Ptop) seedsTop.push(BYE);
  const R = Math.round(Math.log2(Ptop));
  const mk = (): BracketMatch => ({ id: uid(), a: null, b: null, winner: null, bye: false });
  const wb: BracketMatch[][] = [];
  const slotsTop = seedSlots(Ptop);
  const r0: BracketMatch[] = [];
  for (let i = 0; i < Ptop / 2; i++) r0.push({ id: uid(), a: seedsTop[slotsTop[2 * i] - 1], b: seedsTop[slotsTop[2 * i + 1] - 1], winner: null, bye: false });
  wb.push(r0);
  let size = Ptop / 2;
  for (let r = 1; r < R; r++) { size = size / 2; wb.push(Array.from({ length: size }, mk)); }

  const lb: BracketMatch[][] = [];
  const lbCount = Math.max(0, 2 * (R + 1) - 2);
  for (let e = 0; e < lbCount; e++) {
    const k = Math.floor(e / 2);
    const s = Math.max(1, (Ptop * 2) / Math.pow(2, k + 2));
    lb.push(Array.from({ length: s }, mk));
  }
  if (lb.length) {
    const seedsBottom = bottomIds.slice();
    while (seedsBottom.length < Ptop) seedsBottom.push(BYE);
    const slotsBottom = seedSlots(Ptop);
    lb[0].forEach((m, i) => {
      m.a = seedsBottom[slotsBottom[2 * i] - 1];
      m.b = seedsBottom[slotsBottom[2 * i + 1] - 1];
    });
  }

  const fin: DoubleFinals = { format: 'double', wb, lb, gf: mk(), gf2: null, wbChampion: null, lbChampion: null, seeded: true };
  propagateDouble(fin, true);
  return fin;
}

/** Construit la liste de seeds (avec BYE) d'un bracket de poules en double élimination FUSIONNÉ :
 *  chaque poule se résout d'abord entièrement en interne (uniquement ses propres joueurs), avant que
 *  ses vainqueurs/perdants ne rencontrent ceux d'une autre poule — un seul grand bracket continu,
 *  sans étape de qualification séparée entre "phase de poules" et "phase finale".
 *
 *  Principe : chaque poule est complétée à SA PROPRE puissance de 2 (elle ne peut donc jamais croiser
 *  une autre poule avant de s'être résolue toute seule), puis toutes les poules sont alignées sur la
 *  même taille de bloc, et leur nombre lui-même est complété à une puissance de 2 (poules 100% BYE)
 *  si besoin — à utiliser avec buildDoubleElim(ids, true) : le pairage séquentiel (pas le placement
 *  par tête de série habituel, qui mélangerait tout dès le 1er tour) fait le reste. */
function groupedDoubleElimIds(pools: string[][]): string[] {
  const blocks = pools.map(p => {
    const size = nextPow2(Math.max(1, p.length));
    const b = p.slice();
    while (b.length < size) b.push(BYE);
    return b;
  });
  const blockSize = Math.max(1, ...blocks.map(b => b.length));
  blocks.forEach(b => { while (b.length < blockSize) b.push(BYE); });
  const nSlots = nextPow2(Math.max(1, blocks.length));
  while (blocks.length < nSlots) blocks.push(Array(blockSize).fill(BYE));
  return ([] as string[]).concat(...blocks);
}

/** Lance un tournoi à poules en mode "double élimination fusionné" (voir groupedDoubleElimIds) :
 *  t.finals EST le bracket, dès le lancement — pas de phase de poules distincte à faire aboutir
 *  d'abord (t.pools ne sert plus qu'à la prévisualisation/au rééquilibrage avant lancement). */
export function launchGroupedDoubleElim(t: Tournament): void {
  snapshot(t);
  const poolLists = t.pools.map(p => (p.order.length ? p.order : p.playerIds));
  t.status = 'live'; // posé avant checkFinalsChampion : un effectif minuscule peut couronner d'emblée
  t.pools = [];
  t.finalsFormat = 'double';
  t.players.forEach(p => { t.points[p.id] = t.points[p.id] || 0; });
  t.finals = buildDoubleElim(groupedDoubleElimIds(poolLists), true);
  checkFinalsChampion(t);
}

/** @param seeded Si vrai (voir buildDoubleElimSeeded), le bracket perdants a un tour "-1" fictif déjà
 *  peuplé (les qualifiés "bottom", entrés directement en perdants) : chaque tour du bracket vainqueurs
 *  route donc un cran plus loin (tour r → lb[2r+1], jamais le lb[0] spécial "les deux perdants d'un
 *  même tour s'affrontent") que la routine historique (tour r → lb[2r-1], tour 0 → lb[0]). */
function propagateDouble(fin: DoubleFinals, seeded = false): void {
  let changed = true, guard = 0;
  while (changed && guard++ < 1000) {
    changed = false;
    for (let r = 0; r < fin.wb.length; r++) {
      fin.wb[r].forEach((m, i) => {
        if (resolveBye(m)) changed = true;
        if (!m.winner) return;
        if (r + 1 < fin.wb.length) { if (placeSlot(fin.wb[r + 1][Math.floor(i / 2)], (i % 2) as 0 | 1, m.winner)) changed = true; }
        else if (fin.wbChampion !== m.winner && m.winner !== BYE) { fin.wbChampion = m.winner; changed = true; }
        let drop: string | null;
        if (m.winner === BYE) drop = BYE;
        else { const loser = m.winner === m.a ? m.b : m.a; drop = loser ?? null; }
        if (drop != null && fin.lb.length) {
          if (!seeded && r === 0) { if (placeSlot(fin.lb[0][Math.floor(i / 2)], (i % 2) as 0 | 1, drop)) changed = true; }
          else {
            const target = seeded ? 2 * r + 1 : 2 * r - 1;
            if (target < fin.lb.length) { if (placeSlot(fin.lb[target][i], 1, drop)) changed = true; }
          }
        }
      });
    }
    for (let e = 0; e < fin.lb.length; e++) {
      fin.lb[e].forEach((m, i) => {
        if (resolveBye(m)) changed = true;
        if (!m.winner) return;
        if (e + 1 < fin.lb.length) {
          if (e % 2 === 0) { if (placeSlot(fin.lb[e + 1][i], 0, m.winner)) changed = true; }
          else { if (placeSlot(fin.lb[e + 1][Math.floor(i / 2)], (i % 2) as 0 | 1, m.winner)) changed = true; }
        } else if (fin.lbChampion !== m.winner && m.winner !== BYE) { fin.lbChampion = m.winner; changed = true; }
      });
    }
    if (fin.wbChampion && placeSlot(fin.gf, 0, fin.wbChampion)) changed = true;
    if (fin.lbChampion && placeSlot(fin.gf, 1, fin.lbChampion)) changed = true;
    // cas dégénéré : pas de losers bracket (≤2 qualifiés)
    if (!fin.lb.length && fin.wbChampion && placeSlot(fin.gf, 1, BYE)) changed = true;
    // La grande finale elle-même peut être un bye (1-2 joueurs au total) — sans quoi elle ne se résout jamais.
    if (resolveBye(fin.gf)) changed = true;
    if (fin.gf2 && resolveBye(fin.gf2)) changed = true;
  }
}

export function startFinals(t: Tournament, format?: FinalsFormat): void {
  snapshot(t);
  const q = qualifiers(t);
  const fmt = format || t.finalsFormat || 'single';
  t.finalsFormat = fmt;
  if (fmt === 'survival') {
    startFinalsSurvivalPool(t, q);
  } else if (fmt === 'roundrobin') {
    const rr = buildRoundRobin(q, t.rrLegs);
    t.finals = { format: 'roundrobin', players: rr.players, matches: rr.matches };
  } else if (fmt === 'double') {
    // Entrée scindée par moitié de poule (voir qualifiersSplit) plutôt qu'un bracket vainqueurs
    // unique pour tout le monde : évite de rejouer d'entrée les confrontations déjà vues en poule.
    const { top, bottom } = qualifiersSplit(t);
    t.finals = buildDoubleElimSeeded(top, bottom);
  } else {
    // Format Ligue (une seule poule) : tête de série standard depuis le classement
    // (1 contre le dernier qualifié, 2 contre l'avant-dernier…) plutôt que le placement séquentiel
    // compact (1v2, 3v4…) habituel des qualifiés venus de plusieurs poules Survival — sans quoi les
    // deux meilleurs du championnat se retrouveraient dès les quarts au lieu de se garder pour la finale.
    t.finals = { format: 'single', bracket: withPlacements(t, buildBracket(t.format === 'league' ? leagueSeeds(t) : q, t.format !== 'league')) };
  }
  checkFinalsChampion(t);
}

/** Phase finale en mode Survival : une seule "grande poule" réunissant tous les qualifiés de toutes
 *  les poules, jouée exactement comme une poule Survival classique (le vainqueur reste sur le
 *  terrain, les perdants sont repêchés) — voir SurvivalFinals. t.pools est remplacé par cette poule
 *  unique (les poules de qualification ont déjà rempli leur rôle) ; son top1, une fois la poule
 *  "done", devient le champion du tournoi (voir checkFinalsChampion/reportResult). */
function startFinalsSurvivalPool(t: Tournament, ids: string[]): void {
  const pool: Pool = {
    id: uid(), name: 'Grande finale', playerIds: ids.slice(), order: ids.slice(), phase: 'pending',
    wSurvivor: null, wIndex: 0, wLosers: [], wChampion: null, wStreak: 0, wBestStreak: {},
    lBracket: null, lChampion: null, top1: null, top2: null,
    dbracket: null, sbracket: null, streaks: {}, streakAwarded: {}, rrmatches: null, qualified: [],
  };
  t.pools = [pool];
  t.finals = { format: 'survival' };
  initSurvival(pool);
}

/** Toutes les rencontres de la phase finale, quel que soit le format — pour recherche/affichage générique. */
export function allFinalsMatches(t: Tournament): BracketMatch[] {
  const f = t.finals; if (!f) return [];
  if (f.format === 'roundrobin') return f.matches;
  if (f.format === 'single') return bracketMatches(f.bracket);
  if (f.format === 'double') return ([] as BracketMatch[]).concat(f.wb.flat(), f.lb.flat(), [f.gf], f.gf2 ? [f.gf2] : []);
  if (f.format === 'swiss') return f.rounds.flat();
  return []; // battle_royale : pas de duels 1v1 (reportBattleRoyale) ; survival : matchs de poule (reportResult/poolId), pas de matchId
}

export function findFinalsMatch(t: Tournament, matchId: string): BracketMatch | null {
  return allFinalsMatches(t).find(m => m.id === matchId) || null;
}

export function reportFinals(t: Tournament, matchId: string, winnerId: string, sa = 0, sb = 0, reason?: string, sets?: SetScore[]): { winnerId: string; pts: number } | null {
  const f = t.finals; if (!f) return null;
  const match = findFinalsMatch(t, matchId);
  if (!match) return null;
  if (match.bye || match.winner || !match.a || !match.b || match.a === BYE || match.b === BYE) return null;
  const played = normalizeSets(sets);
  if (played) [sa, sb] = scoreFromSets(t, played);
  const decided = decideWinner(drawsAllowed(t, 'finals'), match.a, match.b, winnerId, sa, sb);
  if (!decided) return null;
  winnerId = decided;
  const drawn = winnerId === DRAW;

  snapshot(t);
  match.winner = winnerId;
  if (sa || sb || drawn) { match.sa = sa; match.sb = sb; }
  if (played) match.sets = played;
  const pts = drawn ? 0 : t.scoring.finalsWin;
  if (!drawn) award(t, winnerId, pts);
  t.log.push({ id: uid(), poolId: 'finals', stage: 'finals', a: match.a, b: match.b, winner: winnerId, pts, ts: Date.now(), sa, sb, ...(played ? { sets: played } : {}), matchId: match.id, ...(reason ? { reason } : {}) });

  if (f.format === 'single') propagateBracket(f.bracket);
  else if (f.format === 'double') propagateDouble(f, !!f.seeded);
  checkFinalsChampion(t);
  return { winnerId, pts };
}

function finishFinals(t: Tournament, champId: string | null): void {
  if (!champId || t.status === 'finished') return;
  t.champion = champId;
  award(t, champId, t.scoring.championBonus);
  t.log.push({ id: uid(), poolId: 'finals', stage: 'championBonus', a: champId, b: null, winner: champId, pts: t.scoring.championBonus, ts: Date.now() });
  distributeCagnotteRemainder(t);
  t.status = 'finished';
  t.finishedAt = Date.now();
}

/** Le barème est pensé pour le pire cas (repêchage complet, striker déclenché dans chaque poule…) —
 * dans la pratique l'arbre réel est presque toujours plus court, donc une part de la cagnotte reste
 * systématiquement inutilisée à la fin. Plutôt que de laisser ce reliquat disparaître, on le reverse
 * au sacre, au prorata des points déjà gagnés par chacun (le bonus champion inclus) : qui a le plus
 * contribué touche la plus grosse part, personne qui a joué ne finit avec zéro. Uniquement en
 * Survival, seul format où la cagnotte existe (voir cagnotte()). */
function distributeCagnotteRemainder(t: Tournament): void {
  if (t.format !== 'survival') return;
  const total = t.players.length * t.pointsPerPlayer;
  const leftover = Math.round((total - distributed(t)) * 100) / 100;
  if (leftover < 0.01) return;
  // Seuls ceux qui ont réellement disputé un match (gagné ou perdu) touchent une part — un inscrit
  // jamais entré en jeu (forfait avant son 1er match, disqualifié d'entrée…) n'en a pas gagné le droit.
  const played = new Set<string>();
  t.log.forEach(l => { if (l.a && l.b) { played.add(l.a); played.add(l.b); } });
  const participants = t.players.filter(p => played.has(p.id));
  if (!participants.length) return;
  // Poids = points déjà gagnés + un socle fixe : qui a le plus gagné touche la plus grosse part du
  // reliquat, mais quiconque a joué repart avec quelque chose — jamais 0, même sans la moindre victoire.
  const BASE = 1;
  const weights = participants.map(p => (t.points[p.id] || 0) + BASE);
  const sumWeights = weights.reduce((a, b) => a + b, 0);
  let given = 0;
  participants.forEach((p, i) => {
    const last = i === participants.length - 1;
    // Dernier bénéficiaire : le reste de l'arrondi, pour que la somme tombe exactement sur le reliquat.
    const share = last ? Math.round((leftover - given) * 100) / 100 : Math.round((leftover * weights[i] / sumWeights) * 100) / 100;
    given = Math.round((given + share) * 100) / 100;
    if (share > 0) {
      award(t, p.id, share);
      t.log.push({ id: uid(), poolId: 'finals', stage: 'adjust', a: p.id, b: null, winner: p.id, pts: share, ts: Date.now(), reason: 'Reliquat de cagnotte redistribué au prorata du classement final' });
    }
  });
}

/** Détecte la fin de la phase finale (tous formats) et couronne le champion. */
function checkFinalsChampion(t: Tournament): void {
  const f = t.finals; if (!f || t.status === 'finished') return;
  if (f.format === 'single') {
    // Avec des matchs de classement, le tournoi ne se clôt qu'une fois tous joués.
    if (f.bracket.maxPlace && bracketMatches(f.bracket).some(m => !m.winner && !m.bye)) return;
    // Hors Survival (dont la cagnotte ne la compte pas), la petite finale se joue même après la finale : sans elle, pas de 3e place.
    const third = f.bracket.thirdPlace;
    if (t.format && t.format !== 'survival' && third && !third.winner && third.a && third.b) return;
    finishFinals(t, bracketChampion(f.bracket));
  } else if (f.format === 'double') {
    if (f.gf.winner) {
      // Bracket reset : si le finaliste du losers bracket gagne la 1re grande finale,
      // on rejoue une 2e grande finale (chacun a alors une défaite).
      if (f.gf.winner === f.gf.a) finishFinals(t, f.gf.a);
      else if (f.gf2 && f.gf2.winner) finishFinals(t, f.gf2.winner);
      else if (!f.gf2) f.gf2 = { id: uid(), a: f.gf.a, b: f.gf.b, winner: null, bye: false };
    }
  } else if (f.format === 'roundrobin') {
    if (f.matches.every(m => m.winner)) { const rk = rrRanking(t); if (rk.length) finishFinals(t, rk[0].id); }
  } else if (f.format === 'survival') {
    // La "grande poule" finale (t.pools[0]) se résout exactement comme une poule Survival classique
    // (voir startFinalsSurvivalPool) — son top1, une fois done, EST le champion du tournoi.
    const p = t.pools[0];
    if (p && p.phase === 'done' && p.top1) finishFinals(t, p.top1);
  }
}

/* ---------- Format Swiss (rondes appariées par classement, sans poules) ---------- */

function pairKey(a: string, b: string): string { return a < b ? a + '|' + b : b + '|' + a; }

/** Classement Swiss courant : victoires puis Buchholz (somme des victoires des adversaires affrontés) puis points. */
export function swissStandings(t: Tournament): { id: string; wins: number; draws: number; losses: number; pts: number; buchholz: number }[] {
  const f = t.finals; if (!f || f.format !== 'swiss') return [];
  const wins: Record<string, number> = {}, draws: Record<string, number> = {}, losses: Record<string, number> = {}, byes: Record<string, number> = {};
  const opponents: Record<string, string[]> = {};
  t.players.forEach(p => { wins[p.id] = 0; draws[p.id] = 0; losses[p.id] = 0; byes[p.id] = 0; opponents[p.id] = []; });
  f.rounds.forEach(round => round.forEach(m => {
    if (!m.a) return;
    if (!m.b) { if (m.winner) byes[m.a] = (byes[m.a] || 0) + 1; return; }
    opponents[m.a] = (opponents[m.a] || []).concat(m.b); opponents[m.b] = (opponents[m.b] || []).concat(m.a);
    if (!m.winner) return;
    if (m.winner === DRAW) { draws[m.a]++; draws[m.b]++; return; }
    wins[m.winner] = (wins[m.winner] || 0) + 1;
    const loser = m.winner === m.a ? m.b : m.a;
    losses[loser] = (losses[loser] || 0) + 1;
  }));
  // Survival n'a pas de Swiss ; sans barème réglé, un point par victoire garde l'ordre historique (aux victoires).
  const lp = leaguePoints(t);
  const pts = (id: string) => Math.round(((wins[id] || 0) * lp.win + (draws[id] || 0) * lp.draw + (losses[id] || 0) * lp.loss + (byes[id] || 0) * lp.bye) * 100) / 100;
  // Buchholz : somme des points obtenus par les adversaires affrontés.
  const buchholz = (id: string) => Math.round((opponents[id] || []).reduce((s, oid) => s + pts(oid), 0) * 100) / 100;
  const manual = (id: string) => t.manualOrder?.[id] || 0;
  return t.players.slice()
    .sort((a, b) => pts(b.id) - pts(a.id) || buchholz(b.id) - buchholz(a.id) || manual(b.id) - manual(a.id) || (t.points[b.id] || 0) - (t.points[a.id] || 0))
    .map(p => ({ id: p.id, wins: (wins[p.id] || 0) + (byes[p.id] || 0), draws: draws[p.id] || 0, losses: losses[p.id] || 0, pts: pts(p.id), buchholz: buchholz(p.id) }));
}

/** Génère la ronde Swiss suivante : apparie par classement courant, évite les rematchs quand c'est possible, exempte le surnombre. */
function generateSwissRound(t: Tournament): void {
  const f = t.finals; if (!f || f.format !== 'swiss') return;
  const ids = t.players.map(p => p.id).filter(id => !t.disqualified.includes(id));
  const standing = swissStandings(t);
  const order = standing.map(s => s.id).filter(id => ids.includes(id));
  const played = new Set<string>();
  f.rounds.forEach(round => round.forEach(m => { if (m.a && m.b) played.add(pairKey(m.a, m.b)); }));

  const used = new Set<string>();
  const matches: BracketMatch[] = [];
  for (let i = 0; i < order.length; i++) {
    const a = order[i];
    if (used.has(a)) continue;
    used.add(a);
    let opp: string | null = null;
    for (let j = i + 1; j < order.length; j++) { const b = order[j]; if (!used.has(b) && !played.has(pairKey(a, b))) { opp = b; break; } }
    if (!opp) for (let j = i + 1; j < order.length; j++) { const b = order[j]; if (!used.has(b)) { opp = b; break; } } // repli : rematch si inévitable (petit effectif)
    if (opp) { used.add(opp); matches.push({ id: uid(), a, b: opp, winner: null, bye: false }); }
    else matches.push({ id: uid(), a, b: null, winner: a, bye: true }); // nombre impair : exempt, victoire automatique
  }
  f.rounds.push(matches);
  matches.forEach(m => {
    if (m.bye && m.winner) {
      const pts = t.scoring.finalsWin;
      award(t, m.winner, pts);
      t.log.push({ id: uid(), poolId: 'finals', stage: 'finals', a: m.a, b: null, winner: m.winner, pts, ts: Date.now(), reason: 'bye' });
    }
  });
  advanceSwissIfRoundDone(t); // effectif impair au point de n'avoir que des exempts : la ronde est déjà "jouée", il faut enchaîner tout de suite
}

/** Une fois toutes les rencontres de la ronde décidées : ronde suivante, ou couronnement si c'était la dernière. */
function advanceSwissIfRoundDone(t: Tournament): void {
  const f = t.finals; if (!f || f.format !== 'swiss') return;
  const round = f.rounds[f.rounds.length - 1];
  if (!round.length || !round.every(m => m.winner)) return;
  if (f.rounds.length < f.roundCount) generateSwissRound(t);
  else { const st = swissStandings(t); finishFinals(t, st[0]?.id || null); }
}

/** Rapporte le résultat d'un match Swiss de la ronde en cours ; enchaîne la ronde suivante ou couronne le champion. */
export function reportSwiss(t: Tournament, matchId: string, winnerId: string, sa = 0, sb = 0, reason?: string, sets?: SetScore[]): { winnerId: string; pts: number } | null {
  const f = t.finals; if (!f || f.format !== 'swiss') return null;
  const round = f.rounds[f.rounds.length - 1];
  const match = round && round.find(m => m.id === matchId);
  if (!match || match.winner || match.bye || !match.a || !match.b) return null;
  const played = normalizeSets(sets);
  if (played) [sa, sb] = scoreFromSets(t, played);
  const decided = decideWinner(drawsAllowed(t, 'finals'), match.a, match.b, winnerId, sa, sb);
  if (!decided) return null;
  winnerId = decided;
  const drawn = winnerId === DRAW;

  snapshot(t);
  match.winner = winnerId;
  if (sa || sb || drawn) { match.sa = sa; match.sb = sb; }
  if (played) match.sets = played;
  const pts = drawn ? 0 : t.scoring.finalsWin;
  if (!drawn) award(t, winnerId, pts);
  t.log.push({ id: uid(), poolId: 'finals', stage: 'finals', a: match.a, b: match.b, winner: winnerId, pts, ts: Date.now(), sa, sb, ...(played ? { sets: played } : {}), matchId: match.id, ...(reason ? { reason } : {}) });

  advanceSwissIfRoundDone(t);
  return { winnerId, pts };
}

/* ---------- Format Battle Royale (parties à N joueurs, classement par palier de points) ---------- */

/** Rapporte le classement complet d'une partie Battle Royale (ids du 1er au dernier), et
 * optionnellement le nombre d'éliminations par joueur (kills[id]) ; chaque joueur marque les points
 * de son palier de classement (f.pointsTable) PLUS f.killPoints par élimination. Enchaîne ou couronne
 * le champion après la dernière partie. */
export function reportBattleRoyale(t: Tournament, gameId: string, ranking: string[], kills?: Record<string, number>, times?: Record<string, number>): { ok: boolean } {
  const f = t.finals; if (!f || f.format !== 'battle_royale') return { ok: false };
  const game = f.games.find(g => g.id === gameId);
  if (!game || game.ranking) return { ok: false };
  const validIds = new Set(game.playerIds || t.players.map(p => p.id));
  const timed = !!f.rank && f.rank !== 'points';
  const cleanTimes: Record<string, number> = {};
  if (timed) {
    for (const [id, v] of Object.entries(times || {})) if (validIds.has(id) && typeof v === 'number' && Number.isFinite(v) && v > 0) cleanTimes[id] = Math.round(v * 1000) / 1000;
    ranking = Object.keys(cleanTimes).sort((a, b) => cleanTimes[a] - cleanTimes[b]); // sans temps : non classé (abandon)
  }
  const clean = Array.from(new Set(ranking.filter(id => validIds.has(id))));
  if (!clean.length) return { ok: false };
  const cleanKills: Record<string, number> = {};
  if (kills && !timed) for (const id of clean) { const k = kills[id]; if (typeof k === 'number' && k > 0) cleanKills[id] = Math.floor(k); }

  snapshot(t);
  game.ranking = clean;
  game.kills = Object.keys(cleanKills).length ? cleanKills : null;
  if (timed) game.times = cleanTimes;
  clean.forEach((pid, i) => {
    const placePts = f.pointsTable[i] ?? f.pointsTable[f.pointsTable.length - 1] ?? 0;
    const killPts = (f.killPoints || 0) * (cleanKills[pid] || 0);
    const pts = timed ? 0 : placePts + killPts;
    if (timed) t.log.push({ id: uid(), poolId: 'finals', stage: 'finals', a: pid, b: null, winner: clean[0], pts: 0, ts: Date.now() });
    else if (pts > 0) { award(t, pid, pts); t.log.push({ id: uid(), poolId: 'finals', stage: 'finals', a: pid, b: null, winner: pid, pts, ts: Date.now() }); }
  });
  if (f.advance) advanceKnockout(t, f);
  else if (f.games.every(g => g.ranking)) finishFinals(t, brStandings(t)[0]?.id ?? null);
  return { ok: true };
}

export interface BrRow { id: string; pts: number; firsts: number; played: number; best: number | null; total: number | null; round?: number; rank?: number; }

/** Classement d'un format à plusieurs : aux points (puis nombre de 1res places), au meilleur temps, ou au temps cumulé
 *  (celui qui a terminé le plus de manches passe devant). */
export function brStandings(t: Tournament): BrRow[] {
  const f = t.finals; if (!f || f.format !== 'battle_royale') return [];
  const rows: BrRow[] = t.players.map(p => {
    let firsts = 0, played = 0, total = 0;
    let best: number | null = null;
    for (const g of f.games) {
      if (g.ranking?.[0] === p.id) firsts++;
      const v = g.times?.[p.id];
      if (v === undefined) continue;
      played++; total += v;
      if (best === null || v < best) best = v;
    }
    return { id: p.id, pts: t.points[p.id] || 0, firsts, played, best, total: played ? Math.round(total * 1000) / 1000 : null };
  });
  if (f.advance) {
    // Élimination : le tour atteint d'abord, puis la place dans la série de ce tour.
    for (const row of rows) {
      const mine = f.games.filter(g => g.playerIds?.includes(row.id));
      const last = mine[mine.length - 1];
      row.round = last?.round ?? 0;
      const at = last?.ranking ? last.ranking.indexOf(row.id) : -1;
      row.rank = !last?.ranking ? 0 : at < 0 ? 999 : at + 1;
    }
    rows.sort((a, b) => b.round! - a.round! || a.rank! - b.rank! || b.pts - a.pts);
  } else if (f.rank === 'best') rows.sort((a, b) => (a.best ?? Infinity) - (b.best ?? Infinity));
  else if (f.rank === 'total') rows.sort((a, b) => b.played - a.played || (a.total ?? Infinity) - (b.total ?? Infinity));
  else rows.sort((a, b) => b.pts - a.pts || b.firsts - a.firsts);
  return rows;
}

/* ---------- Disqualification (en direct) ---------- */

/** Le match en cours (poule ou finale, tous formats) impliquant ce joueur, s'il y en a un. */
function pendingFinalsMatchFor(t: Tournament, playerId: string): BracketMatch | null {
  const f = t.finals; if (!f) return null;
  // Élimination / round robin : plusieurs matchs peuvent être « prêts » en parallèle.
  return allFinalsMatches(t).find(m => !m.winner && !m.bye && m.a && m.b && m.a !== BYE && m.b !== BYE && (m.a === playerId || m.b === playerId)) || null;
}

/**
 * Disqualifie un joueur en cours de tournoi : forfait immédiat sur son match en
 * cours (s'il y en a un, poule ou finale — l'adversaire est déclaré vainqueur via
 * la machine à états existante, ce qui fait avancer poule/bracket normalement) et
 * retrait des files d'attente pas encore atteintes (poule Survival, perdants pas
 * encore engagés dans le bracket de repêchage).
 */
export function disqualifyPlayer(t: Tournament, playerId: string): { ok: boolean; reason?: string } {
  if (t.status !== 'live') return { ok: false, reason: 'not-live' };
  if (!t.players.some(p => p.id === playerId)) return { ok: false, reason: 'not-found' };
  if (t.disqualified.includes(playerId)) return { ok: false, reason: 'already-disqualified' };

  for (const pool of t.pools) {
    if (pool.phase === 'survival') {
      const idx = pool.order.indexOf(playerId);
      if (idx > pool.wIndex) pool.order.splice(idx, 1);
    }
    pool.wLosers = pool.wLosers.filter(id => id !== playerId);
  }

  // Force la défaite tant que le joueur est partie prenante d'un match courant
  // (poule ou finale) — reportResult/reportFinals gèrent toutes les transitions.
  let guard = 0;
  while (guard++ < 200) {
    let acted = false;
    for (const pool of t.pools) {
      const cur = currentMatch(pool);
      if (cur && (cur.a === playerId || cur.b === playerId)) {
        const winner = cur.a === playerId ? cur.b : cur.a;
        reportResult(t, pool.id, winner, 0, 0, 'forfeit');
        acted = true;
      }
    }
    if (t.finals && t.finals.format === 'swiss') {
      const round = t.finals.rounds[t.finals.rounds.length - 1];
      const m = round && round.find(x => !x.winner && !x.bye && x.a && x.b && (x.a === playerId || x.b === playerId));
      if (m) { const winner = (m.a === playerId ? m.b : m.a)!; reportSwiss(t, m.id, winner, 0, 0, 'forfeit'); acted = true; }
    } else {
      const fm = pendingFinalsMatchFor(t, playerId);
      if (fm) {
        const winner = (fm.a === playerId ? fm.b : fm.a)!;
        reportFinals(t, fm.id, winner, 0, 0, 'forfeit');
        acted = true;
      }
    }
    if (!acted) break;
  }

  t.disqualified.push(playerId);
  return { ok: true };
}

/* ---------- Cagnotte ---------- */

/** Nombre de rencontres réelles (hors bye) qui distribuent un `finalsWin`, pour `q` qualifiés selon le
 * format de phase finale — utilisé par cagnotte() pour un budget qui ne se trompe pas de format.
 * 'double' est compté via une vraie simulation de bracket (buildDoubleElim), + la 2e petite finale
 * possible (bracket reset) : jamais de sous-estimation, même si elle ne se joue pas toujours en pratique.
 * 'single' reste `q - 1`, un invariant mathématique vrai quel que soit le nombre de byes. */
function finalsMatchCount(q: number, format: FinalsFormat): number {
  if (q < 2) return 0;
  if (format === 'roundrobin') return (q * (q - 1)) / 2;
  if (format === 'double') {
    const ids = Array.from({ length: q }, (_, i) => 'q' + i);
    const f = buildDoubleElim(ids);
    const real = ([] as BracketMatch[]).concat(f.wb.flat(), f.lb.flat()).filter(m => !m.bye).length;
    return real + (f.gf.bye ? 0 : 2); // grande finale + 2e petite finale (reset) possible
  }
  return q - 1;
}

/** Nombre de rencontres réelles (hors bye) d'un mini-bracket double élim de n joueurs, par catégorie —
 * simulé pour de vrai (comme finalsMatchCount) : jamais de sous-estimation, reset de grande finale inclus. */
function doublePoolMatchCounts(n: number, compact = false): { wb: number; lb: number; gf: number } {
  if (n < 2) return { wb: 0, lb: 0, gf: 0 };
  const ids = Array.from({ length: n }, (_, i) => 'p' + i);
  const f = buildDoubleElim(ids, false, compact); // compact = poules Survival en double élim (initPoolDouble) ; sinon bracket fusionné (launchGroupedDoubleElim)
  return {
    wb: f.wb.flat().filter(m => !m.bye).length,
    lb: f.lb.flat().filter(m => !m.bye).length,
    gf: f.gf.bye ? 0 : 2, // grande finale + 2e petite finale possible (reset)
  };
}

/** `simulatedPlayers` : effectif utilisé à la place de `t.players.length` quand celui-ci est nul —
 * sert uniquement à prévisualiser/ajuster la cagnotte avant les premières inscriptions (voir le champ
 * « Nombre de participants (simulation) » côté web) ; ignoré dès qu'il y a au moins un vrai participant. */
export function cagnotte(t: Tournament, simulatedPlayers = 0): { total: number; programmed: number; gap: number; valid: boolean } {
  const n = t.players.length || Math.max(0, Math.floor(simulatedPlayers));
  const total = n * t.pointsPerPlayer;
  const s = t.scoring;
  // Ancien mode « bracket unique fusionné » (tournois déjà lancés sous ce mode : pas de poules, t.finals EST le
  // bracket, au tarif finalsWin uniquement) — n'est plus proposé à la création mais reste budgétisé tel quel.
  if (t.format !== 'survival' && t.poolFormat === 'double' && t.status !== 'setup' && !t.pools.length && t.finals && t.finals.format === 'double') {
    const c = doublePoolMatchCounts(n);
    const finalsMatches = c.wb + c.lb + c.gf;
    const programmed = Math.round((finalsMatches * s.finalsWin + s.championBonus) * 100) / 100;
    return { total, programmed, gap: Math.round((total - programmed) * 100) / 100, valid: programmed <= total };
  }
  let surv = 0, los = 0, pf = 0, nRealPools = 0;
  const sizes = t.pools.length ? t.pools.map(p => p.playerIds.length) : balancedSizes(n, t.nbPools);
  sizes.forEach(n => {
    if (n < 2) return;
    nRealPools++;
    if (t.poolFormat === 'roundrobin') {
      // Round robin de poule : chacun affronte tous les autres, toutes les rencontres au tarif survWin.
      surv += (n * (n - 1) / 2) * clampLegs(t.rrLegs);
    } else if (t.poolFormat === 'double') {
      const c = doublePoolMatchCounts(n, true);
      surv += c.wb; los += c.lb; pf += c.gf;
    } else if (t.poolFormat === 'single') {
      surv += n - 1; // élimination directe : n - 1 rencontres, quel que soit le nombre d'exempts
    } else {
      surv += n - 1; los += Math.max(0, n - 2); pf += 1;
    }
  });
  // Qualifiés : N par poule, borné par l'effectif réel de chaque poule (Math.min ci-dessous), quel
  // que soit le mode de poule — auparavant figé à 2, ce qui sous-estimait la phase finale dès qu'on
  // en qualifiait davantage, donc sous-budgétait la cagnotte.
  const perPool = clampQualifyPerPool(t.qualifyPerPool);
  const q = sizes.filter(n => n >= 2).reduce((acc, n) => acc + Math.min(perPool, n), 0)
    + sizes.filter(n => n === 1).length;
  // Phase finale en mode Survival : une "grande poule" réunissant tous les qualifiés (voir
  // startFinalsSurvivalPool) — ses matchs passent par reportResult comme n'importe quelle poule,
  // donc au même tarif (survWin/loserWin/poolFinalWin), pas finalsWin. On l'ajoute directement aux
  // compteurs de poule plutôt que dans finalsMatches, et elle compte comme une poule de plus pour le
  // pire cas du bonus striker (elle peut, elle aussi, produire un strikeur).
  const finalsMatches = t.finalsFormat === 'survival' ? 0 : finalsMatchCount(q, t.finalsFormat) * (t.finalsFormat === 'roundrobin' ? clampLegs(t.rrLegs) : 1)
    + (t.format !== 'survival' && t.finalsFormat === 'single' && q >= 4 ? 1 : 0); // petite finale, jouée hors Survival
  if (t.finalsFormat === 'survival' && q >= 2) {
    surv += q - 1; los += Math.max(0, q - 2); pf += 1; nRealPools++;
  }
  // Bonus striker : jamais garanti (dépend des performances), mais on budgète le pire cas réaliste —
  // au plus un joueur strikeur par poule — pour ne jamais sous-estimer la cagnotte nécessaire.
  const programmed = Math.round((surv * s.survWin + los * s.loserWin + pf * s.poolFinalWin + finalsMatches * s.finalsWin + s.championBonus + nRealPools * s.streakBonus) * 100) / 100;
  return { total, programmed, gap: Math.round((total - programmed) * 100) / 100, valid: programmed <= total };
}

/** Un passage de réduction proportionnelle (pas de 0.25, plancher à 0.25) — voir autoFitScoring. */
function autoFitScoringOnce(t: Tournament, simulatedPlayers = 0): void {
  const c = cagnotte(t, simulatedPlayers);
  if (c.programmed <= 0) return;
  const scale = c.total / c.programmed;
  const clamp = (v: number) => Math.min(999, Math.max(0.25, Math.floor(v * scale * 4) / 4));
  const s = t.scoring;
  s.survWin = clamp(s.survWin);
  s.loserWin = clamp(s.loserWin);
  s.poolFinalWin = clamp(s.poolFinalWin);
  s.finalsWin = clamp(s.finalsWin);
  // le bonus champion n'est pas rogné automatiquement (choix de l'organisateur)
}

/** Ajuste proportionnellement le barème pour tenir dans la cagnotte, en l'utilisant au maximum.
 * Un seul passage ne suffit pas : chaque catégorie a un plancher de 0.25, donc l'arrondi au pas de
 * 0.25 après mise à l'échelle ne colle ni au budget en cas de dépassement (dépassement résiduel —
 * il vient alors du bonus champion seul, volontairement non rogné), ni à son plein emploi en cas de
 * sous-utilisation (chaque passage ne rapproche le barème du budget que d'un cran de 0.25 à la
 * fois). On répète donc jusqu'à ce qu'un passage supplémentaire ne change plus rien — plancher
 * atteint en cas de dépassement, ou barème déjà au plus près du budget en cas de redistribution —,
 * plutôt que de s'arrêter dès le premier passage valide : une redistribution qui laisse un large
 * reliquat après un seul clic ne serait pas la redistribution « intelligente » promise à
 * l'organisateur. */
export function autoFitScoring(t: Tournament, simulatedPlayers = 0): void {
  snapshot(t);
  for (let i = 0; i < 8; i++) {
    const before = JSON.stringify(t.scoring);
    autoFitScoringOnce(t, simulatedPlayers);
    if (JSON.stringify(t.scoring) === before) break;
  }
  recomputePoints(t);
}

export function distributed(t: Tournament): number {
  return Math.round(Object.values(t.points).reduce((a, b) => a + b, 0) * 100) / 100;
}

/* ---------- Classements ---------- */

/** Départage manuel : fait monter ou descendre un joueur parmi ceux qui sont à égalité parfaite avec lui. */
export function adjustManualOrder(t: Tournament, playerId: string, delta: number): boolean {
  if (!t.players.some(p => p.id === playerId) || !delta) return false;
  snapshot(t);
  const map = t.manualOrder || (t.manualOrder = {});
  map[playerId] = Math.max(-99, Math.min(99, (map[playerId] || 0) + (delta > 0 ? 1 : -1)));
  return true;
}

export interface RankRow { id: string; name: string; pts: number; wins: number; losses: number; }

export function overallRanking(t: Tournament): RankRow[] {
  const wins: Record<string, number> = {}, losses: Record<string, number> = {};
  t.log.forEach(l => {
    if (l.stage === 'championBonus' || l.stage === 'adjust' || l.winner === DRAW) return;
    const loser = l.winner === l.a ? l.b : l.a;
    wins[l.winner] = (wins[l.winner] || 0) + 1;
    if (loser) losses[loser] = (losses[loser] || 0) + 1;
  });
  // Terminé hors Survival : l'ordre est celui des places finales ; sinon celui des points.
  const place = new Map<string, number>();
  if (t.format && t.format !== 'survival' && t.status === 'finished') finalPlacements(t).forEach((g, i) => g.forEach(id => place.set(id, i)));
  else if (t.finals?.format === 'battle_royale' && (t.finals.advance || (t.finals.rank && t.finals.rank !== 'points'))) brStandings(t).forEach((r, i) => place.set(r.id, i));
  return t.players.slice()
    .sort((x, y) => (place.get(x.id) ?? 1e9) - (place.get(y.id) ?? 1e9) || (t.points[y.id] || 0) - (t.points[x.id] || 0) || (wins[y.id] || 0) - (wins[x.id] || 0))
    .map(p => ({ id: p.id, name: p.name, pts: t.points[p.id] || 0, wins: wins[p.id] || 0, losses: losses[p.id] || 0 }));
}

/** Places finales d'un tournoi, de la 1re à la dernière : chaque groupe réunit les joueurs à la même place (éliminés au même
 *  tour). Les éliminés en poules viennent après les finalistes, selon leur rang dans leur poule. */
export function finalPlacements(t: Tournament): string[][] {
  const f = t.finals;
  const groups: string[][] = [];
  const placed = new Set<string>();
  const add = (ids: (string | null | undefined)[]) => {
    const g = ids.filter((id): id is string => !!id && id !== BYE && id !== DRAW && !placed.has(id) && t.players.some(p => p.id === id));
    const unique = Array.from(new Set(g));
    unique.forEach(id => placed.add(id));
    if (unique.length) groups.push(unique);
  };
  const loserOf = (m: BracketMatch | null | undefined) => (m && !m.bye && m.winner && m.a && m.b ? (m.winner === m.a ? m.b : m.a) : null);
  add([t.champion]);
  if (f?.format === 'roundrobin') rrRanking(t).forEach(r => add([r.id]));
  else if (f?.format === 'swiss') swissStandings(t).forEach(r => add([r.id]));
  else if (f?.format === 'battle_royale' && f.advance) {
    // Éliminés au même tour à la même place de série : ex æquo.
    const groupsByKey = new Map<string, string[]>();
    brStandings(t).forEach(r => { const key = `${r.round}-${r.rank}`; groupsByKey.set(key, (groupsByKey.get(key) || []).concat(r.id)); });
    groupsByKey.forEach(ids => add(ids));
  }
  else if (f?.format === 'battle_royale' && f.rank && f.rank !== 'points') brStandings(t).forEach(r => add([r.id]));
  else if (f?.format === 'battle_royale') {
    const byPts = new Map<number, string[]>();
    t.players.forEach(p => { const v = t.points[p.id] || 0; byPts.set(v, (byPts.get(v) || []).concat(p.id)); });
    Array.from(byPts.keys()).sort((a, b) => b - a).forEach(v => add(byPts.get(v)!));
  } else if (f?.format === 'single') {
    const walk = (b: Bracket) => {
      const rounds = b.rounds;
      add([rounds[rounds.length - 1]?.[0]?.winner]);
      for (let r = rounds.length - 1; r >= 0; r--) {
        const third = b.thirdPlace;
        if (r === rounds.length - 2 && third) { add([third.winner]); add([loserOf(third)]); }
        const sub = b.subs?.find(s => s.round === r);
        if (sub) walk(sub.bracket);
        add(rounds[r].map(loserOf));
      }
    };
    walk(f.bracket);
  } else if (f?.format === 'double') {
    add([loserOf(f.gf2) ?? loserOf(f.gf)]);
    for (let r = f.lb.length - 1; r >= 0; r--) add(f.lb[r].map(loserOf));
  }
  // La phase de poules en cours, puis les précédentes (de la plus récente à la première).
  for (const pools of [t.pools, ...(t.stages || []).slice().reverse()]) {
    if (!pools.length) continue;
    const orders = pools.map(p => (p.finalOrder ?? (p.phase === 'roundrobin' || p.rrmatches?.length ? poolRRRanking(t, p).map(r => r.id) : poolFinishOrder(t, p))));
    const depth = orders.reduce((m, o) => Math.max(m, o.length), 0);
    for (let rank = 0; rank < depth; rank++) add(orders.map(o => o[rank]));
  }
  add(t.players.map(p => p.id));
  return groups;
}

/** Points attribués selon la place finale, hors Survival. */
export function placementPoints(rank: number): number {
  return rank === 1 ? 10 : rank === 2 ? 7 : rank <= 4 ? 5 : rank <= 8 ? 3 : 1;
}

/** Ce qu'un tournoi rapporte au classement du site, par joueur. Survival : les points du barème, au fil de l'eau. Autres
 *  formats : des points selon la place, une fois le tournoi terminé, pour ceux qui ont réellement joué. */
export function rankingPoints(t: Tournament): Record<string, number> {
  if (!t.format || t.format === 'survival') return t.points || {};
  const out: Record<string, number> = {};
  if (t.status !== 'finished') return out;
  const played = new Set<string>();
  t.log.forEach(l => { if (l.a) played.add(l.a); if (l.b) played.add(l.b); });
  let rank = 1;
  for (const group of finalPlacements(t)) {
    for (const id of group) if (played.has(id) && !(t.disqualified || []).includes(id)) out[id] = placementPoints(rank);
    rank += group.length;
  }
  return out;
}

/* ---------- Survival Rating (ELO) multi-tournois ---------- */

export function ratings(tournaments: Tournament[]): Record<string, number> {
  const R: Record<string, number> = {};
  const BASE = 1000, K = 32;
  const get = (n: string) => { const k = n.toLowerCase(); if (R[k] === undefined) R[k] = BASE; return R[k]; };
  const matches: { ts: number; w: string; l: string; draw?: boolean }[] = [];
  tournaments.forEach(t => t.log.forEach(l => {
    if (l.stage === 'adjust' || l.stage === 'championBonus') return;
    if (l.winner === DRAW) { if (l.a && l.b) matches.push({ ts: l.ts || 0, w: playerName(t, l.a), l: playerName(t, l.b), draw: true }); return; }
    const loserId = l.winner === l.a ? l.b : l.a;
    if (!loserId) return;
    matches.push({ ts: l.ts || 0, w: playerName(t, l.winner), l: playerName(t, loserId) });
  }));
  matches.sort((a, b) => a.ts - b.ts);
  matches.forEach(m => {
    const rw = get(m.w), rl = get(m.l);
    const ew = 1 / (1 + Math.pow(10, (rl - rw) / 400));
    const score = m.draw ? 0.5 : 1;
    R[m.w.toLowerCase()] = rw + K * (score - ew);
    R[m.l.toLowerCase()] = rl - K * (score - ew);
  });
  Object.keys(R).forEach(k => R[k] = Math.round(R[k]));
  return R;
}
