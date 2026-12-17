# Billetterie de soirée — construction des lots B à E

> Cadrage : [08-cadrage-billetterie.md](./08-cadrage-billetterie.md) · Socle de données :
> [08-build-billetterie-lot-a.md](./08-build-billetterie-lot-a.md)
>
> Branche `cadrage/billetterie-soiree`, PR #46. Commits : `8e5819b` (lot B), `7de2bfe` (lot C),
> `0e6de12` (lot D), `7435be6` (lot E).

Le lot A avait posé la migration 15, les modèles purs et les magasins — sans un seul écran. Les
lots B à E sont la partie qu'on voit : deux interfaces séparées, la caisse, la clôture, et la
consolidation des postes par fichier.

## Ce qui a été décidé en construisant

Quatre décisions sont nées du travail, pas du cadrage. Elles sont au registre
([decisions.md](./decisions.md)) et résumées ici.

| # | Décision | Pourquoi elle n'était pas au cadrage |
|---|---|---|
| D64 | **Deux interfaces**, pas deux sections : la barre latérale ne montre qu'un espace à la fois, une bascule en haut, le choix retenu par poste | Décision utilisateur en cours de lot B (« ce sera deux interfaces différentes »). Le cadrage prévoyait trois écrans dans un menu unique |
| D65 | La clôture est **recalculée** à chaque ouverture, et agrégée en TypeScript | Le cadrage promettait une agrégation SQL par `json_each` (vérifiée en bac à sable au lot A). En écrivant l'écran, un calcul en mémoire s'est avéré identique en mode démo, relisible comme un calcul de trésorier, et sans seconde vérité à tenir |
| D66 | Un **prix changé en cours de nuit** fait deux lignes de clôture, jamais une moyenne | Le cas n'avait pas été vu : rien n'empêche de baisser le VIP à minuit, et l'instantané gelé conserve les deux prix. Les lisser aurait rendu la caisse incomptable |
| D67 | Une fiche reçue voit ses **totaux recalculés** et refusés s'ils ne tombent pas juste ; sa propre fiche est refusée nommément | Le cadrage disait « importer des agrégats » sans dire ce qu'on fait d'un fichier retouché, ni de l'erreur la plus facile à 4 h du matin : s'importer soi-même |

## Lot B — deux interfaces (`8e5819b`)

| ID | Fait | Fichiers |
|---|---|---|
| B1 | Espace de travail persistant par poste, avec bascule | `src/utils/workspace.ts`, `src/components/WorkspaceNav.tsx` |
| B2 | Écran des soirées (archivage, suppression refusée si ventes) | `src/pages/Soirees.tsx` |
| B3 | Écran des catégories de tickets d'une soirée | `src/pages/SoireeTickets.tsx`, `TicketTypeRow.tsx`, `TicketTypeFormModal.tsx` |
| B4 | Palette de couleurs extraite et partagée | `src/components/activityColors.ts` |
| B5 | Les écrans d'inscription ne chargent plus que `kind='inscription'` | `Activities.tsx`, `Home.tsx`, `RegistrationForm.tsx` |
| B6 | Message de suppression selon la sorte (« Cette soirée a déjà des ventes ») | `src/utils/activities.ts` |

**Le choix d'espace est un état externe**, lu par `useSyncExternalStore` sur `localStorage` : pas de
copie dans le composant, donc jamais deux vérités à resynchroniser. Un lien profond vers `/caisse`
bascule l'affichage tout seul ; les écrans communs aux deux mondes (Historique, Vérifier) ne font
basculer personne — sinon un vendeur qui ouvre l'historique se retrouverait dans les inscriptions.

## Lot C — la caisse (`7de2bfe`)

| ID | Fait | Fichiers |
|---|---|---|
| C1 | Grille de gros boutons (96 px), compteur par catégorie | `src/components/TicketPad.tsx` |
| C2 | Panier, total, rendu de monnaie (espèces seules), encaissement | `src/components/CartPanel.tsx` |
| C3 | Réglage du poste, exigé avant la première vente, sans échappatoire | `src/components/CashPostModal.tsx` |
| C4 | Dernières ventes : réimpression, annulation motivée | `SalesStrip.tsx`, `VoidSaleModal.tsx` |
| C5 | Ticket imprimé, même papeterie que le reçu | `src/components/SaleTicket.tsx` |
| C6 | L'orchestrateur d'impression apprend un deuxième papier | `ReceiptPrintProvider.tsx`, `receiptPrintContext.ts` |
| C7 | « Vérifier » lit le QR `ACTIO:V:` et le numéro tapé | `saleVerification.ts`, `saleVerifyStore.ts`, `SaleVerifyResult.tsx`, `ReceiptVerify.tsx` |

**L'ordre des écritures est la décision structurante** : rien n'est écrit avant « Encaisser », tout
l'est au moment où l'argent est reçu. Si l'impression échoue ensuite, la vente RESTE et le message
renvoie vers la réimpression — l'argent a été pris, un rouleau coincé ne doit pas l'effacer. La
réimpression porte DUPLICATA, et le compteur compte la tentative, pas la feuille (aucune plateforme
ne dit si l'opérateur a annulé le dialogue : même arbitrage qu'au lot des reçus, D50).

Le ticket réutilise le gabarit du reçu (en-tête, logo, largeur 58 / 80 mm, hôte d'impression) :
l'organisation n'a qu'une papeterie, quel que soit le métier. Tout y vient de l'instantané gelé.

## Lot D — la clôture (`0e6de12`)

| ID | Fait | Fichiers |
|---|---|---|
| D1 | Agrégation pure des ventes d'un poste | `src/utils/closure.ts` |
| D2 | Écran de clôture, « à remettre » en tête | `src/pages/Cloture.tsx` |
| D3 | Classeur Excel à deux onglets (totaux, puis chaque vente) | `src/utils/closureExport.ts` |
| D4 | Lecture de toutes les ventes d'une soirée, sans limite | `src/utils/sales.ts` (`listAllSales`) |

L'écran suit l'ordre où l'on recompte à 4 h du matin : **les espèces à remettre d'abord**, en très
gros, parce que c'est le seul chiffre qu'on comptera en billets ; puis les catégories ; puis les
modes de paiement ; puis les souches. Une vente annulée ne compte jamais, et elle est chiffrée à
part : c'est elle qui explique l'écart entre le rouleau entamé et la caisse. Plus de tickets vendus
que reçus est signalé en rouge plutôt que masqué.

Le classeur a deux onglets pour que les totaux du premier se **refassent** à partir du second ;
sinon personne n'y croit. Les montants sortent en nombres, les libellés passent par `safeCell` —
une catégorie nommée « =VIP » ne doit pas devenir une formule.

## Lot E — les fiches et la consolidation (`7435be6`)

| ID | Fait | Fichiers |
|---|---|---|
| E1 | Format de la fiche de clôture, lecture stricte | `src/utils/closureFile.ts` |
| E2 | Format du réglage d'une soirée | `src/utils/soireeFile.ts` |
| E3 | Application d'un réglage reçu (identifiants recopiés) | `src/utils/soireeSync.ts` |
| E4 | Rangement des fiches reçues | `src/utils/importedClosures.ts` |
| E5 | Addition des postes, catégories fusionnées à prix égal | `src/utils/consolidation.ts`, `ConsolidationPanel.tsx` |
| E6 | Dialogues de fichier, côté Rust | `commands.rs` (`export_json_file`, `import_json_file`), `build.rs`, `capabilities/default.json` |

Deux fiches circulent sur la clé USB. Le **réglage d'une soirée** emporte les identifiants : c'est
la seule façon d'être sûr que trois entrées vendent le VIP au même prix et sous le même
identifiant, donc que les clôtures s'additionnent ligne à ligne (R13). Il ne touche ni les souches
reçues (locales au poste), ni les ventes encaissées, ni une catégorie archivée ici — un poste a pu
la retirer parce qu'il n'avait plus de tickets.

La **clôture d'un poste** ne porte que des agrégats : aucune vente, donc aucune numérotation
étrangère n'entre dans la base. Sa lecture recalcule tout (somme des lignes = total, somme des modes
= total, espèces à remettre = mode espèces) et refuse au premier écart.

La consolidation garde chaque poste **nommé et distinct** : on additionne pour compter, pas pour
masquer. Un poste qui a vendu à un autre prix apparaît sur sa propre ligne.

## Pièges rencontrés

1. **Palette extraite, littéraux figés.** `COLOR_PALETTE` en `as const` faisait inférer à
   `useState(COLOR_PALETTE[0])` le type littéral `"#2563B8"` : deux erreurs TS. Typée
   `readonly string[]`.
2. **Phrases coupées par le balisage.** Les nombres enveloppés dans un `<span className="tabular-nums">`
   au milieu d'une phrase la rendaient introuvable par les tests — et illisible d'un trait pour un
   lecteur d'écran. Les phrases de la clôture sont désormais un seul nœud de texte, la classe portée
   par la phrase entière.
3. **Garde ACL Tauri.** Deux commandes ajoutées, c'est quatre endroits à tenir : `commands.rs`,
   l'`invoke_handler` de `lib.rs`, `APP_COMMANDS` de `build.rs` (qui génère les permissions), et
   `capabilities/default.json`. Le test `src/tauriAcl.test.ts` a attrapé les deux oublis —
   exactement ce pour quoi il a été écrit.
4. **Mock partiel obligatoire.** Un test de la clôture masquait tout `cashPost`, donc `isPostCode`,
   dont se sert la lecture d'une fiche : l'import échouait sans message. Le mock est devenu partiel
   (`importOriginal` puis surcharge), comme ailleurs dans le dépôt.
5. **Deux attentes de test fausses, pas le code.** Le classeur comptait 4 souches là où le test en
   attendait 3 (deux ventes de 2 VIP), et « 1 × =VIP » ne peut pas devenir une formule puisque la
   cellule commence par un chiffre. Corrigés côté test, après vérification du comportement réel.

## Couverture et vérifications

| Vérification | Résultat |
|---|---|
| `npx vitest run` | **674 tests verts / 48 fichiers** |
| `cargo test --lib` | **8 verts**, dont la migration 15 sur base v14 remplie |
| `npx tsc --noEmit` | propre |
| `npx eslint src` | propre |
| `npx vite build` | passe |
| `node scripts/check-migrations.mjs` | OK, migrations publiées intactes |

Couverture du dépôt : **93,9 % des instructions, 87,3 % des branches**. Modules de la billetterie :
`cashPost` 100 %, `cart` 100 %, `saleVerification` 100 %, `saleVerifyStore` 100 %,
`importedClosures` 97 %, `ticketTypes` 96 %, `saleSnapshot` 94 %, `sales` 94 %, `soireeFile` 86 %,
`closureFile` 85 %.

Tests ajoutés par lot : **21** (B), **21** (C), **17** (D), **28** (E, dont 8 contre le vrai schéma
SQL et 4 en mode démo). Les modules purs ont été écrits en RED d'abord — `saleVerification`,
`saleVerifyStore`, `closure`, `closureExport`, `closureFile` et `consolidation` ont tous eu leur
test en échec avant leur première ligne.

## Ce qui reste avant le tag 2.5.0

1. **R11, bloquant** : smoke test Windows sur un vrai poste, avec une vraie imprimante. Le parcours
   de caisse est **écrit** — §3 de [RELEASE.md](../RELEASE.md), parcours 17 à 26 : migration 15 sur
   une base 2.4.2 remplie, refus de vendre sans code de poste, vente de trois catégories, cadence
   chronométrée, DUPLICATA, annulation motivée, prix changé en cours de nuit, échange de fiches
   entre deux postes, refus d'une fiche retouchée ou de la sienne, classeur Excel. Reste à
   l'**exécuter** sur le poste.
2. **R15, à trancher** : le dialogue d'impression système à chaque vente tient-il la cadence
   d'entrée ? À mesurer au smoke. Repli possible : imprimante par défaut sans dialogue.
3. **Montée de version** : `package.json`, `tauri.conf.json`, `Cargo.toml` en 2.5.0, et la base de
   comparaison du garde-fou des migrations.
4. **Question ouverte** : imprimer le ticket physique depuis Actio et cesser d'acheter des blocs —
   ça ne change pas ce qui est livré, mais ça changerait ce qu'on imprime.
