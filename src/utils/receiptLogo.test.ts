// @vitest-environment jsdom
/**
 * Lecture d'un fichier de logo choisi par l'opérateur, et pré-chargement avant impression.
 *
 * Deux dangers distincts sont couverts ici :
 * - le fichier est une donnée externe. Son type MIME vient de l'extension que le système lui
 *   prête, donc on vérifie les octets d'en-tête, pas la déclaration ;
 * - une image en URL de données se décode de façon ASYNCHRONE. `window.print()` est un appel
 *   synchrone du système : sans attendre le décodage, l'imprimante sort un rectangle vide.
 */
import { describe, expect, it, vi } from 'vitest';
import { MAX_LOGO_DATA_URL_CHARS } from './receiptTemplate';
import { readLogoFile } from './receiptLogo';
import { preloadPrintImage } from './printReceipt';

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff, 0xe0];

const fileOf = (bytes: number[], type: string, name = 'logo.png', padTo = 0): File => {
  const body = padTo > bytes.length ? [...bytes, ...new Array(padTo - bytes.length).fill(0)] : bytes;
  return new File([new Uint8Array(body)], name, { type });
};

describe('readLogoFile', () => {
  it('accepte un PNG et rend une URL de données que le schéma acceptera', async () => {
    const url = await readLogoFile(fileOf(PNG_MAGIC, 'image/png'));
    expect(url.startsWith('data:image/png;base64,')).toBe(true);
    expect(url.length).toBeLessThanOrEqual(MAX_LOGO_DATA_URL_CHARS);
  });

  it('accepte un JPEG', async () => {
    const url = await readLogoFile(fileOf(JPEG_MAGIC, 'image/jpeg', 'logo.jpg'));
    expect(url.startsWith('data:image/jpeg;base64,')).toBe(true);
  });

  it('refuse un type non pris en charge', async () => {
    await expect(readLogoFile(fileOf(PNG_MAGIC, 'image/svg+xml', 'logo.svg'))).rejects.toThrow(/PNG|JPEG/);
    await expect(readLogoFile(fileOf(PNG_MAGIC, 'application/pdf', 'logo.pdf'))).rejects.toThrow(/PNG|JPEG/);
  });

  it('refuse un fichier dont les octets ne sont pas ceux annoncés', async () => {
    // Un .png renommé depuis un exécutable : le type MIME mentirait, les octets non.
    await expect(readLogoFile(fileOf([0x4d, 0x5a, 0x90, 0x00], 'image/png'))).rejects.toThrow(/image/i);
  });

  it('refuse un fichier trop lourd, en annonçant le plafond', async () => {
    const tooBig = fileOf(PNG_MAGIC, 'image/png', 'grand.png', 300_000);
    await expect(readLogoFile(tooBig)).rejects.toThrow(/256/);
  });
});

describe('preloadPrintImage', () => {
  /** `new Image()` exige un vrai constructeur : une fonction fléchée n'en est pas un. */
  const stubImage = (decode: () => Promise<void>) => {
    const spy = vi.fn(decode);
    class FakeImage {
      src = '';
      decode = spy;
    }
    vi.stubGlobal('Image', FakeImage);
    return spy;
  };

  it('attend le décodage avant de rendre la main', async () => {
    const decode = stubImage(() => Promise.resolve());
    await preloadPrintImage('data:image/png;base64,iVBORw0KGgo=');
    expect(decode).toHaveBeenCalledTimes(1);
  });

  it('rejette plutôt que d’imprimer un cadre vide à la place du logo', async () => {
    stubImage(() => Promise.reject(new Error('broken')));
    await expect(preloadPrintImage('data:image/png;base64,iVBORw0KGgo=')).rejects.toThrow(/logo/i);
  });
});
