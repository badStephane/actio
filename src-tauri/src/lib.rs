mod backup;
mod commands;
pub mod licence;
#[cfg(test)]
mod migration_tests;
mod schema;

use tauri_plugin_sql::{Migration, MigrationKind};

/// URL de la base telle que la voit tauri-plugin-sql (fichier dans `app_config_dir`).
pub const DB_URL: &str = "sqlite:inscriptions.db";
/// Nom du fichier de base dans `app_config_dir`.
pub const DB_FILE_NAME: &str = "inscriptions.db";

/// Liste complète des migrations, dans l'ordre.
/// Les versions 1 à 9 sont livrées sur les postes : leur texte SQL ne doit JAMAIS changer
/// (sqlx compare une somme SHA-384 du SQL et refuse de démarrer si elle diffère).
pub fn migrations() -> Vec<Migration> {
  vec![
    Migration {
      version: 1,
      description: "create_registrations_table",
      sql: "CREATE TABLE IF NOT EXISTS registrations (
              id TEXT PRIMARY KEY NOT NULL,
              first_name TEXT NOT NULL,
              last_name TEXT NOT NULL,
              address TEXT NOT NULL,
              registration_date TEXT NOT NULL,
              payment_type TEXT NOT NULL CHECK(payment_type IN ('wave','cash')),
              created_at INTEGER NOT NULL
            );",
      kind: MigrationKind::Up,
    },
    Migration {
      version: 2,
      description: "add_phone_email_amount",
      sql: "ALTER TABLE registrations ADD COLUMN phone TEXT NOT NULL DEFAULT '';
            ALTER TABLE registrations ADD COLUMN email TEXT;
            ALTER TABLE registrations ADD COLUMN amount REAL NOT NULL DEFAULT 0;",
      kind: MigrationKind::Up,
    },
    Migration {
      version: 3,
      description: "create_auth_settings_table",
      sql: "CREATE TABLE IF NOT EXISTS auth_settings (
              id INTEGER PRIMARY KEY CHECK (id = 1),
              password_hash TEXT NOT NULL,
              salt TEXT NOT NULL,
              iterations INTEGER NOT NULL,
              created_at INTEGER NOT NULL
            );",
      kind: MigrationKind::Up,
    },
    Migration {
      version: 4,
      description: "add_recovery_code_columns",
      sql: "ALTER TABLE auth_settings ADD COLUMN recovery_hash TEXT;
            ALTER TABLE auth_settings ADD COLUMN recovery_salt TEXT;
            ALTER TABLE auth_settings ADD COLUMN recovery_iterations INTEGER;",
      kind: MigrationKind::Up,
    },
    Migration {
      version: 5,
      description: "create_activities_and_link_registrations",
      sql: "CREATE TABLE IF NOT EXISTS activities (
              id TEXT PRIMARY KEY NOT NULL,
              name TEXT NOT NULL,
              color TEXT NOT NULL DEFAULT '#3b82f6',
              event_date TEXT,
              default_amount REAL,
              archived_at INTEGER,
              created_at INTEGER NOT NULL
            );
            INSERT INTO activities (id, name, color, created_at)
            VALUES ('00000000-0000-0000-0000-000000000001', 'Inscriptions générales', '#3b82f6', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
            ALTER TABLE registrations ADD COLUMN activity_id TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';",
      kind: MigrationKind::Up,
    },
    Migration {
      version: 6,
      description: "drop_email_from_registrations",
      sql: "ALTER TABLE registrations DROP COLUMN email;",
      kind: MigrationKind::Up,
    },
    Migration {
      version: 7,
      description: "add_orange_money_payment_type",
      sql: "CREATE TABLE registrations_new (
              id TEXT PRIMARY KEY NOT NULL,
              first_name TEXT NOT NULL,
              last_name TEXT NOT NULL,
              phone TEXT NOT NULL DEFAULT '',
              address TEXT NOT NULL,
              registration_date TEXT NOT NULL,
              payment_type TEXT NOT NULL CHECK(payment_type IN ('wave','cash','orange_money')),
              amount REAL NOT NULL DEFAULT 0,
              activity_id TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
              created_at INTEGER NOT NULL
            );
            INSERT INTO registrations_new (id, first_name, last_name, phone, address, registration_date, payment_type, amount, activity_id, created_at)
              SELECT id, first_name, last_name, phone, address, registration_date, payment_type, amount, activity_id, created_at FROM registrations;
            DROP TABLE registrations;
            ALTER TABLE registrations_new RENAME TO registrations;",
      kind: MigrationKind::Up,
    },
    Migration {
      version: 8,
      description: "create_audit_events_table",
      sql: "CREATE TABLE IF NOT EXISTS audit_events (
              id TEXT PRIMARY KEY NOT NULL,
              event_type TEXT NOT NULL CHECK(event_type IN ('created','updated','deleted','archived','unarchived')),
              entity_type TEXT NOT NULL CHECK(entity_type IN ('registration','activity')),
              entity_id TEXT NOT NULL,
              summary TEXT NOT NULL,
              details TEXT,
              created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS audit_events_created_at_idx ON audit_events (created_at DESC);",
      kind: MigrationKind::Up,
    },
    Migration {
      version: 9,
      description: "create_contacts_directory_table",
      sql: "CREATE TABLE IF NOT EXISTS contacts (
              id TEXT PRIMARY KEY NOT NULL,
              last_name TEXT NOT NULL,
              first_name TEXT NOT NULL,
              phone TEXT NOT NULL DEFAULT '',
              address TEXT NOT NULL DEFAULT '',
              source TEXT,
              created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS contacts_last_first_idx ON contacts (last_name, first_name);
            CREATE INDEX IF NOT EXISTS contacts_phone_idx ON contacts (phone);",
      kind: MigrationKind::Up,
    },
    Migration {
      version: 10,
      description: "audit_events_system_types_and_immutability",
      sql: schema::MIGRATION_10_AUDIT,
      kind: MigrationKind::Up,
    },
    Migration {
      version: 11,
      description: "registrations_integer_amount_and_activity_fk",
      sql: schema::MIGRATION_11_REGISTRATIONS,
      kind: MigrationKind::Up,
    },
    Migration {
      version: 12,
      description: "auth_failed_attempts_backoff",
      sql: schema::MIGRATION_12_AUTH_BACKOFF,
      kind: MigrationKind::Up,
    },
    Migration {
      version: 13,
      description: "receipts_and_print_audit_types",
      sql: schema::MIGRATION_13_RECEIPTS,
      kind: MigrationKind::Up,
    },
    Migration {
      version: 14,
      description: "receipt_template",
      sql: schema::MIGRATION_14_RECEIPT_TEMPLATE,
      kind: MigrationKind::Up,
    },
    Migration {
      version: 15,
      description: "billetterie_sales_and_ticket_types",
      sql: schema::MIGRATION_15_BILLETTERIE,
      kind: MigrationKind::Up,
    },
    Migration {
      version: 16,
      description: "licence_and_install_identity",
      sql: schema::MIGRATION_16_LICENCE,
      kind: MigrationKind::Up,
    },
    Migration {
      version: 17,
      description: "licence_major",
      sql: schema::MIGRATION_17_LICENCE_MAJOR,
      kind: MigrationKind::Up,
    },
  ]
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {

  tauri::Builder::default()
    .plugin(log_plugin())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
    .plugin(tauri_plugin_process::init())
    .plugin(
      tauri_plugin_sql::Builder::default()
        .add_migrations(DB_URL, migrations())
        .build(),
    )
    .invoke_handler(tauri::generate_handler![
      commands::export_database,
      commands::export_json_file,
      commands::import_json_file,
      commands::restore_database,
      commands::reset_app_data,
      commands::list_auto_backups,
      commands::licence_verify,
    ])
    .setup(|app| {
      // La base n'est pas préchargée : le front l'ouvre (et la migre) après ce hook.
      // La copie de sécurité précède donc toute migration.
      if let Err(e) = backup::startup_backup(app.handle()) {
        log::error!("sauvegarde automatique au démarrage impossible : {e}");
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}

/// Journal fichier : niveau Info en debug (console + fichier), Warn en release,
/// dans le dossier de logs de l'app, 3 fichiers de 1 Mo maximum.
fn log_plugin<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
  use tauri_plugin_log::{RotationStrategy, Target, TargetKind};
  const LOG_MAX_FILE_BYTES: u128 = 1_000_000;
  const LOG_KEEP_FILES: usize = 3;
  let level = if cfg!(debug_assertions) {
    log::LevelFilter::Info
  } else {
    log::LevelFilter::Warn
  };
  let mut targets = vec![Target::new(TargetKind::LogDir {
    file_name: Some("actio".into()),
  })];
  if cfg!(debug_assertions) {
    targets.push(Target::new(TargetKind::Stdout));
  }
  tauri_plugin_log::Builder::default()
    .targets(targets)
    .level(level)
    .max_file_size(LOG_MAX_FILE_BYTES)
    .rotation_strategy(RotationStrategy::KeepSome(LOG_KEEP_FILES))
    .build()
}
