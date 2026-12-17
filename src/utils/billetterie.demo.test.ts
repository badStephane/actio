/**
 * Billetterie en MODE DÉMO : aucune base, tout en mémoire.
 *
 * La démo en ligne (Vercel, `VITE_DEMO_MODE=true`) tourne sur le même code que l'application
 * desktop, sans SQLite. Chaque magasin porte donc une branche `DEMO_MODE`, et une branche non
 * testée est une page blanche en production : ces tests sont la seule chose qui la tient.
 *
 * `vi.stubEnv` doit précéder les imports, car `DEMO_MODE` est figé au chargement des modules —
 * d'où les imports dynamiques.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubEnv('VITE_DEMO_MODE', 'true');

const { DEMO_MODE, demoSales, demoSoiree, demoTicketTypes } = await import('./demo');
const { addTicketType, archiveTicketType, deleteTicketType, getTicketTypes, unarchiveTicketType, updateTicketType } =
  await import('./ticketTypes');
const { loadCashPost, saveCashPost } = await import('./cashPost');
const { addTicket, EMPTY_CART, setQuantity } = await import('./cart');
const { createSale, getSaleById, getSaleByNumber, isDuplicateSaleCopy, isSaleVoided, listSales, markSalePrinted, voidSale } =
  await import('./sales');

const POST = { code: 'E1', label: 'Koffi' };

/** Les tableaux de démo sont des modules partagés : chaque test repart d'un état connu. */
beforeEach(() => {
  demoSales.length = 0;
});

describe('mode démo', () => {
  it('est bien actif, sinon les tests ci-dessous ne prouveraient rien', () => {
    expect(DEMO_MODE).toBe(true);
  });

  it('sert une soirée et ses catégories sans toucher à une base', async () => {
    const types = await getTicketTypes(demoSoiree.id);
    expect(types.map((t) => t.label)).toEqual(['VIP', 'Ordinaire', 'Sacré']);
    expect(demoSoiree.kind).toBe('billetterie');
  });

  it('sert un poste déjà réglé : la démo doit pouvoir encaisser', async () => {
    expect(await loadCashPost()).not.toBeNull();
    expect(await saveCashPost({ code: 'e9', label: 'Démo' })).toEqual({ code: 'E9', label: 'Démo' });
    expect(await loadCashPost()).toEqual({ code: 'E9', label: 'Démo' });
  });

  it('encaisse, numérote, annule et réimprime en mémoire', async () => {
    const [vip, ord] = await getTicketTypes(demoSoiree.id);
    const cart = setQuantity(addTicket(addTicket(EMPTY_CART, vip), ord), vip.id, 2);

    const sale = await createSale({ activity: demoSoiree, post: POST, cart, paymentType: 'cash' });
    expect([sale.number, sale.total]).toEqual([1, 22_000]);
    expect(await getSaleById(sale.id)).toEqual(sale);
    expect(await getSaleByNumber(1)).toEqual(sale);
    expect(isSaleVoided(sale)).toBe(false);
    expect(isDuplicateSaleCopy(sale)).toBe(false);

    const second = await createSale({
      activity: demoSoiree,
      post: POST,
      cart: addTicket(EMPTY_CART, ord),
      paymentType: 'orange_money',
    });
    expect(second.number).toBe(2);
    expect((await listSales(demoSoiree.id)).map((s) => s.number)).toEqual([2, 1]);

    const printed = await markSalePrinted(sale);
    expect(printed.printCount).toBe(1);
    expect(isDuplicateSaleCopy(printed)).toBe(true);
    expect((await getSaleById(sale.id))?.printCount).toBe(1);

    const voided = await voidSale(printed, 'erreur de frappe');
    expect(isSaleVoided(voided)).toBe(true);
    expect((await getSaleById(sale.id))?.voidReason).toBe('erreur de frappe');
    expect(await listSales(demoSoiree.id)).toHaveLength(2); // annulée, mais toujours là
  });

  it('refuse une activité qui n\'est pas une soirée, même en démo', async () => {
    const [vip] = await getTicketTypes(demoSoiree.id);
    await expect(
      createSale({
        activity: { ...demoSoiree, kind: 'inscription' },
        post: POST,
        cart: addTicket(EMPTY_CART, vip),
        paymentType: 'cash',
      })
    ).rejects.toThrow(/n'est pas une soirée/i);
  });

  it('ajoute, modifie, archive, réactive et supprime une catégorie en mémoire', async () => {
    const before = demoTicketTypes.length;
    const created = await addTicketType({
      activityId: demoSoiree.id,
      label: 'Carré or',
      unitPrice: 25_000,
      color: '#f59e0b',
    });
    expect(created.sortOrder).toBe(before);

    const updated = await updateTicketType({ ...created, unitPrice: 30_000, receivedQty: 10 });
    expect([updated.unitPrice, updated.receivedQty]).toEqual([30_000, 10]);

    await archiveTicketType(updated);
    expect((await getTicketTypes(demoSoiree.id)).some((t) => t.id === created.id)).toBe(false);
    await unarchiveTicketType(updated);
    expect((await getTicketTypes(demoSoiree.id)).some((t) => t.id === created.id)).toBe(true);

    await deleteTicketType(updated);
    expect(demoTicketTypes).toHaveLength(before);
  });
});
