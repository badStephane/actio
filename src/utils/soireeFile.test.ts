import { describe, expect, it } from 'vitest';
import type { Activity, TicketType } from '../types';
import { buildSoireeSheet, parseSoireeSheet, SOIREE_SHEET_FORMAT, soireeFileName } from './soireeFile';

/**
 * Le réglage d'une soirée circule en fichier d'un poste à l'autre (D55) : c'est ce qui garantit que
 * les trois entrées vendent le VIP au MÊME prix et sous le MÊME identifiant (R13). Sans cela,
 * chaque poste invente ses catégories et la consolidation n'a plus de quoi s'aligner.
 */
const SOIREE: Activity = {
  id: 'soiree-1',
  name: 'Nouvel An',
  color: '#2563B8',
  kind: 'billetterie',
  eventDate: '2027-12-31',
  createdAt: 1,
};

const TYPES: TicketType[] = [
  { id: 't-vip', activityId: 'soiree-1', label: 'VIP', unitPrice: 10000, color: '#a855f7', sortOrder: 0, receivedQty: 50, createdAt: 1 },
  { id: 't-ord', activityId: 'soiree-1', label: 'Ordinaire', unitPrice: 2000, color: '#16a34a', sortOrder: 1, createdAt: 2 },
];

const sheetText = (): string => JSON.stringify(buildSoireeSheet(SOIREE, TYPES));
const altered = (change: Record<string, unknown>): string =>
  JSON.stringify({ ...JSON.parse(sheetText()), ...change });

describe('buildSoireeSheet', () => {
  it('emporte la soirée, ses catégories et leurs identifiants', () => {
    const sheet = buildSoireeSheet(SOIREE, TYPES);
    expect(sheet).toMatchObject({
      format: SOIREE_SHEET_FORMAT,
      version: 1,
      activity: { id: 'soiree-1', name: 'Nouvel An', eventDate: '2027-12-31', color: '#2563B8' },
    });
    // Les identifiants voyagent : c'est eux qui recollent les clôtures des trois postes.
    expect(sheet.ticketTypes.map((t) => t.id)).toEqual(['t-vip', 't-ord']);
  });

  it('n\'emporte pas les souches : chaque poste reçoit son propre bloc de tickets (D60)', () => {
    const sheet = buildSoireeSheet(SOIREE, TYPES);
    expect(JSON.stringify(sheet)).not.toMatch(/receivedQty/);
  });

  it('ignore les catégories archivées : on ne règle pas un poste avec du passé', () => {
    const sheet = buildSoireeSheet(SOIREE, [...TYPES, { ...TYPES[0], id: 't-old', archivedAt: 9 }]);
    expect(sheet.ticketTypes).toHaveLength(2);
  });

  it('nomme le fichier par la soirée', () => {
    expect(soireeFileName('Nouvel An 2027')).toBe('soiree_Nouvel-An-2027');
    expect(soireeFileName('  ')).toBe('soiree');
  });
});

describe('parseSoireeSheet', () => {
  it('relit ce qu\'elle a écrit', () => {
    const sheet = parseSoireeSheet(sheetText());
    expect(sheet.activity.id).toBe('soiree-1');
    expect(sheet.ticketTypes[1]).toEqual({ id: 't-ord', label: 'Ordinaire', unitPrice: 2000, color: '#16a34a', sortOrder: 1 });
  });

  it('refuse ce qui n\'est pas une fiche de soirée', () => {
    expect(() => parseSoireeSheet('pas du json')).toThrow(/fiche de soirée/i);
    expect(() => parseSoireeSheet(altered({ format: 'actio.cloture' }))).toThrow(/fiche de soirée/i);
    expect(() => parseSoireeSheet(altered({ version: 2 }))).toThrow(/version plus récente/i);
  });

  it('refuse une soirée ou une catégorie illisible', () => {
    expect(() => parseSoireeSheet(altered({ activity: { id: '', name: 'N', color: '#000' } }))).toThrow(/soirée/i);
    expect(() => parseSoireeSheet(altered({ activity: { id: 'x', name: '  ', color: '#000' } }))).toThrow(/soirée/i);
    expect(() =>
      parseSoireeSheet(altered({ ticketTypes: [{ id: 't', label: 'VIP', unitPrice: 1000.5, color: '#000', sortOrder: 0 }] }))
    ).toThrow(/prix/i);
    expect(() =>
      parseSoireeSheet(altered({ ticketTypes: [{ id: 't', label: '', unitPrice: 1000, color: '#000', sortOrder: 0 }] }))
    ).toThrow(/libellé/i);
    expect(() => parseSoireeSheet(altered({ ticketTypes: {} }))).toThrow(/fiche de soirée/i);
  });

  it('refuse une soirée sans aucune catégorie : il n\'y aurait rien à vendre', () => {
    expect(() => parseSoireeSheet(altered({ ticketTypes: [] }))).toThrow(/aucune catégorie/i);
  });
});
