import { deadlinePassed, registrationDeadline } from './registration-deadline';

describe('date limite des inscriptions', () => {
  const early = new Date('2026-12-20T18:00:00Z'), late = new Date('2026-12-30T18:00:00Z');
  const now = new Date('2026-12-21T10:00:00Z').getTime();

  it('prend la plus proche des deux', () => {
    expect(registrationDeadline(late, early)).toEqual(early);
    expect(registrationDeadline(null, late)).toEqual(late);
    expect(registrationDeadline(null, null)).toBeNull();
  });

  it('ferme les inscriptions une fois la date passée, jamais sans date', () => {
    expect(deadlinePassed(late, early, now)).toBe(true);
    expect(deadlinePassed(late, null, now)).toBe(false);
    expect(deadlinePassed(undefined, undefined, now)).toBe(false);
  });
});
