import { eventIsOver } from './event-over';

const day = (d: string) => new Date(`${d}T00:00:00.000Z`);
const at = (d: string) => Date.parse(d);

describe('eventIsOver', () => {
  const ev = { startDate: day('2026-12-05'), endDate: day('2026-12-13') };

  it('laisse tout le dernier jour, puis passe en historique', () => {
    expect(eventIsOver(ev, [], at('2026-12-13T23:00:00Z'))).toBe(false);
    expect(eventIsOver(ev, [], at('2026-12-14T01:00:00Z'))).toBe(true);
  });

  it('reste en cours tant qu\'un tournoi se joue, et se termine dès que tous sont finis', () => {
    expect(eventIsOver(ev, [{ live: true, finished: false }], at('2026-12-20T00:00:00Z'))).toBe(false);
    expect(eventIsOver(ev, [{ live: false, finished: true }], at('2026-12-06T00:00:00Z'))).toBe(true);
  });

  it('sans aucune date, ne se termine pas tout seul', () => {
    expect(eventIsOver({ startDate: null, endDate: null })).toBe(false);
  });
});
