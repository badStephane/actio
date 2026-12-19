# Release, smoke test et rollback d'Actio

Chaîne : tag `v*` → `CI et release` (porte qualité, garde-fous migrations et version, build signé) → release **brouillon** avec `latest.json` validé → smoke test Windows → `Publier une release`. Le parc ne voit rien avant la publication. Jamais le vendredi soir.

## 1. Préparer et taguer
1. PR « bump » : même version `X.Y.Z` dans `src-tauri/tauri.conf.json`, `package.json`, `src-tauri/Cargo.toml` **et les deux verrous**. Les verrous se régénèrent par leurs outils, jamais à la main : `cargo metadata --manifest-path src-tauri/Cargo.toml --format-version 1 > /dev/null` pour `src-tauri/Cargo.lock`, `npm install` pour `package-lock.json`. **Pas `npm install --package-lock-only`** : depuis macOS il élague les branches optionnelles propres aux autres plateformes (`@tailwindcss/oxide-wasm32-wasi` et ses `@emnapi/*`), que `npm ci` réclame ensuite sous Linux — la porte échoue alors en 12 s sur `Missing: … from lock file` (vécu sur la 2.4.2). Côté Rust, la CI lance `cargo test --locked`, qui échoue dès que le verrou diverge de `Cargo.toml` (vécu sur la 2.2.0-rc.2). Côté npm rien ne signale l'oubli, et la version racine de `package-lock.json` est restée à `2.2.0` pendant les 2.3.0, 2.4.0 et 2.4.1 : sans effet fonctionnel, mais un verrou qui annonce une autre version que son manifeste n'aide personne à relire une release. Contrôle : le diff de `package-lock.json` ne doit porter que les deux lignes `version`. CI verte, merge dans `main`.
2. `git switch main && git pull && node scripts/check-migrations.mjs` : doit afficher `OK`. Aucune migration publiée ne se modifie, même d'un espace.
3. `git tag vX.Y.Z && git push origin vX.Y.Z`. Avant de pousser, dix secondes qui évitent un tag mal posé : `git show vX.Y.Z:package.json | grep '"version"'` doit afficher `X.Y.Z` — sinon le tag pointe sur un commit d'avant le bump (tag posé avant le `git pull` de l'étape 2 ; vécu deux fois sur la 2.2.0-rc.2) et le garde-fou de version fera échouer le build. Candidat : `vX.Y.Z-rc.N`, publié en pre-release, ignoré par l'updater.
4. Échec CI : rien n'est publié. Corriger, supprimer le brouillon éventuel (onglet Releases), taguer `vX.Y.(Z+1)`.

## 2. Vérifier le brouillon
5. Onglet Releases, brouillon `vX.Y.Z` : 6 fichiers (`Actio_X.Y.Z_x64-setup.exe` + `.sig`, `Actio_X.Y.Z_universal.dmg`, `Actio.app.tar.gz` + `.sig`, `latest.json`), notes générées lisibles. Depuis 2.1.0 l'app s'installe dans `%LOCALAPPDATA%\Actio\` ; les données restent dans `%APPDATA%\com.badstephane.gestion-inscription\`.
6. `gh release download vX.Y.Z -p latest.json -O - | jq '.version, (.platforms | keys)'` : la version et 3 plateformes.

## 3. Smoke test Windows (setup.exe du brouillon ; parcours de `docs/squad/07-qa.md` §5)
Matériel : une VM Windows 10/11 vierge, un poste 2.0.2 avec une **copie anonymisée** d'une vraie base (avec un ancien import xlsx). Noter avant : nombre d'inscriptions, total d'une activité, nombre de contacts.
Première installation (pas d'Authenticode, D11) : « Windows a protégé votre ordinateur » → cliquer **Informations complémentaires** → bouton **Exécuter quand même**. Si Defender met le fichier en quarantaine : Sécurité Windows > Protection contre les virus > Historique de protection > Autoriser.

| # | Parcours | Critère de réussite |
|---|---|---|
| 1 | Installation propre | Création du mot de passe (refus sous 8 caractères), code de récupération affiché une fois |
| 2 | Mise à jour du poste 2.0.2 rempli (setup.exe par-dessus) | Mêmes nombres et totaux ; dans `backups\` : `auto_*_vX.Y.Z.db` ET `pre-upgrade_v<ancienne>_to_vX.Y.Z_*.db` (`vprecedente` depuis 2.0.2) ; dans DB Browser, la copie `pre-upgrade` a `MAX(version)` de `_sqlx_migrations` = celui de l'ancienne version (9 depuis 2.0.2) |
| 3 | Contrôle des imports (bandeau accueil) | Lignes de l'ancien import listées avec raison et suggestion ; « C'est correct » les retire ; « Appliquer » corrige et journalise |
| 4 | Sauvegarde manuelle sur clé USB | Fichier `.db` écrit, événement « Sauvegarde exportée » dans l'Historique |
| 5 | Ajouter une inscription, restaurer la sauvegarde du 4 | Avertissement « tout sera remplacé, mot de passe compris » ; redémarrage seul ; inscription disparue ; `avant-restauration_*.db` présent ; événement « restaurée » |
| 6 | Restaurer un `.txt` renommé `.db`, puis la base d'une autre app | Message d'erreur clair, base en service intacte, pas de redémarrage |
| 7 | Verrouiller pendant une saisie, 5 mauvais mots de passe, puis le bon | Compte à rebours de 30 s, saisie bloquée ; ensuite ouverture, formulaire toujours rempli |
| 8 | « Mot de passe oublié » avec le code | Code accepté une fois, nouveau mot de passe imposé, nouveau code affiché ; l'ancien code est refusé |
| 9 | Import xlsx : modèle de l'app + fichier avec montants `# ##0` et dates au format court | Montants exacts (5 000, pas 5), dates exactes, total dans l'aperçu ; colonne manquante = confirmation exigée |
| 10 | Import CSV avec la date `03/04/2026` | Inscription datée du **3 avril 2026** (pas du 4 mars) |
| 11 | Export Excel (sous CSP stricte) | Fichier téléchargé, ouvert dans Excel, dates ISO, réimportable sans erreur |
| 12 | « Tout effacer » depuis l'écran verrouillé | Exige `EFFACER` ; `avant-reinitialisation_*.db` créé ; redémarrage sur l'écran de création ; Historique = 1 événement `reset` |
| 13 | Après publication (§4, étape 8), poste pilote 2.0.2 mis à jour par l'updater | Mise à jour proposée et installée, base ouverte, `%LOCALAPPDATA%\com.badstephane.gestion-inscription\logs\actio.log` présent |
| 14 | **Renommage**, setup par-dessus, en mode graphique (poste 2.0.2 rempli, app ouverte) | Message « Gestion des Inscriptions est ouvert… » puis fermeture ; Paramètres > Applications installées : une seule entrée « Actio » ; menu Démarrer : « Actio » seul ; `%LOCALAPPDATA%\Gestion des Inscriptions\` absent, `%LOCALAPPDATA%\Actio\app.exe` présent ; données et nombre d'inscriptions identiques |
| 15 | **Renommage en mode updater** (autre poste 2.0.2 avec raccourci Bureau, app ouverte) : `Actio_X.Y.Z_x64-setup.exe /P /R /UPDATE`, arguments exacts de l'updater de la 2.0.2 | Ancienne app fermée sans question, Actio relancé ; mêmes contrôles que le 14 ; raccourcis menu Démarrer et Bureau « Actio » à la place des anciens |
| 16 | Désinstaller Actio, case « Delete the application data » **non cochée** (défaut, installeur en anglais) | Entrée et raccourcis disparus ; `%APPDATA%\com.badstephane.gestion-inscription\` (base, `backups\`) intact ; réinstaller le setup : données retrouvées |

### Parcours de caisse (billetterie, à partir de 2.5.0)

À faire sur le **poste de soirée**, avec la vraie imprimante thermique et du papier, pas sur une VM. Deux machines sont nécessaires à partir du 23. Préparer avant : une soirée avec trois catégories de prix différents, et de quoi transporter un fichier entre les deux postes (clé USB ou dossier partagé).

| # | Parcours | Critère de réussite |
|---|---|---|
| 17 | Mise à jour d'un poste 2.4.2 **rempli** (setup.exe par-dessus) : migration 15 | Mêmes nombres d'inscriptions et mêmes totaux qu'avant ; les activités existantes sont en `kind = 'inscription'` et le guichet les propose toujours ; `backups\pre-upgrade_v2.4.2_to_v2.5.0_*.db` présent ; dans DB Browser, cette copie a `MAX(version)` de `_sqlx_migrations` = 14 (R12) |
| 18 | Ouvrir la caisse sans avoir réglé le code du poste | L'encaissement est **refusé** tant que le code n'est pas posé, sans échappatoire ; une fois posé, la vente passe |
| 19 | Vente de trois catégories (ex. 2 VIP, 4 ordinaires, 5 sacrés), encaissement espèces avec rendu de monnaie | Le rendu affiché est juste ; le ticket sort du rouleau 58 mm avec les trois lignes, le total, le numéro préfixé (`P1-0001`) et le QR ; le numéro s'incrémente à la vente suivante |
| 20 | **Cadence (R15)** : dix ventes consécutives d'une ligne, chronomètre en main, du clic « Encaisser » au ticket en main | Noter le temps **médian** et le convertir en ventes/heure. Comparer au flux attendu à l'entrée. Sous ~150 ventes/heure par poste, R15 est avéré : arbitrer le repli (impression directe ESC/POS, sans dialogue) **avant** la soirée, pas pendant |
| 21 | Réimpression d'une vente depuis les dernières ventes | Le ticket ressort marqué **DUPLICATA** ; les chiffres de la clôture ne bougent pas |
| 22 | Annulation motivée d'une vente, puis clôture | La vente annulée sort des totaux, apparaît sur sa propre ligne « annulations » avec son motif, et reste en base |
| 23 | Changer le prix d'une catégorie en cours de soirée, vendre avant et après, puis clôturer | **Deux lignes** pour cette catégorie, une par prix (D66) — jamais une moyenne |
| 24 | Fiche de soirée exportée du poste 1, importée sur le poste 2 ; une vente de chaque côté ; clôtures échangées et consolidées | Les catégories portent les mêmes identifiants et les mêmes prix des deux côtés ; le consolidé montre une colonne par poste et un total juste ; réimporter la même fiche **remplace** la ligne au lieu de la doubler (D57) |
| 25 | Importer **sa propre** clôture, puis une fiche retouchée à la main (un total modifié dans le JSON) | Les deux sont **refusées** nommément : la sienne parce que c'est soi, l'autre parce que les totaux ne retombent pas (D67). Aucune vente étrangère n'entre dans `sales` |
| 26 | Classeur Excel de la clôture, ouvert dans Excel | Deux onglets ; les totaux du premier se refont à la main depuis le second ; une catégorie nommée `=VIP` s'affiche en texte, pas en formule |

### Parcours de licence (à partir de 2.5.0)

Sur VM, en même temps que les parcours 1 à 16. **Prérequis** : `EMBEDDED_PUBLIC_KEY` renseignée dans le binaire testé, et trois fichiers émis d'avance avec `tools/licence/index.html` — une licence « organisation, les deux espaces », une « organisation, billetterie seule », et une copie de la première dont **un octet du payload** a été modifié au bloc-notes. Sans la clé embarquée, les parcours 29 à 31 n'ont pas de sens : tout est refusé, et à raison.

| # | Parcours | Critère de réussite |
|---|---|---|
| 27 | Mise à jour d'un poste 2.4.2 **rempli** : migration 16, licence héritée (D74) | Les deux espaces restent ouverts, **aucun** écran d'offre, aucune mention d'essai ; Préférences > Licence dit « installation antérieure à la licence — aucun fichier n'a été importé sur ce poste » |
| 28 | Installation **neuve**, sans licence | Sous le numéro de version : « Essai — 30 jours » ; les deux espaces s'ouvrent et la saisie passe des deux côtés |
| 29 | Importer la licence « billetterie seule » depuis Préférences > Licence | Accusé « Licence de … installée » ; le menu bascule sur Billetterie ; `/caisse` s'ouvre ; l'accueil ne montre **pas** l'offre mais la liste des soirées ; l'entrée « Inscriptions » reste proposée dans la bascule et mène à l'écran d'offre, qui nomme l'organisation et ce que l'espace ferait — **jamais** une page d'erreur |
| 30 | Importer la licence **trafiquée** | Refus nommé sous le bouton, en une phrase lisible ; la licence précédente est **toujours en place** et les espaces n'ont pas bougé |
| 31 | Importer la licence « les deux espaces » par-dessus, puis **« Tout effacer »** | Les deux espaces s'ouvrent ; après l'effacement et le redémarrage, Préférences > Licence montre encore la même organisation (D70) — effacer ses données n'est pas résilier |
| 32 | Sauvegarder, ajouter une inscription, restaurer | La licence et l'âge de l'essai suivent la base : même organisation après restauration, et le compte à rebours ne repart pas de 30 |
| 33 | **Lecture seule** : importer une licence datée d'hier (`--expires` la veille), relancer | Bandeau permanent en haut de chaque page, qui nomme la cause puis promet la lecture ; « Nouvelle inscription » mène à un écran « Saisie fermée » au lieu du formulaire ; « Encaisser » est grisé. **Mais** : la liste s'affiche, la recherche marche, l'export Excel sort, un ticket se réimprime, la clôture s'ouvre, la sauvegarde s'écrit, et Préférences > Licence accepte une nouvelle licence qui rouvre tout sans redémarrer |
| 34 | **Horloge reculée** : sur un poste en essai, reculer la date Windows d'un mois, relancer | Le nombre de jours restants ne remonte pas (D73). Le remettre à l'heure ne casse rien |

Le 27 est le plus important des huit : c'est le parcours qui dit si la mise à jour a retiré à un client payant ce qui marchait la veille (R16). Un KO ici n'est pas un défaut d'affichage, c'est un rappel de version.

Le 20 n'est pas un critère binaire mais une **mesure à rapporter** : c'est le seul chiffre qui dira si la caisse tient une file d'entrée. Le noter dans le ticket de release, même s'il est bon.



Un seul KO = NO-GO : ne pas publier (ou, pour le 13, appliquer le §5), ouvrir un ticket, nouveau tag après correctif. Une pre-release (`-rc.N`) n'est pas vue par l'updater : le poste pilote la reçoit par le setup.exe (parcours 14 et 15), le 13 se fait sur la version stable.

## 4. Publier
7. `gh workflow run publish-release.yml -f tag=vX.Y.Z` (ou Actions > Publier une release). Le job revalide le brouillon, publie (`--latest`, ou pre-release si `-`) et vérifie que les deux endpoints updater servent `X.Y.Z`.
   **Jamais par le bouton « Publish release » de la page GitHub** : il publie sans revalider le brouillon ni vérifier les endpoints, et le workflow lancé ensuite échoue sur « n'est pas un brouillon » (vécu deux fois sur le cycle 2.2.0). Le bouton ne sert qu'une chose : rien.
8. Poste pilote : parcours 13 du §3 (mise à jour par l'updater). Puis prévenir les opérateurs.

## 5. Rollback
L'updater ne rétrograde jamais, et une base migrée ne s'ouvre plus avec une version antérieure (sqlx refuse une migration inconnue).
9. **Avant que les postes se mettent à jour** : `gh release edit vX.Y.Z --draft=true`, puis `gh release edit vPRECEDENTE --latest`. Contrôle : `curl -sL https://github.com/badStephane/actio/releases/latest/download/latest.json | jq .version` affiche la précédente.
10. **Postes déjà mis à jour, app utilisable** : ne pas rétrograder. Publier `vX.Y.(Z+1)` corrigé en conservant **toutes** les migrations livrées.
11. **Poste inutilisable** (après l'étape 9, sinon l'updater repropose la version fautive) :
    1. Fermer Actio (vérifier dans le Gestionnaire des tâches qu'il ne tourne plus).
    2. Ouvrir `%APPDATA%\com.badstephane.gestion-inscription\` dans l'Explorateur.
    3. Créer un dossier `avant-rollback` et y **déplacer** `inscriptions.db` et tout `inscriptions.db-journal`, `-wal`, `-shm` (un journal resté en place corromprait la base restaurée).
    4. Dans `backups\`, prendre en priorité `pre-upgrade_v<précédente>_to_vX.Y.Z_*.db` (`pre-upgrade_vprecedente_to_v2.1.0_*.db` pour le passage depuis 2.0.2) : copie hors rotation faite juste avant les migrations de X.Y.Z, au schéma précédent avec toutes les données. Repli seulement si elle manque : le plus ancien `auto_*_vX.Y.Z.db`, sinon le plus récent `auto_*_v<précédente>.db` (perte de la dernière session).
    5. Désinstaller Actio (case « Delete the application data » non cochée), puis installer le setup.exe de la version précédente (page de sa release). Depuis 2.1.0 le nom a changé : sans cette désinstallation, 2.0.2 s'installerait à côté d'Actio.
    6. Copier la sauvegarde choisie dans `%APPDATA%\com.badstephane.gestion-inscription\` et la renommer `inscriptions.db`.
    7. Lancer l'app, comparer le nombre d'inscriptions avec la dernière liste connue. Logs : `%LOCALAPPDATA%\com.badstephane.gestion-inscription\logs\actio.log`.
12. **Clé de signature exposée** : nouvelle paire, release signée avec l'ancienne clé portant la nouvelle `pubkey`, puis rotation des secrets.
