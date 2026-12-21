import { ageOf, parseBirthDate, parsePhone } from './profile-fields';

describe('informations demandées à l\'inscription', () => {
  const now = new Date('2026-12-21T10:00:00Z');

  it('compte l\'âge au jour près', () => {
    expect(ageOf(new Date('2013-12-21T00:00:00Z'), now)).toBe(13);
    expect(ageOf(new Date('2013-12-22T00:00:00Z'), now)).toBe(12);
  });

  it('refuse les moins de 13 ans et les dates impossibles', () => {
    expect(() => parseBirthDate('2015-01-01', now)).toThrow('13 ans');
    expect(() => parseBirthDate('2000-02-31', now)).toThrow();
    expect(() => parseBirthDate('', now)).toThrow();
    expect(parseBirthDate('2000-05-04', now).getUTCFullYear()).toBe(2000);
  });

  it('exige un numéro d\'au moins 8 chiffres', () => {
    expect(() => parsePhone('90 00')).toThrow();
    expect(parsePhone(' +228 90 00 00 00 ')).toBe('+228 90 00 00 00');
  });
});
