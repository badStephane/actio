/**
 * Modèle du gabarit de reçu : normalisation des lignes saisies et lecture de la ligne de base.
 *
 * La ligne vient de SQLite, donc d'une donnée externe. Elle n'est jamais supposée valide — mais
 * un gabarit abîmé ne doit PAS empêcher d'imprimer un reçu : chaque champ illisible retombe sur
 * son défaut et se signale dans `problems`, que l'écran de réglages affiche. Ni silence, ni
 * blocage : c'est le compromis que ce fichier verrouille.
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RECEIPT_TEMPLATE,
  MAX_LOGO_DATA_URL_CHARS,
  MAX_TEMPLATE_LINES,
  MAX_TEMPLATE_LINE_CHARS,
  isLogoDataUrl,
  normalizeTemplateLines,
  parseTemplateRow,
  templateLinesToText,
} from './receiptTemplate';

const validRow = (overrides: Record<string, unknown> = {}) => ({
  width_mm: 80,
  header_lines: JSON.stringify(['MAIRIE DE DAKAR', 'Service des sports']),
  footer_lines: JSON.stringify(['Merci.']),
  logo_data_url: null,
  show_qr: 1,
  show_phone: 0,
  show_address: 1,
  show_payment: 1,
  ...overrides,
});

describe('normalizeTemplateLines', () => {
  it('coupe aux retours à la ligne, élague et jette les lignes vides', () => {
    expect(normalizeTemplateLines('  MAIRIE  \n\n  Service des sports\n')).toEqual([
      'MAIRIE',
      'Service des sports',
    ]);
  });

  it('rend un tableau vide pour une saisie vide ou blanche', () => {
    expect(normalizeTemplateLines('')).toEqual([]);
    expect(normalizeTemplateLines('   \n  \n')).toEqual([]);
  });

  it('plafonne le nombre de lignes', () => {
    const many = Array.from({ length: MAX_TEMPLATE_LINES + 3 }, (_, i) => `L${i}`).join('\n');
    expect(normalizeTemplateLines(many)).toHaveLength(MAX_TEMPLATE_LINES);
  });

  it('tronque une ligne trop longue à la largeur du papier le plus étroit', () => {
    const line = 'A'.repeat(MAX_TEMPLATE_LINE_CHARS + 10);
    expect(normalizeTemplateLines(line)[0]).toHaveLength(MAX_TEMPLATE_LINE_CHARS);
  });

  it('fait un aller-retour avec templateLinesToText', () => {
    const lines = ['MAIRIE DE DAKAR', 'Service des sports'];
    expect(normalizeTemplateLines(templateLinesToText(lines))).toEqual(lines);
  });
});

describe('isLogoDataUrl', () => {
  it('accepte un PNG et un JPEG encodés en base64', () => {
    expect(isLogoDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isLogoDataUrl('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
  });

  it('refuse le SVG : du script peut y vivre, et le thermique ne le rendrait pas mieux', () => {
    expect(isLogoDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false);
  });

  it('refuse tout ce qui n’est pas une image en base64', () => {
    expect(isLogoDataUrl('javascript:alert(1)')).toBe(false);
    expect(isLogoDataUrl('http://exemple.test/logo.png')).toBe(false);
    expect(isLogoDataUrl('data:text/html;base64,PGI+')).toBe(false);
    expect(isLogoDataUrl(42)).toBe(false);
    expect(isLogoDataUrl(null)).toBe(false);
  });

  it('refuse au-delà du plafond, qui est aussi celui de la contrainte SQL', () => {
    const tooBig = `data:image/png;base64,${'A'.repeat(MAX_LOGO_DATA_URL_CHARS)}`;
    expect(isLogoDataUrl(tooBig)).toBe(false);
  });
});

describe('parseTemplateRow', () => {
  it('lit une ligne valide sans rien signaler', () => {
    const { template, problems } = parseTemplateRow(validRow());
    expect(problems).toEqual([]);
    expect(template).toEqual({
      widthMm: 80,
      headerLines: ['MAIRIE DE DAKAR', 'Service des sports'],
      footerLines: ['Merci.'],
      logoDataUrl: null,
      showQr: true,
      showPhone: false,
      showAddress: true,
      showPayment: true,
    });
  });

  it('rend le gabarit par défaut quand il n’y a pas de ligne', () => {
    const { template, problems } = parseTemplateRow(undefined);
    expect(template).toEqual(DEFAULT_RECEIPT_TEMPLATE);
    expect(problems).toEqual([]);
  });

  it('retombe sur 58 mm et le signale pour une largeur inconnue', () => {
    const { template, problems } = parseTemplateRow(validRow({ width_mm: 57 }));
    expect(template.widthMm).toBe(DEFAULT_RECEIPT_TEMPLATE.widthMm);
    expect(problems.join(' ')).toMatch(/57/);
  });

  it('retombe sur l’en-tête par défaut quand le JSON est illisible', () => {
    const { template, problems } = parseTemplateRow(validRow({ header_lines: '{pas du json' }));
    expect(template.headerLines).toEqual(DEFAULT_RECEIPT_TEMPLATE.headerLines);
    expect(problems.join(' ')).toMatch(/en-tête/i);
  });

  it('refuse un tableau de lignes qui ne sont pas des textes', () => {
    const { template, problems } = parseTemplateRow(validRow({ footer_lines: JSON.stringify([1, 2]) }));
    expect(template.footerLines).toEqual(DEFAULT_RECEIPT_TEMPLATE.footerLines);
    expect(problems.join(' ')).toMatch(/pied/i);
  });

  it('normalise aussi les lignes relues : une base trafiquée ne déborde pas du papier', () => {
    const { template } = parseTemplateRow(
      validRow({ header_lines: JSON.stringify(['  ' + 'X'.repeat(80) + '  ', '', 'B', 'C', 'D', 'E', 'F']) })
    );
    expect(template.headerLines).toHaveLength(MAX_TEMPLATE_LINES);
    expect(template.headerLines[0]).toHaveLength(MAX_TEMPLATE_LINE_CHARS);
  });

  it('retombe sur le défaut et le signale pour un booléen hors 0/1', () => {
    const { template, problems } = parseTemplateRow(validRow({ show_qr: 2 }));
    expect(template.showQr).toBe(DEFAULT_RECEIPT_TEMPLATE.showQr);
    expect(problems.join(' ')).toMatch(/QR/);
  });

  it('écarte un logo qui n’est pas une image en base64, et le dit', () => {
    const { template, problems } = parseTemplateRow(validRow({ logo_data_url: 'javascript:alert(1)' }));
    expect(template.logoDataUrl).toBeNull();
    expect(problems.join(' ')).toMatch(/logo/i);
  });

  it('garde un logo valide', () => {
    const logo = 'data:image/png;base64,iVBORw0KGgo=';
    const { template, problems } = parseTemplateRow(validRow({ logo_data_url: logo }));
    expect(template.logoDataUrl).toBe(logo);
    expect(problems).toEqual([]);
  });

  it('signale chaque champ abîmé séparément plutôt que d’abandonner au premier', () => {
    const { problems } = parseTemplateRow(
      validRow({ width_mm: 0, header_lines: 'nope', show_phone: 7, logo_data_url: 'nope' })
    );
    expect(problems).toHaveLength(4);
  });
});
