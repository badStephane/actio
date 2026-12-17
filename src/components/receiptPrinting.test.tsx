// @vitest-environment jsdom
/**
 * Garde de l'impression des reçus (lot 1 « tickets »).
 *
 * Trois choses se cassent silencieusement sur du papier et jamais à l'écran, d'où ces tests :
 *
 * 1. Le ticket affiche l'INSTANTANÉ, pas l'inscription. Un reçu remis hier ne doit pas se
 *    réécrire parce qu'on a corrigé un montant aujourd'hui.
 * 2. `#receipt-print-root` est le seul élément visible en `@media print`, et il est monté en
 *    portail sur `document.body` : dans `#root`, un ancêtre en `overflow` ou en
 *    `container-type` pourrait le rogner, et on imprimerait une page blanche ou un bout.
 * 3. Le thermique ne connaît qu'un point chauffé ou non. Un fond gris, une ombre ou une
 *    opacité se tramerait en pointillés sales : le ticket reste en noir et blanc francs, et
 *    n'emprunte AUCUN jeton de thème — le thème sombre n'a rien à faire sur du papier.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import ReceiptTicket from './ReceiptTicket';
import { Receipt } from '../utils/receipts';
import { DEFAULT_RECEIPT_TEMPLATE, receiptQrPayload } from '../utils/receiptTemplate';
import { printReceipt } from '../utils/printReceipt';

type NodeFs = { readFileSync(path: URL, encoding: 'utf8'): string };
const nodeProcess = (globalThis as unknown as { process: { getBuiltinModule(id: string): NodeFs } }).process;
const fs = nodeProcess.getBuiltinModule('node:fs');
const read = (file: string): string => fs.readFileSync(new URL(file, import.meta.url), 'utf8');

const CSS = read('../index.css');
const PROVIDER = read('./ReceiptPrintProvider.tsx');
const TICKET = read('./ReceiptTicket.tsx');

afterEach(cleanup);

const receipt: Receipt = {
  id: 'rc-1',
  number: 12,
  registrationId: 'r-1',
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
  issuedAt: 1_767_000_000_000,
  printCount: 0,
};

describe('ticket de reçu', () => {
  it("imprime l'instantané : numéro sur 4 chiffres, identité, activité, montant, mode", () => {
    render(<ReceiptTicket receipt={receipt} template={DEFAULT_RECEIPT_TEMPLATE} isDuplicate={false} />);
    expect(screen.getByText('N° 0012')).toBeTruthy();
    expect(screen.getByText('Diop Awa')).toBeTruthy();
    expect(screen.getByText('77 123 45 67')).toBeTruthy();
    expect(screen.getByText('Médina')).toBeTruthy();
    expect(screen.getByText('Tournoi de Gala')).toBeTruthy();
    expect(screen.getByText(/5\s*000\s*F/)).toBeTruthy();
    expect(screen.getByText('03/08/2026')).toBeTruthy();
    expect(screen.getByText('REÇU DE PAIEMENT')).toBeTruthy();
  });

  it('ne porte DUPLICATA qu’à partir de la deuxième impression', () => {
    const { unmount } = render(
      <ReceiptTicket receipt={receipt} template={DEFAULT_RECEIPT_TEMPLATE} isDuplicate={false} />
    );
    expect(screen.queryByText('DUPLICATA')).toBeNull();
    unmount();

    render(<ReceiptTicket receipt={receipt} template={DEFAULT_RECEIPT_TEMPLATE} isDuplicate />);
    expect(screen.getByText('DUPLICATA')).toBeTruthy();
  });

  it('porte le QR sans URL, et n’imprime PAS l’identifiant sous le symbole', () => {
    render(
      <ReceiptTicket
        receipt={receipt}
        template={DEFAULT_RECEIPT_TEMPLATE}
        qrSvg='<svg data-testid="qr"></svg>'
        isDuplicate={false}
      />
    );
    expect(screen.getByTestId('qr')).toBeTruthy();
    expect(receiptQrPayload(receipt)).toBe('ACTIO:12:rc-1');
    expect(receiptQrPayload(receipt)).not.toMatch(/https?:/);

    /*
      L'identifiant n'a pas à être imprimé : illisible pour un humain, inutile pour la
      vérification (l'écran accepte le numéro), et c'est un UUID en clair sur un papier remis.
      Le repli quand le QR ne se scanne pas, c'est le numéro en haut du ticket.
    */
    expect(screen.queryByText('ACTIO:12:rc-1')).toBeNull();
    expect(document.body.textContent).not.toContain('rc-1');
    expect(screen.getByText('N° 0012')).toBeTruthy();
  });

  it('marque une feuille d’essai, pour qu’elle ne puisse pas passer pour un reçu', () => {
    render(
      <ReceiptTicket
        receipt={receipt}
        template={DEFAULT_RECEIPT_TEMPLATE}
        isDuplicate={false}
        isSpecimen
      />
    );
    expect(screen.getByText(/SPÉCIMEN/)).toBeTruthy();
    expect(screen.getByText(/SANS VALEUR/)).toBeTruthy();
  });

  it('ne marque rien quand ce n’est pas un essai', () => {
    render(<ReceiptTicket receipt={receipt} template={DEFAULT_RECEIPT_TEMPLATE} isDuplicate={false} />);
    expect(screen.queryByText(/SPÉCIMEN/)).toBeNull();
  });

  it('ne lit que l’instantané : aucun accès à l’inscription vivante', () => {
    expect(TICKET).toMatch(/receipt\.snapshot/);
    expect(TICKET).not.toMatch(/getRegistration/);
  });
});

describe('ordre d’impression', () => {
  beforeEach(() => {
    vi.stubGlobal('print', vi.fn());
  });
  afterEach(() => {
    document.getElementById('receipt-page-rule')?.remove();
    vi.unstubAllGlobals();
  });

  it('pose la largeur du papier en @page puis ouvre le dialogue', () => {
    printReceipt(58);
    const rule = document.getElementById('receipt-page-rule');
    expect(rule?.textContent).toBe('@page { size: 58mm auto; margin: 0; }');
    expect(window.print).toHaveBeenCalledTimes(1);
  });

  it('réutilise la même règle au lieu d’en empiler une par impression', () => {
    printReceipt(58);
    printReceipt(80);
    expect(document.querySelectorAll('#receipt-page-rule')).toHaveLength(1);
    expect(document.getElementById('receipt-page-rule')?.textContent).toContain('80mm');
  });

  it('refuse une largeur non prise en charge et n’imprime rien', () => {
    expect(() => printReceipt(70 as 58)).toThrow(/70 mm/);
    expect(window.print).not.toHaveBeenCalled();
  });
});

describe('garde du CSS d’impression', () => {
  it('n’imprime que le ticket, et le monte hors de #root', () => {
    expect(CSS).toMatch(/#receipt-print-root\s*\{\s*display:\s*none;/);
    expect(CSS).toMatch(/body\s*>\s*#root\s*\{\s*display:\s*none\s*!important;/);
    expect(CSS).toMatch(/#receipt-print-root\s*\{\s*display:\s*block\s*!important;/);
    // Le portail cible document.body : dans #root, un ancêtre rognant casserait l'impression.
    expect(PROVIDER).toMatch(/createPortal\([\s\S]*?document\.body/);
  });

  it('garde la règle @page hors de la feuille de style : la largeur est un réglage', () => {
    expect(CSS).not.toMatch(/@page\s*\{/);
  });

  it('reste en noir et blanc francs : ni jeton de thème, ni gris, ni ombre, ni opacité', () => {
    const block = /\.receipt\s*\{[\s\S]*?\n\}/.exec(CSS)?.[0] ?? '';
    expect(block).toContain('background: #fff');
    expect(block).toContain('color: #000');
    /*
      La zone gardée s'arrête à l'hôte d'impression : au-delà vivent des styles d'ÉCRAN (le
      cadre de l'aperçu dans les réglages), qui ont le droit d'utiliser les jetons du thème.
      Toute classe du ticket lui-même doit donc rester au-dessus de `#receipt-print-root`.
    */
    const ticketCss = CSS.slice(CSS.indexOf('.receipt {'), CSS.indexOf('#receipt-print-root'));
    expect(ticketCss).toContain('.receipt-logo');
    for (const banned of ['var(--color-surface', 'var(--color-ink', 'box-shadow', 'opacity:', 'rgba(']) {
      expect(ticketCss, `${banned} est illisible en thermique`).not.toContain(banned);
    }
  });
});

describe('génération du QR', () => {
  it('produit un vrai SVG à partir du contenu du reçu', async () => {
    const QRCode = (await import('qrcode')).default;
    const svg = await QRCode.toString(receiptQrPayload(receipt), {
      type: 'svg',
      margin: 0,
      errorCorrectionLevel: 'M',
    });
    expect(svg).toMatch(/^<svg/);
    expect(svg).toContain('viewBox');
    // Une marge nulle : chaque millimètre compte sur 48 mm imprimables.
    expect(svg).not.toContain('viewBox="0 0 0 0"');
  });
});

describe('window.print selon la plateforme', () => {
  /*
   * Vérifié dans tauri 2.12.5 (`src/webview/plugin.rs` et `scripts/print.js`) : sur macOS et
   * iOS, Tauri remplace `window.print` par `invoke('plugin:webview|print')`. La fonction rend
   * donc une promesse, et exige `core:webview:allow-print`, absente de `core:default`.
   * Sans propagation de cette promesse, un refus de permission échouerait en silence.
   */
  afterEach(() => {
    document.getElementById('receipt-page-rule')?.remove();
    vi.unstubAllGlobals();
  });

  it('propage le refus de l’invoke macOS au lieu de le laisser en rejet non capté', async () => {
    vi.stubGlobal(
      'print',
      vi.fn(() => Promise.reject(new Error('webview.print not allowed')))
    );
    await expect(printReceipt(58)).rejects.toThrow(/not allowed/);
  });

  it('rend une promesse résolue quand window.print est la fonction synchrone de Windows', async () => {
    vi.stubGlobal('print', vi.fn());
    await expect(printReceipt(80)).resolves.toBeUndefined();
  });

  it('déclare la permission d’impression macOS, que core:default n’accorde pas', () => {
    const capability = JSON.parse(read('../../src-tauri/capabilities/macos-print.json')) as {
      platforms: string[];
      permissions: string[];
    };
    expect(capability.permissions).toContain('core:webview:allow-print');
    // Restreinte à macOS : Windows et Linux gardent le window.print() natif de la WebView.
    expect(capability.platforms).toEqual(['macOS']);
  });
});
