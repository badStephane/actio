// @vitest-environment jsdom
/**
 * Le contrat du thème : la préférence persiste, le thème résolu se pose sur <html>,
 * « système » suit l'OS, et chaque application prévient les abonnés (graphiques).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  THEME_EVENT,
  applyTheme,
  getThemePreference,
  resolveTheme,
  setThemePreference,
} from './theme';

const mockMatchMedia = (matches: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockReturnValue({ matches, addEventListener: vi.fn() }),
  });
};

beforeEach(() => {
  localStorage.clear();
  mockMatchMedia(false);
});
afterEach(() => {
  delete document.documentElement.dataset.theme;
});

describe('thème de l’interface', () => {
  it('sans préférence enregistrée, suit le système — clair par défaut', () => {
    expect(getThemePreference()).toBe('system');
    expect(applyTheme()).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('« système » devient sombre quand l’OS l’est', () => {
    mockMatchMedia(true);
    expect(resolveTheme('system')).toBe('dark');
    expect(applyTheme('system')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('un choix explicite persiste et s’applique immédiatement', () => {
    expect(setThemePreference('dark')).toBe('dark');
    expect(localStorage.getItem('actio.theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(getThemePreference()).toBe('dark');
  });

  it('un choix explicite l’emporte sur le système', () => {
    mockMatchMedia(true);
    setThemePreference('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('une valeur inconnue en stockage retombe sur « système »', () => {
    localStorage.setItem('actio.theme', 'violet');
    expect(getThemePreference()).toBe('system');
  });

  it('chaque application émet le signal que les graphiques écoutent', () => {
    const heard: string[] = [];
    const listener = (e: Event) => heard.push((e as CustomEvent<string>).detail);
    window.addEventListener(THEME_EVENT, listener);
    try {
      setThemePreference('dark');
      setThemePreference('light');
    } finally {
      window.removeEventListener(THEME_EVENT, listener);
    }
    expect(heard).toEqual(['dark', 'light']);
  });
});
