import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Store, Ticket } from 'lucide-react';
import { Activity, TicketType } from '../types';
import { getActivities } from '../utils/activities';
import { getTicketTypes } from '../utils/ticketTypes';
import { CashPost, loadCashPost } from '../utils/cashPost';
import {
  addTicket,
  Cart,
  EMPTY_CART,
  removeTicket,
  setQuantity,
} from '../utils/cart';
import { createSale, listSales, PaymentType, Sale, voidSale } from '../utils/sales';
import { formatSaleNumber } from '../utils/saleSnapshot';
import CartPanel from '../components/CartPanel';
import CashPostModal from '../components/CashPostModal';
import LoadError from '../components/LoadError';
import SalesStrip from '../components/SalesStrip';
import TicketPad from '../components/TicketPad';
import Toast from '../components/Toast';
import VoidSaleModal from '../components/VoidSaleModal';
import { useReceiptPrint } from '../components/receiptPrintContext';
import { useToast } from '../components/useToast';
import { errorMessage } from '../components/uiFormat';

/** Dernières ventes affichées sous la caisse : de quoi rattraper une erreur, pas un journal. */
const RECENT_SALES = 8;

/**
 * La caisse : la soirée, la grille de catégories, le panier, l'encaissement.
 *
 * L'ordre des gestes suit celui de l'entrée : on appuie sur les catégories pendant que le client
 * parle, on annonce le total, on encaisse, le ticket sort. Rien n'est écrit avant « Encaisser » ;
 * tout l'est au moment où l'argent est reçu, impression comprise ou non.
 *
 * Si l'impression échoue, la vente RESTE : l'argent a été pris. Le ticket se réimprime depuis les
 * dernières ventes, et il portera DUPLICATA — c'est voulu, un deuxième papier n'est jamais un
 * original.
 */
const Caisse: React.FC = () => {
  const [post, setPost] = useState<CashPost | null>(null);
  const [soirees, setSoirees] = useState<Activity[]>([]);
  const [soireeId, setSoireeId] = useState('');
  const [ticketTypes, setTicketTypes] = useState<TicketType[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [paymentType, setPaymentType] = useState<PaymentType>('cash');
  const [given, setGiven] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [postModalOpen, setPostModalOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<Sale | null>(null);
  const { toast, showToast, closeToast } = useToast();
  const { printSale, isPrinting } = useReceiptPrint();

  const soiree = soirees.find((s) => s.id === soireeId) ?? null;

  const loadBase = useCallback(async () => {
    setLoadError(false);
    try {
      const [loadedPost, list] = await Promise.all([loadCashPost(), getActivities(false, 'billetterie')]);
      setPost(loadedPost);
      setSoirees(list);
      // La soirée du jour d'abord : c'est celle qu'on ouvre à 20 h, les autres sont du décor.
      setSoireeId((current) => (list.some((s) => s.id === current) ? current : (list[0]?.id ?? '')));
    } catch {
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadSoiree = useCallback(async (id: string) => {
    if (!id) {
      setTicketTypes([]);
      setSales([]);
      return;
    }
    const [types, recent] = await Promise.all([getTicketTypes(id), listSales(id, RECENT_SALES)]);
    setTicketTypes(types);
    setSales(recent);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement asynchrone au montage
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- rechargement quand la soirée change
    void loadSoiree(soireeId).catch(() => setLoadError(true));
  }, [soireeId, loadSoiree]);

  const quantities = Object.fromEntries(cart.map((line) => [line.ticketTypeId, line.quantity]));
  const working = busy || isPrinting;

  const handleCheckout = async () => {
    if (!soiree || !post) return;
    setBusy(true);
    let sale: Sale;
    try {
      sale = await createSale({ activity: soiree, post, cart, paymentType });
    } catch (error) {
      showToast('error', errorMessage(error, "Erreur lors de l'encaissement."));
      setBusy(false);
      return;
    }

    // La vente est écrite : à partir d'ici, plus rien ne doit la faire disparaître de l'écran.
    setCart(EMPTY_CART);
    setGiven('');
    const number = formatSaleNumber(sale.postCode, sale.number);
    try {
      await printSale(sale);
      showToast('success', `Vente ${number} encaissée et imprimée.`);
    } catch (error) {
      showToast(
        'error',
        `Vente ${number} encaissée, mais l'impression a échoué : ${errorMessage(error, 'imprimante indisponible')}. Réimprimez depuis les dernières ventes.`
      );
    } finally {
      setBusy(false);
      await loadSoiree(soireeId);
    }
  };

  const handleReprint = async (sale: Sale) => {
    setBusy(true);
    try {
      await printSale(sale);
      showToast('success', `Duplicata du ticket ${formatSaleNumber(sale.postCode, sale.number)} imprimé.`);
      await loadSoiree(soireeId);
    } catch (error) {
      showToast('error', errorMessage(error, "Erreur lors de l'impression."));
    } finally {
      setBusy(false);
    }
  };

  const handleVoid = async (sale: Sale, reason: string) => {
    await voidSale(sale, reason);
    setVoidTarget(null);
    showToast('success', `Vente ${formatSaleNumber(sale.postCode, sale.number)} annulée.`);
    await loadSoiree(soireeId);
  };

  if (isLoading) {
    return (
      <div className="page">
        <div className="space-y-2" aria-hidden="true">
          <div className="panel h-10 animate-pulse" />
          <div className="panel h-48 animate-pulse" />
        </div>
      </div>
    );
  }

  if (loadError) {
    return <LoadError message="Impossible d'ouvrir la caisse." onRetry={() => void loadBase()} />;
  }

  // Sans poste réglé, aucune vente ne peut être numérotée : c'est la toute première chose à faire.
  if (!post) {
    return (
      <div className="page">
        <CashPostModal
          open
          post={null}
          onClose={() => {}}
          onSaved={(saved) => {
            setPost(saved);
            showToast('success', `Poste ${saved.code} enregistré.`);
          }}
        />
      </div>
    );
  }

  if (soirees.length === 0) {
    return (
      <div className="page">
        <div className="panel p-8 text-center text-ink-muted">
          <Ticket className="h-8 w-8 mx-auto mb-2 opacity-50" aria-hidden="true" />
          <p className="text-sm">Aucune soirée active.</p>
          <Link to="/soirees" className="btn btn-primary mt-3">
            Créer une soirée
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <label htmlFor="caisse-soiree" className="sr-only">
          Soirée encaissée
        </label>
        <select
          id="caisse-soiree"
          value={soireeId}
          onChange={(e) => {
            setSoireeId(e.target.value);
            // Changer de soirée vide le panier : on n'encaisse pas des VIP d'hier sur la nuit de demain.
            setCart(EMPTY_CART);
            setGiven('');
          }}
          className="input-field w-auto min-w-48"
          disabled={working}
        >
          {soirees.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setPostModalOpen(true)}
          className="btn btn-default btn-sm ml-auto"
          disabled={working}
        >
          <Store className="h-3.5 w-3.5" aria-hidden="true" />
          Poste {post.code}
          {post.label ? ` · ${post.label}` : ''}
        </button>
      </div>

      {ticketTypes.length === 0 ? (
        <div className="panel p-8 text-center text-ink-muted">
          <p className="text-sm">Cette soirée n'a aucune catégorie en vente.</p>
          <Link to={`/soirees/${soireeId}/tickets`} className="btn btn-primary mt-3">
            Régler les catégories
          </Link>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[1fr_20rem] items-start">
          <TicketPad
            ticketTypes={ticketTypes}
            quantities={quantities}
            onAdd={(type) => setCart((c) => addTicket(c, type))}
            disabled={working}
          />

          <CartPanel
            cart={cart}
            paymentType={paymentType}
            given={given}
            busy={working}
            onIncrement={(id) => {
              const line = cart.find((l) => l.ticketTypeId === id);
              if (line) setCart(setQuantity(cart, id, line.quantity + 1));
            }}
            onDecrement={(id) => {
              const line = cart.find((l) => l.ticketTypeId === id);
              if (line) setCart(setQuantity(cart, id, line.quantity - 1));
            }}
            onRemove={(id) => setCart(removeTicket(cart, id))}
            onPaymentTypeChange={setPaymentType}
            onGivenChange={setGiven}
            onClear={() => {
              setCart(EMPTY_CART);
              setGiven('');
            }}
            onCheckout={() => void handleCheckout()}
          />
        </div>
      )}

      <section className="mt-4">
        <h2 className="title-4 mb-2">Dernières ventes</h2>
        <SalesStrip
          sales={sales}
          busy={working}
          onReprint={(sale) => void handleReprint(sale)}
          onVoid={setVoidTarget}
        />
      </section>

      <CashPostModal
        open={postModalOpen}
        post={post}
        onClose={() => setPostModalOpen(false)}
        onSaved={(saved) => {
          setPost(saved);
          setPostModalOpen(false);
          showToast('success', `Poste ${saved.code} enregistré.`);
        }}
      />

      <VoidSaleModal sale={voidTarget} onClose={() => setVoidTarget(null)} onConfirm={handleVoid} />

      <Toast open={toast.open} variant={toast.variant} message={toast.message} onClose={closeToast} />
    </div>
  );
};

export default Caisse;
