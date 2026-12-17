# 08 - Cadrage : billetterie de soirée (caisse multi-postes)

Nouveau domaine dans Actio, à côté des inscriptions : **vendre des tickets à l'entrée d'une
soirée**, imprimer un ticket de caisse, et savoir en fin de nuit combien de chaque catégorie a été
vendu, par qui, et combien d'argent doit remonter.

Ce document est un **cadrage**. Les décisions numérotées D52+ rejoindront
[decisions.md](./decisions.md) une fois arbitrées.

> Numérotation : D51 est prise par le composant `BrandLogo` (chantier de marque mené en parallèle).
> Les décisions de billetterie partent donc de **D52**.
>
> **Lot A construit** (migration 15, modèles purs, magasins, mode démo, tests) : voir
> [08-build-billetterie-lot-a.md](./08-build-billetterie-lot-a.md). Il a ajouté D62 et D63, et le
> modèle de données ci-dessous est celui qui a réellement été écrit.
>
> **Lots B à E construits** (deux interfaces, soirées et catégories, caisse, clôture,
> consolidation) : voir [08-build-billetterie-lots-b-e.md](./08-build-billetterie-lots-b-e.md).
> Ils ont ajouté D64 à D67. Les écrans décrits plus bas sont ceux qui ont été écrits, à deux
> écarts près, notés dans ce document de construction.

## Demande

> « Pendant les soirées, on achète des blocs de tickets pour vendre. Je veux un espace fête : on
> introduit les types de tickets et leurs prix, il y a l'interface pour choisir ce que tu veux
> prendre et combien, tu as ton ticket de caisse comme au supermarché — 2 VIP, 4 ordinaires,
> 5 sacrés — on lance l'impression, et à la fin on sait combien on a vendu de chaque chose et
> combien la personne doit remettre. »

Plusieurs postes de vente simultanés (décision utilisateur, cadrage du 2026-12-17).

## Hypothèses

- **H1 — Les tickets physiques restent.** Les blocs achetés chez l'imprimeur continuent d'être
  remis au client. Actio enregistre la vente et imprime un **ticket de caisse** (preuve de
  paiement, prolonge D32 et D44), pas un droit d'entrée. L'app ne remplace pas la souche.
- **H2 — Plusieurs postes, aucune liaison entre eux.** Actio est 100 % locale, une base SQLite par
  poste (`00-contexte.md`). Deux caisses ne se voient pas pendant la soirée. La consolidation est
  un acte de fin de soirée, explicite, par fichier.
- **H3 — Un poste = un vendeur à l'entrée** (tranché le 2026-12-17). Le poste porte donc le nom du
  vendeur, et sa clôture est littéralement ce que cette personne doit remettre. Conséquence : si
  deux personnes se relaient sur la même machine, la clôture reste celle du poste et mélange leurs
  encaissements — pour les séparer, il faut deux codes de poste, donc deux machines.
- **H4 — Vente anonyme.** Ni nom, ni téléphone, ni place numérotée. Une vente est une quantité et un
  montant. Rien de la table `registrations` n'est réutilisé.
- **H5 — Francs CFA entiers** (prolonge H3 du contexte) : prix unitaires et totaux sans décimales.
- **H6 — Papier rouleau 58 / 80 mm**, gabarit et logo déjà réglés (migration 14), imprimés par le
  pilote Windows et `window.print()` (D35). Rien de neuf côté chaîne d'impression.
- **H7 — Le parc est en 2.4.2.** Les migrations existantes (1 à 14) sont intouchables ; la
  billetterie entre en 15. Le garde-fou `check-migrations` compare le SQL publié au caractère près
  (D12, D16) : le SQL vit dans `schema.rs`, référencé par `sql: schema::NOM`.

## Décisions proposées

| # | Décision | Écarté | Raison |
|---|---|---|---|
| D52 | Une **soirée est une activité** portant `kind = 'billetterie'` (colonne ajoutée, défaut `'inscription'`). Le guichet d'inscription ne propose que les activités `'inscription'`, la caisse que les `'billetterie'` | Table `events` séparée ; aucune distinction | Un seul concept à l'écran (nom, couleur, date, archivage déjà là), mais une soirée n'a rien à faire dans la liste déroulante du guichet |
| D53 | Une vente est **immuable** (déclencheur, patron de la migration 13). Une erreur de caisse s'**annule** : `voided_at` + `void_reason`, hors du déclencheur. Une vente annulée reste en base, sort des totaux, et compte dans une ligne « annulations » de la clôture | Modifier la vente ; la supprimer | On vend vite et on se trompe ; une caisse qui ne sait pas dire « j'ai annulé 3 ventes » n'est pas vérifiable |
| D54 | Numéro de vente **préfixé par le code du poste** : `P2-0042`. Le compteur reste local et unique dans sa base ; le préfixe rend le numéro unique sur la soirée | Numéro global ; UUID imprimé | Deux postes hors ligne ne peuvent pas se partager un compteur. Le préfixe suffit, et reste lisible au doigt |
| D55 | La **fiche soirée** (identifiant, nom, date, types et prix) est créée sur un poste et **exportée en fichier**, que les autres postes importent. Les identifiants des types sont donc les mêmes partout | Ressaisie sur chaque poste | Deux prix divergents sur deux caisses rendent la clôture infalsifiable. La ressaisie reste possible, mais la consolidation signale alors les écarts de libellé ou de prix |
| D56 | « À remettre » = **les espèces seulement**. Le total encaissé, le Wave et l'Orange Money s'affichent séparément | Un seul total « à remettre » | L'argent mobile est déjà arrivé sur un compte ; réclamer le total au vendeur serait une erreur de caisse |
| D57 | Consolidation par **import des clôtures des autres postes**, idempotente : un même poste réimporté **remplace** sa ligne. Les ventes étrangères ne rentrent JAMAIS dans la table `sales` locale | Fusionner les ventes dans la base du poste maître | Mélanger deux séries de numéros casse l'unicité et l'immuabilité. Une clôture est un agrégat signé, pas un journal à recoudre |
| D58 | QR de la vente préfixé `ACTIO:V:` ; l'écran « Vérifier » accepte les deux formes et dit laquelle il a lue | Même préfixe que les reçus | Un numéro `0042` existe des deux côtés ; afficher un reçu d'inscription à la place d'une vente serait pire que refuser |
| D59 | **Rendu de monnaie affiché, jamais stocké** : l'opérateur saisit le montant remis, l'écran affiche ce qu'il faut rendre | Ne rien afficher ; enregistrer le montant remis | Gratuit à l'écran, utile à 2 h du matin ; en base, ce serait une donnée comptable de plus à défendre |
| D60 | **Souches optionnelles** : quantité reçue par type **sur ce poste**, saisie si on veut ; la clôture affiche alors reçus − vendus = restants | Stock obligatoire ; stock global | Tous les organisateurs ne comptent pas leurs souches, et un stock global n'a pas de sens quand les blocs sont répartis entre les postes |
| D61 | Hors périmètre : place numérotée, contrôle d'accès à l'entrée, réservation, impression du ticket physique, paiement en ligne | - | Prolonge D44 : le ticket de caisse est une pièce de paiement. Contrôler une entrée est un autre produit |
| D62 | **Pas de table de lignes de vente** : les lignes vivent dans l'instantané gelé et `json_each` les agrège en SQL (vérifié en 3.54) | Table `sale_lines` dénormalisée | Deux écritures pour une vente, c'est une vente sans ses lignes le jour où la seconde échoue — et deux vérités à tenir d'accord. Une table de moins, un mode de panne de moins |
| D63 | `sales.activity_id` en **ON DELETE RESTRICT**, comme `registrations.activity_id` : une soirée qui a vendu s'archive, elle ne se supprime pas | ON DELETE SET NULL | Une clôture doit rester calculable. En prime, le SET NULL aurait déclenché le `BEFORE UPDATE` d'immuabilité et rendu la soirée indestructible — le piège rencontré à la migration 13 |

## Modèle de données — migration 15

Une seule migration, troisième reconstruction d'`audit_events` (après les 10 et 13) parce que
SQLite ne sait pas modifier une contrainte CHECK et qu'il faut y accepter l'entité `sale`.

```sql
-- La soirée est une activité (D52)
-- Vérifié en SQLite 3.54 (la version embarquée) : ADD COLUMN accepte un CHECK, et les lignes
-- existantes prennent le défaut sans être contrôlées. Pas de reconstruction de table, donc.
ALTER TABLE activities ADD COLUMN kind TEXT NOT NULL DEFAULT 'inscription'
  CHECK (kind IN ('inscription', 'billetterie'));

-- Identité du poste (D54), ligne unique, patron d'auth_settings / receipt_template
CREATE TABLE IF NOT EXISTS cash_post (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  code TEXT NOT NULL CHECK (length(code) BETWEEN 1 AND 8 AND code GLOB '[A-Z0-9-]*'),
  label TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

-- Catégories de tickets de la soirée (D55)
CREATE TABLE IF NOT EXISTS ticket_types (
  id TEXT PRIMARY KEY NOT NULL,
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 24),
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  color TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  received_qty INTEGER CHECK (received_qty IS NULL OR received_qty >= 0), -- souches, D60
  archived_at INTEGER,
  created_at INTEGER NOT NULL
);

-- Une vente = un encaissement (D53). Pas de table de lignes : elles vivent dans l'instantané
-- gelé, et json_each les agrège en SQL (D62).
CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY NOT NULL,
  number INTEGER NOT NULL UNIQUE,
  post_code TEXT NOT NULL CHECK (length(post_code) BETWEEN 1 AND 8),
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE RESTRICT,  -- D63
  snapshot TEXT NOT NULL CHECK (json_valid(snapshot) AND json_extract(snapshot, '$.kind') = 'sale'),
  payment_type TEXT NOT NULL CHECK (payment_type IN ('wave','cash','orange_money')),
  total INTEGER NOT NULL CHECK (typeof(total) = 'integer' AND total >= 0),
  sold_at INTEGER NOT NULL,
  print_count INTEGER NOT NULL DEFAULT 0,
  voided_at INTEGER,
  void_reason TEXT
);
CREATE TRIGGER sales_immutable BEFORE UPDATE OF id, number, post_code, snapshot, payment_type, total, sold_at ON sales
BEGIN SELECT RAISE(ABORT, 'SALE_IMMUTABLE'); END;

-- Clôtures des AUTRES postes, agrégats importés (D57)
CREATE TABLE IF NOT EXISTS imported_closures (
  post_code TEXT NOT NULL,
  activity_id TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  imported_at INTEGER NOT NULL,
  PRIMARY KEY (post_code, activity_id)
);
```

L'instantané de la vente suit le patron du reçu : **libellés et prix recopiés**, jamais référencés.
Changer le prix du VIP demain ne réécrit pas le papier remis cette nuit. Comme pour `ReceiptSnapshot`,
le relecteur est strict et une vente illisible le dit plutôt que d'imprimer `undefined`.

## Écrans

### 1. Types de tickets — `/caisse/types`

Patron de la page Activités. Par soirée : libellé, prix, couleur, ordre, quantité reçue
(facultative). Boutons « Exporter la fiche soirée » / « Importer une fiche soirée » (D55), par
`<input type="file">` comme le logo, sans greffon `fs` (D41).

### 2. La caisse — `/caisse`

Le cœur. Grille de gros boutons, un par type, couleur du type, prix dessous. Un appui = +1. `−`
pour retirer. Le panier s'écrit à droite au fur et à mesure, le total en très gros en bas.

- cibles de 44 px minimum, comme le reste de l'app ;
- pavé numérique : `1`–`9` quantité du type survolé, `Entrée` encaisse, `Échap` vide le panier
  (après confirmation si le panier n'est pas vide) ;
- mode de paiement en segments (composant existant), **Espèces par défaut** et retour à Espèces
  après encaissement (D21) ;
- montant remis → rendu de monnaie affiché (D59) ;
- « Encaisser et imprimer » : écrit la vente, imprime, vide le panier. Un échec d'impression
  n'annule pas la vente (elle est encaissée) mais le dit, et la réimpression porte DUPLICATA ;
- les 20 dernières ventes de la soirée en bandeau, avec « Annuler » (D53) et « Réimprimer ».

Garde-fou connu : pas de `@container` sur `.page` (`guichetLayout.test.ts`), sinon le Toast cesse
d'être ancré à la fenêtre.

### 3. Clôture — `/caisse/cloture`

Pour la soirée choisie, **ce poste** :

| | Vendus | Prix | Chiffre |
|---|---|---|---|
| VIP | 12 | 10 000 | 120 000 |
| Ordinaire | 48 | 2 000 | 96 000 |
| **Total** | **60** | | **216 000** |

puis : espèces 180 000 · Wave 26 000 · Orange Money 10 000 · **à remettre (espèces) 180 000** (D56),
annulations : 3 ventes, 14 000 · souches : reçus 100, vendus 60, restants 40 (si saisis, D60).

En bas, **Consolidé de la soirée** : la même chose, tous postes confondus, avec une colonne par
poste. « Importer la clôture d'un poste » pour chacun, « Exporter ma clôture » pour envoyer la
sienne. Un poste réimporté remplace sa ligne (D57). Export Excel du consolidé, par `excelExport`.

### 4. Réglages

Dans Préférences : le **code du poste** (`E1`, `E2`, `PORTE-A`…), court parce qu'il s'imprime sur
chaque ticket, et le **nom du vendeur** (`cash_post.label`), qui titre sa colonne dans la clôture
consolidée. Refus d'encaisser tant que le code n'est pas posé : une vente sans poste identifiable ne
se consolide pas.

Le nom du vendeur ne s'imprime pas sur le ticket du client — il ne lui sert à rien, et le numéro
préfixé suffit à retrouver la caisse d'origine en cas de litige.

## Le ticket imprimé

Même composant, même gabarit, même CSS que le reçu — une seule source de vérité, sinon l'aperçu
mentirait sur le papier. Ce qui change entre l'en-tête et le pied :

```
         [logo]
      EN-TÊTE ORGANISATION
   ----------------------------
   Soirée Nouvel An · 31/12/26
   Vente n° P2-0042   01:14
   ----------------------------
   2 × VIP           20 000
   4 × Ordinaire      8 000
   5 × Sacré         15 000
   ----------------------------
   TOTAL             43 000
   Espèces           50 000
   Rendu              7 000
   ----------------------------
          [QR]
   Merci de conserver ce ticket.
```

`ReceiptTicket` apprend une seconde forme d'instantané (`kind: 'sale'`), ou — à arbitrer en
construction — un composant frère partageant les mêmes classes. Le bandeau DUPLICATA et le mode
SPÉCIMEN (D50) valent aussi ici.

## Hors périmètre

Place numérotée, contrôle d'entrée, réservation à l'avance, impression du ticket physique,
paiement en ligne, synchronisation réseau entre postes, vendeurs nommés dans la base (H3).

## Lots

| Lot | Contenu | Livrable vérifiable | État |
|---|---|---|---|
| **A** | Migration 15, modèles purs (panier, totaux, instantané), magasins, mode démo, tests Rust sur base v14 remplie | `npm test` vert, base 2.4.2 migrée sans perte | **Livré** (`d374908`) |
| **B** | Écrans soirées et catégories + séparation des deux interfaces (D64) | Un vendeur ne voit que la billetterie | **Livré** (`8e5819b`) |
| **C** | La caisse + le ticket imprimé + annulation + réimpression + lecture du QR `ACTIO:V:` | Une vente de 3 lignes sort du rouleau 58 mm | **Livré** (`7de2bfe`) |
| **D** | Clôture du poste + export Excel | Les chiffres par type et l'« à remettre » tombent juste | **Livré** (`0e6de12`) |
| **E** | Fiche de soirée + fiche de clôture échangées en fichier, consolidation multi-postes | Trois clôtures importées = un total de soirée | **Livré** (`7435be6`) |

Version cible **2.5.0**. Le code est écrit et testé ; ce qui reste avant le tag est le **smoke test
Windows** (R11) sur un vrai poste avec une vraie imprimante, et la décision sur R15 (le dialogue
d'impression à chaque vente).

L'export / import de la fiche de soirée, annoncé au lot B, a été livré au lot E : il a sa place
auprès de la fiche de clôture, les deux empruntant le même chemin de fichier côté Rust.

## Tests

- **Unitaires** (vitest, ≥ 80 %) : panier (ajout, retrait, plafond 999, panier vide), totaux et
  rendu de monnaie, relecture stricte de l'instantané, agrégats de clôture, consolidation
  idempotente et détection des écarts de prix entre postes.
- **Migration** (Rust, `migration_tests.rs`) : base v14 remplie → v15 sans perte ; `kind` à
  `'inscription'` sur les activités existantes ; « Tout effacer » conserve le code du poste comme il
  conserve le gabarit (D40), mais efface les ventes.
- **Source** : garde `@container`, garde des classes du ticket au-dessus de `#receipt-print-root`.
- **Terrain** : parcours de caisse à ajouter au smoke Windows (`docs/RELEASE.md`).

## Risques

| # | Risque | Sévérité | Mitigation |
|---|---|---|---|
| R11 | Le smoke test Windows du guichet est déjà en retard (2.4.0 et 2.4.1 publiées sans le §3 du runbook, parcours 2 et 16 dus) ; une caisse qui imprime ne peut pas sortir sans passer sur le vrai poste | Bloquant pour le tag | Parcours de caisse ajouté au runbook, exécuté avant publication |
| R12 | Reconstruction d'`audit_events` sur des bases en service, pour la troisième fois | Bloquant | Même patron que 10 et 13, sauvegarde automatique avant migration, test Rust sur base v14 remplie |
| R13 | Deux postes saisissent les types à la main et divergent (libellé ou prix) : la clôture consolidée devient fausse | Majeur | Fiche soirée exportée / importée (D55) ; la consolidation signale les écarts au lieu d'additionner en silence |
| R14 | Une clôture oubliée (poste rangé sans export) : l'argent manque au consolidé | Majeur | La clôture affiche les postes attendus vs importés ; export proposé dès l'ouverture de l'écran |
| R15 | Cadence d'entrée : le dialogue d'impression système (D35) à chaque vente peut ne pas tenir la file | Majeur | À mesurer au smoke ; repli possible : imprimante par défaut sans dialogue, ou impression différée du ticket |

## Questions ouvertes

1. **Combien de vendeurs** à l'entrée, en pratique ? Trois colonnes de clôture tiennent à l'écran,
   dix demandent un autre affichage.
2. **Une soirée a-t-elle aussi des inscriptions** (table existante), ou les deux domaines ne se
   croisent jamais ? S'ils ne se croisent jamais, D52 peut aller plus loin et séparer franchement
   les écrans.
3. **Veux-tu à terme imprimer le ticket physique** depuis Actio et arrêter d'acheter des blocs ?
   Ça ne change pas ce cadrage, mais ça change ce qu'on imprime au lot C.
4. **Le dialogue d'impression** est-il tenable à l'entrée d'une soirée (R15), ou faut-il viser
   l'impression directe ?
