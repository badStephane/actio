import { Activity, TicketType } from '../types';

/**
 * Le réglage d'une soirée, tel qu'il circule d'un poste à l'autre (D55).
 *
 * Pourquoi : les trois entrées doivent vendre le VIP au MÊME prix et sous le MÊME identifiant
 * (R13). Si chaque poste saisit ses catégories à la main, les libellés divergent (« VIP » contre
 * « V.I.P. »), les prix aussi, et plus rien ne se recolle à la clôture. La fiche emporte donc les
 * identifiants : c'est le seul moyen d'aligner trois caisses qui ne se voient jamais.
 *
 * Ce qu'elle N'emporte PAS : les souches reçues (chaque poste a son propre bloc de tickets, D60),
 * les ventes (elles ne voyagent jamais, D57), et les catégories archivées — on ne règle pas une
 * caisse avec du passé.
 */

export const SOIREE_SHEET_FORMAT = 'actio.soiree';
const SOIREE_SHEET_VERSION = 1;

export interface SoireeSheetActivity {
  id: string;
  name: string;
  color: string;
  eventDate?: string;
}

export interface SoireeSheetTicketType {
  id: string;
  label: string;
  unitPrice: number;
  color: string;
  sortOrder: number;
}

export interface SoireeSheet {
  format: typeof SOIREE_SHEET_FORMAT;
  version: number;
  activity: SoireeSheetActivity;
  ticketTypes: readonly SoireeSheetTicketType[];
}

const NOT_A_SHEET = "Ce fichier n'est pas une fiche de soirée Actio.";
const TOO_NEW = "Cette fiche vient d'une version plus récente d'Actio. Mettez ce poste à jour avant de l'importer.";

/** Nom de fichier proposé : le nom de la soirée, réduit à ce qui passe partout. */
export const soireeFileName = (name: string): string => {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug.length > 0 ? `soiree_${slug}` : 'soiree';
};

export const buildSoireeSheet = (activity: Activity, ticketTypes: readonly TicketType[]): SoireeSheet => ({
  format: SOIREE_SHEET_FORMAT,
  version: SOIREE_SHEET_VERSION,
  activity: {
    id: activity.id,
    name: activity.name,
    color: activity.color,
    ...(activity.eventDate ? { eventDate: activity.eventDate } : {}),
  },
  ticketTypes: ticketTypes
    .filter((type) => type.archivedAt === undefined || type.archivedAt === null)
    .map((type) => ({
      id: type.id,
      label: type.label,
      unitPrice: type.unitPrice,
      color: type.color,
      sortOrder: type.sortOrder,
    })),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

const readActivity = (raw: unknown): SoireeSheetActivity => {
  if (!isRecord(raw)) throw new Error(NOT_A_SHEET);
  const { id, name, color, eventDate } = raw;
  if (typeof id !== 'string' || id.length === 0) throw new Error('Fiche refusée : soirée illisible.');
  if (typeof name !== 'string' || name.trim().length === 0) throw new Error('Fiche refusée : soirée sans nom.');
  if (typeof color !== 'string' || color.length === 0) throw new Error('Fiche refusée : soirée illisible.');
  if (eventDate !== undefined && typeof eventDate !== 'string') throw new Error('Fiche refusée : soirée illisible.');
  return { id, name: name.trim(), color, ...(eventDate !== undefined ? { eventDate } : {}) };
};

const readTicketTypes = (raw: unknown): SoireeSheetTicketType[] => {
  if (!Array.isArray(raw)) throw new Error(NOT_A_SHEET);
  if (raw.length === 0) throw new Error("Fiche refusée : cette soirée n'a aucune catégorie à vendre.");
  return raw.map((type) => {
    if (!isRecord(type)) throw new Error(NOT_A_SHEET);
    const { id, label, unitPrice, color, sortOrder } = type;
    if (typeof id !== 'string' || id.length === 0) throw new Error(NOT_A_SHEET);
    if (typeof label !== 'string' || label.trim().length === 0) {
      throw new Error('Fiche refusée : une catégorie sans libellé.');
    }
    if (!isCount(unitPrice)) throw new Error('Fiche refusée : prix illisible dans une catégorie.');
    if (typeof color !== 'string' || color.length === 0) throw new Error(NOT_A_SHEET);
    if (!isCount(sortOrder)) throw new Error(NOT_A_SHEET);
    return { id, label: label.trim(), unitPrice, color, sortOrder };
  });
};

export const parseSoireeSheet = (raw: string): SoireeSheet => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(NOT_A_SHEET);
  }
  if (!isRecord(parsed) || parsed.format !== SOIREE_SHEET_FORMAT) throw new Error(NOT_A_SHEET);
  if (!isCount(parsed.version) || parsed.version < 1) throw new Error(NOT_A_SHEET);
  if (parsed.version > SOIREE_SHEET_VERSION) throw new Error(TOO_NEW);

  return {
    format: SOIREE_SHEET_FORMAT,
    version: parsed.version,
    activity: readActivity(parsed.activity),
    ticketTypes: readTicketTypes(parsed.ticketTypes),
  };
};
