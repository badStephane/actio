// @vitest-environment jsdom
/**
 * Choix de couleur d'une activité : l'état sélectionné doit être porté par `aria-pressed`,
 * pas seulement par la bordure et l'agrandissement. Sans cet attribut, un lecteur d'écran
 * annonce toutes les pastilles de façon identique et ne peut pas dire laquelle est retenue.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ActivityFormModal from './ActivityFormModal';

vi.mock('../utils/activities', () => ({
  addActivity: vi.fn(),
  updateActivity: vi.fn(),
}));

afterEach(cleanup);

const colorButtons = (): HTMLElement[] => screen.getAllByRole('button', { name: /^Couleur /u });
const pressed = (): HTMLElement[] =>
  colorButtons().filter(b => b.getAttribute('aria-pressed') === 'true');

const openModal = () =>
  render(<ActivityFormModal open activity={null} onClose={() => {}} onSaved={() => {}} />);

describe('choix de couleur d’une activité', () => {
  it('marque exactement une pastille comme sélectionnée à l’ouverture', () => {
    openModal();

    expect(colorButtons().length).toBeGreaterThan(1);
    expect(pressed()).toHaveLength(1);
  });

  it('porte aria-pressed sur chaque pastille, pas seulement sur la retenue', () => {
    openModal();

    const sansAttribut = colorButtons().filter(b => b.getAttribute('aria-pressed') === null);
    expect(sansAttribut, 'une pastille sans aria-pressed est muette pour un lecteur d’écran').toEqual([]);
  });

  it('déplace la sélection sur la pastille cliquée', () => {
    openModal();
    const avant = pressed()[0];
    const cible = colorButtons().find(b => b !== avant);
    expect(cible).toBeDefined();

    fireEvent.click(cible!);

    expect(pressed()).toHaveLength(1);
    expect(pressed()[0]).toBe(cible);
    expect(avant.getAttribute('aria-pressed')).toBe('false');
  });
});
