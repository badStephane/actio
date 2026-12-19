import { Activity } from '../types';
import { getDb } from './db';
import { logEvent } from './audit';
import { DEMO_MODE, demoActivities, demoTicketTypes } from './demo';
import { SoireeSheet } from './soireeFile';
import { assertWritable } from './writeLock';

/**
 * Applique à ce poste le réglage d'une soirée reçu d'un autre (D55).
 *
 * Les identifiants de la fiche sont RECOPIÉS tels quels : c'est tout l'intérêt de l'échange. Deux
 * postes qui ont la même soirée sous le même identifiant et les mêmes catégories sous les mêmes
 * identifiants peuvent voir leurs clôtures s'additionner ligne à ligne (R13).
 *
 * Ce que l'import NE touche PAS :
 * - `received_qty` : les souches sont locales au poste (D60), chacun reçoit son propre bloc ;
 * - les ventes déjà encaissées ici : leur instantané est gelé (D32), un nouveau prix ne les
 *   réécrit pas ;
 * - `archived_at` d'une catégorie archivée ici : un poste peut avoir retiré une catégorie de sa
 *   grille pour de bonnes raisons (plus de souches), et la fiche n'a pas à la lui réimposer.
 */
export const applySoireeSheet = async (sheet: SoireeSheet): Promise<Activity> => {
  assertWritable();
  const { activity, ticketTypes } = sheet;
  const now = Date.now();
  const imported: Activity = {
    id: activity.id,
    name: activity.name,
    color: activity.color,
    kind: 'billetterie',
    ...(activity.eventDate ? { eventDate: activity.eventDate } : {}),
    createdAt: now,
  };

  if (DEMO_MODE) {
    const index = demoActivities.findIndex((a) => a.id === activity.id);
    if (index === -1) {
      demoActivities.push(imported);
    } else {
      demoActivities[index] = { ...demoActivities[index], ...imported, createdAt: demoActivities[index].createdAt };
    }
    for (const type of ticketTypes) {
      const existing = demoTicketTypes.findIndex((t) => t.id === type.id);
      if (existing === -1) {
        demoTicketTypes.push({ ...type, activityId: activity.id, createdAt: now });
      } else {
        demoTicketTypes[existing] = { ...demoTicketTypes[existing], ...type };
      }
    }
    await logEvent('imported', 'activity', activity.id, `Soirée « ${activity.name} » importée`, {
      ticketTypes: ticketTypes.length,
    });
    return imported;
  }

  const db = await getDb();
  await db.execute(
    `INSERT INTO activities (id, name, color, kind, event_date, default_amount, archived_at, created_at)
     VALUES ($1, $2, $3, 'billetterie', $4, NULL, NULL, $5)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, color = excluded.color, event_date = excluded.event_date`,
    [imported.id, imported.name, imported.color, imported.eventDate ?? null, now]
  );

  for (const type of ticketTypes) {
    await db.execute(
      `INSERT INTO ticket_types (id, activity_id, label, unit_price, color, sort_order, received_qty, archived_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, NULL, NULL, $7)
       ON CONFLICT(id) DO UPDATE SET
         label = excluded.label,
         unit_price = excluded.unit_price,
         color = excluded.color,
         sort_order = excluded.sort_order`,
      [type.id, activity.id, type.label, type.unitPrice, type.color, type.sortOrder, now]
    );
  }

  await logEvent('imported', 'activity', activity.id, `Soirée « ${activity.name} » importée`, {
    ticketTypes: ticketTypes.length,
  });
  return imported;
};
