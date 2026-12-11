import type { Receipt } from '../utils/receipts';

/**
 * Reçu fictif de l'aperçu, aux valeurs figées.
 *
 * Volontairement un faux et non le dernier reçu réel : l'aperçu doit montrer tous les champs
 * réglables (téléphone, adresse, mode de paiement), ce qu'une inscription incomplète ne ferait
 * pas, et il doit rester identique d'un poste à l'autre pour que l'opérateur règle son papier
 * sur une référence stable. `printCount: 0` : l'aperçu n'est jamais un duplicata.
 */
export const PREVIEW_RECEIPT: Receipt = Object.freeze({
  id: 'apercu-00000000-0000-0000-0000-000000000000',
  number: 12,
  registrationId: null,
  issuedAt: 0,
  printCount: 0,
  snapshot: Object.freeze({
    firstName: 'Awa',
    lastName: 'Diop',
    phone: '77 123 45 67',
    address: 'Médina, Dakar',
    registrationDate: '2026-05-15',
    paymentType: 'wave' as const,
    amount: 5000,
    activityName: 'Tournoi de Gala',
  }),
});
