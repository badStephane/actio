// @vitest-environment jsdom
/**
 * Écran « Vérifier un reçu » : ce que l'opérateur voit quand on lui présente un papier.
 *
 * Les lectures sont simulées (le store a ses propres tests sur le vrai schéma) ; ici on
 * verrouille les quatre réponses possibles et, surtout, le ton : une différence n'est pas
 * une accusation, c'est une correction rendue visible par l'instantané gelé.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Receipt } from '../utils/receipts';
import { VerificationResult } from '../utils/receiptVerifyStore';

const verifyReceipt = vi.hoisted(() => vi.fn());
vi.mock('../utils/receiptVerifyStore', () => ({ verifyReceipt }));
vi.mock('react-router', () => ({
  NavLink: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));

import ReceiptVerify from '../pages/ReceiptVerify';

const RECEIPT: Receipt = {
  id: '7f3a1c08-4e2b',
  number: 12,
  registrationId: 'reg-1',
  snapshot: {
    firstName: 'Awa',
    lastName: 'Diop',
    phone: '77 123 45 67',
    address: 'Médina',
    registrationDate: '2026-05-15',
    paymentType: 'wave',
    amount: 5000,
    activityName: 'Tournoi de Gala',
  },
  issuedAt: 1_765_000_000_000,
  printCount: 1,
};

const REGISTRATION = {
  id: 'reg-1',
  firstName: 'Awa',
  lastName: 'Diop',
  phone: '77 123 45 67',
  address: 'Médina',
  registrationDate: '2026-05-15',
  paymentType: 'wave' as const,
  amount: 5000,
  activityId: 'act-1',
  createdAt: 1,
};

const submit = (value: string) => {
  const field = screen.getByLabelText(/numéro du reçu/i) as HTMLInputElement;
  fireEvent.change(field, { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: /vérifier/i }));
};

const answer = (result: VerificationResult) => verifyReceipt.mockResolvedValue(result);

/*
  Pas de `beforeEach` sur le mock. Vérifié empiriquement : dès que l'état du mock est touché
  entre deux tests (`mockReset` comme `mockClear`), Vitest 5 fait échouer le fichier sur la
  promesse rejetée du dernier test, alors que la page l'attrape bien — sonde faite, le message
  s'affiche dans le DOM et `verifyReceipt` n'est appelé qu'une fois. Chaque test pose donc son
  implémentation, et celui qui compte les appels est le premier.
*/
afterEach(cleanup);

describe('écran de vérification', () => {
  it('ne cherche rien tant que l’opérateur n’a rien tapé', () => {
    render(<ReceiptVerify />);
    expect((screen.getByRole('button', { name: /vérifier/i }) as HTMLButtonElement).disabled).toBe(true);
    expect(verifyReceipt).not.toHaveBeenCalled();
  });

  it('transmet la saisie telle quelle : le store décide de ce qui est lisible', async () => {
    answer({ status: 'unknown', number: 4242 });
    render(<ReceiptVerify />);
    submit('ACTIO:4242:abc');
    await waitFor(() => expect(verifyReceipt).toHaveBeenCalledWith('ACTIO:4242:abc'));
  });

  it('affiche le reçu trouvé, son numéro formaté et son instantané', async () => {
    answer({ status: 'verified', receipt: RECEIPT, registration: REGISTRATION, activityName: 'Tournoi de Gala', changed: [] });
    render(<ReceiptVerify />);
    submit('12');

    await waitFor(() => expect(screen.getByText(/0012/)).toBeTruthy());
    expect(screen.getByText(/Diop/)).toBeTruthy();
    expect(screen.getByText(/5 000 F/)).toBeTruthy();
    expect(screen.getByText(/Tournoi de Gala/)).toBeTruthy();
  });

  it('dit que le reçu concorde quand rien n’a changé', async () => {
    answer({ status: 'verified', receipt: RECEIPT, registration: REGISTRATION, activityName: 'Tournoi de Gala', changed: [] });
    render(<ReceiptVerify />);
    submit('12');

    await waitFor(() => expect(screen.getByText(/concorde/i)).toBeTruthy());
  });

  it('montre les deux valeurs côte à côte pour un champ corrigé, sans parler de fraude', async () => {
    answer({
      status: 'verified',
      receipt: RECEIPT,
      registration: { ...REGISTRATION, amount: 9999 },
      activityName: 'Tournoi de Gala',
      changed: ['amount'],
    });
    render(<ReceiptVerify />);
    submit('12');

    await waitFor(() => expect(screen.getByText(/9 999 F/)).toBeTruthy());
    expect(screen.getByText(/5 000 F/)).toBeTruthy();
    const body = document.body.textContent ?? '';
    expect(body).toMatch(/modifiée depuis/i);
    expect(body).not.toMatch(/fraude|faux|falsifi/i);
  });

  it('signale un duplicata : ce papier n’est pas le premier tirage', async () => {
    answer({
      status: 'verified',
      receipt: { ...RECEIPT, printCount: 3 },
      registration: REGISTRATION,
      activityName: 'Tournoi de Gala',
      changed: [],
    });
    render(<ReceiptVerify />);
    submit('12');

    await waitFor(() => expect(screen.getByText(/3 impressions/i)).toBeTruthy());
  });

  it('signale un reçu détaché sans prétendre que quelque chose a changé', async () => {
    answer({
      status: 'verified',
      receipt: { ...RECEIPT, registrationId: null },
      registration: null,
      activityName: '',
      changed: [],
    });
    render(<ReceiptVerify />);
    submit('12');

    await waitFor(() => expect(screen.getByText(/supprimée/i)).toBeTruthy());
    expect(screen.getByText(/5 000 F/)).toBeTruthy();
  });

  it('dit qu’aucun reçu ne porte ce numéro', async () => {
    answer({ status: 'unknown', number: 4242 });
    render(<ReceiptVerify />);
    submit('4242');

    await waitFor(() => expect(screen.getByText(/4242/)).toBeTruthy());
    expect(document.body.textContent).toMatch(/aucun reçu/i);
  });

  it('refuse un QR qui ne correspond pas, et renvoie vers le numéro imprimé', async () => {
    answer({ status: 'mismatch', number: 12 });
    render(<ReceiptVerify />);
    submit('ACTIO:12:faux');

    await waitFor(() => expect(document.body.textContent).toMatch(/ne correspond pas/i));
    expect(document.body.textContent).toMatch(/0012/);
  });

  it('explique une saisie illisible au lieu de rester muet', async () => {
    answer({ status: 'invalid' });
    render(<ReceiptVerify />);
    submit('???');

    await waitFor(() => expect(document.body.textContent).toMatch(/illisible/i));
  });

  it('affiche l’erreur quand la base ne répond pas, sans écran blanc', async () => {
    verifyReceipt.mockImplementation(() => Promise.reject(new Error('database is locked')));
    render(<ReceiptVerify />);
    submit('12');

    await waitFor(() => expect(document.body.textContent).toMatch(/database is locked/));
  });
});
