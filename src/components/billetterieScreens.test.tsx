// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { Activity, TicketType } from '../types';

/**
 * Écrans de l'espace Billetterie (lot B) : les soirées, leurs catégories, et la bascule qui sépare
 * les deux interfaces. Ce qu'on vérifie ici n'est pas l'habillage mais la SÉPARATION : un vendeur
 * ne doit jamais tomber sur le formulaire d'inscription, et un guichet d'inscription ne doit jamais
 * voir une soirée dans sa liste d'activités.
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
  { id: 't-old', activityId: 'soiree-1', label: 'Early bird', unitPrice: 1500, color: '#f59e0b', sortOrder: 2, archivedAt: 9, createdAt: 3 },
];

const state = vi.hoisted(() => ({
  soirees: [] as Activity[],
  types: [] as TicketType[],
  added: [] as unknown[],
  deleteError: null as string | null,
  applied: [] as unknown[],
  written: [] as { name: string; contents: string }[],
  fileToOpen: null as string | null,
}));

vi.mock('../utils/activities', () => ({
  getActivities: async () => state.soirees,
  getActivityById: async (id: string) => state.soirees.find((s) => s.id === id) ?? null,
  archiveActivity: vi.fn(),
  unarchiveActivity: vi.fn(),
  deleteActivity: async () => {
    if (state.deleteError) throw new Error(state.deleteError);
  },
}));

vi.mock('../utils/ticketTypes', () => ({
  getTicketTypes: async (_id: string, includeArchived = false) =>
    includeArchived ? state.types : state.types.filter((t) => !t.archivedAt),
  addTicketType: async (t: unknown) => {
    state.added.push(t);
  },
  updateTicketType: vi.fn(),
  archiveTicketType: vi.fn(),
  unarchiveTicketType: vi.fn(),
  deleteTicketType: vi.fn(),
}));

vi.mock('../utils/soireeSync', () => ({
  applySoireeSheet: async (sheet: unknown) => {
    state.applied.push(sheet);
    return SOIREE;
  },
}));
vi.mock('../utils/actioFiles', () => ({
  saveActioFile: async (_title: string, name: string, contents: string) => {
    state.written.push({ name, contents });
    return true;
  },
  openActioFile: async () => state.fileToOpen,
}));
vi.mock('./ActivityFormModal', () => ({
  default: ({ open, kind }: { open: boolean; kind?: string }) =>
    open ? <div data-testid="activity-form">sorte:{kind}</div> : null,
}));

import Soirees from '../pages/Soirees';
import SoireeTickets from '../pages/SoireeTickets';
import WorkspaceNav from './WorkspaceNav';

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<div>Accueil des inscriptions</div>} />
        <Route path="/audit" element={<div>Historique</div>} />
        <Route path="/soirees" element={<Soirees />} />
        <Route path="/soirees/:id/tickets" element={<SoireeTickets />} />
      </Routes>
    </MemoryRouter>
  );

const renderNavAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <WorkspaceNav onNavigate={() => {}} />
    </MemoryRouter>
  );

beforeEach(() => {
  localStorage.clear();
  state.soirees = [SOIREE];
  state.types = TYPES;
  state.added = [];
  state.deleteError = null;
  state.applied = [];
  state.written = [];
  state.fileToOpen = null;
});
afterEach(cleanup);

describe('Soirées', () => {
  it('annonce quoi faire quand il n\'y a aucune soirée', async () => {
    state.soirees = [];
    renderAt('/soirees');
    expect(await screen.findByText(/Aucune soirée/)).toBeTruthy();
  });

  it('montre la soirée, sa date et le nombre de catégories', async () => {
    renderAt('/soirees');
    expect(await screen.findByText('Nouvel An')).toBeTruthy();
    // Les archivées comptent aussi : c'est le réglage de la soirée, pas ce qui est en vente.
    expect(screen.getByText('3 catégories')).toBeTruthy();
  });

  it('ouvre le formulaire sur la sorte billetterie, jamais sur une inscription', async () => {
    renderAt('/soirees');
    fireEvent.click(await screen.findByRole('button', { name: 'Nouvelle soirée' }));
    expect(screen.getByTestId('activity-form').textContent).toBe('sorte:billetterie');
  });

  it('parle de ventes, pas d\'inscriptions, quand la suppression est refusée', async () => {
    state.deleteError = 'Cette soirée a déjà des ventes : archivez-la plutôt.';
    renderAt('/soirees');
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer Nouvel An' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer' }));
    expect(await screen.findByText('Cette soirée a déjà des ventes : archivez-la plutôt.')).toBeTruthy();
  });

  it('mène aux catégories de la soirée', async () => {
    renderAt('/soirees');
    fireEvent.click(await screen.findByRole('button', { name: 'Catégories de Nouvel An' }));
    expect(await screen.findByRole('button', { name: 'Nouvelle catégorie' })).toBeTruthy();
  });
});

describe('Catégories de tickets', () => {
  it('affiche les prix, les souches, et sépare les archivées', async () => {
    renderAt('/soirees/soiree-1/tickets');
    expect(await screen.findByText('VIP')).toBeTruthy();
    // 10 000 est écrit avec l'espace fine insécable de fr-FR.
    expect(screen.getByText(/^10\s000 F$/)).toBeTruthy();
    expect(screen.getByText('50 reçus')).toBeTruthy();
    expect(screen.getByText('Archivées (1)')).toBeTruthy();
    expect(screen.getByText('2 catégories en vente')).toBeTruthy();
  });

  it('rassure sur le changement de prix en cours de soirée', async () => {
    renderAt('/soirees/soiree-1/tickets');
    expect(await screen.findByText(/n'altère aucune vente déjà encaissée/)).toBeTruthy();
  });

  it('refuse un prix à virgule et enregistre un prix entier', async () => {
    renderAt('/soirees/soiree-1/tickets');
    fireEvent.click(await screen.findByRole('button', { name: 'Nouvelle catégorie' }));
    const dialog = screen.getByRole('dialog', { name: 'Nouvelle catégorie' });

    fireEvent.change(within(dialog).getByLabelText(/Libellé/), { target: { value: '  Sacré  ' } });
    fireEvent.change(within(dialog).getByLabelText(/Prix du ticket/), { target: { value: '3 000,50' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Créer' }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(state.added).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText(/Prix du ticket/), { target: { value: '3 000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Créer' }));
    await waitFor(() => expect(state.added).toHaveLength(1));
    expect(state.added[0]).toMatchObject({ activityId: 'soiree-1', label: 'Sacré', unitPrice: 3000 });
  });

  it('refuse une soirée inconnue plutôt que d\'afficher une page vide', async () => {
    state.soirees = [];
    renderAt('/soirees/soiree-1/tickets');
    expect(await screen.findByText(/n'existe pas/)).toBeTruthy();
  });
});

describe('Réglage échangé entre postes', () => {
  it('exporte le réglage de la soirée, identifiants compris', async () => {
    renderAt('/soirees/soiree-1/tickets');
    fireEvent.click(await screen.findByRole('button', { name: /Exporter le réglage/ }));

    await waitFor(() => expect(state.written).toHaveLength(1));
    expect(state.written[0].name).toBe('soiree_Nouvel-An');
    const sheet = JSON.parse(state.written[0].contents) as { ticketTypes: { id: string }[] };
    // Les identifiants voyagent : c'est ce qui recolle les clôtures (R13). L'archivée reste ici.
    expect(sheet.ticketTypes.map((t) => t.id)).toEqual(['t-vip', 't-ord']);
  });

  it('importe une soirée reçue d\'un autre poste', async () => {
    state.fileToOpen = JSON.stringify({
      format: 'actio.soiree',
      version: 1,
      activity: { id: 'soiree-9', name: 'Gala', color: '#000000', eventDate: '2028-01-15' },
      ticketTypes: [{ id: 't-a', label: 'Standard', unitPrice: 5000, color: '#111111', sortOrder: 0 }],
    });
    renderAt('/soirees');
    fireEvent.click(await screen.findByRole('button', { name: /Importer une soirée/ }));

    await waitFor(() => expect(state.applied).toHaveLength(1));
    expect(await screen.findByText(/Soirée « Gala » importée avec 1 catégorie/)).toBeTruthy();
  });

  it('refuse un fichier qui n\'est pas une fiche de soirée', async () => {
    state.fileToOpen = '{"format":"actio.cloture","version":1}';
    renderAt('/soirees');
    fireEvent.click(await screen.findByRole('button', { name: /Importer une soirée/ }));

    expect(await screen.findByText(/n'est pas une fiche de soirée Actio/)).toBeTruthy();
    expect(state.applied).toHaveLength(0);
  });
});

describe('Bascule entre les deux espaces', () => {
  it('ne montre qu\'un monde à la fois', async () => {
    renderNavAt('/');
    expect(screen.getByRole('link', { name: /Nouvelle inscription/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Soirées' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Billetterie' }));
    await waitFor(() => expect(screen.getByRole('link', { name: 'Soirées' })).toBeTruthy());
    // Pas de formulaire d'inscription sous le doigt du vendeur à 2 h du matin.
    expect(screen.queryByRole('link', { name: /Nouvelle inscription/ })).toBeNull();
    expect(localStorage.getItem('actio.workspace')).toBe('billetterie');
  });

  it('suit un lien profond vers l\'autre monde et retient le choix', async () => {
    renderNavAt('/soirees');
    expect(screen.getByRole('link', { name: 'Soirées' })).toBeTruthy();
    await waitFor(() => expect(localStorage.getItem('actio.workspace')).toBe('billetterie'));
  });

  it('garde l\'espace du poste sur les écrans communs', async () => {
    localStorage.setItem('actio.workspace', 'billetterie');
    renderNavAt('/audit');
    // L'historique appartient aux deux mondes : il ne renvoie pas le vendeur aux inscriptions.
    expect(screen.getByRole('link', { name: 'Soirées' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Historique' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Reçus' })).toBeTruthy();
  });
});
