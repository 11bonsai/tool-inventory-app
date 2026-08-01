import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import pg from 'pg';

const { Pool } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const port = Number(process.env.PORT || 3000);

const statusLabels = {
  available: '使用可能',
  unavailable: '使用不可',
  repair: '修理中',
  lost: '紛失',
  disposed: '廃棄済み'
};

const materialStatusLabels = {
  active: '使用中',
  unavailable: '使用停止',
  discontinued: '廃番'
};

const jaCollator = new Intl.Collator('ja', {
  numeric: true,
  sensitivity: 'base'
});

function compareJapaneseText(a = '', b = '') {
  return jaCollator.compare(String(a || ''), String(b || ''));
}

function compareToolNames(a, b) {
  return compareJapaneseText(a.sort_key || a.sortKey || a.name, b.sort_key || b.sortKey || b.name)
    || compareJapaneseText(a.name, b.name)
    || compareJapaneseText(a.management_number, b.management_number)
    || compareJapaneseText(a.id, b.id);
}

function compareMaterialNames(a, b) {
  return compareJapaneseText(a.sort_key || a.sortKey || a.name, b.sort_key || b.sortKey || b.name)
    || compareJapaneseText(a.name, b.name)
    || compareJapaneseText(a.category, b.category)
    || compareJapaneseText(a.id, b.id);
}

function compareMaterialsForList(a, b) {
  const aLowStock = Number(a.current_stock ?? a.currentStock ?? 0) <= Number(a.minimum_stock ?? a.minimumStock ?? 0);
  const bLowStock = Number(b.current_stock ?? b.currentStock ?? 0) <= Number(b.minimum_stock ?? b.minimumStock ?? 0);
  return Number(bLowStock) - Number(aLowStock) || compareMaterialNames(a, b);
}

const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
    })
  : null;

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function id() {
  return crypto.randomUUID();
}

function requireDb(_req, res, next) {
  if (!pool) {
    res.status(503).json({
      error: 'DATABASE_URL is not set. Set a PostgreSQL connection string in .env or your cloud environment.'
    });
    return;
  }
  next();
}

async function getActor(req) {
  const actorId = req.header('x-user-id');
  if (!actorId || !pool) return null;
  const { rows } = await pool.query('SELECT * FROM app_users WHERE id = $1 AND active = TRUE', [actorId]);
  return rows[0] || null;
}

async function requireActor(req, res, next) {
  try {
    const actor = await getActor(req);
    if (!actor) {
      res.status(401).json({ error: '利用者を選択してください。' });
      return;
    }
    req.actor = actor;
    next();
  } catch (error) {
    next(error);
  }
}

function requireAdmin(req, res, next) {
  if (req.actor?.role !== 'admin') {
    res.status(403).json({ error: '管理者権限が必要です。' });
    return;
  }
  next();
}

function mapTool(row) {
  const checkedOutAt = row.checked_out_at ? new Date(row.checked_out_at) : null;
  const hoursOut = checkedOutAt ? (Date.now() - checkedOutAt.getTime()) / 36e5 : 0;
  return {
    id: row.id,
    name: row.name,
    sortKey: row.sort_key,
    managementNumber: row.management_number,
    category: row.category,
    storageLocation: row.storage_location,
    status: row.status,
    statusLabel: statusLabels[row.status] || row.status,
    longTermUse: Boolean(row.long_term_use),
    memo: row.memo,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    activeLoanId: row.active_loan_id,
    borrowerUserId: row.borrower_user_id,
    borrowerName: row.borrower_name,
    checkedOutAt: row.checked_out_at,
    isCheckedOut: Boolean(row.active_loan_id),
    hoursOut,
    usageCount: Number(row.usage_count || 0),
    lastUsedAt: row.last_used_at
  };
}

function mapLoan(row) {
  return {
    id: row.id,
    toolId: row.tool_id,
    toolName: row.tool_name,
    managementNumber: row.management_number,
    category: row.category,
    borrowerUserId: row.borrower_user_id,
    borrowerName: row.borrower_name,
    checkedOutAt: row.checked_out_at,
    checkOutMemo: row.check_out_memo,
    longTermUse: Boolean(row.long_term_use),
    returnedAt: row.returned_at,
    returnerUserId: row.returner_user_id,
    returnerName: row.returner_name,
    returnNote: row.return_note,
    status: row.status,
    cancelledAt: row.cancelled_at,
    cancelReason: row.cancel_reason
  };
}

function mapMaterial(row) {
  const currentStock = Number(row.current_stock || 0);
  const minimumStock = Number(row.minimum_stock || 0);
  return {
    id: row.id,
    name: row.name,
    sortKey: row.sort_key,
    category: row.category,
    currentStock,
    unit: row.unit,
    minimumStock,
    storageLocation: row.storage_location,
    status: row.status,
    statusLabel: materialStatusLabels[row.status] || row.status,
    memo: row.memo,
    isLowStock: currentStock <= minimumStock,
    usageCount: Number(row.usage_count || 0),
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapMaterialEvent(row) {
  return {
    id: row.id,
    materialId: row.material_id,
    materialName: row.material_name,
    category: row.category,
    actorUserId: row.actor_user_id,
    actorName: row.actor_name,
    eventType: row.event_type,
    quantityDelta: Number(row.quantity_delta || 0),
    stockBefore: Number(row.stock_before || 0),
    stockAfter: Number(row.stock_after || 0),
    memo: row.memo,
    createdAt: row.created_at
  };
}

function csvCell(value) {
  const text = value == null ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function sendCsv(res, filename, headers, rows) {
  const csv = [
    headers.map((header) => csvCell(header.label)).join(','),
    ...rows.map((row) => headers.map((header) => csvCell(row[header.key])).join(','))
  ].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(`\uFEFF${csv}`);
}

function monthBounds(month) {
  const value = /^\d{4}-\d{2}$/.test(month || '') ? month : new Date().toISOString().slice(0, 7);
  return {
    month: value,
    start: `${value}-01`
  };
}

async function initDb() {
  if (!pool || process.env.AUTO_MIGRATE === 'false') return;
  const schema = await fs.readFile(path.join(__dirname, 'db', 'schema.sql'), 'utf8');
  await pool.query(schema);

  const userCount = await pool.query('SELECT COUNT(*)::int AS count FROM app_users');
  if (userCount.rows[0].count === 0) {
    const users = [
      ['管理者', 'admin'],
      ['佐藤', 'user'],
      ['鈴木', 'user'],
      ['田中', 'user'],
      ['高橋', 'user']
    ];
    for (const [name, role] of users) {
      await pool.query('INSERT INTO app_users (id, name, role) VALUES ($1, $2, $3)', [id(), name, role]);
    }
  }

  const toolCount = await pool.query('SELECT COUNT(*)::int AS count FROM tools WHERE deleted_at IS NULL');
  if (toolCount.rows[0].count === 0) {
    const tools = [
      ['インパクトドライバー', 'いんぱくとどらいばー', 'T-001', '電動工具', '倉庫A 棚1', 'available', false, '18V。バッテリー確認。'],
      ['丸ノコ', 'まるのこ', 'T-002', '電動工具', '倉庫A 棚2', 'available', false, '刃の状態を確認して使用。'],
      ['レーザー墨出し器', 'れーざーすみだしき', 'T-003', '測定工具', '事務所キャビネット', 'available', true, '長期利用OK。三脚とセット。'],
      ['ハンマードリル', 'はんまーどりる', 'T-004', '電動工具', '倉庫B', 'repair', false, 'チャック部点検中。'],
      ['脚立 6尺', 'きゃたつ 6しゃく', 'T-005', '仮設工具', '資材置場', 'available', true, '長期利用OK。滑り止め確認。'],
      ['トルクレンチ', 'とるくれんち', 'T-006', '測定工具', '事務所キャビネット', 'unavailable', false, '校正期限切れ。']
    ];
    for (const tool of tools) {
      await pool.query(
        `INSERT INTO tools
          (id, name, sort_key, management_number, category, storage_location, status, long_term_use, memo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id(), ...tool]
      );
    }
  }

  const materialCount = await pool.query('SELECT COUNT(*)::int AS count FROM materials WHERE deleted_at IS NULL');
  if (materialCount.rows[0].count === 0) {
    const materials = [
      ['ビス 4x25', 'びす 4x25', '消耗品', 120, '本', 30, '倉庫A 箱1', 'active', '内装用。'],
      ['コーキング材 クリア', 'こーきんぐざい くりあ', '接着・充填', 8, '本', 5, '倉庫A 棚3', 'active', '開封済みは別管理。'],
      ['養生テープ', 'ようじょうてーぷ', '養生材', 4, '巻', 6, '倉庫B', 'active', '在庫少なめ。'],
      ['替刃 L型', 'かえば Lがた', '消耗品', 18, '枚', 10, '事務所引き出し', 'active', 'カッター用。']
    ];
    for (const material of materials) {
      await pool.query(
        `INSERT INTO materials
          (id, name, sort_key, category, current_stock, unit, minimum_stock, storage_location, status, memo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [id(), ...material]
      );
    }
  }
}

app.get('/api/health', requireDb, async (_req, res, next) => {
  try {
    await pool.query('SELECT 1');
    res.json({
      ok: true,
      database: 'connected',
      ssl: process.env.DB_SSL === 'true',
      autoMigrate: process.env.AUTO_MIGRATE !== 'false'
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/users', requireDb, async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, role, active, created_at AS "createdAt", updated_at AS "updatedAt"
       FROM app_users
       WHERE active = TRUE
       ORDER BY role = 'admin' DESC, name ASC`
    );
    res.json({ users: rows });
  } catch (error) {
    next(error);
  }
});

app.post('/api/users', requireDb, requireActor, requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const role = req.body.role === 'admin' ? 'admin' : 'user';
    if (!name) return res.status(400).json({ error: '利用者名を入力してください。' });
    const { rows } = await pool.query(
      'INSERT INTO app_users (id, name, role) VALUES ($1, $2, $3) RETURNING id, name, role, active',
      [id(), name, role]
    );
    res.status(201).json({ user: rows[0] });
  } catch (error) {
    next(error);
  }
});

app.put('/api/users/:id', requireDb, requireActor, requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const role = req.body.role === 'admin' ? 'admin' : 'user';
    if (!name) return res.status(400).json({ error: '利用者名を入力してください。' });
    const { rows } = await pool.query(
      `UPDATE app_users
       SET name = $1, role = $2, updated_at = NOW()
       WHERE id = $3 AND active = TRUE
       RETURNING id, name, role, active`,
      [name, role, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: '利用者が見つかりません。' });
    res.json({ user: rows[0] });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/users/:id', requireDb, requireActor, requireAdmin, async (req, res, next) => {
  try {
    const activeLoans = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM tool_loans
       WHERE borrower_user_id = $1 AND status = 'checked_out' AND returned_at IS NULL`,
      [req.params.id]
    );
    if (activeLoans.rows[0].count > 0) {
      return res.status(409).json({ error: '持ち出し中の工具がある利用者は削除できません。' });
    }
    await pool.query('UPDATE app_users SET active = FALSE, updated_at = NOW() WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get('/api/tools', requireDb, async (req, res, next) => {
  try {
    const q = `%${String(req.query.q || '').trim()}%`;
    const status = String(req.query.status || '');
    const category = String(req.query.category || '');
    const availability = String(req.query.availability || '');

    const { rows } = await pool.query(
      `WITH active_loans AS (
         SELECT DISTINCT ON (tool_id) *
         FROM tool_loans
         WHERE status = 'checked_out' AND returned_at IS NULL
         ORDER BY tool_id, checked_out_at DESC
       ),
       usage_stats AS (
         SELECT tool_id, COUNT(*) AS usage_count, MAX(checked_out_at) AS last_used_at
         FROM tool_loans
         WHERE status IN ('checked_out', 'returned')
         GROUP BY tool_id
       )
       SELECT t.*,
         al.id AS active_loan_id,
         al.borrower_user_id,
         al.borrower_name,
         al.checked_out_at,
         COALESCE(us.usage_count, 0) AS usage_count,
         us.last_used_at
       FROM tools t
       LEFT JOIN active_loans al ON al.tool_id = t.id
       LEFT JOIN usage_stats us ON us.tool_id = t.id
       WHERE t.deleted_at IS NULL
         AND ($1 = '%%' OR t.name ILIKE $1 OR t.management_number ILIKE $1 OR t.category ILIKE $1)
         AND ($2 = '' OR t.status = $2 OR ($2 = 'needs_attention' AND t.status IN ('unavailable', 'repair')))
         AND ($3 = '' OR t.category = $3)
         AND (
           $4 = ''
           OR ($4 = 'checked_out' AND al.id IS NOT NULL)
           OR ($4 = 'available' AND al.id IS NULL AND t.status = 'available')
         )
       ORDER BY t.name ASC, t.management_number ASC`,
      [q, status, category, availability]
    );
    rows.sort(compareToolNames);
    const categories = [...new Set(rows.map((row) => row.category).filter(Boolean))].sort(compareJapaneseText);
    res.json({ tools: rows.map(mapTool), categories });
  } catch (error) {
    next(error);
  }
});

app.post('/api/tools', requireDb, requireActor, requireAdmin, async (req, res, next) => {
  try {
    const tool = normalizeTool(req.body);
    const { rows } = await pool.query(
      `INSERT INTO tools
        (id, name, sort_key, management_number, category, storage_location, status, long_term_use, memo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [id(), tool.name, tool.sortKey, tool.managementNumber, tool.category, tool.storageLocation, tool.status, tool.longTermUse, tool.memo]
    );
    res.status(201).json({ tool: mapTool(rows[0]) });
  } catch (error) {
    next(error);
  }
});

app.put('/api/tools/:id', requireDb, requireActor, requireAdmin, async (req, res, next) => {
  try {
    const tool = normalizeTool(req.body);
    const { rows } = await pool.query(
      `UPDATE tools
       SET name = $1, management_number = $2, category = $3, storage_location = $4,
           status = $5, long_term_use = $6, sort_key = $7, memo = $8, updated_at = NOW()
       WHERE id = $9 AND deleted_at IS NULL
       RETURNING *`,
      [tool.name, tool.managementNumber, tool.category, tool.storageLocation, tool.status, tool.longTermUse, tool.sortKey, tool.memo, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: '工具が見つかりません。' });
    res.json({ tool: mapTool(rows[0]) });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/tools/:id', requireDb, requireActor, requireAdmin, async (req, res, next) => {
  try {
    const active = await pool.query(
      `SELECT COUNT(*)::int AS count FROM tool_loans
       WHERE tool_id = $1 AND status = 'checked_out' AND returned_at IS NULL`,
      [req.params.id]
    );
    if (active.rows[0].count > 0) {
      return res.status(409).json({ error: '持ち出し中の工具は削除できません。' });
    }
    await pool.query('UPDATE tools SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

function normalizeTool(body) {
  const status = ['available', 'unavailable', 'repair', 'lost', 'disposed'].includes(body.status)
    ? body.status
    : 'available';
  const tool = {
    name: String(body.name || '').trim(),
    sortKey: String(body.sortKey || body.sort_key || '').trim(),
    managementNumber: String(body.managementNumber || '').trim(),
    category: String(body.category || '').trim(),
    storageLocation: String(body.storageLocation || '').trim(),
    status,
    longTermUse: body.longTermUse === true || body.longTermUse === 'true' || body.longTermUse === 'on',
    memo: String(body.memo || '').trim()
  };
  if (!tool.name) throw Object.assign(new Error('工具名を入力してください。'), { statusCode: 400 });
  if (!tool.managementNumber) throw Object.assign(new Error('管理番号を入力してください。'), { statusCode: 400 });
  return tool;
}

app.post('/api/loans', requireDb, requireActor, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const toolIds = Array.isArray(req.body.toolIds) ? req.body.toolIds : [req.body.toolId];
    const uniqueToolIds = [...new Set(toolIds.filter(Boolean))];
    const memo = String(req.body.memo || '').trim();
    const longTermUse = req.body.longTermUse === true || req.body.longTermUse === 'true' || req.body.longTermUse === 'on';
    if (uniqueToolIds.length === 0) return res.status(400).json({ error: '工具を選択してください。' });

    await client.query('BEGIN');
    const created = [];
    for (const toolId of uniqueToolIds) {
      const tool = await client.query(
        `SELECT t.*,
          EXISTS (
            SELECT 1 FROM tool_loans l
            WHERE l.tool_id = t.id AND l.status = 'checked_out' AND l.returned_at IS NULL
          ) AS is_checked_out
         FROM tools t
         WHERE t.id = $1 AND t.deleted_at IS NULL
         FOR UPDATE`,
        [toolId]
      );
      if (!tool.rows[0]) throw Object.assign(new Error('工具が見つかりません。'), { statusCode: 404 });
      if (tool.rows[0].status !== 'available') throw Object.assign(new Error(`${tool.rows[0].name} は持ち出しできない状態です。`), { statusCode: 409 });
      if (tool.rows[0].is_checked_out) throw Object.assign(new Error(`${tool.rows[0].name} はすでに持ち出し中です。`), { statusCode: 409 });

      const loan = await client.query(
        `INSERT INTO tool_loans
          (id, tool_id, borrower_user_id, borrower_name, check_out_memo, long_term_use)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [id(), toolId, req.actor.id, req.actor.name, memo, longTermUse]
      );
      created.push(loan.rows[0]);
    }
    await client.query('COMMIT');
    res.status(201).json({ loans: created.map(mapLoan) });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally {
    client.release();
  }
});

app.post('/api/loans/return', requireDb, requireActor, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const loanIds = Array.isArray(req.body.loanIds) ? req.body.loanIds : [req.body.loanId];
    const uniqueLoanIds = [...new Set(loanIds.filter(Boolean))];
    const note = String(req.body.note || '').trim();
    if (uniqueLoanIds.length === 0) return res.status(400).json({ error: '返却する工具を選択してください。' });

    await client.query('BEGIN');
    const updated = [];
    for (const loanId of uniqueLoanIds) {
      const loan = await client.query(
        `SELECT * FROM tool_loans
         WHERE id = $1 AND status = 'checked_out' AND returned_at IS NULL
         FOR UPDATE`,
        [loanId]
      );
      if (!loan.rows[0]) continue;
      if (req.actor.role !== 'admin' && loan.rows[0].borrower_user_id !== req.actor.id) {
        throw Object.assign(new Error('自分以外の持ち出しは管理者のみ返却できます。'), { statusCode: 403 });
      }
      const result = await client.query(
        `UPDATE tool_loans
         SET status = 'returned', returned_at = NOW(), returner_user_id = $1,
             returner_name = $2, return_note = $3, updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [req.actor.id, req.actor.name, note, loanId]
      );
      updated.push(result.rows[0]);
    }
    await client.query('COMMIT');
    res.json({ loans: updated.map(mapLoan) });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally {
    client.release();
  }
});

app.post('/api/loans/:id/cancel', requireDb, requireActor, async (req, res, next) => {
  try {
    const reason = String(req.body.reason || '持ち出し直後の取り消し').trim();
    const { rows } = await pool.query(
      `UPDATE tool_loans
       SET status = 'cancelled', cancelled_at = NOW(), cancel_reason = $1, updated_at = NOW()
       WHERE id = $2
         AND status = 'checked_out'
         AND returned_at IS NULL
         AND (borrower_user_id = $3 OR $4 = 'admin')
       RETURNING *`,
      [reason, req.params.id, req.actor.id, req.actor.role]
    );
    if (!rows[0]) return res.status(404).json({ error: '取り消せる持ち出し記録が見つかりません。' });
    res.json({ loan: mapLoan(rows[0]) });
  } catch (error) {
    next(error);
  }
});

app.get('/api/loans/current', requireDb, async (req, res, next) => {
  try {
    const userId = String(req.query.userId || '');
    const { rows } = await pool.query(
      `SELECT l.*, t.name AS tool_name, t.management_number, t.category
       FROM tool_loans l
       JOIN tools t ON t.id = l.tool_id
       WHERE l.status = 'checked_out'
         AND l.returned_at IS NULL
         AND ($1 = '' OR l.borrower_user_id = $1)
       ORDER BY l.checked_out_at ASC`,
      [userId]
    );
    res.json({ loans: rows.map(mapLoan) });
  } catch (error) {
    next(error);
  }
});

app.get('/api/loans/history', requireDb, async (req, res, next) => {
  try {
    const q = `%${String(req.query.q || '').trim()}%`;
    const status = String(req.query.status || '');
    const user = `%${String(req.query.user || '').trim()}%`;
    const date = String(req.query.date || '');
    const toolId = String(req.query.toolId || '');
    const { rows } = await pool.query(
      `SELECT l.*, t.name AS tool_name, t.management_number, t.category
       FROM tool_loans l
       JOIN tools t ON t.id = l.tool_id
       WHERE ($1 = '%%' OR t.name ILIKE $1 OR t.management_number ILIKE $1 OR t.category ILIKE $1)
         AND ($2 = '' OR l.status = $2)
         AND ($3 = '%%' OR l.borrower_name ILIKE $3 OR COALESCE(l.returner_name, '') ILIKE $3)
         AND ($4 = '' OR DATE(l.checked_out_at AT TIME ZONE 'Asia/Tokyo') = NULLIF($4, '')::date)
         AND ($5 = '' OR l.tool_id = $5)
       ORDER BY l.checked_out_at DESC
       LIMIT 300`,
      [q, status, user, date, toolId]
    );
    res.json({ loans: rows.map(mapLoan) });
  } catch (error) {
    next(error);
  }
});

function normalizeMaterial(body) {
  const status = ['active', 'unavailable', 'discontinued'].includes(body.status)
    ? body.status
    : 'active';
  const currentStock = Number(body.currentStock ?? body.current_stock ?? 0);
  const minimumStock = Number(body.minimumStock ?? body.minimum_stock ?? 0);
  const material = {
    name: String(body.name || '').trim(),
    sortKey: String(body.sortKey || body.sort_key || '').trim(),
    category: String(body.category || '').trim(),
    currentStock,
    unit: String(body.unit || '').trim(),
    minimumStock,
    storageLocation: String(body.storageLocation || '').trim(),
    status,
    memo: String(body.memo || '').trim()
  };
  if (!material.name) throw Object.assign(new Error('材料名を入力してください。'), { statusCode: 400 });
  if (!Number.isFinite(currentStock) || currentStock < 0) {
    throw Object.assign(new Error('現在庫は0以上の数値で入力してください。'), { statusCode: 400 });
  }
  if (!Number.isFinite(minimumStock) || minimumStock < 0) {
    throw Object.assign(new Error('最低在庫数は0以上の数値で入力してください。'), { statusCode: 400 });
  }
  return material;
}

function normalizeQuantity(value, label = '数量') {
  const quantity = Number(value);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw Object.assign(new Error(`${label}は1以上の数値で入力してください。`), { statusCode: 400 });
  }
  return quantity;
}

app.get('/api/materials', requireDb, async (req, res, next) => {
  try {
    const q = `%${String(req.query.q || '').trim()}%`;
    const status = String(req.query.status || '');
    const category = String(req.query.category || '');
    const stockState = String(req.query.stockState || (String(req.query.lowStockOnly || '') === 'true' ? 'low' : ''));
    const { rows } = await pool.query(
      `WITH usage_stats AS (
         SELECT material_id, COUNT(*) AS usage_count, MAX(created_at) AS last_used_at
         FROM material_stock_events
         WHERE event_type = '使用'
         GROUP BY material_id
       )
       SELECT m.*, COALESCE(us.usage_count, 0) AS usage_count, us.last_used_at
       FROM materials m
       LEFT JOIN usage_stats us ON us.material_id = m.id
       WHERE m.deleted_at IS NULL
         AND ($1 = '%%' OR m.name ILIKE $1 OR m.category ILIKE $1 OR m.storage_location ILIKE $1)
         AND ($2 = '' OR m.status = $2)
         AND ($3 = '' OR m.category = $3)
         AND (
           $4 = ''
           OR ($4 = 'low' AND m.current_stock <= m.minimum_stock)
           OR ($4 = 'available' AND m.current_stock > m.minimum_stock)
         )
       ORDER BY m.name ASC`,
      [q, status, category, stockState]
    );
    rows.sort(compareMaterialsForList);
    const categories = [...new Set(rows.map((row) => row.category).filter(Boolean))].sort(compareJapaneseText);
    res.json({ materials: rows.map(mapMaterial), categories });
  } catch (error) {
    next(error);
  }
});

app.post('/api/materials', requireDb, requireActor, requireAdmin, async (req, res, next) => {
  try {
    const material = normalizeMaterial(req.body);
    const { rows } = await pool.query(
      `INSERT INTO materials
        (id, name, sort_key, category, current_stock, unit, minimum_stock, storage_location, status, memo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        id(),
        material.name,
        material.sortKey,
        material.category,
        material.currentStock,
        material.unit,
        material.minimumStock,
        material.storageLocation,
        material.status,
        material.memo
      ]
    );
    res.status(201).json({ material: mapMaterial(rows[0]) });
  } catch (error) {
    next(error);
  }
});

app.put('/api/materials/:id', requireDb, requireActor, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const material = normalizeMaterial(req.body);
    const memo = String(req.body.adjustMemo || '管理者による在庫調整').trim();
    await client.query('BEGIN');
    const before = await client.query(
      'SELECT * FROM materials WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
      [req.params.id]
    );
    if (!before.rows[0]) throw Object.assign(new Error('材料が見つかりません。'), { statusCode: 404 });
    const stockBefore = Number(before.rows[0].current_stock || 0);
    const stockDelta = material.currentStock - stockBefore;
    const { rows } = await client.query(
      `UPDATE materials
       SET name = $1, category = $2, current_stock = $3, unit = $4,
           minimum_stock = $5, storage_location = $6, status = $7,
           sort_key = $8, memo = $9, updated_at = NOW()
       WHERE id = $10 AND deleted_at IS NULL
       RETURNING *`,
      [
        material.name,
        material.category,
        material.currentStock,
        material.unit,
        material.minimumStock,
        material.storageLocation,
        material.status,
        material.sortKey,
        material.memo,
        req.params.id
      ]
    );
    if (stockDelta !== 0) {
      await client.query(
        `INSERT INTO material_stock_events
          (id, material_id, actor_user_id, actor_name, event_type, quantity_delta, stock_before, stock_after, memo)
         VALUES ($1, $2, $3, $4, '調整', $5, $6, $7, $8)`,
        [id(), req.params.id, req.actor.id, req.actor.name, stockDelta, stockBefore, material.currentStock, memo]
      );
    }
    await client.query('COMMIT');
    res.json({ material: mapMaterial(rows[0]) });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally {
    client.release();
  }
});

app.delete('/api/materials/:id', requireDb, requireActor, requireAdmin, async (req, res, next) => {
  try {
    await pool.query('UPDATE materials SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.post('/api/materials/:id/use', requireDb, requireActor, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const quantity = normalizeQuantity(req.body.quantity, '使用数量');
    const memo = String(req.body.memo || '').trim();
    await client.query('BEGIN');
    const before = await client.query(
      'SELECT * FROM materials WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
      [req.params.id]
    );
    if (!before.rows[0]) throw Object.assign(new Error('材料が見つかりません。'), { statusCode: 404 });
    if (before.rows[0].status !== 'active') {
      throw Object.assign(new Error('使用中ではない材料は使用登録できません。'), { statusCode: 409 });
    }
    const stockBefore = Number(before.rows[0].current_stock || 0);
    if (stockBefore - quantity < 0) {
      throw Object.assign(new Error('在庫数がマイナスになるため確定できません。'), { statusCode: 409 });
    }
    const stockAfter = stockBefore - quantity;
    const material = await client.query(
      'UPDATE materials SET current_stock = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [stockAfter, req.params.id]
    );
    const event = await client.query(
      `INSERT INTO material_stock_events
        (id, material_id, actor_user_id, actor_name, event_type, quantity_delta, stock_before, stock_after, memo)
       VALUES ($1, $2, $3, $4, '使用', $5, $6, $7, $8)
       RETURNING *`,
      [id(), req.params.id, req.actor.id, req.actor.name, -quantity, stockBefore, stockAfter, memo]
    );
    await client.query('COMMIT');
    res.status(201).json({ material: mapMaterial(material.rows[0]), event: mapMaterialEvent(event.rows[0]) });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally {
    client.release();
  }
});

app.post('/api/materials/:id/restock', requireDb, requireActor, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const quantity = normalizeQuantity(req.body.quantity, '補充数量');
    const memo = String(req.body.memo || '').trim();
    await client.query('BEGIN');
    const before = await client.query(
      'SELECT * FROM materials WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
      [req.params.id]
    );
    if (!before.rows[0]) throw Object.assign(new Error('材料が見つかりません。'), { statusCode: 404 });
    const stockBefore = Number(before.rows[0].current_stock || 0);
    const stockAfter = stockBefore + quantity;
    const material = await client.query(
      'UPDATE materials SET current_stock = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [stockAfter, req.params.id]
    );
    const event = await client.query(
      `INSERT INTO material_stock_events
        (id, material_id, actor_user_id, actor_name, event_type, quantity_delta, stock_before, stock_after, memo)
       VALUES ($1, $2, $3, $4, '補充', $5, $6, $7, $8)
       RETURNING *`,
      [id(), req.params.id, req.actor.id, req.actor.name, quantity, stockBefore, stockAfter, memo]
    );
    await client.query('COMMIT');
    res.status(201).json({ material: mapMaterial(material.rows[0]), event: mapMaterialEvent(event.rows[0]) });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally {
    client.release();
  }
});

app.get('/api/material-events', requireDb, async (req, res, next) => {
  try {
    const q = `%${String(req.query.q || '').trim()}%`;
    const eventType = String(req.query.eventType || '');
    const user = `%${String(req.query.user || '').trim()}%`;
    const date = String(req.query.date || '');
    const { rows } = await pool.query(
      `SELECT e.*, m.name AS material_name, m.category
       FROM material_stock_events e
       JOIN materials m ON m.id = e.material_id
       WHERE ($1 = '%%' OR m.name ILIKE $1 OR m.category ILIKE $1)
         AND ($2 = '' OR e.event_type = $2)
         AND ($3 = '%%' OR e.actor_name ILIKE $3)
         AND ($4 = '' OR DATE(e.created_at AT TIME ZONE 'Asia/Tokyo') = NULLIF($4, '')::date)
       ORDER BY e.created_at DESC
       LIMIT 300`,
      [q, eventType, user, date]
    );
    res.json({ events: rows.map(mapMaterialEvent) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/material-events/:id/undo', requireDb, requireActor, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const memo = String(req.body.memo || '確定後の取り消し').trim();
    await client.query('BEGIN');
    const event = await client.query(
      `SELECT e.*, m.current_stock
       FROM material_stock_events e
       JOIN materials m ON m.id = e.material_id
       WHERE e.id = $1
       FOR UPDATE OF m`,
      [req.params.id]
    );
    if (!event.rows[0]) throw Object.assign(new Error('取り消す履歴が見つかりません。'), { statusCode: 404 });
    if (event.rows[0].event_type === '取り消し') {
      throw Object.assign(new Error('取り消し履歴は取り消せません。'), { statusCode: 409 });
    }
    const alreadyUndone = await client.query(
      `SELECT COUNT(*)::int AS count
       FROM material_stock_events
       WHERE event_type = '取り消し' AND memo LIKE $1`,
      [`%event:${req.params.id}%`]
    );
    if (alreadyUndone.rows[0].count > 0) {
      throw Object.assign(new Error('この履歴はすでに取り消し済みです。'), { statusCode: 409 });
    }
    const stockBefore = Number(event.rows[0].current_stock || 0);
    const reverseDelta = -Number(event.rows[0].quantity_delta || 0);
    const stockAfter = stockBefore + reverseDelta;
    if (stockAfter < 0) {
      throw Object.assign(new Error('在庫数がマイナスになるため取り消しできません。'), { statusCode: 409 });
    }
    const material = await client.query(
      'UPDATE materials SET current_stock = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [stockAfter, event.rows[0].material_id]
    );
    const undo = await client.query(
      `INSERT INTO material_stock_events
        (id, material_id, actor_user_id, actor_name, event_type, quantity_delta, stock_before, stock_after, memo)
       VALUES ($1, $2, $3, $4, '取り消し', $5, $6, $7, $8)
       RETURNING *`,
      [
        id(),
        event.rows[0].material_id,
        req.actor.id,
        req.actor.name,
        reverseDelta,
        stockBefore,
        stockAfter,
        `${memo} / event:${req.params.id}`
      ]
    );
    await client.query('COMMIT');
    res.json({ material: mapMaterial(material.rows[0]), event: mapMaterialEvent(undo.rows[0]) });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally {
    client.release();
  }
});

app.get('/api/reports/monthly', requireDb, requireActor, requireAdmin, async (req, res, next) => {
  try {
    const { month, start } = monthBounds(String(req.query.month || ''));
    const params = [start];
    const [toolUsage, ranking, unused, borrowerCounts] = await Promise.all([
      pool.query(
        `WITH bounds AS (
           SELECT $1::date AS month_start, ($1::date + INTERVAL '1 month')::date AS month_end
         ),
         month_days AS (
           SELECT COUNT(*)::numeric AS days
           FROM bounds, generate_series(month_start, month_end - INTERVAL '1 day', INTERVAL '1 day') d
         ),
         loan_days AS (
           SELECT l.tool_id, COUNT(DISTINCT d::date)::numeric AS checked_out_days
           FROM tool_loans l
           CROSS JOIN bounds b
           JOIN generate_series(
             GREATEST(l.checked_out_at::date, b.month_start),
             LEAST(COALESCE(l.returned_at, NOW())::date, b.month_end - INTERVAL '1 day'),
             INTERVAL '1 day'
           ) d ON TRUE
           WHERE l.status IN ('checked_out', 'returned')
             AND l.checked_out_at < b.month_end
             AND COALESCE(l.returned_at, NOW()) >= b.month_start
           GROUP BY l.tool_id
         ),
         checkout_counts AS (
           SELECT l.tool_id, COUNT(*)::int AS checkout_count
           FROM tool_loans l, bounds b
           WHERE l.status IN ('checked_out', 'returned')
             AND l.checked_out_at >= b.month_start
             AND l.checked_out_at < b.month_end
           GROUP BY l.tool_id
         )
         SELECT t.name AS tool_name,
           t.management_number,
           t.category,
           COALESCE(cc.checkout_count, 0) AS checkout_count,
           COALESCE(ld.checked_out_days, 0) AS checked_out_days,
           ROUND(COALESCE(ld.checked_out_days, 0) / md.days * 100, 1) AS utilization_rate
         FROM tools t
         CROSS JOIN month_days md
         LEFT JOIN loan_days ld ON ld.tool_id = t.id
         LEFT JOIN checkout_counts cc ON cc.tool_id = t.id
         WHERE t.deleted_at IS NULL
         ORDER BY utilization_rate DESC, checkout_count DESC, t.name ASC`,
        params
      ),
      pool.query(
        `WITH bounds AS (
           SELECT $1::date AS month_start, ($1::date + INTERVAL '1 month')::date AS month_end
         )
         SELECT t.name AS tool_name, t.management_number, t.category, COUNT(l.id)::int AS checkout_count
         FROM tools t
         JOIN tool_loans l ON l.tool_id = t.id
         CROSS JOIN bounds b
         WHERE t.deleted_at IS NULL
           AND l.status IN ('checked_out', 'returned')
           AND l.checked_out_at >= b.month_start
           AND l.checked_out_at < b.month_end
         GROUP BY t.id
         ORDER BY checkout_count DESC, t.name ASC
         LIMIT 10`,
        params
      ),
      pool.query(
        `WITH bounds AS (
           SELECT $1::date AS month_start, ($1::date + INTERVAL '1 month')::date AS month_end
         )
         SELECT t.name AS tool_name, t.management_number, t.category
         FROM tools t
         CROSS JOIN bounds b
         WHERE t.deleted_at IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM tool_loans l
             WHERE l.tool_id = t.id
               AND l.status IN ('checked_out', 'returned')
               AND l.checked_out_at >= b.month_start
               AND l.checked_out_at < b.month_end
           )
         ORDER BY t.name ASC`,
        params
      ),
      pool.query(
        `WITH bounds AS (
           SELECT $1::date AS month_start, ($1::date + INTERVAL '1 month')::date AS month_end
         )
         SELECT l.borrower_name, COUNT(*)::int AS checkout_count
         FROM tool_loans l
         CROSS JOIN bounds b
         WHERE l.status IN ('checked_out', 'returned')
           AND l.checked_out_at >= b.month_start
           AND l.checked_out_at < b.month_end
         GROUP BY l.borrower_name
         ORDER BY checkout_count DESC, l.borrower_name ASC`,
        params
      )
    ]);
    res.json({
      month,
      toolUsage: toolUsage.rows,
      ranking: ranking.rows,
      unusedTools: unused.rows,
      borrowerCounts: borrowerCounts.rows
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/csv/:type', requireDb, requireActor, requireAdmin, async (req, res, next) => {
  try {
    const type = req.params.type;
    const { month, start } = monthBounds(String(req.query.month || ''));
    if (type === 'tools') {
      const { rows } = await pool.query(
        `SELECT name, management_number, category, storage_location, status, memo, created_at, updated_at
         FROM tools
         WHERE deleted_at IS NULL
         ORDER BY name ASC`
      );
      return sendCsv(res, 'tools.csv', [
        { key: 'name', label: '工具名' },
        { key: 'management_number', label: '管理番号' },
        { key: 'category', label: 'カテゴリ' },
        { key: 'storage_location', label: '保管場所' },
        { key: 'status', label: '状態' },
        { key: 'memo', label: 'メモ' },
        { key: 'created_at', label: '登録日時' },
        { key: 'updated_at', label: '更新日時' }
      ], rows);
    }
    if (type === 'tool-loans') {
      const { rows } = await pool.query(
        `SELECT t.name AS tool_name, t.management_number, t.category,
           l.borrower_name, l.checked_out_at, l.check_out_memo,
           l.status, l.returner_name, l.returned_at, l.return_note, l.cancelled_at, l.cancel_reason
         FROM tool_loans l
         JOIN tools t ON t.id = l.tool_id
         ORDER BY l.checked_out_at DESC`
      );
      return sendCsv(res, 'tool-loan-history.csv', [
        { key: 'tool_name', label: '工具名' },
        { key: 'management_number', label: '管理番号' },
        { key: 'category', label: 'カテゴリ' },
        { key: 'borrower_name', label: '持ち出し者' },
        { key: 'checked_out_at', label: '持ち出し日時' },
        { key: 'check_out_memo', label: '持ち出しメモ' },
        { key: 'status', label: '状態' },
        { key: 'returner_name', label: '返却者' },
        { key: 'returned_at', label: '返却日時' },
        { key: 'return_note', label: '返却メモ' },
        { key: 'cancelled_at', label: '取消日時' },
        { key: 'cancel_reason', label: '取消理由' }
      ], rows);
    }
    if (type === 'current-loans') {
      const { rows } = await pool.query(
        `SELECT t.name AS tool_name, t.management_number, t.category,
           l.borrower_name, l.checked_out_at, l.check_out_memo
         FROM tool_loans l
         JOIN tools t ON t.id = l.tool_id
         WHERE l.status = 'checked_out' AND l.returned_at IS NULL
         ORDER BY l.checked_out_at ASC`
      );
      return sendCsv(res, 'current-tool-loans.csv', [
        { key: 'tool_name', label: '工具名' },
        { key: 'management_number', label: '管理番号' },
        { key: 'category', label: 'カテゴリ' },
        { key: 'borrower_name', label: '持ち出し者' },
        { key: 'checked_out_at', label: '持ち出し日時' },
        { key: 'check_out_memo', label: 'メモ' }
      ], rows);
    }
    if (type === 'materials') {
      const { rows } = await pool.query(
        `SELECT name, category, current_stock, unit, minimum_stock, storage_location, status, memo, created_at, updated_at
         FROM materials
         WHERE deleted_at IS NULL
         ORDER BY name ASC`
      );
      return sendCsv(res, 'materials.csv', [
        { key: 'name', label: '材料名' },
        { key: 'category', label: 'カテゴリ' },
        { key: 'current_stock', label: '現在庫' },
        { key: 'unit', label: '単位' },
        { key: 'minimum_stock', label: '最低在庫数' },
        { key: 'storage_location', label: '保管場所' },
        { key: 'status', label: '状態' },
        { key: 'memo', label: 'メモ' },
        { key: 'created_at', label: '登録日時' },
        { key: 'updated_at', label: '更新日時' }
      ], rows);
    }
    if (type === 'material-events') {
      const { rows } = await pool.query(
        `SELECT m.name AS material_name, m.category, e.actor_name, e.event_type,
           e.quantity_delta, e.stock_before, e.stock_after, e.memo, e.created_at
         FROM material_stock_events e
         JOIN materials m ON m.id = e.material_id
         ORDER BY e.created_at DESC`
      );
      return sendCsv(res, 'material-stock-events.csv', [
        { key: 'material_name', label: '材料名' },
        { key: 'category', label: 'カテゴリ' },
        { key: 'actor_name', label: '操作した利用者' },
        { key: 'event_type', label: '操作内容' },
        { key: 'quantity_delta', label: '変更数量' },
        { key: 'stock_before', label: '変更前在庫' },
        { key: 'stock_after', label: '変更後在庫' },
        { key: 'memo', label: 'メモ' },
        { key: 'created_at', label: '操作日時' }
      ], rows);
    }
    if (type === 'low-stock-materials') {
      const { rows } = await pool.query(
        `SELECT name, category, current_stock, unit, minimum_stock, storage_location, status, memo
         FROM materials
         WHERE deleted_at IS NULL AND current_stock <= minimum_stock
         ORDER BY name ASC`
      );
      return sendCsv(res, 'low-stock-materials.csv', [
        { key: 'name', label: '材料名' },
        { key: 'category', label: 'カテゴリ' },
        { key: 'current_stock', label: '現在庫' },
        { key: 'unit', label: '単位' },
        { key: 'minimum_stock', label: '最低在庫数' },
        { key: 'storage_location', label: '保管場所' },
        { key: 'status', label: '状態' },
        { key: 'memo', label: 'メモ' }
      ], rows);
    }
    if (type === 'monthly-summary') {
      const { rows } = await pool.query(
        `WITH bounds AS (
           SELECT $1::date AS month_start, ($1::date + INTERVAL '1 month')::date AS month_end
         ),
         month_days AS (
           SELECT COUNT(*)::numeric AS days
           FROM bounds, generate_series(month_start, month_end - INTERVAL '1 day', INTERVAL '1 day') d
         ),
         loan_days AS (
           SELECT l.tool_id, COUNT(DISTINCT d::date)::numeric AS checked_out_days
           FROM tool_loans l
           CROSS JOIN bounds b
           JOIN generate_series(
             GREATEST(l.checked_out_at::date, b.month_start),
             LEAST(COALESCE(l.returned_at, NOW())::date, b.month_end - INTERVAL '1 day'),
             INTERVAL '1 day'
           ) d ON TRUE
           WHERE l.status IN ('checked_out', 'returned')
             AND l.checked_out_at < b.month_end
             AND COALESCE(l.returned_at, NOW()) >= b.month_start
           GROUP BY l.tool_id
         ),
         checkout_counts AS (
           SELECT l.tool_id, COUNT(*)::int AS checkout_count
           FROM tool_loans l, bounds b
           WHERE l.status IN ('checked_out', 'returned')
             AND l.checked_out_at >= b.month_start
             AND l.checked_out_at < b.month_end
           GROUP BY l.tool_id
         )
         SELECT $2 AS month, t.name AS tool_name, t.management_number, t.category,
           COALESCE(cc.checkout_count, 0) AS checkout_count,
           COALESCE(ld.checked_out_days, 0) AS checked_out_days,
           ROUND(COALESCE(ld.checked_out_days, 0) / md.days * 100, 1) AS utilization_rate
         FROM tools t
         CROSS JOIN month_days md
         LEFT JOIN loan_days ld ON ld.tool_id = t.id
         LEFT JOIN checkout_counts cc ON cc.tool_id = t.id
         WHERE t.deleted_at IS NULL
         ORDER BY utilization_rate DESC, checkout_count DESC, t.name ASC`,
        [start, month]
      );
      return sendCsv(res, `monthly-summary-${month}.csv`, [
        { key: 'month', label: '月' },
        { key: 'tool_name', label: '工具名' },
        { key: 'management_number', label: '管理番号' },
        { key: 'category', label: 'カテゴリ' },
        { key: 'checkout_count', label: '月間持ち出し回数' },
        { key: 'checked_out_days', label: '持ち出し中だった日数' },
        { key: 'utilization_rate', label: '月間持ち出し率' }
      ], rows);
    }
    res.status(404).json({ error: 'CSV種類が見つかりません。' });
  } catch (error) {
    next(error);
  }
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use((error, _req, res, _next) => {
  const status = error.statusCode || (error.code === '23505' ? 409 : 500);
  const message = error.code === '23505'
    ? '同じ名前または管理番号がすでに登録されています。'
    : error.message || 'サーバーエラーが発生しました。';
  if (status >= 500) console.error(error);
  res.status(status).json({ error: message });
});

initDb()
  .then(() => {
    app.listen(port, () => {
      console.log(`Tool inventory app is running on http://localhost:${port}`);
    });
  })
  .catch((error) => {
    console.error('Failed to initialize database:', error);
    process.exit(1);
  });
