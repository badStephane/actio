import { describe, expect, it } from 'vitest';
import { parseSaleQuery } from './saleVerification';

/**
 * Lecture de ce qu'on présente au guichet : le QR d'un ticket de soirée, ou son numéro tapé à la
 * main quand le papier est froissé. Rien n'est deviné : une demi-lecture vaut moins qu'un refus
 * net, qui invite à taper le numéro imprimé en clair sous le QR.
 */
describe('parseSaleQuery', () => {
  it('lit le QR d\'un ticket', () => {
    expect(parseSaleQuery('ACTIO:V:E1-0042:abc-123')).toEqual({
      postCode: 'E1',
      number: 42,
      id: 'abc-123',
    });
  });

  it('lit un numéro tapé à la main, avec ou sans ornement', () => {
    expect(parseSaleQuery('E1-0042')).toEqual({ postCode: 'E1', number: 42, id: null });
    expect(parseSaleQuery('  n° e1-42 ')).toEqual({ postCode: 'E1', number: 42, id: null });
    expect(parseSaleQuery('ENTREE-2-0007')).toEqual({ postCode: 'ENTREE-2', number: 7, id: null });
  });

  it('refuse ce qui n\'est pas un ticket de soirée', () => {
    // Un QR de reçu d'inscription : ce n'est pas à ce lecteur de le traiter.
    expect(parseSaleQuery('ACTIO:12:abc')).toBeNull();
    // QR tronqué, ou enrobé dans autre chose.
    expect(parseSaleQuery('ACTIO:V:E1-0042')).toBeNull();
    expect(parseSaleQuery('https://exemple.test/ACTIO:V:E1-0042:abc')).toBeNull();
    // Numéro seul : sans code de poste, on ne sait pas de quelle caisse il vient.
    expect(parseSaleQuery('0042')).toBeNull();
    expect(parseSaleQuery('')).toBeNull();
    expect(parseSaleQuery('E1-')).toBeNull();
    expect(parseSaleQuery('E1-0000')).toBeNull();
    // Code de poste hors alphabet de la base.
    expect(parseSaleQuery('E 1-0042')).toBeNull();
  });

  it('refuse un numéro ou un identifiant déraisonnable', () => {
    expect(parseSaleQuery('E1-99999999')).toBeNull();
    expect(parseSaleQuery(`ACTIO:V:E1-0042:${'a'.repeat(65)}`)).toBeNull();
    expect(parseSaleQuery('ACTIO:V:E1-0042:abc 123')).toBeNull();
  });
});
