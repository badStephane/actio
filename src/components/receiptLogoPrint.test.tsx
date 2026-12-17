// @vitest-environment jsdom
/**
 * Le logo doit être DÉCODÉ avant l'ordre d'impression.
 *
 * Une image en URL de données se décode de façon asynchrone, même sans réseau, alors que
 * `window.print()` est un appel synchrone du système : imprimer avant la fin du décodage sort un
 * rectangle vide à la place du logo. C'est le piège propre au lot 2, et il ne se voit que sur
 * papier — jamais à l'écran, où l'image finit toujours par apparaître.
 *
 * Ces tests vérifient l'ORDRE des appels, pas seulement qu'ils ont lieu.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_RECEIPT_TEMPLATE } from '../utils/receiptTemplate';
import type { Receipt } from '../utils/receipts';

const LOGO = 'data:image/png;base64,iVBORw0KGgo=';

const RECEIPT: Receipt = {
  id: 'rc-1',
  number: 12,
  registrationId: 'r-1',
  issuedAt: 1_767_000_000_000,
  printCount: 0,
  snapshot: {
    firstName: 'Awa',
    lastName: 'Diop',
    phone: '77 123 45 67',
    address: 'Médina',
    registrationDate: '2026-08-03',
    paymentType: 'wave',
    amount: 5000,
    activityName: 'Tournoi de Gala',
  },
};

const spies = vi.hoisted(() => ({
  calls: [] as string[],
  loadTemplate: vi.fn(),
  issue: vi.fn(),
  preload: vi.fn(),
  print: vi.fn(),
  markPrinted: vi.fn(),
}));

vi.mock('../utils/receiptTemplateStore', () => ({
  loadReceiptTemplate: spies.loadTemplate,
  saveReceiptTemplate: vi.fn(),
}));

vi.mock('../utils/printReceipt', () => ({
  preloadPrintImage: (url: string) => {
    spies.calls.push('preload');
    return spies.preload(url);
  },
  printReceipt: (mm: number) => {
    spies.calls.push('print');
    return spies.print(mm);
  },
}));

vi.mock('../utils/receipts', () => ({
  // Le ticket est bel et bien rendu pendant l'impression : il lui faut aussi ce formateur.
  formatReceiptNumber: (n: number) => String(n).padStart(4, '0'),
  // Espionné sans entrer dans `calls` : l'ordre vérifié par les autres tests ne change pas.
  issueReceipt: (...args: unknown[]) => {
    spies.issue(...args);
    return Promise.resolve(RECEIPT);
  },
  isDuplicateCopy: () => false,
  markPrinted: (r: Receipt) => {
    spies.calls.push('markPrinted');
    return spies.markPrinted(r) ?? Promise.resolve({ ...r, printCount: 1 });
  },
}));

import ReceiptPrintProvider from './ReceiptPrintProvider';
import { useReceiptPrint } from './receiptPrintContext';

const registration = {
  id: 'r-1',
  firstName: 'Awa',
  lastName: 'Diop',
  phone: '77 123 45 67',
  address: 'Médina',
  registrationDate: '2026-08-03',
  paymentType: 'wave' as const,
  amount: 5000,
  activityId: 'act-1',
  createdAt: 1,
};

/** Le rejet est capté hors de React : seul l'ordre des appels nous intéresse ici. */
function PrintButton() {
  const { printFor } = useReceiptPrint();
  const handleClick = () => {
    printFor(registration, 'Tournoi de Gala').catch((error: unknown) => {
      const node = document.createElement('p');
      node.textContent = error instanceof Error ? error.message : String(error);
      node.dataset.testid = 'print-error';
      document.body.appendChild(node);
    });
  };
  const { printSample } = useReceiptPrint();
  return (
    <>
      <button onClick={handleClick}>Imprimer</button>
      <button onClick={() => void printSample()}>Essai</button>
    </>
  );
}

const renderAndPrint = async () => {
  render(
    <ReceiptPrintProvider>
      <PrintButton />
    </ReceiptPrintProvider>
  );
  await waitFor(() => expect(spies.loadTemplate).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: 'Imprimer' }));
};

beforeEach(() => {
  spies.calls.length = 0;
  spies.issue.mockReset();
  spies.preload.mockResolvedValue(undefined);
  spies.print.mockReturnValue(undefined);
  spies.markPrinted.mockReturnValue(Promise.resolve({ ...RECEIPT, printCount: 1 }));
  spies.loadTemplate.mockResolvedValue({
    template: { ...DEFAULT_RECEIPT_TEMPLATE, logoDataUrl: LOGO, showQr: false },
    problems: [],
  });
});

afterEach(() => {
  cleanup();
  document.querySelectorAll('[data-testid="print-error"]').forEach((n) => n.remove());
});

describe('logo et impression', () => {
  it('décode le logo avant d’ordonner l’impression', async () => {
    await renderAndPrint();
    await waitFor(() => expect(spies.print).toHaveBeenCalled());
    expect(spies.preload).toHaveBeenCalledWith(LOGO);
    expect(spies.calls).toEqual(['preload', 'print', 'markPrinted']);
  });

  it('n’imprime pas du tout si le logo est illisible : pas de cadre vide sur le papier', async () => {
    spies.preload.mockRejectedValue(new Error('Logo illisible : impression interrompue.'));
    await renderAndPrint();
    await waitFor(() => expect(document.querySelector('[data-testid="print-error"]')).not.toBeNull());
    expect(spies.print).not.toHaveBeenCalled();
    // Le compteur n'a pas bougé : la prochaine tentative reste un original, pas un duplicata.
    expect(spies.markPrinted).not.toHaveBeenCalled();
  });

  it('n’attend aucun décodage quand il n’y a pas de logo', async () => {
    spies.loadTemplate.mockResolvedValue({
      template: { ...DEFAULT_RECEIPT_TEMPLATE, logoDataUrl: null, showQr: false },
      problems: [],
    });
    await renderAndPrint();
    await waitFor(() => expect(spies.print).toHaveBeenCalled());
    expect(spies.preload).not.toHaveBeenCalled();
    expect(spies.calls).toEqual(['print', 'markPrinted']);
  });

  /*
    Défaut observé sur un Mac réel : le dialogue s'ouvrait, et l'imprimante sortait une page
    BLANCHE. Cause, lue dans wry 0.57.1 (`src/wkwebview/mod.rs`) : `print_with_options` appelle
    `setCanSpawnSeparateThread(true)` puis `runOperationModalForWindow…`, donc l'appel rend la
    main AVANT que l'opérateur ait validé. L'invoke se résolvait aussitôt, le ticket était
    démonté, et l'opération d'impression rendait un document vide. Sur Windows `window.print()`
    est bloquant, d'où un défaut invisible là-bas.

    Le ticket reste donc monté après l'ordre d'impression. Il n'est remplacé qu'au tirage
    suivant — aucun minuteur, aucune course à arbitrer.
  */
  it('laisse le ticket en place après l’ordre d’impression : le dialogue macOS est asynchrone', async () => {
    await renderAndPrint();
    await waitFor(() => expect(spies.calls).toEqual(['preload', 'print', 'markPrinted']));

    const root = document.getElementById('receipt-print-root');
    expect(root).not.toBeNull();
    expect(root?.textContent).toContain('0012');
  });

  it('n’empile pas les tickets : le tirage suivant remplace le précédent', async () => {
    await renderAndPrint();
    await waitFor(() => expect(spies.print).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Imprimer' }));
    await waitFor(() => expect(spies.print).toHaveBeenCalledTimes(2));

    expect(document.querySelectorAll('#receipt-print-root')).toHaveLength(1);
  });

  /*
    « Parfois j'imprime juste pour tester. » Un essai ne doit donc RIEN consommer : ni numéro,
    ni compteur, ni ligne d'historique — sans quoi le prochain tirage réel sortirait en
    DUPLICATA alors qu'aucun papier n'a encore été remis.
  */
  it('l’essai imprime sans émettre de reçu ni compter d’impression', async () => {
    render(
      <ReceiptPrintProvider>
        <PrintButton />
      </ReceiptPrintProvider>
    );
    await waitFor(() => expect(spies.loadTemplate).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'Essai' }));
    await waitFor(() => expect(spies.print).toHaveBeenCalledWith(58));

    expect(spies.issue).not.toHaveBeenCalled();
    expect(spies.markPrinted).not.toHaveBeenCalled();
    expect(spies.calls).toEqual(['preload', 'print']);
  });

  it('marque la feuille d’essai comme spécimen', async () => {
    render(
      <ReceiptPrintProvider>
        <PrintButton />
      </ReceiptPrintProvider>
    );
    await waitFor(() => expect(spies.loadTemplate).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'Essai' }));
    await waitFor(() => expect(spies.print).toHaveBeenCalled());

    expect(document.getElementById('receipt-print-root')?.textContent).toContain('SPÉCIMEN');
  });

  it('imprime à la largeur du gabarit enregistré, pas à celle par défaut', async () => {
    spies.loadTemplate.mockResolvedValue({
      template: { ...DEFAULT_RECEIPT_TEMPLATE, widthMm: 80, logoDataUrl: null, showQr: false },
      problems: [],
    });
    await renderAndPrint();
    await waitFor(() => expect(spies.print).toHaveBeenCalledWith(80));
  });
});
