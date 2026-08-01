import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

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
  return compareJapaneseText(a.sortKey || a.name, b.sortKey || b.name)
    || compareJapaneseText(a.name, b.name)
    || compareJapaneseText(a.managementNumber, b.managementNumber)
    || compareJapaneseText(a.id, b.id);
}

function compareMaterialNames(a, b) {
  return compareJapaneseText(a.sortKey || a.name, b.sortKey || b.name)
    || compareJapaneseText(a.name, b.name)
    || compareJapaneseText(a.category, b.category)
    || compareJapaneseText(a.id, b.id);
}

function compareMaterialsForList(a, b) {
  return Number(b.isLowStock) - Number(a.isLowStock) || compareMaterialNames(a, b);
}

const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();

const users = [
  { id: id(), name: '管理者', role: 'admin', active: true, createdAt: now(), updatedAt: now() },
  { id: id(), name: '佐藤', role: 'user', active: true, createdAt: now(), updatedAt: now() },
  { id: id(), name: '鈴木', role: 'user', active: true, createdAt: now(), updatedAt: now() },
  { id: id(), name: '田中', role: 'user', active: true, createdAt: now(), updatedAt: now() },
  { id: id(), name: '高橋', role: 'user', active: true, createdAt: now(), updatedAt: now() }
];

const tools = [
  tool('インパクトドライバー', 'いんぱくとどらいばー', 'T-001', '電動工具', '倉庫A 棚1', 'available', false, '18V。バッテリー確認。'),
  tool('丸ノコ', 'まるのこ', 'T-002', '電動工具', '倉庫A 棚2', 'available', false, '刃の状態を確認して使用。'),
  tool('レーザー墨出し器', 'れーざーすみだしき', 'T-003', '測定工具', '事務所キャビネット', 'available', true, '長期利用OK。三脚とセット。'),
  tool('ハンマードリル', 'はんまーどりる', 'T-004', '電動工具', '倉庫B', 'repair', false, 'チャック部点検中。'),
  tool('脚立 6尺', 'きゃたつ 6しゃく', 'T-005', '仮設工具', '資材置場', 'available', true, '長期利用OK。滑り止め確認。'),
  tool('トルクレンチ', 'とるくれんち', 'T-006', '測定工具', '事務所キャビネット', 'unavailable', false, '校正期限切れ。')
];

const materials = [
  material('ビス 4x25', 'びす 4x25', '消耗品', 120, '本', 30, '倉庫A 箱1', 'active', '内装用。'),
  material('コーキング材 クリア', 'こーきんぐざい くりあ', '接着・充填', 8, '本', 5, '倉庫A 棚3', 'active', '開封済みは別管理。'),
  material('養生テープ', 'ようじょうてーぷ', '養生材', 4, '巻', 6, '倉庫B', 'active', '在庫少なめ。'),
  material('替刃 L型', 'かえば Lがた', '消耗品', 18, '枚', 10, '事務所引き出し', 'active', 'カッター用。')
];

const loans = [];
const materialEvents = [];

seedDemoLoans();

function tool(name, sortKey, managementNumber, category, storageLocation, status, longTermUse, memo) {
  return { id: id(), name, sortKey, managementNumber, category, storageLocation, status, longTermUse, memo, deletedAt: null, createdAt: now(), updatedAt: now() };
}

function material(name, sortKey, category, currentStock, unit, minimumStock, storageLocation, status, memo) {
  return { id: id(), name, sortKey, category, currentStock, unit, minimumStock, storageLocation, status, memo, deletedAt: null, createdAt: now(), updatedAt: now() };
}

function hoursAgo(hours) {
  return new Date(Date.now() - hours * 36e5).toISOString();
}

function seedDemoLoans() {
  const sato = users.find((user) => user.name === '佐藤');
  const tanaka = users.find((user) => user.name === '田中');
  const suzuki = users.find((user) => user.name === '鈴木');
  const impact = tools.find((item) => item.name === 'インパクトドライバー');
  const saw = tools.find((item) => item.name === '丸ノコ');
  const laser = tools.find((item) => item.name === 'レーザー墨出し器');
  loans.push(
    {
      id: id(),
      toolId: impact.id,
      borrowerUserId: tanaka.id,
      borrowerName: tanaka.name,
      checkedOutAt: hoursAgo(3),
      checkOutMemo: '',
      longTermUse: false,
      returnedAt: null,
      returnerUserId: null,
      returnerName: null,
      returnNote: '',
      status: 'checked_out',
      cancelledAt: null,
      cancelReason: '',
      createdAt: hoursAgo(3),
      updatedAt: hoursAgo(3)
    },
    {
      id: id(),
      toolId: saw.id,
      borrowerUserId: tanaka.id,
      borrowerName: tanaka.name,
      checkedOutAt: hoursAgo(2),
      checkOutMemo: '',
      longTermUse: false,
      returnedAt: null,
      returnerUserId: null,
      returnerName: null,
      returnNote: '',
      status: 'checked_out',
      cancelledAt: null,
      cancelReason: '',
      createdAt: hoursAgo(2),
      updatedAt: hoursAgo(2)
    },
    {
      id: id(),
      toolId: laser.id,
      borrowerUserId: sato.id,
      borrowerName: sato.name,
      checkedOutAt: hoursAgo(30),
      checkOutMemo: '長時間表示の確認用',
      longTermUse: true,
      returnedAt: null,
      returnerUserId: null,
      returnerName: null,
      returnNote: '',
      status: 'checked_out',
      cancelledAt: null,
      cancelReason: '',
      createdAt: hoursAgo(30),
      updatedAt: hoursAgo(30)
    },
    {
      id: id(),
      toolId: impact.id,
      borrowerUserId: suzuki.id,
      borrowerName: suzuki.name,
      checkedOutAt: hoursAgo(52),
      checkOutMemo: '',
      longTermUse: false,
      returnedAt: hoursAgo(48),
      returnerUserId: suzuki.id,
      returnerName: suzuki.name,
      returnNote: '返却済みサンプル',
      status: 'returned',
      cancelledAt: null,
      cancelReason: '',
      createdAt: hoursAgo(52),
      updatedAt: hoursAgo(48)
    }
  );
}

function actor(req) {
  return users.find((user) => user.id === req.header('x-user-id') && user.active);
}

function requireActor(req, res, next) {
  const user = actor(req);
  if (!user) return res.status(401).json({ error: '利用者を選択してください。' });
  req.actor = user;
  next();
}

function requireAdmin(req, res, next) {
  if (req.actor?.role !== 'admin') return res.status(403).json({ error: '管理者権限が必要です。' });
  next();
}

function currentLoanFor(toolId) {
  return loans.find((loan) => loan.toolId === toolId && loan.status === 'checked_out' && !loan.returnedAt);
}

function mapTool(item) {
  const activeLoan = currentLoanFor(item.id);
  const usage = loans.filter((loan) => loan.toolId === item.id && ['checked_out', 'returned'].includes(loan.status));
  const checkedOutAt = activeLoan?.checkedOutAt ? new Date(activeLoan.checkedOutAt) : null;
  return {
    ...item,
    statusLabel: statusLabels[item.status] || item.status,
    activeLoanId: activeLoan?.id,
    borrowerUserId: activeLoan?.borrowerUserId,
    borrowerName: activeLoan?.borrowerName,
    checkedOutAt: activeLoan?.checkedOutAt,
    isCheckedOut: Boolean(activeLoan),
    hoursOut: checkedOutAt ? (Date.now() - checkedOutAt.getTime()) / 36e5 : 0,
    usageCount: usage.length,
    lastUsedAt: usage.map((loan) => loan.checkedOutAt).sort().at(-1)
  };
}

function mapLoan(loan) {
  const item = tools.find((entry) => entry.id === loan.toolId);
  return {
    ...loan,
    tool_id: loan.toolId,
    toolId: loan.toolId,
    toolName: item?.name || '',
    managementNumber: item?.managementNumber || '',
    category: item?.category || ''
  };
}

function mapMaterial(item) {
  const usage = materialEvents.filter((event) => event.materialId === item.id && event.eventType === '使用');
  return {
    ...item,
    statusLabel: materialStatusLabels[item.status] || item.status,
    isLowStock: Number(item.currentStock) <= Number(item.minimumStock),
    usageCount: usage.length,
    lastUsedAt: usage.map((event) => event.createdAt).sort().at(-1)
  };
}

function mapMaterialEvent(event) {
  const item = materials.find((entry) => entry.id === event.materialId);
  return {
    ...event,
    materialName: item?.name || '',
    category: item?.category || ''
  };
}

function matches(value, q) {
  return String(value || '').toLowerCase().includes(q.toLowerCase());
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

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, database: 'demo-memory', ssl: false, autoMigrate: false });
});

app.get('/api/users', (_req, res) => {
  res.json({ users: users.filter((user) => user.active) });
});

app.post('/api/users', requireActor, requireAdmin, (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: '利用者名を入力してください。' });
  const user = { id: id(), name, role: req.body.role === 'admin' ? 'admin' : 'user', active: true, createdAt: now(), updatedAt: now() };
  users.push(user);
  res.status(201).json({ user });
});

app.put('/api/users/:id', requireActor, requireAdmin, (req, res) => {
  const user = users.find((item) => item.id === req.params.id && item.active);
  if (!user) return res.status(404).json({ error: '利用者が見つかりません。' });
  user.name = String(req.body.name || '').trim();
  user.role = req.body.role === 'admin' ? 'admin' : 'user';
  user.updatedAt = now();
  res.json({ user });
});

app.delete('/api/users/:id', requireActor, requireAdmin, (req, res) => {
  const user = users.find((item) => item.id === req.params.id);
  if (user) user.active = false;
  res.json({ ok: true });
});

app.get('/api/tools', (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '');
  const category = String(req.query.category || '');
  const availability = String(req.query.availability || '');
  let rows = tools.filter((item) => !item.deletedAt).map(mapTool);
  if (q) rows = rows.filter((item) => matches(item.name, q) || matches(item.managementNumber, q) || matches(item.category, q));
  if (status === 'needs_attention') rows = rows.filter((item) => ['unavailable', 'repair'].includes(item.status));
  else if (status) rows = rows.filter((item) => item.status === status);
  if (category) rows = rows.filter((item) => item.category === category);
  if (availability === 'available') rows = rows.filter((item) => !item.isCheckedOut && item.status === 'available');
  if (availability === 'checked_out') rows = rows.filter((item) => item.isCheckedOut);
  rows.sort(compareToolNames);
  res.json({ tools: rows, categories: [...new Set(rows.map((item) => item.category).filter(Boolean))].sort(compareJapaneseText) });
});

app.post('/api/tools', requireActor, requireAdmin, (req, res) => {
  const item = tool(req.body.name, req.body.sortKey || req.body.sort_key || '', req.body.managementNumber, req.body.category || '', req.body.storageLocation || '', req.body.status || 'available', req.body.longTermUse === true || req.body.longTermUse === 'true' || req.body.longTermUse === 'on', req.body.memo || '');
  tools.push(item);
  res.status(201).json({ tool: mapTool(item) });
});

app.put('/api/tools/:id', requireActor, requireAdmin, (req, res) => {
  const item = tools.find((entry) => entry.id === req.params.id && !entry.deletedAt);
  if (!item) return res.status(404).json({ error: '工具が見つかりません。' });
  Object.assign(item, {
    name: req.body.name,
    sortKey: req.body.sortKey || req.body.sort_key || '',
    managementNumber: req.body.managementNumber,
    category: req.body.category || '',
    storageLocation: req.body.storageLocation || '',
    status: req.body.status || 'available',
    longTermUse: req.body.longTermUse === true || req.body.longTermUse === 'true' || req.body.longTermUse === 'on',
    memo: req.body.memo || '',
    updatedAt: now()
  });
  res.json({ tool: mapTool(item) });
});

app.delete('/api/tools/:id', requireActor, requireAdmin, (req, res) => {
  const item = tools.find((entry) => entry.id === req.params.id);
  if (item) item.deletedAt = now();
  res.json({ ok: true });
});

app.post('/api/loans', requireActor, (req, res) => {
  const toolIds = [...new Set((Array.isArray(req.body.toolIds) ? req.body.toolIds : [req.body.toolId]).filter(Boolean))];
  const created = [];
  for (const toolId of toolIds) {
    const item = tools.find((entry) => entry.id === toolId && !entry.deletedAt);
    if (!item || item.status !== 'available' || currentLoanFor(toolId)) continue;
    const loan = {
      id: id(),
      toolId,
      borrowerUserId: req.actor.id,
      borrowerName: req.actor.name,
      checkedOutAt: now(),
      checkOutMemo: req.body.memo || '',
      longTermUse: req.body.longTermUse === true || req.body.longTermUse === 'true' || req.body.longTermUse === 'on',
      returnedAt: null,
      returnerUserId: null,
      returnerName: null,
      returnNote: '',
      status: 'checked_out',
      cancelledAt: null,
      cancelReason: '',
      createdAt: now(),
      updatedAt: now()
    };
    loans.push(loan);
    created.push(mapLoan(loan));
  }
  res.status(201).json({ loans: created });
});

app.post('/api/loans/return', requireActor, (req, res) => {
  const loanIds = [...new Set((Array.isArray(req.body.loanIds) ? req.body.loanIds : [req.body.loanId]).filter(Boolean))];
  const updated = [];
  for (const loanId of loanIds) {
    const loan = loans.find((entry) => entry.id === loanId && entry.status === 'checked_out');
    if (!loan) continue;
    if (req.actor.role !== 'admin' && loan.borrowerUserId !== req.actor.id) return res.status(403).json({ error: '自分以外の持ち出しは管理者のみ返却できます。' });
    Object.assign(loan, { status: 'returned', returnedAt: now(), returnerUserId: req.actor.id, returnerName: req.actor.name, returnNote: req.body.note || '', updatedAt: now() });
    updated.push(mapLoan(loan));
  }
  res.json({ loans: updated });
});

app.post('/api/loans/:id/cancel', requireActor, (req, res) => {
  const loan = loans.find((entry) => entry.id === req.params.id && entry.status === 'checked_out');
  if (!loan) return res.status(404).json({ error: '取り消せる持ち出し記録が見つかりません。' });
  Object.assign(loan, { status: 'cancelled', cancelledAt: now(), cancelReason: req.body.reason || '持ち出し直後の取り消し', updatedAt: now() });
  res.json({ loan: mapLoan(loan) });
});

app.get('/api/loans/current', (req, res) => {
  const userId = String(req.query.userId || '');
  let rows = loans.filter((loan) => loan.status === 'checked_out' && !loan.returnedAt).map(mapLoan);
  if (userId) rows = rows.filter((loan) => loan.borrowerUserId === userId);
  res.json({ loans: rows });
});

app.get('/api/loans/history', (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '');
  const user = String(req.query.user || '').trim();
  const toolId = String(req.query.toolId || '');
  let rows = loans.map(mapLoan);
  if (q) rows = rows.filter((loan) => matches(loan.toolName, q) || matches(loan.managementNumber, q) || matches(loan.category, q));
  if (status) rows = rows.filter((loan) => loan.status === status);
  if (user) rows = rows.filter((loan) => matches(loan.borrowerName, user) || matches(loan.returnerName, user));
  if (toolId) rows = rows.filter((loan) => loan.toolId === toolId);
  res.json({ loans: rows.sort((a, b) => b.checkedOutAt.localeCompare(a.checkedOutAt)).slice(0, 300) });
});

app.get('/api/materials', (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '');
  const category = String(req.query.category || '');
  const stockState = String(req.query.stockState || (String(req.query.lowStockOnly || '') === 'true' ? 'low' : ''));
  let rows = materials.filter((item) => !item.deletedAt).map(mapMaterial);
  if (q) rows = rows.filter((item) => matches(item.name, q) || matches(item.category, q) || matches(item.storageLocation, q));
  if (status) rows = rows.filter((item) => item.status === status);
  if (category) rows = rows.filter((item) => item.category === category);
  if (stockState === 'low') rows = rows.filter((item) => item.isLowStock);
  if (stockState === 'available') rows = rows.filter((item) => !item.isLowStock);
  rows.sort(compareMaterialsForList);
  res.json({ materials: rows, categories: [...new Set(rows.map((item) => item.category).filter(Boolean))].sort(compareJapaneseText) });
});

app.post('/api/materials', requireActor, requireAdmin, (req, res) => {
  const item = material(req.body.name, req.body.sortKey || req.body.sort_key || '', req.body.category || '', Number(req.body.currentStock || 0), req.body.unit || '', Number(req.body.minimumStock || 0), req.body.storageLocation || '', req.body.status || 'active', req.body.memo || '');
  materials.push(item);
  res.status(201).json({ material: mapMaterial(item) });
});

app.put('/api/materials/:id', requireActor, requireAdmin, (req, res) => {
  const item = materials.find((entry) => entry.id === req.params.id && !entry.deletedAt);
  if (!item) return res.status(404).json({ error: '材料が見つかりません。' });
  const before = Number(item.currentStock);
  Object.assign(item, {
    name: req.body.name,
    sortKey: req.body.sortKey || req.body.sort_key || '',
    category: req.body.category || '',
    currentStock: Number(req.body.currentStock || 0),
    unit: req.body.unit || '',
    minimumStock: Number(req.body.minimumStock || 0),
    storageLocation: req.body.storageLocation || '',
    status: req.body.status || 'active',
    memo: req.body.memo || '',
    updatedAt: now()
  });
  if (before !== item.currentStock) addMaterialEvent(item, req.actor, '調整', item.currentStock - before, before, item.currentStock, req.body.adjustMemo || '管理者による在庫調整');
  res.json({ material: mapMaterial(item) });
});

app.delete('/api/materials/:id', requireActor, requireAdmin, (req, res) => {
  const item = materials.find((entry) => entry.id === req.params.id);
  if (item) item.deletedAt = now();
  res.json({ ok: true });
});

function addMaterialEvent(item, user, eventType, delta, before, after, memo = '') {
  const event = { id: id(), materialId: item.id, actorUserId: user.id, actorName: user.name, eventType, quantityDelta: delta, stockBefore: before, stockAfter: after, memo, createdAt: now() };
  materialEvents.push(event);
  return event;
}

app.post('/api/materials/:id/use', requireActor, (req, res) => {
  const item = materials.find((entry) => entry.id === req.params.id && !entry.deletedAt);
  const quantity = Number(req.body.quantity || 0);
  if (!item || quantity <= 0) return res.status(400).json({ error: '材料と数量を確認してください。' });
  if (item.currentStock - quantity < 0) return res.status(409).json({ error: '在庫数がマイナスになるため確定できません。' });
  const before = item.currentStock;
  item.currentStock -= quantity;
  item.updatedAt = now();
  const event = addMaterialEvent(item, req.actor, '使用', -quantity, before, item.currentStock, req.body.memo || '');
  res.status(201).json({ material: mapMaterial(item), event: mapMaterialEvent(event) });
});

app.post('/api/materials/:id/restock', requireActor, (req, res) => {
  const item = materials.find((entry) => entry.id === req.params.id && !entry.deletedAt);
  const quantity = Number(req.body.quantity || 0);
  if (!item || quantity <= 0) return res.status(400).json({ error: '材料と数量を確認してください。' });
  const before = item.currentStock;
  item.currentStock += quantity;
  item.updatedAt = now();
  const event = addMaterialEvent(item, req.actor, '補充', quantity, before, item.currentStock, req.body.memo || '');
  res.status(201).json({ material: mapMaterial(item), event: mapMaterialEvent(event) });
});

app.get('/api/material-events', (req, res) => {
  const q = String(req.query.q || '').trim();
  const eventType = String(req.query.eventType || '');
  const user = String(req.query.user || '').trim();
  let rows = materialEvents.map(mapMaterialEvent);
  if (q) rows = rows.filter((event) => matches(event.materialName, q) || matches(event.category, q));
  if (eventType) rows = rows.filter((event) => event.eventType === eventType);
  if (user) rows = rows.filter((event) => matches(event.actorName, user));
  res.json({ events: rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 300) });
});

app.post('/api/material-events/:id/undo', requireActor, (req, res) => {
  const event = materialEvents.find((entry) => entry.id === req.params.id);
  if (!event || event.eventType === '取り消し') return res.status(404).json({ error: '取り消す履歴が見つかりません。' });
  const item = materials.find((entry) => entry.id === event.materialId);
  const delta = -event.quantityDelta;
  if (item.currentStock + delta < 0) return res.status(409).json({ error: '在庫数がマイナスになるため取り消しできません。' });
  const before = item.currentStock;
  item.currentStock += delta;
  const undo = addMaterialEvent(item, req.actor, '取り消し', delta, before, item.currentStock, `確定後の取り消し / event:${event.id}`);
  res.json({ material: mapMaterial(item), event: mapMaterialEvent(undo) });
});

app.get('/api/reports/monthly', requireActor, requireAdmin, (req, res) => {
  const month = String(req.query.month || new Date().toISOString().slice(0, 7));
  const monthLoans = loans.filter((loan) => loan.checkedOutAt.slice(0, 7) === month && ['checked_out', 'returned'].includes(loan.status));
  const toolUsage = tools.filter((item) => !item.deletedAt).map((item) => {
    const count = monthLoans.filter((loan) => loan.toolId === item.id).length;
    return { tool_name: item.name, management_number: item.managementNumber, category: item.category, checkout_count: count, checked_out_days: count, utilization_rate: Math.min(count * 3.3, 100).toFixed(1) };
  }).sort((a, b) => Number(b.checkout_count) - Number(a.checkout_count));
  const ranking = toolUsage.filter((row) => row.checkout_count > 0).slice(0, 10);
  const unusedTools = toolUsage.filter((row) => row.checkout_count === 0);
  const borrowerCounts = [...new Set(monthLoans.map((loan) => loan.borrowerName))].map((name) => ({ borrower_name: name, checkout_count: monthLoans.filter((loan) => loan.borrowerName === name).length }));
  res.json({ month, toolUsage, ranking, unusedTools, borrowerCounts });
});

app.get('/api/csv/:type', requireActor, requireAdmin, (req, res) => {
  const type = req.params.type;
  if (type === 'tools') return sendCsv(res, 'tools.csv', [{ key: 'name', label: '工具名' }, { key: 'managementNumber', label: '管理番号' }, { key: 'category', label: 'カテゴリ' }, { key: 'status', label: '状態' }], tools.filter((item) => !item.deletedAt));
  if (type === 'tool-loans') return sendCsv(res, 'tool-loan-history.csv', [{ key: 'toolName', label: '工具名' }, { key: 'borrowerName', label: '持ち出し者' }, { key: 'checkedOutAt', label: '持ち出し日時' }, { key: 'status', label: '状態' }], loans.map(mapLoan));
  if (type === 'current-loans') return sendCsv(res, 'current-tool-loans.csv', [{ key: 'toolName', label: '工具名' }, { key: 'borrowerName', label: '持ち出し者' }, { key: 'checkedOutAt', label: '持ち出し日時' }], loans.filter((loan) => loan.status === 'checked_out').map(mapLoan));
  if (type === 'materials') return sendCsv(res, 'materials.csv', [{ key: 'name', label: '材料名' }, { key: 'currentStock', label: '現在庫' }, { key: 'unit', label: '単位' }, { key: 'minimumStock', label: '最低在庫数' }], materials.filter((item) => !item.deletedAt));
  if (type === 'material-events') return sendCsv(res, 'material-stock-events.csv', [{ key: 'materialName', label: '材料名' }, { key: 'actorName', label: '利用者' }, { key: 'eventType', label: '操作' }, { key: 'quantityDelta', label: '数量' }], materialEvents.map(mapMaterialEvent));
  if (type === 'low-stock-materials') return sendCsv(res, 'low-stock-materials.csv', [{ key: 'name', label: '材料名' }, { key: 'currentStock', label: '現在庫' }, { key: 'minimumStock', label: '最低在庫数' }], materials.filter((item) => mapMaterial(item).isLowStock));
  if (type === 'monthly-summary') return sendCsv(res, 'monthly-summary.csv', [{ key: 'tool_name', label: '工具名' }, { key: 'checkout_count', label: '持ち出し回数' }, { key: 'utilization_rate', label: '持ち出し率' }], tools.map((item) => ({ tool_name: item.name, checkout_count: loans.filter((loan) => loan.toolId === item.id).length, utilization_rate: 0 })));
  res.status(404).json({ error: 'CSV種類が見つかりません。' });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(port, () => {
  console.log(`Demo app is running on http://localhost:${port}`);
});
