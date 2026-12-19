import { Activity, ActivityKind } from '../types';
import { getDb } from './db';
import { logEvent } from './audit';
import { DEMO_MODE, demoActivities, demoRegistrations, demoSales } from './demo';
import { parseAmountXof } from './amount';
import { assertWritable } from './writeLock';

export const ACTIVITY_IN_USE_MESSAGE = 'Cette activité a encore des inscriptions : archivez-la plutôt.';
export const SOIREE_IN_USE_MESSAGE = 'Cette soirée a déjà des ventes : archivez-la plutôt.';
const INVALID_DEFAULT_AMOUNT_MESSAGE = 'Montant par défaut invalide : entier positif ou nul, en francs CFA.';

const isForeignKeyError = (error: unknown): boolean =>
  /FOREIGN KEY constraint failed/i.test(error instanceof Error ? error.message : String(error));

/** Montant par défaut : absent, ou entier XOF >= 0 (D1). */
const assertDefaultAmount = (amount: number | undefined): void => {
  if (amount !== undefined && parseAmountXof(amount) === null) {
    throw new Error(INVALID_DEFAULT_AMOUNT_MESSAGE);
  }
};

interface Row {
  id: string;
  name: string;
  color: string;
  kind: ActivityKind;
  event_date: string | null;
  default_amount: number | null;
  archived_at: number | null;
  created_at: number;
}

const COLUMNS = 'id, name, color, kind, event_date, default_amount, archived_at, created_at';

const rowToActivity = (r: Row): Activity => ({
  id: r.id,
  name: r.name,
  color: r.color,
  /* Une base d'avant la migration 15 n'existe plus, mais une sorte inconnue retombe sur
     `inscription` : le métier d'origine, celui qu'on ne peut pas se tromper en affichant. */
  kind: r.kind === 'billetterie' ? 'billetterie' : 'inscription',
  eventDate: r.event_date ?? undefined,
  defaultAmount: r.default_amount ?? undefined,
  archivedAt: r.archived_at ?? undefined,
  createdAt: r.created_at,
});

const byEventDateThenName = (a: Activity, b: Activity): number =>
  (a.eventDate ?? '9999-12-31').localeCompare(b.eventDate ?? '9999-12-31') ||
  a.name.localeCompare(b.name);

/**
 * Les activités, filtrées par sorte quand l'appelant en demande une (D52).
 *
 * Sans `kind`, TOUT est rendu : c'est ce qu'attend l'écran Activités, qui gère les deux mondes.
 * Les guichets, eux, passent leur sorte — une soirée n'a rien à faire dans la liste déroulante
 * d'une inscription, ni une activité d'inscription dans la caisse.
 */
export const getActivities = async (includeArchived = false, kind?: ActivityKind): Promise<Activity[]> => {
  if (DEMO_MODE) {
    const sorted = includeArchived
      ? [...demoActivities].sort(
          (a, b) =>
            Number(a.archivedAt != null) - Number(b.archivedAt != null) ||
            byEventDateThenName(a, b)
        )
      : demoActivities.filter((a) => a.archivedAt == null).sort(byEventDateThenName);
    return kind ? sorted.filter((a) => a.kind === kind) : sorted;
  }
  const db = await getDb();
  const where = [
    includeArchived ? null : 'archived_at IS NULL',
    kind ? 'kind = $1' : null,
  ].filter((clause) => clause !== null);
  const sql =
    `SELECT ${COLUMNS} FROM activities` +
    (where.length > 0 ? ` WHERE ${where.join(' AND ')}` : '') +
    ` ORDER BY ${includeArchived ? 'archived_at IS NOT NULL, ' : ''}COALESCE(event_date, '9999-12-31'), name`;
  const rows = await db.select<Row[]>(sql, kind ? [kind] : []);
  return rows.map(rowToActivity);
};

export const getActivityById = async (id: string): Promise<Activity | null> => {
  if (DEMO_MODE) return demoActivities.find((a) => a.id === id) ?? null;
  const db = await getDb();
  const rows = await db.select<Row[]>(
    `SELECT ${COLUMNS} FROM activities WHERE id = $1 LIMIT 1`,
    [id]
  );
  return rows.length > 0 ? rowToActivity(rows[0]) : null;
};

export const addActivity = async (
  data: Omit<Activity, 'id' | 'createdAt' | 'archivedAt'>
): Promise<Activity> => {
  assertWritable();
  assertDefaultAmount(data.defaultAmount);
  const newActivity: Activity = {
    ...data,
    id: crypto.randomUUID(),
    createdAt: Date.now(),
  };
  if (DEMO_MODE) {
    demoActivities.push(newActivity);
    await logEvent('created', 'activity', newActivity.id, newActivity.name);
    return newActivity;
  }
  const db = await getDb();
  await db.execute(
    `INSERT INTO activities (id, name, color, kind, event_date, default_amount, archived_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, NULL, $7)`,
    [
      newActivity.id,
      newActivity.name,
      newActivity.color,
      newActivity.kind,
      newActivity.eventDate ?? null,
      newActivity.defaultAmount ?? null,
      newActivity.createdAt,
    ]
  );
  await logEvent('created', 'activity', newActivity.id, newActivity.name);
  return newActivity;
};

/**
 * La SORTE n'est pas modifiable (d'où son absence du type) : une soirée qui a déjà des ventes ne
 * peut pas redevenir une activité d'inscription sans rendre sa clôture incompréhensible.
 * Se tromper de sorte se répare en supprimant l'activité tant qu'elle est vide.
 */
export const updateActivity = async (
  activity: Omit<Activity, 'createdAt' | 'archivedAt' | 'kind'>
): Promise<void> => {
  assertWritable();
  assertDefaultAmount(activity.defaultAmount);
  if (DEMO_MODE) {
    const i = demoActivities.findIndex((a) => a.id === activity.id);
    if (i !== -1) demoActivities[i] = { ...demoActivities[i], ...activity };
    await logEvent('updated', 'activity', activity.id, activity.name);
    return;
  }
  const db = await getDb();
  await db.execute(
    `UPDATE activities SET name = $1, color = $2, event_date = $3, default_amount = $4 WHERE id = $5`,
    [
      activity.name,
      activity.color,
      activity.eventDate ?? null,
      activity.defaultAmount ?? null,
      activity.id,
    ]
  );
  await logEvent('updated', 'activity', activity.id, activity.name);
};

export const archiveActivity = async (id: string): Promise<void> => {
  assertWritable();
  if (DEMO_MODE) {
    const a = demoActivities.find((x) => x.id === id);
    if (a) {
      a.archivedAt = Date.now();
      await logEvent('archived', 'activity', id, a.name);
    }
    return;
  }
  const db = await getDb();
  const before = await getActivityById(id);
  await db.execute('UPDATE activities SET archived_at = $1 WHERE id = $2', [Date.now(), id]);
  if (before) await logEvent('archived', 'activity', id, before.name);
};

export const unarchiveActivity = async (id: string): Promise<void> => {
  assertWritable();
  if (DEMO_MODE) {
    const a = demoActivities.find((x) => x.id === id);
    if (a) {
      a.archivedAt = undefined;
      await logEvent('unarchived', 'activity', id, a.name);
    }
    return;
  }
  const db = await getDb();
  const before = await getActivityById(id);
  await db.execute('UPDATE activities SET archived_at = NULL WHERE id = $1', [id]);
  if (before) await logEvent('unarchived', 'activity', id, before.name);
};

export const countRegistrationsForActivity = async (id: string): Promise<number> => {
  if (DEMO_MODE) return demoRegistrations.filter((r) => r.activityId === id).length;
  const db = await getDb();
  const rows = await db.select<{ n: number }[]>(
    'SELECT COUNT(*) as n FROM registrations WHERE activity_id = $1',
    [id]
  );
  return rows[0]?.n ?? 0;
};

/** Nombre d'inscriptions par activité, en une seule requête. Les activités sans inscription sont absentes. */
export const countRegistrationsByActivity = async (): Promise<Record<string, number>> => {
  if (DEMO_MODE) {
    return demoRegistrations.reduce<Record<string, number>>(
      (acc, r) => ({ ...acc, [r.activityId]: (acc[r.activityId] ?? 0) + 1 }),
      {}
    );
  }
  const db = await getDb();
  const rows = await db.select<{ activity_id: string; n: number }[]>(
    'SELECT activity_id, COUNT(*) AS n FROM registrations GROUP BY activity_id'
  );
  return Object.fromEntries(rows.map((r) => [r.activity_id, r.n]));
};

/**
 * Supprime une activité sans inscription. Si des inscriptions — ou, pour une soirée, des ventes —
 * la référencent, la clé étrangère (ON DELETE RESTRICT) refuse : on lève le message de sa sorte,
 * parce qu'« encore des inscriptions » ne dit rien à quelqu'un qui tient une caisse.
 */
export const deleteActivity = async (id: string): Promise<void> => {
  assertWritable();
  if (DEMO_MODE) {
    if (demoSales.some((v) => v.activityId === id)) throw new Error(SOIREE_IN_USE_MESSAGE);
    if (demoRegistrations.some((r) => r.activityId === id)) throw new Error(ACTIVITY_IN_USE_MESSAGE);
    const i = demoActivities.findIndex((a) => a.id === id);
    const before = i !== -1 ? demoActivities[i] : null;
    if (i !== -1) demoActivities.splice(i, 1);
    if (before) await logEvent('deleted', 'activity', id, before.name);
    return;
  }
  const db = await getDb();
  const before = await getActivityById(id);
  try {
    await db.execute('DELETE FROM activities WHERE id = $1', [id]);
  } catch (error) {
    if (isForeignKeyError(error)) {
      const message = before?.kind === 'billetterie' ? SOIREE_IN_USE_MESSAGE : ACTIVITY_IN_USE_MESSAGE;
      throw new Error(message, { cause: error });
    }
    throw error;
  }
  if (before) await logEvent('deleted', 'activity', id, before.name);
};
