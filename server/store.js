// Persistence: Postgres when DATABASE_URL is set (Railway), otherwise JSON files under DATA_DIR.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);
const DATA_DIR = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.resolve('data');
let pool = null;

export async function initStore() {
  if (process.env.DATABASE_URL) {
    const pg = (await import('pg')).default;
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: /localhost|127\.0\.0\.1|railway\.internal/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false }, max: 4 });
    await pool.query('CREATE TABLE IF NOT EXISTS ba2_kv (k TEXT PRIMARY KEY, v BYTEA NOT NULL, updated TIMESTAMPTZ DEFAULT now())');
    console.log('store: postgres');
  } else {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    console.log('store: files in', DATA_DIR);
  }
}
const fileOf = (k) => path.join(DATA_DIR, k.replace(/[^a-zA-Z0-9_.-]/g, '_') + '.json.gz');

export async function put(key, obj) {
  const buf = await gzip(Buffer.from(JSON.stringify(obj)));
  if (pool) await pool.query('INSERT INTO ba2_kv (k, v, updated) VALUES ($1, $2, now()) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v, updated = now()', [key, buf]);
  else { const f = fileOf(key), tmp = `${f}.${process.pid}.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}.tmp`; await fs.promises.writeFile(tmp, buf); try { await fs.promises.rename(tmp, f); } catch (e) { await fs.promises.unlink(tmp).catch(() => {}); throw e; } }
}
export async function get(key) {
  let buf = null;
  if (pool) { const r = await pool.query('SELECT v FROM ba2_kv WHERE k = $1', [key]); buf = r.rows[0]?.v || null; }
  else { try { buf = await fs.promises.readFile(fileOf(key)); } catch { buf = null; } }
  if (!buf) return null;
  return JSON.parse((await gunzip(buf)).toString('utf8'));
}
export async function del(key) {
  if (pool) await pool.query('DELETE FROM ba2_kv WHERE k = $1', [key]);
  else { try { await fs.promises.unlink(fileOf(key)); } catch { /* gone */ } }
}
export async function keys(prefix) {
  if (pool) { const r = await pool.query('SELECT k FROM ba2_kv WHERE k LIKE $1', [prefix + '%']); return r.rows.map((x) => x.k); }
  return fs.readdirSync(DATA_DIR).filter((f) => f.startsWith(prefix) && f.endsWith('.json.gz')).map((f) => f.slice(0, -8));
}
