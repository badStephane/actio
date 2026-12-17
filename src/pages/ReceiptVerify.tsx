import React, { useState } from 'react';
import { ScanLine } from 'lucide-react';
import ReceiptTabs from '../components/ReceiptTabs';
import ReceiptVerifyResult from '../components/ReceiptVerifyResult';
import SaleVerifyResult from '../components/SaleVerifyResult';
import { errorMessage } from '../components/uiFormat';
import { VerificationResult, verifyReceipt } from '../utils/receiptVerifyStore';
import { parseSaleQuery } from '../utils/saleVerification';
import { SaleVerificationResult, verifySale } from '../utils/saleVerifyStore';

/**
 * Deux papiers circulent, et une seule douchette les scanne : le reçu d'une inscription
 * (`ACTIO:<n°>:<id>`) et le ticket d'une soirée (`ACTIO:V:<poste>-<n°>:<id>`, D58). C'est la
 * saisie qui tranche, pas un réglage : à l'entrée, personne ne choisit un mode avant de scanner.
 */
type PresentedResult =
  | { kind: 'receipt'; value: VerificationResult }
  | { kind: 'sale'; value: SaleVerificationResult };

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
  const [result, setResult] = useState<PresentedResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (query.trim().length === 0) return;
    setIsSearching(true);
    setError(null);
    try {
      // Un ticket de soirée se reconnaît à sa saisie ; tout le reste part au lecteur de reçus,
      // qui sait dire « illisible » dans les mots du guichet d'inscription.
      setResult(
        parseSaleQuery(query) !== null
          ? { kind: 'sale', value: await verifySale(query) }
          : { kind: 'receipt', value: await verifyReceipt(query) }
      );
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
            Vérifier un reçu ou un ticket présenté
          </h2>
          <p className="text-xs text-ink-muted mt-1">
            Le reçu comme le ticket de soirée sont des pièces de paiement, pas des droits d’entrée :
            cet écran dit ce qui a été encaissé, pas qui peut entrer.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2">
          <div className="grow min-w-56">
            <label htmlFor="receipt-query" className="block text-sm mb-1">
              Numéro du reçu (0012), numéro du ticket (E1-0042), ou QR scanné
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

        {result?.kind === 'receipt' && <ReceiptVerifyResult result={result.value} />}
        {result?.kind === 'sale' && <SaleVerifyResult result={result.value} />}
      </div>
    </div>
  );
}
