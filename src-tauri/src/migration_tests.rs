//! Tests des migrations 10+ sur une base au schéma v9 remplie, via le même chemin que
//! tauri-plugin-sql (Migrator sqlx, une transaction par migration, foreign_keys = ON).

use std::path::PathBuf;
use std::str::FromStr;

use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection, SqlitePoolOptions};
use sqlx::{Connection, Executor};

use crate::commands::{app_migrator, purge_all};

const DEFAULT_ACT: &str = "00000000-0000-0000-0000-000000000001";

fn temp_db(name: &str) -> PathBuf {
  let path = std::env::temp_dir().join(format!("actio-test-{name}-{}.db", std::process::id()));
  let _ = std::fs::remove_file(&path);
  path
}

async fn connect(path: &PathBuf) -> SqliteConnection {
  let opts = SqliteConnectOptions::from_str("sqlite:")
    .unwrap()
    .filename(path)
    .create_if_missing(true);
  SqliteConnection::connect_with(&opts).await.unwrap()
}

const SEED_V9: &str = "
INSERT INTO activities (id, name, color, default_amount, created_at) VALUES ('act-a', 'Gala', '#2563eb', 5000, 1);
INSERT INTO activities (id, name, color, default_amount, archived_at, created_at) VALUES ('act-arch', 'Édition 2025', '#9333ea', 2500.5, 2, 1);
INSERT INTO registrations (id, first_name, last_name, phone, address, registration_date, payment_type, amount, activity_id, created_at) VALUES
  ('r1', 'Awa', 'Diop', '77 000 00 01', 'Médina', '2026-05-01', 'wave', 5000.0, 'act-a', 10),
  ('r2', 'Moussa', 'Ndiaye', '77 000 00 02', 'Yoff', '2026-05-02', 'cash', 1500.5, 'act-a', 11),
  ('r3', 'Fatou', 'Sarr', '77 000 00 03', 'Ouakam', '2026-05-03', 'orange_money', 2499.4, 'act-arch', 12),
  ('r4', 'Cheikh', 'Fall', '77 000 00 04', 'Pikine', '2026-05-04', 'cash', 3000, 'activite-supprimee', 13),
  ('r5', 'Khady', 'Mbaye', '77 000 00 05', 'Point E', '2026-05-05', 'wave', -200, 'act-arch', 14),
  ('r6', 'Modou', 'Cissé', '77 000 00 06', 'Almadies', '2026-05-06', 'cash', 0, 'act-a', 15),
  ('r7', 'Ndèye', 'Faye', '77 000 00 07', 'Yoff', '2026-05-07', 'wave', 1.5, 'act-a', 16),
  ('lot1', 'Ibrahima', 'Sow', '77 000 00 08', 'Thiès', '2026-03-04', 'cash', 5, 'act-a', 1700000000123),
  ('lot2', 'Mariama', 'Gueye', '77 000 00 09', 'Thiès', '2026-03-05', 'cash', 5, 'act-a', 1700000000123),
  ('lot3', 'Ousmane', 'Diallo', '77 000 00 10', 'Thiès', '2026-03-06', 'wave', 5, 'act-a', 1700000000456);
INSERT INTO contacts (id, last_name, first_name, phone, address, source, created_at) VALUES
  ('c1', 'Diop', 'Awa', '770000001', 'Médina', 'liste-1', 1),
  ('c2', 'Ba', 'Aïssatou', '770000007', '', NULL, 2);
INSERT INTO audit_events (id, event_type, entity_type, entity_id, summary, details, created_at) VALUES
  ('e1', 'created', 'activity', 'act-a', 'Gala', NULL, 1),
  ('e2', 'created', 'registration', 'r1', 'Diop Awa · 5 000 F', NULL, 10),
  ('e3', 'deleted', 'activity', 'activite-supprimee', 'Ancienne', NULL, 12);
INSERT INTO auth_settings (id, password_hash, salt, iterations, created_at, recovery_hash, recovery_salt, recovery_iterations)
  VALUES (1, 'hash', 'salt', 100000, 1, 'rhash', 'rsalt', 100000);
";

async fn count(conn: &mut SqliteConnection, table: &str) -> i64 {
  sqlx::query_scalar(&format!("SELECT COUNT(*) FROM {table}"))
    .fetch_one(conn)
    .await
    .unwrap()
}

async fn build_v9(path: &PathBuf) -> SqliteConnection {
  let mut conn = connect(path).await;
  app_migrator(Some(9)).run_direct(&mut conn).await.unwrap();
  conn.execute(SEED_V9).await.unwrap();
  conn
}

#[test]
fn migrations_10_to_12_preserve_v9_data() {
  tauri::async_runtime::block_on(async {
    let path = temp_db("migr");
    let mut conn = build_v9(&path).await;
    let before: Vec<i64> = vec![
      count(&mut conn, "registrations").await,
      count(&mut conn, "activities").await,
      count(&mut conn, "contacts").await,
      count(&mut conn, "auth_settings").await,
    ];

    app_migrator(None).run_direct(&mut conn).await.unwrap();
    // Relancer est sans effet (comme au démarrage suivant de l'app).
    app_migrator(None).run_direct(&mut conn).await.unwrap();

    let after: Vec<i64> = vec![
      count(&mut conn, "registrations").await,
      count(&mut conn, "activities").await,
      count(&mut conn, "contacts").await,
      count(&mut conn, "auth_settings").await,
    ];
    assert_eq!(before, vec![10, 3, 2, 1]);
    assert_eq!(after, before, "aucune ligne perdue");

    let amounts: Vec<(String, i64, String)> =
      sqlx::query_as("SELECT id, amount, typeof(amount) FROM registrations ORDER BY id")
        .fetch_all(&mut conn)
        .await
        .unwrap();
    // Lot importé (montants entiers 5, probablement « 5,000 » mal lu) : inchangé par la migration,
    // il relève du contrôle des imports côté TS (importReview.ts).
    let expected = [
      ("lot1", 5),
      ("lot2", 5),
      ("lot3", 5),
      ("r1", 5000),
      ("r2", 1501),
      ("r3", 2499),
      ("r4", 3000),
      ("r5", 0),
      ("r6", 0),
      ("r7", 1500),
    ];
    assert_eq!(amounts.len(), expected.len());
    for ((id, amount, ty), (eid, eamount)) in amounts.iter().zip(expected) {
      assert_eq!((id.as_str(), *amount, ty.as_str()), (eid, eamount, "integer"));
    }

    let orphan: String = sqlx::query_scalar("SELECT activity_id FROM registrations WHERE id = 'r4'")
      .fetch_one(&mut conn)
      .await
      .unwrap();
    assert_eq!(orphan, DEFAULT_ACT);

    // Avenant A1 : les montants non entiers d'origine sont conservés avant conversion.
    let review: Vec<(String, f64, String, Option<i64>)> = sqlx::query_as(
      "SELECT registration_id, original_amount, reason, reviewed_at FROM amount_review ORDER BY registration_id",
    )
    .fetch_all(&mut conn)
    .await
    .unwrap();
    let review_ids: Vec<(&str, f64)> = review.iter().map(|(id, a, _, _)| (id.as_str(), *a)).collect();
    assert_eq!(review_ids, vec![("r2", 1500.5), ("r3", 2499.4), ("r7", 1.5)]);
    assert!(review.iter().all(|(_, _, reason, at)| reason == "non_integer" && at.is_none()));

    // 3 événements d'origine + 1 rattachement + 4 montants corrigés (r2, r3, r5, r7).
    assert_eq!(count(&mut conn, "audit_events").await, 8);
    let traced: Vec<String> = sqlx::query_scalar(
      "SELECT entity_id FROM audit_events WHERE json_extract(details, '$.migration') = 11 ORDER BY entity_id",
    )
    .fetch_all(&mut conn)
    .await
    .unwrap();
    assert_eq!(traced, vec!["r2", "r3", "r4", "r5", "r7"]);
    let old_negative: f64 = sqlx::query_scalar(
      "SELECT json_extract(details, '$.oldValue') FROM audit_events WHERE entity_id = 'r5' AND json_extract(details, '$.migration') = 11",
    )
    .fetch_one(&mut conn)
    .await
    .unwrap();
    assert_eq!(old_negative, -200.0);

    let fk_on: i64 = sqlx::query_scalar("PRAGMA foreign_keys").fetch_one(&mut conn).await.unwrap();
    assert_eq!(fk_on, 1, "sqlx active foreign_keys sur ses connexions");
    let violations: Vec<(String,)> = sqlx::query_as("SELECT \"table\" FROM pragma_foreign_key_check")
      .fetch_all(&mut conn)
      .await
      .unwrap();
    assert!(violations.is_empty());

    let delete_referenced = conn.execute("DELETE FROM activities WHERE id = 'act-a'").await;
    assert!(delete_referenced.unwrap_err().to_string().contains("FOREIGN KEY"));
    conn.execute("INSERT INTO activities (id, name, created_at) VALUES ('act-vide', 'Vide', 1)").await.unwrap();
    conn.execute("DELETE FROM activities WHERE id = 'act-vide'").await.unwrap();

    let decimal = conn
      .execute("INSERT INTO registrations (id, first_name, last_name, address, registration_date, payment_type, amount, activity_id, created_at) VALUES ('x', 'a', 'b', 'c', '2026-01-01', 'cash', 1500.5, 'act-a', 1)")
      .await;
    assert!(decimal.is_err(), "montant décimal refusé");
    let negative = conn
      .execute("INSERT INTO registrations (id, first_name, last_name, address, registration_date, payment_type, amount, activity_id, created_at) VALUES ('y', 'a', 'b', 'c', '2026-01-01', 'cash', -1, 'act-a', 1)")
      .await;
    assert!(negative.is_err(), "montant négatif refusé");
    conn
      .execute("INSERT INTO registrations (id, first_name, last_name, address, registration_date, payment_type, amount, activity_id, created_at) VALUES ('z', 'a', 'b', 'c', '2026-01-01', 'cash', 5000.0, 'act-a', 1)")
      .await
      .expect("un réel entier (lié en f64 par le plugin) est accepté");

    let update_audit = conn.execute("UPDATE audit_events SET summary = 'x' WHERE id = 'e1'").await;
    assert!(update_audit.unwrap_err().to_string().contains("AUDIT_IMMUTABLE"));
    conn
      .execute("INSERT INTO audit_events (id, event_type, entity_type, entity_id, summary, created_at) VALUES ('s1', 'reset', 'system', 'system', 'ok', 1)")
      .await
      .expect("types système acceptés");

    let (attempts, locked): (i64, Option<i64>) =
      sqlx::query_as("SELECT failed_attempts, locked_until FROM auth_settings WHERE id = 1")
        .fetch_one(&mut conn)
        .await
        .unwrap();
    assert_eq!((attempts, locked), (0, None));
    let recovery: Option<String> = sqlx::query_scalar("SELECT recovery_hash FROM auth_settings WHERE id = 1")
      .fetch_one(&mut conn)
      .await
      .unwrap();
    assert_eq!(recovery.as_deref(), Some("rhash"));

    conn.close().await.unwrap();
    let _ = std::fs::remove_file(&path);
  });
}

#[test]
fn purge_all_keeps_default_activity_and_logs_reset() {
  tauri::async_runtime::block_on(async {
    let path = temp_db("purge");
    let mut conn = build_v9(&path).await;
    app_migrator(None).run_direct(&mut conn).await.unwrap();
    conn.close().await.unwrap();

    let opts = SqliteConnectOptions::from_str("sqlite:").unwrap().filename(&path);
    let pool = SqlitePoolOptions::new().connect_with(opts).await.unwrap();
    purge_all(&pool, "avant-reinitialisation_test.db").await.unwrap();

    let mut conn = pool.acquire().await.unwrap();
    assert_eq!(count(&mut conn, "registrations").await, 0);
    assert_eq!(count(&mut conn, "contacts").await, 0);
    assert_eq!(count(&mut conn, "amount_review").await, 0);
    assert_eq!(count(&mut conn, "auth_settings").await, 0);
    let acts: Vec<String> = sqlx::query_scalar("SELECT id FROM activities")
      .fetch_all(&mut *conn)
      .await
      .unwrap();
    assert_eq!(acts, vec![DEFAULT_ACT]);
    let events: Vec<(String, String)> = sqlx::query_as("SELECT event_type, entity_type FROM audit_events")
      .fetch_all(&mut *conn)
      .await
      .unwrap();
    assert_eq!(events, vec![("reset".to_string(), "system".to_string())]);
    drop(conn);
    pool.close().await;
    let _ = std::fs::remove_file(&path);
  });
}

#[test]
fn restore_validation_upgrades_old_backup_and_rejects_newer() {
  tauri::async_runtime::block_on(async {
    // Sauvegarde v9 : acceptée, mise à niveau, restauration journalisée.
    let old = temp_db("restore-old");
    let conn = build_v9(&old).await;
    conn.close().await.unwrap();
    let staging = temp_db("restore-staging");
    crate::commands::prepare_staging(&old, &staging).await.unwrap();
    let mut conn = connect(&staging).await;
    let version: i64 = sqlx::query_scalar("SELECT MAX(version) FROM _sqlx_migrations")
      .fetch_one(&mut conn)
      .await
      .unwrap();
    assert_eq!(version, crate::commands::app_schema_version());
    let restored: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM audit_events WHERE event_type = 'restored'")
      .fetch_one(&mut conn)
      .await
      .unwrap();
    assert_eq!(restored, 1);
    assert_eq!(count(&mut conn, "registrations").await, 10);
    conn.close().await.unwrap();

    // Sauvegarde d'une version plus récente : refusée.
    let newer = temp_db("restore-newer");
    let mut conn = build_v9(&newer).await;
    conn
      .execute("INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time) VALUES (99, 'future', 1, x'00', 0)")
      .await
      .unwrap();
    conn.close().await.unwrap();
    let err = crate::commands::prepare_staging(&newer, &staging).await.unwrap_err();
    assert!(err.contains("plus récente"), "{err}");

    // Fichier qui n'est pas une base SQLite : refusé.
    let junk = temp_db("restore-junk");
    std::fs::write(&junk, vec![b'x'; 4096]).unwrap();
    let err = crate::commands::prepare_staging(&junk, &staging).await.unwrap_err();
    assert!(err.contains("SQLite"), "{err}");

    for p in [old, newer, junk, staging] {
      let _ = std::fs::remove_file(p);
    }
  });
}

#[test]
fn migration_13_adds_receipts_and_widens_audit_types() {
  tauri::async_runtime::block_on(async {
    let path = temp_db("migr13");
    let mut conn = build_v9(&path).await;
    app_migrator(None).run_direct(&mut conn).await.unwrap();
    // Relancer est sans effet (comme au démarrage suivant de l'app).
    app_migrator(None).run_direct(&mut conn).await.unwrap();

    // L'historique survit à la reconstruction de la table, et son immuabilité avec lui.
    assert_eq!(count(&mut conn, "audit_events").await, 8, "aucun événement perdu");
    let err = sqlx::query("UPDATE audit_events SET summary = 'falsifie' WHERE id = 'e1'")
      .execute(&mut conn)
      .await
      .unwrap_err()
      .to_string();
    assert!(err.contains("AUDIT_IMMUTABLE"), "{err}");

    // Les types élargis sont acceptés, un type inconnu reste refusé.
    for (id, event_type) in [("p1", "printed"), ("p2", "reprinted")] {
      sqlx::query(
        "INSERT INTO audit_events (id, event_type, entity_type, entity_id, summary, created_at)
         VALUES (?1, ?2, 'receipt', 'rc1', 'Reçu n° 1', 20)",
      )
      .bind(id)
      .bind(event_type)
      .execute(&mut conn)
      .await
      .unwrap();
    }
    let bad = sqlx::query(
      "INSERT INTO audit_events (id, event_type, entity_type, entity_id, summary, created_at)
       VALUES ('p3', 'teleporte', 'receipt', 'rc1', 'x', 21)",
    )
    .execute(&mut conn)
    .await;
    assert!(bad.is_err(), "un type d'événement inconnu doit être refusé");

    // Le numéro de reçu est unique : jamais deux reçus pour le même numéro.
    sqlx::query(
      "INSERT INTO receipts (id, number, registration_id, snapshot, issued_at)
       VALUES ('rc1', 1, 'r1', '{\"amount\":5000}', 30)",
    )
    .execute(&mut conn)
    .await
    .unwrap();
    let dup = sqlx::query(
      "INSERT INTO receipts (id, number, registration_id, snapshot, issued_at)
       VALUES ('rc2', 1, 'r2', '{}', 31)",
    )
    .execute(&mut conn)
    .await;
    assert!(dup.is_err(), "le numéro de reçu doit être unique");

    // Un paiement, un reçu : une deuxième émission pour la même inscription est refusée.
    let twice = sqlx::query(
      "INSERT INTO receipts (id, number, registration_id, snapshot, issued_at)
       VALUES ('rc3', 2, 'r1', '{}', 32)",
    )
    .execute(&mut conn)
    .await;
    assert!(twice.is_err(), "deux reçus pour une même inscription doivent être refusés");

    // Supprimer l'inscription détache le reçu mais ne le détruit pas : c'est une pièce comptable.
    sqlx::query("DELETE FROM registrations WHERE id = 'r1'")
      .execute(&mut conn)
      .await
      .unwrap();
    // Plusieurs reçus détachés cohabitent : l'index unique tolère les NULL.
    sqlx::query(
      "INSERT INTO receipts (id, number, registration_id, snapshot, issued_at)
       VALUES ('rc4', 4, NULL, '{}', 33), ('rc5', 5, NULL, '{}', 34)",
    )
    .execute(&mut conn)
    .await
    .unwrap();

    let orphan: (i64, Option<String>, String) =
      sqlx::query_as("SELECT number, registration_id, snapshot FROM receipts WHERE id = 'rc1'")
        .fetch_one(&mut conn)
        .await
        .unwrap();
    assert_eq!(orphan, (1, None, "{\"amount\":5000}".to_string()));

    // Seul le compteur d'impressions bouge : le reste du reçu est gelé.
    sqlx::query("UPDATE receipts SET print_count = print_count + 1 WHERE id = 'rc1'")
      .execute(&mut conn)
      .await
      .unwrap();
    let frozen = sqlx::query("UPDATE receipts SET snapshot = '{\"amount\":0}' WHERE id = 'rc1'")
      .execute(&mut conn)
      .await
      .unwrap_err()
      .to_string();
    assert!(frozen.contains("RECEIPT_IMMUTABLE"), "{frozen}");

    let _ = std::fs::remove_file(path);
  });
}

#[test]
fn migration_14_seeds_one_receipt_template_and_guards_its_fields() {
  tauri::async_runtime::block_on(async {
    let path = temp_db("migr14");
    let mut conn = build_v9(&path).await;
    app_migrator(None).run_direct(&mut conn).await.unwrap();

    // Une ligne, et une seule : le gabarit est la papeterie du poste, pas une collection.
    assert_eq!(count(&mut conn, "receipt_template").await, 1);
    let row: (i64, i64, String, String, Option<String>, i64, i64, i64, i64) = sqlx::query_as(
      "SELECT id, width_mm, header_lines, footer_lines, logo_data_url,
              show_qr, show_phone, show_address, show_payment
       FROM receipt_template",
    )
    .fetch_one(&mut conn)
    .await
    .unwrap();
    assert_eq!(row.0, 1);
    assert_eq!(row.1, 58);
    assert_eq!(row.2, "[\"REÇU DE PAIEMENT\"]");
    assert_eq!(row.3, "[\"Merci de conserver ce reçu.\"]");
    assert_eq!(row.4, None);
    assert_eq!((row.5, row.6, row.7, row.8), (1, 1, 1, 1));

    // Relancer les migrations (chaque démarrage) ne réécrit pas un gabarit déjà réglé.
    sqlx::query("UPDATE receipt_template SET width_mm = 80, header_lines = json_array('MAIRIE')")
      .execute(&mut conn)
      .await
      .unwrap();
    app_migrator(None).run_direct(&mut conn).await.unwrap();
    let width: i64 = sqlx::query_scalar("SELECT width_mm FROM receipt_template")
      .fetch_one(&mut conn)
      .await
      .unwrap();
    assert_eq!(width, 80, "un gabarit existant ne doit pas être écrasé");

    // Une deuxième ligne est impossible : la clé primaire est contrainte à 1.
    let second = sqlx::query(
      "INSERT INTO receipt_template (id, width_mm, header_lines, footer_lines,
         show_qr, show_phone, show_address, show_payment, updated_at)
       VALUES (2, 58, '[]', '[]', 1, 1, 1, 1, 1)",
    )
    .execute(&mut conn)
    .await;
    assert!(second.is_err(), "une seule ligne de gabarit doit exister");

    // Chaque invariant du gabarit est tenu par le schéma, pas par l'appelant.
    for sql in [
      "UPDATE receipt_template SET width_mm = 57",
      "UPDATE receipt_template SET header_lines = 'pas du json'",
      "UPDATE receipt_template SET footer_lines = json_object('a', 1)",
      "UPDATE receipt_template SET show_qr = 2",
      "UPDATE receipt_template SET logo_data_url = 'javascript:alert(1)'",
      "UPDATE receipt_template SET logo_data_url = 'data:image/svg+xml;base64,PHN2Zz4='",
    ] {
      assert!(
        sqlx::query(sql).execute(&mut conn).await.is_err(),
        "le schéma doit refuser : {sql}"
      );
    }

    // Le plafond du logo double celui de receiptTemplate.ts (MAX_LOGO_DATA_URL_CHARS).
    let too_big = format!("data:image/png;base64,{}", "A".repeat(262_200));
    let over = sqlx::query("UPDATE receipt_template SET logo_data_url = ?1")
      .bind(&too_big)
      .execute(&mut conn)
      .await;
    assert!(over.is_err(), "un logo au-delà de 256 ko doit être refusé");

    sqlx::query("UPDATE receipt_template SET logo_data_url = 'data:image/png;base64,iVBORw0KGgo='")
      .execute(&mut conn)
      .await
      .unwrap();

    conn.close().await.unwrap();

    // La purge efface les données, pas la papeterie : réinitialiser un poste ne doit pas
    // obliger l'opérateur à ressaisir l'en-tête de son organisation ni à recharger son logo.
    let opts = SqliteConnectOptions::from_str("sqlite:").unwrap().filename(&path);
    let pool = SqlitePoolOptions::new().connect_with(opts).await.unwrap();
    purge_all(&pool, "avant-reinitialisation_test.db").await.unwrap();
    let mut conn = pool.acquire().await.unwrap();
    let kept: (i64, String, Option<String>) =
      sqlx::query_as("SELECT width_mm, header_lines, logo_data_url FROM receipt_template")
        .fetch_one(&mut *conn)
        .await
        .unwrap();
    assert_eq!(kept.0, 80);
    assert_eq!(kept.1, "[\"MAIRIE\"]");
    assert!(kept.2.is_some(), "le logo doit survivre à la purge");
    drop(conn);
    pool.close().await;

    let _ = std::fs::remove_file(path);
  });
}

#[test]
fn migration_15_adds_billetterie_and_keeps_the_post_through_a_purge() {
  tauri::async_runtime::block_on(async {
    let path = temp_db("migr15");
    let mut conn = build_v9(&path).await;
    app_migrator(None).run_direct(&mut conn).await.unwrap();

    // Aucun événement perdu par la TROISIÈME reconstruction d'audit_events (après les 10 et 13).
    assert_eq!(count(&mut conn, "audit_events").await, 8, "aucun événement perdu");
    let frozen = sqlx::query("UPDATE audit_events SET summary = 'x' WHERE id = 'e1'")
      .execute(&mut conn)
      .await
      .unwrap_err()
      .to_string();
    assert!(frozen.contains("AUDIT_IMMUTABLE"), "{frozen}");

    // Les activités en service restent des activités d'inscription : la sorte est un AJOUT,
    // pas une reprise en main de ce qui existe.
    let kinds: Vec<String> = sqlx::query_scalar("SELECT DISTINCT kind FROM activities")
      .fetch_all(&mut conn)
      .await
      .unwrap();
    assert_eq!(kinds, vec!["inscription".to_string()]);
    assert!(
      sqlx::query("UPDATE activities SET kind = 'fete' WHERE id = 'act-a'")
        .execute(&mut conn)
        .await
        .is_err(),
      "une sorte hors catalogue doit être refusée"
    );

    sqlx::query("UPDATE activities SET kind = 'billetterie' WHERE id = 'act-a'")
      .execute(&mut conn)
      .await
      .unwrap();
    sqlx::query(
      "INSERT INTO ticket_types (id, activity_id, label, unit_price, color, sort_order, received_qty, created_at)
       VALUES ('tt1', 'act-a', 'VIP', 10000, '#8b5cf6', 0, 50, 1)",
    )
    .execute(&mut conn)
    .await
    .unwrap();

    let snapshot = "{\"kind\":\"sale\",\"activityName\":\"Gala\",\"lines\":[{\"ticketTypeId\":\"tt1\",\"label\":\"VIP\",\"unitPrice\":10000,\"quantity\":2}]}";
    sqlx::query(
      "INSERT INTO sales (id, number, post_code, activity_id, snapshot, payment_type, total, sold_at)
       SELECT 'v1', COALESCE(MAX(number), 0) + 1, 'E1', 'act-a', ?1, 'cash', 20000, 99 FROM sales",
    )
    .bind(snapshot)
    .execute(&mut conn)
    .await
    .unwrap();

    // Chaque invariant de la caisse est tenu par le SCHÉMA, pas par l'appelant.
    for sql in [
      // un numéro par vente, jamais réutilisé
      "INSERT INTO sales (id, number, post_code, activity_id, snapshot, payment_type, total, sold_at) VALUES ('v2', 1, 'E1', 'act-a', '{\"kind\":\"sale\"}', 'cash', 1, 1)",
      // l'instantané est du JSON, et c'est celui d'une VENTE
      "INSERT INTO sales (id, number, post_code, activity_id, snapshot, payment_type, total, sold_at) VALUES ('v3', 3, 'E1', 'act-a', 'pas du json', 'cash', 1, 1)",
      "INSERT INTO sales (id, number, post_code, activity_id, snapshot, payment_type, total, sold_at) VALUES ('v4', 4, 'E1', 'act-a', '{\"kind\":\"receipt\"}', 'cash', 1, 1)",
      // montant entier, mode de paiement au catalogue, poste nommé
      "INSERT INTO sales (id, number, post_code, activity_id, snapshot, payment_type, total, sold_at) VALUES ('v5', 5, 'E1', 'act-a', '{\"kind\":\"sale\"}', 'cash', 1.5, 1)",
      "INSERT INTO sales (id, number, post_code, activity_id, snapshot, payment_type, total, sold_at) VALUES ('v6', 6, 'E1', 'act-a', '{\"kind\":\"sale\"}', 'bitcoin', 1, 1)",
      "INSERT INTO sales (id, number, post_code, activity_id, snapshot, payment_type, total, sold_at) VALUES ('v7', 7, '', 'act-a', '{\"kind\":\"sale\"}', 'cash', 1, 1)",
      // une vente appartient à une activité qui existe
      "INSERT INTO sales (id, number, post_code, activity_id, snapshot, payment_type, total, sold_at) VALUES ('v8', 8, 'E1', 'disparue', '{\"kind\":\"sale\"}', 'cash', 1, 1)",
      // prix et quantité reçue : entiers positifs ; libellé non vide
      "INSERT INTO ticket_types (id, activity_id, label, unit_price, color, sort_order, created_at) VALUES ('tt2', 'act-a', 'X', 1500.5, '#000', 1, 1)",
      "INSERT INTO ticket_types (id, activity_id, label, unit_price, color, sort_order, received_qty, created_at) VALUES ('tt3', 'act-a', 'X', 1000, '#000', 2, -1, 1)",
      "INSERT INTO ticket_types (id, activity_id, label, unit_price, color, sort_order, created_at) VALUES ('tt4', 'act-a', '   ', 1000, '#000', 3, 1)",
      // le code du poste s'imprime : majuscules, chiffres et tiret seulement
      "INSERT INTO cash_post (id, code, label, updated_at) VALUES (1, 'e1', 'Koffi', 1)",
      "INSERT INTO cash_post (id, code, label, updated_at) VALUES (1, 'POSTE DE KOFFI', 'Koffi', 1)",
      // la pièce est gelée
      "UPDATE sales SET total = 1 WHERE id = 'v1'",
      "UPDATE sales SET snapshot = '{}' WHERE id = 'v1'",
      "UPDATE sales SET number = 42 WHERE id = 'v1'",
      "UPDATE sales SET post_code = 'E2' WHERE id = 'v1'",
      // une soirée qui a vendu s'archive, elle ne se supprime pas
      "DELETE FROM activities WHERE id = 'act-a'",
    ] {
      assert!(
        sqlx::query(sql).execute(&mut conn).await.is_err(),
        "le schéma doit refuser : {sql}"
      );
    }

    // Ce qui DOIT passer : annuler, réimprimer, régler le poste.
    for sql in [
      "UPDATE sales SET print_count = print_count + 1 WHERE id = 'v1'",
      "UPDATE sales SET voided_at = 123, void_reason = 'double frappe' WHERE id = 'v1'",
      "INSERT INTO cash_post (id, code, label, updated_at) VALUES (1, 'E1', 'Koffi', 1)",
      "INSERT INTO audit_events (id, event_type, entity_type, entity_id, summary, created_at) VALUES ('s1', 'voided', 'sale', 'v1', 'Vente annulée', 1)",
    ] {
      sqlx::query(sql).execute(&mut conn).await.unwrap_or_else(|e| panic!("{sql} : {e}"));
    }

    // Les catégories suivent leur soirée quand elle est supprimée (CASCADE). Sur une soirée
    // vierge : `act-a` porte des inscriptions, et son RESTRICT la retient — à raison.
    for sql in [
      "INSERT INTO activities (id, name, color, kind, created_at) VALUES ('soiree-vide', 'Essai', '#000', 'billetterie', 1)",
      "INSERT INTO ticket_types (id, activity_id, label, unit_price, color, sort_order, created_at) VALUES ('tt-vide', 'soiree-vide', 'VIP', 1000, '#000', 0, 1)",
      "DELETE FROM activities WHERE id = 'soiree-vide'",
    ] {
      sqlx::query(sql).execute(&mut conn).await.unwrap_or_else(|e| panic!("{sql} : {e}"));
    }
    let orphan: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM ticket_types WHERE id = 'tt-vide'")
      .fetch_one(&mut conn)
      .await
      .unwrap();
    assert_eq!(orphan, 0, "les catégories suivent leur soirée");

    conn.close().await.unwrap();

    // La purge efface la caisse et GARDE le poste : son code est un réglage, comme la papeterie.
    let opts = SqliteConnectOptions::from_str("sqlite:").unwrap().filename(&path);
    let pool = SqlitePoolOptions::new().connect_with(opts).await.unwrap();
    let mut conn = pool.acquire().await.unwrap();
    sqlx::query("INSERT INTO activities (id, name, color, kind, created_at) VALUES ('s2', 'Nouvel An', '#ec4899', 'billetterie', 1)")
      .execute(&mut *conn)
      .await
      .unwrap();
    sqlx::query("INSERT INTO ticket_types (id, activity_id, label, unit_price, color, sort_order, created_at) VALUES ('tt9', 's2', 'VIP', 10000, '#000', 0, 1)")
      .execute(&mut *conn)
      .await
      .unwrap();
    sqlx::query("INSERT INTO sales (id, number, post_code, activity_id, snapshot, payment_type, total, sold_at) VALUES ('v9', 9, 'E1', 's2', '{\"kind\":\"sale\"}', 'cash', 5000, 1)")
      .execute(&mut *conn)
      .await
      .unwrap();
    drop(conn);

    purge_all(&pool, "avant-reinitialisation_test.db").await.unwrap();
    let mut conn = pool.acquire().await.unwrap();
    assert_eq!(count(&mut *conn, "sales").await, 0);
    assert_eq!(count(&mut *conn, "ticket_types").await, 0);
    assert_eq!(count(&mut *conn, "imported_closures").await, 0);
    let post: (String, String) = sqlx::query_as("SELECT code, label FROM cash_post")
      .fetch_one(&mut *conn)
      .await
      .unwrap();
    assert_eq!(post, ("E1".to_string(), "Koffi".to_string()));
    let default_kind: String =
      sqlx::query_scalar("SELECT kind FROM activities WHERE id = ?1")
        .bind(DEFAULT_ACT)
        .fetch_one(&mut *conn)
        .await
        .unwrap();
    assert_eq!(default_kind, "inscription");
    drop(conn);
    pool.close().await;

    let _ = std::fs::remove_file(path);
  });
}

/// D74 : une base DÉJÀ EN SERVICE garde ses deux espaces. On ne retire pas par une mise à jour
/// ce qui marchait la veille — c'est la façon la plus sûre de perdre un client.
#[test]
fn migration_16_herite_une_licence_sur_une_base_en_service() {
  tauri::async_runtime::block_on(async {
    let path = temp_db("migr16-ancienne");
    let mut conn = build_v9(&path).await;
    app_migrator(None).run_direct(&mut conn).await.unwrap();

    let (source, organisation, spaces, posts): (String, String, String, Option<i64>) =
      sqlx::query_as("SELECT source, organisation, spaces, posts FROM licence WHERE id = 1")
        .fetch_one(&mut conn)
        .await
        .expect("une base en service doit hériter d'une licence");
    assert_eq!(source, "heritee");
    assert_eq!(organisation, "Installation antérieure");
    assert_eq!(spaces, "inscriptions,billetterie", "les deux espaces restent ouverts");
    assert_eq!(posts, None, "on ne retro-limite pas le nombre de postes d'un client existant");

    // L'installation se nomme, et ce nom voyagera avec la base.
    let install: String = sqlx::query_scalar("SELECT install_id FROM install_identity WHERE id = 1")
      .fetch_one(&mut conn)
      .await
      .unwrap();
    assert_eq!(install.len(), 32, "16 octets en hexadécimal");

    conn.close().await.unwrap();
    let _ = std::fs::remove_file(path);
  });
}

/// D86 : une licence héritée couvre les 2.x. Elle a été posée à l'époque des 2.x, et une licence
/// perpétuelle par majeure ne peut pas couvrir une majeure qui n'existait pas quand on l'a donnée.
#[test]
fn migration_17_une_licence_heritee_couvre_la_majeure_du_jour() {
  tauri::async_runtime::block_on(async {
    let path = temp_db("migr17-heritee");
    let mut conn = build_v9(&path).await;
    app_migrator(None).run_direct(&mut conn).await.unwrap();

    let major: i64 = sqlx::query_scalar("SELECT major FROM licence WHERE id = 1")
      .fetch_one(&mut conn)
      .await
      .unwrap();
    assert_eq!(major, 2, "les 2.x, pas la 3.0 qui n'existait pas");

    conn.close().await.unwrap();
    let _ = std::fs::remove_file(path);
  });
}

/// Le cliquet d'horloge (D73) part de quelque chose, même sans licence : sinon un essai courrait
/// depuis zéro et une horloge reculée rendrait des jours.
#[test]
fn migration_17_le_cliquet_d_horloge_demarre_pose() {
  tauri::async_runtime::block_on(async {
    let path = temp_db("migr17-cliquet");
    let mut conn = connect(&path).await;
    app_migrator(None).run_direct(&mut conn).await.unwrap();

    let (cliquet, naissance): (i64, i64) =
      sqlx::query_as("SELECT clock_high_water, created_at FROM install_identity WHERE id = 1")
        .fetch_one(&mut conn)
        .await
        .unwrap();
    assert_eq!(cliquet, naissance, "une base neuve n'a jamais vu de date plus avancée que la sienne");
    assert!(naissance > 0, "la naissance de la base est datée");

    conn.close().await.unwrap();
    let _ = std::fs::remove_file(path);
  });
}

/// Une installation NEUVE n'hérite de rien : c'est elle qui devra présenter une licence.
#[test]
fn migration_16_n_herite_rien_sur_une_base_neuve() {
  tauri::async_runtime::block_on(async {
    let path = temp_db("migr16-neuve");
    let mut conn = connect(&path).await;
    app_migrator(None).run_direct(&mut conn).await.unwrap();

    assert_eq!(count(&mut conn, "licence").await, 0, "rien à hériter sur une base vierge");
    assert_eq!(count(&mut conn, "install_identity").await, 1, "elle se nomme quand même");

    conn.close().await.unwrap();
    let _ = std::fs::remove_file(path);
  });
}

/// La licence ne part PAS avec « Tout effacer » (D70), au même titre que le code du poste.
#[test]
fn migration_16_la_licence_survit_a_tout_effacer() {
  tauri::async_runtime::block_on(async {
    let path = temp_db("migr16-purge");
    let mut conn = build_v9(&path).await;
    app_migrator(None).run_direct(&mut conn).await.unwrap();
    conn.close().await.unwrap();

    let pool = sqlx::SqlitePool::connect(&format!("sqlite:{}", path.display())).await.unwrap();
    crate::commands::purge_all(&pool, "sauvegarde-test").await.unwrap();
    let restant: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM licence")
      .fetch_one(&pool)
      .await
      .unwrap();
    let identite: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM install_identity")
      .fetch_one(&pool)
      .await
      .unwrap();
    assert_eq!(restant, 1, "effacer ses données n'est pas résilier");
    assert_eq!(identite, 1, "le poste reste le même poste");

    pool.close().await;
    let _ = std::fs::remove_file(path);
  });
}

/// Le schéma refuse une licence de fichier incohérente : une organisation sans compte de postes,
/// ou un poste qui prétend en couvrir trois.
#[test]
fn migration_16_refuse_une_licence_incoherente() {
  tauri::async_runtime::block_on(async {
    let path = temp_db("migr16-coherence");
    let mut conn = connect(&path).await;
    app_migrator(None).run_direct(&mut conn).await.unwrap();

    let poser = |kind: &'static str, posts: Option<i64>| {
      sqlx::query(
        "INSERT OR REPLACE INTO licence (id, source, payload, signature, organisation, kind, posts,
           spaces, expires_at, installed_at, clock_high_water)
         VALUES (1, 'fichier', 'p', 's', 'Amicale X', ?1, ?2, 'billetterie', NULL, 1, 1)",
      )
      .bind(kind)
      .bind(posts)
    };

    assert!(poser("organisation", None).execute(&mut conn).await.is_err());
    assert!(poser("organisation", Some(0)).execute(&mut conn).await.is_err());
    assert!(poser("poste", Some(3)).execute(&mut conn).await.is_err());
    assert!(poser("organisation", Some(3)).execute(&mut conn).await.is_ok());
    assert!(poser("poste", None).execute(&mut conn).await.is_ok());

    conn.close().await.unwrap();
    let _ = std::fs::remove_file(path);
  });
}
