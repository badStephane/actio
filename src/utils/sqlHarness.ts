import libRs from '../../src-tauri/src/lib.rs?raw';
import schemaRs from '../../src-tauri/src/schema.rs?raw';

/**
 * Harnais des tests d'intégration sur le VRAI schéma (fichiers `*.sql.test.ts`).
 *
 * Les migrations sont LUES dans le code Rust (`lib.rs`, `schema.rs`) et appliquées à une base
 * SQLite en mémoire (`node:sqlite`), avec `foreign_keys = ON` comme sqlx. Aucune copie du SQL
 * n'est tenue à jour ici : un test qui passerait sur un schéma recopié ne prouverait rien.
 *
 * Ce fichier n'est importé que par des tests. Il n'est PAS un `*.test.ts` : vitest ne le collecte
 * donc pas, et rien de l'application ne l'atteint.
 *
 * Prérequis : Node >= 22.13 (`node:sqlite` sans option).
 */

export interface SqliteStatement {
  all(...params: unknown[]): Record<string, unknown>[];
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
}

export interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

interface SqliteModule {
  DatabaseSync: new (path: string) => SqliteDb;
}

const SQLITE_MODULE = 'node:sqlite';
const { DatabaseSync } = (await import(/* @vite-ignore */ SQLITE_MODULE)) as SqliteModule;

const unescapeRust = (s: string): string =>
  s.replace(/\\(["\\nrt'0])/g, (_m, c: string) => ({ n: '\n', r: '\r', t: '\t', '0': '\0' })[c] ?? c);

const SCHEMA_CONSTS = new Map(
  [...schemaRs.matchAll(/pub const (\w+): &str = "((?:[^"\\]|\\.)*)";/g)].map((m) => [m[1], unescapeRust(m[2])])
);

export const MIGRATIONS = [
  ...libRs.matchAll(/version:\s*(\d+),\s*description:\s*"[^"]*",\s*sql:\s*(?:"((?:[^"\\]|\\.)*)"|schema::(\w+)),/g),
].map((m) => {
  const sql = m[2] !== undefined ? unescapeRust(m[2]) : SCHEMA_CONSTS.get(m[3]);
  if (!sql) throw new Error(`SQL introuvable pour la migration ${m[1]}`);
  return { version: Number(m[1]), sql };
});

/** Dernière migration livrée par le code Rust : le défaut, pour qu'aucun test ne reste en arrière. */
export const LATEST_MIGRATION = Math.max(...MIGRATIONS.map((m) => m.version));

/** UTC, comme le CURRENT_TIMESTAMP de sqlx : la date de la migration 11 sert au contrôle des imports. */
export const MIGRATION_11_AT = '2026-11-07 10:00:00';
export const MIGRATION_11_MS = Date.UTC(2026, 10, 7, 10, 0, 0);

const SQLX_TABLE = `CREATE TABLE IF NOT EXISTS _sqlx_migrations (version BIGINT PRIMARY KEY, description TEXT NOT NULL,
    installed_on TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, success BOOLEAN NOT NULL, checksum BLOB NOT NULL,
    execution_time BIGINT NOT NULL)`;

/** Applique les migrations une par une, chacune dans sa transaction — comme tauri-plugin-sql. */
export const applyMigrations = (raw: SqliteDb, from: number, to: number): void => {
  raw.exec(SQLX_TABLE);
  for (const m of MIGRATIONS.filter((x) => x.version >= from && x.version <= to)) {
    raw.exec('BEGIN');
    raw.exec(m.sql);
    raw
      .prepare(
        "INSERT INTO _sqlx_migrations (version, description, installed_on, success, checksum, execution_time) VALUES (?1, 'm', ?2, 1, x'00', 0)"
      )
      .run(m.version, m.version === 11 ? MIGRATION_11_AT : '2026-01-01 00:00:00');
    raw.exec('COMMIT');
  }
};

/** Une base en mémoire migrée jusqu'à `upTo` (par défaut : tout le schéma connu du code Rust). */
export const openMigratedDb = (upTo: number = LATEST_MIGRATION): SqliteDb => {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  applyMigrations(raw, 1, upTo);
  return raw;
};

const toPositional = (sql: string): string => sql.replace(/\$(\d+)/g, '?$1');

/**
 * Imite l'API de `@tauri-apps/plugin-sql` (select / execute, paramètres `$1..$n`) au-dessus de
 * `node:sqlite`, pour que les magasins soient testés sans être modifiés.
 */
export const createAdapter = (getRaw: () => SqliteDb) => ({
  select: async <T>(sql: string, params: unknown[] = []): Promise<T> =>
    getRaw().prepare(toPositional(sql)).all(...params) as T,
  execute: async (sql: string, params: unknown[] = []) => {
    const r = getRaw().prepare(toPositional(sql)).run(...params);
    return { rowsAffected: Number(r.changes), lastInsertId: Number(r.lastInsertRowid) };
  },
});
