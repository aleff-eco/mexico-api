import Database from 'better-sqlite3';
import { join } from 'node:path';

const file = process.env.DB_PATH ?? join(import.meta.dirname, '..', 'data', 'mexico.db');

export const db = new Database(file, { readonly: true, fileMustExist: true });
db.pragma('mmap_size = 268435456');

const statements = new Map();

export function sql(text) {
  let statement = statements.get(text);
  if (!statement) {
    statement = db.prepare(text);
    statements.set(text, statement);
  }
  return statement;
}
