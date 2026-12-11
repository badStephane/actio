import React, { useState } from 'react';
import { ScanLine } from 'lucide-react';
import ReceiptTabs from '../components/ReceiptTabs';
import ReceiptVerifyResult from '../components/ReceiptVerifyResult';
import { errorMessage } from '../components/uiFormat';
import { VerificationResult, verifyReceipt } from '../utils/receiptVerifyStore';

/**
 * « Ce reçu est-il bien le nôtre, et dit-il encore la vérité ? »
 *
 * Deux saisies pour une seule action : l'opérateur tape le numéro imprimé en clair, ou une
 * douchette colle le contenu du QR et valide. Le champ accepte donc les deux sans réglage,
 * et c'est le store qui tranche ce qui est lisible — l'écran ne devine rien.
 *
 * Vérifier ne modifie RIEN : aucune écriture, aucune ligne d'historique.
 */
export default function ReceiptVerify() {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (query.trim().length === 0) return;
    setIsSearching(true);
    setError(null);
    try {
      setResult(await verifyReceipt(query));
    } catch (err: unknown) {
      setResult(null);
      setError(errorMessage(err, 'Vérification impossible : la base n’a pas répondu.'));
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="page short:py-3">
      <ReceiptTabs />

      <div className="max-w-2xl space-y-4">
        <div>
          <h2 className="title-4 flex items-center gap-2">
            <ScanLine className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            Vérifier un reçu présenté
          </h2>
          <p className="text-xs text-ink-muted mt-1">
            Le reçu est une pièce de paiement, pas un droit d’entrée : cet écran dit ce qui a été
            encaissé, pas qui peut entrer.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2">
          <div className="grow min-w-56">
            <label htmlFor="receipt-query" className="block text-sm mb-1">
              Numéro du reçu, ou QR scanné
            </label>
            <input
              id="receipt-query"
              type="text"
              className="input w-full"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="0012"
              autoComplete="off"
              spellCheck={false}
              disabled={isSearching}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={isSearching || query.trim().length === 0}>
            Vérifier
          </button>
        </form>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}

        {result && <ReceiptVerifyResult result={result} />}
      </div>
    </div>
  );
}
