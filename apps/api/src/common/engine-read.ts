import { Prisma } from '../../generated/prisma';
import type { PrismaService } from '../prisma/prisma.service';

/**
 * Lectures « pour afficher » de l'état moteur. Il embarque jusqu'à 25 copies complètes de lui-même (`_undo`,
 * pour annuler un résultat) : les rapatrier à chaque visite consommait l'essentiel du quota de transfert de la
 * base. Ici elles restent dans la base ; seul subsiste un repère « il y a quelque chose à annuler ».
 *
 * À NE JAMAIS réenregistrer : un état lu ainsi puis sauvegardé perdrait l'historique d'annulation.
 * Toute écriture relit la ligne complète (`findUnique` sans `select`).
 */
export const TOURNAMENT_WITHOUT_STATE = Object.fromEntries(
  Object.values(Prisma.TournamentScalarFieldEnum).filter((f) => f !== 'engineState').map((f) => [f, true]),
) as { [K in Exclude<Prisma.TournamentScalarFieldEnum, 'engineState'>]: true };

/** Ajoute à des lignes lues sans `engineState` leur état allégé. Une ligne qui l'a déjà est laissée telle quelle. */
export async function withStates<T extends { id: string }>(prisma: PrismaService, rows: T[]): Promise<(T & { engineState: Prisma.JsonValue })[]> {
  const ids = rows.filter((r) => !('engineState' in r)).map((r) => r.id);
  const states = new Map<string, Prisma.JsonValue>();
  if (ids.length) {
    const found = await prisma.$queryRaw<{ id: string; state: Prisma.JsonValue }[]>`
      SELECT id, CASE WHEN jsonb_typeof("engineState"->'_undo') = 'array'
        THEN jsonb_set("engineState", '{_undo}', CASE WHEN jsonb_array_length("engineState"->'_undo') > 0 THEN '[""]'::jsonb ELSE '[]'::jsonb END)
        ELSE "engineState" END AS state
      FROM "Tournament" WHERE id IN (${Prisma.join(ids)})`;
    for (const f of found) states.set(f.id, f.state);
  }
  return rows.map((r) => ({ engineState: states.get(r.id) ?? null, ...r }) as T & { engineState: Prisma.JsonValue });
}
