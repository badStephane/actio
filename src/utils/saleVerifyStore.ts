import { getActivityById } from './activities';
import { parseSaleQuery } from './saleVerification';
import { getSaleByNumber, isSaleVoided, Sale } from './sales';

/**
 * Vérifier un ticket de soirée présenté : lectures seulement.
 *
 * Rien n'est journalisé, parce que rien n'est modifié — même arbitrage que pour un reçu
 * d'inscription : l'Historique trace les actes, pas les consultations.
 *
 * Ce n'est PAS un contrôle d'entrée (hors périmètre, D61) : l'écran dit ce qui a été encaissé, et
 * si la vente a été annulée depuis. Il ne dit pas si le porteur peut entrer, ni si le ticket a
 * déjà servi — un ticket papier ne se décompte pas.
 */
export type SaleVerificationResult =
  /** Saisie illisible : ni numéro de ticket, ni contenu de QR exploitable. */
  | { status: 'invalid' }
  /** Numéro bien formé, mais aucune vente ne le porte sur ce poste. */
  | { status: 'unknown'; postCode: string; number: number }
  /**
   * Le numéro existe, mais il a été vendu par un AUTRE poste. Les postes ne partagent pas leurs
   * ventes (D55, D57) : ce ticket se vérifie sur la machine qui l'a émis.
   */
  | { status: 'other_post'; number: number; soldBy: string }
  /** Le numéro existe, mais l'identifiant du QR n'est pas le sien : le papier ne tient pas. */
  | { status: 'mismatch'; number: number }
  | {
      status: 'verified';
      sale: Sale;
      /** Nom ACTUEL de la soirée ; vide si elle est introuvable. L'instantané reste la vérité. */
      activityName: string;
      isVoided: boolean;
    };

export const verifySale = async (raw: string): Promise<SaleVerificationResult> => {
  const query = parseSaleQuery(raw);
  if (query === null) return { status: 'invalid' };

  const sale = await getSaleByNumber(query.number);
  if (sale === null) return { status: 'unknown', postCode: query.postCode, number: query.number };
  if (sale.postCode !== query.postCode) {
    return { status: 'other_post', number: query.number, soldBy: sale.postCode };
  }
  if (query.id !== null && query.id !== sale.id) {
    return { status: 'mismatch', number: query.number };
  }

  const activity = await getActivityById(sale.activityId);

  return {
    status: 'verified',
    sale,
    activityName: activity?.name ?? '',
    isVoided: isSaleVoided(sale),
  };
};
