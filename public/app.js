const statusOptions = [
  ['available', '使用可能'],
  ['unavailable', '使用不可'],
  ['repair', '修理中'],
  ['lost', '紛失'],
  ['disposed', '廃棄済み']
];

const loanStatusLabels = {
  checked_out: '持ち出し中',
  returned: '返却済み',
  cancelled: '取消済み'
};

const materialStatusOptions = [
  ['active', '使用中'],
  ['unavailable', '使用停止'],
  ['discontinued', '廃番']
];

const materialEventLabels = {
  使用: '使用',
  補充: '補充',
  調整: '調整',
  取り消し: '取り消し'
};

const app = document.querySelector('#app');
const state = {
  users: [],
  currentUser: null,
  tools: [],
  allTools: [],
  categories: [],
  materials: [],
  materialCategories: [],
  currentLoans: [],
  history: [],
  toolHistory: [],
  materialEvents: [],
  report: null,
  selectedBorrowIds: new Set(),
  selectedReturnIds: new Set(),
  selectedAdminReturnIds: new Set(),
  materialUseDrafts: {},
  borrowLongTermUse: false,
  tab: 'home',
  filters: {
    q: '',
    status: '',
    category: '',
    availability: ''
  },
  historyFilters: {
    q: '',
    user: '',
    status: '',
    date: ''
  },
  toolHistoryToolId: '',
  materialFilters: {
    q: '',
    status: '',
    category: '',
    stockState: ''
  },
  materialEventFilters: {
    q: '',
    user: '',
    eventType: '',
    date: ''
  },
  reportMonth: new Date().toISOString().slice(0, 7),
  editingToolId: null,
  editingMaterialId: null,
  editingUserId: null,
  toastTimer: null
};

function h(text) {
  return String(text ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function actorHeaders() {
  return state.currentUser ? { 'x-user-id': state.currentUser.id } : {};
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...actorHeaders(),
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || '通信に失敗しました。');
  return data;
}

function saveCurrentUser(user) {
  state.currentUser = user;
  localStorage.setItem('toolInventory.currentUserId', user.id);
}

function currentUserIsAdmin() {
  return state.currentUser?.role === 'admin';
}

function compareToolsByUsageAndRecency(a, b) {
  const usageDifference = Number(b.usageCount || 0) - Number(a.usageCount || 0);
  if (usageDifference) return usageDifference;

  const aLastUsed = a.lastUsedAt ? new Date(a.lastUsedAt).getTime() : 0;
  const bLastUsed = b.lastUsedAt ? new Date(b.lastUsedAt).getTime() : 0;
  if (aLastUsed !== bLastUsed) return bLastUsed - aLastUsed;

  return String(a.sortKey || a.name).localeCompare(String(b.sortKey || b.name), 'ja');
}

async function boot() {
  try {
    const usersData = await api('/api/users');
    state.users = usersData.users;
    const savedId = localStorage.getItem('toolInventory.currentUserId');
    state.currentUser = state.users.find((user) => user.id === savedId) || null;
    if (!state.currentUser && state.users.length === 1) saveCurrentUser(state.users[0]);
    await refreshData();
    render();
    if (!state.currentUser) showUserModal();
  } catch (error) {
    app.innerHTML = `
      <main class="main">
        <div class="notice danger">
          <strong>起動できませんでした。</strong><br />
          ${h(error.message)}<br />
          <span class="muted">DATABASE_URL が未設定、またはPostgreSQLに接続できない可能性があります。</span>
        </div>
      </main>`;
  }
}

async function refreshData() {
  const params = new URLSearchParams();
  if (state.filters.q) params.set('q', state.filters.q);
  if (state.filters.status) params.set('status', state.filters.status);
  if (state.filters.category) params.set('category', state.filters.category);
  if (state.filters.availability) params.set('availability', state.filters.availability);
  if (state.currentUser) params.set('userId', state.currentUser.id);

  const materialParams = new URLSearchParams();
  if (state.materialFilters.q) materialParams.set('q', state.materialFilters.q);
  if (state.materialFilters.status) materialParams.set('status', state.materialFilters.status);
  if (state.materialFilters.category) materialParams.set('category', state.materialFilters.category);
  if (state.materialFilters.stockState) materialParams.set('stockState', state.materialFilters.stockState);

  const allToolParams = new URLSearchParams();
  if (state.currentUser) allToolParams.set('userId', state.currentUser.id);

  const [toolsData, allToolsData, currentData, materialsData] = await Promise.all([
    api(`/api/tools?${params.toString()}`),
    api(`/api/tools?${allToolParams.toString()}`),
    api('/api/loans/current'),
    api(`/api/materials?${materialParams.toString()}`)
  ]);
  state.tools = toolsData.tools;
  state.allTools = allToolsData.tools;
  state.categories = toolsData.categories;
  state.currentLoans = currentData.loans;
  state.materials = materialsData.materials;
  state.materialCategories = materialsData.categories;
}

async function refreshUsers() {
  const data = await api('/api/users');
  state.users = data.users;
  if (state.currentUser) {
    state.currentUser = state.users.find((user) => user.id === state.currentUser.id) || null;
  }
}

async function refreshHistory() {
  const params = new URLSearchParams();
  Object.entries(state.historyFilters).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  const data = await api(`/api/loans/history?${params.toString()}`);
  state.history = data.loans;
}

async function refreshToolHistory() {
  const toolId = state.toolHistoryToolId || state.allTools[0]?.id || state.tools[0]?.id || '';
  state.toolHistoryToolId = toolId;
  if (!toolId) {
    state.toolHistory = [];
    return;
  }
  const params = new URLSearchParams({ toolId });
  const data = await api(`/api/loans/history?${params.toString()}`);
  state.toolHistory = data.loans;
}

async function refreshMaterialEvents() {
  const params = new URLSearchParams();
  Object.entries(state.materialEventFilters).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  const data = await api(`/api/material-events?${params.toString()}`);
  state.materialEvents = data.events;
}

async function refreshReport() {
  const params = new URLSearchParams({ month: state.reportMonth });
  state.report = await api(`/api/reports/monthly?${params.toString()}`);
}

function render() {
  const tabs = [
    ['home', 'トップ'],
    ['borrow', '持ち出し'],
    ['return', '返却'],
    ['currentStatus', '持出状況'],
    ['tools', '工具管理'],
    ['materials', '資機材'],
    ['materialHistory', '資機材履歴'],
    ['history', '履歴'],
    ['toolHistory', '工具別履歴'],
    ['reports', '集計'],
    ['csv', 'CSV'],
    ['admin', '管理者']
  ].filter(([id]) => !['admin', 'reports', 'csv'].includes(id) || currentUserIsAdmin());

  app.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="topbar-inner">
          <div class="brand-row">
            <div class="brand">
              <h1>持ち出し工具管理</h1>
              <p>同じURLにアクセスした全員で、同じPostgreSQLデータを共有します。</p>
            </div>
            <div class="user-pill">
              <strong>現在の利用者：${h(state.currentUser?.name || '未選択')}</strong>
              <button class="secondary" data-action="change-user">利用者を変更</button>
            </div>
          </div>
          <nav class="tabs">
            ${tabs.map(([id, label]) => `
              <button class="tab ${state.tab === id ? 'active' : ''}" data-tab="${id}">${label}</button>
            `).join('')}
          </nav>
        </div>
      </header>
      <main class="main">${renderTab()}</main>
    </div>
  `;
}

function renderTab() {
  if (!state.currentUser) {
    return `<div class="notice warn">利用者を選択してください。</div>`;
  }
  if (state.tab === 'borrow') return renderBorrow();
  if (state.tab === 'return') return renderReturn();
  if (state.tab === 'currentStatus') return renderCurrentStatus();
  if (state.tab === 'tools') return renderToolsAdmin();
  if (state.tab === 'materials') return renderMaterials();
  if (state.tab === 'materialHistory') return renderMaterialHistory();
  if (state.tab === 'history') return renderHistory();
  if (state.tab === 'toolHistory') return renderToolHistory();
  if (state.tab === 'reports') return renderReports();
  if (state.tab === 'csv') return renderCsv();
  if (state.tab === 'admin') return renderAdmin();
  return renderHome();
}

function renderHome() {
  const ownLoans = state.currentLoans.filter((loan) => loan.borrowerUserId === state.currentUser.id);
  const dashboardTools = state.allTools.length ? state.allTools : state.tools;
  const checkedOut = state.currentLoans.length;
  const available = dashboardTools.filter((tool) => !tool.isCheckedOut && tool.status === 'available').length;
  const problemTools = dashboardTools.filter((tool) => ['unavailable', 'repair'].includes(tool.status));
  const longLoans = state.currentLoans.filter((loan) => {
    const tool = dashboardTools.find((item) => item.id === loan.toolId);
    const hours = (Date.now() - new Date(loan.checkedOutAt).getTime()) / 36e5;
    return hours >= 24 && !loan.longTermUse && !tool?.longTermUse;
  });
  const lowStockMaterials = state.materials.filter((material) => material.isLowStock);
  const frequentlyUsedTools = dashboardTools
    .filter((tool) => !tool.isCheckedOut && tool.status === 'available')
    .sort(compareToolsByUsageAndRecency)
    .slice(0, 6);
  return `
    <section class="section">
      <div class="grid three">
        ${metric('自分が持ち出し中の工具', `${ownLoans.length}件`, 'own-loans')}
        ${metric('持ち出し可能', `${available}件`, 'available-tools')}
        ${metric('在庫が少ない資機材', `${lowStockMaterials.length}件`, 'low-stock-materials')}
      </div>
      <div class="grid three">
        ${metric('全員が持ち出し中の工具', `${checkedOut}件`, 'checked-out-tools')}
        ${metric('使用不可・修理中工具', `${problemTools.length}件`, 'problem-tools')}
        ${metric('現在の利用者', h(state.currentUser.name), 'change-user')}
      </div>
      ${longLoans.length ? `
        <div class="notice danger">
          <strong>長時間持ち出し中の工具があります。</strong><br />
          ${longLoans.map((loan) => `${h(loan.toolName)}（${h(loan.borrowerName)}・${formatElapsed((Date.now() - new Date(loan.checkedOutAt).getTime()) / 36e5)}）`).join('<br />')}
        </div>
      ` : ''}
      ${lowStockMaterials.length ? `
        <div class="notice warn">
          <strong>在庫が少ない資機材</strong><br />
          ${lowStockMaterials.map((material) => `${h(material.name)}：${formatStock(material)} / 最低 ${h(material.minimumStock)}${h(material.unit)}`).join('<br />')}
        </div>
      ` : ''}
      <div class="panel">
        <div class="split">
          <h2 class="panel-title">自分が持ち出し中の工具</h2>
          <button class="secondary" data-tab="return">返却画面へ</button>
        </div>
        ${ownLoans.length ? renderLoanCards(ownLoans, { selectable: false, showReturn: true }) : '<div class="empty">現在持ち出し中の工具はありません。</div>'}
      </div>
      <div class="panel">
        <div class="split">
          <h2 class="panel-title">よく使う・最近使った工具</h2>
          <button class="secondary" data-tab="borrow">持ち出し画面へ</button>
        </div>
        <div class="grid two">
          ${frequentlyUsedTools.map(renderToolCard).join('') || '<div class="empty">持ち出し可能な工具がありません。</div>'}
        </div>
      </div>
      <div class="notice">
        集計、CSV出力は次段階で追加しやすいように、工具・資機材の履歴をPostgreSQLに蓄積します。
      </div>
    </section>
  `;
}

function metric(label, value, shortcut = '') {
  const tag = shortcut ? 'button' : 'div';
  const attrs = shortcut ? `type="button" class="panel metric-card" data-action="home-shortcut" data-shortcut="${shortcut}"` : 'class="panel"';
  return `
    <${tag} ${attrs}>
      <div class="muted">${label}</div>
      <div style="font-size:1.7rem;font-weight:800;margin-top:4px">${value}</div>
      ${shortcut ? '<div class="metric-hint">タップして詳細を見る</div>' : ''}
    </${tag}>`;
}

function renderBorrow() {
  const availableTools = state.tools
    .filter((tool) => tool.status === 'available' && !tool.isCheckedOut)
    .sort(compareToolsByUsageAndRecency);
  const selectedCount = state.selectedBorrowIds.size;
  return `
    <section class="section borrow-section">
      <div class="panel">
        <h2 class="panel-title">工具を持ち出す</h2>
        ${renderFilters()}
        <label class="check-row" style="margin-top:10px">
          <input type="checkbox" data-borrow-long-term ${state.borrowLongTermUse ? 'checked' : ''} />
          <span>今回の持ち出しは長期として扱う（24時間以上でも長時間警告から除外）</span>
        </label>
      </div>
      <div class="grid two">
        ${availableTools.map((tool) => renderToolCard(tool, { selectableBorrow: true })).join('') || '<div class="empty">条件に合う持ち出し可能工具がありません。</div>'}
      </div>
      <div class="borrow-action-bar">
        <div>
          <strong>${selectedCount}件選択中</strong>
          <div class="muted">複数選択した工具をまとめて持ち出せます。</div>
        </div>
        <div class="actions">
          <button data-action="borrow-selected" ${selectedCount ? '' : 'disabled'}>
            選択した工具を持ち出し (${selectedCount})
          </button>
          <button class="secondary" data-action="clear-borrow-selection" ${selectedCount ? '' : 'disabled'}>選択解除</button>
        </div>
      </div>
    </section>
  `;
}

function renderReturn() {
  const ownLoans = state.currentLoans.filter((loan) => loan.borrowerUserId === state.currentUser.id);
  return `
    <section class="section">
      <div class="panel">
        <h2 class="panel-title">自分の工具を返却する</h2>
        <div class="actions">
          <button data-action="return-selected" ${state.selectedReturnIds.size ? '' : 'disabled'}>
            選択した工具を返却 (${state.selectedReturnIds.size})
          </button>
          <button class="secondary" data-action="return-all-own" ${ownLoans.length ? '' : 'disabled'}>すべて返却</button>
        </div>
      </div>
      ${ownLoans.length ? renderLoanCards(ownLoans, { selectable: true, selection: state.selectedReturnIds }) : '<div class="empty">現在持ち出し中の工具はありません。</div>'}
    </section>
  `;
}

function renderCurrentStatus() {
  const grouped = groupCurrentLoansByUser();
  return `
    <section class="section">
      <div class="panel">
        <div class="split">
          <div>
            <h2 class="panel-title">全体の持ち出し状況</h2>
            <div class="muted">誰が、どの工具を、いつから持ち出しているかを利用者ごとに表示します。</div>
          </div>
          <div class="actions">
            <button class="secondary" data-tab="return">自分の返却へ</button>
            ${currentUserIsAdmin() ? '<button class="secondary" data-tab="admin">管理者返却へ</button>' : ''}
          </div>
        </div>
      </div>
      ${grouped.length ? `
        <div class="grid two">
          ${grouped.map(renderBorrowerStatusCard).join('')}
        </div>
      ` : '<div class="empty">現在持ち出し中の工具はありません。</div>'}
    </section>
  `;
}

function groupCurrentLoansByUser() {
  const groups = new Map();
  state.currentLoans.forEach((loan) => {
    const key = loan.borrowerUserId || loan.borrowerName;
    if (!groups.has(key)) {
      groups.set(key, {
        borrowerUserId: loan.borrowerUserId,
        borrowerName: loan.borrowerName,
        loans: []
      });
    }
    groups.get(key).loans.push(loan);
  });
  return [...groups.values()]
    .map((group) => ({
      ...group,
      loans: group.loans.sort((a, b) => new Date(a.checkedOutAt) - new Date(b.checkedOutAt))
    }))
    .sort((a, b) => {
      const self = Number(b.borrowerUserId === state.currentUser.id) - Number(a.borrowerUserId === state.currentUser.id);
      if (self) return self;
      return a.borrowerName.localeCompare(b.borrowerName, 'ja');
    });
}

function renderBorrowerStatusCard(group) {
  const isCurrentUser = group.borrowerUserId === state.currentUser.id;
  const toolNames = group.loans.map((loan) => loan.toolName).join('、');
  return `
    <article class="card borrower-status ${isCurrentUser ? 'selected' : ''}">
      <div class="card-head">
        <div>
          <div class="tool-name">${h(group.borrowerName)} ${isCurrentUser ? '（自分）' : ''}</div>
          <div class="muted">${h(toolNames)} 持ち出し中</div>
        </div>
        <span class="chip ${isCurrentUser ? 'ok' : 'warn'}">${group.loans.length}件</span>
      </div>
      <div class="loan-list">
        ${group.loans.map((loan) => {
          const hours = (Date.now() - new Date(loan.checkedOutAt).getTime()) / 36e5;
          const tool = (state.allTools.length ? state.allTools : state.tools).find((item) => item.id === loan.toolId);
          const severity = tool?.longTermUse || loan.longTermUse ? '' : hours >= 24 ? 'danger' : hours >= 8 ? 'warn' : '';
          return `
            <div class="loan-row ${severity}">
              <div>
                <strong>${h(loan.toolName)}</strong>
                <div class="meta">
                  <span>${h(loan.managementNumber)}</span>
                  <span>${h(loan.category || '')}</span>
                  ${tool?.longTermUse || loan.longTermUse ? '<span class="chip ok">長期利用</span>' : ''}
                </div>
              </div>
              <div class="loan-time">
                <span>${formatDate(loan.checkedOutAt)}から</span>
                <strong>${formatElapsed(hours)}</strong>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </article>
  `;
}

function renderToolsAdmin() {
  if (!currentUserIsAdmin()) {
    return `
      <section class="section">
        <div class="notice warn">工具の登録・編集・削除は管理者のみ操作できます。</div>
        <div class="panel">
          <h2 class="panel-title">工具一覧</h2>
          ${renderFilters()}
        </div>
        <div class="grid two">${state.tools.map(renderToolCard).join('')}</div>
      </section>`;
  }
  const editing = state.tools.find((tool) => tool.id === state.editingToolId);
  return `
    <section class="section">
      <div class="panel">
        <h2 class="panel-title">${editing ? '工具を編集' : '工具を登録'}</h2>
        ${renderToolForm(editing)}
      </div>
      <div class="panel">
        <h2 class="panel-title">工具一覧</h2>
        ${renderFilters()}
      </div>
      <div class="grid two">${state.tools.map((tool) => renderToolCard(tool, { admin: true })).join('')}</div>
    </section>
  `;
}

function renderMaterials() {
  const editing = state.materials.find((material) => material.id === state.editingMaterialId);
  return `
    <section class="section">
      ${currentUserIsAdmin() ? `
        <div class="panel">
          <h2 class="panel-title">${editing ? '資機材を編集' : '資機材を登録'}</h2>
          ${renderMaterialForm(editing)}
        </div>
      ` : ''}
      <div class="panel">
        <div class="split">
          <h2 class="panel-title">資機材在庫</h2>
          <button class="secondary" data-tab="materialHistory">資機材履歴へ</button>
        </div>
        ${renderMaterialFilters()}
      </div>
      <div class="grid two">
        ${state.materials.map(renderMaterialCard).join('') || '<div class="empty">条件に合う資機材がありません。</div>'}
      </div>
    </section>
  `;
}

function renderMaterialFilters() {
  return `
    <div class="filters">
      <input data-material-filter="q" placeholder="資機材名・カテゴリ・保管場所で検索" value="${h(state.materialFilters.q)}" />
      <select data-material-filter="category">
        <option value="">カテゴリすべて</option>
        ${state.materialCategories.map((category) => `<option value="${h(category)}" ${state.materialFilters.category === category ? 'selected' : ''}>${h(category)}</option>`).join('')}
      </select>
      <select data-material-filter="stockState">
        <option value="">在庫状態すべて</option>
        <option value="available" ${state.materialFilters.stockState === 'available' ? 'selected' : ''}>在庫有</option>
        <option value="low" ${state.materialFilters.stockState === 'low' ? 'selected' : ''}>在庫少</option>
      </select>
      <select data-material-filter="status">
        <option value="">取扱設定すべて</option>
        ${materialStatusOptions.map(([value, label]) => `<option value="${value}" ${state.materialFilters.status === value ? 'selected' : ''}>${label}</option>`).join('')}
      </select>
    </div>`;
}

function renderMaterialForm(material) {
  return `
    <form class="form-grid" data-form="material">
      <label>資機材名<input name="name" value="${h(material?.name || '')}" required /></label>
      <label>フリガナ（並び順）<input name="sortKey" value="${h(material?.sortKey || '')}" placeholder="例：びす、ようじょうてーぷ" /></label>
      <label>カテゴリ<input name="category" value="${h(material?.category || '')}" /></label>
      <label>現在庫<input name="currentStock" type="number" min="0" step="0.01" value="${h(material?.currentStock ?? 0)}" required /></label>
      <label>単位<input name="unit" value="${h(material?.unit || '')}" placeholder="本、巻、枚など" /></label>
      <label>最低在庫数<input name="minimumStock" type="number" min="0" step="0.01" value="${h(material?.minimumStock ?? 0)}" /></label>
      <label>保管場所<input name="storageLocation" value="${h(material?.storageLocation || '')}" /></label>
      <label>取扱設定
        <select name="status">
          ${materialStatusOptions.map(([value, label]) => `<option value="${value}" ${material?.status === value ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
      </label>
      <label class="full">在庫調整メモ<input name="adjustMemo" value="" placeholder="現在庫を変更する時だけ履歴に残ります" /></label>
      <label class="full">メモ<textarea name="memo">${h(material?.memo || '')}</textarea></label>
      <div class="actions full">
        <button type="submit">${material ? '更新' : '登録'}</button>
        ${material ? '<button type="button" class="secondary" data-action="cancel-material-edit">編集をやめる</button>' : ''}
      </div>
    </form>
  `;
}

function renderMaterialCard(material) {
  const draft = state.materialUseDrafts[material.id] || 0;
  const canUse = material.status === 'active' && material.currentStock > 0;
  return `
    <article class="card">
      <div class="card-head">
        <div>
          <div class="tool-name">${h(material.name)}</div>
          <div class="meta">
            <span>${h(material.category || 'カテゴリなし')}</span>
            <span>${h(material.storageLocation || '保管場所未設定')}</span>
          </div>
        </div>
        <span class="chip ${material.isLowStock ? 'warn' : 'ok'}">${material.isLowStock ? '在庫少' : '在庫有'}</span>
      </div>
      <div class="split">
        <div>
          <div class="muted">現在庫</div>
          <div style="font-size:1.5rem;font-weight:800">${formatStock(material)}</div>
        </div>
        <div>
          <div class="muted">最低在庫</div>
          <div style="font-weight:800">${h(material.minimumStock)}${h(material.unit)}</div>
        </div>
      </div>
      ${material.isLowStock ? '<div class="notice warn">在庫が最低在庫数以下です。</div>' : ''}
      ${material.memo ? `<div class="muted">${h(material.memo)}</div>` : ''}
      <div class="stock-control">
        <div class="split">
          <strong>今回使用：-${draft}${h(material.unit)}</strong>
          <button class="secondary" data-action="material-use-minus" data-id="${material.id}" ${canUse ? '' : 'disabled'}>-1</button>
        </div>
        <div class="actions" style="margin-top:8px">
          <button data-action="material-use-confirm" data-id="${material.id}" ${draft > 0 ? '' : 'disabled'}>使用を確定</button>
          <button class="secondary" data-action="material-use-reset" data-id="${material.id}" ${draft > 0 ? '' : 'disabled'}>リセット</button>
          <button class="secondary" data-action="material-restock" data-id="${material.id}">在庫補充</button>
        </div>
      </div>
      <div class="meta">
        <span>使用回数 ${material.usageCount}</span>
        ${material.lastUsedAt ? `<span>最近 ${formatDate(material.lastUsedAt)}</span>` : ''}
      </div>
      ${currentUserIsAdmin() ? `
        <div class="actions">
          <button class="secondary" data-action="edit-material" data-id="${material.id}">編集</button>
          <button class="danger" data-action="delete-material" data-id="${material.id}">削除</button>
        </div>
      ` : ''}
    </article>`;
}

function renderMaterialHistory() {
  return `
    <section class="section">
      <div class="panel">
        <div class="split">
          <h2 class="panel-title">資機材在庫変更履歴</h2>
          <button class="secondary" data-action="load-material-events">検索</button>
        </div>
        <div class="filters">
          <input data-material-event-filter="q" placeholder="資機材名・カテゴリ" value="${h(state.materialEventFilters.q)}" />
          <input data-material-event-filter="user" placeholder="操作した利用者" value="${h(state.materialEventFilters.user)}" />
          <select data-material-event-filter="eventType">
            <option value="">操作すべて</option>
            ${Object.keys(materialEventLabels).map((value) => `<option value="${h(value)}" ${state.materialEventFilters.eventType === value ? 'selected' : ''}>${h(value)}</option>`).join('')}
          </select>
          <input data-material-event-filter="date" type="date" value="${h(state.materialEventFilters.date)}" />
        </div>
      </div>
      <div class="panel table-wrap">
        ${renderMaterialEventsTable()}
      </div>
    </section>
  `;
}

function renderMaterialEventsTable() {
  if (!state.materialEvents.length) return '<div class="empty">検索ボタンで資機材履歴を表示します。</div>';
  return `
    <table>
      <thead>
        <tr>
          <th>資機材</th><th>操作</th><th>利用者</th><th>日時</th><th>変更数</th><th>変更前</th><th>変更後</th><th>メモ</th><th>操作</th>
        </tr>
      </thead>
      <tbody>
        ${state.materialEvents.map((event) => `
          <tr>
            <td>${h(event.materialName)}<br /><span class="muted">${h(event.category || '')}</span></td>
            <td>${h(event.eventType)}</td>
            <td>${h(event.actorName)}</td>
            <td>${formatDate(event.createdAt)}</td>
            <td>${event.quantityDelta > 0 ? '+' : ''}${h(event.quantityDelta)}</td>
            <td>${h(event.stockBefore)}</td>
            <td>${h(event.stockAfter)}</td>
            <td>${h(event.memo || '')}</td>
            <td>
              <button class="secondary" data-action="undo-material-event" data-id="${event.id}" ${event.eventType === '取り消し' ? 'disabled' : ''}>取り消し</button>
            </td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

function renderReports() {
  const report = state.report;
  return `
    <section class="section">
      <div class="panel">
        <div class="split">
          <h2 class="panel-title">月間集計</h2>
          <div class="actions">
            <input data-report-month type="month" value="${h(state.reportMonth)}" style="max-width:170px" />
            <button data-action="load-report">集計を表示</button>
          </div>
        </div>
      </div>
      ${report ? `
        <div class="grid three">
          ${metric('対象月', h(report.month))}
          ${metric('持ち出し記録あり工具', `${report.toolUsage.filter((row) => Number(row.checkout_count) > 0).length}件`)}
          ${metric('未使用工具', `${report.unusedTools.length}件`)}
        </div>
        <div class="panel table-wrap">
          <h2 class="panel-title">工具ごとの月間持ち出し率</h2>
          ${renderReportTable(report.toolUsage)}
        </div>
        <div class="grid two">
          <div class="panel table-wrap">
            <h2 class="panel-title">よく持ち出されている工具</h2>
            ${renderRankingTable(report.ranking)}
          </div>
          <div class="panel table-wrap">
            <h2 class="panel-title">持ち出し者ごとの回数</h2>
            ${renderBorrowerCountTable(report.borrowerCounts)}
          </div>
        </div>
        <div class="panel table-wrap">
          <h2 class="panel-title">使われていない工具</h2>
          ${renderUnusedToolsTable(report.unusedTools)}
        </div>
      ` : '<div class="empty">集計を表示ボタンで月間集計を読み込みます。</div>'}
    </section>
  `;
}

function renderReportTable(rows) {
  if (!rows.length) return '<div class="empty">集計データがありません。</div>';
  return `
    <table>
      <thead><tr><th>工具</th><th>管理番号</th><th>カテゴリ</th><th>持ち出し回数</th><th>持ち出し日数</th><th>持ち出し率</th></tr></thead>
      <tbody>
        ${rows.map((row) => `
          <tr>
            <td>${h(row.tool_name)}</td>
            <td>${h(row.management_number)}</td>
            <td>${h(row.category || '')}</td>
            <td>${h(row.checkout_count)}</td>
            <td>${h(row.checked_out_days)}</td>
            <td>${h(row.utilization_rate)}%</td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

function renderRankingTable(rows) {
  if (!rows.length) return '<div class="empty">対象月の持ち出しはありません。</div>';
  return `
    <table>
      <thead><tr><th>工具</th><th>管理番号</th><th>回数</th></tr></thead>
      <tbody>
        ${rows.map((row) => `
          <tr><td>${h(row.tool_name)}</td><td>${h(row.management_number)}</td><td>${h(row.checkout_count)}</td></tr>
        `).join('')}
      </tbody>
    </table>`;
}

function renderBorrowerCountTable(rows) {
  if (!rows.length) return '<div class="empty">対象月の持ち出しはありません。</div>';
  return `
    <table>
      <thead><tr><th>利用者</th><th>回数</th></tr></thead>
      <tbody>
        ${rows.map((row) => `<tr><td>${h(row.borrower_name)}</td><td>${h(row.checkout_count)}</td></tr>`).join('')}
      </tbody>
    </table>`;
}

function renderUnusedToolsTable(rows) {
  if (!rows.length) return '<div class="empty">対象月はすべての工具に持ち出し記録があります。</div>';
  return `
    <table>
      <thead><tr><th>工具</th><th>管理番号</th><th>カテゴリ</th></tr></thead>
      <tbody>
        ${rows.map((row) => `<tr><td>${h(row.tool_name)}</td><td>${h(row.management_number)}</td><td>${h(row.category || '')}</td></tr>`).join('')}
      </tbody>
    </table>`;
}

function renderCsv() {
  const csvItems = [
    ['tools', '工具一覧'],
    ['tool-loans', '工具持ち出し履歴'],
    ['current-loans', '現在持ち出し中の工具一覧'],
    ['materials', '資機材一覧'],
    ['material-events', '資機材在庫変更履歴'],
    ['low-stock-materials', '在庫少の資機材一覧'],
    ['monthly-summary', '月間集計データ']
  ];
  return `
    <section class="section">
      <div class="panel">
        <div class="split">
          <h2 class="panel-title">CSV出力</h2>
          <label style="max-width:180px">集計対象月<input data-report-month type="month" value="${h(state.reportMonth)}" /></label>
        </div>
      </div>
      <div class="grid two">
        ${csvItems.map(([type, label]) => `
          <article class="card">
            <div>
              <div class="tool-name">${h(label)}</div>
              <div class="muted">${type === 'monthly-summary' ? '選択中の月で出力します。' : '現在の全データを出力します。'}</div>
            </div>
            <div class="actions">
              <button data-action="download-csv" data-type="${type}">CSVダウンロード</button>
            </div>
          </article>
        `).join('')}
      </div>
    </section>
  `;
}

function renderToolForm(tool) {
  return `
    <form class="form-grid" data-form="tool">
      <label>工具名<input name="name" value="${h(tool?.name || '')}" required /></label>
      <label>フリガナ（並び順）<input name="sortKey" value="${h(tool?.sortKey || '')}" placeholder="例：まるのこ、きゃたつ" /></label>
      <label>管理番号<input name="managementNumber" value="${h(tool?.managementNumber || '')}" required /></label>
      <label>カテゴリ<input name="category" value="${h(tool?.category || '')}" /></label>
      <label>保管場所<input name="storageLocation" value="${h(tool?.storageLocation || '')}" /></label>
      <label>状態
        <select name="status">
          ${statusOptions.map(([value, label]) => `<option value="${value}" ${tool?.status === value ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
      </label>
      <label class="check-row full">
        <input name="longTermUse" type="checkbox" ${tool?.longTermUse ? 'checked' : ''} />
        <span>長期間使用する工具として扱う（24時間以上でも長時間警告から除外）</span>
      </label>
      <label class="full">メモ<textarea name="memo">${h(tool?.memo || '')}</textarea></label>
      <div class="actions full">
        <button type="submit">${tool ? '更新' : '登録'}</button>
        ${tool ? '<button type="button" class="secondary" data-action="cancel-tool-edit">編集をやめる</button>' : ''}
      </div>
    </form>
  `;
}

function renderHistory() {
  return `
    <section class="section">
      <div class="panel">
        <div class="split">
          <h2 class="panel-title">持ち出し履歴</h2>
          <button class="secondary" data-action="load-history">検索</button>
        </div>
        <div class="filters">
          <input data-history-filter="q" placeholder="工具名・管理番号・カテゴリ" value="${h(state.historyFilters.q)}" />
          <input data-history-filter="user" placeholder="持ち出し者・返却者" value="${h(state.historyFilters.user)}" />
          <select data-history-filter="status">
            <option value="">状態すべて</option>
            <option value="checked_out" ${state.historyFilters.status === 'checked_out' ? 'selected' : ''}>持ち出し中</option>
            <option value="returned" ${state.historyFilters.status === 'returned' ? 'selected' : ''}>返却済み</option>
            <option value="cancelled" ${state.historyFilters.status === 'cancelled' ? 'selected' : ''}>取消済み</option>
          </select>
          <input data-history-filter="date" type="date" value="${h(state.historyFilters.date)}" />
        </div>
      </div>
      <div class="panel table-wrap">
        ${renderHistoryTable()}
      </div>
    </section>
  `;
}

function renderHistoryTable() {
  if (!state.history.length) return '<div class="empty">検索ボタンで履歴を表示します。</div>';
  return `
    <table>
      <thead>
        <tr>
          <th>工具</th><th>持ち出し者</th><th>持ち出し日時</th><th>状態</th><th>長期</th><th>返却者</th><th>返却日時</th><th>メモ</th>
        </tr>
      </thead>
      <tbody>
        ${state.history.map((loan) => `
          <tr>
            <td>${h(loan.toolName)}<br /><span class="muted">${h(loan.managementNumber)}</span></td>
            <td>${h(loan.borrowerName)}</td>
            <td>${formatDate(loan.checkedOutAt)}</td>
            <td>${h(loanStatusLabels[loan.status] || loan.status)}</td>
            <td>${loan.longTermUse ? '<span class="chip ok">今回長期</span>' : ''}</td>
            <td>${h(loan.returnerName || '')}</td>
            <td>${loan.returnedAt ? formatDate(loan.returnedAt) : ''}</td>
            <td>${h(loan.returnNote || loan.checkOutMemo || loan.cancelReason || '')}</td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

function renderToolHistory() {
  const allTools = state.allTools.length ? state.allTools : state.tools;
  const selectedTool = allTools.find((tool) => tool.id === state.toolHistoryToolId) || allTools[0];
  const activeLoan = selectedTool ? state.currentLoans.find((loan) => loan.toolId === selectedTool.id) : null;
  const returnedCount = state.toolHistory.filter((loan) => loan.status === 'returned').length;
  const cancelledCount = state.toolHistory.filter((loan) => loan.status === 'cancelled').length;
  const lastUsed = state.toolHistory[0]?.checkedOutAt || selectedTool?.lastUsedAt || '';
  return `
    <section class="section">
      <div class="panel">
        <div class="split">
          <div>
            <h2 class="panel-title">工具別履歴</h2>
            <div class="muted">登録工具ごとに、誰がいつ持ち出したかを確認できます。</div>
          </div>
          <button class="secondary" data-action="load-tool-history">更新</button>
        </div>
        <label style="margin-top:10px;display:block">工具を選択
          <select data-tool-history-select>
            ${allTools.map((tool) => `
              <option value="${h(tool.id)}" ${selectedTool?.id === tool.id ? 'selected' : ''}>
                ${h(tool.name)} / ${h(tool.managementNumber)}
              </option>
            `).join('')}
          </select>
        </label>
      </div>
      ${selectedTool ? `
        <div class="grid three">
          ${metric('利用回数', `${state.toolHistory.filter((loan) => loan.status !== 'cancelled').length}回`)}
          ${metric('返却済み', `${returnedCount}回`)}
          ${metric('取消', `${cancelledCount}回`)}
        </div>
        <div class="panel">
          <div class="split">
            <div>
              <h2 class="panel-title">${h(selectedTool.name)}</h2>
              <div class="meta">
                <span>${h(selectedTool.managementNumber)}</span>
                <span>${h(selectedTool.category || 'カテゴリなし')}</span>
                <span>${h(selectedTool.storageLocation || '保管場所未設定')}</span>
                <span>${h(selectedTool.statusLabel || '')}</span>
              </div>
            </div>
            <span class="chip ${activeLoan ? 'warn' : 'ok'}">${activeLoan ? '持ち出し中' : '現在庫あり'}</span>
          </div>
          ${activeLoan ? `
            <div class="notice warn" style="margin-top:10px">
              現在の持ち出し者：${h(activeLoan.borrowerName)}<br />
              ${formatDate(activeLoan.checkedOutAt)}から ${formatElapsed((Date.now() - new Date(activeLoan.checkedOutAt).getTime()) / 36e5)}
              ${activeLoan.longTermUse || selectedTool.longTermUse ? '<br /><span class="chip ok">長期利用</span>' : ''}
            </div>
          ` : ''}
          <div class="meta" style="margin-top:10px">
            <span>最終使用：${lastUsed ? formatDate(lastUsed) : 'なし'}</span>
            ${selectedTool.memo ? `<span>メモ：${h(selectedTool.memo)}</span>` : ''}
          </div>
        </div>
        <div class="panel table-wrap">
          ${renderToolHistoryTable()}
        </div>
      ` : '<div class="empty">工具が登録されていません。</div>'}
    </section>
  `;
}

function renderToolHistoryTable() {
  if (!state.toolHistory.length) return '<div class="empty">この工具の利用履歴はまだありません。</div>';
  return `
    <table>
      <thead>
        <tr>
          <th>状態</th><th>持ち出し者</th><th>持ち出し日時</th><th>長期</th><th>返却者</th><th>返却日時</th><th>メモ</th>
        </tr>
      </thead>
      <tbody>
        ${state.toolHistory.map((loan) => `
          <tr>
            <td>${h(loanStatusLabels[loan.status] || loan.status)}</td>
            <td>${h(loan.borrowerName)}</td>
            <td>${formatDate(loan.checkedOutAt)}</td>
            <td>${loan.longTermUse ? '<span class="chip ok">今回長期</span>' : ''}</td>
            <td>${h(loan.returnerName || '')}</td>
            <td>${loan.returnedAt ? formatDate(loan.returnedAt) : ''}</td>
            <td>${h(loan.returnNote || loan.checkOutMemo || loan.cancelReason || '')}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function renderAdmin() {
  const activeLoans = state.currentLoans;
  return `
    <section class="section">
      <div class="panel">
        <h2 class="panel-title">全利用者の持ち出し中工具</h2>
        <div class="actions">
          <button data-action="admin-return-selected" ${state.selectedAdminReturnIds.size ? '' : 'disabled'}>
            選択分を管理者返却 (${state.selectedAdminReturnIds.size})
          </button>
          <button class="secondary" data-action="admin-return-all" ${activeLoans.length ? '' : 'disabled'}>全て返却</button>
        </div>
      </div>
      ${activeLoans.length ? renderLoanCards(activeLoans, { selectable: true, selection: state.selectedAdminReturnIds, admin: true }) : '<div class="empty">全体で持ち出し中の工具はありません。</div>'}
      <div class="panel">
        <h2 class="panel-title">利用者管理</h2>
        ${renderUserForm()}
        <div class="table-wrap" style="margin-top:12px">${renderUsersTable()}</div>
      </div>
    </section>`;
}

function renderUserForm() {
  const editing = state.users.find((user) => user.id === state.editingUserId);
  return `
    <form class="form-grid" data-form="user">
      <label>利用者名<input name="name" value="${h(editing?.name || '')}" required /></label>
      <label>権限
        <select name="role">
          <option value="user" ${editing?.role !== 'admin' ? 'selected' : ''}>一般利用者</option>
          <option value="admin" ${editing?.role === 'admin' ? 'selected' : ''}>管理者</option>
        </select>
      </label>
      <div class="actions full">
        <button type="submit">${editing ? '更新' : '登録'}</button>
        ${editing ? '<button type="button" class="secondary" data-action="cancel-user-edit">編集をやめる</button>' : ''}
      </div>
    </form>`;
}

function renderUsersTable() {
  return `
    <table>
      <thead><tr><th>利用者名</th><th>権限</th><th>操作</th></tr></thead>
      <tbody>
        ${state.users.map((user) => `
          <tr>
            <td>${h(user.name)}</td>
            <td>${user.role === 'admin' ? '管理者' : '一般利用者'}</td>
            <td class="actions">
              <button class="secondary" data-action="edit-user" data-id="${user.id}">編集</button>
              <button class="danger" data-action="delete-user" data-id="${user.id}" ${user.id === state.currentUser.id ? 'disabled' : ''}>削除</button>
            </td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

function renderFilters() {
  return `
    <div class="filters">
      <input data-filter="q" placeholder="工具名・管理番号・カテゴリで検索" value="${h(state.filters.q)}" />
      <select data-filter="category">
        <option value="">カテゴリすべて</option>
        ${state.categories.map((category) => `<option value="${h(category)}" ${state.filters.category === category ? 'selected' : ''}>${h(category)}</option>`).join('')}
      </select>
      <select data-filter="availability">
        <option value="">持ち出し状態すべて</option>
        <option value="available" ${state.filters.availability === 'available' ? 'selected' : ''}>持ち出し可能のみ</option>
        <option value="checked_out" ${state.filters.availability === 'checked_out' ? 'selected' : ''}>持ち出し中のみ</option>
      </select>
      <select data-filter="status">
        <option value="">状態すべて</option>
        <option value="needs_attention" ${state.filters.status === 'needs_attention' ? 'selected' : ''}>使用不可・修理中</option>
        ${statusOptions.map(([value, label]) => `<option value="${value}" ${state.filters.status === value ? 'selected' : ''}>${label}</option>`).join('')}
      </select>
    </div>`;
}

function renderToolCard(tool, options = {}) {
  const selected = state.selectedBorrowIds.has(tool.id);
  const severity = tool.hoursOut >= 24 ? 'danger' : tool.hoursOut >= 8 ? 'warn' : '';
  return `
    <article class="card ${selected ? 'selected' : ''}">
      <div class="card-head">
        <div>
          <div class="tool-name">${h(tool.name)}</div>
          <div class="meta">
            <span>${h(tool.managementNumber)}</span>
            <span>${h(tool.category || 'カテゴリなし')}</span>
            <span>${h(tool.storageLocation || '保管場所未設定')}</span>
          </div>
        </div>
        <div class="meta" style="justify-content:flex-end">
          ${selected ? '<span class="selected-mark">選択中</span>' : ''}
          <span class="chip ${tool.status === 'available' ? 'ok' : 'warn'}">${h(tool.statusLabel)}</span>
        </div>
      </div>
      ${tool.isCheckedOut ? `
        <div class="notice ${severity}">
          持ち出し中：${h(tool.borrowerName)}<br />
          ${formatDate(tool.checkedOutAt)} から ${formatElapsed(tool.hoursOut)}
        </div>
      ` : ''}
      ${tool.status !== 'available' && tool.memo ? `<div class="notice warn">${h(tool.memo)}</div>` : ''}
      <div class="meta">
        <span>利用回数 ${tool.usageCount}</span>
        ${tool.longTermUse ? '<span class="chip ok">長期利用OK</span>' : ''}
        ${tool.lastUsedAt ? `<span>最近 ${formatDate(tool.lastUsedAt)}</span>` : ''}
      </div>
      ${tool.memo && tool.status === 'available' ? `<div class="muted">${h(tool.memo)}</div>` : ''}
      <div class="actions">
        ${options.selectableBorrow ? `
          <button class="${selected ? 'selected-action' : ''}" data-action="toggle-borrow" data-id="${tool.id}">
            ${selected ? '複数選択済み' : '複数選択'}
          </button>
          <button data-action="borrow-one" data-id="${tool.id}">持ち出し</button>
        ` : ''}
        <button class="secondary" data-action="open-tool-history" data-id="${tool.id}">履歴</button>
        ${options.admin ? `
          <button class="secondary" data-action="edit-tool" data-id="${tool.id}">編集</button>
          <button class="danger" data-action="delete-tool" data-id="${tool.id}" ${tool.isCheckedOut ? 'disabled' : ''}>削除</button>
        ` : ''}
      </div>
    </article>`;
}

function renderLoanCards(loans, options = {}) {
  return `<div class="grid two">${loans.map((loan) => {
    const hours = (Date.now() - new Date(loan.checkedOutAt).getTime()) / 36e5;
    const tool = (state.allTools.length ? state.allTools : state.tools).find((item) => item.id === loan.toolId);
    const isLongTerm = Boolean(loan.longTermUse || tool?.longTermUse);
    const severity = isLongTerm ? '' : hours >= 24 ? 'danger' : hours >= 8 ? 'warn' : '';
    const selected = options.selection?.has(loan.id);
    return `
      <article class="card ${selected ? 'selected' : ''}">
        <div class="card-head">
          <div>
            <div class="tool-name">${h(loan.toolName)}</div>
            <div class="meta">
              <span>${h(loan.managementNumber)}</span>
              <span>${h(loan.category || '')}</span>
            </div>
          </div>
          <div class="meta" style="justify-content:flex-end">
            ${selected ? '<span class="selected-mark">選択中</span>' : ''}
            ${isLongTerm ? '<span class="chip ok">長期利用</span>' : ''}
            <span class="chip ${isLongTerm ? 'ok' : severity || 'warn'}">${formatElapsed(hours)}</span>
          </div>
        </div>
        <div class="notice ${severity}">
          持ち出し者：${h(loan.borrowerName)}<br />
          持ち出し日時：${formatDate(loan.checkedOutAt)}
        </div>
        <div class="actions">
          ${options.selectable ? `
            <button class="${selected ? 'selected-action' : ''}" data-action="${options.admin ? 'toggle-admin-return' : 'toggle-return'}" data-id="${loan.id}">
              ${selected ? '選択済み' : '選択'}
            </button>
          ` : ''}
          ${options.showReturn ? `<button data-action="return-one" data-id="${loan.id}">返却</button>` : ''}
        </div>
      </article>`;
  }).join('')}</div>`;
}

function showUserModal() {
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal">
      <h2 class="panel-title">利用者を選択</h2>
      <p class="muted">選択した名前はこのブラウザに保存され、次回アクセス時に自動表示されます。</p>
      <div class="user-list">
        ${state.users.map((user) => `
          <button class="${user.id === state.currentUser?.id ? '' : 'secondary'}" data-select-user="${user.id}">
            ${h(user.name)} ${user.role === 'admin' ? '（管理者）' : ''}
          </button>`).join('')}
      </div>
    </div>`;
  document.body.appendChild(modal);
}

function showRestockModal(materialId) {
  const material = state.materials.find((item) => item.id === materialId);
  if (!material) return;
  document.querySelector('.modal-backdrop[data-modal="restock"]')?.remove();
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.dataset.modal = 'restock';
  modal.innerHTML = `
    <div class="modal">
      <div class="split">
        <div>
          <h2 class="panel-title">在庫補充</h2>
          <div class="muted">${h(material.name)} / 現在庫 ${formatStock(material)}</div>
        </div>
        <button type="button" class="secondary" data-action="close-restock-modal">閉じる</button>
      </div>
      <form class="form-grid" data-form="restock">
        <input type="hidden" name="materialId" value="${h(material.id)}" />
        <label>補充数量
          <input name="quantity" type="number" min="0.01" step="0.01" inputmode="decimal" required autofocus />
        </label>
        <label>単位
          <input value="${h(material.unit || '')}" disabled />
        </label>
        <label class="full">メモ
          <textarea name="memo" placeholder="例：納品、現場戻り、棚卸し補充など"></textarea>
        </label>
        <div class="actions full">
          <button type="submit">補充を確定</button>
          <button type="button" class="secondary" data-action="close-restock-modal">キャンセル</button>
        </div>
      </form>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action="close-restock-modal"]');
    if (button) modal.remove();
  });
  modal.querySelector('form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      await restockMaterial(data.materialId, Number(data.quantity), String(data.memo || '').trim());
      modal.remove();
    } catch (error) {
      showToast(error.message);
    }
  });
  modal.querySelector('input[name="quantity"]')?.focus();
}

function showToast(message, actionLabel, action) {
  clearTimeout(state.toastTimer);
  document.querySelector('.toast')?.remove();
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `<span>${h(message)}</span>${actionLabel ? `<button data-toast-action>${h(actionLabel)}</button>` : ''}`;
  document.body.appendChild(toast);
  if (actionLabel) toast.querySelector('[data-toast-action]').addEventListener('click', action);
  state.toastTimer = setTimeout(() => toast.remove(), 8000);
}

async function borrow(toolIds) {
  const data = await api('/api/loans', {
    method: 'POST',
    body: JSON.stringify({ toolIds, longTermUse: state.borrowLongTermUse })
  });
  state.selectedBorrowIds.clear();
  state.borrowLongTermUse = false;
  await refreshData();
  render();
  const loanIds = data.loans.map((loan) => loan.id);
  showToast(`${data.loans.length}件の持ち出しを登録しました。`, '取り消し', async () => {
    try {
      await Promise.all(loanIds.map((loanId) => api(`/api/loans/${loanId}/cancel`, { method: 'POST', body: JSON.stringify({}) })));
      await refreshData();
      render();
      showToast('持ち出しを取り消しました。');
    } catch (error) {
      showToast(error.message);
    }
  });
}

async function returnLoans(loanIds) {
  await api('/api/loans/return', {
    method: 'POST',
    body: JSON.stringify({ loanIds })
  });
  state.selectedReturnIds.clear();
  state.selectedAdminReturnIds.clear();
  await refreshData();
  render();
  showToast('返却を登録しました。');
}

async function useMaterial(materialId) {
  const quantity = state.materialUseDrafts[materialId] || 0;
  if (!quantity) return;
  const material = state.materials.find((item) => item.id === materialId);
  if (!material) return;
  if (material.currentStock - quantity < 0) {
    showToast('在庫数がマイナスになるため確定できません。');
    return;
  }
  await api(`/api/materials/${materialId}/use`, {
    method: 'POST',
    body: JSON.stringify({ quantity })
  });
  state.materialUseDrafts[materialId] = 0;
  await refreshData();
  render();
  showToast('資機材の使用を確定しました。');
}

async function restockMaterial(materialId, quantity, memo = '') {
  const material = state.materials.find((item) => item.id === materialId);
  if (!material) return;
  if (!Number.isFinite(quantity) || quantity <= 0) {
    showToast('補充数量は1以上の数値で入力してください。');
    return;
  }
  await api(`/api/materials/${materialId}/restock`, {
    method: 'POST',
    body: JSON.stringify({ quantity, memo })
  });
  await refreshData();
  render();
  showToast('在庫補充を登録しました。');
}

async function undoMaterialEvent(eventId) {
  if (!confirm('この資機材履歴を取り消しますか？')) return;
  await api(`/api/material-events/${eventId}/undo`, {
    method: 'POST',
    body: JSON.stringify({})
  });
  await refreshData();
  await refreshMaterialEvents();
  render();
  showToast('資機材履歴を取り消しました。');
}

async function downloadCsv(type) {
  const params = new URLSearchParams();
  if (type === 'monthly-summary') params.set('month', state.reportMonth);
  const response = await fetch(`/api/csv/${type}?${params.toString()}`, {
    headers: actorHeaders()
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'CSVの出力に失敗しました。');
  }
  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] || `${type}.csv`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast('CSVを出力しました。');
}

async function openHomeShortcut(shortcut) {
  if (shortcut === 'own-loans') {
    state.tab = 'return';
  }
  if (shortcut === 'available-tools') {
    state.filters = { q: '', status: '', category: '', availability: 'available' };
    state.tab = 'borrow';
  }
  if (shortcut === 'low-stock-materials') {
    state.materialFilters = { q: '', status: '', category: '', stockState: 'low' };
    state.tab = 'materials';
  }
  if (shortcut === 'checked-out-tools') {
    state.tab = 'currentStatus';
  }
  if (shortcut === 'materials') {
    state.materialFilters = { q: '', status: '', category: '', stockState: '' };
    state.tab = 'materials';
  }
  if (shortcut === 'problem-tools') {
    state.filters = { q: '', status: 'needs_attention', category: '', availability: '' };
    state.tab = 'tools';
  }
  if (shortcut === 'change-user') {
    showUserModal();
    return;
  }
  await refreshData();
  render();
}

app.addEventListener('click', async (event) => {
  const target = event.target.closest('button');
  if (!target) return;
  const tab = target.dataset.tab;
  const action = target.dataset.action;
  const id = target.dataset.id;
  try {
    if (tab) {
      state.tab = tab;
      if (tab === 'history') await refreshHistory();
      if (tab === 'toolHistory') await refreshToolHistory();
      if (tab === 'materialHistory') await refreshMaterialEvents();
      if (tab === 'reports') await refreshReport();
      await refreshData();
      render();
      return;
    }
    if (action === 'change-user') return showUserModal();
    if (action === 'home-shortcut') return openHomeShortcut(target.dataset.shortcut);
    if (action === 'toggle-borrow') toggleSet(state.selectedBorrowIds, id);
    if (action === 'clear-borrow-selection') state.selectedBorrowIds.clear();
    if (action === 'borrow-one') await borrow([id]);
    if (action === 'borrow-selected') await borrow([...state.selectedBorrowIds]);
    if (action === 'toggle-return') toggleSet(state.selectedReturnIds, id);
    if (action === 'return-one') await returnLoans([id]);
    if (action === 'return-selected') await returnLoans([...state.selectedReturnIds]);
    if (action === 'return-all-own') await returnLoans(state.currentLoans.filter((loan) => loan.borrowerUserId === state.currentUser.id).map((loan) => loan.id));
    if (action === 'toggle-admin-return') toggleSet(state.selectedAdminReturnIds, id);
    if (action === 'admin-return-selected') await returnLoans([...state.selectedAdminReturnIds]);
    if (action === 'admin-return-all') await returnLoans(state.currentLoans.map((loan) => loan.id));
    if (action === 'edit-tool') state.editingToolId = id;
    if (action === 'open-tool-history') {
      state.toolHistoryToolId = id;
      state.tab = 'toolHistory';
      await refreshToolHistory();
    }
    if (action === 'cancel-tool-edit') state.editingToolId = null;
    if (action === 'delete-tool' && confirm('この工具を削除しますか？')) await api(`/api/tools/${id}`, { method: 'DELETE' });
    if (action === 'load-history') await refreshHistory();
    if (action === 'load-tool-history') await refreshToolHistory();
    if (action === 'material-use-minus') {
      const material = state.materials.find((item) => item.id === id);
      const current = state.materialUseDrafts[id] || 0;
      if (material && current + 1 <= material.currentStock) state.materialUseDrafts[id] = current + 1;
      else showToast('在庫数を超えて選択できません。');
    }
    if (action === 'material-use-reset') state.materialUseDrafts[id] = 0;
    if (action === 'material-use-confirm') await useMaterial(id);
    if (action === 'material-restock') return showRestockModal(id);
    if (action === 'close-restock-modal') return target.closest('.modal-backdrop')?.remove();
    if (action === 'edit-material') state.editingMaterialId = id;
    if (action === 'cancel-material-edit') state.editingMaterialId = null;
    if (action === 'delete-material' && confirm('この資機材を削除しますか？')) await api(`/api/materials/${id}`, { method: 'DELETE' });
    if (action === 'load-material-events') await refreshMaterialEvents();
    if (action === 'undo-material-event') await undoMaterialEvent(id);
    if (action === 'load-report') await refreshReport();
    if (action === 'download-csv') await downloadCsv(target.dataset.type);
    if (action === 'edit-user') state.editingUserId = id;
    if (action === 'cancel-user-edit') state.editingUserId = null;
    if (action === 'delete-user' && confirm('この利用者を削除しますか？')) await api(`/api/users/${id}`, { method: 'DELETE' });
    await refreshUsers();
    await refreshData();
    if (state.tab === 'history') await refreshHistory();
    if (state.tab === 'toolHistory') await refreshToolHistory();
    if (state.tab === 'materialHistory') await refreshMaterialEvents();
    if (state.tab === 'reports') await refreshReport();
    render();
  } catch (error) {
    showToast(error.message);
  }
});

document.addEventListener('click', async (event) => {
  const select = event.target.closest('[data-select-user]');
  if (!select) return;
  const user = state.users.find((item) => item.id === select.dataset.selectUser);
  if (!user) return;
  saveCurrentUser(user);
  document.querySelector('.modal-backdrop')?.remove();
  await refreshData();
  render();
});

app.addEventListener('input', debounce(async (event) => {
  const filter = event.target.dataset.filter;
  const materialFilter = event.target.dataset.materialFilter;
  if (filter) {
    state.filters[filter] = event.target.value;
    await refreshData();
    render();
  }
  if (materialFilter) {
    state.materialFilters[materialFilter] = event.target.value;
    await refreshData();
    render();
  }
}, 250));

app.addEventListener('change', async (event) => {
  const filter = event.target.dataset.filter;
  const historyFilter = event.target.dataset.historyFilter;
  const materialFilter = event.target.dataset.materialFilter;
  const materialEventFilter = event.target.dataset.materialEventFilter;
  if (event.target.dataset.reportMonth !== undefined) {
    state.reportMonth = event.target.value || new Date().toISOString().slice(0, 7);
  }
  if (event.target.dataset.borrowLongTerm !== undefined) {
    state.borrowLongTermUse = event.target.checked;
  }
  if (event.target.dataset.toolHistorySelect !== undefined) {
    state.toolHistoryToolId = event.target.value;
    await refreshToolHistory();
    render();
    return;
  }
  if (filter) {
    state.filters[filter] = event.target.value;
    await refreshData();
    render();
  }
  if (materialFilter) {
    state.materialFilters[materialFilter] = event.target.value;
    await refreshData();
    render();
  }
  if (historyFilter) {
    state.historyFilters[historyFilter] = event.target.value;
  }
  if (materialEventFilter) {
    state.materialEventFilters[materialEventFilter] = event.target.value;
  }
});

app.addEventListener('input', (event) => {
  const historyFilter = event.target.dataset.historyFilter;
  const materialEventFilter = event.target.dataset.materialEventFilter;
  if (historyFilter) state.historyFilters[historyFilter] = event.target.value;
  if (materialEventFilter) state.materialEventFilters[materialEventFilter] = event.target.value;
});

app.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    if (form.dataset.form === 'tool') {
      const path = state.editingToolId ? `/api/tools/${state.editingToolId}` : '/api/tools';
      await api(path, {
        method: state.editingToolId ? 'PUT' : 'POST',
        body: JSON.stringify(data)
      });
      state.editingToolId = null;
      showToast('工具を保存しました。');
    }
    if (form.dataset.form === 'user') {
      const path = state.editingUserId ? `/api/users/${state.editingUserId}` : '/api/users';
      await api(path, {
        method: state.editingUserId ? 'PUT' : 'POST',
        body: JSON.stringify(data)
      });
      state.editingUserId = null;
      showToast('利用者を保存しました。');
    }
    if (form.dataset.form === 'material') {
      const path = state.editingMaterialId ? `/api/materials/${state.editingMaterialId}` : '/api/materials';
      await api(path, {
        method: state.editingMaterialId ? 'PUT' : 'POST',
        body: JSON.stringify(data)
      });
      state.editingMaterialId = null;
      showToast('資機材を保存しました。');
    }
    if (form.dataset.form === 'restock') {
      const materialId = data.materialId;
      const quantity = Number(data.quantity);
      const memo = String(data.memo || '').trim();
      await restockMaterial(materialId, quantity, memo);
      form.closest('.modal-backdrop')?.remove();
    }
    await refreshUsers();
    await refreshData();
    render();
  } catch (error) {
    showToast(error.message);
  }
});

function toggleSet(set, id) {
  if (set.has(id)) set.delete(id);
  else set.add(id);
}

function formatDate(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('ja-JP', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value));
}

function formatElapsed(hours) {
  if (!Number.isFinite(hours)) return '';
  if (hours < 1) return `${Math.max(1, Math.floor(hours * 60))}分`;
  if (hours < 24) return `${Math.floor(hours)}時間`;
  return `${Math.floor(hours / 24)}日${Math.floor(hours % 24)}時間`;
}

function formatStock(material) {
  const value = Number.isInteger(material.currentStock)
    ? material.currentStock
    : Number(material.currentStock).toFixed(2).replace(/\.?0+$/, '');
  return `${h(value)}${h(material.unit || '')}`;
}

function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

boot();
