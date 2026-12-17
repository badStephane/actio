import { getDb } from './db';
import { logEvent } from './audit';
import { DEMO_MODE, demoCashPost } from './demo';

/**
 * Identité du poste de caisse (table `cash_post`, une seule ligne).
 *
 * Un poste = un vendeur à l'entrée (H3). Deux choses à régler, et elles ne servent pas au même :
 * - le CODE, court, s'imprime dans le numéro de chaque ticket (« P2-0042 ») et rend ce numéro
 *   unique sur la soirée alors que chaque caisse compte de son côté, hors ligne (D54) ;
 * - le LIBELLÉ nomme le vendeur dans la clôture. Il ne s'imprime pas sur le ticket du client :
 *   il ne lui sert à rien, et le numéro préfixé suffit à retrouver la caisse en cas de litige.
 *
 * La ligne n'est pas semée par la migration : tant qu'elle n'existe pas, la caisse refuse
 * d'encaisser. Une vente sans poste identifiable ne se consolide pas.
 */

export interface CashPost {
  code: string;
  /** Nom du vendeur. Vide tant qu'il n'est pas saisi : c'est un confort, pas une clé. */
  label: string;
}

/** Il s'imprime dans le numéro : au-delà, le ticket devient illisible. */
export const MAX_POST_CODE_CHARS = 8;

const INVALID_CODE_MESSAGE =
  'Code de poste invalide : 1 à 8 caractères, lettres majuscules, chiffres ou tiret.';

/**
 * Saisie libre -> code imprimable. Les minuscules passent en majuscules et les séparations en
 * tirets plutôt que d'être refusées : « poste 2 » devient « POSTE-2 », ce que l'opérateur voulait.
 */
export const normalizePostCode = (raw: string): string =>
  raw
    .trim()
    .toUpperCase()
    .replace(/[\s_.]+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, MAX_POST_CODE_CHARS);

export const isPostCode = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Z0-9-]{1,8}$/.test(value);

interface Row {
  code: string;
  label: string;
}

/** `null` = poste non réglé. L'appelant doit le dire, pas inventer un code par défaut. */
export const loadCashPost = async (): Promise<CashPost | null> => {
  if (DEMO_MODE) return demoCashPost.current;
  const db = await getDb();
  const rows = await db.select<Row[]>('SELECT code, label FROM cash_post WHERE id = 1');
  if (rows.length === 0) return null;
  const { code, label } = rows[0];
  return isPostCode(code) ? { code, label: typeof label === 'string' ? label : '' } : null;
};

const UPSERT_SQL = `INSERT INTO cash_post (id, code, label, updated_at) VALUES (1, $1, $2, $3)
  ON CONFLICT(id) DO UPDATE SET code = excluded.code, label = excluded.label, updated_at = excluded.updated_at`;

/**
 * Enregistre le poste et rend ce qui a réellement été écrit (code normalisé).
 *
 * Changer le code n'altère AUCUNE vente déjà faite : `sales.post_code` est recopié et gelé, donc
 * les tickets de la nuit gardent le préfixe sous lequel ils ont été imprimés.
 */
export const saveCashPost = async (post: CashPost): Promise<CashPost> => {
  const code = normalizePostCode(post.code);
  if (!isPostCode(code)) throw new Error(INVALID_CODE_MESSAGE);
  const clean: CashPost = { code, label: post.label.trim() };

  if (DEMO_MODE) {
    demoCashPost.current = clean;
  } else {
    const db = await getDb();
    await db.execute(UPSERT_SQL, [clean.code, clean.label, Date.now()]);
  }
  await logEvent('updated', 'system', 'cash_post', `Poste de caisse : ${clean.code}`, {
    code: clean.code,
    hasLabel: clean.label.length > 0,
  });
  return clean;
};
