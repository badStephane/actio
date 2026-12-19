import { MAX_TICKET_LABEL_CHARS, TicketType } from '../types';
import { getDb } from './db';
import { logEvent } from './audit';
import { parseAmountXof } from './amount';
import { DEMO_MODE, demoTicketTypes } from './demo';
import { assertWritable } from './writeLock';

/**
 * Catégories de tickets d'une soirée : « VIP », « Ordinaire », « Sacré »…
 *
 * Les ventes ne référencent PAS cette table : elles recopient le libellé et le prix dans leur
 * instantané gelé (D32). Une catégorie peut donc être renommée, re-tarifée ou supprimée sans
 * toucher à un seul ticket déjà imprimé — et c'est précisément ce qu'on veut.
 *
 * Les changements sont journalisés sous l'entité `activity`, avec l'identifiant de la SOIRÉE :
 * l'historique se lit alors soirée par soirée, ce qui est la question qu'on se pose.
 */

const INVALID_PRICE_MESSAGE = 'Prix du ticket invalide : entier positif ou nul, en francs CFA.';
const INVALID_RECEIVED_MESSAGE = 'Quantité reçue invalide : entier positif ou nul, ou rien.';

interface Row {
  id: string;
  activity_id: string;
  label: string;
  unit_price: number;
  color: string;
  sort_order: number;
  received_qty: number | null;
  archived_at: number | null;
  created_at: number;
}

const COLUMNS = 'id, activity_id, label, unit_price, color, sort_order, received_qty, archived_at, created_at';

const rowToTicketType = (r: Row): TicketType => ({
  id: r.id,
  activityId: r.activity_id,
  label: r.label,
  unitPrice: r.unit_price,
  color: r.color,
  sortOrder: r.sort_order,
  receivedQty: r.received_qty ?? undefined,
  archivedAt: r.archived_at ?? undefined,
  createdAt: r.created_at,
});

/** Ce que l'opérateur saisit, ramené à ce que le schéma accepte — ou refusé avec un message. */
const sanitize = <T extends { label: string; unitPrice: number; receivedQty?: number }>(input: T): T => {
  const label = input.label.trim().slice(0, MAX_TICKET_LABEL_CHARS);
  if (label.length === 0) throw new Error('Le libellé du ticket est obligatoire.');
  if (parseAmountXof(input.unitPrice) === null) throw new Error(INVALID_PRICE_MESSAGE);
  if (
    input.receivedQty !== undefined &&
    (!Number.isInteger(input.receivedQty) || input.receivedQty < 0)
  ) {
    throw new Error(INVALID_RECEIVED_MESSAGE);
  }
  return { ...input, label };
};

const bySortOrderThenLabel = (a: TicketType, b: TicketType): number =>
  a.sortOrder - b.sortOrder || a.label.localeCompare(b.label);

export const getTicketTypes = async (activityId: string, includeArchived = false): Promise<TicketType[]> => {
  if (DEMO_MODE) {
    return demoTicketTypes
      .filter((t) => t.activityId === activityId && (includeArchived || t.archivedAt == null))
      .sort(bySortOrderThenLabel);
  }
  const db = await getDb();
  const sql =
    `SELECT ${COLUMNS} FROM ticket_types WHERE activity_id = $1` +
    (includeArchived ? '' : ' AND archived_at IS NULL') +
    ' ORDER BY sort_order, label';
  const rows = await db.select<Row[]>(sql, [activityId]);
  return rows.map(rowToTicketType);
};

export type NewTicketType = Omit<TicketType, 'id' | 'createdAt' | 'archivedAt' | 'sortOrder'> & {
  sortOrder?: number;
};

/**
 * Ajoute une catégorie. Sans `sortOrder`, elle se range à la fin : l'opérateur saisit ses
 * catégories dans l'ordre où il veut les voir à la caisse.
 */
export const addTicketType = async (input: NewTicketType): Promise<TicketType> => {
  assertWritable();
  const clean = sanitize(input);
  const existing = await getTicketTypes(clean.activityId, true);
  const created: TicketType = {
    ...clean,
    sortOrder: clean.sortOrder ?? existing.length,
    id: crypto.randomUUID(),
    createdAt: Date.now(),
  };

  if (DEMO_MODE) {
    demoTicketTypes.push(created);
  } else {
    const db = await getDb();
    await db.execute(
      `INSERT INTO ticket_types (${COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8)`,
      [
        created.id,
        created.activityId,
        created.label,
        created.unitPrice,
        created.color,
        created.sortOrder,
        created.receivedQty ?? null,
        created.createdAt,
      ]
    );
  }
  await logEvent('created', 'activity', created.activityId, `Catégorie « ${created.label} » ajoutée`, {
    ticketTypeId: created.id,
    unitPrice: created.unitPrice,
    receivedQty: created.receivedQty ?? null,
  });
  return created;
};

/**
 * Modifie une catégorie et rend la version écrite.
 *
 * Changer un prix en pleine soirée est LÉGITIME (une promotion de fin de nuit, une erreur de
 * saisie) et sans danger : les ventes déjà encaissées gardent le prix de leur instantané.
 */
export const updateTicketType = async (
  type: Omit<TicketType, 'createdAt' | 'archivedAt'>
): Promise<TicketType> => {
  assertWritable();
  const clean = sanitize(type);
  if (DEMO_MODE) {
    const i = demoTicketTypes.findIndex((t) => t.id === clean.id);
    if (i !== -1) demoTicketTypes[i] = { ...demoTicketTypes[i], ...clean };
  } else {
    const db = await getDb();
    await db.execute(
      `UPDATE ticket_types SET label = $1, unit_price = $2, color = $3, sort_order = $4, received_qty = $5
       WHERE id = $6`,
      [clean.label, clean.unitPrice, clean.color, clean.sortOrder, clean.receivedQty ?? null, clean.id]
    );
  }
  await logEvent('updated', 'activity', clean.activityId, `Catégorie « ${clean.label} » modifiée`, {
    ticketTypeId: clean.id,
    unitPrice: clean.unitPrice,
    receivedQty: clean.receivedQty ?? null,
  });
  const stored = (await getTicketTypes(clean.activityId, true)).find((t) => t.id === clean.id);
  if (!stored) throw new Error('La catégorie a disparu pendant sa modification.');
  return stored;
};

/**
 * Archive une catégorie : elle sort de la caisse et reste dans la clôture.
 *
 * C'est la bonne manière de retirer une catégorie en cours de soirée — la supprimer ferait
 * disparaître sa quantité reçue, donc le contrôle des souches (D60).
 */
export const archiveTicketType = async (type: TicketType): Promise<void> => {
  assertWritable();
  const archivedAt = Date.now();
  if (DEMO_MODE) {
    const i = demoTicketTypes.findIndex((t) => t.id === type.id);
    if (i !== -1) demoTicketTypes[i] = { ...demoTicketTypes[i], archivedAt };
  } else {
    const db = await getDb();
    await db.execute('UPDATE ticket_types SET archived_at = $1 WHERE id = $2', [archivedAt, type.id]);
  }
  await logEvent('archived', 'activity', type.activityId, `Catégorie « ${type.label} » archivée`, {
    ticketTypeId: type.id,
  });
};

export const unarchiveTicketType = async (type: TicketType): Promise<void> => {
  assertWritable();
  if (DEMO_MODE) {
    const i = demoTicketTypes.findIndex((t) => t.id === type.id);
    if (i !== -1) demoTicketTypes[i] = { ...demoTicketTypes[i], archivedAt: undefined };
  } else {
    const db = await getDb();
    await db.execute('UPDATE ticket_types SET archived_at = NULL WHERE id = $1', [type.id]);
  }
  await logEvent('unarchived', 'activity', type.activityId, `Catégorie « ${type.label} » réactivée`, {
    ticketTypeId: type.id,
  });
};

/**
 * Supprime une catégorie. Aucune vente ne la référence (les ventes recopient), donc rien ne
 * casse : c'est la sortie pour une catégorie saisie par erreur, avant la première vente.
 */
export const deleteTicketType = async (type: TicketType): Promise<void> => {
  assertWritable();
  if (DEMO_MODE) {
    const i = demoTicketTypes.findIndex((t) => t.id === type.id);
    if (i !== -1) demoTicketTypes.splice(i, 1);
  } else {
    const db = await getDb();
    await db.execute('DELETE FROM ticket_types WHERE id = $1', [type.id]);
  }
  await logEvent('deleted', 'activity', type.activityId, `Catégorie « ${type.label} » supprimée`, {
    ticketTypeId: type.id,
  });
};
