/* =========================================================
   FINORA — script.js
   ========================================================= */

/* ---------------- STATE ---------------- */
const STORAGE_KEY = 'finora_state_v1';

const CATEGORIES = {
  income: ['Salary', 'Allowance', 'Freelance', 'Bonus', 'Gift', 'Other'],
  expense: ['Food', 'Transportation', 'Shopping', 'Education', 'Bills', 'Entertainment', 'Health', 'Other']
};

const CATEGORY_ICONS = {
  Salary: 'briefcase', Allowance: 'gift', Freelance: 'laptop', Bonus: 'sparkles', Gift: 'gift', Other: 'circle-dollar-sign',
  Food: 'utensils', Transportation: 'car', Shopping: 'shopping-bag', Education: 'graduation-cap',
  Bills: 'file-text', Entertainment: 'clapperboard', Health: 'heart-pulse'
};

let state = {
  initialBalance: null,
  transactions: [],
  settings: { theme: 'light' }
};

let ui = {
  currentView: 'dashboard',
  txFilterType: 'all',
  txFilterCategory: 'all',
  txFilterDate: 'all',
  txSort: 'newest',
  txSearch: '',
  editingTxId: null,
  deletingTxId: null,
  selectedTxType: 'expense'
};

let charts = {};

/* ---------------- UTIL ---------------- */
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function formatCurrency(value) {
  const n = Number(value) || 0;
  const formatted = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Math.abs(n));
  return (n < 0 ? '-Rp ' : 'Rp ') + formatted;
}

function parseAmountInput(str) {
  if (!str) return NaN;
  const cleaned = String(str).replace(/[^\d]/g, '');
  if (cleaned === '') return NaN;
  return parseInt(cleaned, 10);
}

function formatNumberInput(str) {
  const digits = String(str).replace(/[^\d]/g, '');
  if (!digits) return '';
  return new Intl.NumberFormat('id-ID').format(parseInt(digits, 10));
}

function todayISO() {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}

function safeIcons() {
  try { if (window.lucide) lucide.createIcons(); } catch (e) { /* noop */ }
}

/* ---------------- STORAGE ---------------- */
function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    return {
      initialBalance: typeof parsed.initialBalance === 'number' ? parsed.initialBalance : null,
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions.filter(validTransactionShape) : [],
      settings: parsed.settings && typeof parsed.settings === 'object' ? { theme: parsed.settings.theme === 'dark' ? 'dark' : 'light' } : { theme: 'light' }
    };
  } catch (e) {
    console.warn('FINORA: corrupt localStorage data, resetting.', e);
    return null;
  }
}

function validTransactionShape(t) {
  return t && typeof t === 'object' && typeof t.id !== 'undefined' &&
    (t.type === 'income' || t.type === 'expense') &&
    typeof t.amount === 'number' && !isNaN(t.amount);
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.error('FINORA: failed to save data.', e);
    showToast('Failed to save data. Storage might be full.', 'error');
  }
}

/* ---------------- CALCULATIONS ---------------- */
function calculateIncome(list = state.transactions) {
  return list.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
}
function calculateExpenses(list = state.transactions) {
  return list.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
}
function calculateBalance() {
  const base = state.initialBalance || 0;
  return base + calculateIncome() - calculateExpenses();
}

function thisMonthTransactions() {
  const now = new Date();
  return state.transactions.filter(t => {
    const d = new Date(t.date);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  });
}

function lastMonthTransactions() {
  const now = new Date();
  const d2 = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return state.transactions.filter(t => {
    const d = new Date(t.date);
    return d.getFullYear() === d2.getFullYear() && d.getMonth() === d2.getMonth();
  });
}

/* ---------------- TRANSACTIONS CRUD ---------------- */
function addTransaction(tx) {
  state.transactions.push({ id: uid(), ...tx });
  saveData();
}
function editTransaction(id, updates) {
  const idx = state.transactions.findIndex(t => t.id === id);
  if (idx === -1) return;
  state.transactions[idx] = { ...state.transactions[idx], ...updates };
  saveData();
}
function deleteTransaction(id) {
  state.transactions = state.transactions.filter(t => t.id !== id);
  saveData();
}

/* ---------------- FILTER / SEARCH / SORT ---------------- */
function getFilteredTransactions() {
  let list = [...state.transactions];

  if (ui.txFilterType !== 'all') list = list.filter(t => t.type === ui.txFilterType);
  if (ui.txFilterCategory !== 'all') list = list.filter(t => t.category === ui.txFilterCategory);

  if (ui.txFilterDate !== 'all') {
    const now = new Date();
    list = list.filter(t => {
      const d = new Date(t.date);
      if (ui.txFilterDate === 'today') {
        return d.toDateString() === now.toDateString();
      }
      if (ui.txFilterDate === 'week') {
        const startOfWeek = new Date(now);
        const day = now.getDay() === 0 ? 6 : now.getDay() - 1;
        startOfWeek.setDate(now.getDate() - day);
        startOfWeek.setHours(0, 0, 0, 0);
        return d >= startOfWeek && d <= now;
      }
      if (ui.txFilterDate === 'month') {
        return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
      }
      return true;
    });
  }

  if (ui.txSearch.trim()) {
    const q = ui.txSearch.trim().toLowerCase();
    list = list.filter(t =>
      (t.description || '').toLowerCase().includes(q) ||
      (t.category || '').toLowerCase().includes(q) ||
      (t.type || '').toLowerCase().includes(q)
    );
  }

  list.sort((a, b) => {
    if (ui.txSort === 'newest') return new Date(b.date) - new Date(a.date) || b.id.localeCompare(a.id);
    if (ui.txSort === 'oldest') return new Date(a.date) - new Date(b.date) || a.id.localeCompare(b.id);
    if (ui.txSort === 'highest') return b.amount - a.amount;
    if (ui.txSort === 'lowest') return a.amount - b.amount;
    return 0;
  });

  return list;
}

/* ---------------- RENDER: DASHBOARD ---------------- */
function renderDashboard() {
  const balance = calculateBalance();
  const income = calculateIncome();
  const expense = calculateExpenses();

  document.getElementById('heroBalance').textContent = formatCurrency(balance);
  document.getElementById('statIncome').textContent = formatCurrency(income);
  document.getElementById('statExpense').textContent = formatCurrency(expense);
  document.getElementById('statBalance').textContent = formatCurrency(balance);
  document.getElementById('statCount').textContent = state.transactions.length;

  // delta this month vs last month net
  const thisMonth = thisMonthTransactions();
  const lastMonth = lastMonthTransactions();
  const thisNet = calculateIncome(thisMonth) - calculateExpenses(thisMonth);
  const lastNet = calculateIncome(lastMonth) - calculateExpenses(lastMonth);
  const deltaEl = document.getElementById('heroDelta');
  const deltaText = document.getElementById('heroDeltaText');
  let pct = 0;
  if (lastNet !== 0) {
    pct = ((thisNet - lastNet) / Math.abs(lastNet)) * 100;
  } else if (thisNet !== 0) {
    pct = 100;
  }
  const isNeg = pct < 0;
  deltaEl.classList.toggle('is-negative', isNeg);
  deltaEl.querySelector('i').setAttribute('data-lucide', isNeg ? 'trending-down' : 'trending-up');
  deltaText.textContent = `${isNeg ? '' : '+'}${pct.toFixed(1)}% this month`;

  const alertBox = document.getElementById('balanceAlert');
  alertBox.hidden = balance >= 0;

  // month summary panel
  const monthIncome = calculateIncome(thisMonth);
  const monthExpense = calculateExpenses(thisMonth);
  const monthNet = monthIncome - monthExpense;
  document.getElementById('monthSummary').innerHTML = `
    <li><span class="ms-label">Income</span><span class="ms-value is-income">${formatCurrency(monthIncome)}</span></li>
    <li><span class="ms-label">Expense</span><span class="ms-value is-expense">${formatCurrency(monthExpense)}</span></li>
    <li><span class="ms-label">Net</span><span class="ms-value">${formatCurrency(monthNet)}</span></li>
  `;

  renderRecentTransactions();
  renderTrendChart('chartTrend');
  safeIcons();
}

function txIconMeta(t) {
  const icon = CATEGORY_ICONS[t.category] || 'circle-dollar-sign';
  return icon;
}

function renderRecentTransactions() {
  const container = document.getElementById('recentTransactions');
  const list = [...state.transactions].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6);

  if (list.length === 0) {
    container.innerHTML = `<div class="empty-state">
      <div class="empty-illustration"><i data-lucide="inbox"></i></div>
      <h3>No transactions yet</h3>
      <p>Start tracking your finances by adding your first transaction.</p>
      <button class="btn btn-primary" data-liquid id="dashEmptyAddBtn"><i data-lucide="plus"></i><span>Add Transaction</span></button>
    </div>`;
    document.getElementById('dashEmptyAddBtn')?.addEventListener('click', () => openTransactionModal());
    safeIcons();
    return;
  }

  container.innerHTML = list.map(t => rowHTML(t)).join('');
  safeIcons();
}

function rowHTML(t) {
  const isIncome = t.type === 'income';
  return `
    <div class="tx-row">
      <span class="tx-icon" style="background:${isIncome ? 'rgba(22,163,74,0.12)' : 'rgba(220,38,38,0.12)'}; color:${isIncome ? '#16A34A' : '#DC2626'}">
        <i data-lucide="${txIconMeta(t)}"></i>
      </span>
      <div class="tx-info">
        <div class="tx-desc">${escapeHTML(t.description)}</div>
        <div class="tx-meta">${escapeHTML(t.category)} · ${formatDate(t.date)}</div>
      </div>
      <div class="tx-amount ${isIncome ? 'is-income' : 'is-expense'}">${isIncome ? '+' : '-'}${formatCurrency(t.amount)}</div>
    </div>
  `;
}

function formatDate(iso) {
  try {
    const d = new Date(iso + (iso.length === 10 ? 'T00:00:00' : ''));
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch (e) { return iso; }
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}

/* ---------------- RENDER: TRANSACTIONS VIEW ---------------- */
function populateCategoryFilter() {
  const sel = document.getElementById('categoryFilter');
  const allCats = [...CATEGORIES.income, ...CATEGORIES.expense];
  const unique = [...new Set(allCats)];
  sel.innerHTML = '<option value="all">All Categories</option>' +
    unique.map(c => `<option value="${c}">${c}</option>`).join('');
  sel.value = ui.txFilterCategory;
}

function renderTransactions() {
  const list = getFilteredTransactions();
  const tbody = document.getElementById('txTableBody');
  const cardsWrap = document.getElementById('txCards');
  const emptyState = document.getElementById('txEmptyState');

  const hasAny = state.transactions.length > 0;
  const hasFiltered = list.length > 0;

  document.getElementById('txTable').style.display = hasFiltered ? '' : 'none';
  cardsWrap.style.display = hasFiltered ? '' : 'none';
  emptyState.hidden = hasFiltered;

  if (!hasFiltered) {
    emptyState.querySelector('h3').textContent = hasAny ? 'No matching transactions' : 'No transactions yet';
    emptyState.querySelector('p').textContent = hasAny
      ? 'Try adjusting your search or filters.'
      : 'Start tracking your finances by adding your first transaction.';
    emptyState.querySelector('#emptyAddBtn').style.display = hasAny ? 'none' : 'inline-flex';
    tbody.innerHTML = '';
    cardsWrap.innerHTML = '';
    safeIcons();
    return;
  }

  tbody.innerHTML = list.map(t => {
    const isIncome = t.type === 'income';
    return `
      <tr>
        <td>${formatDate(t.date)}</td>
        <td class="td-desc">${escapeHTML(t.description)}</td>
        <td class="td-cat">${escapeHTML(t.category)}</td>
        <td><span class="badge-type ${isIncome ? 'is-income' : 'is-expense'}">${isIncome ? 'Income' : 'Expense'}</span></td>
        <td class="td-amount ${isIncome ? 'is-income' : 'is-expense'}" style="color:${isIncome ? '#16A34A' : '#DC2626'}">${isIncome ? '+' : '-'}${formatCurrency(t.amount)}</td>
        <td>
          <div class="row-actions">
            <button class="icon-btn" data-liquid data-edit="${t.id}" aria-label="Edit"><i data-lucide="pencil"></i></button>
            <button class="icon-btn" data-liquid data-delete="${t.id}" aria-label="Delete"><i data-lucide="trash-2"></i></button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  cardsWrap.innerHTML = list.map(t => {
    const isIncome = t.type === 'income';
    return `
      <div class="tx-card">
        <div class="tx-card-top">
          <div>
            <div class="tx-card-title">${escapeHTML(t.description)}</div>
            <div class="tx-card-cat">${escapeHTML(t.category)}</div>
          </div>
          <div class="tx-card-amount" style="color:${isIncome ? '#16A34A' : '#DC2626'}">${isIncome ? '+' : '-'}${formatCurrency(t.amount)}</div>
        </div>
        <div class="tx-card-bottom">
          <span class="tx-card-date">${formatDate(t.date)}</span>
          <div class="tx-card-actions">
            <button data-liquid data-edit="${t.id}">Edit</button>
            <button data-liquid data-delete="${t.id}">Delete</button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  safeIcons();
}

/* ---------------- RENDER: STATISTICS ---------------- */
function renderStatistics() {
  const thisMonth = thisMonthTransactions();
  const monthIncome = calculateIncome(thisMonth);
  const monthExpense = calculateExpenses(thisMonth);
  document.getElementById('monthlyIncome').textContent = formatCurrency(monthIncome);
  document.getElementById('monthlyExpense').textContent = formatCurrency(monthExpense);
  document.getElementById('monthlyNet').textContent = formatCurrency(monthIncome - monthExpense);

  renderTrendChart('chartStatTrend');
  renderDonutChart();
  renderCategoryBreakdown();
}

function getLast6MonthsData() {
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ year: d.getFullYear(), month: d.getMonth(), label: d.toLocaleDateString('en-US', { month: 'short' }) });
  }
  return months.map(m => {
    const txs = state.transactions.filter(t => {
      const d = new Date(t.date);
      return d.getFullYear() === m.year && d.getMonth() === m.month;
    });
    return { label: m.label, income: calculateIncome(txs), expense: calculateExpenses(txs) };
  });
}

function chartColors() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return {
    text: dark ? '#94A3B8' : '#64748B',
    grid: dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)',
    income: '#16A34A',
    expense: '#DC2626',
    primary: '#2563EB'
  };
}

function renderTrendChart(canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || typeof Chart === 'undefined') return;
  const data = getLast6MonthsData();
  const c = chartColors();

  if (charts[canvasId]) charts[canvasId].destroy();
  charts[canvasId] = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: data.map(d => d.label),
      datasets: [
        { label: 'Income', data: data.map(d => d.income), backgroundColor: c.income, borderRadius: 8, maxBarThickness: 18 },
        { label: 'Expense', data: data.map(d => d.expense), backgroundColor: c.expense, borderRadius: 8, maxBarThickness: 18 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 500 },
      plugins: {
        legend: { position: 'bottom', labels: { color: c.text, usePointStyle: true, boxWidth: 8, font: { size: 11, family: 'Inter' } } },
        tooltip: {
          callbacks: { label: (ctx) => `${ctx.dataset.label}: ${formatCurrency(ctx.raw)}` }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: c.text, font: { size: 11 } } },
        y: { grid: { color: c.grid }, ticks: { color: c.text, font: { size: 10 }, callback: (v) => v >= 1000000 ? (v / 1000000) + 'jt' : v >= 1000 ? (v / 1000) + 'rb' : v } }
      }
    }
  });
}

function renderDonutChart() {
  const canvas = document.getElementById('chartDonut');
  if (!canvas || typeof Chart === 'undefined') return;
  const breakdown = getExpenseBreakdown();
  const c = chartColors();
  const palette = ['#2563EB', '#DC2626', '#F59E0B', '#16A34A', '#7C3AED', '#0EA5E9', '#EC4899', '#64748B'];

  if (charts.donut) charts.donut.destroy();

  if (breakdown.length === 0) {
    canvas.parentElement.innerHTML = `<div class="empty-state" style="padding:30px 10px;">
      <div class="empty-illustration"><i data-lucide="pie-chart"></i></div>
      <p>No expense data yet.</p>
    </div>`;
    safeIcons();
    return;
  }

  charts.donut = new Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels: breakdown.map(b => b.category),
      datasets: [{ data: breakdown.map(b => b.amount), backgroundColor: palette, borderWidth: 0, hoverOffset: 6 }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '68%',
      animation: { duration: 500 },
      plugins: {
        legend: { position: 'bottom', labels: { color: c.text, usePointStyle: true, boxWidth: 8, font: { size: 10.5, family: 'Inter' }, padding: 12 } },
        tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${formatCurrency(ctx.raw)}` } }
      }
    }
  });
}

function getExpenseBreakdown() {
  const map = {};
  state.transactions.filter(t => t.type === 'expense').forEach(t => {
    map[t.category] = (map[t.category] || 0) + t.amount;
  });
  return Object.entries(map).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}

function renderCategoryBreakdown() {
  const container = document.getElementById('categoryBreakdown');
  const breakdown = getExpenseBreakdown();
  if (breakdown.length === 0) {
    container.innerHTML = `<p style="color:var(--text-secondary);font-size:13px;">No expense transactions recorded yet.</p>`;
    return;
  }
  const max = Math.max(...breakdown.map(b => b.amount));
  container.innerHTML = breakdown.map(b => `
    <div class="cat-row">
      <div class="cat-row-top"><span>${escapeHTML(b.category)}</span><span>${formatCurrency(b.amount)}</span></div>
      <div class="cat-bar"><div class="cat-bar-fill" style="width:${max ? (b.amount / max) * 100 : 0}%"></div></div>
    </div>
  `).join('');
}

/* ---------------- MODALS ---------------- */
function openModal(id) {
  const modal = document.getElementById(id);
  modal.classList.add('is-open');
  document.body.style.overflow = 'hidden';
}
function closeModal(id) {
  const modal = document.getElementById(id);
  modal.classList.remove('is-open');
  document.body.style.overflow = '';
}
function closeAllModals() {
  document.querySelectorAll('.modal-backdrop.is-open').forEach(m => closeModal(m.id));
}

/* ---- Initial Balance Modal ---- */
function openInitialBalanceModal() {
  const input = document.getElementById('initialBalanceInput');
  input.value = state.initialBalance != null ? new Intl.NumberFormat('id-ID').format(state.initialBalance) : '';
  document.getElementById('initialBalanceError').textContent = '';
  document.getElementById('initialBalanceInput').closest('.field').classList.remove('has-error');
  openModal('modalInitialBalance');
  setTimeout(() => input.focus(), 200);
}

function saveInitialBalance() {
  const input = document.getElementById('initialBalanceInput');
  const val = parseAmountInput(input.value);
  const field = input.closest('.field');
  const errorEl = document.getElementById('initialBalanceError');

  if (isNaN(val) || val < 0) {
    field.classList.add('has-error');
    errorEl.textContent = 'Please enter a valid balance amount.';
    return;
  }
  field.classList.remove('has-error');
  errorEl.textContent = '';

  const wasOnboarding = state.initialBalance === null;
  state.initialBalance = val;
  saveData();
  closeModal('modalInitialBalance');
  renderAll();
  showToast('Balance updated successfully', 'success');
  if (wasOnboarding) hideOnboarding();
}

/* ---- Transaction Modal ---- */
function openTransactionModal(txId = null) {
  ui.editingTxId = txId;
  const title = document.getElementById('txModalTitle');
  const saveBtn = document.getElementById('saveTransactionBtn');

  clearTxFormErrors();

  if (txId) {
    const t = state.transactions.find(tt => tt.id === txId);
    if (!t) return;
    title.textContent = 'Edit Transaction';
    saveBtn.textContent = 'Update Transaction';
    ui.selectedTxType = t.type;
    setTxTypeSegment(t.type);
    populateTxCategories(t.type);
    document.getElementById('txDescription').value = t.description || '';
    document.getElementById('txCategory').value = t.category || '';
    document.getElementById('txAmount').value = new Intl.NumberFormat('id-ID').format(t.amount);
    document.getElementById('txDate').value = t.date || todayISO();
    document.getElementById('txNotes').value = t.notes || '';
  } else {
    title.textContent = 'Add Transaction';
    saveBtn.textContent = 'Save Transaction';
    ui.selectedTxType = 'expense';
    setTxTypeSegment('expense');
    populateTxCategories('expense');
    document.getElementById('txDescription').value = '';
    document.getElementById('txCategory').value = '';
    document.getElementById('txAmount').value = '';
    document.getElementById('txDate').value = todayISO();
    document.getElementById('txNotes').value = '';
  }
  openModal('modalTransaction');
}

function setTxTypeSegment(type) {
  document.querySelectorAll('#txTypeSegmented .seg-btn').forEach(b => {
    b.classList.toggle('is-active', b.dataset.txType === type);
  });
}

function populateTxCategories(type) {
  const sel = document.getElementById('txCategory');
  const current = sel.value;
  sel.innerHTML = '<option value="" disabled selected>Select category</option>' +
    CATEGORIES[type].map(c => `<option value="${c}">${c}</option>`).join('');
  if (CATEGORIES[type].includes(current)) sel.value = current;
}

function clearTxFormErrors() {
  ['txDescription', 'txCategory', 'txAmount', 'txDate'].forEach(id => {
    document.getElementById(id).closest('.field').classList.remove('has-error');
    document.getElementById(id + 'Error').textContent = '';
  });
}

function validateTxForm() {
  clearTxFormErrors();
  let valid = true;
  const description = document.getElementById('txDescription').value.trim();
  const category = document.getElementById('txCategory').value;
  const amount = parseAmountInput(document.getElementById('txAmount').value);
  const date = document.getElementById('txDate').value;

  if (!description) {
    setFieldError('txDescription', 'Description is required.');
    valid = false;
  }
  if (!category) {
    setFieldError('txCategory', 'Please select a category.');
    valid = false;
  }
  if (isNaN(amount) || amount <= 0) {
    setFieldError('txAmount', 'Amount must be greater than 0.');
    valid = false;
  }
  if (!date) {
    setFieldError('txDate', 'Date is required.');
    valid = false;
  }
  return valid ? { description, category, amount, date, type: ui.selectedTxType, notes: document.getElementById('txNotes').value.trim() } : null;
}

function setFieldError(id, msg) {
  document.getElementById(id).closest('.field').classList.add('has-error');
  document.getElementById(id + 'Error').textContent = msg;
}

function saveTransactionFromForm() {
  const data = validateTxForm();
  if (!data) return;

  if (ui.editingTxId) {
    editTransaction(ui.editingTxId, data);
    showToast('Transaction updated successfully', 'success');
  } else {
    addTransaction(data);
    showToast('Transaction added successfully', 'success');
  }
  ui.editingTxId = null;
  closeModal('modalTransaction');
  renderAll();
}

/* ---- Delete Modal ---- */
function openDeleteModal(id) {
  ui.deletingTxId = id;
  openModal('modalDelete');
}
function confirmDelete() {
  if (ui.deletingTxId) {
    deleteTransaction(ui.deletingTxId);
    showToast('Transaction deleted', 'success');
    ui.deletingTxId = null;
  }
  closeModal('modalDelete');
  renderAll();
}

/* ---------------- TOAST ---------------- */
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const icons = { success: 'check-circle-2', error: 'x-circle', info: 'info' };
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.innerHTML = `<i data-lucide="${icons[type] || 'info'}"></i><span>${escapeHTML(message)}</span>`;
  container.appendChild(el);
  safeIcons();
  setTimeout(() => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 350);
  }, 2800);
}

/* ---------------- THEME ---------------- */
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  state.settings.theme = theme;
  saveData();
  document.querySelectorAll('#appearanceSegmented .seg-btn').forEach(b => {
    b.classList.toggle('is-active', b.dataset.mode === theme);
  });
  const label = document.getElementById('themeLabel');
  if (label) label.textContent = theme === 'dark' ? 'Light Mode' : 'Dark Mode';
  const iconIds = ['themeIcon'];
  iconIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.setAttribute('data-lucide', theme === 'dark' ? 'sun' : 'moon-star');
  });
  document.querySelector('#themeToggleTop i')?.setAttribute('data-lucide', theme === 'dark' ? 'sun' : 'moon-star');
  safeIcons();
  // re-render charts for color update if statistics/dashboard visible
  if (ui.currentView === 'dashboard') renderTrendChart('chartTrend');
  if (ui.currentView === 'statistics') { renderTrendChart('chartStatTrend'); renderDonutChart(); }
}
function toggleTheme() {
  applyTheme(state.settings.theme === 'dark' ? 'light' : 'dark');
}

/* ---------------- VIEW NAVIGATION ---------------- */
const VIEW_META = {
  dashboard: { title: 'Dashboard', subtitle: 'Ringkasan keuangan kamu hari ini' },
  transactions: { title: 'Transactions', subtitle: 'Kelola seluruh riwayat transaksi kamu' },
  statistics: { title: 'Statistics', subtitle: 'Analisis pola keuangan kamu' },
  settings: { title: 'Settings', subtitle: 'Atur preferensi aplikasi FINORA' }
};

function switchView(view) {
  if (!VIEW_META[view]) return;
  ui.currentView = view;

  document.querySelectorAll('.view').forEach(v => v.classList.remove('is-active'));
  document.getElementById(`view-${view}`).classList.add('is-active');

  document.querySelectorAll('.nav-item').forEach(n => n.classList.toggle('is-active', n.dataset.view === view));
  document.querySelectorAll('.bn-item').forEach(n => n.classList.toggle('is-active', n.dataset.view === view));

  document.getElementById('viewTitle').textContent = VIEW_META[view].title;
  document.getElementById('viewSubtitle').textContent = VIEW_META[view].subtitle;

  if (view === 'transactions') renderTransactions();
  if (view === 'statistics') renderStatistics();
  if (view === 'dashboard') renderDashboard();

  closeSidebar();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openSidebar() {
  document.getElementById('sidebar').classList.add('is-open');
  document.getElementById('scrim').classList.add('is-open');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('is-open');
  document.getElementById('scrim').classList.remove('is-open');
}

/* ---------------- ONBOARDING ---------------- */
function showOnboarding() {
  document.getElementById('onboardingScreen').style.display = 'flex';
}
function hideOnboarding() {
  document.getElementById('onboardingScreen').style.display = 'none';
}

function loadSampleData() {
  state.initialBalance = 5000000;
  state.transactions = [
    { id: uid(), type: 'income', description: 'Freelance project', category: 'Freelance', amount: 750000, date: todayISO(), notes: '' },
    { id: uid(), type: 'expense', description: 'Lunch', category: 'Food', amount: 50000, date: todayISO(), notes: '' },
    { id: uid(), type: 'expense', description: 'Ride to campus', category: 'Transportation', amount: 25000, date: todayISO(), notes: '' },
    { id: uid(), type: 'expense', description: 'New shoes', category: 'Shopping', amount: 150000, date: todayISO(), notes: '' }
  ];
  saveData();
  hideOnboarding();
  renderAll();
  showToast('Sample data loaded', 'success');
}

/* ---------------- EXPORT / IMPORT / CLEAR ---------------- */
function exportData() {
  const payload = {
    initialBalance: state.initialBalance,
    transactions: state.transactions,
    settings: state.settings
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'finora-data.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Data exported successfully', 'success');
}

function importDataFromFile(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (typeof parsed !== 'object' || parsed === null) throw new Error('Invalid format');
      const transactions = Array.isArray(parsed.transactions) ? parsed.transactions.filter(validTransactionShape) : [];
      const initialBalance = typeof parsed.initialBalance === 'number' ? parsed.initialBalance : (parsed.initialBalance === null ? null : state.initialBalance);
      const settings = parsed.settings && typeof parsed.settings === 'object' ? { theme: parsed.settings.theme === 'dark' ? 'dark' : 'light' } : state.settings;

      state.initialBalance = initialBalance;
      state.transactions = transactions;
      state.settings = settings;
      saveData();
      applyTheme(state.settings.theme);
      renderAll();
      if (state.initialBalance === null) showOnboarding(); else hideOnboarding();
      showToast('Data imported successfully', 'success');
    } catch (err) {
      console.error(err);
      showToast('Import failed: invalid JSON file', 'error');
    }
  };
  reader.onerror = () => showToast('Import failed: could not read file', 'error');
  reader.readAsText(file);
}

function clearAllData() {
  localStorage.removeItem(STORAGE_KEY);
  state = { initialBalance: null, transactions: [], settings: { theme: 'light' } };
  applyTheme('light');
  renderAll();
  showOnboarding();
  closeModal('modalClearData');
  showToast('All data cleared', 'success');
}

/* ---------------- LIQUID CLICK EFFECT (GLOBAL) ---------------- */
function attachLiquidEffect() {
  document.addEventListener('pointerdown', (e) => {
    const target = e.target.closest('[data-liquid]');
    if (!target) return;
    createLiquidEffect(target, e);
  });
}

function createLiquidEffect(el, evt) {
  const rect = el.getBoundingClientRect();
  const x = (evt.clientX != null ? evt.clientX - rect.left : rect.width / 2);
  const y = (evt.clientY != null ? evt.clientY - rect.top : rect.height / 2);
  const size = Math.max(rect.width, rect.height) * 1.4;

  const computedPos = getComputedStyle(el).position;
  if (computedPos === 'static') el.style.position = 'relative';
  el.style.overflow = el.style.overflow || 'hidden';

  const ripple = document.createElement('span');
  ripple.className = 'liquid-ripple';
  ripple.style.width = size + 'px';
  ripple.style.height = size + 'px';
  ripple.style.left = x + 'px';
  ripple.style.top = y + 'px';
  el.appendChild(ripple);
  ripple.addEventListener('animationend', () => ripple.remove());

  // small bubbles
  const bubbleCount = 3;
  for (let i = 0; i < bubbleCount; i++) {
    const bubble = document.createElement('span');
    bubble.className = 'liquid-bubble';
    const bsize = 6 + Math.random() * 8;
    const offsetX = (Math.random() - 0.5) * 30;
    bubble.style.width = bsize + 'px';
    bubble.style.height = bsize + 'px';
    bubble.style.left = (x + offsetX) + 'px';
    bubble.style.top = y + 'px';
    bubble.style.animationDelay = (i * 40) + 'ms';
    el.appendChild(bubble);
    bubble.addEventListener('animationend', () => bubble.remove());
  }
}

/* ---------------- RENDER ALL ---------------- */
function renderAll() {
  populateCategoryFilter();
  if (ui.currentView === 'dashboard') renderDashboard();
  else if (ui.currentView === 'transactions') renderTransactions();
  else if (ui.currentView === 'statistics') renderStatistics();
  safeIcons();
}

/* ---------------- EVENT BINDING ---------------- */
function bindEvents() {
  // nav
  document.querySelectorAll('[data-view]').forEach(el => {
    el.addEventListener('click', () => switchView(el.dataset.view));
  });

  document.getElementById('mobileMenuBtn').addEventListener('click', openSidebar);
  document.getElementById('scrim').addEventListener('click', closeSidebar);

  // theme
  document.getElementById('themeToggleSidebar').addEventListener('click', toggleTheme);
  document.getElementById('themeToggleTop').addEventListener('click', toggleTheme);
  document.querySelectorAll('#appearanceSegmented .seg-btn').forEach(b => {
    b.addEventListener('click', () => applyTheme(b.dataset.mode));
  });

  // add transaction buttons
  ['addTransactionBtnTop', 'addTransactionBtnHero', 'emptyAddBtn'].forEach(id => {
    document.getElementById(id)?.addEventListener('click', () => openTransactionModal());
  });

  // modal close
  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const backdrop = e.target.closest('.modal-backdrop');
      closeModal(backdrop.id);
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllModals();
  });

  // initial balance
  document.getElementById('editInitialBalanceBtn').addEventListener('click', openInitialBalanceModal);
  document.getElementById('onboardingSetBalanceBtn').addEventListener('click', openInitialBalanceModal);
  document.getElementById('saveInitialBalanceBtn').addEventListener('click', saveInitialBalance);
  document.getElementById('initialBalanceInput').addEventListener('input', (e) => {
    e.target.value = formatNumberInput(e.target.value);
  });
  document.getElementById('onboardingSampleBtn').addEventListener('click', loadSampleData);

  // transaction form
  document.querySelectorAll('#txTypeSegmented .seg-btn').forEach(b => {
    b.addEventListener('click', () => {
      ui.selectedTxType = b.dataset.txType;
      setTxTypeSegment(ui.selectedTxType);
      populateTxCategories(ui.selectedTxType);
    });
  });
  document.getElementById('txAmount').addEventListener('input', (e) => {
    e.target.value = formatNumberInput(e.target.value);
  });
  document.getElementById('saveTransactionBtn').addEventListener('click', saveTransactionFromForm);

  // delete
  document.getElementById('confirmDeleteBtn').addEventListener('click', confirmDelete);

  // clear data
  document.getElementById('clearDataBtn').addEventListener('click', () => openModal('modalClearData'));
  document.getElementById('confirmClearDataBtn').addEventListener('click', clearAllData);

  // export / import
  document.getElementById('exportBtn').addEventListener('click', exportData);
  document.getElementById('importInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) importDataFromFile(file);
    e.target.value = '';
  });

  // transactions view: delegate edit/delete
  ['txTableBody', 'txCards'].forEach(id => {
    document.getElementById(id).addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-edit]');
      const delBtn = e.target.closest('[data-delete]');
      if (editBtn) openTransactionModal(editBtn.dataset.edit);
      if (delBtn) openDeleteModal(delBtn.dataset.delete);
    });
  });

  // search / filters / sort
  document.getElementById('searchInput').addEventListener('input', (e) => {
    ui.txSearch = e.target.value;
    renderTransactions();
  });
  document.querySelectorAll('#typeFilterGroup .pill').forEach(p => {
    p.addEventListener('click', () => {
      ui.txFilterType = p.dataset.type;
      document.querySelectorAll('#typeFilterGroup .pill').forEach(x => x.classList.toggle('is-active', x === p));
      renderTransactions();
    });
  });
  document.getElementById('categoryFilter').addEventListener('change', (e) => {
    ui.txFilterCategory = e.target.value;
    renderTransactions();
  });
  document.getElementById('dateFilter').addEventListener('change', (e) => {
    ui.txFilterDate = e.target.value;
    renderTransactions();
  });
  document.getElementById('sortFilter').addEventListener('change', (e) => {
    ui.txSort = e.target.value;
    renderTransactions();
  });

  window.addEventListener('resize', () => {
    if (ui.currentView === 'dashboard') renderTrendChart('chartTrend');
    if (ui.currentView === 'statistics') { renderTrendChart('chartStatTrend'); renderDonutChart(); }
  });
}

/* ---------------- INIT ---------------- */
function initializeApp() {
  const loaded = loadData();
  if (loaded) state = loaded;

  applyTheme(state.settings.theme || 'light');
  populateCategoryFilter();
  bindEvents();
  attachLiquidEffect();
  document.getElementById('txDate').value = todayISO();

  if (state.initialBalance === null) {
    showOnboarding();
  } else {
    hideOnboarding();
  }

  switchView('dashboard');
  safeIcons();
}

document.addEventListener('DOMContentLoaded', initializeApp);
