import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), '.env.local');
  const env = {};
  if (!fs.existsSync(envPath)) return env;
  const content = fs.readFileSync(envPath, 'utf-8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx !== -1) {
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim();
      env[key] = val;
    }
  }
  return env;
}

const fileEnv = loadEnvLocal();
const getEnv = (key, fallback = '') => process.env[key] || fileEnv[key] || fallback;

const accountId = getEnv('CLOUDFLARE_ACCOUNT_ID');
const databaseId = getEnv('CLOUDFLARE_D1_DATABASE_ID');
const apiToken = getEnv('CLOUDFLARE_API_TOKEN');

const databaseUrl = getEnv('DATABASE_URL');
const pgHost = getEnv('POSTGRES_HOST', 'localhost');
const pgPort = parseInt(getEnv('POSTGRES_PORT', '5432'), 10);
const pgUser = getEnv('POSTGRES_USER');
const pgPassword = getEnv('POSTGRES_PASSWORD');
const pgDatabase = getEnv('POSTGRES_DB');
const pgSsl = getEnv('POSTGRES_SSL') === 'true';

async function queryD1(sql, params = []) {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sql, params }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(`D1 Query Error: ${JSON.stringify(data.errors || data)}`);
  }
  return data.result?.[0]?.results || [];
}

async function run() {
  console.log('=== CLOUDFLARE D1 -> POSTGRESQL MIGRATION ===');

  if (!accountId || !databaseId || !apiToken) {
    console.error('Error: CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, atau CLOUDFLARE_API_TOKEN belum diset di .env.local');
    process.exit(1);
  }
  if (!databaseUrl && (!pgUser || !pgDatabase)) {
    console.error('Error: Konfigurasi PostgreSQL (DATABASE_URL atau POSTGRES_USER & POSTGRES_DB) belum diset.');
    process.exit(1);
  }

  const pool = databaseUrl
    ? new Pool({
        connectionString: databaseUrl,
        ssl: pgSsl ? { rejectUnauthorized: false } : undefined,
      })
    : new Pool({
        host: pgHost,
        port: Number.isNaN(pgPort) ? 5432 : pgPort,
        user: pgUser,
        password: pgPassword,
        database: pgDatabase,
        ssl: pgSsl ? { rejectUnauthorized: false } : undefined,
      });

  try {
    console.log(`\n[1/4] Menghubungkan ke PostgreSQL (${pgHost}:${pgPort}/${pgDatabase} sebagai ${pgUser})...`);
    await pool.query('SELECT 1');
    console.log('✓ Terhubung ke PostgreSQL!');

    console.log('\n[2/4] Menerapkan schema.postgres.sql...');
    const schemaPath = path.join(process.cwd(), 'schema.postgres.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
    await pool.query(schemaSql);
    console.log('✓ Schema PostgreSQL siap.');

    console.log('\n[3/4] Mengambil seluruh data dari Cloudflare D1...');
    const [devices, macIndex, history, plans] = await Promise.all([
      queryD1('SELECT mcid, mac_address, normalized_mac, machine_model, location, status, installed_at, updated_at, notes, last_technician FROM devices'),
      queryD1('SELECT normalized_mac, mcid, mac_address, status, updated_at FROM mac_index'),
      queryD1('SELECT id, event_type, mcid, mac_address, previous_mac_address, previous_status, new_status, machine_model, location, notes, timestamp, performed_by FROM installation_history'),
      queryD1('SELECT id, mcid, machine_model, location, status, target_date, notes, installed_mac, installed_at, installed_by, created_at, created_by FROM installation_plans'),
    ]);

    console.log(`  - devices              : ${devices.length} baris`);
    console.log(`  - mac_index            : ${macIndex.length} baris`);
    console.log(`  - installation_history : ${history.length} baris`);
    console.log(`  - installation_plans   : ${plans.length} baris`);

    console.log('\n[4/4] Memigrasikan data ke PostgreSQL dalam transaksi atomik...');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const d of devices) {
        await client.query(
          `INSERT INTO devices (mcid, mac_address, normalized_mac, machine_model, location, status, installed_at, updated_at, notes, last_technician)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (mcid) DO UPDATE SET
             mac_address = EXCLUDED.mac_address,
             normalized_mac = EXCLUDED.normalized_mac,
             machine_model = EXCLUDED.machine_model,
             location = EXCLUDED.location,
             status = EXCLUDED.status,
             installed_at = EXCLUDED.installed_at,
             updated_at = EXCLUDED.updated_at,
             notes = EXCLUDED.notes,
             last_technician = EXCLUDED.last_technician`,
          [
            d.mcid,
            d.mac_address,
            d.normalized_mac,
            d.machine_model,
            d.location,
            d.status,
            d.installed_at,
            d.updated_at,
            d.notes ?? null,
            d.last_technician ?? null,
          ]
        );
      }

      const deviceMcids = new Set(devices.map((d) => d.mcid));
      let skippedMac = 0;
      for (const m of macIndex) {
        if (!deviceMcids.has(m.mcid)) {
          skippedMac++;
          continue;
        }
        await client.query(
          `INSERT INTO mac_index (normalized_mac, mcid, mac_address, status, updated_at)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (normalized_mac) DO UPDATE SET
             mcid = EXCLUDED.mcid,
             mac_address = EXCLUDED.mac_address,
             status = EXCLUDED.status,
             updated_at = EXCLUDED.updated_at`,
          [m.normalized_mac, m.mcid, m.mac_address, m.status || 'active', m.updated_at]
        );
      }

      for (const h of history) {
        await client.query(
          `INSERT INTO installation_history (id, event_type, mcid, mac_address, previous_mac_address, previous_status, new_status, machine_model, location, notes, timestamp, performed_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           ON CONFLICT (id) DO NOTHING`,
          [
            h.id,
            h.event_type,
            h.mcid,
            h.mac_address,
            h.previous_mac_address ?? null,
            h.previous_status ?? null,
            h.new_status,
            h.machine_model,
            h.location,
            h.notes ?? null,
            h.timestamp,
            h.performed_by,
          ]
        );
      }

      for (const p of plans) {
        await client.query(
          `INSERT INTO installation_plans (id, mcid, machine_model, location, status, target_date, notes, installed_mac, installed_at, installed_by, created_at, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           ON CONFLICT (id) DO UPDATE SET
             mcid = EXCLUDED.mcid,
             machine_model = EXCLUDED.machine_model,
             location = EXCLUDED.location,
             status = EXCLUDED.status,
             target_date = EXCLUDED.target_date,
             notes = EXCLUDED.notes,
             installed_mac = EXCLUDED.installed_mac,
             installed_at = EXCLUDED.installed_at,
             installed_by = EXCLUDED.installed_by,
             created_at = EXCLUDED.created_at,
             created_by = EXCLUDED.created_by`,
          [
            p.id,
            p.mcid,
            p.machine_model ?? null,
            p.location ?? null,
            p.status || 'Planned',
            p.target_date ?? null,
            p.notes ?? null,
            p.installed_mac ?? null,
            p.installed_at ?? null,
            p.installed_by ?? null,
            p.created_at,
            p.created_by ?? null,
          ]
        );
      }

      await client.query('COMMIT');
      if (skippedMac > 0) {
        console.log(`  (Info: ${skippedMac} entri mac_index yatim dilewati karena MCID tidak ada di devices)`);
      }
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    const verify = await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM devices) AS devices,
        (SELECT COUNT(*)::int FROM mac_index) AS mac_index,
        (SELECT COUNT(*)::int FROM installation_history) AS history,
        (SELECT COUNT(*)::int FROM installation_plans) AS plans
    `);
    console.log('✓ Migrasi selesai! Jumlah data di PostgreSQL saat ini:', verify.rows[0]);
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error('\n✗ Migrasi gagal:', err.message || err);
  process.exit(1);
});
