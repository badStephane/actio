# 09 - Cadrage : licence et vente séparée des deux espaces

> Cadré le 2026-12-18, à la demande de l'utilisateur, après le constat que la séparation
> Inscriptions / Billetterie est aujourd'hui **cosmétique** : le choix d'espace vit dans
> `localStorage` (`src/utils/workspace.ts`), et toutes les routes des deux mondes restent montées
> en même temps (`src/App.tsx`, commentaire « un lien profond doit continuer de fonctionner »).
> Masquer la navigation ne retire donc rien : taper `/caisse` rouvre la caisse.
>
> Prérequis : ce cadrage touche le DÉMARRAGE de l'application. Il repasse obligatoirement par le
> smoke test Windows (R11), déjà en retard de deux versions. À construire **après** le tag 2.5.0.

## Demande

Vendre séparément l'espace Inscriptions et l'espace Billetterie, et disposer d'un générateur de
licences. Formulation de l'utilisateur : « dès que la licence est supprimée le logiciel ne marche
plus ».

Ce cadrage propose de tenir la première moitié de la phrase et de corriger la seconde : sans
licence, Actio **n'encaisse plus et n'inscrit plus**, mais **lit et exporte toujours** (D71). Le
raisonnement est dans la décision ; il est la question principale à trancher.

## Hypothèses

- **H1 — Aucun réseau.** Actio est 100 % locale (`00-contexte.md`). La vérification doit être
  possible hors ligne, sur un poste qui ne verra jamais Internet. Cela exclut tout serveur
  d'activation et impose une signature vérifiable localement.
- **H2 — Les données sont celles du client.** Inscriptions, ventes, clôtures : de l'argent
  encaissé et des engagements pris. Un verrou qui enferme ces données enferme le client avec.
- **H3 — Le parc est déjà installé.** La 2.4.2 tourne sur des postes qui ont les deux espaces
  ouverts. Toute règle nouvelle doit décider explicitement de leur sort.
- **H4 — L'horloge n'est pas de confiance.** Sans réseau, la date vient de la machine, et la
  machine peut mentir — par fraude ou parce que la pile CMOS est morte.
- **H5 — Le client n'est pas un adversaire.** Ce sont des associations. Un binaire modifié reste
  possible et le restera : aucune application locale ne peut vérifier quoi que ce soit que son
  utilisateur ne puisse contourner. On ne prétend pas l'empêcher ; on rend la copie honnête
  impossible, ce qui est le besoin réel.
- **H6 — Un poste se réinstalle.** Disque remplacé, Windows réinitialisé, machine volée.
  Le client doit pouvoir réimporter sa licence sans que tu interviennes, et sans attendre lundi.

## Décisions proposées

> Numéros réservés à partir de D68 (D67 est la dernière prise). Elles n'entrent au registre
> `decisions.md` qu'une fois validées.

| # | Décision | Écarté | Pourquoi |
|---|---|---|---|
| D68 | La licence est un **fichier JSON signé**, remis par mail ou messagerie, importé depuis les Préférences par le chemin existant `import_json_file` | Serveur d'activation ; clé courte saisie à la main | Aucun réseau (H1). C'est déjà l'idiome d'Actio : la fiche soirée et la fiche de clôture circulent ainsi (D55). Une clé saisie au clavier ne peut pas porter une signature de 64 octets |
| D69 | **Ed25519** : clé publique embarquée dans le binaire, clé privée **jamais dans le dépôt** (variable d'environnement au moment de signer) | HMAC / secret partagé | Un secret partagé embarqué dans le binaire permet de **fabriquer** des licences, pas seulement de les vérifier. Avec une signature asymétrique, le binaire ne contient que de quoi dire oui ou non |
| D70 | La licence vit dans une **table à ligne unique** (migration 16), patron de `cash_post`, et n'est **pas** ajoutée à la liste de purge de `purge_all` | `localStorage` ; fichier posé à côté de l'exécutable | Un droit acheté n'est pas une préférence d'affichage. « Tout effacer » conserve déjà le code du poste et le gabarit du reçu pour cette raison exacte : effacer ses données n'est pas résilier son abonnement |
| D71 | **Sans licence valable : l'écriture se ferme, la lecture et l'export restent ouverts.** Fermé = nouvelle inscription, nouvelle vente, modification, import. Ouvert = listes, recherche, statistiques, export Excel, réimpression, vérification QR, sauvegarde | Arrêt total au démarrage | Les données sont celles du client (H2). Un poste réinstallé un dimanche matin doit pouvoir sortir la clôture de la veille : sinon un fichier perdu prend son argent en otage. Et l'arrêt total ne protège pas davantage — il ne gêne que le client honnête (H5), celui qui paie |
| D72 | **Préavis et grâce** : avertissement dans l'app à J-14, puis 7 jours de grâce après l'échéance pendant lesquels tout fonctionne encore | Coupure à la seconde près | Une licence qui expire un samedi à 23 h fermerait la caisse au milieu d'une soirée. La grâce coûte sept jours de chiffre d'affaires et évite un incident qui se raconte |
| D73 | **Cliquet d'horloge** : la base garde la date la plus avancée jamais vue ; reculer l'horloge ne rouvre rien, et l'écran le dit en clair | Faire confiance à la date système ; exiger une synchronisation réseau | H4. Le cliquet ne coûte qu'une colonne et tient contre le cas courant (reculer la date). Il doit se **dire**, pas se taire : une pile CMOS morte ne doit pas passer pour une fraude |
| D74 | **Les installations existantes gardent les deux espaces** : la migration 16 inscrit une licence « héritée », perpétuelle, dans toute base déjà en service. Seules les installations **neuves** démarrent sans la billetterie | Fermer la billetterie partout et attendre que chacun réclame | Retirer par une mise à jour ce qui marchait la veille est la façon la plus sûre de perdre un client (H3). La règle est déterministe : une base qui subit la migration 16 existait avant elle |
| D75 | **Espace fermé = un écran qui explique** : ce qui manque, le nom de l'organisation attendu, de quoi te joindre, et le bouton d'import de licence | 404 ; masquer seulement la navigation (l'état actuel, contournable par lien profond) | Un client devant une page morte appelle pour un bug ; devant une offre, il appelle pour acheter. Et la garde doit être sur les **routes**, pas sur le menu |
| D76 | **Deux chemins d'émission, la page d'abord** : `tools/licence/index.html` s'ouvre d'un double-clic pour l'usage courant, `scripts/make-licence.mjs` reste pour l'automatisation. Les deux refusent de signer sans clé privée | Le script seul (première version de cette décision) ; une application à installer | Décision utilisateur du 2026-12-18 : pas de ligne de commande. Une page locale ne s'installe pas, ne se met pas à jour, et ne survit pas à un poste réinstallé — elle est dans le dépôt, c'est tout |
| D78 | La page porte sa **propre copie des règles**, et `scripts/licence-page.test.mjs` l'empêche de dériver : mêmes refus, même payload à l'octet près, et une licence signée par la page doit passer le module Node | Charger les règles depuis `scripts/lib/` ; un build qui les recopie | Un fichier ouvert en `file://` ne peut pas importer un module voisin, les navigateurs le refusent. La copie est le prix du double-clic ; le test en paie les intérêts |
| D79 | La page **ne parle à personne et ne retient rien** : `Content-Security-Policy: default-src 'none'`, aucun stockage local, la clé privée disparaît avec l'onglet | Se contenter de le promettre dans le texte | Une clé privée oubliée dans un `localStorage` est une clé privée perdue. La politique de sécurité rend la fuite impossible par construction, pas par discipline |
| D77 | **Deux types de licence** (décision utilisateur du 2026-12-18) : `organisation`, qui dit combien de postes elle couvre, et `poste`, qui n'en vaut qu'un | Un seul type pour tout le monde | Un client qui ouvre trois caisses le samedi et un client qui en a une n'achètent pas la même chose. Le champ `kind` entre dans le payload signé : gonfler son type casse la signature |
| D80 | **Aucune licence ne peut empêcher sa propre copie.** Ce qui est fait à la place : chaque installation porte un identifiant (`install_identity`, migration 16) qui voyage avec la base, et la consolidation comparera les licences présentées. Une licence `poste` vue sur deux installations, ou une licence `organisation` vue sur plus de postes qu'elle n'en couvre, s'y constate — même mécanisme que D81 | Un « scellement au premier import » qui refuserait le fichier ailleurs : **première version de cette décision, et elle était fausse.** La seconde base n'a aucun moyen de savoir que la première a importé le fichier. Écartée aussi l'empreinte matérielle, qui se trompe des deux côtés : elle casse les restaurations légitimes et se falsifie | Autant le dire ici plutôt que le laisser découvrir en production : hors ligne, la différence entre les deux types de licence est **déclarative**, pas technique. Les deux se constatent au même endroit, avec deux règles distinctes |
| D81 | Le nombre de postes d'une licence `organisation` **se constate, il ne s'impose pas** : il s'affiche sur chaque poste, et la consolidation signale le dépassement | Bloquer le poste surnuméraire | Deux bases hors ligne ne peuvent pas se compter — c'est la même impossibilité que H2 du cadrage 08. Les postes ne se rencontrent qu'à la consolidation (D57), et elle arrive APRÈS l'encaissement : y bloquer quoi que ce soit punirait au mauvais moment. Un constat daté, visible dans l'écran et dans l'export Excel, suffit à une association |
| D82 | **Essai de 30 jours** (décision utilisateur du 2026-12-18), décompté depuis `install_identity.created_at`, les **deux espaces** ouverts | Aucun essai ; essai démarré à une date fixe du calendrier | Sans essai, aucune démonstration n'est possible et chaque prospect coûte une émission manuelle. La date de naissance de la base existe déjà (migration 16) : l'essai ne coûte qu'une soustraction. Il voyage avec la base, donc réinstaller ne le remet pas à zéro |
| D83 | **Une panne de lecture n'enferme personne** : si la licence ne se lit pas, les espaces restent ouverts et la panne s'affiche dans les Préférences | Fermer par défaut (« fail closed ») | C'est R16, le pire défaut du lot : fermer sur un défaut de lecture ne punit que le client qui a payé. Celui qui n'a pas payé n'avait rien à lire. La politique de panne vit dans `licenceContext`, pas dans `licenceState`, pour qu'elle se lise d'un coup d'œil |
| D84 | Un poste resté sur un espace qu'il n'a pas acheté est **ramené chez lui** au démarrage (seule dérogation au « on ne bascule personne sans l'avoir demandé » de D64) | Laisser le menu sur l'espace fermé | Le choix d'espace vit dans `localStorage`, la licence dans la base : un poste « billetterie seule » serait accueilli par une offre, avec un menu dont chaque entrée mène à la même offre. Ce n'est pas un choix d'affichage à respecter, c'est un état impossible |
| D85 | **Les deux espaces se vendent** (« Non même les inscriptions », 2026-12-18) : les routes des inscriptions sont gardées comme celles de la billetterie | Inscriptions en socle gratuit, billetterie seule payante | Un guichet d'inscriptions sans soirée est déjà un produit complet, et c'est ce qui est installé chez les clients actuels. En faire le socle gratuit reviendrait à offrir le produit d'origine. Réversible : la garde se retire route par route |
| D86 | **Perpétuelle par version majeure** (décision utilisateur du 2026-12-19) : la licence couvre « les 2.x », sans date. Le champ `major` entre dans le payload signé | Licence annuelle ; licence perpétuelle sans limite de version | Une licence annuelle fait dépendre le chiffre d'affaires d'une horloge qu'on ne contrôle pas (H4), impose préavis, grâce et cliquet, et fâche un client qui n'a rien reçu de neuf. Par majeure, le client rachète **quand l'éditeur livre**. Et la date, qui se triche, cède la place à un numéro de version, qui ne se triche pas : il est signé |
| D87 | **Le verrou d'écriture vit dans la couche données**, pas sur les boutons : `assertWritable()` en première ligne de chaque écriture métier, et `src/utils/writeLockCoverage.test.ts` refuse toute nouvelle écriture non gardée | Griser les boutons ; intercepter `db.execute` | Griser un bouton se voit, l'oublier ne se voit pas. Qui ajoutera un écran de saisie dans six mois ne pensera pas au verrou, mais appellera forcément la couche données. Intercepter `db.execute` aurait aussi fermé le journal, le mot de passe et l'import de licence — soit emmuré le client dehors |

## Modèle de données — migration 16

```sql
CREATE TABLE IF NOT EXISTS licence (
  id INTEGER PRIMARY KEY CHECK (id = 1),      -- ligne unique, patron de cash_post
  payload TEXT NOT NULL,                      -- le JSON signé, octet pour octet
  signature TEXT NOT NULL,                    -- base64
  organisation TEXT NOT NULL,                 -- recopié pour l'affichage, source = payload
  spaces TEXT NOT NULL,                       -- 'inscriptions,billetterie'
  expires_at INTEGER,                         -- NULL = perpétuelle
  installed_at INTEGER NOT NULL,
  clock_high_water INTEGER NOT NULL           -- cliquet D73
);
```

Deux règles tiennent le modèle :

1. **`payload` est la vérité, les autres colonnes sont des copies de confort.** La vérification
   relit toujours `payload` et `signature` ; `organisation`, `spaces` et `expires_at` ne servent
   qu'à afficher et à filtrer sans reparser. Jamais à décider.
2. **`licence` n'entre pas dans `purge_all`** (`src-tauri/src/commands.rs`). Le commentaire qui
   protège `cash_post` doit être étendu, sinon le prochain lecteur ajoutera la ligne de bonne foi.

Grand-père (D74) : la même migration insère la ligne héritée, et **uniquement** si la base contient
déjà quelque chose — une inscription, une vente, ou un mot de passe posé.

## Le fichier de licence

```json
{
  "format": "actio.licence",
  "version": 1,
  "payload": "{\"organisation\":\"Amicale X\",\"kind\":\"organisation\",\"posts\":3,\"spaces\":[\"inscriptions\",\"billetterie\"],\"licenceId\":\"...\",\"issuedAt\":1766016000000,\"expiresAt\":null}",
  "signature": "base64…"
}
```

**`payload` est transporté comme une chaîne, pas comme un objet.** C'est le piège principal de tout
le lot : si on signe un objet et qu'on le resérialise à la lecture, l'ordre des clés ou un espace
suffisent à casser la signature, et la licence d'un client qui a payé est refusée sans que personne
comprenne pourquoi. On signe des octets et on vérifie ces mêmes octets.

Le refus doit nommer sa cause : fichier illisible, signature invalide, version trop récente, licence
échue. « Licence invalide » tout court est un appel au support garanti.

## Le générateur

```
ACTIO_LICENCE_KEY=… node scripts/make-licence.mjs \
  --org "Amicale X" --spaces inscriptions,billetterie --expires 2027-12-31
```

- La clé privée vient de `ACTIO_LICENCE_KEY`. **Absente, le script s'arrête** avant d'écrire quoi
  que ce soit (règle du dépôt : valider les secrets requis au démarrage).
- Il écrit `licence_amicale-x.json`, nommé par le même découpage que `soireeFileName`.
- Il tient un journal des licences émises — **hors du dépôt** : c'est une liste de clients.
- Il refuse une échéance dans le passé et un espace inconnu. Une licence mal signée se remarque
  chez le client ; une licence mal remplie se remarque au milieu d'une soirée.

Tests : une licence fabriquée par le script doit être acceptée par le vérificateur Rust, et toute
altération d'un seul octet du `payload` doit être refusée. C'est le seul test qui prouve la chaîne.

## Vérification

En **Rust**, au démarrage, avec `ed25519-dalek` ; une commande `licence_status` rend l'état au
front, qui garde les routes. Pas parce que le Rust serait inviolable — rien ne l'est (H5) — mais
parce que la clé publique et la vérification n'ont rien à faire dans un bundle JavaScript qu'on
ouvre avec un éditeur de texte.

Une panne de vérification ne doit jamais valoir refus : si la lecture de la table échoue, l'écran
le dit et l'application s'ouvre en lecture, comme une licence échue. Un bug chez toi ne ferme pas
la caisse d'un client qui a payé.

## Les cinq états (lots C et D)

`src/utils/licenceState.ts` est une fonction pure de `{ licence, installedAt, now }`. Elle ne lit
ni la base ni l'horloge : c'est ce qui rend l'essai, l'échéance et l'horloge reculée testables sans
attendre trente jours.

| État | Quand | Espaces ouverts | Écriture |
|---|---|---|---|
| `sous_licence` | Une licence, pas encore échue | ceux de la licence | ouverte |
| `essai` | Aucune licence, moins de 30 jours depuis la naissance de la base | les deux | ouverte |
| `essai_termine` | Aucune licence, 30 jours passés | les deux | **fermée** |
| `version_non_couverte` | La licence couvre les 2.x, ce poste est en 3.x (D86) | ceux de la licence | **fermée** |
| `echue` | Licence datée dont le jour est passé — rare depuis D86 | ceux de la licence | **fermée** |

Deux choses à ne pas confondre, et c'est tout le découpage C / D :

- **Un espace jamais acheté** se ferme entièrement — il n'y a aucune donnée derrière. C'est l'écran
  d'offre (D75), livré au lot C.
- **Un essai terminé, une licence échue ou une version non couverte** garde ses espaces ouverts :
  il y a des inscriptions et des ventes dedans, et D71 impose que la lecture et l'export restent
  ouverts. Seule l'écriture se ferme (lot D) : `assertWritable()` refuse les 21 écritures métier,
  un bandeau permanent dit pourquoi, les écrans de saisie pure sont remplacés par l'explication,
  et « Encaisser » est grisé — mais listes, recherche, statistiques, export Excel, réimpression,
  clôture, sauvegarde, mot de passe et import de licence restent ouverts.

La politique de **panne** ne vit pas là mais dans `src/components/licenceContext.ts` (D83) : tant
que la licence n'est pas lue, on n'affiche ni le contenu ni l'offre — les deux seraient des
affirmations qu'on n'a pas encore le droit de faire ; et si la lecture échoue, tout reste ouvert.

La garde `LicenceGate` est posée sur les **routes** et `src/licenceRoutes.test.ts` vérifie, en
lisant `App.tsx`, qu'aucune route d'espace n'y échappe — y compris celles qu'on ajoutera demain.
C'est la seule protection contre l'oubli, puisque les deux mondes restent montés en permanence.

## Hors périmètre

Serveur d'activation, licence liée à la machine (D77), limitation du nombre de postes, paiement
en ligne, révocation à distance (impossible sans réseau : une licence émise vit jusqu'à son
échéance), et toute protection contre un binaire modifié (H5).

L'essai gratuit était ici jusqu'au 2026-12-18 ; il en est sorti par D82.

**Le préavis J-14 et la grâce de 7 jours (D72) sont tombés avec D86** : ils protégeaient contre
une coupure à date fixe au milieu d'une soirée, et il n'y a plus de date fixe. Une version majeure
ne tombe pas un samedi à 23 h par surprise — c'est l'éditeur qui la livre, et c'est à lui de ne
pas la pousser sur un parc qui ne l'a pas achetée (voir R23).

## Lots

| Lot | Contenu | Livrable vérifiable | État |
|---|---|---|---|
| **A** | Migration 16, tables `licence` et `install_identity`, grand-père, vérification Ed25519, commande `licence_verify`, module de lecture TypeScript | Une base existante garde ses deux espaces ; une base neuve n'hérite de rien ; « Tout effacer » conserve la licence | **Livré** |
| **B** | `tools/licence/index.html` (la page) + `scripts/make-licence.mjs` + tests | L'un et l'autre refusent de signer sans clé, et ce qu'ils produisent passe le lot A | **Livré** |
| **C** | État de licence, essai de 30 jours, import depuis les Préférences, écran d'espace fermé, gardes de routes | `/caisse` sur une installation sans billetterie montre l'écran d'offre, pas la caisse | **Livré** |
| **D** | Licence par version majeure (D86), **mode lecture seule** (D71, D87), cliquet d'horloge durable | Une 3.0 sur une licence 2.x ferme la saisie et laisse l'export ; reculer l'horloge ne rend pas des jours d'essai | **Livré** |

## Émettre une licence

Double-cliquez `tools/licence/index.html`. La page s'ouvre dans le navigateur, hors ligne.

1. **La première fois**, « Fabriquer une nouvelle paire ». Copiez la clé **privée** dans votre
   gestionnaire de mots de passe immédiatement : la page ne la garde pas. Gardez la **publique**
   de côté, c'est elle qui s'embarquera dans le binaire.
2. **Ensuite**, collez la clé privée, remplissez l'organisation, choisissez le **type** —
   « Organisation » avec son nombre de postes, ou « Poste » pour une caisse unique —, cochez les
   espaces, vérifiez la **version majeure couverte** (2 aujourd'hui : la licence vaut pour toutes
   les 2.x, sans date), laissez l'échéance vide, et « Émettre ».

   > L'échéance ne sert plus qu'au prêt et à la démonstration. Une licence datée cesse de marcher
   > le jour dit, ce qui est précisément ce que D86 a supprimé du cas normal.
3. **Pour le support**, la section 3 relit une licence déjà remise et dit si elle est valable.

En automatisation, le script fait la même chose :
`ACTIO_LICENCE_KEY=… node scripts/make-licence.mjs --org "Amicale X" --spaces billetterie --posts 3`.
Sans `--posts`, c'est une licence de poste. Sans `--major`, c'est la majeure de ce dépôt, lue dans
`package.json` — la deviner à la main, c'est se tromper le jour de la 3.0.

> **Première clé.** `EMBEDDED_PUBLIC_KEY` est **vide** dans `src-tauri/src/licence.rs`. Tant
> qu'elle l'est, `licence_verify` refuse toute licence en disant pourquoi — « aucune clé publique
> n'y est embarquée » — plutôt que de laisser chercher le défaut dans un fichier pourtant correct.
>
> Pour la première émission : `node scripts/make-licence.mjs --keygen`, la clé **publique** se
> colle dans cette constante et on reconstruit ; la **privée** part dans un gestionnaire de mots
> de passe ou un secret de CI, jamais dans le dépôt (D69). La changer invalide toutes les licences
> déjà émises : c'est le dernier recours si la privée fuit (R18).

## Risques

| # | Risque | Sévérité | Mitigation |
|---|---|---|---|
| R16 | Un refus à tort ferme la caisse d'un client qui a payé (canonicalisation, horloge, bug de lecture) | **Bloquant** | C'est le pire défaut du lot, pire qu'une licence contournée. `payload` signé en octets, grâce D72, panne de vérification = lecture ouverte, jamais refus |
| R17 | Fichier de licence perdu, poste réinstallé un dimanche matin | Majeur | D71 : la lecture et l'export restent ouverts, donc la clôture de la veille sort quand même. Le fichier se renvoie ensuite |
| R18 | Clé privée compromise : toutes les licences deviennent fabricables | Majeur | Clé hors dépôt, jamais sur un poste client. Une rotation impose une nouvelle version du binaire et la réémission de toutes les licences : c'est cher, donc la clé se garde bien |
| R19 | Le verrou touche le démarrage de l'application | Majeur | Repasse par le smoke test Windows §3 (R11), qui est déjà en retard. D'où : après 2.5.0, jamais dedans |
| R20 | Un client qui ne paie plus garde un binaire qui lit et exporte | Mineur, **accepté** | C'est le prix de D71, et il est juste : ses données lui appartiennent (H2) |
| R21 | Une licence `poste` contournée en copiant la BASE entière sur une seconde machine, scellement compris | Mineur | Le produit se défend seul : les deux clones portent le même code de poste et la même série de numéros (D54), donc la consolidation les empile au lieu de les additionner, et ça se voit. Ils partagent aussi toutes leurs données |
| R22 | Une organisation ouvre plus de postes que sa licence n'en couvre | Mineur, **constaté** | D81 : la consolidation le dit, l'écran et l'export Excel le portent. Pas de blocage, un constat daté |
| R23 | **La 3.0 arrive par l'updater sur tout le parc et ferme la saisie d'un coup**, chez des clients qui n'ont rien demandé | **Bloquant le jour de la 3.0** | C'est le défaut que D86 rend possible, et il ne se corrige pas dans l'application : une version majeure ne doit pas être poussée par l'updater. Décision à prendre AVANT de taguer une 3.0 — soit un `latest.json` séparé, soit un setup.exe distribué à la main aux clients qui ont racheté. En attendant, l'écran de mise à jour n'est pas forcé (`UpdateChecker`) et le bandeau explique la cause exacte |

## Questions ouvertes

1. ~~**Perpétuelle ou annuelle ?**~~ Tranchée le 2026-12-19 : **perpétuelle par version majeure**
   (D86). Reste la question qu'elle ouvre, et qui est maintenant la plus importante du dossier :
   **comment la 3.0 sera-t-elle distribuée**, puisque l'updater la pousserait aujourd'hui sur tout
   le parc et fermerait la saisie partout (R23).
2. ~~**L'espace Inscriptions se vend-il aussi ?**~~ Oui (« Non même les inscriptions », 2026-12-18) :
   le lot C garde les routes des **deux** espaces, et une licence « billetterie seule » referme les
   inscriptions derrière le même écran d'offre. Reste réversible à peu de frais — retirer la garde
   des routes d'inscriptions suffirait à en refaire un socle gratuit.
3. ~~**Que montre une installation sans aucune licence au tout premier lancement ?**~~ Tranchée par
   D82 : les deux espaces, pendant trente jours, avec le compte à rebours sous le numéro de version.
4. ~~**Que met-on sur l'écran d'offre pour joindre l'éditeur ?**~~ Tranchée le 2026-12-19 :
   `stephane.badiane.dev@gmail.com` et `+221 77 354 83 42`, dans `src/utils/support.ts`, affichés
   sur l'écran d'offre et dans les Préférences. En texte simple, jamais en lien `mailto:` ou
   `tel:` : la fenêtre Tauri n'ouvre pas de client de messagerie, et un lien mort serait pire que
   du texte qu'on peut lire et recopier. Le jour où ces coordonnées deviennent celles d'une
   structure plutôt que d'une personne, il n'y a qu'un fichier à reprendre.
5. **Les postes déjà installés doivent-ils finir par exiger une licence ?** D74 leur laisse les
   deux espaces pour toujours. L'inverser demanderait d'émettre les licences d'abord, puis une
   version en préavis, avec un compte à rebours de 30 jours qui démarre au premier lancement sans
   licence plutôt qu'à une date fixe du calendrier.
