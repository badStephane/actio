/**
 * Garde des routes sous licence (lot C) : toute route d'un espace doit être enveloppée d'une garde.
 *
 * Elle existe parce que la garde porte sur les ROUTES et non sur le menu : `App.tsx` monte les deux
 * mondes en permanence pour que les liens profonds marchent. Ajouter demain une route de caisse en
 * oubliant la garde ouvrirait donc la billetterie à un poste qui ne l'a pas achetée, en silence et
 * sans que rien d'autre ne le voie. C'est exactement le genre de trou qui ne se découvre qu'une
 * fois le logiciel vendu.
 *
 * La source de vérité des espaces reste `workspaceForPath` : la garde et la bascule du menu ne
 * peuvent pas diverger.
 */
import { describe, expect, it } from 'vitest';
import appTsx from './App.tsx?raw';
import { workspaceForPath, Workspace } from './utils/workspace';

interface RouteDecl {
  path: string;
  element: string;
}

/** Découpe sur `<Route` : l'élément d'une route va jusqu'à la déclaration suivante. */
const parseRoutes = (source: string): RouteDecl[] => {
  const block = source.slice(source.indexOf('<Routes>'), source.indexOf('</Routes>'));
  return block
    .split(/<Route\s/)
    .slice(1)
    .map((chunk) => ({ path: /path="([^"]+)"/.exec(chunk)?.[1] ?? '', element: chunk }));
};

const ROUTES = parseRoutes(appTsx);

const GATES: Record<Workspace, RegExp> = {
  inscriptions: /<Inscriptions>|space="inscriptions"/,
  billetterie: /<Billetterie>|space="billetterie"/,
};

describe('gardes de licence sur les routes', () => {
  it('lit bien les routes de App.tsx', () => {
    expect(ROUTES.length).toBeGreaterThanOrEqual(14);
    expect(ROUTES.every((route) => route.path !== '')).toBe(true);
  });

  it.each(ROUTES.filter((route) => workspaceForPath(route.path) !== null))(
    'garde la route $path',
    ({ path, element }) => {
      const space = workspaceForPath(path) as Workspace;
      expect(GATES[space].test(element), `la route ${path} n'est pas gardée pour l'espace ${space}`).toBe(true);
    },
  );

  it.each(ROUTES.filter((route) => workspaceForPath(route.path) === null))(
    'laisse $path ouverte aux deux espaces',
    ({ path, element }) => {
      // L'historique et les réglages du reçu servent aux deux métiers : les garder enfermerait un
      // client dans l'espace qu'il n'a pas acheté.
      expect(/<Inscriptions>|<Billetterie>|LicenceGate/.test(element), `la route ${path} est gardée à tort`).toBe(
        false,
      );
    },
  );

  it("n'accueille personne devant une offre au lancement", () => {
    const home = ROUTES.find((route) => route.path === '/');
    expect(home?.element).toMatch(/redirect/);
  });
});
