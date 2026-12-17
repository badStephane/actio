# 08 - Construction : billetterie, lot A (socle de données)

Premier lot du [cadrage](./08-cadrage-billetterie.md) : la migration, les modèles purs, les
magasins, le mode démo et les tests. **Aucun écran** — rien n'est visible dans l'application à ce
stade, et c'est voulu : le socle se vérifie avant de poser une caisse dessus.

## Hypothèses

- Un poste = **un vendeur à l'entrée** (tranché par l'utilisateur) : le code du poste s'imprime
  dans chaque numéro de ticket, le libellé nomme le vendeur dans la clôture.
- Le parc est en **2.4.2** : les migrations 1 à 14 sont intouchables, la billetterie entre en 15.
- Les tickets **physiques** restent. Actio imprimera un ticket de caisse à côté (lot C).

## Réalisé (ID → fichiers)

| ID | Réalisation | Fichiers |
|---|---|---|
| A1 | Migration 15 : `activities.kind` (ADD COLUMN **avec CHECK**, vérifié en SQLite 3.54), `cash_post` (ligne unique), `ticket_types`, `sales` (+ déclencheur d'immuabilité), `imported_closures`, et troisième reconstruction d'`audit_events` (événement `voided`, entité `sale`) | `src-tauri/src/schema.rs`, `src-tauri/src/lib.rs` |
| A2 | Purge « Tout effacer » : efface ventes, catégories et clôtures importées, **conserve `cash_post`** (un code de poste est un réglage, comme la papeterie, D40) | `src-tauri/src/commands.rs` |
| A3 | Modèle pur du panier : ajout, retrait, quantité posée, plafond 999, totaux, rendu de monnaie | `src/utils/cart.ts` |
| A4 | Modèle pur de l'instantané : construction, relecture stricte, numéro `E1-0042`, charge du QR `ACTIO:V:` | `src/utils/saleSnapshot.ts` |
| A5 | Magasin des ventes : encaisser, lire par numéro, lister, **annuler**, compter les impressions | `src/utils/sales.ts` |
| A6 | Magasin des catégories : ajouter, modifier, archiver, réactiver, supprimer | `src/utils/ticketTypes.ts` |
| A7 | Identité du poste : normalisation du code, lecture, écriture | `src/utils/cashPost.ts` |
| A8 | La sorte traverse la couche données : `Activity.kind` obligatoire, filtre par sorte, sorte figée à la création | `src/types/index.ts`, `src/utils/activities.ts`, `src/components/ActivityFormModal.tsx` |
| A9 | Historique : événement `voided`, entité `sale`, libellés et pastilles de l'écran | `src/utils/audit.ts`, `src/pages/Audit.tsx` |
| A10 | Mode démo : une soirée, trois catégories, un poste réglé, et les ventes en mémoire | `src/utils/demo.ts` |
| A11 | Harnais SQL de test **partagé** (les migrations lues dans le code Rust), et son défaut qui suit la dernière migration | `src/utils/sqlHarness.ts`, `src/utils/dataLayer.sql.test.ts` |
| A12 | Tests : 22 sur le panier, 17 sur l'instantané, 24 d'intégration sur le vrai schéma, 6 en mode démo, 1 test Rust de migration sur base v9 remplie | `cart.test.ts`, `saleSnapshot.test.ts`, `billetterie.sql.test.ts`, `billetterie.demo.test.ts`, `migration_tests.rs` |

## Ce que le schéma tient, et pas l'appelant

Le test Rust de la migration 15 vérifie chaque refus plutôt que de faire confiance au code TS :
numéro de vente en double, instantané qui n'est pas du JSON, instantané qui n'est pas celui d'une
vente (`$.kind`), total décimal, mode de paiement hors catalogue, poste vide, soirée inexistante,
prix décimal, quantité reçue négative, libellé vide, code de poste en minuscules ou avec espace,
réécriture d'une pièce gelée, suppression d'une soirée qui a vendu.

Et ce qui doit passer : compter une impression, **annuler** une vente, régler le poste, journaliser
un `voided`. Une base trafiquée à la main ne doit pas pouvoir imprimer n'importe quoi.

## Décisions prises en construisant

- **D62 — pas de table de lignes de vente.** Le cadrage prévoyait `sale_lines` « pour compter sans
  ouvrir le JSON ». Vérification faite, SQLite agrège très bien l'instantané :
  `FROM sales, json_each(sales.snapshot, '$.lines')`, annulations exclues par un `WHERE`. La table
  aurait imposé deux écritures par vente — donc une vente sans ses lignes le jour où la seconde
  échoue — et deux vérités à tenir d'accord. Un test verrouille l'agrégation : c'est le contrat
  sur lequel le lot D s'appuiera.
- **D63 — `sales.activity_id` en ON DELETE RESTRICT.** Le cadrage disait SET NULL, par analogie
  avec les reçus. Deux raisons de changer : une clôture doit rester calculable, et surtout le
  SET NULL aurait déclenché le `BEFORE UPDATE` d'immuabilité (piège documenté à la migration 13),
  rendant une soirée vendue **impossible à supprimer** avec un message incompréhensible. Le
  RESTRICT dit la même chose, mais clairement : une soirée qui a vendu s'archive.

## Pièges rencontrés, et ce qu'ils ont changé

- **`ADD COLUMN` accepte un CHECK** en SQLite 3.54, contrairement à ce que supposait le cadrage, et
  les lignes existantes prennent le défaut sans être contrôlées. `activities` n'est donc PAS
  reconstruite : une table de moins à migrer sur le parc.
- **`Activity.kind` obligatoire a cassé 12 points de typage** (fixtures de tests, modale
  d'activité). C'était le bon signal : rendre la sorte facultative aurait obligé chaque lecteur à
  gérer `undefined` pour une colonne qui est `NOT NULL DEFAULT` en base.
- **Le défaut du harnais de test était figé à la migration 14** : les sept tests de la couche
  données sont tombés sur `no such column: kind`. Le défaut suit désormais la dernière migration
  lue dans le code Rust, et ne pourra plus prendre de retard.
- **Le harnais SQL existait en double** (couche données, remplissage d'adresses). Plutôt qu'une
  troisième copie, il est extrait dans `sqlHarness.ts` — pas un `*.test.ts`, donc vitest ne le
  collecte pas et l'application ne l'atteint pas.
- **`Intl.NumberFormat('fr-FR')` sépare les milliers par une espace FINE insécable** (U+202F), pas
  une espace ordinaire : une assertion littérale sur un résumé d'historique échoue sans qu'on voie
  pourquoi. Les tests comparent avec `\s`.
- **La soirée du test Rust portait des inscriptions**, et son `RESTRICT` a refusé la suppression —
  à raison. Le CASCADE des catégories se vérifie sur une soirée vierge.

## Couverture

Instructions : `cashPost.ts` 100 % · `cart.ts` 97,9 % · `sales.ts` 96,7 % · `ticketTypes.ts`
96,1 % · `saleSnapshot.ts` 94,1 %.

Avant les tests du mode démo, `sales.ts` plafonnait à 72 % et `ticketTypes.ts` à 68 % : les
branches `DEMO_MODE` de chaque magasin n'étaient jamais exercées. Ce n'est pas un trou de
statistique — c'est le chemin de la démo en ligne, où une branche non testée est une page blanche.
Reste `sales.ts` à 77,8 % de BRANCHES : ce qui manque est le repli d'un mode de paiement illisible
relu en base, et la vente introuvable juste après son écriture.

## Reste à faire (lots suivants)

- **Lot B** : écran des catégories, export / import de la fiche soirée (D55).
- **Lot C** : la caisse, le ticket imprimé, la réimpression en DUPLICATA. L'écran « Vérifier » doit
  alors apprendre à lire un QR `ACTIO:V:` (D58) — `parseReceiptQuery` ne connaît que les reçus.
- **Lot D** : clôture du poste, export Excel. L'agrégation `json_each` est déjà testée.
- **Lot E** : consolidation multi-postes via `imported_closures`, idempotente par poste (D57).

Et, avant tout tag : le **parcours de caisse au smoke Windows** (R11), qui reste bloquant.
