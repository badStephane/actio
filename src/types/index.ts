export interface Registration {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  registrationDate: string;
  paymentType: 'wave' | 'cash' | 'orange_money';
  amount: number;
  activityId: string;
  createdAt: number;
}

/**
 * Ce qu'une activité sert à compter (D52).
 *
 * `inscription` : des participants nommés, payants ou non — le métier d'origine d'Actio.
 * `billetterie` : une soirée dont on vend des tickets anonymes à l'entrée. Les deux guichets ne
 * proposent QUE les activités de leur sorte : une soirée n'a rien à faire dans la liste
 * déroulante d'une inscription, et inversement.
 */
export type ActivityKind = 'inscription' | 'billetterie';

export const ACTIVITY_KINDS: readonly ActivityKind[] = ['inscription', 'billetterie'];

export interface Activity {
  id: string;
  name: string;
  color: string;
  kind: ActivityKind;
  eventDate?: string;
  defaultAmount?: number;
  archivedAt?: number;
  createdAt: number;
}

/**
 * Une catégorie de tickets d'une soirée : « VIP », « Ordinaire », « Sacré »…
 *
 * `unitPrice` est un entier XOF (H5). `receivedQty` est le nombre de tickets du bloc confié À CE
 * POSTE (D60) : il reste facultatif, tous les organisateurs ne comptent pas leurs souches.
 */
export interface TicketType {
  id: string;
  activityId: string;
  label: string;
  unitPrice: number;
  color: string;
  sortOrder: number;
  receivedQty?: number;
  archivedAt?: number;
  createdAt: number;
}

export const MAX_TICKET_LABEL_CHARS = 24;

export const DEFAULT_ACTIVITY_ID = '00000000-0000-0000-0000-000000000001';
