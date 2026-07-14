import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
});

try {
  await pool.query('SELECT 1');

  const tableCheck = await pool.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('app_users', 'tools', 'tool_loans', 'materials', 'material_stock_events')
    ORDER BY table_name
  `);

  const tables = tableCheck.rows.map((row) => row.table_name);
  const missing = ['app_users', 'tools', 'tool_loans', 'materials', 'material_stock_events']
    .filter((table) => !tables.includes(table));

  if (missing.length) {
    console.error(`Database connected, but missing tables: ${missing.join(', ')}`);
    console.error('Run: npm run db:migrate');
    process.exit(1);
  }

  const users = await pool.query('SELECT COUNT(*)::int AS count FROM app_users WHERE active = TRUE');
  const tools = await pool.query('SELECT COUNT(*)::int AS count FROM tools WHERE deleted_at IS NULL');
  const loans = await pool.query(`
    SELECT COUNT(*)::int AS count
    FROM tool_loans
    WHERE status = 'checked_out' AND returned_at IS NULL
  `);
  const materials = await pool.query('SELECT COUNT(*)::int AS count FROM materials WHERE deleted_at IS NULL');
  const lowStock = await pool.query(`
    SELECT COUNT(*)::int AS count
    FROM materials
    WHERE deleted_at IS NULL AND current_stock <= minimum_stock
  `);

  console.log('Database connection OK');
  console.log(`Active users: ${users.rows[0].count}`);
  console.log(`Tools: ${tools.rows[0].count}`);
  console.log(`Currently checked out: ${loans.rows[0].count}`);
  console.log(`Materials: ${materials.rows[0].count}`);
  console.log(`Low stock materials: ${lowStock.rows[0].count}`);
} finally {
  await pool.end();
}
