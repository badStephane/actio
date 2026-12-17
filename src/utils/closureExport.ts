import * as XLSX from 'xlsx';
import { Closure } from './closure';
import { Sale, isSaleVoided, PaymentType } from './sales';
import { formatSaleNumber } from './saleSnapshot';
import { safeCell } from './excelExport';
import { todayLocalIso } from './dates';

const PAYMENT_LABEL: Record<PaymentType, string> = {
  wave: 'Wave',
  cash: 'Espèces',
  orange_money: 'Orange Money',
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Horodatage local lisible et triable : 'AAAA-MM-JJ HH:MM' (même forme que l'export des inscriptions). */
const localDateTime = (ms: number): string => {
  const d = new Date(ms);
  return `${todayLocalIso(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

/**
 * Le classeur de clôture : la feuille qu'on tend au trésorier.
 *
 * Deux onglets, et c'est volontaire :
 * - « Clôture » : les totaux, dans l'ordre où on les recompte — par catégorie, par mode de
 *   paiement, puis ce qu'il faut remettre en espèces (D56), puis les souches.
 * - « Ventes » : chaque vente, annulations comprises et marquées. Les totaux de l'onglet
 *   précédent doivent pouvoir se refaire à partir de celui-ci, sinon personne n'y croira.
 *
 * Les montants sortent en NOMBRES, pas en texte : le trésorier les additionne dans son tableur.
 * Les libellés passent par `safeCell`, parce qu'une catégorie nommée « =VIP » ne doit pas devenir
 * une formule.
 */
export const exportClosureToExcel = (
  closure: Closure,
  sales: readonly Sale[],
  soireeName: string,
  postCode: string,
  filename?: string
): void => {
  const summary: Record<string, string | number>[] = [
    { Rubrique: 'Soirée', Détail: safeCell(soireeName), Quantité: '', 'Montant (F CFA)': '' },
    { Rubrique: 'Poste', Détail: safeCell(postCode), Quantité: '', 'Montant (F CFA)': '' },
    { Rubrique: 'Clôture du', Détail: localDateTime(Date.now()), Quantité: '', 'Montant (F CFA)': '' },
    {},
  ];

  for (const line of closure.lines) {
    summary.push({
      Rubrique: 'Catégorie',
      Détail: `${safeCell(line.label)} à ${line.unitPrice}`,
      Quantité: line.quantity,
      'Montant (F CFA)': line.revenue,
    });
  }

  summary.push({}, {
    Rubrique: 'Total vendu',
    Détail: `${closure.saleCount} vente(s)`,
    Quantité: closure.ticketCount,
    'Montant (F CFA)': closure.total,
  });

  for (const payment of ['cash', 'wave', 'orange_money'] as const) {
    summary.push({
      Rubrique: 'Encaissé',
      Détail: PAYMENT_LABEL[payment],
      Quantité: '',
      'Montant (F CFA)': closure.byPayment[payment],
    });
  }

  summary.push({
    Rubrique: 'À REMETTRE (espèces)',
    Détail: 'De la main à la main',
    Quantité: '',
    'Montant (F CFA)': closure.cashToRemit,
  });

  if (closure.voidedCount > 0) {
    summary.push({}, {
      Rubrique: 'Annulations',
      Détail: 'Hors totaux',
      Quantité: closure.voidedCount,
      'Montant (F CFA)': closure.voidedTotal,
    });
  }

  if (closure.stock.length > 0) {
    summary.push({});
    for (const stock of closure.stock) {
      summary.push({
        Rubrique: 'Souches',
        Détail: `${safeCell(stock.label)} · ${stock.sold} vendu(s) sur ${stock.receivedQty}`,
        Quantité: stock.remaining,
        'Montant (F CFA)': '',
      });
    }
  }

  const detail = sales.map((sale) => ({
    'N°': formatSaleNumber(sale.postCode, sale.number),
    'Vendu le': localDateTime(sale.soldAt),
    Tickets: safeCell(sale.snapshot.lines.map((l) => `${l.quantity} × ${l.label}`).join(', ')),
    'Mode de paiement': PAYMENT_LABEL[sale.paymentType],
    'Montant (F CFA)': sale.total,
    Annulée: isSaleVoided(sale) ? 'OUI' : '',
    Motif: safeCell(sale.voidReason ?? ''),
  }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summary), 'Clôture');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(detail), 'Ventes');

  const finalName = filename ?? `cloture_${postCode}_${todayLocalIso()}`;
  XLSX.writeFile(workbook, `${finalName}.xlsx`);
};
