/** Date limite effective : la plus proche entre celle du tournoi et celle de son événement. */
export function registrationDeadline(own?: Date | null, event?: Date | null): Date | null {
  const set = [own, event].filter((d): d is Date => !!d);
  return set.length ? new Date(Math.min(...set.map((d) => d.getTime()))) : null;
}

export function deadlinePassed(own?: Date | null, event?: Date | null, now = Date.now()): boolean {
  const end = registrationDeadline(own, event);
  return !!end && end.getTime() <= now;
}
