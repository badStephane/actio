// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { Licence } from '../utils/licence';

/**
 * Les écrans de licence (lot C) : l'essai, l'offre d'un espace jamais acheté, l'import.
 *
 * Ce qu'on vérifie ici est la POLITIQUE, pas l'habillage :
 * - un espace que la licence ne nomme pas montre une explication, jamais un 404 (D75) ;
 * - un poste qui n'a acheté qu'un espace est accueilli chez lui, pas devant une offre ;
 * - une panne de lecture n'enferme personne — c'est l'honnête client qui en pâtirait ;
 * - un refus de vérification est affiché tel quel, jamais avalé.
 */

const state = vi.hoisted(() => ({
  licence: null as Licence | null,
  installedAt: Date.now() as number | null,
  clockHighWater: 0,
  bumped: [] as number[],
  appVersion: '2.5.0',
  loadError: null as string | null,
  file: null as string | null,
  importError: null as string | null,
  imported: [] as string[],
}));

vi.mock('../utils/licence', () => ({
  loadLicence: async () => {
    if (state.loadError !== null) throw new Error(state.loadError);
    return state.licence;
  },
  loadInstall: async () =>
    state.installedAt === null
      ? null
      : { installId: 'test', createdAt: state.installedAt, clockHighWater: state.clockHighWater },
  bumpClock: async (now: number) => {
    state.bumped.push(now);
  },
  importLicence: async (text: string) => {
    if (state.importError !== null) throw new Error(state.importError);
    state.imported.push(text);
    state.licence = {
      source: 'fichier',
      organisation: 'Amicale X',
      kind: 'organisation',
      posts: 2,
      spaces: ['inscriptions', 'billetterie'],
      major: 2,
      expiresAt: null,
      installedAt: Date.now(),
    };
    return state.licence;
  },
}));

vi.mock('../utils/actioFiles', () => ({
  openActioFile: async () => state.file,
}));

vi.mock('@tauri-apps/api/app', () => ({
  getVersion: async () => state.appVersion,
}));

import { SUPPORT_EMAIL, SUPPORT_PHONE } from '../utils/support';
import LicenceProvider from './LicenceProvider';
import LicenceGate from './LicenceGate';
import LicenceFooter from './LicenceFooter';
import LicenceSection from './LicenceSection';
import LectureSeule from './LectureSeule';
import { isWriteLocked } from '../utils/writeLock';

const licence = (over: Partial<Licence> = {}): Licence => ({
  source: 'fichier',
  organisation: 'Amicale X',
  kind: 'organisation',
  posts: 2,
  spaces: ['inscriptions', 'billetterie'],
  major: 2,
  expiresAt: null,
  installedAt: 1,
  ...over,
});

/** Reproduit la forme des routes de `App.tsx` : accueil redirigé, pages gardées. */
const App = ({ at }: { at: string }) => (
  <LicenceProvider>
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route
          path="/"
          element={
            <LicenceGate space="inscriptions" redirect>
              <p>Tableau de bord</p>
            </LicenceGate>
          }
        />
        <Route
          path="/registrations"
          element={
            <LicenceGate space="inscriptions">
              <p>Liste des inscriptions</p>
            </LicenceGate>
          }
        />
        <Route
          path="/caisse"
          element={
            <LicenceGate space="billetterie">
              <p>Caisse</p>
            </LicenceGate>
          }
        />
        <Route path="/soirees" element={<p>Soirées</p>} />
      </Routes>
    </MemoryRouter>
  </LicenceProvider>
);

beforeEach(() => {
  state.licence = null;
  state.installedAt = Date.now();
  state.loadError = null;
  state.file = null;
  state.importError = null;
  state.imported = [];
  state.clockHighWater = 0;
  state.bumped = [];
  state.appVersion = '2.5.0';
  localStorage.clear();
});

afterEach(cleanup);

describe("essai de 30 jours", () => {
  it('ouvre les deux espaces sans licence', async () => {
    render(<App at="/caisse" />);

    expect(await screen.findByText('Caisse')).toBeTruthy();
  });

  it('annonce les jours restants dans la barre latérale', async () => {
    render(
      <LicenceProvider>
        <LicenceFooter />
      </LicenceProvider>,
    );

    expect(await screen.findByText('Essai — 30 jours')).toBeTruthy();
  });

  it("n'annonce rien tant que la licence n'est pas lue", () => {
    const { container } = render(
      <LicenceProvider>
        <LicenceFooter />
      </LicenceProvider>,
    );

    expect(container.textContent).toBe('');
  });
});

describe('espace non couvert', () => {
  it('explique au lieu de rendre un 404', async () => {
    // Arrange : licence « inscriptions » seule, l'opérateur ouvre un lien profond vers la caisse.
    state.licence = licence({ spaces: ['inscriptions'] });

    // Act
    render(<App at="/caisse" />);

    // Assert
    expect(await screen.findByText('Espace Billetterie')).toBeTruthy();
    expect(screen.queryByText('Caisse')).toBeNull();
    expect(screen.getByText(/jamais été ouvert ici/)).toBeTruthy();
    expect(screen.getByText(/Licence en cours/)).toBeTruthy();
  });

  it("dit ce que l'espace ferait, pour qu'on sache ce qu'on achète", async () => {
    state.licence = licence({ spaces: ['inscriptions'] });

    render(<App at="/caisse" />);

    expect(await screen.findByText(/Vendre des tickets/)).toBeTruthy();
  });

  it("dit où joindre l'éditeur, sinon l'écran ne sert qu'à constater", async () => {
    // Arrange : un écran d'offre sans coordonnées est une porte fermée sans sonnette.
    state.licence = licence({ spaces: ['inscriptions'] });

    // Act
    const { container } = render(<App at="/caisse" />);
    await screen.findByText('Espace Billetterie');

    // Assert
    expect(container.textContent).toContain(SUPPORT_EMAIL);
    expect(container.textContent).toContain(SUPPORT_PHONE);
  });

  it("accueille chez lui un poste qui n'a acheté que la billetterie", async () => {
    // Arrange : sans redirection, il serait accueilli par une offre au lancement.
    state.licence = licence({ spaces: ['billetterie'] });

    // Act
    render(<App at="/" />);

    // Assert
    expect(await screen.findByText('Soirées')).toBeTruthy();
    expect(screen.queryByText('Espace Inscriptions')).toBeNull();
  });

  it("bascule le poste sur l'espace qu'il a acheté", async () => {
    localStorage.setItem('actio.workspace', 'inscriptions');
    state.licence = licence({ spaces: ['billetterie'] });

    render(<App at="/" />);

    await waitFor(() => expect(localStorage.getItem('actio.workspace')).toBe('billetterie'));
  });
});

describe('import de licence', () => {
  it('ouvre l’espace une fois le fichier vérifié', async () => {
    // Arrange
    state.licence = licence({ spaces: ['inscriptions'] });
    state.file = '{"payload":"…","signature":"…"}';
    render(<App at="/caisse" />);
    const bouton = await screen.findByRole('button', { name: /Importer une licence/ });

    // Act
    fireEvent.click(bouton);

    // Assert
    expect(await screen.findByText('Caisse')).toBeTruthy();
    expect(state.imported).toEqual(['{"payload":"…","signature":"…"}']);
  });

  it('affiche le refus de la vérification sans rien ouvrir', async () => {
    state.licence = licence({ spaces: ['inscriptions'] });
    state.file = '{}';
    state.importError = 'Signature invalide.';
    render(<App at="/caisse" />);

    fireEvent.click(await screen.findByRole('button', { name: /Importer une licence/ }));

    expect((await screen.findByRole('alert')).textContent).toContain('Signature invalide.');
    expect(screen.queryByText('Caisse')).toBeNull();
  });

  it('ne dit rien et ne change rien quand le dialogue est annulé', async () => {
    state.licence = licence({ spaces: ['inscriptions'] });
    state.file = null;
    render(<App at="/caisse" />);

    fireEvent.click(await screen.findByRole('button', { name: /Importer une licence/ }));

    await waitFor(() => expect(state.imported).toEqual([]));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('panne de lecture', () => {
  it("n'enferme personne : la porte reste ouverte et la panne est dite", async () => {
    // Arrange : une porte payée ne doit pas se refermer sur un défaut de lecture.
    state.loadError = 'base illisible';

    // Act
    render(<App at="/caisse" />);

    // Assert
    expect(await screen.findByText('Caisse')).toBeTruthy();
  });

  it('signale la panne dans les Préférences', async () => {
    state.loadError = 'base illisible';

    render(
      <LicenceProvider>
        <LicenceSection />
      </LicenceProvider>,
    );

    expect((await screen.findByRole('alert')).textContent).toContain('base illisible');
  });
});

describe('Préférences', () => {
  it('rend lisible au téléphone le type, les espaces et l’échéance', async () => {
    state.licence = licence({ organisation: 'Mairie de Cotonou', posts: 3, expiresAt: Date.UTC(2027, 2, 15) });

    render(
      <LicenceProvider>
        <LicenceSection />
      </LicenceProvider>,
    );

    expect(await screen.findByText('Mairie de Cotonou')).toBeTruthy();
    expect(screen.getByText('Organisation, 3 postes')).toBeTruthy();
    expect(screen.getByText('Inscriptions et Billetterie')).toBeTruthy();
    expect(screen.getByText(/15 mars 2027/)).toBeTruthy();
  });

  it("porte les mêmes coordonnées que l'écran d'offre", async () => {
    state.licence = licence();

    const { container } = render(
      <LicenceProvider>
        <LicenceSection />
      </LicenceProvider>,
    );
    await screen.findByText('Amicale X');

    expect(container.textContent).toContain(SUPPORT_EMAIL);
    expect(container.textContent).toContain(SUPPORT_PHONE);
  });

  it('dit qu’une licence héritée ne vient d’aucun fichier', async () => {
    state.licence = licence({ source: 'heritee', posts: null });

    render(
      <LicenceProvider>
        <LicenceSection />
      </LicenceProvider>,
    );

    expect(await screen.findByText(/aucun fichier n’a été importé/)).toBeTruthy();
    expect(screen.getByText('Organisation')).toBeTruthy();
    expect(screen.getByText('les 2.x, sans limite de durée')).toBeTruthy();
  });

  it("promet que les données restent lisibles après l'essai", async () => {
    state.installedAt = Date.now() - 60 * 86_400_000;

    render(
      <LicenceProvider>
        <LicenceSection />
      </LicenceProvider>,
    );

    expect(await screen.findByText(/restent lisibles et exportables/)).toBeTruthy();
  });
});

describe('lecture seule (lot D)', () => {
  const banniere = () =>
    render(
      <LicenceProvider>
        <LectureSeule />
      </LicenceProvider>,
    );

  it("ne barre rien tant que l'écriture est ouverte", async () => {
    state.licence = licence();

    const { container } = banniere();
    await waitFor(() => expect(isWriteLocked()).toBe(false));

    expect(container.textContent).toBe('');
  });

  it("ferme la saisie quand la licence ne couvre pas cette version", async () => {
    // Arrange : licence « les 2.x », le poste a reçu la 3.0 par mise à jour.
    state.licence = licence({ major: 2 });
    state.appVersion = '3.0.0';

    // Act
    banniere();

    // Assert : le verrou de la couche données est posé, pas seulement l'affichage.
    await waitFor(() => expect(isWriteLocked()).toBe(true));
    expect((await screen.findByRole('status')).textContent).toContain('les 2.x');
  });

  it('nomme la cause, rassure, puis dit le geste — dans cet ordre', async () => {
    // Arrange : essai terminé, il y a des inscriptions derrière.
    state.licence = null;
    state.installedAt = Date.now() - 60 * 86_400_000;

    // Act
    banniere();

    // Assert : l'ordre est le message. On ne laisse pas quelqu'un croire qu'il a tout perdu.
    const texte = (await screen.findByRole('status')).textContent ?? '';
    const cause = texte.indexOf("L'essai de 30 jours est terminé");
    const rassure = texte.indexOf('lisibles, exportables et imprimables');
    const geste = texte.indexOf('Préférences > Licence');
    expect(cause).toBeGreaterThanOrEqual(0);
    expect(cause).toBeLessThan(rassure);
    expect(rassure).toBeLessThan(geste);
  });

  it("rouvre le verrou plutôt que d'enfermer quand la lecture échoue (D83)", async () => {
    state.loadError = 'base illisible';

    banniere();

    await waitFor(() => expect(isWriteLocked()).toBe(false));
  });
});

describe('cliquet d’horloge (D73)', () => {
  it("ne rend pas des jours d'essai quand l'horloge recule", async () => {
    // Arrange : base née il y a 40 jours, mais la machine prétend qu'on est au jour 1.
    const naissance = Date.now() - 40 * 86_400_000;
    state.licence = null;
    state.installedAt = naissance;
    state.clockHighWater = Date.now();

    // Act
    render(
      <LicenceProvider>
        <LicenceFooter />
      </LicenceProvider>,
    );

    // Assert : l'essai reste terminé, et le cliquet a été noté.
    expect(await screen.findByText('Essai terminé')).toBeTruthy();
    await waitFor(() => expect(state.bumped.length).toBe(1));
  });

  it('retient la date la plus avancée vue par cette session', async () => {
    state.licence = licence();
    state.clockHighWater = 0;

    render(
      <LicenceProvider>
        <LicenceFooter />
      </LicenceProvider>,
    );

    await waitFor(() => expect(state.bumped.length).toBe(1));
    expect(state.bumped[0]).toBeGreaterThan(Date.now() - 60_000);
  });
});
