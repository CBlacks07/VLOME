import { BadRequestException } from '@nestjs/common';

export const MIN_AGE = 13; // voir la politique de confidentialité

/** Âge révolu à la date `now`. */
export function ageOf(birth: Date, now = new Date()): number {
  const before = now.getUTCMonth() < birth.getUTCMonth() || (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() < birth.getUTCDate());
  return now.getUTCFullYear() - birth.getUTCFullYear() - (before ? 1 : 0);
}

/** « AAAA-MM-JJ » → date ; refuse une date impossible ou un âge hors limites. */
export function parseBirthDate(value: string | undefined, now = new Date()): Date {
  const v = (value || '').trim();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00.000Z`) : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw new BadRequestException('Indique ta date de naissance.');
  const age = ageOf(d, now);
  if (age < MIN_AGE) throw new BadRequestException(`L'inscription est réservée aux personnes d'au moins ${MIN_AGE} ans.`);
  if (age > 100) throw new BadRequestException('Date de naissance invalide.');
  return d;
}

export function parsePhone(value: string | undefined): string {
  const v = (value || '').trim();
  if (v.replace(/\D/g, '').length < 8) throw new BadRequestException('Indique un numéro de téléphone ou WhatsApp valide.');
  return v;
}
