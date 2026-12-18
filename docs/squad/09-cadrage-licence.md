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

## Hors périmètre

Serveur d'activation, licence liée à la machine (D77), limitation du nombre de postes, essai
gratuit à durée limitée, paiement en ligne, révocation à distance (impossible sans réseau : une
licence émise vit jusqu'à son échéance), et toute protection contre un binaire modifié (H5).

## Lots

| Lot | Contenu | Livrable vérifiable | État |
|---|---|---|---|
| **A** | Migration 16, tables `licence` et `install_identity`, grand-père, vérification Ed25519, commande `licence_verify`, module de lecture TypeScript | Une base existante garde ses deux espaces ; une base neuve n'hérite de rien ; « Tout effacer » conserve la licence | **Livré** |
| **B** | `tools/licence/index.html` (la page) + `scripts/make-licence.mjs` + tests | L'un et l'autre refusent de signer sans clé, et ce qu'ils produisent passe le lot A | **Livré** |
| **C** | Import depuis les Préférences, écran d'espace fermé, gardes de routes | `/caisse` sur une installation sans billetterie montre l'écran d'offre, pas la caisse | Reste à faire |
| **D** | Échéance : préavis J-14, grâce de 7 jours, cliquet d'horloge | Une licence échue ferme la vente et laisse l'export ; reculer l'horloge ne rouvre rien | Reste à faire, et n'existe que si les licences expirent (question 1) |

## Émettre une licence

Double-cliquez `tools/licence/index.html`. La page s'ouvre dans le navigateur, hors ligne.

1. **La première fois**, « Fabriquer une nouvelle paire ». Copiez la clé **privée** dans votre
   gestionnaire de mots de passe immédiatement : la page ne la garde pas. Gardez la **publique**
   de côté, c'est elle qui s'embarquera dans le binaire.
2. **Ensuite**, collez la clé privée, remplissez l'organisation, choisissez le **type** —
   « Organisation » avec son nombre de postes, ou « Poste » pour une caisse unique —, cochez les
   espaces, laissez l'échéance vide pour une licence perpétuelle, et « Émettre ».
3. **Pour le support**, la section 3 relit une licence déjà remise et dit si elle est valable.

En automatisation, le script fait la même chose :
`ACTIO_LICENCE_KEY=… node scripts/make-licence.mjs --org "Amicale X" --spaces billetterie --posts 3`.
Sans `--posts`, c'est une licence de poste.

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

## Questions ouvertes

1. **Perpétuelle ou annuelle ?** Tout le lot D n'existe que si les licences expirent. Une licence
   perpétuelle par version majeure (« votre licence couvre les 2.x ») évite le cliquet d'horloge,
   le préavis et la grâce — soit la moitié du travail.
2. **L'espace Inscriptions se vend-il aussi, ou est-il le socle gratuit qui rend la Billetterie
   vendable ?** D74 suppose qu'une installation neuve démarre sur Inscriptions seules, donc que les
   inscriptions ne sont pas la partie payante. Si les deux se vendent, une installation neuve
   n'affiche qu'un écran d'offre, et il faut décider de ce qu'elle montre avant toute licence.
3. **Que montre une installation sans aucune licence au tout premier lancement ?** Un écran
   d'accueil qui propose l'import, ou l'espace Inscriptions directement ? La réponse dépend de 2.
