import { MAX_LOGO_DATA_URL_CHARS } from './receiptTemplate';

/**
 * Lecture du fichier de logo choisi par l'opérateur.
 *
 * Le fichier est une donnée EXTERNE. Son type MIME vient de l'extension que le système lui
 * prête : on vérifie donc les octets d'en-tête, et on reconstruit l'URL de données avec un
 * préfixe choisi ici plutôt qu'avec celui que le navigateur voudrait bien nous rendre.
 *
 * Pas de SVG : du script peut y vivre, et une imprimante thermique ne le rendrait pas mieux.
 * Le choix du fichier passe par un `<input type="file">` ordinaire — il ouvre le sélecteur
 * natif dans la fenêtre Tauri sans demander le greffon `fs`, donc sans permission de lecture
 * du disque à accorder à l'application.
 */

interface LogoFormat {
  mime: string;
  /** Octets d'en-tête à retrouver au début du fichier. */
  magic: readonly number[];
}

const FORMATS: readonly LogoFormat[] = [
  { mime: 'image/png', magic: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: 'image/jpeg', magic: [0xff, 0xd8, 0xff] },
];

/** Valeur de l'attribut `accept` du champ de fichier, tenue en phase avec FORMATS. */
export const LOGO_ACCEPT = FORMATS.map((f) => f.mime).join(',');
export const LOGO_MAX_KILOBYTES = 256;

/** btoa par tranches : `String.fromCharCode(...bytes)` déborde la pile sur 200 ko. */
const CHUNK = 8192;
const toBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
};

const startsWithMagic = (bytes: Uint8Array, magic: readonly number[]): boolean =>
  bytes.length >= magic.length && magic.every((byte, i) => bytes[i] === byte);

export const readLogoFile = async (file: File): Promise<string> => {
  const format = FORMATS.find((f) => f.mime === file.type);
  if (!format) {
    throw new Error('Logo refusé : seuls les fichiers PNG et JPEG sont acceptés.');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!startsWithMagic(bytes, format.magic)) {
    throw new Error(`Logo refusé : « ${file.name} » n'est pas une image ${format.mime === 'image/png' ? 'PNG' : 'JPEG'} valide.`);
  }
  const dataUrl = `data:${format.mime};base64,${toBase64(bytes)}`;
  if (dataUrl.length > MAX_LOGO_DATA_URL_CHARS) {
    throw new Error(
      `Logo refusé : le fichier dépasse ${LOGO_MAX_KILOBYTES} ko. Réduisez-le — à l'impression il ne fera que quelques millimètres.`
    );
  }
  return dataUrl;
};
