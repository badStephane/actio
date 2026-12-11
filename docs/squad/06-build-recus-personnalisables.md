# 06 - Construction : gabarit du reçu réglable par l'opérateur (lot 2)

Suite du [lot 1](./05-build-recus.md). Le ticket existait, ses valeurs étaient en dur. Ce lot
rend la papeterie réglable depuis l'application — en-tête, logo, largeur du rouleau, champs
imprimés — avec un aperçu à la taille réelle.

## Hypothèses

- Un seul poste, un seul opérateur : le gabarit est **un réglage unique**, pas une collection.
- Le gabarit vit **en base** et non en `localStorage`. Un thème perdu est sans gravité, un en-tête
  d'organisation non — et une restauration de sauvegarde est précisément le moment où il faut le
  retrouver. La sauvegarde étant un `VACUUM INTO` du fichier entier, le logo voyage avec elle.
- Le logo est un **dessin au trait** : une photo ou un dégradé se tramera en pointillés sales sur
  une imprimante thermique. L'écran le dit ; rien ne l'interdit.

## Réalisé (ID → fichiers)

| ID | Réalisation | Fichiers |
|---|---|---|
| R11 | Migration 14 : table `receipt_template` à ligne unique (`id = 1`), semée en `INSERT OR IGNORE` avec les valeurs du lot 1. Tous les invariants en CHECK : largeur au catalogue, lignes en **tableaux JSON**, bascules 0/1, logo PNG ou JPEG plafonné à 256 ko | `src-tauri/src/schema.rs`, `src-tauri/src/lib.rs` |
| R12 | Modèle pur : normalisation des lignes, validation du logo, lecture tolérante de la ligne de base (`parseTemplateRow`) | `src/utils/receiptTemplate.ts` |
| R13 | Magasin : lecture, écriture en UPSERT, refus avant écriture, journalisation `updated` sur l'entité `receipt` | `src/utils/receiptTemplateStore.ts` |
| R14 | Lecture d'un fichier de logo : type **et octets d'en-tête** vérifiés, base64 par tranches, plafond | `src/utils/receiptLogo.ts` |
| R15 | `preloadPrintImage` : décodage attendu avant l'ordre d'impression | `src/utils/printReceipt.ts` |
| R16 | Contexte et fournisseur du gabarit, composés dans le fournisseur d'impression (un seul à poser dans `App`) | `receiptTemplateContext.ts`, `ReceiptTemplateProvider.tsx`, `ReceiptPrintProvider.tsx` |
| R17 | Ticket : logo, et champs téléphone / adresse / mode de paiement sous bascule | `ReceiptTicket.tsx`, `src/index.css` |
| R18 | Écran « Reçus » : formulaire, aperçu à la taille réelle, signalements, enregistrement | `src/pages/ReceiptSettings.tsx`, `ReceiptTemplateForm.tsx`, `receiptPreviewSample.ts` |
| R19 | Accès : entrée « Reçus » dans la barre latérale, route `/receipts`, bouton dans Préférences | `src/App.tsx`, `src/components/PreferencesModal.tsx` |
| R20 | La purge « Tout effacer » **conserve** le gabarit : réinitialiser un poste ne doit pas obliger à ressaisir l'en-tête ni à recharger le logo | `src-tauri/src/migration_tests.rs` (garde) |

## Ni silence, ni blocage

Le gabarit relu est une **donnée externe**, et un gabarit abîmé ne doit pas empêcher d'imprimer un
reçu — ce serait perdre le travail utile pour un défaut de papeterie. D'où une règle unique :

> chaque champ illisible **retombe sur son défaut** et **se signale** dans `problems`, que l'écran
> de réglages affiche ; l'impression continue.

À l'inverse, à **l'écriture**, ce qui ne se rattrape pas est refusé avec un message : une largeur
hors catalogue, un logo qui n'est ni PNG ni JPEG. Les lignes trop longues, elles, sont coupées —
et l'opérateur le voit à la frappe, pas à l'enregistrement.

## Pièges rencontrés, et ce qu'ils ont changé

- **Une image en URL de données se décode de façon asynchrone**, même sans réseau, alors que
  `window.print()` est synchrone : sans attendre, l'imprimante sort un **rectangle vide** à la
  place du logo. Même piège que le QR du lot 1, résolu là par un SVG en ligne. Ici, par
  `preloadPrintImage` avant le `flushSync`. Un échec **interrompt l'impression** plutôt que de
  laisser passer un blanc : rien n'est perdu, le reçu garde son numéro et son compteur à zéro,
  donc la tentative suivante reste un original.
- **Le type MIME d'un fichier vient de son extension**, donc du système. Les octets d'en-tête sont
  vérifiés, et l'URL de données est reconstruite avec un préfixe choisi par le code — pas avec
  celui que le navigateur voudrait bien rendre.
- **Pas de SVG en logo** : du script peut y vivre, et le thermique ne le rendrait pas mieux.
- **`String.fromCharCode(...bytes)` déborde la pile** sur 200 ko : base64 par tranches de 8 ko.
- **`json_valid` ne suffit pas** : un objet est du JSON valide. La contrainte exige
  `json_type(...) = 'array'`, ce sur quoi le TS se fie pour relire les lignes.
- **Le garde-fou CSS du lot 1 balayait tout le fichier après `.receipt {`** et a refusé le cadre
  d'aperçu — qui, lui, a le droit d'utiliser les jetons du thème. La zone gardée s'arrête
  désormais à `#receipt-print-root` ; toute classe du ticket doit rester au-dessus.
- **Deux `setState` dans un effet** signalés par ESLint, et c'était justifié : l'éditeur est
  maintenant monté **après** le chargement, donc son brouillon part de la bonne valeur sans effet
  de synchronisation ; et le QR de l'aperçu est généré une fois, le ticket décidant de l'afficher.
- **`@container` reste hors de `.page`** : un `container-type` crée un bloc englobant pour les
  descendants en `position: fixed`, et le Toast de l'écran cesserait d'être ancré à la fenêtre.
  Même piège que la Nouvelle inscription (`guichetLayout.test.ts`), gardé par un test de source.

## Défaut du lot 1 corrigé ici : `window.print()` n'est pas la même chose selon la plateforme

Vérifié dans **tauri 2.12.5** (`src/webview/plugin.rs` : « window.print works on Linux/Windows;
need to use the API on macOS », et `src/webview/scripts/print.js`) :

- **Windows et Linux** : `window.print()` est la fonction native de la WebView, synchrone.
- **macOS et iOS** : Tauri la remplace par `invoke('plugin:webview|print')`. Elle rend donc une
  **promesse**, et exige la permission `core:webview:allow-print` — **absente de
  `core:default`**, dont la liste effective est
  `allow-get-all-webviews`, `allow-webview-position`, `allow-webview-size`,
  `allow-internal-toggle-devtools` (lu dans `gen/schemas/acl-manifests.json`).

Conséquence : **l'impression échouait en silence sur Mac**, et le rejet partait en promesse non
captée. Deux corrections :

1. `src-tauri/capabilities/macos-print.json`, restreinte à `platforms: ["macOS"]`, accorde
   `core:webview:allow-print`. Windows et Linux gardent leur surface de permissions minimale.
2. `printReceipt` **rend** la promesse quand il y en a une, et le fournisseur l'attend : un refus
   remonte à l'opérateur, et `markPrinted` n'est plus compté avant la fin du dialogue. La
   validation de largeur, elle, lève toujours de façon synchrone — rien n'est injecté ni imprimé.

## Deuxième défaut macOS, trouvé sur un Mac réel : la page blanche

Le dialogue s'ouvrait (donc la capability ci-dessus faisait son travail) mais **l'imprimante
sortait une page blanche**. Cause lue dans **wry 0.57.1** (`src/wkwebview/mod.rs`,
`print_with_options`) :

```rust
// Allow the modal to detach from the current thread and be non-blocker
print_operation.setCanSpawnSeparateThread(true);
print_operation.runOperationModalForWindow_delegate_didRunSelector_contextInfo(…)
```

L'appel **rend la main avant que l'opérateur ait validé**. La séquence réelle était donc :

```
ticket monté → dialogue ouvert → l'invoke se résout → ticket DÉMONTÉ → l'opérateur valide → document vide
```

Sur Windows `window.print()` est bloquant et ne rend la main qu'une fois l'impression partie : le
ticket y était encore présent, et le défaut restait **invisible**. Deuxième fois dans ce lot qu'un
comportement Windows masque un défaut macOS.

Correction : le ticket **reste monté** après l'ordre d'impression, et n'est remplacé qu'au tirage
suivant. Pas de minuteur — aucune horloge ne doit devenir l'arbitre d'une impression. Hors
impression le ticket est en `display: none`, donc le coût est un nœud caché. Deux tests de
non-régression dans `receiptLogoPrint.test.tsx` : le ticket est encore dans le DOM après
`markPrinted`, et deux tirages ne laissent qu'un seul `#receipt-print-root`.

**Leçon de méthode** : les deux défauts macOS de ce chantier ont été trouvés l'un par la lecture
des sources (tauri), l'autre par un essai sur la machine. Aucun test unitaire ne pouvait voir la
page blanche : il fallait imprimer.

## Pas de greffon `fs`

Le logo est choisi par un `<input type="file">` ordinaire : il ouvre le sélecteur natif dans la
fenêtre Tauri. Pas de `tauri-plugin-fs`, donc **aucune permission de lecture du disque** à
accorder à l'application, et une dépendance de moins à tenir en phase avec le garde-fou de
cohérence des versions Tauri.

## Une seule source de vérité pour l'aperçu

L'aperçu rend **`ReceiptTicket`**, le composant imprimé, au gabarit en cours de saisie. Un aperçu
dessiné par un balisage parallèle finirait par mentir sur le papier ; un test de source refuse le
jour où quelqu'un le duplique. Il reste cependant un aperçu **à l'écran** : le calage physique se
vérifie sur un rouleau.

## Tests

| Niveau | Fichier | Couvre |
|---|---|---|
| Migration (Rust, vrai sqlx) | `src-tauri/src/migration_tests.rs` | ligne unique semée, gabarit existant non écrasé au redémarrage, 2ᵉ ligne refusée, largeur / JSON / bascules / logo refusés par le schéma, plafond 256 ko, survie à la purge |
| Modèle pur | `src/utils/receiptTemplate.test.ts` | normalisation et aller-retour des lignes, logo accepté ou refusé (SVG, `javascript:`, plafond), repli par champ avec signalement séparé |
| Couche données sur le vrai schéma | `src/utils/dataLayer.sql.test.ts` | gabarit semé, aller-retour d'enregistrement, ligne toujours unique, journalisation, refus avant écriture sans rien modifier, gabarit abîmé lisible quand même |
| Fichier et décodage | `src/utils/receiptLogo.test.ts` | type refusé, octets menteurs refusés, plafond annoncé, décodage attendu, rejet plutôt qu'un cadre vide |
| Ordre d'impression | `src/components/receiptLogoPrint.test.tsx` | décodage **avant** l'ordre d'impression, aucune impression si le logo est illisible, largeur du gabarit enregistré |
| Écran | `src/components/receiptTemplateScreen.test.tsx` | chargement, aperçu en direct à la frappe, bornage immédiat, largeur, champ décoché retiré du papier, logo posé puis retiré, enregistrement et son échec, signalements, écran utilisable malgré une base illisible, aperçu non dupliqué, `@container` hors de `.page` |

## Reste à faire

- **Calage physique sur l'imprimante réelle**, et un essai en 58 **puis** 80 mm avec un logo
  chargé : les pilotes thermiques Windows décalent souvent de 3 à 5 mm, et la hauteur maximale du
  logo (18 mm) se juge sur le papier. Non vérifiable hors du matériel.
- **`window.print()` dans la vraie fenêtre Tauri** : jamais observé, l'application n'ayant pas été
  lancée (la base passe par le greffon SQL, indisponible hors Tauri).
