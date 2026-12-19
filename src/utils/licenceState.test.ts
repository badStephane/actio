import { describe, expect, it } from 'vitest';
import type { Licence } from './licence';
import { DAY_MS, TRIAL_DAYS, licenceState, trialEndsAt } from './licenceState';

const T0 = Date.UTC(2026, 0, 10, 9, 0, 0);

const licence = (over: Partial<Licence> = {}): Licence => ({
  source: 'fichier',
  organisation: 'Mairie de Cotonou',
  kind: 'organisation',
  posts: 3,
  spaces: ['inscriptions'],
  expiresAt: null,
  installedAt: T0,
  ...over,
});

describe('trialEndsAt', () => {
  it('ajoute trente jours à la date de naissance de la base', () => {
    expect(trialEndsAt(T0)).toBe(T0 + TRIAL_DAYS * DAY_MS);
  });
});

describe('licenceState — sous licence', () => {
  it("n'ouvre que les espaces nommés par la licence", () => {
    // Arrange
    const sous = licence({ spaces: ['billetterie'] });

    // Act
    const state = licenceState({ licence: sous, installedAt: T0, now: T0 + DAY_MS });

    // Assert
    expect(state.kind).toBe('sous_licence');
    expect(state.openSpaces).toEqual(['billetterie']);
    expect(state.isWritable).toBe(true);
    expect(state.trialDaysLeft).toBe(0);
  });

  it('ignore un essai encore en cours : la licence prime', () => {
    const state = licenceState({ licence: licence(), installedAt: T0, now: T0 + DAY_MS });

    expect(state.kind).toBe('sous_licence');
    expect(state.trialDaysLeft).toBe(0);
  });

  it('reste sous licence le jour même de son échéance', () => {
    const expiresAt = T0 + 400 * DAY_MS;

    const state = licenceState({ licence: licence({ expiresAt }), installedAt: T0, now: expiresAt });

    expect(state.kind).toBe('sous_licence');
  });

  it('accepte une licence héritée sans échéance', () => {
    const state = licenceState({
      licence: licence({ source: 'heritee', posts: null, spaces: ['inscriptions', 'billetterie'] }),
      installedAt: T0,
      now: T0 + 1000 * DAY_MS,
    });

    expect(state.kind).toBe('sous_licence');
    expect(state.openSpaces).toEqual(['inscriptions', 'billetterie']);
  });
});

describe('licenceState — licence échue', () => {
  it("garde les espaces de la licence ouverts mais ferme l'écriture (D71)", () => {
    // Arrange : il y a des inscriptions derrière, elles doivent rester lisibles et exportables.
    const expiresAt = T0 + 10 * DAY_MS;

    // Act
    const state = licenceState({
      licence: licence({ expiresAt, spaces: ['inscriptions', 'billetterie'] }),
      installedAt: T0,
      now: expiresAt + 1,
    });

    // Assert
    expect(state.kind).toBe('echue');
    expect(state.openSpaces).toEqual(['inscriptions', 'billetterie']);
    expect(state.isWritable).toBe(false);
  });

  it("ne relance pas l'essai quand la licence a expiré", () => {
    const state = licenceState({
      licence: licence({ expiresAt: T0 - DAY_MS }),
      installedAt: T0,
      now: T0,
    });

    expect(state.kind).toBe('echue');
    expect(state.trialDaysLeft).toBe(0);
  });
});

describe("licenceState — essai de 30 jours", () => {
  it('ouvre les deux espaces au premier lancement', () => {
    const state = licenceState({ licence: null, installedAt: T0, now: T0 });

    expect(state.kind).toBe('essai');
    expect(state.openSpaces).toEqual(['inscriptions', 'billetterie']);
    expect(state.isWritable).toBe(true);
    expect(state.trialDaysLeft).toBe(TRIAL_DAYS);
  });

  it('décompte les jours entiers restants', () => {
    const state = licenceState({ licence: null, installedAt: T0, now: T0 + 29 * DAY_MS + 1 });

    expect(state.trialDaysLeft).toBe(1);
  });

  it('reste un essai jusqu’à la dernière seconde du trentième jour', () => {
    const state = licenceState({ licence: null, installedAt: T0, now: trialEndsAt(T0) - 1 });

    expect(state.kind).toBe('essai');
    expect(state.trialDaysLeft).toBe(1);
  });

  it("bascule en essai terminé à l'instant de l'échéance", () => {
    const state = licenceState({ licence: null, installedAt: T0, now: trialEndsAt(T0) });

    expect(state.kind).toBe('essai_termine');
    expect(state.trialDaysLeft).toBe(0);
  });

  it("ne rallonge pas l'essai quand l'horloge du poste recule (D73)", () => {
    // Arrange : la base est née il y a dix jours, la machine prétend être avant sa naissance.
    const state = licenceState({ licence: null, installedAt: T0, now: T0 - 10 * DAY_MS });

    // Assert : trente jours au plus, jamais quarante.
    expect(state.trialDaysLeft).toBe(TRIAL_DAYS);
  });
});

describe('licenceState — essai terminé', () => {
  it("laisse les deux espaces lisibles et ferme l'écriture", () => {
    const state = licenceState({ licence: null, installedAt: T0, now: T0 + 100 * DAY_MS });

    expect(state.kind).toBe('essai_termine');
    expect(state.openSpaces).toEqual(['inscriptions', 'billetterie']);
    expect(state.isWritable).toBe(false);
  });

  it('traite une installation sans identité comme un essai déjà terminé', () => {
    // La migration 16 pose toujours cette ligne : son absence est une base abîmée, pas un cadeau.
    const state = licenceState({ licence: null, installedAt: null, now: T0 });

    expect(state.kind).toBe('essai_termine');
    expect(state.isWritable).toBe(false);
  });
});

describe('licenceState — espaces fermés', () => {
  it('nomme les espaces que cet état ne couvre pas', () => {
    const state = licenceState({ licence: licence({ spaces: ['inscriptions'] }), installedAt: T0, now: T0 });

    expect(state.closedSpaces).toEqual(['billetterie']);
  });

  it("ne ferme aucun espace pendant l'essai", () => {
    const state = licenceState({ licence: null, installedAt: T0, now: T0 });

    expect(state.closedSpaces).toEqual([]);
  });
});
