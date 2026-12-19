import { getDb } from './db';
import { logEvent } from './audit';
import { DEMO_MODE, demoImportedClosures } from './demo';
import { ClosureSheet, parseClosureSheet } from './closureFile';
import { assertWritable } from './writeLock';

/**
 * Les clôtures des AUTRES postes, telles qu'on les a importées ici (D57).
 *
 * Ce poste ne reçoit jamais les ventes d'un autre : il reçoit le résumé de sa nuit, et le range tel
 * quel. Le texte d'origine est conservé en base (`payload`) plutôt qu'éclaté en colonnes : c'est
 * une pièce reçue, pas une donnée de ce poste, et la relire doit rendre exactement ce que l'autre
 * caisse a arrêté.
 *
 * La clé est (poste, soirée) : réimporter une fiche corrigée REMPLACE la précédente, ce qui est le
 * comportement attendu quand un poste refait sa clôture après avoir annulé une vente oubliée.
 */
export interface ImportedClosure {
  postCode: string;
  activityId: string;
  sheet: ClosureSheet;
  importedAt: number;
}

interface Row {
  post_code: string;
  activity_id: string;
  payload: string;
  imported_at: number;
}

const rowToImported = (row: Row): ImportedClosure => ({
  postCode: row.post_code,
  activityId: row.activity_id,
  // Relecture stricte : une fiche retouchée en base ne doit pas entrer dans un total.
  sheet: parseClosureSheet(row.payload),
  importedAt: row.imported_at,
});

export const getImportedClosures = async (activityId: string): Promise<ImportedClosure[]> => {
  if (DEMO_MODE) {
    return demoImportedClosures
      .filter((c) => c.activityId === activityId)
      .sort((a, b) => a.postCode.localeCompare(b.postCode));
  }
  const db = await getDb();
  const rows = await db.select<Row[]>(
    'SELECT post_code, activity_id, payload, imported_at FROM imported_closures WHERE activity_id = $1 ORDER BY post_code',
    [activityId]
  );
  return rows.map(rowToImported);
};

/**
 * Range la fiche d'un autre poste. Sa propre fiche est REFUSÉE : l'importer doublerait la caisse de
 * ce poste dans le total consolidé, et c'est l'erreur la plus facile à commettre à 4 h du matin
 * avec trois clés USB sur la table.
 */
export const saveImportedClosure = async (sheet: ClosureSheet, ownPostCode: string): Promise<ImportedClosure> => {
  assertWritable();
  if (sheet.postCode === ownPostCode) {
    throw new Error(
      `Cette fiche est celle du poste ${sheet.postCode}, c'est-à-dire ce poste : ses ventes sont déjà comptées ici.`
    );
  }

  const importedAt = Date.now();
  const entry: ImportedClosure = {
    postCode: sheet.postCode,
    activityId: sheet.activityId,
    sheet,
    importedAt,
  };

  if (DEMO_MODE) {
    const index = demoImportedClosures.findIndex(
      (c) => c.postCode === sheet.postCode && c.activityId === sheet.activityId
    );
    if (index === -1) demoImportedClosures.push(entry);
    else demoImportedClosures[index] = entry;
  } else {
    const db = await getDb();
    await db.execute(
      `INSERT INTO imported_closures (post_code, activity_id, payload, imported_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT(post_code, activity_id) DO UPDATE SET payload = excluded.payload, imported_at = excluded.imported_at`,
      [sheet.postCode, sheet.activityId, JSON.stringify(sheet), importedAt]
    );
  }

  await logEvent('imported', 'activity', sheet.activityId, `Clôture du poste ${sheet.postCode} importée`, {
    total: sheet.total,
    cashToRemit: sheet.cashToRemit,
    tickets: sheet.ticketCount,
  });
  return entry;
};

export const deleteImportedClosure = async (postCode: string, activityId: string): Promise<void> => {
  assertWritable();
  if (DEMO_MODE) {
    const index = demoImportedClosures.findIndex((c) => c.postCode === postCode && c.activityId === activityId);
    if (index !== -1) demoImportedClosures.splice(index, 1);
  } else {
    const db = await getDb();
    await db.execute('DELETE FROM imported_closures WHERE post_code = $1 AND activity_id = $2', [
      postCode,
      activityId,
    ]);
  }
  await logEvent('deleted', 'activity', activityId, `Clôture importée du poste ${postCode} retirée`);
};
