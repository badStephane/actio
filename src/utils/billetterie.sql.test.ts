/**
 * Billetterie (lot A) : les magasins contre le VRAI schéma, migration 15 comprise.
 *
 * Même harnais que `dataLayer.sql.test.ts` : les migrations sont lues dans le code Rust et
 * appliquées à une base en mémoire, avec `foreign_keys = ON`. Les invariants testés ici sont
 * ceux que le schéma tient (numéro unique, immuabilité, RESTRICT) — pas une imitation.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAdapter, openMigratedDb, SqliteDb } from './sqlHarness';

const state = vi.hoisted(() => ({ db: null as unknown }));

vi.mock('./db', () => ({ getDb: () => Promise.resolve(state.db) }));

import { Activity, TicketType } from '../types';
import { addActivity, getActivities } from './activities';
import { addTicketType, archiveTicketType, deleteTicketType, getTicketTypes, updateTicketType } from './ticketTypes';
import { loadCashPost, normalizePostCode, saveCashPost } from './cashPost';
import { addTicket, EMPTY_CART, setQuantity } from './cart';
import { createSale, getSaleByNumber, listSales, markSalePrinted, voidSale } from './sales';
import { getAuditEvents } from './audit';
import { buildClosureSheet, parseClosureSheet } from './closureFile';
import { summarizeSales } from './closure';
import { deleteImportedClosure, getImportedClosures, saveImportedClosure } from './importedClosures';
import { buildSoireeSheet } from './soireeFile';
import { applySoireeSheet } from './soireeSync';
import { listAllSales } from './sales';

let raw: SqliteDb;

const rows = <T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[] =>
  raw.prepare(sql).all(...params) as T[];

beforeEach(() => {
  raw = openMigratedDb();
  state.db = createAdapter(() => raw);
});
afterEach(() => raw.close());

const POST = { code: 'E1', label: 'Koffi' };

const makeSoiree = (): Promise<Activity> =>
  addActivity({ name: 'Nouvel An', color: '#ec4899', kind: 'billetterie', eventDate: '2026-12-31' });

const makeTypes = async (soiree: Activity): Promise<TicketType[]> => [
  await addTicketType({ activityId: soiree.id, label: 'VIP', unitPrice: 10_000, color: '#8b5cf6', receivedQty: 50 }),
  await addTicketType({ activityId: soiree.id, label: 'Ordinaire', unitPrice: 2_000, color: '#2563B8' }),
];

describe('la soirée est une activité', () => {
  it('se crée avec sa sorte et se relit telle quelle', async () => {
    const soiree = await makeSoiree();
    expect(soiree.kind).toBe('billetterie');
    expect(rows('SELECT kind FROM activities WHERE id = ?1', soiree.id)).toEqual([{ kind: 'billetterie' }]);
  });

  it('les activités existantes restent des inscriptions', () => {
    expect(rows('SELECT DISTINCT kind FROM activities')).toEqual([{ kind: 'inscription' }]);
  });

  it('chaque guichet ne voit que sa sorte', async () => {
    const soiree = await makeSoiree();
    await addActivity({ name: 'Cours de couture', color: '#000000', kind: 'inscription' });
    expect((await getActivities(false, 'billetterie')).map((a) => a.id)).toEqual([soiree.id]);
    expect((await getActivities(false, 'inscription')).map((a) => a.name).sort()).toEqual([
      'Cours de couture',
      'Inscriptions générales',
    ]);
    expect(await getActivities()).toHaveLength(3);
  });
});

describe('catégories de tickets', () => {
  it("se rangent dans l'ordre de saisie", async () => {
    const soiree = await makeSoiree();
    await makeTypes(soiree);
    const types = await getTicketTypes(soiree.id);
    expect(types.map((t) => [t.label, t.sortOrder, t.unitPrice])).toEqual([
      ['VIP', 0, 10_000],
      ['Ordinaire', 1, 2_000],
    ]);
    expect(types[0].receivedQty).toBe(50);
    expect(types[1].receivedQty).toBeUndefined();
  });

  it('refuse ce qui ne se rattrape pas, et élague ce qui se rattrape', async () => {
    const soiree = await makeSoiree();
    const base = { activityId: soiree.id, color: '#000000' };
    await expect(addTicketType({ ...base, label: '   ', unitPrice: 1_000 })).rejects.toThrow(/libellé/i);
    await expect(addTicketType({ ...base, label: 'X', unitPrice: 1_500.5 })).rejects.toThrow(/prix/i);
    await expect(addTicketType({ ...base, label: 'X', unitPrice: -1 })).rejects.toThrow(/prix/i);
    await expect(
      addTicketType({ ...base, label: 'X', unitPrice: 1_000, receivedQty: -5 })
    ).rejects.toThrow(/reçue/i);

    const trimmed = await addTicketType({ ...base, label: '  Tribune  ', unitPrice: 0 });
    expect(trimmed.label).toBe('Tribune'); // gratuit = invitation, et les espaces s'élaguent
  });

  it('change de prix sans toucher aux ventes déjà encaissées', async () => {
    const soiree = await makeSoiree();
    const [vip] = await makeTypes(soiree);
    await saveCashPost(POST);
    const sale = await createSale({
      activity: soiree,
      post: POST,
      cart: addTicket(EMPTY_CART, vip),
      paymentType: 'cash',
    });

    await updateTicketType({ ...vip, unitPrice: 12_000 });

    const stored = await getSaleByNumber(sale.number);
    expect(stored?.snapshot.lines[0].unitPrice).toBe(10_000);
    expect(stored?.total).toBe(10_000);
  });

  it("s'archive (et se réactive) plutôt que de disparaître avec ses souches", async () => {
    const soiree = await makeSoiree();
    const [vip] = await makeTypes(soiree);
    await archiveTicketType(vip);
    expect((await getTicketTypes(soiree.id)).map((t) => t.label)).toEqual(['Ordinaire']);
    expect((await getTicketTypes(soiree.id, true)).map((t) => t.label)).toEqual(['VIP', 'Ordinaire']);
  });

  it('se supprime tant que rien ne la vise', async () => {
    const soiree = await makeSoiree();
    const [vip] = await makeTypes(soiree);
    await deleteTicketType(vip);
    expect((await getTicketTypes(soiree.id, true)).map((t) => t.label)).toEqual(['Ordinaire']);
  });
});

describe('poste de caisse', () => {
  it("n'existe pas tant qu'il n'est pas réglé", async () => {
    expect(await loadCashPost()).toBeNull();
  });

  it('normalise le code plutôt que de refuser une saisie humaine', () => {
    expect(normalizePostCode(' poste 2 ')).toBe('POSTE-2');
    expect(normalizePostCode('entrée_a')).toBe('ENTRE-A');
    expect(normalizePostCode('P1')).toBe('P1');
  });

  it('refuse un code vide et enregistre un code valide', async () => {
    await expect(saveCashPost({ code: '!!!', label: '' })).rejects.toThrow(/code de poste/i);
    expect(await saveCashPost({ code: 'e1', label: '  Koffi  ' })).toEqual({ code: 'E1', label: 'Koffi' });
    expect(await loadCashPost()).toEqual({ code: 'E1', label: 'Koffi' });
  });

  it('change de code sans renuméroter les ventes déjà faites', async () => {
    const soiree = await makeSoiree();
    const [vip] = await makeTypes(soiree);
    await saveCashPost(POST);
    const sale = await createSale({
      activity: soiree,
      post: POST,
      cart: addTicket(EMPTY_CART, vip),
      paymentType: 'cash',
    });
    await saveCashPost({ code: 'E2', label: 'Awa' });
    expect((await getSaleByNumber(sale.number))?.postCode).toBe('E1');
  });
});

describe('encaisser', () => {
  const sell = async () => {
    const soiree = await makeSoiree();
    const [vip, ord] = await makeTypes(soiree);
    await saveCashPost(POST);
    const cart = setQuantity(addTicket(addTicket(EMPTY_CART, vip), ord), vip.id, 2);
    return { soiree, vip, ord, cart };
  };

  it('écrit la vente, son numéro et son instantané', async () => {
    const { soiree, cart } = await sell();
    const sale = await createSale({ activity: soiree, post: POST, cart, paymentType: 'cash' });

    expect(sale.number).toBe(1);
    expect(sale.postCode).toBe('E1');
    expect(sale.total).toBe(22_000);
    expect(sale.printCount).toBe(0);
    expect(sale.voidedAt).toBeNull();
    expect(sale.snapshot).toEqual({
      kind: 'sale',
      activityName: 'Nouvel An',
      activityDate: '2026-12-31',
      lines: [
        { ticketTypeId: expect.any(String), label: 'VIP', unitPrice: 10_000, quantity: 2 },
        { ticketTypeId: expect.any(String), label: 'Ordinaire', unitPrice: 2_000, quantity: 1 },
      ],
    });
  });

  it('numérote en série, sans trou et sans doublon', async () => {
    const { soiree, vip, cart } = await sell();
    const first = await createSale({ activity: soiree, post: POST, cart, paymentType: 'cash' });
    const second = await createSale({
      activity: soiree,
      post: POST,
      cart: addTicket(EMPTY_CART, vip),
      paymentType: 'wave',
    });
    expect([first.number, second.number]).toEqual([1, 2]);
    expect(rows('SELECT COUNT(DISTINCT number) AS n FROM sales')).toEqual([{ n: 2 }]);
  });

  it('refuse tout ce qui rendrait la clôture infalsifiable', async () => {
    const { soiree, cart } = await sell();
    const inscription = await addActivity({ name: 'Atelier', color: '#000000', kind: 'inscription' });

    await expect(
      createSale({ activity: inscription, post: POST, cart, paymentType: 'cash' })
    ).rejects.toThrow(/n'est pas une soirée/i);
    await expect(
      createSale({ activity: soiree, post: { code: '', label: '' }, cart, paymentType: 'cash' })
    ).rejects.toThrow(/poste de caisse non réglé/i);
    await expect(
      createSale({ activity: soiree, post: POST, cart: EMPTY_CART, paymentType: 'cash' })
    ).rejects.toThrow(/panier vide/i);
    expect(rows('SELECT COUNT(*) AS n FROM sales')).toEqual([{ n: 0 }]);
  });

  it('gèle la pièce : le schéma refuse de la réécrire', async () => {
    const { soiree, cart } = await sell();
    const sale = await createSale({ activity: soiree, post: POST, cart, paymentType: 'cash' });
    for (const sql of [
      `UPDATE sales SET total = 1 WHERE id = '${sale.id}'`,
      `UPDATE sales SET snapshot = '{"kind":"sale"}' WHERE id = '${sale.id}'`,
      `UPDATE sales SET payment_type = 'wave' WHERE id = '${sale.id}'`,
      `UPDATE sales SET number = 99 WHERE id = '${sale.id}'`,
    ]) {
      expect(() => raw.exec(sql)).toThrow(/SALE_IMMUTABLE/);
    }
  });

  it("empêche de supprimer une soirée qui a des ventes : elle s'archive", async () => {
    const { soiree, cart } = await sell();
    await createSale({ activity: soiree, post: POST, cart, paymentType: 'cash' });
    expect(() => raw.exec(`DELETE FROM activities WHERE id = '${soiree.id}'`)).toThrow(/FOREIGN KEY/);
  });

  it("journalise la vente sous l'entité « vente »", async () => {
    const { soiree, cart } = await sell();
    const sale = await createSale({ activity: soiree, post: POST, cart, paymentType: 'cash' });
    const [event] = (await getAuditEvents()).filter((e) => e.entityType === 'sale');
    expect(event.eventType).toBe('created');
    // \s et non une espace littérale : Intl met une espace fine insécable (U+202F) en fr-FR.
    expect(event.summary).toMatch(/^Vente n° E1-0001 · 3 ticket\(s\) · 22\s000 F$/);
    expect(event.entityId).toBe(sale.id);
  });
});

describe('annuler et réimprimer', () => {
  const sellOne = async () => {
    const soiree = await makeSoiree();
    const [vip] = await makeTypes(soiree);
    await saveCashPost(POST);
    const sale = await createSale({
      activity: soiree,
      post: POST,
      cart: addTicket(EMPTY_CART, vip),
      paymentType: 'cash',
    });
    return { soiree, sale };
  };

  it('annule avec sa raison, sans effacer la ligne', async () => {
    const { sale } = await sellOne();
    const voided = await voidSale(sale, '  double frappe  ');
    expect(voided.voidedAt).not.toBeNull();
    expect(voided.voidReason).toBe('double frappe');
    expect(rows('SELECT COUNT(*) AS n FROM sales')).toEqual([{ n: 1 }]);
    const [event] = (await getAuditEvents()).filter((e) => e.eventType === 'voided');
    expect(event.summary).toMatch(/annulée$/);
  });

  it('réannuler ne réécrit rien et ne rejournalise pas', async () => {
    const { sale } = await sellOne();
    const voided = await voidSale(sale, 'erreur');
    expect(await voidSale(voided, 'encore')).toBe(voided);
    expect((await getAuditEvents()).filter((e) => e.eventType === 'voided')).toHaveLength(1);
  });

  it('exige une raison', async () => {
    const { sale } = await sellOne();
    await expect(voidSale(sale, '   ')).rejects.toThrow(/raison/i);
  });

  it('compte les impressions : original, puis duplicata', async () => {
    const { sale } = await sellOne();
    const once = await markSalePrinted(sale);
    const twice = await markSalePrinted(once);
    expect([once.printCount, twice.printCount]).toEqual([1, 2]);
    const kinds = (await getAuditEvents()).filter((e) => e.entityType === 'sale').map((e) => e.eventType);
    expect(kinds).toContain('printed');
    expect(kinds).toContain('reprinted');
  });

  it('garde les annulations dans le bandeau de la caisse : barrées, mais présentes', async () => {
    const { soiree, sale } = await sellOne();
    await voidSale(sale, 'erreur');
    const listed = await listSales(soiree.id);
    expect(listed).toHaveLength(1);
    expect(listed[0].voidReason).toBe('erreur');
  });
});

describe("agrégation de la clôture (ce sur quoi le lot D s'appuiera)", () => {
  it('compte par catégorie depuis les instantanés gelés, annulations exclues', async () => {
    const soiree = await makeSoiree();
    const [vip, ord] = await makeTypes(soiree);
    await saveCashPost(POST);
    await createSale({
      activity: soiree,
      post: POST,
      cart: setQuantity(addTicket(addTicket(EMPTY_CART, vip), ord), vip.id, 2),
      paymentType: 'cash',
    });
    const annulee = await createSale({
      activity: soiree,
      post: POST,
      cart: addTicket(EMPTY_CART, vip),
      paymentType: 'wave',
    });
    await voidSale(annulee, 'erreur de frappe');

    const totals = rows<{ label: string; qty: number; revenue: number }>(
      `SELECT json_extract(l.value, '$.label') AS label,
              SUM(json_extract(l.value, '$.quantity')) AS qty,
              SUM(json_extract(l.value, '$.quantity') * json_extract(l.value, '$.unitPrice')) AS revenue
       FROM sales, json_each(sales.snapshot, '$.lines') AS l
       WHERE sales.voided_at IS NULL
       GROUP BY label ORDER BY label`
    );
    expect(totals).toEqual([
      { label: 'Ordinaire', qty: 1, revenue: 2_000 },
      { label: 'VIP', qty: 2, revenue: 20_000 },
    ]);
  });
});

describe('fiches échangées entre postes (lot E)', () => {
  /** Une nuit complète sur ce poste : deux ventes, dont une annulée. */
  const aNight = async () => {
    const soiree = await makeSoiree();
    const [vip, ord] = await makeTypes(soiree);
    const cart = setQuantity(addTicket(addTicket(EMPTY_CART, vip), ord), ord.id, 3);
    await createSale({ activity: soiree, post: POST, cart, paymentType: 'cash' });
    const second = await createSale({
      activity: soiree,
      post: POST,
      cart: addTicket(EMPTY_CART, vip),
      paymentType: 'wave',
    });
    await voidSale(second, 'Mauvaise catégorie');
    const sales = await listAllSales(soiree.id);
    return { soiree, types: [vip, ord], closure: summarizeSales(sales, await getTicketTypes(soiree.id, true)) };
  };

  it('range la fiche d\'un autre poste et la relit à l\'identique', async () => {
    const { soiree, closure } = await aNight();
    const sheet = buildClosureSheet(closure, soiree, { code: 'E2', label: 'Awa' }, 1_700_000_000_000);

    await saveImportedClosure(sheet, POST.code);
    const imported = await getImportedClosures(soiree.id);

    expect(imported).toHaveLength(1);
    expect(imported[0].postCode).toBe('E2');
    // Relu depuis la base, et non depuis la mémoire : c'est une pièce reçue, pas une donnée locale.
    expect(imported[0].sheet).toEqual(sheet);
  });

  it('remplace la fiche d\'un poste qui refait sa clôture', async () => {
    const { soiree, closure } = await aNight();
    const post = { code: 'E2', label: 'Awa' };
    await saveImportedClosure(buildClosureSheet(closure, soiree, post, 1), POST.code);
    const corrected = buildClosureSheet({ ...closure, total: 0, lines: [], ticketCount: 0, byPayment: { cash: 0, wave: 0, orange_money: 0 }, cashToRemit: 0, saleCount: 0 }, soiree, post, 2);
    await saveImportedClosure(corrected, POST.code);

    const imported = await getImportedClosures(soiree.id);
    // Une seule fiche par (poste, soirée) : la clé primaire fait le travail, pas un doublon.
    expect(imported).toHaveLength(1);
    expect(imported[0].sheet.total).toBe(0);
    expect(rows('SELECT COUNT(*) AS n FROM imported_closures')[0]).toEqual({ n: 1 });
  });

  it('refuse d\'importer sa propre fiche, qui doublerait la caisse', async () => {
    const { soiree, closure } = await aNight();
    const mine = buildClosureSheet(closure, soiree, POST, 1);
    await expect(saveImportedClosure(mine, POST.code)).rejects.toThrow(/ce poste/i);
    expect(rows('SELECT COUNT(*) AS n FROM imported_closures')[0]).toEqual({ n: 0 });
  });

  it('retire une fiche et journalise les deux gestes', async () => {
    const { soiree, closure } = await aNight();
    await saveImportedClosure(buildClosureSheet(closure, soiree, { code: 'E2', label: '' }, 1), POST.code);
    await deleteImportedClosure('E2', soiree.id);

    expect(await getImportedClosures(soiree.id)).toEqual([]);
    const summaries = (await getAuditEvents(50)).map((e) => e.summary);
    expect(summaries).toContain('Clôture du poste E2 importée');
    expect(summaries).toContain('Clôture importée du poste E2 retirée');
  });

  it('le schéma refuse une charge utile qui n\'est pas du JSON', async () => {
    const { soiree } = await aNight();
    expect(() =>
      rows('INSERT INTO imported_closures (post_code, activity_id, payload, imported_at) VALUES (?, ?, ?, ?)',
        'E2', soiree.id, 'pas du json', 1)
    ).toThrow();
  });

  it('applique le réglage d\'une soirée en gardant ce qui est local au poste', async () => {
    const { soiree, types } = await aNight();
    const [vip, ord] = types;
    // Ce poste a archivé une catégorie et compté ses souches : l'import ne doit toucher ni l'un ni l'autre.
    await archiveTicketType(ord);
    const sheet = buildSoireeSheet(
      { ...soiree, name: 'Nouvel An (reporté)' },
      [
        { ...vip, label: 'VIP Carré or', unitPrice: 12_000 },
        { ...ord, archivedAt: undefined },
      ]
    );

    await applySoireeSheet(sheet);

    const [renamed] = await getActivities(true, 'billetterie');
    expect(renamed.name).toBe('Nouvel An (reporté)');
    const after = await getTicketTypes(soiree.id, true);
    const updatedVip = after.find((t) => t.id === vip.id);
    const keptOrd = after.find((t) => t.id === ord.id);
    expect(updatedVip).toMatchObject({ label: 'VIP Carré or', unitPrice: 12_000, receivedQty: 50 });
    // Catégorie archivée ici : elle le reste, la fiche d'un autre poste ne la réimpose pas.
    expect(keptOrd?.archivedAt).toBeTruthy();
  });

  it('crée la soirée et ses catégories quand ce poste ne les avait pas', async () => {
    const sheet = {
      format: 'actio.soiree' as const,
      version: 1,
      activity: { id: 'soiree-venue', name: 'Gala', color: '#111111', eventDate: '2028-01-15' },
      ticketTypes: [{ id: 'type-venu', label: 'Standard', unitPrice: 5_000, color: '#222222', sortOrder: 0 }],
    };

    await applySoireeSheet(sheet);

    const soirees = await getActivities(true, 'billetterie');
    expect(soirees.map((s) => s.id)).toContain('soiree-venue');
    const types = await getTicketTypes('soiree-venue', true);
    // Les identifiants sont recopiés tels quels : c'est ce qui recolle les clôtures (R13).
    expect(types).toHaveLength(1);
    expect(types[0]).toMatchObject({ id: 'type-venu', label: 'Standard', unitPrice: 5_000, receivedQty: undefined });
  });

  it('la fiche de clôture ne porte aucune vente', async () => {
    const { soiree, closure } = await aNight();
    const sheet = buildClosureSheet(closure, soiree, POST, 1);
    const text = JSON.stringify(sheet);

    expect(parseClosureSheet(text)).toEqual(sheet);
    expect(text).not.toMatch(/snapshot|soldAt|printCount|voidReason/);
    // Les totaux, eux, sont bien ceux de la nuit : 1 vente retenue, 1 annulée.
    expect(sheet).toMatchObject({ saleCount: 1, voidedCount: 1, ticketCount: 4 });
  });
});
