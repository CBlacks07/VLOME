/** Un événement est terminé une fois passé le dernier jour annoncé (date de fin, ou de début à défaut : on laisse toute la
 *  journée), ou dès que tous ses tournois le sont. Tant qu'un de ses tournois se joue encore, il ne l'est pas. */
export function eventIsOver(
  ev: { startDate: Date | null; endDate: Date | null },
  tournaments: { live: boolean; finished: boolean }[] = [],
  now = Date.now(),
): boolean {
  if (tournaments.some((t) => t.live)) return false;
  if (tournaments.length > 0 && tournaments.every((t) => t.finished)) return true;
  const end = ev.endDate ?? ev.startDate;
  return !!end && end.getTime() + 24 * 3600 * 1000 < now;
}
