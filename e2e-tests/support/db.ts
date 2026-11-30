// Direct database access so tests can assert that UI actions really changed
// persistent state (not just what the page displays).
import mysql, { RowDataPacket } from 'mysql2/promise';
import { DB } from './env';

type DbName = 'patientdb';

export async function query<T = RowDataPacket>(db: DbName, sql: string, params: unknown[] = []): Promise<T[]> {
  const conn = await mysql.createConnection({ ...DB, database: db });
  try {
    const [rows] = await conn.query<RowDataPacket[]>(sql, params);
    return rows as unknown as T[];
  } finally {
    await conn.end();
  }
}

export async function one<T = RowDataPacket>(db: DbName, sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await query<T>(db, sql, params))[0];
}

export const findUser = (email: string) =>
  one<{ id: number; name: string; email: string; password_hash: string; role: string }>(
    'patientdb', 'SELECT * FROM users WHERE email = ?', [email]);

export const findPatient = (email: string) =>
  one<{ id: number; name: string; email: string; phone: string; address: string }>(
    'patientdb', 'SELECT * FROM patients WHERE email = ? ORDER BY id DESC LIMIT 1', [email]);

export const patientById = (id: number) =>
  one<{ id: number; name: string; email: string }>('patientdb', 'SELECT * FROM patients WHERE id = ?', [id]);

