import { LoyaltyReason } from '../../generated/prisma';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { PrismaService } from '../prisma/prisma.service';
import { eventIsOver } from './event-over';

/** Inscriptions restées « en attente » alors que leur tournoi, ou son événement, est terminé : elles passent à
 *  « rejected » (rien n'est supprimé) et les points fidélité utilisés sont rendus. Celles dont l'argent a bien été
 *  encaissé en ligne restent en attente, pour ne pas perdre la trace d'un paiement à placer ou rembourser.
 *  Appelée avant chaque lecture des inscriptions : pas besoin de tâche planifiée. */
export async function rejectClosedRegistrations(prisma: PrismaService): Promise<void> {
  const loyalty = new LoyaltyService(prisma);
  const pending = await prisma.registration.findMany({
    where: { paymentStatus: 'pending' },
    select: {
      id: true, userId: true, pointsRedeemed: true,
      tournament: { select: { name: true, status: true, eventId: true, event: { select: { startDate: true, endDate: true } } } },
    },
  });
  if (!pending.length) return;

  const eventIds = [...new Set(pending.map((r) => r.tournament.eventId).filter((id): id is string => !!id))];
  const siblings = eventIds.length
    ? await prisma.tournament.findMany({ where: { eventId: { in: eventIds } }, select: { eventId: true, status: true } })
    : [];
  const closed = pending.filter(({ tournament: t }) =>
    t.status === 'FINISHED'
    || (!!t.event && eventIsOver(t.event, siblings.filter((s) => s.eventId === t.eventId).map((s) => ({ live: s.status === 'LIVE', finished: s.status === 'FINISHED' })))));
  if (!closed.length) return;

  const collected = await prisma.onlinePayment.findMany({
    where: { kind: 'registration', status: 'paid', refId: { in: closed.map((r) => r.id) } },
    select: { refId: true },
  });
  const keep = new Set(collected.map((p) => p.refId));
  for (const r of closed) {
    if (keep.has(r.id)) continue;
    // La condition sur « pending » évite de rembourser deux fois si deux lectures arrivent en même temps.
    const { count } = await prisma.registration.updateMany({ where: { id: r.id, paymentStatus: 'pending' }, data: { paymentStatus: 'rejected' } });
    if (count === 1 && r.pointsRedeemed > 0) {
      await loyalty.award(r.userId, r.pointsRedeemed, LoyaltyReason.REFUND, { registrationId: r.id, note: r.tournament.name });
    }
  }
}
