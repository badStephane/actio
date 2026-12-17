import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getWorkspace,
  isWorkspace,
  setWorkspace,
  subscribeWorkspace,
  WORKSPACE_EVENT,
  WORKSPACE_HOME,
  workspaceForPath,
} from './workspace';

/** jsdom n'est pas chargé pour ce fichier : on pose le minimum dont le module se sert. */
const withStorage = (store: Record<string, string>, fn: () => void): void => {
  const original = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
    },
    configurable: true,
  });
  try {
    fn();
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: original, configurable: true });
  }
};

afterEach(() => vi.unstubAllGlobals());

describe('espace de travail', () => {
  it('reconnaît les deux espaces, et rien d\'autre', () => {
    expect(isWorkspace('inscriptions')).toBe(true);
    expect(isWorkspace('billetterie')).toBe(true);
    expect(isWorkspace('caisse')).toBe(false);
    expect(isWorkspace(undefined)).toBe(false);
  });

  it('part des inscriptions : on ne bascule personne sans le lui avoir demandé', () => {
    withStorage({}, () => expect(getWorkspace()).toBe('inscriptions'));
  });

  it('retient le choix du poste', () => {
    const store: Record<string, string> = {};
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
    withStorage(store, () => {
      expect(setWorkspace('billetterie')).toBe('billetterie');
      expect(store['actio.workspace']).toBe('billetterie');
      expect(getWorkspace()).toBe('billetterie');
    });
  });

  it('prévient les abonnés du changement', () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal('window', { dispatchEvent });
    withStorage({}, () => setWorkspace('billetterie'));
    expect(dispatchEvent).toHaveBeenCalledOnce();
    const event = dispatchEvent.mock.calls[0][0] as CustomEvent<string>;
    expect([event.type, event.detail]).toEqual([WORKSPACE_EVENT, 'billetterie']);
  });

  it('retombe sur les inscriptions quand le stockage est bloqué', () => {
    const original = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: () => {
          throw new Error('stockage bloqué');
        },
        setItem: () => {
          throw new Error('stockage bloqué');
        },
      },
      configurable: true,
    });
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
    try {
      expect(getWorkspace()).toBe('inscriptions');
      // Le choix ne persiste pas, mais il ne lève pas : la session en cours reste utilisable.
      expect(setWorkspace('billetterie')).toBe('billetterie');
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { value: original, configurable: true });
    }
  });

  it('déduit l\'espace d\'une route, pour qu\'un lien profond bascule tout seul', () => {
    expect(workspaceForPath('/soirees')).toBe('billetterie');
    expect(workspaceForPath('/soirees/abc/tickets')).toBe('billetterie');
    expect(workspaceForPath('/caisse')).toBe('billetterie');
    expect(workspaceForPath('/cloture')).toBe('billetterie');
    expect(workspaceForPath('/')).toBe('inscriptions');
    expect(workspaceForPath('/registrations')).toBe('inscriptions');
    expect(workspaceForPath('/activities')).toBe('inscriptions');
  });

  it('ne bascule personne sur les routes communes aux deux mondes', () => {
    // Un vendeur qui ouvre l'historique doit rester dans la billetterie.
    expect(workspaceForPath('/audit')).toBeNull();
    expect(workspaceForPath('/receipts')).toBeNull();
    expect(workspaceForPath('/receipts/verify')).toBeNull();
  });

  it('prévient les abonnés et se désabonne proprement', () => {
    const listeners: Record<string, () => void> = {};
    vi.stubGlobal('window', {
      addEventListener: (type: string, cb: () => void) => {
        listeners[type] = cb;
      },
      removeEventListener: (type: string) => {
        delete listeners[type];
      },
      dispatchEvent: vi.fn(),
    });
    const onChange = vi.fn();
    const unsubscribe = subscribeWorkspace(onChange);
    expect(typeof listeners[WORKSPACE_EVENT]).toBe('function');
    listeners[WORKSPACE_EVENT]();
    expect(onChange).toHaveBeenCalledOnce();
    unsubscribe();
    expect(listeners[WORKSPACE_EVENT]).toBeUndefined();
  });

  it('mène chaque espace quelque part', () => {
    expect(WORKSPACE_HOME).toEqual({ inscriptions: '/', billetterie: '/soirees' });
  });
});
