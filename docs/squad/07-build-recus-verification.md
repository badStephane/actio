# 07 - Construction : vérifier un reçu (lot 3)

Demande du terrain, après le lot 2 : « pour le scan, qu'est-ce qui est scanné ? ». Réponse
honnête à ce moment-là : **rien**. Le QR portait `ACTIO:<numéro>:<identifiant>` et aucun lecteur
n'existait. Deux chantiers possibles ont été posés, et l'utilisateur a choisi le premier :
**vérifier un reçu** (« ce papier est-il bien le nôtre, et dit-il encore la vérité ? »), et non
contrôler une entrée.

## Hypothèses

- Le reçu reste une **pièce de paiement**, pas un droit d'accès (D32 à D34). Vérifier ne crée donc
  aucune notion de « présenté » ni de « déjà utilisé ».
- Le scan n'est pas obligatoire : l'opérateur tape le numéro imprimé en clair sous le QR. Une
  douchette USB se comporte comme un clavier, elle colle le contenu du QR et valide.
- Aucune migration : l'index UNIQUE sur `receipts.number` sert déjà la recherche.

## Réalisé (ID → fichiers)

| ID | Réalisation | Fichiers |
|---|---|---|
| R21 | Lecture de la saisie : numéro (`12`, `0012`, `n° 12`, `#12`) ou contenu du QR (`ACTIO:12:id`), bornée en longueur | `src/utils/receiptVerification.ts` |
| R22 | Comparaison de l'instantané gelé avec l'inscription d'aujourd'hui, champ par champ, dans l'ordre du ticket | `src/utils/receiptVerification.ts` |
| R23 | Lecture d'un reçu par son numéro, sans colonne ni migration en plus | `src/utils/receipts.ts` |
| R24 | Orchestration en lecture seule : numéro → reçu → inscription → activité → différences | `src/utils/receiptVerifyStore.ts` |
| R25 | Écran de saisie, et verdict pour les quatre réponses possibles | `src/pages/ReceiptVerify.tsx`, `src/components/ReceiptVerifyResult.tsx` |
| R26 | Barre d'onglets « Vérifier / Gabarit » : un seul lien dans la barre latérale pour deux écrans | `src/components/ReceiptTabs.tsx`, `src/pages/ReceiptSettings.tsx`, `src/App.tsx` |

## Les quatre réponses, et pourquoi ce sont quatre

| Statut | Ce que voit l'opérateur | Pourquoi ce n'est pas fondu avec un autre |
|---|---|---|
| `invalid` | « Saisie illisible », avec le geste de repli : taper le numéro sous le QR | Une saisie fautive n'est pas un reçu inconnu : le remède diffère |
| `unknown` | « Aucun reçu ne porte le numéro N » | Le numéro est bien formé : soit mal lu, soit émis par un autre poste |
| `mismatch` | « Le QR ne correspond pas au reçu n° 0012 » | Le numéro existe mais l'identifiant du QR n'est pas le sien : le papier ne tient pas |
| `verified` | L'instantané gelé, et la valeur d'aujourd'hui quand elle diffère | — |

Un `mismatch` **ne rend pas** le reçu trouvé. Afficher la pièce réellement enregistrée sous ce
numéro, face à un papier dont le QR ne colle pas, inviterait à confondre les deux. L'écran
renvoie vers le numéro imprimé en clair.

## Le ton est une décision, pas de la décoration

Une différence entre le papier et l'inscription n'est **pas** une accusation. L'instantané est
gelé précisément pour que les corrections se voient (D32) : corriger un montant mal saisi est un
acte normal, et c'est même la raison d'être du gel. L'écran affiche donc les deux valeurs côte à
côte, dit « l'inscription a été modifiée depuis », et ajoute que le reçu reste la pièce de
référence. Un test verrouille cette formulation **et** l'absence des mots « fraude », « faux » et
« falsifié ».

## Vérifier est une lecture

Rien n'est écrit, et rien n'est journalisé. L'Historique trace les actes — émission, impression,
duplicata — pas les consultations. Journaliser les lectures demanderait un nouveau type
d'événement, donc la reconstruction d'`audit_events` (migration 15 avec rebuild de table, voir le
piège du lot 1), pour une information que personne n'a demandée. Un test l'affirme en comptant
les lignes d'`audit_events` avant et après une vérification.

## Pièges rencontrés

- **`mockReset` / `mockClear` et les promesses rejetées (Vitest 5).** Le test « la base ne répond
  pas » échouait sur `Error: database is locked` alors que la page attrape bien le rejet. Sonde
  posée : `verifyReceipt` appelé **une** fois, message présent dans le DOM, assertion vraie. Dès
  que l'état du mock est touché entre deux tests, Vitest compte la promesse rejetée comme un rejet
  non géré. Le fichier n'a donc pas de `beforeEach` sur le mock : chaque test pose son
  implémentation, et celui qui compte les appels est le premier.
- **Le nom de l'activité dans l'instantané.** Un test qui émet un reçu avec un nom d'activité
  inventé fait ressortir « activité modifiée » alors que rien n'a bougé. Les tests utilisent le
  nom réel semé par la migration 1 (`Inscriptions générales`).
- **`text-danger-700` n'existe pas** dans le thème : seul `--color-danger` est défini, et il est
  déjà décliné en mode sombre. Vérifié sur le CSS **construit**, pas sur l'intention.
- **Une barre d'onglets faite de `NavLink` casse les tests sans routeur.** Les tests de l'écran de
  réglages du lot 2 rendaient la page nue ; react-router lève hors contexte. Le routeur y est
  maintenant remplacé par un `vi.mock`, parce que les onglets ne sont pas l'objet de ces tests.

## Tests

| Niveau | Fichier | Couvre |
|---|---|---|
| Modèle pur | `src/utils/receiptVerification.test.ts` | lecture du numéro et du QR, refus d'un QR tronqué ou enrobé, bornes, champs différents dans l'ordre du ticket, reçu détaché |
| Couche données sur le vrai schéma | `src/utils/dataLayer.sql.test.ts` | lecture par numéro, vérification sans différence, montant corrigé depuis l'émission, reçu détaché, QR qui ne correspond pas, numéro inconnu vs saisie illisible, aucune ligne d'historique |
| Écran | `src/components/receiptVerifyScreen.test.tsx` | les quatre verdicts, duplicata annoncé, ton sans accusation, erreur de base affichée |

## Reste à faire

- **Douchette USB réelle** : une douchette se comporte comme un clavier et termine par `Entrée`,
  ce que le formulaire traite déjà. Non vérifiable sans le matériel.
- **Recherche par nom** : un parent qui a perdu son reçu ne peut pas être retrouvé par cet écran.
  Ce serait une autre entrée (la Liste sait déjà chercher une inscription), à ouvrir si le besoin
  se présente.
