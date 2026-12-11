import { Registration } from '../types';
import { getActivityById } from './activities';
import { Receipt, getReceiptByNumber } from './receipts';
import { ComparableField, diffSnapshot, parseReceiptQuery } from './receiptVerification';
import { getRegistrationById } from './storage';

/**
 * Vérifier un reçu présenté au guichet : lectures seulement.
 *
 * Rien n'est journalisé, parce que rien n'est modifié : l'Historique trace les actes
 * (émission, impression, duplicata), pas les consultations. Journaliser les lectures
 * demanderait un nouveau type d'événement, donc la reconstruction d'`audit_events`, pour
 * une information que personne n'a demandée.
 */
export type VerificationResult =
  /** Saisie illisible : ni numéro, ni contenu de QR exploitable. */
  | { status: 'invalid' }
  /** Numéro bien formé, mais aucun reçu ne le porte. */
  | { status: 'unknown'; number: number }
  /** Le numéro existe, mais l'identifiant du QR n'est pas le sien : le papier ne tient pas. */
  | { status: 'mismatch'; number: number }
  | {
      status: 'verified';
      receipt: Receipt;
      /** `null` = reçu détaché : l'inscription a été supprimée depuis l'émission. */
      registration: Registration | null;
      /** Nom ACTUEL de l'activité ; vide si elle est introuvable. */
      activityName: string;
      changed: readonly ComparableField[];
    };

/**
 * Un `mismatch` ne rend pas le reçu trouvé : si le QR présenté n'est pas celui du numéro,
 * l'écran invite à taper le numéro imprimé en clair plutôt qu'à afficher une pièce qui n'est
 * peut-être pas celle qu'on a sous les yeux.
 */
export const verifyReceipt = async (raw: string): Promise<VerificationResult> => {
  const query = parseReceiptQuery(raw);
  if (query === null) return { status: 'invalid' };

  const receipt = await getReceiptByNumber(query.number);
  if (receipt === null) return { status: 'unknown', number: query.number };
  if (query.id !== null && query.id !== receipt.id) {
    return { status: 'mismatch', number: query.number };
  }

  const registration = receipt.registrationId === null ? null : await getRegistrationById(receipt.registrationId);
  const activity = registration === null ? null : await getActivityById(registration.activityId);
  const activityName = activity?.name ?? '';

  return {
    status: 'verified',
    receipt,
    registration,
    activityName,
    changed: diffSnapshot(receipt.snapshot, registration, activityName),
  };
};
