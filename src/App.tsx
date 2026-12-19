import { ReactNode, useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router';
import { getVersion } from '@tauri-apps/api/app';
import { Lock, KeyRound, LifeBuoy, Menu, X, Settings } from 'lucide-react';
import Home from './pages/Home';
import Activities from './pages/Activities';
import ActivityStats from './pages/ActivityStats';
import Audit from './pages/Audit';
import ReceiptSettings from './pages/ReceiptSettings';
import ReceiptVerify from './pages/ReceiptVerify';
import ImportReview from './pages/ImportReview';
import Caisse from './pages/Caisse';
import Cloture from './pages/Cloture';
import Soirees from './pages/Soirees';
import SoireeTickets from './pages/SoireeTickets';
import RegistrationForm from './components/RegistrationForm';
import RegistrationList from './components/RegistrationList';
import AuthGate from './components/AuthGate';
import { useAuth } from './components/authContext';
import ErrorBoundary from './components/ErrorBoundary';
import ChangePasswordModal from './components/ChangePasswordModal';
import RecoveryCodeModal from './components/RecoveryCodeModal';
import PreferencesModal from './components/PreferencesModal';
import UpdateChecker from './components/UpdateChecker';
import DemoBanner from './components/DemoBanner';
import { DEMO_MODE } from './utils/demo';
import actioLogo from './assets/brand/actio-logo.svg';
import actioLogoDark from './assets/brand/actio-logo-dark.svg';
import WorkspaceNav from './components/WorkspaceNav';
import GlobalShortcuts from './components/GlobalShortcuts';
import ReceiptPrintProvider from './components/ReceiptPrintProvider';
import LicenceProvider from './components/LicenceProvider';
import LicenceGate from './components/LicenceGate';
import LicenceFooter from './components/LicenceFooter';
import LectureSeule from './components/LectureSeule';
import SaisieOuverte from './components/SaisieOuverte';
import { useWriteLocked } from './components/useWriteLocked';
import { useLicence } from './components/licenceContext';
import { workspaceForPath } from './utils/workspace';

const accountActionClass =
  'w-full flex items-center gap-2 pl-2.5 pr-2 py-2.5 min-h-[44px] rounded-control text-sm text-left text-slate-300 hover:bg-white/5 hover:text-white transition-colors duration-fast border-l-[3px] border-transparent';

const PAGE_TITLES: Record<string, string> = {
  '/': 'Tableau de bord',
  '/add': 'Nouvelle inscription',
  '/registrations': 'Liste des inscriptions',
  '/activities': 'Activités',
  '/audit': 'Historique',
  '/receipts': 'Réglages du reçu',
  '/receipts/verify': 'Vérifier un reçu',
  '/imports/review': 'Contrôle des imports',
  '/soirees': 'Soirées',
  '/caisse': 'Caisse',
  '/cloture': 'Clôture du poste',
};

function PageHeader() {
  const location = useLocation();
  const { isSpaceOpen } = useLicence();
  const locked = useWriteLocked();
  const path = location.pathname;
  const space = workspaceForPath(path);
  let title: string;
  if (path.startsWith('/edit/')) title = "Modifier l'inscription";
  else if (path.startsWith('/activities/') && path.endsWith('/stats')) title = '';
  // L'écran des catégories porte le nom de la soirée dans son propre entête.
  else if (path.startsWith('/soirees/')) title = '';
  else title = PAGE_TITLES[path] || '';

  // Un espace fermé, ou une page de saisie verrouillée, porte son propre titre : garder « Caisse »
  // ou « Nouvelle inscription » au-dessus d'un écran qui dit que c'est fermé annoncerait
  // exactement le contraire de ce qu'on affiche.
  if (space !== null && !isSpaceOpen(space)) title = '';
  if (locked && (path === '/add' || path.startsWith('/edit/'))) title = '';

  if (!title && !DEMO_MODE) return null;

  // 3.2 : même conteneur que les pages (bord gauche à 232 px) ; 3.4 : badge démo à droite.
  return (
    <div className="w-full max-w-6xl xl:max-w-7xl 2xl:max-w-[96rem] px-6 pt-5 short:pt-3 pb-0 flex items-center justify-between gap-4">
      {title ? <h1 className="title-1">{title}</h1> : <span />}
      <DemoBanner />
    </div>
  );
}

const Inscriptions = ({ children }: { children: ReactNode }) => (
  <LicenceGate space="inscriptions">{children}</LicenceGate>
);

const Billetterie = ({ children }: { children: ReactNode }) => (
  <LicenceGate space="billetterie">{children}</LicenceGate>
);

/** Réinitialise la limite d'erreur à chaque changement de page (M4). */
function RoutesWithBoundary() {
  const location = useLocation();
  return (
    <ErrorBoundary variant="page" resetKey={location.pathname}>
      <Routes>
        {/* La licence se garde sur les ROUTES, pas sur le menu : les deux mondes restent montés
            pour que les liens profonds marchent, donc cacher une entrée ne fermerait rien.
            `/audit` et `/receipts` sont communs aux deux espaces : ils ne sont pas gardés. */}
        <Route
          path="/"
          element={
            <LicenceGate space="inscriptions" redirect>
              <Home />
            </LicenceGate>
          }
        />
        <Route path="/add" element={<Inscriptions><SaisieOuverte><RegistrationForm /></SaisieOuverte></Inscriptions>} />
        <Route path="/edit/:id" element={<Inscriptions><SaisieOuverte><RegistrationForm /></SaisieOuverte></Inscriptions>} />
        <Route path="/registrations" element={<Inscriptions><RegistrationList /></Inscriptions>} />
        <Route path="/activities" element={<Inscriptions><Activities /></Inscriptions>} />
        <Route path="/activities/:id/stats" element={<Inscriptions><ActivityStats /></Inscriptions>} />
        <Route path="/audit" element={<Audit />} />
        <Route path="/receipts" element={<ReceiptSettings />} />
        <Route path="/receipts/verify" element={<ReceiptVerify />} />
        <Route path="/imports/review" element={<Inscriptions><ImportReview /></Inscriptions>} />
        <Route path="/caisse" element={<Billetterie><Caisse /></Billetterie>} />
        <Route path="/cloture" element={<Billetterie><Cloture /></Billetterie>} />
        <Route path="/soirees" element={<Billetterie><Soirees /></Billetterie>} />
        <Route path="/soirees/:id/tickets" element={<Billetterie><SoireeTickets /></Billetterie>} />
      </Routes>
    </ErrorBoundary>
  );
}

function AppShell() {
  const { lock } = useAuth();
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [recoveryCodeOpen, setRecoveryCodeOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [version, setVersion] = useState<string>('');

  useEffect(() => {
    getVersion()
      .then(setVersion)
      .catch(() => setVersion(''));
  }, []);

  return (
    <Router>
      <UpdateChecker>
        <GlobalShortcuts />
        <div className="h-full flex">
          {/* Mobile overlay */}
          {sidebarOpen && (
            <div
              className="fixed inset-0 z-40 bg-black/40 lg:hidden"
              onClick={() => setSidebarOpen(false)}
            />
          )}

          {/* Sidebar */}
          <aside className={`on-dark
            fixed inset-y-0 left-0 z-50 w-52 bg-brand-900 flex flex-col border-r border-white/10
            transform transition-transform duration-200 ease-out
            lg:relative lg:translate-x-0 lg:z-auto
            ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
          `}>
            {/* App title */}
            <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between">
              {/* D24 : logo complet en version sombre (texte blanc, coche verte), environ 28 px. */}
              <img src={actioLogoDark} alt="Actio" className="h-7 w-auto" />
              <button
                onClick={() => setSidebarOpen(false)}
                className="lg:hidden text-slate-300 hover:text-white"
                aria-label="Fermer le menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Navigation : bascule entre les deux espaces, puis les entrées de l'espace courant */}
            <WorkspaceNav onNavigate={() => setSidebarOpen(false)} />

            {/* Account actions */}
            <div className="border-t border-white/10 px-2 py-2 space-y-0.5">
              <button onClick={() => setChangePasswordOpen(true)} className={accountActionClass}>
                <KeyRound className="h-4 w-4" />
                Mot de passe
              </button>
              <button onClick={() => setRecoveryCodeOpen(true)} className={accountActionClass}>
                <LifeBuoy className="h-4 w-4" />
                Code de récupération
              </button>
              <button onClick={() => setPreferencesOpen(true)} className={accountActionClass}>
                <Settings className="h-4 w-4" />
                Préférences
              </button>
              <button onClick={lock} className={accountActionClass}>
                <Lock className="h-4 w-4" />
                Verrouiller
              </button>
            </div>

            {/* Version footer */}
            <div className="px-4 py-3 border-t border-white/10">
              <p className="text-xs text-slate-400">
                Actio{version ? ` v${version}` : ''}
              </p>
              <LicenceFooter />
            </div>
          </aside>

          {/* Main content */}
          <main className="flex-1 overflow-auto bg-surface-app flex flex-col min-w-0">
            {/* Mobile top bar */}
            <div className="lg:hidden flex items-center gap-3 px-4 py-3 short:py-2 border-b border-surface-line-soft bg-surface">
              <button
                onClick={() => setSidebarOpen(true)}
                className="p-1 -ml-1 text-ink-muted hover:text-ink"
                aria-label="Ouvrir le menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <img src={actioLogo} alt="Actio" className="h-6 w-auto" />
            </div>

            <PageHeader />
            <LectureSeule />

            <div className="flex-1 overflow-auto">
              <RoutesWithBoundary />
            </div>
          </main>
        </div>

        <ChangePasswordModal
          open={changePasswordOpen}
          onClose={() => setChangePasswordOpen(false)}
        />

        <RecoveryCodeModal
          open={recoveryCodeOpen}
          onClose={() => setRecoveryCodeOpen(false)}
        />

        <PreferencesModal
          open={preferencesOpen}
          onClose={() => setPreferencesOpen(false)}
        />

      </UpdateChecker>
    </Router>
  );
}

function App() {
  return (
    <AuthGate>
      <LicenceProvider>
        <ReceiptPrintProvider>
          <AppShell />
        </ReceiptPrintProvider>
      </LicenceProvider>
    </AuthGate>
  );
}

export default App;
