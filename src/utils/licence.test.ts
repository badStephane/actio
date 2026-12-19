import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  executed: [] as { sql: string; args: unknown[] }[],
  verified: null as unknown,
  erreur: null as string | null,
}));

vi.mock('./db', () => ({
  getDb: async () => ({
    select: async () => state.rows,
    execute: async (sql: string, args: unknown[]) => {
      state.executed.push({ sql, args });
      return { rowsAffected: 1 };
    },
  }),
}));

vi.mock('./demo', () => ({ DEMO_MODE: false, demoLicence: { current: null } }));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: async () => {
    if (state.erreur !== null) throw state.erreur;
    return state.verified;
  },
}));

import { importLicence, loadInstall, loadLicence, openSpaces, opensSpace, parseSpaces } from './licence';

const LIGNE = {
  source: 'fichier',
  organisation: 'Amicale X',
  kind: 'organisation',
  posts: 3,
  spaces: 'inscriptions,billetterie',
  major: 2,
  expires_at: null,
  installed_at: 1_766_016_000_000,
};

beforeEach(() => {
  state.rows = [];
  state.executed = [];
  state.erreur = null;
  state.verified = {
    organisation: 'Amicale X',
    kind: 'organisation',
    posts: 3,
    spaces: ['billetterie'],
    licenceId: 'abc',
    issuedAt: 1,
    expiresAt: null,
  };
});

describe('parseSpaces', () => {
  it('lit les espaces connus et écarte le reste', () => {
    expect(parseSpaces('inscriptions,billetterie')).toEqual(['inscriptions', 'billetterie']);
    expect(parseSpaces(' billetterie , buvette ')).toEqual(['billetterie']);
    expect(parseSpaces('')).toEqual([]);
  });
});

describe('loadLicence', () => {
  it('rend null quand aucune licence n’est posée', async () => {
    expect(await loadLicence()).toBeNull();
  });

  it('lit la ligne et ses espaces', async () => {
    state.rows = [LIGNE];
    const licence = await loadLicence();
    expect(licence).toEqual({
      source: 'fichier',
      organisation: 'Amicale X',
      kind: 'organisation',
      posts: 3,
      spaces: ['inscriptions', 'billetterie'],
      major: 2,
      expiresAt: null,
      installedAt: 1_766_016_000_000,
    });
  });

  it('lit une licence héritée, qui ne compte pas ses postes', async () => {
    state.rows = [{ ...LIGNE, source: 'heritee', posts: null }];
    const licence = await loadLicence();
    expect(licence?.source).toBe('heritee');
    expect(licence?.posts).toBeNull();
  });

  /* Une ligne abîmée ne doit jamais ouvrir un espace par accident. */
  it('refuse de deviner devant une ligne incohérente', async () => {
    for (const abimee of [
      { ...LIGNE, source: 'bricolee' },
      { ...LIGNE, kind: 'association' },
      { ...LIGNE, spaces: 'buvette' },
      { ...LIGNE, spaces: '' },
    ]) {
      state.rows = [abimee];
      expect(await loadLicence(), JSON.stringify(abimee)).toBeNull();
    }
  });
});

describe('openSpaces', () => {
  it('sans licence, rien n’est ouvert', () => {
    expect(openSpaces(null)).toEqual([]);
    expect(opensSpace(null, 'billetterie')).toBe(false);
  });

  it('n’ouvre que ce que la licence nomme', async () => {
    state.rows = [{ ...LIGNE, spaces: 'billetterie' }];
    const licence = await loadLicence();
    expect(opensSpace(licence, 'billetterie')).toBe(true);
    expect(opensSpace(licence, 'inscriptions')).toBe(false);
  });
});

describe('importLicence', () => {
  it('enregistre une licence vérifiée et la rend', async () => {
    const licence = await importLicence('{}');
    expect(licence.source).toBe('fichier');
    expect(licence.spaces).toEqual(['billetterie']);
    expect(state.executed).toHaveLength(1);
    expect(state.executed[0].args[3]).toBe('organisation');
    expect(state.executed[0].args[5]).toBe('billetterie');
  });

  /* Le cliquet d'horloge (D73) : la date vue ne recule jamais. */
  it('ne fait jamais reculer le cliquet d’horloge', async () => {
    await importLicence('{}');
    expect(state.executed[0].sql).toContain('max(licence.clock_high_water');
  });

  it('remonte le refus du vérificateur Rust tel quel', async () => {
    state.erreur = 'La signature de cette licence est invalide.';
    await expect(importLicence('{}')).rejects.toThrow('La signature de cette licence est invalide.');
    expect(state.executed).toHaveLength(0);
  });

  it('refuse une licence dont aucun espace n’est connu de cette version', async () => {
    state.verified = { ...(state.verified as object), spaces: ['buvette'] };
    await expect(importLicence('{}')).rejects.toThrow(/aucun espace connu/i);
    expect(state.executed).toHaveLength(0);
  });

  it('refuse un type inconnu de cette version', async () => {
    state.verified = { ...(state.verified as object), kind: 'federation' };
    await expect(importLicence('{}')).rejects.toThrow(/federation/);
    expect(state.executed).toHaveLength(0);
  });

  it('une licence de poste ne compte pas ses postes, même si le fichier en annonce', async () => {
    state.verified = { ...(state.verified as object), kind: 'poste', posts: 5 };
    const licence = await importLicence('{}');
    expect(licence.posts).toBeNull();
  });
});

describe('loadInstall', () => {
  it("rend l'identité et la naissance de la base", async () => {
    // Arrange
    state.rows = [{ install_id: '3f8ac21b', created_at: 1_766_016_000_000, clock_high_water: 1_766_016_000_000 }];

    // Act
    const install = await loadInstall();

    // Assert
    expect(install).toEqual({
      installId: '3f8ac21b',
      createdAt: 1_766_016_000_000,
      clockHighWater: 1_766_016_000_000,
    });
  });

  it('rend null quand la ligne manque, plutôt que d’inventer une date', async () => {
    state.rows = [];

    expect(await loadInstall()).toBeNull();
  });

  it('ramène une date illisible à zéro, ce qui vaut un essai déjà terminé', async () => {
    state.rows = [{ install_id: '3f8ac21b', created_at: 'hier', clock_high_water: 0 }];

    expect((await loadInstall())?.createdAt).toBe(0);
  });
});
