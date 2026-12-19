//! SQL des migrations 10 et suivantes. Une fois livrée, une migration ne change plus jamais
//! (sqlx vérifie la somme SHA-384 du texte). Toute évolution passe par une nouvelle version.
//!
//! sqlx exécute chaque migration dans une transaction, avec `PRAGMA foreign_keys = ON`
//! (posé à l'ouverture de chaque connexion par sqlx-sqlite) : une migration réussit en entier
//! ou n'est pas appliquée du tout.

/// Journal d'audit : types d'événements système, entité `system`, interdiction de l'UPDATE.
/// Les lignes existantes sont copiées à l'identique.
pub const MIGRATION_10_AUDIT: &str = "CREATE TABLE audit_events_v10 (
  id TEXT PRIMARY KEY NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('created','updated','deleted','archived','unarchived','imported','restored','backup_exported','reset','password_changed','recovery_used','audit_cleared')),
  entity_type TEXT NOT NULL CHECK(entity_type IN ('registration','activity','system')),
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  details TEXT,
  created_at INTEGER NOT NULL
);
INSERT INTO audit_events_v10 (id, event_type, entity_type, entity_id, summary, details, created_at)
  SELECT id, event_type, entity_type, entity_id, summary, details, created_at FROM audit_events;
DROP TABLE audit_events;
ALTER TABLE audit_events_v10 RENAME TO audit_events;
CREATE INDEX IF NOT EXISTS audit_events_created_at_idx ON audit_events (created_at DESC);
CREATE TRIGGER audit_events_no_update BEFORE UPDATE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_IMMUTABLE');
END;";

/// Inscriptions : montant entier >= 0, clé étrangère vers activities (ON DELETE RESTRICT), index.
/// Aucune ligne n'est supprimée et aucune valeur ne disparaît :
/// - montant non entier (avenant A1 : trace probable d'un « 1,500 » mal lu à l'import) : la valeur
///   d'origine est d'abord copiée dans `amount_review` (reason = 'non_integer'), puis convertie en
///   `ROUND(amount * 1000)` si elle est < 1000, sinon en `ROUND(amount)` ;
/// - montant négatif ou non numérique : ramené à 0 ;
/// - inscription orpheline (activité supprimée) : rattachée à l'activité par défaut.
///
/// Chaque valeur modifiée laisse en plus un événement `updated` dans audit_events
/// (`details` = migration, champ, ancienne et nouvelle valeur).
pub const MIGRATION_11_REGISTRATIONS: &str = "CREATE TABLE IF NOT EXISTS amount_review (
  registration_id TEXT PRIMARY KEY NOT NULL,
  original_amount REAL NOT NULL,
  reason TEXT NOT NULL,
  reviewed_at INTEGER
);
INSERT INTO amount_review (registration_id, original_amount, reason, reviewed_at)
  SELECT id, amount, 'non_integer', NULL FROM registrations
  WHERE typeof(amount) IN ('integer', 'real') AND amount != CAST(amount AS INTEGER);
INSERT OR IGNORE INTO activities (id, name, color, created_at)
  VALUES ('00000000-0000-0000-0000-000000000001', 'Inscriptions générales', '#3b82f6', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
INSERT INTO audit_events (id, event_type, entity_type, entity_id, summary, details, created_at)
  SELECT lower(hex(randomblob(16))), 'updated', 'registration', r.id,
         r.last_name || ' ' || r.first_name || ' · rattachée à l''activité par défaut (activité introuvable)',
         json_object('migration', 11, 'field', 'activity_id', 'oldValue', r.activity_id, 'newValue', '00000000-0000-0000-0000-000000000001'),
         CAST(strftime('%s', 'now') AS INTEGER) * 1000
  FROM registrations r
  WHERE r.activity_id IS NULL OR r.activity_id NOT IN (SELECT id FROM activities);
UPDATE registrations SET activity_id = '00000000-0000-0000-0000-000000000001'
  WHERE activity_id IS NULL OR activity_id NOT IN (SELECT id FROM activities);
INSERT INTO audit_events (id, event_type, entity_type, entity_id, summary, details, created_at)
  SELECT lower(hex(randomblob(16))), 'updated', 'registration', r.id,
         r.last_name || ' ' || r.first_name || ' · montant corrigé lors de la mise à jour : ' || quote(r.amount) || ' devient ' || (CASE WHEN typeof(r.amount) NOT IN ('integer', 'real') OR r.amount < 0 THEN 0 WHEN r.amount != CAST(r.amount AS INTEGER) AND r.amount < 1000 THEN CAST(ROUND(r.amount * 1000) AS INTEGER) ELSE CAST(ROUND(r.amount) AS INTEGER) END),
         json_object('migration', 11, 'field', 'amount', 'oldValue', r.amount, 'newValue', CASE WHEN typeof(r.amount) NOT IN ('integer', 'real') OR r.amount < 0 THEN 0 WHEN r.amount != CAST(r.amount AS INTEGER) AND r.amount < 1000 THEN CAST(ROUND(r.amount * 1000) AS INTEGER) ELSE CAST(ROUND(r.amount) AS INTEGER) END),
         CAST(strftime('%s', 'now') AS INTEGER) * 1000
  FROM registrations r
  WHERE NOT (typeof(r.amount) IN ('integer', 'real') AND r.amount >= 0 AND r.amount = CAST(r.amount AS INTEGER));
CREATE TABLE registrations_v11 (
  id TEXT PRIMARY KEY NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL,
  registration_date TEXT NOT NULL,
  payment_type TEXT NOT NULL CHECK(payment_type IN ('wave','cash','orange_money')),
  amount INTEGER NOT NULL CHECK(typeof(amount) = 'integer' AND amount >= 0),
  activity_id TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES activities(id) ON DELETE RESTRICT,
  created_at INTEGER NOT NULL
);
INSERT INTO registrations_v11 (id, first_name, last_name, phone, address, registration_date, payment_type, amount, activity_id, created_at)
  SELECT r.id, r.first_name, r.last_name, r.phone, r.address, r.registration_date, r.payment_type,
         CASE WHEN typeof(r.amount) NOT IN ('integer', 'real') OR r.amount < 0 THEN 0 WHEN r.amount != CAST(r.amount AS INTEGER) AND r.amount < 1000 THEN CAST(ROUND(r.amount * 1000) AS INTEGER) ELSE CAST(ROUND(r.amount) AS INTEGER) END,
         r.activity_id, r.created_at
  FROM registrations r;
DROP TABLE registrations;
ALTER TABLE registrations_v11 RENAME TO registrations;
CREATE INDEX IF NOT EXISTS registrations_activity_id_idx ON registrations (activity_id);
CREATE INDEX IF NOT EXISTS registrations_created_at_idx ON registrations (created_at DESC);";

/// Compteur d'échecs de déverrouillage persistant (mot de passe et code de récupération)
/// et date de fin de blocage (ms epoch), pour le backoff exponentiel.
pub const MIGRATION_12_AUTH_BACKOFF: &str = "ALTER TABLE auth_settings ADD COLUMN failed_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE auth_settings ADD COLUMN locked_until INTEGER;";

/// Reçus de paiement (pièces comptables) et élargissement de l'historique.
///
/// Un reçu est IMMUABLE : il porte un instantané JSON des valeurs au moment de l'émission et ne
/// relit jamais l'inscription. Corriger un montant demain ne doit pas réécrire le papier déjà
/// remis hier. Un déclencheur refuse toute écriture sur les colonnes du reçu ; seul
/// `print_count` bouge, pour marquer les réimpressions en DUPLICATA.
///
/// `registration_id` est NULLABLE avec ON DELETE SET NULL : supprimer une inscription détache le
/// reçu sans le détruire. Une pièce comptable ne disparaît pas parce qu'on a corrigé une liste ;
/// l'instantané suffit à la relire.
///
/// `registration_id` est donc HORS du déclencheur d'immuabilité, et ce n'est pas un oubli :
/// vérifié en 3.54, l'action ON DELETE SET NULL déclenche un `BEFORE UPDATE OF registration_id`
/// quel que soit `recursive_triggers`, et l'ABORT annule le DELETE entier — une inscription
/// ayant un reçu deviendrait impossible à supprimer. Le lien n'a de toute façon pas de valeur
/// probante : ce qui a été imprimé vit dans `snapshot`, lui gelé.
///
/// `audit_events` est reconstruite (SQLite ne sait pas modifier une contrainte CHECK) pour
/// accepter `printed` / `reprinted` et l'entité `receipt`. L'index et le déclencheur
/// d'immuabilité, perdus avec la table, sont recréés — même patron que la migration 10.
pub const MIGRATION_13_RECEIPTS: &str = "CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY NOT NULL,
  number INTEGER NOT NULL UNIQUE,
  registration_id TEXT REFERENCES registrations(id) ON DELETE SET NULL,
  snapshot TEXT NOT NULL,
  issued_at INTEGER NOT NULL,
  print_count INTEGER NOT NULL DEFAULT 0
);
-- UNIQUE et non simple index : un paiement, un reçu. Deux clics sur « Imprimer » ne doivent
-- pas consommer deux numéros pour la même inscription. SQLite tolère plusieurs NULL dans un
-- index unique, donc les reçus détachés (inscription supprimée) cohabitent sans conflit.
CREATE UNIQUE INDEX IF NOT EXISTS receipts_registration_id_idx ON receipts (registration_id);
CREATE INDEX IF NOT EXISTS receipts_issued_at_idx ON receipts (issued_at DESC);
CREATE TRIGGER IF NOT EXISTS receipts_immutable
BEFORE UPDATE OF id, number, snapshot, issued_at ON receipts
BEGIN
  SELECT RAISE(ABORT, 'RECEIPT_IMMUTABLE');
END;
CREATE TABLE audit_events_v13 (
  id TEXT PRIMARY KEY NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('created','updated','deleted','archived','unarchived','imported','restored','backup_exported','reset','password_changed','recovery_used','audit_cleared','printed','reprinted')),
  entity_type TEXT NOT NULL CHECK(entity_type IN ('registration','activity','system','receipt')),
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  details TEXT,
  created_at INTEGER NOT NULL
);
INSERT INTO audit_events_v13 (id, event_type, entity_type, entity_id, summary, details, created_at)
  SELECT id, event_type, entity_type, entity_id, summary, details, created_at FROM audit_events;
DROP TABLE audit_events;
ALTER TABLE audit_events_v13 RENAME TO audit_events;
CREATE INDEX IF NOT EXISTS audit_events_created_at_idx ON audit_events (created_at DESC);
CREATE TRIGGER audit_events_no_update BEFORE UPDATE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_IMMUTABLE');
END;";

/// Gabarit du reçu : la papeterie du poste, réglable par l'opérateur (lot 2).
///
/// Une seule ligne (`id = 1`, même patron qu'`auth_settings`) : c'est un réglage, pas une
/// collection. Elle est semée par la migration avec les valeurs du lot 1, en `INSERT OR IGNORE`
/// pour qu'un redémarrage ne réécrive jamais un gabarit déjà réglé.
///
/// Les invariants vivent ici et non dans le code appelant :
/// - `width_mm` dans le catalogue des papiers connus (58 ou 80) ;
/// - `header_lines` / `footer_lines` sont des TABLEAUX JSON, ce sur quoi le TS se fie pour les
///   relire — `json_valid` seul ne suffit pas, un objet est du JSON valide ;
/// - les bascules valent 0 ou 1, jamais autre chose ;
/// - le logo est une URL de données PNG ou JPEG, plafonnée à 256 ko. Pas de SVG : du script peut
///   y vivre, et le thermique ne le rendrait pas mieux. Le plafond double
///   `MAX_LOGO_DATA_URL_CHARS` côté TS ; celui-ci est le dernier rempart.
///
/// Le logo est stocké en base, donc emporté par la sauvegarde (un `VACUUM INTO` du fichier) :
/// une restauration est précisément le moment où l'en-tête d'une organisation doit revenir.
pub const MIGRATION_14_RECEIPT_TEMPLATE: &str = "CREATE TABLE IF NOT EXISTS receipt_template (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  width_mm INTEGER NOT NULL CHECK(width_mm IN (58, 80)),
  header_lines TEXT NOT NULL CHECK(json_valid(header_lines) AND json_type(header_lines) = 'array'),
  footer_lines TEXT NOT NULL CHECK(json_valid(footer_lines) AND json_type(footer_lines) = 'array'),
  logo_data_url TEXT CHECK(logo_data_url IS NULL OR (
    length(logo_data_url) <= 262144
    AND (logo_data_url LIKE 'data:image/png;base64,%' OR logo_data_url LIKE 'data:image/jpeg;base64,%')
  )),
  show_qr INTEGER NOT NULL CHECK(show_qr IN (0, 1)),
  show_phone INTEGER NOT NULL CHECK(show_phone IN (0, 1)),
  show_address INTEGER NOT NULL CHECK(show_address IN (0, 1)),
  show_payment INTEGER NOT NULL CHECK(show_payment IN (0, 1)),
  updated_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO receipt_template
  (id, width_mm, header_lines, footer_lines, logo_data_url, show_qr, show_phone, show_address, show_payment, updated_at)
  VALUES (1, 58, json_array('REÇU DE PAIEMENT'), json_array('Merci de conserver ce reçu.'), NULL, 1, 1, 1, 1,
          CAST(strftime('%s', 'now') AS INTEGER) * 1000);";

/// Billetterie de soirée : vendre des tickets à l'entrée, par poste, et clôturer (lot A).
///
/// La soirée est une ACTIVITÉ portant `kind = 'billetterie'` (D52). Vérifié en SQLite 3.54 (la
/// version embarquée) : `ADD COLUMN` accepte un CHECK, et les lignes existantes prennent le
/// défaut sans être contrôlées — pas de reconstruction d'`activities`, donc.
///
/// Une vente est une pièce comptable, même patron que le reçu (migration 13) :
/// - `snapshot` est GELÉ : la soirée et le détail des lignes, recopiés, jamais relus ailleurs ;
/// - ce qui sert à AGRÉGER vit en colonnes (`post_code`, `payment_type`, `total`, `sold_at`), et
///   le déclencheur les gèle aussi : la clôture compte sur des colonnes, pas sur du JSON relu ;
/// - `print_count`, `voided_at` et `void_reason` restent HORS du déclencheur. Une vente ne se
///   modifie pas, elle s'ANNULE (D53) : la ligne reste, sort des totaux, et compte dans les
///   annulations de la clôture. À 2 h du matin, une erreur de caisse arrive.
///
/// Pas de table de lignes : les lignes vivent dans l'instantané gelé, et `json_each` les agrège
/// en SQL (vérifié). Une table de plus aurait créé une vente sans ses lignes le jour où le
/// deuxième INSERT échoue, et deux vérités à tenir d'accord.
///
/// `activity_id` est en ON DELETE RESTRICT, comme `registrations.activity_id` (migration 11) :
/// une soirée qui a des ventes s'archive, elle ne se supprime pas. Sa clôture doit rester
/// calculable, et c'est aussi ce qui évite qu'un ON DELETE SET NULL ne déclenche un
/// `BEFORE UPDATE` d'immuabilité et ne rende la soirée indestructible (piège de la migration 13).
///
/// `cash_post` est la ligne unique d'identité du poste (patron d'`auth_settings`) : le code court
/// s'imprime sur chaque ticket, le libellé nomme le vendeur dans la clôture. Elle n'est PAS semée :
/// tant que l'opérateur ne l'a pas réglée, la caisse refuse d'encaisser — une vente sans poste
/// identifiable ne se consolide pas.
///
/// `audit_events` est reconstruite (SQLite ne sait pas modifier une contrainte CHECK) pour
/// accepter l'événement `voided` et l'entité `sale`. Troisième reconstruction, même patron que
/// les migrations 10 et 13 : index et déclencheur d'immuabilité recréés.
pub const MIGRATION_15_BILLETTERIE: &str = "ALTER TABLE activities ADD COLUMN kind TEXT NOT NULL DEFAULT 'inscription'
  CHECK (kind IN ('inscription', 'billetterie'));
CREATE TABLE IF NOT EXISTS cash_post (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  code TEXT NOT NULL CHECK (length(code) BETWEEN 1 AND 8 AND code GLOB '[A-Z0-9-]*'),
  label TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ticket_types (
  id TEXT PRIMARY KEY NOT NULL,
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 24),
  unit_price INTEGER NOT NULL CHECK (typeof(unit_price) = 'integer' AND unit_price >= 0),
  color TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  received_qty INTEGER CHECK (received_qty IS NULL OR (typeof(received_qty) = 'integer' AND received_qty >= 0)),
  archived_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ticket_types_activity_idx ON ticket_types (activity_id, sort_order);
CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY NOT NULL,
  number INTEGER NOT NULL UNIQUE,
  post_code TEXT NOT NULL CHECK (length(post_code) BETWEEN 1 AND 8),
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE RESTRICT,
  snapshot TEXT NOT NULL CHECK (json_valid(snapshot) AND json_extract(snapshot, '$.kind') = 'sale'),
  payment_type TEXT NOT NULL CHECK (payment_type IN ('wave','cash','orange_money')),
  total INTEGER NOT NULL CHECK (typeof(total) = 'integer' AND total >= 0),
  sold_at INTEGER NOT NULL,
  print_count INTEGER NOT NULL DEFAULT 0,
  voided_at INTEGER,
  void_reason TEXT
);
CREATE INDEX IF NOT EXISTS sales_sold_at_idx ON sales (sold_at DESC);
CREATE INDEX IF NOT EXISTS sales_activity_idx ON sales (activity_id, sold_at DESC);
CREATE TRIGGER IF NOT EXISTS sales_immutable
BEFORE UPDATE OF id, number, post_code, snapshot, payment_type, total, sold_at ON sales
BEGIN
  SELECT RAISE(ABORT, 'SALE_IMMUTABLE');
END;
CREATE TABLE IF NOT EXISTS imported_closures (
  post_code TEXT NOT NULL,
  activity_id TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  imported_at INTEGER NOT NULL,
  PRIMARY KEY (post_code, activity_id)
);
CREATE TABLE audit_events_v15 (
  id TEXT PRIMARY KEY NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('created','updated','deleted','archived','unarchived','imported','restored','backup_exported','reset','password_changed','recovery_used','audit_cleared','printed','reprinted','voided')),
  entity_type TEXT NOT NULL CHECK(entity_type IN ('registration','activity','system','receipt','sale')),
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  details TEXT,
  created_at INTEGER NOT NULL
);
INSERT INTO audit_events_v15 (id, event_type, entity_type, entity_id, summary, details, created_at)
  SELECT id, event_type, entity_type, entity_id, summary, details, created_at FROM audit_events;
DROP TABLE audit_events;
ALTER TABLE audit_events_v15 RENAME TO audit_events;
CREATE INDEX IF NOT EXISTS audit_events_created_at_idx ON audit_events (created_at DESC);
CREATE TRIGGER audit_events_no_update BEFORE UPDATE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_IMMUTABLE');
END;";

/// Migration 16 — la licence et l'identité de l'installation.
///
/// `licence` est une ligne unique, patron d'`auth_settings` et de `cash_post`. Elle n'est PAS
/// listée dans la purge de `purge_all` : « Tout effacer » la conserve comme il conserve le code
/// du poste (D70). Effacer ses données n'est pas résilier son abonnement — si vous ajoutez cette
/// table à la purge, vous retirez à un client ce qu'il a payé.
///
/// `payload` est la vérité : c'est la chaîne signée, telle qu'elle est arrivée. Les colonnes
/// `organisation`, `kind`, `posts`, `spaces` et `expires_at` en sont des copies de confort, pour
/// afficher et filtrer sans reparser. Elles ne décident jamais rien ; la vérification relit
/// toujours `payload` et `signature` (`licence.rs`).
///
/// `source` distingue les deux origines. Une licence `fichier` est signée et vérifiable. Une
/// licence `heritee` est posée par CETTE migration, sans signature, dans toute base déjà en
/// service : on ne retire pas par une mise à jour ce qui marchait la veille (D74). Le test
/// d'ancienneté porte sur des traces d'usage — un mot de passe, des inscriptions, des ventes,
/// des contacts, des reçus. Une installation neuve qui n'a jamais servi n'en a aucune, et
/// démarre donc sans licence, ce qui est exactement ce qu'on veut.
///
/// `clock_high_water` est le cliquet d'horloge (D73) : la date la plus avancée jamais vue. Sans
/// réseau, la date vient de la machine, et la machine peut mentir — reculer l'horloge ne doit pas
/// ressusciter une licence échue.
///
/// `install_identity` nomme CETTE installation. Elle voyage avec la base, donc une sauvegarde
/// restaurée garde son identité, et deux postes clonés depuis la même base se ressemblent — c'est
/// ce qui permettra à la consolidation de les distinguer d'un poste légitime (D80).
pub const MIGRATION_16_LICENCE: &str = "CREATE TABLE IF NOT EXISTS install_identity (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  install_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO install_identity (id, install_id, created_at)
  VALUES (1, lower(hex(randomblob(16))), CAST(strftime('%s', 'now') AS INTEGER) * 1000);
CREATE TABLE IF NOT EXISTS licence (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  source TEXT NOT NULL CHECK (source IN ('fichier', 'heritee')),
  payload TEXT NOT NULL,
  signature TEXT NOT NULL,
  organisation TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('organisation', 'poste')),
  posts INTEGER,
  spaces TEXT NOT NULL,
  expires_at INTEGER,
  installed_at INTEGER NOT NULL,
  clock_high_water INTEGER NOT NULL,
  CHECK (
    source = 'heritee'
    OR (kind = 'poste' AND posts IS NULL)
    OR (kind = 'organisation' AND posts IS NOT NULL AND posts >= 1)
  )
);
INSERT OR IGNORE INTO licence (
  id, source, payload, signature, organisation, kind, posts, spaces, expires_at,
  installed_at, clock_high_water
)
SELECT 1, 'heritee', '', '', 'Installation antérieure', 'organisation', NULL,
  'inscriptions,billetterie', NULL,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE EXISTS (SELECT 1 FROM auth_settings)
   OR EXISTS (SELECT 1 FROM registrations)
   OR EXISTS (SELECT 1 FROM sales)
   OR EXISTS (SELECT 1 FROM contacts)
   OR EXISTS (SELECT 1 FROM receipts);";

/// Migration 17 : ce que la licence couvre, et le cliquet d'horloge de l'installation.
///
/// **`licence.major`** — la version majeure d'Actio que la licence couvre, perpétuellement (D86).
/// Défaut `2` plutôt que `NULL` : cette migration tourne à l'époque des 2.x, donc toute ligne qui
/// existait avant elle couvre les 2.x, hier comme dans dix ans. Un `NULL` aurait obligé chaque
/// lecteur à deviner, et deviner du côté permissif revient à offrir la 3.0.
///
/// **`install_identity.clock_high_water`** — la date la plus avancée que cette installation ait
/// jamais vue (D73). Elle vit ici et non dans `licence`, parce que ce qu'elle protège en premier
/// est l'ESSAI, qui court précisément quand il n'y a pas de ligne de licence. Reculer l'horloge
/// ne rend donc pas des jours d'essai.
///
/// `licence.clock_high_water` (migration 16) reste écrite à l'import et garde la date vue ce
/// jour-là, mais ce n'est plus elle qu'on lit pour décider : une seule valeur fait foi, celle de
/// `install_identity`.
///
/// Ces colonnes viennent APRÈS la 16 plutôt que dedans parce qu'une migration livrée ne se
/// réécrit pas : les bases qui l'ont déjà subie et celles qui ne l'ont pas encore subie
/// divergeraient en silence.
pub const MIGRATION_17_LICENCE_MAJOR: &str = "ALTER TABLE licence ADD COLUMN major INTEGER NOT NULL DEFAULT 2;
ALTER TABLE install_identity ADD COLUMN clock_high_water INTEGER NOT NULL DEFAULT 0;
UPDATE install_identity SET clock_high_water = COALESCE((SELECT MAX(clock_high_water) FROM licence), created_at);";
