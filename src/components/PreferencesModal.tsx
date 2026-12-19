import React, {useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Settings, X, Clock, ListChecks, SunMoon, Printer } from 'lucide-react';
import { useAuth } from './authContext';
import { ThemePreference, getThemePreference, setThemePreference } from '../utils/theme';
import ContactBookSection from './ContactBookSection';
import BackupsSection from './BackupsSection';
import EntryTimingSection from './EntryTimingSection';
import UpdateCheckSection from './UpdateCheckSection';
import LicenceSection from './LicenceSection';

interface PreferencesModalProps {
  open: boolean;
  onClose: () => void;
}

const AUTO_LOCK_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Jamais' },
  { value: 5, label: '5 minutes' },
  { value: 10, label: '10 minutes' },
  { value: 30, label: '30 minutes' },
  { value: 60, label: '1 heure' },
];

const PreferencesModal: React.FC<PreferencesModalProps> = ({ open, onClose }) => {
  const { autoLockMinutes, setAutoLockMinutes } = useAuth();
  const [themePref, setThemePref] = useState<ThemePreference>(getThemePreference);
  const navigate = useNavigate();

  const openImportReview = () => {
    onClose();
    navigate('/imports/review');
  };

  const openReceiptSettings = () => {
    onClose();
    navigate('/receipts');
  };

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      // Une confirmation ouverte par-dessus (restauration, effacement) gère son propre Échap.
      const activeDialog = document.activeElement?.closest('[role="dialog"]');
      if (activeDialog && activeDialog.getAttribute('aria-labelledby') !== 'preferences-title') return;
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="preferences-title"
    >
      <div
        className="panel shadow-modal max-w-lg w-full mx-4 overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between px-4 py-3 border-b border-surface-line-soft">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-accent" aria-hidden="true" />
            <h3 id="preferences-title" className="title-3">
              Préférences
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-ink-muted hover:text-ink-soft transition-colors"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-5 overflow-auto">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Clock className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <label htmlFor="auto-lock" className="text-xs font-medium text-ink-soft">
                Verrouillage automatique
              </label>
            </div>
            <p className="text-xs text-ink-muted mb-2">
              Verrouille l'écran après une période d'inactivité ; une saisie en cours est conservée.
              Le verrouillage protège l'écran, pas le fichier de données : activez aussi le
              chiffrement du disque (BitLocker, FileVault).
            </p>
            <select
              id="auto-lock"
              value={autoLockMinutes}
              onChange={(e) => setAutoLockMinutes(parseInt(e.target.value, 10))}
              className="input-field"
            >
              {AUTO_LOCK_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          <div className="border-t border-surface-line-soft pt-4">
            <div className="flex items-center gap-2 mb-1">
              <SunMoon className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <label htmlFor="theme-preference" className="text-xs font-medium text-ink-soft">
                Apparence
              </label>
            </div>
            <p className="text-xs text-ink-muted mb-2">
              « Système » suit le réglage de l'ordinateur. Le clair reste le mieux lisible en plein jour.
            </p>
            <select
              id="theme-preference"
              value={themePref}
              onChange={(e) => {
                const next = e.target.value as ThemePreference;
                setThemePref(next);
                setThemePreference(next);
              }}
              className="input-field"
            >
              <option value="system">Système</option>
              <option value="light">Clair</option>
              <option value="dark">Sombre</option>
            </select>
          </div>

          <div className="border-t border-surface-line-soft pt-4">
            <div className="flex items-center gap-2 mb-1">
              <ListChecks className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <h4 className="title-4">Contrôle des imports</h4>
            </div>
            <p className="text-xs text-ink-muted mb-2">
              Vérifie les inscriptions importées depuis Excel dont le montant ou la date a pu être mal lu.
            </p>
            <button type="button" onClick={openImportReview} className="btn btn-default">
              Ouvrir le contrôle des imports
            </button>
          </div>

          <div className="border-t border-surface-line-soft pt-4">
            <div className="flex items-center gap-2 mb-1">
              <Printer className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <h4 className="title-4">Reçu de paiement</h4>
            </div>
            <p className="text-xs text-ink-muted mb-2">
              En-tête, logo, largeur du rouleau et champs imprimés, avec aperçu à la taille réelle.
            </p>
            <button type="button" onClick={openReceiptSettings} className="btn btn-default">
              Ouvrir les réglages du reçu
            </button>
          </div>

          <BackupsSection />
          <ContactBookSection />
          <EntryTimingSection />
          <UpdateCheckSection />
          <LicenceSection />
        </div>

        <div className="flex justify-end px-4 py-3 bg-surface-subtle border-t border-surface-line-soft">
          <button onClick={onClose} className="btn btn-default">
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};

export default PreferencesModal;
