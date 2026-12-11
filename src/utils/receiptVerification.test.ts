/**
 * Vérification d'un reçu : lecture de ce que l'opérateur tape ou scanne, puis comparaison de
 * l'instantané gelé avec l'inscription d'aujourd'hui.
 *
 * Ce module est pur : il ne lit pas la base et ne met rien en forme. Il répond à deux questions,
 * « quel reçu cherche-t-on ? » et « qu'est-ce qui a changé depuis ? », et rien d'autre.
 */
import { describe, expect, it } from 'vitest';
import { Registration } from '../types';
import { ReceiptSnapshot } from './receipts';
import { MAX_RECEIPT_NUMBER_DIGITS, diffSnapshot, parseReceiptQuery } from './receiptVerification';

const snapshot: ReceiptSnapshot = {
  firstName: 'Awa',
  lastName: 'Diop',
  phone: '77 123 45 67',
  address: 'Médina',
  registrationDate: '2026-05-15',
  paymentType: 'wave',
  amount: 5000,
  activityName: 'Tournoi de Gala',
};

const registration: Registration = {
  id: 'reg-1',
  firstName: 'Awa',
  lastName: 'Diop',
  phone: '77 123 45 67',
  address: 'Médina',
  registrationDate: '2026-05-15',
  paymentType: 'wave',
  amount: 5000,
  activityId: 'act-1',
  createdAt: 1,
};

describe('parseReceiptQuery', () => {
  it('lit un numéro saisi à la main, avec ou sans zéros de tête', () => {
    expect(parseReceiptQuery('12')).toEqual({ number: 12, id: null });
    expect(parseReceiptQuery('0012')).toEqual({ number: 12, id: null });
    expect(parseReceiptQuery('  0012  ')).toEqual({ number: 12, id: null });
  });

  it('tolère les façons d’écrire un numéro de pièce', () => {
    expect(parseReceiptQuery('n° 12')).toEqual({ number: 12, id: null });
    expect(parseReceiptQuery('N°0012')).toEqual({ number: 12, id: null });
    expect(parseReceiptQuery('#12')).toEqual({ number: 12, id: null });
  });

  it('lit le contenu du QR, qui porte aussi l’identifiant', () => {
    expect(parseReceiptQuery('ACTIO:12:7f3a1c08-4e2b')).toEqual({ number: 12, id: '7f3a1c08-4e2b' });
    expect(parseReceiptQuery('actio:0012:7f3a1c08-4e2b')).toEqual({ number: 12, id: '7f3a1c08-4e2b' });
  });

  it('refuse une saisie vide ou sans numéro exploitable', () => {
    expect(parseReceiptQuery('')).toBeNull();
    expect(parseReceiptQuery('   ')).toBeNull();
    expect(parseReceiptQuery('abc')).toBeNull();
    expect(parseReceiptQuery('12.5')).toBeNull();
    expect(parseReceiptQuery('-12')).toBeNull();
  });

  it('refuse le numéro zéro : la numérotation commence à 1', () => {
    expect(parseReceiptQuery('0')).toBeNull();
    expect(parseReceiptQuery('0000')).toBeNull();
  });

  it('refuse un QR tronqué ou trafiqué plutôt que d’en deviner la moitié', () => {
    expect(parseReceiptQuery('ACTIO:12')).toBeNull();
    expect(parseReceiptQuery('ACTIO:12:')).toBeNull();
    expect(parseReceiptQuery('ACTIO::abc')).toBeNull();
    expect(parseReceiptQuery('ACTIO:abc:def')).toBeNull();
    expect(parseReceiptQuery('https://exemple.test/ACTIO:12:abc')).toBeNull();
  });

  it('borne la longueur du numéro et celle de l’identifiant', () => {
    const tooLong = '9'.repeat(MAX_RECEIPT_NUMBER_DIGITS + 1);
    expect(parseReceiptQuery(tooLong)).toBeNull();
    expect(parseReceiptQuery(`ACTIO:12:${'a'.repeat(200)}`)).toBeNull();
  });
});

describe('diffSnapshot', () => {
  it('ne signale rien quand le papier et l’inscription concordent', () => {
    expect(diffSnapshot(snapshot, registration, 'Tournoi de Gala')).toEqual([]);
  });

  it('signale un montant corrigé depuis l’émission', () => {
    expect(diffSnapshot(snapshot, { ...registration, amount: 9999 }, 'Tournoi de Gala')).toEqual(['amount']);
  });

  it('signale chaque champ modifié, dans l’ordre du reçu', () => {
    const changed: Registration = {
      ...registration,
      lastName: 'Falsifie',
      phone: '70 000 00 00',
      amount: 1,
    };
    expect(diffSnapshot(snapshot, changed, 'Autre activité')).toEqual([
      'lastName',
      'phone',
      'activityName',
      'amount',
    ]);
  });

  it('signale une activité renommée ou introuvable', () => {
    expect(diffSnapshot(snapshot, registration, 'Tournoi de gala')).toEqual(['activityName']);
    expect(diffSnapshot(snapshot, registration, '')).toEqual(['activityName']);
  });

  it('ne compare rien quand le reçu est détaché : il n’y a plus de quoi comparer', () => {
    expect(diffSnapshot(snapshot, null, 'Tournoi de Gala')).toEqual([]);
  });
});
