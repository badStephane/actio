import React, { useEffect, useSyncExternalStore } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import {
  CalendarDays,
  CirclePlus,
  ClipboardList,
  House as HomeIcon,
  PartyPopper,
  Printer,
  RotateCcwClock,
  Scale,
  Store,
} from 'lucide-react';
import {
  getWorkspace,
  setWorkspace,
  subscribeWorkspace,
  Workspace,
  WORKSPACE_HOME,
  WORKSPACE_LABELS,
  WORKSPACES,
  workspaceForPath,
} from '../utils/workspace';
import { NEW_REGISTRATION_SHORTCUT_LABEL } from './shortcuts';

interface WorkspaceNavProps {
  /** Referme le tiroir sur mobile. */
  onNavigate: () => void;
}

/*
 * 3.1 Sidebar marine du logo (brand-900). Ratios calculés : slate-300 sur marine 9,6:1 ; texte blanc
 * sur l'entrée active (blanc 10 %) 10,6:1 ; filet brand-400 sur l'entrée active 3,75:1.
 */
const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 pl-2.5 pr-2 py-2.5 min-h-[44px] rounded-control text-sm text-left transition-colors duration-fast border-l-[3px] ${
    isActive
      ? 'bg-white/10 text-white font-semibold border-accent-line'
      : 'text-slate-300 hover:bg-white/5 hover:text-white border-transparent'
  }`;

/**
 * Bascule entre les deux espaces, puis les entrées de l'espace courant.
 *
 * Deux métiers, deux interfaces : le vendeur d'une soirée ne voit QUE la billetterie, le guichet
 * d'inscription ne voit QUE les inscriptions. Les deux mondes partagent la base, le mot de passe et
 * l'historique, mais pas l'écran.
 *
 * Un lien profond reste souverain : arriver sur /soirees bascule l'affichage sans qu'on ait à le
 * demander, parce que la page qu'on regarde est forcément celle de son espace.
 */
const WorkspaceNav: React.FC<WorkspaceNavProps> = ({ onNavigate }) => {
  const navigate = useNavigate();
  const location = useLocation();
  /* Le choix du poste est un état EXTERNE (localStorage) : on s'y abonne au lieu d'en garder une
     copie dans le composant, pour que la bascule n'ait jamais deux vérités. */
  const stored = useSyncExternalStore(subscribeWorkspace, getWorkspace, () => 'inscriptions');
  const pathWorkspace = workspaceForPath(location.pathname);
  // La page qu'on regarde l'emporte ; les routes communes (null) laissent le choix du poste.
  const workspace = pathWorkspace ?? stored;

  useEffect(() => {
    // Lien profond vers l'autre monde : on retient le choix, sans copie d'état à resynchroniser.
    if (pathWorkspace && pathWorkspace !== stored) setWorkspace(pathWorkspace);
  }, [pathWorkspace, stored]);

  const switchTo = (next: Workspace) => {
    setWorkspace(next);
    navigate(WORKSPACE_HOME[next]);
    onNavigate();
  };

  return (
    <>
      <div className="px-2 pt-3">
        <div
          className="flex gap-1 p-1 rounded-control bg-white/5"
          role="group"
          aria-label="Espace de travail"
        >
          {WORKSPACES.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => switchTo(w)}
              aria-pressed={workspace === w}
              className={`flex-1 px-2 py-1.5 min-h-[36px] rounded-control text-xs font-semibold transition-colors duration-fast ${
                workspace === w ? 'bg-white/15 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              {WORKSPACE_LABELS[w]}
            </button>
          ))}
        </div>
      </div>

      <nav className="flex-1 px-2 py-3 space-y-0.5">
        {workspace === 'inscriptions' ? (
          <>
            <NavLink to="/" end className={navLinkClass} onClick={onNavigate}>
              <HomeIcon className="h-4 w-4" />
              Accueil
            </NavLink>
            <NavLink to="/add" className={navLinkClass} onClick={onNavigate} aria-keyshortcuts="Control+N F2">
              <CirclePlus className="h-4 w-4" aria-hidden="true" />
              Nouvelle inscription
              <kbd className="kbd ml-auto border-slate-400 text-slate-300" aria-hidden="true">
                {NEW_REGISTRATION_SHORTCUT_LABEL}
              </kbd>
            </NavLink>
            <NavLink to="/registrations" className={navLinkClass} onClick={onNavigate}>
              <ClipboardList className="h-4 w-4" />
              Liste
            </NavLink>
            <NavLink to="/activities" className={navLinkClass} onClick={onNavigate}>
              <CalendarDays className="h-4 w-4" />
              Activités
            </NavLink>
          </>
        ) : (
          <>
            {/* La caisse d'abord : c'est l'écran qu'on ouvre à 20 h, les soirées se règlent avant. */}
            <NavLink to="/caisse" className={navLinkClass} onClick={onNavigate}>
              <Store className="h-4 w-4" />
              Caisse
            </NavLink>
            <NavLink to="/soirees" className={navLinkClass} onClick={onNavigate}>
              <PartyPopper className="h-4 w-4" />
              Soirées
            </NavLink>
            <NavLink to="/cloture" className={navLinkClass} onClick={onNavigate}>
              <Scale className="h-4 w-4" />
              Clôture
            </NavLink>
          </>
        )}

        {/* Communs aux deux espaces : l'historique journalise les deux métiers, le vérificateur lit
            aussi bien un reçu d'inscription qu'un ticket de soirée. */}
        <NavLink to="/audit" className={navLinkClass} onClick={onNavigate}>
          <RotateCcwClock className="h-4 w-4" />
          Historique
        </NavLink>
        <NavLink to="/receipts/verify" className={navLinkClass} onClick={onNavigate}>
          <Printer className="h-4 w-4" />
          Reçus
        </NavLink>
      </nav>
    </>
  );
};

export default WorkspaceNav;
