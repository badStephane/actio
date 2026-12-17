import { invoke } from '@tauri-apps/api/core';
import { DEMO_MODE } from './demo';

/**
 * Les fiches Actio qui circulent entre postes, en fichier (D55).
 *
 * Les boîtes de dialogue vivent côté Rust (src-tauri/src/commands.rs), comme pour les
 * sauvegardes : c'est là que sont les permissions, et le texte lu est borné en taille avant
 * d'arriver ici. Ce module ne fait que traduire les rejets en Error au message français.
 */

const DEMO_ERROR = 'Indisponible en mode démonstration.';

const call = async <T>(command: string, args: Record<string, unknown>): Promise<T> => {
  if (DEMO_MODE) throw new Error(DEMO_ERROR);
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw new Error(typeof error === 'string' ? error : error instanceof Error ? error.message : String(error), {
      cause: error,
    });
  }
};

/** `false` = l'opérateur a annulé le dialogue, ce qui n'est pas une erreur. */
export const saveActioFile = async (title: string, defaultName: string, contents: string): Promise<boolean> => {
  const path = await call<string | null>('export_json_file', { title, defaultName, contents });
  return path !== null;
};

/** `null` = annulé. Le texte est rendu tel quel : c'est à l'appelant de le valider. */
export const openActioFile = async (title: string): Promise<string | null> =>
  call<string | null>('import_json_file', { title });
