# 05 - Construction : reçus de paiement imprimables (lot 1 « tickets »)

Demande du terrain : générer un ticket depuis une inscription, l'imprimer sur une imprimante à
tickets de caisse, et pouvoir personnaliser le design. Choix validés : **reçu de paiement**
(pas un droit d'accès à contrôler), impression par le **pilote Windows** avec dialogue accepté,
personnalisation **par l'opérateur dans l'app** (lot 2), et un **QR code** sur le ticket.

## Hypothèses

- H1 tient : distribution Windows en priorité. L'imprimante est installée comme une imprimante
  Windows normale, l'application ne parle pas ESC/POS.
- Papier 58 mm par défaut, dont **48 mm imprimables** (384 points à 203 ppp) ; 80 mm → 72 mm.
  Le gabarit cible la largeur imprimable, jamais celle du papier.
- Les postes tournent en 2.2.0 : la migration 13 est additive, hors reconstruction d'`audit_events`.

## Réalisé (ID → fichiers)

| ID | Réalisation | Fichiers |
|---|---|---|
| R1 | Migration 13 : table `receipts` (`number` UNIQUE, `snapshot` JSON, `print_count`), index UNIQUE sur `registration_id`, déclencheur `receipts_immutable` | `src-tauri/src/schema.rs`, `src-tauri/src/lib.rs` |
| R2 | `audit_events` reconstruite pour accepter `printed` / `reprinted` et l'entité `receipt` ; index et déclencheur d'immuabilité recréés | `src-tauri/src/schema.rs` |
| R3 | Purge « Tout effacer » : les reçus partent aussi, pour que la numérotation reparte de 1 | `src-tauri/src/commands.rs` |
| R4 | Couche données : émission atomique du numéro, un paiement un reçu, instantané gelé, validation de l'instantané relu | `src/utils/receipts.ts` |
| R5 | Gabarit (largeur, en-tête, pied, QR) en constante, et contenu du QR sans URL | `src/utils/receiptTemplate.ts` |
| R6 | Règle `@page` injectée (la largeur est un réglage, pas une feuille de style) puis `window.print()` | `src/utils/printReceipt.ts` |
| R7 | Rendu du ticket, noir et blanc francs, tailles en mm et en points | `src/components/ReceiptTicket.tsx`, `src/index.css` |
| R8 | Orchestration : émission → QR → rendu en `flushSync` → impression → journalisation, en portail sur `document.body` | `src/components/ReceiptPrintProvider.tsx`, `receiptPrintContext.ts`, `App.tsx` |
| R9 | Boutons : icône imprimante sur chaque ligne de la Liste, et « Imprimer le reçu » sur la confirmation d'enregistrement du guichet | `RegistrationTable.tsx`, `RegistrationList.tsx`, `RegistrationFormParts.tsx`, `RegistrationForm.tsx` |
| R10 | Libellés d'historique « Reçu imprimé » / « Duplicata imprimé », entité « Reçu » | `src/pages/Audit.tsx`, `src/utils/audit.ts` |

## Les trois règles du reçu

1. **Numéro en série, unique, jamais réutilisé.** Allocation en UNE instruction
   (`COALESCE(MAX(number),0)+1` dans l'`INSERT ... SELECT`) : en SQLite une instruction a sa
   propre transaction implicite, donc le MAX et l'écriture ne s'entrelacent pas. L'index UNIQUE
   sur `number` reste le dernier filet. Détacher un reçu ne libère pas son numéro.
2. **Un paiement, un reçu.** Index UNIQUE sur `registration_id` : réémettre rend le même numéro,
   et deux clics simultanés ne consomment pas deux numéros. SQLite tolérant plusieurs NULL, les
   reçus détachés cohabitent.
3. **L'instantané est gelé.** Tout ce qui s'imprime vit dans `snapshot` ; le reçu ne relit jamais
   la table des inscriptions. Corriger un montant aujourd'hui ne réécrit pas le papier remis hier.

## Pièges rencontrés, et ce qu'ils ont changé

- **`ON DELETE SET NULL` déclenche un `BEFORE UPDATE OF registration_id`**, quel que soit
  `recursive_triggers` (vérifié en SQLite 3.54), et l'`ABORT` annule le DELETE entier. Avec
  `registration_id` dans le déclencheur d'immuabilité, une inscription ayant un reçu devenait
  **impossible à supprimer**. La colonne est donc hors du déclencheur, et c'est cohérent : le
  lien n'a pas de valeur probante, `snapshot` l'a.
- **`@page` ne peut pas être conditionné par une classe.** La largeur du papier est donc injectée
  dans un `<style>` au moment d'imprimer, pas écrite dans `index.css`.
- **`flushSync` avant `window.print()`**, qui est un appel synchrone du système : sans cela React
  peut n'avoir pas encore écrit le ticket, et l'imprimante sort une page blanche.
- **Portail sur `document.body`, hors `#root`** : un ancêtre en `overflow` ou en `container-type`
  rognerait le ticket. Même piège que la Nouvelle inscription (voir `guichetLayout.test.ts`).
- **Le thermique ne connaît qu'un point chauffé ou non.** Aucun fond gris, aucune ombre, aucune
  opacité, et aucun jeton de thème dans le ticket : il est toujours noir sur blanc.

## Compté, pas supposé

`markPrinted` compte la **tentative**, pas la feuille sortie : le dialogue système ne dit pas si
l'opérateur a annulé. Pour une pièce comptable, un DUPLICATA de trop vaut mieux que deux
originaux du même paiement.

## Tests

| Niveau | Fichier | Couvre |
|---|---|---|
| Migration (Rust, vrai sqlx) | `src-tauri/src/migration_tests.rs` | historique préservé et toujours immuable, types élargis, numéro unique, un reçu par inscription, reçus détachés multiples, instantané gelé |
| Couche données sur le vrai schéma | `src/utils/dataLayer.sql.test.ts` | numérotation en série sans réutilisation, réémission idempotente, instantané gelé après correction, `printed` puis `reprinted`, survie à la suppression |
| Rendu et impression | `src/components/receiptPrinting.test.tsx` | contenu du ticket, DUPLICATA à partir de la 2ᵉ impression, QR réel généré, `@page` posé puis réutilisé, largeur refusée, garde du CSS d'impression |

## Reste à faire

- **Calage physique sur l'imprimante réelle** : les pilotes thermiques Windows décalent souvent de
  3 à 5 mm, et cela ne se voit que sur le papier. Non vérifiable hors du matériel.
- **Lot 2 : livré**, voir [06-build-recus-personnalisables.md](./06-build-recus-personnalisables.md).
- **Lot 3 : livré** (vérifier un reçu présenté), voir
  [07-build-recus-verification.md](./07-build-recus-verification.md).
