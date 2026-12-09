/* Livestock Accounting System — main application (state, rendering, forms, settings, auth flow). */
'use strict';

/* =============== state & constants =============== */
const state = {
  currency: 'ETB', openingCapital: 0, animals: [], transactions: [], capital: [],
  profile: null, lang: 'en', dark: false
};
const MOD_ACTS = { animals: ['view', 'add', 'edit', 'delete'], transactions: ['view', 'add', 'edit', 'delete'], expenses: ['view', 'add', 'edit', 'delete'], capital: ['view', 'add', 'edit', 'delete'], reports: ['view'], data: ['view', 'add'] };
const MODULES = Object.keys(MOD_ACTS);
const all = () => Object.fromEntries(MODULES.map(m => [m, [...MOD_ACTS[m]]]));
const PRESETS = {
  admin: all(),
  manager: { animals: ['view', 'add', 'edit', 'delete'], transactions: ['view', 'add', 'edit', 'delete'], expenses: ['view', 'add', 'edit', 'delete'], capital: ['view', 'add'], reports: ['view'], data: ['view'] },
  accountant: { animals: ['view'], transactions: ['view'], expenses: ['view', 'add', 'edit', 'delete'], capital: ['view', 'add', 'edit', 'delete'], reports: ['view'], data: ['view'] },
  viewer: { animals: ['view'], transactions: ['view'], expenses: ['view'], capital: ['view'], reports: ['view'], data: [] }
};
const TYPES = ['Sheep', 'Goat', 'Cattle', 'Camel', 'Other'];
const PREFIX = { Sheep: 'SH', Goat: 'GT', Cattle: 'CT', Camel: 'CM', Other: 'OT' };
const EXP_CATS = ['TAX', 'FEED', 'TRANSPORT', 'VETERINARY', 'LABOR', 'OTHER'];
const CAP_TYPES = ['CAPITAL_IN', 'CAPITAL_OUT', 'LOAN_IN', 'LOAN_OUT'];
const PAGES = { dashboard: null, animals: ['animals', 'view'], transactions: ['transactions', 'view'], expenses: ['expenses', 'view'], capital: ['capital', 'view'], reports: ['reports', 'view'], settings: null };
let currentPage = 'dashboard', settingsTab = 'profile', idleTimer = null, lastActive = Date.now(), lastTouch = 0, appLive = false;

const can = (m, a) => !!state.profile && state.profile.active && (state.profile.role === 'admin' || (state.profile.permissions?.[m] || []).includes(a));
const isAdmin = () => state.profile?.role === 'admin' && state.profile.active;
const sum = (arr, f) => arr.reduce((s, x) => s + (+f(x) || 0), 0);
const money = n => `${state.currency} ${Number(n || 0).toLocaleString(state.lang === 'so' ? 'en-US' : undefined, { maximumFractionDigits: 2 })}`;
const newId = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type })), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const tn = (p, v) => { const k = p + '_' + v; const r = t(k); return r === k ? v : r; };
const dateCell = d => d ? `${esc(d)} <small class="day">${esc(dayName(d))}</small>` : '—';
const avatarUrl = p => (p && p.avatar_path) ? API.avatarUrl(p.avatar_path) : '';
const avA = (p, cls) => { const u = avatarUrl(p); return `<div class="${cls}${u ? ' has-img' : ''}"${u ? ` style="--img:url('${esc(u)}')"` : ''}>${esc(initials(p && p.full_name))}</div>`; };
const initials = n => (String(n || '?').trim()[0] || '?').toUpperCase();
const fmtDT = s => { try { return new Date(s).toLocaleString(state.lang === 'so' ? 'en-GB' : undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return s || ''; } };

/* =============== business math =============== */
function totals() {
  const live = state.animals.filter(a => a.status === 'live'), tx = state.transactions, by = k => tx.filter(x => x.type === k);
  const qty = sum(live, a => a.qty), value = sum(live, a => a.qty * a.currentValue), purchaseValue = sum(live, a => a.qty * a.purchasePrice);
  const purchases = sum(by('PURCHASE'), x => x.amount), sales = sum(by('SALE'), x => x.amount), expenses = sum(by('EXPENSE'), x => x.amount);
  const costSold = sum(by('SALE'), x => x.costAmount), deathLoss = sum(by('DEATH'), x => x.costAmount);
  const cap = k => sum(state.capital.filter(c => c.type === k), c => c.amount);
  const capIn = cap('CAPITAL_IN'), capOut = cap('CAPITAL_OUT'), loanIn = cap('LOAN_IN'), loanOut = cap('LOAN_OUT'), loansNet = loanIn - loanOut;
  const cash = state.openingCapital + capIn - capOut + loansNet + sales - purchases - expenses;
  const valuation = value - purchaseValue, profit = sales - costSold - deathLoss - expenses + valuation;
  return { qty, value, purchaseValue, purchases, sales, expenses, costSold, deathLoss, valuation, profit, cash, loans: Math.max(0, loansNet), capIn, capOut, currentCapital: cash + value - loansNet };
}
const moveCount = k => sum(state.transactions.filter(a => a.type === k), a => a.qty);

/* =============== theme, language =============== */
function applyTheme() {
  document.documentElement.classList.toggle('dark', state.dark);
  const i = document.querySelector('#themeBtn i'); if (i) i.className = `ph-bold ph-${state.dark ? 'sun' : 'moon'}`;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', state.dark ? '#040f1b' : '#06182b');
}
function setDark(v) { state.dark = v; localStorage.setItem('dark', v ? '1' : '0'); applyTheme(); }
function applyLang() {
  document.documentElement.lang = state.lang; applyI18n(document);
  $('langLabel').textContent = state.lang === 'so' ? 'SO' : 'EN';
  document.title = t('appName'); setTitle();
}
function changeLang(l, persist = true) {
  state.lang = l; setLangCode(l); applyLang();
  if (state.profile && appLive) { render(); if (currentPage === 'settings') renderSettings(); }
  authRerender && authRerender();
  if (persist && state.profile) API.setLanguage(l).catch(() => { });
}

/* =============== navigation =============== */
function setTitle() { $('pageTitle').textContent = t('tab' + currentPage[0].toUpperCase() + currentPage.slice(1)); }
function allowedPage(p) { const r = PAGES[p]; return !r || can(r[0], r[1]); }
function go(p) {
  if (!allowedPage(p)) p = 'dashboard';
  currentPage = p;
  document.querySelectorAll('.nav-item').forEach(x => x.classList.toggle('active', x.dataset.page === p));
  document.querySelectorAll('.page').forEach(x => x.classList.toggle('active', x.id === p));
  setTitle(); window.scrollTo({ top: 0, behavior: 'smooth' }); updateBulk();
  if (p === 'settings') renderSettings();
  const pg = $(p); if (pg) UI.stagger(pg, ':scope > .cards > *, :scope > .panel, :scope > .hero, :scope > .dashboard-grid > *, :scope > .section-grid > *, :scope > .expense-cards > *');
}
function applyPermissions() {
  document.querySelectorAll('.nav-item').forEach(b => { b.hidden = !allowedPage(b.dataset.page); });
  const vis = [...document.querySelectorAll('.nav-item')].filter(b => !b.hidden).length;
  $('tabbar').style.setProperty('--cols', vis);
  $('addAnimalBtn').hidden = !can('animals', 'add'); $('addAnimalBtn2').hidden = !can('animals', 'add');
  $('expenseFormPanel').hidden = !can('expenses', 'add');
  $('capitalFormPanel').hidden = !can('capital', 'edit'); $('capMoveFormPanel').hidden = !can('capital', 'add');
  $('reportPdfBtn').hidden = !can('data', 'view');
  $('avatarInit').textContent = initials(state.profile?.full_name);
  const au = avatarUrl(state.profile), ab = $('avatarBtn'); ab.classList.toggle('has-img', !!au); if (au) ab.style.setProperty('--img', `url('${au}')`); else ab.style.removeProperty('--img');
}

/* =============== rendering =============== */
const actionBtns = (kind, id, canEdit, canDel) => (canEdit || canDel) ? `<span class="row-actions">${canEdit ? `<button type="button" class="icon-sm" data-act="edit" data-kind="${kind}" data-id="${esc(id)}" aria-label="${esc(t('edit'))}"><i class="ph-bold ph-pencil-simple"></i></button>` : ''}${canDel ? `<button type="button" class="icon-sm del" data-act="delete" data-kind="${kind}" data-id="${esc(id)}" aria-label="${esc(t('delete'))}"><i class="ph-bold ph-trash"></i></button>` : ''}</span>` : '<span class="muted">—</span>';
const empty = (cols, msg, icon = 'tray') => `<tr class="empty-row"><td colspan="${cols}"><div class="empty"><i class="ph-bold ph-${icon}"></i><span>${esc(msg)}</span></div></td></tr>`;
const fm = v => money(v);

/* =============== row selection + bulk delete =============== */
const SEL = { animal: new Set(), tx: new Set(), expense: new Set(), cap: new Set() };
const SELCFG = {
  animal: { table: 'livestock', body: 'animalsTable', can: () => can('animals', 'delete') },
  tx: { table: 'livestock_transactions', body: 'transactionsTable', can: () => can('transactions', 'delete') },
  expense: { table: 'livestock_transactions', body: 'expensesTable', can: () => can('expenses', 'delete') },
  cap: { table: 'capital_transactions', body: 'capTable', can: () => can('capital', 'delete') }
};
const PAGE_KIND = { animals: 'animal', transactions: 'tx', expenses: 'expense', capital: 'cap' };
const selTd = (kind, id, cd) => cd ? `<td class="sel-col"><label class="sel-box"><input type="checkbox" data-sel="${kind}" value="${esc(id)}" aria-label="${esc(t('selectRow'))}"${SEL[kind].has(id) ? ' checked' : ''}><span><i class="ph-bold ph-check"></i></span></label></td>` : '';
function syncSel() {
  for (const [k, c] of Object.entries(SELCFG)) {
    const boxes = [...$(c.body).querySelectorAll('input[data-sel]')], vis = new Set(boxes.map(b => b.value));
    SEL[k].forEach(id => { if (!vis.has(id)) SEL[k].delete(id); });           // only rows that are on screen stay selected
    boxes.forEach(b => { b.checked = SEL[k].has(b.value); b.closest('tr').classList.toggle('is-sel', b.checked); });
    const all = document.querySelector(`[data-selall="${k}"]`);
    if (all) { all.closest('th').hidden = !c.can(); const n = boxes.filter(b => b.checked).length; all.checked = boxes.length > 0 && n === boxes.length; all.indeterminate = n > 0 && n < boxes.length; }
  }
  updateBulk();
}
function updateBulk() {
  const k = PAGE_KIND[currentPage], n = k ? SEL[k].size : 0, bar = $('bulkBar');
  bar.hidden = !n; if (!n) return;
  $('bulkCount').textContent = t('selected', { n }); $('bulkClear').textContent = t('clearSel'); $('bulkDelete').querySelector('span').textContent = t('deleteSelected');
}
async function bulkDelete(kind) {
  const c = SELCFG[kind], ids = [...SEL[kind]]; if (!ids.length || !c.can()) return;
  const msg = kind === 'animal' ? t('bulkDeleteAnimalsText', { n: ids.length, r: state.transactions.filter(x => SEL.animal.has(x.animalId)).length }) : t('bulkDeleteText', { n: ids.length });
  if (!await UI.confirm({ tone: 'danger', icon: 'trash', title: t('bulkDeleteQ', { n: ids.length }), message: msg, confirmText: t('delete') })) return;
  let done = 0;
  const ok = await act({ title: 'pinDelete', message: 'pinDeleteText', run: async () => { done = await API.deleteMany(c.table, ids); } });
  if (ok) { SEL[kind].clear(); const all = done === ids.length; UI.toast(all ? t('bulkDeletedOk', { n: done }) : t('bulkPartial', { n: done, m: ids.length }), all ? 'ok' : 'warn', 4000); }
  syncSel();
}

function render() {
  if (!state.profile) return;
  const x = totals(), ctx = (id, v, f = fm) => UI.countTo($(id), v, f);
  ctx('statAnimals', x.qty, v => String(Math.round(v))); ctx('statLivestockValue', x.value); ctx('statCapital', x.currentCapital); ctx('statProfit', x.profit);
  $('openingCapital').textContent = money(state.openingCapital); $('purchaseTotal').textContent = money(x.purchases); $('salesTotal').textContent = money(x.sales); $('expenseTotal').textContent = money(x.expenses); $('currentCapital').textContent = money(x.currentCapital);
  $('welcomeTitle').textContent = t('welcomeUser', { name: (state.profile.full_name || '').split(' ')[0] });
  $('today').textContent = new Date().toLocaleDateString(state.lang === 'so' ? 'en-GB' : undefined, { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric' });
  $('reportSales').textContent = money(x.sales); $('reportCostSold').textContent = money(x.costSold); $('reportDeathLoss').textContent = money(x.deathLoss); $('reportExpenses').textContent = money(x.expenses); $('reportValuation').textContent = money(x.valuation); $('reportProfit').textContent = money(x.profit);
  $('movePurchased').textContent = moveCount('PURCHASE'); $('moveBorn').textContent = moveCount('BIRTH'); $('moveSold').textContent = moveCount('SALE'); $('moveDied').textContent = moveCount('DEATH'); $('moveCurrent').textContent = x.qty;
  $('capCash').textContent = money(x.cash); $('capValue').textContent = money(x.value); $('capEquity').textContent = money(x.currentCapital); $('capLoans').textContent = money(x.loans);
  renderBars(x); renderHerd(); renderAnimals(); renderTx(); renderExpenses(); renderCapital(); renderPlaces(); renderFilters(); renderRecent();
  syncCapitalForm(); syncSel();
}
function renderBars(x) {
  const max = Math.max(x.sales, x.expenses, x.value, x.purchases, 1);
  const cols = [['in', x.sales, t('sales')], ['out', x.expenses, t('expenses')], ['out', x.purchases, t('purchases')], ['value', x.value, t('value')]];
  $('bars').innerHTML = cols.map(a => `<div class="bar-col"><span class="bar-val">${esc(Number(a[1]).toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 }))}</span><div class="bar ${a[0]}" data-h="${Math.max(5, a[1] / max * 150)}" style="height:5px"></div><label>${esc(a[2])}</label></div>`).join('');
  requestAnimationFrame(() => requestAnimationFrame(() => $('bars').querySelectorAll('.bar').forEach(b => b.style.height = b.dataset.h + 'px')));
}
function renderHerd() {
  const live = state.animals.filter(a => a.status === 'live'), total = sum(live, a => a.qty) || 1;
  const g = {}; live.forEach(a => g[a.type] = (g[a.type] || 0) + a.qty);
  const rows = Object.entries(g).sort((a, b) => b[1] - a[1]);
  $('herdTypes').innerHTML = rows.map(([k, v]) => `<div class="herd-row"><div class="herd-top"><b>${esc(tn('type', k))}</b><span>${v} · ${Math.round(v / total * 100)}%</span></div><div class="herd-track"><i style="width:0" data-w="${v / total * 100}"></i></div></div>`).join('') || `<div class="empty small"><i class="ph-bold ph-cow"></i><span>${esc(t('noAnimals'))}</span></div>`;
  requestAnimationFrame(() => requestAnimationFrame(() => $('herdTypes').querySelectorAll('i[data-w]').forEach(i => i.style.width = i.dataset.w + '%')));
}
function renderAnimals() {
  const q = ($('animalSearch').value || '').trim().toUpperCase(), pl = $('placeFilter').value, st = $('statusFilter').value;
  const list = state.animals.filter(a => (!q || a.code.toUpperCase().includes(q)) && (!pl || a.place === pl) && (!st || a.status === st));
  const ce = can('animals', 'edit'), cd = can('animals', 'delete');
  $('animalsTable').innerHTML = list.map(a => `<tr data-id="${esc(a.id)}">${selTd('animal', a.id, cd)}<td><strong>${esc(a.code)}</strong></td><td>${esc(tn('type', a.type))}</td><td>${esc(tn('gender', a.gender))}</td><td>${a.qty}</td><td>${esc(a.place) || '—'}</td><td>${dateCell(a.date)}</td><td>${money(a.purchasePrice)}</td><td>${money(a.currentValue)}</td><td><span class="pill ${esc(a.status)}">${esc(tn('status', a.status))}</span></td><td>${actionBtns('animal', a.id, ce, cd)}</td></tr>`).join('') || empty(10 + (cd ? 1 : 0), q || pl || st ? t('noMatch') : t('noAnimals'), 'cow');
  UI.stagger($('animalsTable'), 'tr'); syncSel();
}
function renderTx() {
  const f = $('txTypeFilter').value, ce = can('transactions', 'edit'), cd = can('transactions', 'delete');
  const list = state.transactions.filter(a => a.type !== 'EXPENSE' && (!f || a.type === f)).slice().reverse();
  $('transactionsTable').innerHTML = list.map(a => `<tr>${selTd('tx', a.id, cd)}<td>${dateCell(a.date)}</td><td><span class="pill t-${esc(a.type)}">${esc(tn('tx', a.type))}</span></td><td>${esc(a.ref || '-')}</td><td>${a.qty || 0}</td><td>${money(a.amount || 0)}</td><td>${esc(a.place) || '—'}</td><td>${esc(a.by) || '—'}</td><td class="wrap">${esc(a.note)}</td><td>${actionBtns('tx', a.id, ce, cd)}</td></tr>`).join('') || empty(9 + (cd ? 1 : 0), t('noTx'), 'arrows-left-right');
  UI.stagger($('transactionsTable'), 'tr'); syncSel();
}
function renderExpenses() {
  const exp = state.transactions.filter(a => a.type === 'EXPENSE'), x = totals(), ce = can('expenses', 'edit'), cd = can('expenses', 'delete');
  const cats = {}; exp.forEach(a => cats[a.category] = (cats[a.category] || 0) + a.amount);
  const max = Math.max(...Object.values(cats), 1);
  $('expenseBreakdown').innerHTML = Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="metric-row"><span>${esc(tn('cat', k))}</span><b>${money(v)}</b></div><div class="mini-track"><i style="width:${v / max * 100}%"></i></div>`).join('') || `<div class="empty small"><i class="ph-bold ph-receipt"></i><span>${esc(t('noExpenses'))}</span></div>`;
  const cs = k => sum(exp.filter(a => a.category === k), a => a.amount);
  $('expensePageTotal').textContent = money(x.expenses); $('expenseTax').textContent = money(cs('TAX')); $('expenseFeed').textContent = money(cs('FEED')); $('expenseOther').textContent = money(sum(exp.filter(a => !['TAX', 'FEED'].includes(a.category)), a => a.amount));
  $('expensesTable').innerHTML = exp.slice().reverse().map(a => `<tr>${selTd('expense', a.id, cd)}<td>${dateCell(a.date)}</td><td>${esc(tn('cat', a.category))}</td><td>${money(a.amount)}</td><td>${esc(a.by) || '—'}</td><td class="wrap">${esc(a.note) || '—'}</td><td>${actionBtns('tx', a.id, ce, cd)}</td></tr>`).join('') || empty(6 + (cd ? 1 : 0), t('noExpenses'), 'receipt');
}
function renderCapital() {
  const ce = can('capital', 'edit'), cd = can('capital', 'delete');
  $('capTable').innerHTML = state.capital.slice().reverse().map(c => `<tr>${selTd('cap', c.id, cd)}<td>${dateCell(c.date)}</td><td><span class="pill ${/OUT/.test(c.type) ? 'dead' : 'live'}">${esc(tn('cap', c.type))}</span></td><td>${money(c.amount)}</td><td>${esc(c.by) || '—'}</td><td class="wrap">${esc(c.note) || '—'}</td><td>${actionBtns('cap', c.id, false, cd)}</td></tr>`).join('') || empty(6 + (cd ? 1 : 0), t('noCapital'), 'wallet');
}
function renderPlaces() {
  const g = {}; state.animals.filter(a => a.status === 'live').forEach(a => { const k = a.place || '—'; (g[k] = g[k] || { q: 0, p: 0, v: 0 }); g[k].q += a.qty; g[k].p += a.qty * a.purchasePrice; g[k].v += a.qty * a.currentValue; });
  $('placeTable').innerHTML = Object.entries(g).sort((a, b) => b[1].q - a[1].q).map(([k, o]) => `<tr><td><strong>${esc(k)}</strong></td><td>${o.q}</td><td>${money(o.p)}</td><td>${money(o.v)}</td><td class="${o.v - o.p >= 0 ? 'pos' : 'neg'}">${money(o.v - o.p)}</td></tr>`).join('') || empty(5, t('noAnimals'), 'map-pin');
}
function renderRecent() {
  const ra = state.animals.slice(-5).reverse();
  $('recentAnimals').innerHTML = ra.map(a => `<div class="mini-item" data-id="${esc(a.id)}"><span><b>${esc(a.code)}</b><small>${esc(tn('type', a.type))} · ${esc(tn('gender', a.gender))}</small></span><span class="mini-value">${money(a.qty * a.currentValue)}</span></div>`).join('') || `<div class="empty small"><i class="ph-bold ph-cow"></i><span>${esc(t('noAnimals'))}</span></div>`;
  const rt = state.transactions.slice(-5).reverse();
  $('recentTransactions').innerHTML = rt.map(a => `<div class="mini-item"><span><b>${esc(a.type === 'EXPENSE' ? tn('cat', a.category) : tn('tx', a.type))}</b><small>${esc(a.date)} · ${esc(a.note || a.ref)}</small></span><span class="mini-value">${money(a.amount || 0)}</span></div>`).join('') || `<div class="empty small"><i class="ph-bold ph-arrows-left-right"></i><span>${esc(t('noTx'))}</span></div>`;
}
function renderFilters() {
  const places = [...new Set([...state.animals, ...state.transactions].map(x => (x.place || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  $('placeList').innerHTML = places.map(p => `<option value="${esc(p)}">`).join('');
  const keep = (id, html) => { const s = $(id), c = s.value; s.innerHTML = html; s.value = c; if (s.value !== c) s.value = ''; };
  keep('placeFilter', `<option value="">${esc(t('allPlaces'))}</option>` + places.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join(''));
  keep('statusFilter', `<option value="">${esc(t('allStatus'))}</option>` + ['live', 'sold', 'dead'].map(s => `<option value="${s}">${esc(tn('status', s))}</option>`).join(''));
  keep('txTypeFilter', `<option value="">${esc(t('allTypes'))}</option>` + ['PURCHASE', 'SALE', 'BIRTH', 'DEATH', 'TRANSFER', 'VALUATION'].map(s => `<option value="${s}">${esc(tn('tx', s))}</option>`).join(''));
  keep('expenseCategory', EXP_CATS.map(s => `<option value="${s}">${esc(tn('cat', s))}</option>`).join(''));
  keep('capType', CAP_TYPES.map(s => `<option value="${s}">${esc(tn('cap', s))}</option>`).join(''));
}
function syncCapitalForm() { if (document.activeElement?.id !== 'openingInput') { $('currency').value = state.currency; $('openingInput').value = state.openingCapital; } }

/* =============== data loading =============== */
async function reload() {
  const st = await API.pinStatus();
  if (!st.unlocked) { lockApp(); throw new Error('locked'); }
  const d = await API.loadAll();
  state.animals = d.animals; state.transactions = d.transactions; state.capital = d.capital;
  state.currency = d.settings.currency; state.openingCapital = d.settings.openingCapital;
  render();
}
/* PIN check before every change. Resolves true when accepted. */
const guard = (titleKey, msgKey) => UI.pinPrompt({ title: t(titleKey || 'pinTitle'), message: msgKey ? t(msgKey) : undefined, submit: v => API.verifyPin(v.cur) });
async function act(o) {
  if (!await guard(o.title, o.message)) return false;
  UI.busy(true, t('saving'));
  try { await o.run(); if (o.reload !== false) await reload(); if (o.ok) UI.toast(o.ok); return true; }
  catch (e) { if (e.message !== 'locked') UI.toast(API.explain(e), 'err', 5500); return false; }
  finally { UI.busy(false); }
}

/* =============== animals: add / birth =============== */
const findAnimal = id => state.animals.find(a => a.id === id);
const findTx = id => state.transactions.find(x => x.id === id);
function nextCodes(type, n) {
  const p = PREFIX[type] || 'OT', re = new RegExp('^' + p + '-(\\d+)$');
  let max = 0; state.animals.forEach(a => { const m = re.exec(a.code); if (m) max = Math.max(max, +m[1]); });
  return Array.from({ length: n }, (_, i) => `${p}-${String(max + i + 1).padStart(3, '0')}`);
}
const typeOpts = v => TYPES.map(x => `<option value="${x}"${x === v ? ' selected' : ''}>${esc(tn('type', x))}</option>`).join('');
const genderOpts = v => ['Male', 'Female'].map(g => `<option value="${g}"${g === (v || 'Male') ? ' selected' : ''}>${esc(tn('gender', g))}</option>`).join('');
function setDay(input) { const chip = input.closest('label')?.querySelector('.day-chip'); if (chip) chip.textContent = input.value ? dayName(input.value) : ''; }
const fld = (label, inner, cls = '') => `<label class="${cls}"><span class="lbl">${esc(label)}<span class="day-chip"></span></span>${inner}</label>`;

function openAddAnimals() {
  if (!can('animals', 'add')) return;
  const d0 = todayISO();
  const html = `<form id="addForm" class="dialog-form" novalidate>
    <div class="grid4">${fld(t('type'), `<select id="aType">${typeOpts('Sheep')}</select>`)}${fld(t('qtyUpper'), '<input id="aQty" type="number" inputmode="numeric" min="1" max="200" value="1" required>')}${fld(t('defPurchase'), `<input id="aPurchase" type="number" inputmode="decimal" min="0" step="0.01" placeholder="${esc(t('optional'))}">`)}${fld(t('defCurrent'), `<input id="aCurrent" type="number" inputmode="decimal" min="0" step="0.01" placeholder="${esc(t('optional'))}">`)}</div>
    <div class="grid2">${fld(t('purchaseDate'), `<input id="aDate" type="date" required value="${d0}">`)}${fld(t('boughtFrom'), `<input id="aPlace" list="placeList" autocomplete="off" placeholder="${esc(t('placeEx'))}">`)}</div>
    <div class="generated-head"><strong id="aTitle"></strong><span>${esc(t('rowsHint'))}</span></div>
    <div id="aRows" class="animal-inputs"></div>
    <div id="aMsg" class="form-message error" role="alert"></div></form>`;
  const h = UI.modal({
    title: t('addAnimals'), sub: t('addAnimalsText'), icon: 'cow', size: 'lg', html,
    actions: [{ label: t('cancel'), kind: 'outline' }, { label: t('saveAll'), icon: 'floppy-disk', keepOpen: true, onClick: () => submit() }]
  });
  const q = s => h.body.querySelector(s), qa = s => [...h.body.querySelectorAll(s)];
  let codes = [];
  const gen = () => {
    const old = qa('#aRows .animal-row').map(r => ({ g: r.querySelector('.r-gender').value, p: r.querySelector('.r-p').value, c: r.querySelector('.r-c').value, pl: r.querySelector('.r-pl').value, d: r.querySelector('.r-d').value, f: { ...r.dataset } }));
    const n = Math.max(1, Math.min(200, +q('#aQty').value || 1)), type = q('#aType').value;
    const dp = q('#aPurchase').value, dc = q('#aCurrent').value, dpl = q('#aPlace').value, dd = q('#aDate').value || todayISO();
    codes = nextCodes(type, n);
    q('#aRows').innerHTML = codes.map((id, i) => {
      const o = old[i] || { f: {} }, p = o.f.mp ? o.p : dp, c = o.f.mc ? o.c : dc, pl = o.f.mpl ? o.pl : dpl, d = o.f.md ? o.d : dd;
      return `<div class="animal-row"${o.f.mp ? ' data-mp="1"' : ''}${o.f.mc ? ' data-mc="1"' : ''}${o.f.mpl ? ' data-mpl="1"' : ''}${o.f.md ? ' data-md="1"' : ''}>
        <div class="animal-row-id"><span>${i + 1}</span><strong>${esc(id)}</strong><small>${esc(tn('type', type))}</small></div>
        ${fld(t('gender'), `<select class="r-gender">${genderOpts(o.g || 'Male')}</select>`)}
        ${fld(t('purchase'), `<input class="r-p" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(p)}">`)}
        ${fld(t('currentValue'), `<input class="r-c" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(c)}">`)}
        ${fld(t('boughtFrom'), `<input class="r-pl" list="placeList" autocomplete="off" value="${esc(pl)}">`, 'span2')}
        ${fld(t('date'), `<input class="r-d" type="date" required value="${esc(d)}">`, 'span2')}</div>`;
    }).join('');
    qa('#aRows .r-d').forEach(setDay);
    q('#aTitle').textContent = t(n === 1 ? 'oneAnimalInput' : 'nAnimalInputs', { n });
  };
  const dflt = { '#aPurchase': ['.r-p', 'mp'], '#aCurrent': ['.r-c', 'mc'], '#aPlace': ['.r-pl', 'mpl'], '#aDate': ['.r-d', 'md'] };
  Object.entries(dflt).forEach(([sel, [rs, fl]]) => q(sel).addEventListener('input', () => {
    if (sel === '#aDate') setDay(q(sel));
    qa('#aRows .animal-row').forEach(r => { if (r.dataset[fl]) return; const el = r.querySelector(rs); el.value = q(sel).value || (sel === '#aDate' ? todayISO() : ''); if (sel === '#aDate') setDay(el); });
  }));
  ['#aQty', '#aType'].forEach(s => { q(s).addEventListener('input', gen); q(s).addEventListener('change', gen); });
  q('#aRows').addEventListener('input', e => {
    const r = e.target.closest('.animal-row'); if (!r) return;
    const m = { 'r-p': 'mp', 'r-c': 'mc', 'r-pl': 'mpl', 'r-d': 'md' };
    for (const c in m) if (e.target.classList.contains(c)) { r.dataset[m[c]] = '1'; if (c === 'r-d') setDay(e.target); }
  });
  setDay(q('#aDate')); gen();

  async function submit() {
    const msg = q('#aMsg'); msg.textContent = '';
    const rows = qa('#aRows .animal-row'), type = q('#aType').value;
    if (!rows.length) { msg.textContent = t('setQty'); return false; }
    const list = rows.map((r, i) => ({ code: codes[i], type, gender: r.querySelector('.r-gender').value || 'Male', qty: 1, purchasePrice: +r.querySelector('.r-p').value || 0, currentValue: +r.querySelector('.r-c').value || 0, place: r.querySelector('.r-pl').value.trim(), date: r.querySelector('.r-d').value || todayISO(), status: 'live' }));
    if (list.some(a => a.purchasePrice < 0 || a.currentValue < 0)) { msg.textContent = t('checkPrices'); return false; }
    const ok = await act({
      title: 'pinSaveAnimals', run: async () => {
        const ins = await API.insertAnimals(list), idBy = {}; ins.forEach(r => idBy[r.animal_code] = r.id);
        try { await API.insertTx(list.map(a => ({ animalId: idBy[a.code], type: 'PURCHASE', ref: a.code, qty: a.qty, amount: a.qty * a.purchasePrice, costAmount: 0, date: a.date, place: a.place, note: t('initialPurchase') }))); }
        catch (e) { for (const r of ins) { try { await API.deleteAnimal(r.id); } catch (_) { } } throw e; }
      }
    });
    if (ok) { h.close(true); UI.success(t('animalsSaved', { n: list.length }), t('animalsSavedText')); }
    return false;
  }
}
function openBirth() {
  if (!can('animals', 'add')) return;
  const html = `<form class="dialog-form" novalidate><div class="grid2">${fld(t('type'), `<select id="bType">${typeOpts('Sheep')}</select>`)}${fld(t('qtyUpper'), '<input id="bQty" type="number" inputmode="numeric" min="1" max="100" value="1">')}${fld(t('gender'), `<select id="bGender">${genderOpts('Male')}</select>`)}${fld(t('valueEach'), '<input id="bValue" type="number" inputmode="decimal" min="0" step="0.01" value="0">')}${fld(t('date'), `<input id="bDate" type="date" value="${todayISO()}">`)}${fld(t('place'), '<input id="bPlace" list="placeList" autocomplete="off">')}</div>${fld(t('motherNote'), '<input id="bNote" maxlength="200">')}<div id="bMsg" class="form-message error" role="alert"></div></form>`;
  const h = UI.modal({
    title: t('recordBirth'), sub: t('recordBirthText'), icon: 'baby', size: 'md', html,
    actions: [{ label: t('cancel'), kind: 'outline' }, {
      label: t('save'), icon: 'floppy-disk', keepOpen: true, onClick: async () => {
        const q = s => h.body.querySelector(s), n = Math.max(1, Math.min(100, Math.floor(+q('#bQty').value || 0))), v = +q('#bValue').value || 0, type = q('#bType').value;
        if (!n || v < 0) { q('#bMsg').textContent = t('checkPrices'); return false; }
        const date = q('#bDate').value || todayISO(), place = q('#bPlace').value.trim(), note = q('#bNote').value.trim(), gender = q('#bGender').value;
        const list = nextCodes(type, n).map(code => ({ code, type, gender, qty: 1, purchasePrice: 0, currentValue: v, place, date, status: 'live' }));
        const ok = await act({
          title: 'pinSaveAnimals', run: async () => {
            const ins = await API.insertAnimals(list), idBy = {}; ins.forEach(r => idBy[r.animal_code] = r.id);
            try { await API.insertTx(list.map(a => ({ animalId: idBy[a.code], type: 'BIRTH', ref: a.code, qty: 1, amount: 0, costAmount: 0, date, place, note: note || t('birthNote') }))); }
            catch (e) { for (const r of ins) { try { await API.deleteAnimal(r.id); } catch (_) { } } throw e; }
          }
        });
        if (ok) { h.close(true); UI.success(t('birthSaved', { n }), ''); }
        return false;
      }
    }]
  });
}

/* =============== animal profile & actions =============== */
function openProfile(id) {
  const a = findAnimal(id); if (!a) return;
  const hist = state.transactions.filter(x => x.animalId === a.id || x.ref === a.code).slice().reverse();
  const ce = can('animals', 'edit'), cd = can('animals', 'delete'), live = a.status === 'live';
  const btn = (k, ic, lbl, cls = '') => `<button type="button" class="act-tile ${cls}" data-pa="${k}"><i class="ph-bold ph-${ic}"></i><span>${esc(lbl)}</span></button>`;
  const html = `<div class="profile-sub">${esc(tn('type', a.type))} · ${esc(tn('gender', a.gender))} · <span class="pill ${esc(a.status)}">${esc(tn('status', a.status))}</span>${a.place ? ' · ' + esc(a.place) : ''}${a.date ? ' · ' + esc(a.date) + ' (' + esc(dayName(a.date)) + ')' : ''}</div>
  <div class="profile-cards"><div><span>${esc(t('quantity'))}</span><b>${a.qty}</b></div><div><span>${esc(t('currentValue'))}</span><b>${money(a.qty * a.currentValue)}</b></div><div><span>${esc(t('purchaseValue'))}</span><b>${money(a.qty * a.purchasePrice)}</b></div><div><span>${esc(t('valueChange'))}</span><b class="${a.currentValue >= a.purchasePrice ? 'pos' : 'neg'}">${money(a.qty * (a.currentValue - a.purchasePrice))}</b></div></div>
  ${ce && live ? `<div class="act-grid">${btn('sell', 'hand-coins', t('sell'))}${btn('death', 'skull', t('recordDeath'))}${btn('transfer', 'arrows-left-right', t('transfer'))}${btn('value', 'trend-up', t('updateValue'))}</div>` : ''}
  <div class="profile-section"><h3>${esc(t('activityHistory'))}</h3>${hist.map(x => `<div class="history-item"><span><b>${esc(tn('tx', x.type))}</b><small>${esc(x.date)} · ${esc(x.note)}</small></span><b>${x.amount ? money(x.amount) : x.qty + ' ' + esc(t('qty'))}</b></div>`).join('') || `<div class="history-item">${esc(t('noActivity'))}</div>`}</div>`;
  const actions = [];
  if (cd) actions.push({ label: t('delete'), kind: 'danger', icon: 'trash', keepOpen: true, onClick: h => { h.close(); deleteAnimal(a.id); return false; } });
  if (ce) actions.push({ label: t('edit'), kind: 'outline', icon: 'pencil-simple', keepOpen: true, onClick: h => { h.close(); openEditAnimal(a.id); return false; } });
  const h = UI.modal({ title: a.code, sub: t('animalProfile'), icon: 'identification-card', size: 'lg', html, actions });
  h.body.addEventListener('click', e => { const b = e.target.closest('[data-pa]'); if (!b) return; h.close(); ({ sell: openSell, death: openDeath, transfer: openTransfer, value: openValue })[b.dataset.pa](a.id); });
}
function formModal(o) {
  const h = UI.modal({
    title: o.title, sub: o.sub, icon: o.icon, tone: o.tone, size: 'md', html: `<form class="dialog-form" novalidate>${o.fields}<div class="form-message error" data-msg role="alert"></div></form>`,
    actions: [{ label: t('cancel'), kind: 'outline' }, {
      label: o.btn || t('save'), icon: o.btnIcon || 'floppy-disk', kind: o.danger ? 'danger' : undefined, keepOpen: true,
      onClick: async () => {
        const q = s => h.body.querySelector(s), msg = q('[data-msg]'); msg.textContent = '';
        const bad = o.validate && o.validate(q); if (bad) { msg.textContent = bad; h.shake(); return false; }
        const ok = await act({ title: o.pin || 'pinTitle', run: () => o.run(q), ok: o.ok });
        if (ok) h.close(true); return false;
      }
    }]
  });
  h.body.querySelectorAll('input[type=date]').forEach(i => { setDay(i); i.addEventListener('input', () => setDay(i)); });
  return h;
}
const addTxRow = (a, o) => ({ animalId: a.id, ref: a.code, date: todayISO(), place: a.place, amount: 0, costAmount: 0, qty: 0, ...o });
function openSell(id) {
  const a = findAnimal(id); if (!a) return;
  formModal({
    title: t('sellAnimal', { code: a.code }), sub: t('sellText'), icon: 'hand-coins', btn: t('confirmSale'), btnIcon: 'check', pin: 'pinSale', ok: t('saleSaved'),
    fields: `<div class="grid2">${fld(t('qtyToSell'), `<input id="sQty" type="number" inputmode="numeric" min="1" max="${a.qty}" value="${a.qty}">`)}${fld(t('salePriceTotal'), '<input id="sAmount" type="number" inputmode="decimal" min="0" step="0.01">')}${fld(t('date'), `<input id="sDate" type="date" value="${todayISO()}">`)}${fld(t('soldTo'), '<input id="sPlace" list="placeList" autocomplete="off">')}</div>${fld(t('note'), '<input id="sNote" maxlength="200">')}`,
    validate: q => { const n = Math.floor(+q('#sQty').value), p = +q('#sAmount').value; return (!(n >= 1 && n <= a.qty)) ? t('checkQty') : (!(p >= 0) || q('#sAmount').value === '') ? t('checkPrices') : ''; },
    run: async q => {
      const n = Math.floor(+q('#sQty').value);
      await API.insertTx([addTxRow(a, { type: 'SALE', qty: n, amount: +q('#sAmount').value, costAmount: n * a.purchasePrice, date: q('#sDate').value || todayISO(), place: q('#sPlace').value.trim(), note: q('#sNote').value.trim() })]);
      await API.patchAnimal(a.id, n >= a.qty ? { status: 'sold' } : { quantity: a.qty - n });
    }
  });
}
function openDeath(id) {
  const a = findAnimal(id); if (!a) return;
  formModal({
    title: t('deathTitle', { code: a.code }), sub: t('deathText'), icon: 'skull', tone: 'danger', btn: t('save'), pin: 'pinDeath', ok: t('deathSaved'),
    fields: `<div class="grid2">${fld(t('qtyDied'), `<input id="dQty" type="number" inputmode="numeric" min="1" max="${a.qty}" value="${a.qty}">`)}${fld(t('date'), `<input id="dDate" type="date" value="${todayISO()}">`)}</div>${fld(t('cause'), '<input id="dNote" maxlength="200">')}`,
    validate: q => { const n = Math.floor(+q('#dQty').value); return n >= 1 && n <= a.qty ? '' : t('checkQty'); },
    run: async q => {
      const n = Math.floor(+q('#dQty').value);
      await API.insertTx([addTxRow(a, { type: 'DEATH', qty: n, costAmount: n * a.purchasePrice, date: q('#dDate').value || todayISO(), note: q('#dNote').value.trim() })]);
      await API.patchAnimal(a.id, n >= a.qty ? { status: 'dead' } : { quantity: a.qty - n });
    }
  });
}
function openTransfer(id) {
  const a = findAnimal(id); if (!a) return;
  formModal({
    title: t('transferTitle', { code: a.code }), sub: t('transferText', { place: a.place || '—' }), icon: 'arrows-left-right', pin: 'pinTransfer', ok: t('transferSaved'),
    fields: `<div class="grid2">${fld(t('newPlace'), '<input id="tPlace" list="placeList" autocomplete="off" required>')}${fld(t('date'), `<input id="tDate" type="date" value="${todayISO()}">`)}</div>${fld(t('note'), '<input id="tNote" maxlength="200">')}`,
    validate: q => q('#tPlace').value.trim() ? '' : t('placeRequired'),
    run: async q => {
      const np = q('#tPlace').value.trim();
      await API.insertTx([addTxRow(a, { type: 'TRANSFER', qty: a.qty, place: np, date: q('#tDate').value || todayISO(), note: `${a.place || '—'} → ${np}${q('#tNote').value.trim() ? ' · ' + q('#tNote').value.trim() : ''}` })]);
      await API.patchAnimal(a.id, { place: np });
    }
  });
}
function openValue(id) {
  const a = findAnimal(id); if (!a) return;
  formModal({
    title: t('valueTitle', { code: a.code }), sub: t('valueText', { v: money(a.currentValue) }), icon: 'trend-up', pin: 'pinValue', ok: t('valueSaved'),
    fields: `<div class="grid2">${fld(t('newValueEach'), `<input id="vValue" type="number" inputmode="decimal" min="0" step="0.01" value="${a.currentValue}">`)}${fld(t('date'), `<input id="vDate" type="date" value="${todayISO()}">`)}</div>${fld(t('note'), '<input id="vNote" maxlength="200">')}`,
    validate: q => +q('#vValue').value >= 0 && q('#vValue').value !== '' ? '' : t('checkPrices'),
    run: async q => {
      const nv = +q('#vValue').value, date = q('#vDate').value || todayISO(), note = q('#vNote').value.trim();
      await API.insertValuation({ livestock_id: a.id, old_value: a.currentValue, new_value: nv, valuation_date: date, notes: note || null });
      await API.patchAnimal(a.id, { current_value: nv });
      await API.insertTx([addTxRow(a, { type: 'VALUATION', qty: a.qty, amount: a.qty * nv, date, note: `${money(a.currentValue)} → ${money(nv)}${note ? ' · ' + note : ''}` })]);
    }
  });
}
function openEditAnimal(id) {
  const a = findAnimal(id); if (!a) return;
  const st = ['live', 'sold', 'dead'].map(s => `<option value="${s}"${s === a.status ? ' selected' : ''}>${esc(tn('status', s))}</option>`).join('');
  formModal({
    title: t('editAnimal'), sub: t('editAnimalText'), icon: 'pencil-simple', pin: 'pinEdit', ok: t('animalUpdated'),
    fields: `<div class="grid2">${fld(t('animalId'), `<input id="eCode" required maxlength="30" value="${esc(a.code)}">`)}${fld(t('type'), `<select id="eType">${typeOpts(a.type)}</select>`)}${fld(t('gender'), `<select id="eGender">${genderOpts(a.gender)}</select>`)}${fld(t('status'), `<select id="eStatus">${st}</select>`)}${fld(t('quantity'), `<input id="eQty" type="number" inputmode="numeric" min="1" step="1" value="${a.qty}">`)}${fld(t('purchaseEach'), `<input id="ePurchase" type="number" inputmode="decimal" min="0" step="0.01" value="${a.purchasePrice}">`)}${fld(t('currentEach'), `<input id="eCurrent" type="number" inputmode="decimal" min="0" step="0.01" value="${a.currentValue}">`)}${fld(t('boughtFrom'), `<input id="ePlace" list="placeList" autocomplete="off" value="${esc(a.place)}">`)}${fld(t('date'), `<input id="eDate" type="date" value="${esc(a.date || todayISO())}">`, 'span2')}</div>`,
    validate: q => {
      const code = q('#eCode').value.trim(), qty = Math.floor(+q('#eQty').value);
      if (!code) return t('idRequired'); if (state.animals.some(x => x.id !== a.id && x.code.toLowerCase() === code.toLowerCase())) return t('idExists');
      return qty >= 1 && +q('#ePurchase').value >= 0 && +q('#eCurrent').value >= 0 ? '' : t('checkPrices');
    },
    run: async q => {
      const n = { ...a, code: q('#eCode').value.trim(), type: q('#eType').value, gender: q('#eGender').value, status: q('#eStatus').value, qty: Math.floor(+q('#eQty').value), purchasePrice: +q('#ePurchase').value, currentValue: +q('#eCurrent').value, place: q('#ePlace').value.trim(), date: q('#eDate').value };
      await API.updateAnimal(a.id, n);
      if (n.code !== a.code) await API.sb.from('livestock_transactions').update({ reference: n.code }).eq('livestock_id', a.id);
      const pt = state.transactions.find(x => x.animalId === a.id && x.type === 'PURCHASE');
      if (pt) await API.patchTx(pt.id, { quantity: n.qty, amount: n.qty * n.purchasePrice, transaction_date: n.date, place: n.place || null });
    }
  });
}
async function deleteAnimal(id) {
  const a = findAnimal(id); if (!a) return;
  const rel = state.transactions.filter(x => x.animalId === a.id).length;
  const ok = await UI.confirm({ tone: 'danger', icon: 'trash', title: t('deleteAnimalQ', { code: a.code }), message: t('deleteAnimalText', { n: rel }), confirmText: t('delete') });
  if (!ok) return;
  await act({ title: 'pinDelete', message: 'pinDeleteText', run: () => API.deleteAnimal(a.id), ok: t('deletedOk', { what: a.code }) });
}

/* =============== transactions, expenses, capital =============== */
function openEditTx(id) {
  const x = findTx(id); if (!x) return; const exp = x.type === 'EXPENSE';
  const cats = EXP_CATS.map(s => `<option value="${s}"${s === x.category ? ' selected' : ''}>${esc(tn('cat', s))}</option>`).join('');
  formModal({
    title: t('editRecord'), sub: t('editRecordText'), icon: 'pencil-simple', pin: 'pinEdit', ok: t('recordUpdated'),
    fields: `<div class="grid2">${fld(t('date'), `<input id="xDate" type="date" value="${esc(x.date)}">`)}${fld(t('type'), `<input readonly value="${esc(exp ? tn('cat', x.category) : tn('tx', x.type))}">`)}${exp ? fld(t('category'), `<select id="xCat">${cats}</select>`) : fld(t('reference'), `<input readonly value="${esc(x.ref)}">`)}${exp ? '' : fld(t('quantity'), `<input id="xQty" type="number" min="0" step="1" value="${x.qty}">`)}${fld(t('amount'), `<input id="xAmount" type="number" inputmode="decimal" min="0" step="0.01" value="${x.amount}">`)}${fld(t('place'), `<input id="xPlace" list="placeList" autocomplete="off" value="${esc(x.place)}">`)}</div>${fld(t('note'), `<input id="xNote" maxlength="200" value="${esc(x.note)}">`)}`,
    validate: q => { const m = +q('#xAmount').value; return (m >= 0 && q('#xAmount').value !== '' && !(exp && m <= 0)) ? '' : t('checkAmount'); },
    run: async q => {
      const n = { ...x, date: q('#xDate').value, amount: +q('#xAmount').value, qty: exp ? 0 : Math.max(0, Math.floor(+q('#xQty').value || 0)), place: q('#xPlace').value.trim(), note: q('#xNote').value.trim() };
      if (exp) n.category = q('#xCat').value;
      await API.updateTx(x.id, n);
      if (x.type === 'PURCHASE' && x.animalId) { const a = findAnimal(x.animalId); if (a && a.qty > 0) await API.patchAnimal(a.id, { purchase_price: n.amount / a.qty, purchase_date: n.date, place: n.place || null }); }
    }
  });
}
async function deleteTx(id) {
  const x = findTx(id); if (!x) return;
  const ok = await UI.confirm({ tone: 'danger', icon: 'trash', title: t('deleteRecordQ'), message: `${x.date || ''} · ${money(x.amount || 0)}${x.note ? ' · ' + x.note : ''}\n${t('cannotUndo')}`, confirmText: t('delete') });
  if (ok) await act({ title: 'pinDelete', message: 'pinDeleteText', run: () => API.deleteTx(x.id), ok: t('recordDeleted') });
}
async function deleteCap(id) {
  const c = state.capital.find(z => z.id === id); if (!c) return;
  const ok = await UI.confirm({ tone: 'danger', icon: 'trash', title: t('deleteRecordQ'), message: `${c.date} · ${tn('cap', c.type)} · ${money(c.amount)}\n${t('cannotUndo')}`, confirmText: t('delete') });
  if (ok) await act({ title: 'pinDelete', message: 'pinDeleteText', run: () => API.deleteCapital(c.id), ok: t('recordDeleted') });
}
function wireForms() {
  $('expenseForm').addEventListener('submit', async e => {
    e.preventDefault(); const m = $('expenseFormMessage'); m.className = 'form-message error';
    const amount = +$('expenseAmount').value || 0, date = $('expenseDate').value;
    if (amount <= 0) { m.textContent = t('enterAmount'); return; } if (!date) { m.textContent = t('dateRequired'); return; }
    m.textContent = '';
    const ok = await act({ title: 'pinSaveExpense', run: () => API.insertTx([{ type: 'EXPENSE', ref: 'EXP-' + Date.now(), qty: 0, amount, costAmount: 0, category: $('expenseCategory').value, date, note: $('expenseNote').value.trim() }]), ok: t('expenseSaved') });
    if (ok) { e.target.reset(); $('expenseDate').value = todayISO(); }
  });
  $('capitalForm').addEventListener('submit', async e => {
    e.preventDefault(); const m = $('capitalMessage'), v = Number($('openingInput').value);
    m.className = 'form-message error'; if (!Number.isFinite(v) || v < 0 || $('openingInput').value === '') { m.textContent = t('enterCapital'); return; } m.textContent = '';
    const ok = await act({ title: 'pinSaveCapital', run: () => API.saveSettings({ currency: $('currency').value, openingCapital: v }), ok: t('capitalSaved') });
    if (ok) { m.className = 'form-message'; m.textContent = t('currentCapitalIs', { v: money(totals().currentCapital) }); }
  });
  $('capMoveForm').addEventListener('submit', async e => {
    e.preventDefault(); const m = $('capMoveMessage'), amount = +$('capAmount').value || 0, date = $('capDate').value; m.className = 'form-message error';
    if (amount <= 0) { m.textContent = t('enterAmount'); return; } if (!date) { m.textContent = t('dateRequired'); return; } m.textContent = '';
    const ok = await act({ title: 'pinSaveCapital', run: () => API.insertCapital({ type: $('capType').value, amount, date, note: $('capNote').value.trim() }), ok: t('movementSaved') });
    if (ok) { e.target.reset(); $('capDate').value = todayISO(); }
  });
  $('expenseDate').value = todayISO(); $('capDate').value = todayISO();
}

/* =============== data: CSV / JSON / PDF =============== */
function dataMsg(text, ok = true) { UI.toast(text, ok ? 'ok' : 'err', ok ? 3000 : 5000); }
async function exportCSV() {
  if (!await guard('pinExport', 'pinExportText')) return;
  const x = totals(), q = v => { if (typeof v === 'number') return String(v); let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"`; }, line = r => r.map(q).join(',');
  const rows = [['Animals'], ['Animal ID', 'Type', 'Gender', 'Quantity', 'Purchase Price', 'Current Value', 'Status', 'Bought From', 'Date', 'Day', 'Recorded By'], ...state.animals.map(a => [a.code, a.type, a.gender, a.qty, a.purchasePrice, a.currentValue, a.status, a.place || '', a.date || '', dayName(a.date, false, 'en'), a.by || '']), [],
    ['Transactions'], ['Date', 'Day', 'Type', 'Reference', 'Quantity', 'Amount', 'Cost Amount', 'Category', 'Place', 'Recorded By', 'Note'], ...state.transactions.map(a => [a.date, dayName(a.date, false, 'en'), a.type, a.ref || '', a.qty || 0, a.amount || 0, a.costAmount || 0, a.category || '', a.place || '', a.by || '', a.note || '']), [],
    ['Capital'], ['Date', 'Type', 'Amount', 'Recorded By', 'Note'], ...state.capital.map(c => [c.date, c.type, c.amount, c.by || '', c.note || '']), [],
    ['Summary'], ['Currency', state.currency], ['Opening capital', state.openingCapital], ['Purchases', x.purchases], ['Sales', x.sales], ['Expenses', x.expenses], ['Livestock value', x.value], ['Current capital', x.currentCapital], ['Net profit', x.profit]];
  download(`livestock-report-${todayISO()}.csv`, '\ufeff' + rows.map(line).join('\r\n'), 'text/csv;charset=utf-8'); dataMsg(t('csvDone'));
}
async function exportJSON() {
  if (!await guard('pinExport', 'pinExportText')) return;
  const d = { app: 'livestock-accounting-system', version: 5, exportedAt: new Date().toISOString(), currency: state.currency, openingCapital: state.openingCapital, animals: state.animals, transactions: state.transactions, capital: state.capital };
  download(`livestock-backup-${todayISO()}.json`, JSON.stringify(d, null, 2), 'application/json'); dataMsg(t('jsonDone'));
}
const TX_TYPES = ['PURCHASE', 'SALE', 'BIRTH', 'DEATH', 'TRANSFER', 'VALUATION', 'EXPENSE'];
function cleanImport(d) {
  if (!d || typeof d !== 'object' || (!Array.isArray(d.animals) && !Array.isArray(d.transactions))) throw new Error(t('importBad'));
  const n = v => Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0, s = v => v == null ? '' : String(v).slice(0, 300), seen = new Set(), animals = [];
  (d.animals || []).forEach(a => { const code = s(a && a.code).trim(); if (!code || seen.has(code.toLowerCase())) return; seen.add(code.toLowerCase()); animals.push({ code, type: s(a.type) || 'Other', gender: a.gender === 'Female' ? 'Female' : 'Male', qty: n(a.qty) || 1, purchasePrice: n(a.purchasePrice), currentValue: n(a.currentValue), status: ['live', 'sold', 'dead'].includes(a.status) ? a.status : 'live', place: s(a.place), date: /^\d{4}-\d{2}-\d{2}$/.test(a.date || '') ? a.date : '' }); });
  const transactions = (d.transactions || []).filter(x => x && TX_TYPES.includes(x.type)).map(x => ({ type: x.type, ref: s(x.ref), qty: n(x.qty), amount: n(x.amount), costAmount: n(x.costAmount), category: s(x.category), place: s(x.place), date: /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') ? x.date : todayISO(), note: s(x.note) }));
  const capital = (d.capital || []).filter(c => c && CAP_TYPES.includes(c.type)).map(c => ({ type: c.type, amount: n(c.amount), date: /^\d{4}-\d{2}-\d{2}$/.test(c.date || '') ? c.date : todayISO(), note: s(c.note) }));
  return { animals, transactions, capital, currency: ['ETB', 'USD', 'SLSH'].includes(d.currency) ? d.currency : state.currency, openingCapital: typeof d.openingCapital === 'undefined' ? state.openingCapital : n(d.openingCapital) };
}
function importJSONFile(file) {
  const r = new FileReader();
  r.onerror = () => dataMsg(t('importRead'), false);
  r.onload = async () => {
    let d; try { d = cleanImport(JSON.parse(r.result)); } catch (err) { dataMsg(err instanceof SyntaxError ? t('importInvalid') : err.message, false); return; }
    const ok = await UI.confirm({ tone: 'danger', icon: 'upload-simple', title: t('importQ'), message: t('importText', { a: d.animals.length, x: d.transactions.length }), confirmText: t('import') });
    if (!ok) return;
    await act({
      title: 'pinImport', message: 'pinImportText', ok: t('importDone', { a: d.animals.length, x: d.transactions.length }), run: async () => {
        await API.wipeData();
        const idBy = {};
        for (let i = 0; i < d.animals.length; i += 200) (await API.insertAnimals(d.animals.slice(i, i + 200))).forEach(r => idBy[r.animal_code] = r.id);
        const tx = d.transactions.map(x => ({ ...x, animalId: x.type === 'EXPENSE' ? null : (idBy[x.ref] || null) }));
        for (let i = 0; i < tx.length; i += 200) await API.insertTx(tx.slice(i, i + 200));
        for (const c of d.capital) await API.insertCapital(c);
        await API.saveSettings({ currency: d.currency, openingCapital: d.openingCapital });
      }
    });
  };
  r.readAsText(file);
}
function openPdfDialog() {
  const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`, everything = [...state.animals, ...state.transactions];
  const users = [...new Set(everything.map(x => x.by).filter(Boolean))].sort(), places = [...new Set(everything.map(x => (x.place || '').trim()).filter(Boolean))].sort();
  const chk = (id, l) => `<label class="check"><input type="checkbox" id="${id}" checked><span>${esc(l)}</span></label>`;
  const html = `<form class="dialog-form" novalidate><fieldset class="pdf-sections"><legend>${esc(t('include'))}</legend>${chk('pSummary', t('summary'))}${chk('pAnimals', t('animals'))}${chk('pMovement', t('movement'))}${chk('pExpenses', t('expenses'))}</fieldset>
  <div class="grid2">${fld(t('fromDate'), '<input type="date" id="pFrom">')}${fld(t('toDate'), '<input type="date" id="pTo">')}${fld(t('movementType'), `<select id="pType">${opt('', t('allMovement'))}${[...new Set(state.transactions.map(x => x.type))].sort().map(v => opt(v, tn('tx', v))).join('')}</select>`)}${fld(t('boughtFrom'), `<select id="pPlace">${opt('', t('allPlaces'))}${places.map(v => opt(v, v)).join('')}</select>`)}${fld(t('user'), `<select id="pUser">${opt('', t('allUsers'))}${users.map(v => opt(v, v)).join('')}</select>`, 'span2')}</div>
  <div id="pCount" class="form-message" role="status"></div></form>`;
  const h = UI.modal({
    title: t('downloadPdf'), sub: t('pdfText'), icon: 'file-pdf', size: 'md', html,
    actions: [{ label: t('cancel'), kind: 'outline' }, { label: t('downloadPdf'), icon: 'download-simple', id: 'pdfGo', keepOpen: true, onClick: async () => { if (h.body.querySelector('#pCount').classList.contains('error')) return false; if (await guard('pinExport', 'pinExportText')) { exportPDF(opts()); h.close(true); dataMsg(t('pdfDone')); } return false; } }]
  });
  const q = s => h.body.querySelector(s);
  const opts = () => ({ sections: { summary: q('#pSummary').checked, animals: q('#pAnimals').checked, movement: q('#pMovement').checked, expenses: q('#pExpenses').checked }, from: q('#pFrom').value, to: q('#pTo').value, type: q('#pType').value, place: q('#pPlace').value, user: q('#pUser').value });
  const upd = () => {
    const o = opts(), d = pdfData(o), m = q('#pCount'), parts = []; setDay(q('#pFrom')); setDay(q('#pTo'));
    if (o.sections.animals) parts.push(t('nAnimals', { n: d.animals.length })); if (o.sections.movement) parts.push(t('nMovements', { n: d.movement.length })); if (o.sections.expenses) parts.push(t('nExpenses', { n: d.expenses.length }));
    let msg = '', bad = false;
    if (!Object.values(o.sections).some(Boolean)) { msg = t('pickSection'); bad = true; } else if (o.from && o.to && o.from > o.to) { msg = t('dateOrder'); bad = true; } else msg = (parts.length ? parts.join(' · ') : t('summaryOnly')) + ' ' + t('willBeIncluded');
    m.textContent = msg; m.classList.toggle('error', bad); q('#pdfGo').disabled = bad;
  };
  h.body.addEventListener('input', upd); h.body.addEventListener('change', upd); upd();
}

/* =============== settings =============== */
const stabs = () => [['profile', 'user-circle', true], ['security', 'shield-check', true], ['access', 'key', true], ['management', 'users-three', isAdmin()], ['data', 'database', can('data', 'view')], ['logout', 'sign-out', true]].filter(x => x[2]);
function renderSettings() {
  if (!stabs().some(x => x[0] === settingsTab)) settingsTab = 'profile';
  $('settingsTabs').innerHTML = stabs().map(([id, ic]) => `<button type="button" class="tab-btn${id === settingsTab ? ' active' : ''}" data-stab="${id}" role="tab"><i class="ph-bold ph-${ic}"></i><span>${esc(t('st_' + id))}</span></button>`).join('');
  const body = $('settingsBody'); body.classList.remove('swap'); void body.offsetWidth; body.classList.add('swap');
  ({ profile: tabProfile, security: tabSecurity, access: tabAccess, management: tabManagement, data: tabData, logout: tabLogout })[settingsTab](body);
  applyI18n(body);
}
const roleLabel = r => tn('role', r);
function tabProfile(b) {
  const p = state.profile;
  b.innerHTML = `<div class="settings-grid">
  <section class="panel profile-panel"><div class="profile-hero"><div class="avatar-edit"><button type="button" id="avatarEdit" class="avatar-edit-btn" aria-label="${esc(t('changePhoto'))}">${avA(p,'avatar-lg')}<span class="cam"><i class="ph-bold ph-camera"></i></span></button><input type="file" id="avatarFile" accept="image/*" hidden></div><div><h2>${esc(p.full_name)}</h2><p>${esc(p.email)}</p><span class="pill role-${esc(p.role)}">${esc(roleLabel(p.role))}</span>${p.avatar_path ? `<button type="button" class="text-btn rm-photo" id="avatarRemove">${esc(t('removePhoto'))}</button>` : ''}</div></div>
    <form id="pfForm" class="dialog-form" novalidate>${fld(t('fullName'), `<input id="pfName" maxlength="60" value="${esc(p.full_name)}" required>`)}${fld(t('email'), `<input value="${esc(p.email)}" readonly>`)}${fld(t('phone'), `<input id="pfPhone" type="tel" maxlength="30" value="${esc(p.phone || '')}">`)}<div id="pfMsg" class="form-message error" role="alert"></div><button class="primary" type="submit"><i class="ph-bold ph-floppy-disk"></i><span>${esc(t('saveProfile'))}</span></button></form></section>
  <section class="panel"><h2>${esc(t('preferences'))}</h2>
    <div class="setting-row"><div><b>${esc(t('language'))}</b><small>English / Soomaali</small></div><select id="pfLang"><option value="en"${state.lang === 'en' ? ' selected' : ''}>English</option><option value="so"${state.lang === 'so' ? ' selected' : ''}>Soomaali</option></select></div>
    <div class="setting-row"><div><b>${esc(t('darkMode'))}</b><small>${esc(t('darkModeText'))}</small></div><label class="switch"><input id="pfDark" type="checkbox"${state.dark ? ' checked' : ''}><span></span></label></div>
    <div class="setting-row"><div><b>${esc(t('memberSince'))}</b><small>${esc(fmtDT(p.created_at))}</small></div></div></section></div>`;
  $('avatarEdit').onclick = () => $('avatarFile').click();
  $('avatarFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) openCropper(f); };
  const rm = $('avatarRemove'); if (rm) rm.onclick = removePhoto;
  $('pfLang').onchange = e => changeLang(e.target.value); $('pfDark').onchange = e => setDark(e.target.checked);
  $('pfForm').onsubmit = async e => {
    e.preventDefault(); const name = $('pfName').value.trim(); if (name.length < 2) { $('pfMsg').textContent = t('nameRequired'); return; } $('pfMsg').textContent = '';
    const ok = await act({ title: 'pinProfile', run: async () => { await API.updateMyProfile(name, $('pfPhone').value.trim()); state.profile = await API.profile(state.profile.id); }, ok: t('profileSaved'), reload: false });
    if (ok) { applyPermissions(); render(); renderSettings(); }
  };
}
function tabSecurity(b) {
  const al = +localStorage.getItem('autolock') || 10;
  b.innerHTML = `<div class="settings-grid">
  <section class="panel"><h2>${esc(t('changePassword'))}</h2><p>${esc(t('changePasswordText'))}</p><form id="pwForm" class="dialog-form" novalidate>
    ${fld(t('currentPassword'), '<span class="field-wrap"><input id="pwCur" type="password" autocomplete="current-password"><button type="button" class="eye" tabindex="-1"><i class="ph-bold ph-eye"></i></button></span>')}
    ${fld(t('newPassword'), '<span class="field-wrap"><input id="pwNew" type="password" autocomplete="new-password"><button type="button" class="eye" tabindex="-1"><i class="ph-bold ph-eye"></i></button></span>')}${UI.pwMeterHTML()}
    ${fld(t('confirmPassword'), '<input id="pwNew2" type="password" autocomplete="new-password">')}<div id="pwMsg" class="form-message error" role="alert"></div><button class="primary" type="submit"><i class="ph-bold ph-key"></i><span>${esc(t('updatePassword'))}</span></button></form></section>
  <section class="panel"><h2>${esc(t('pinCode'))}</h2>
    <div class="setting-row"><div><b>${esc(t('sixDigitPin'))}</b><small>${esc(t('pinAsked'))}</small></div><button class="outline" id="pinChange" type="button"><i class="ph-bold ph-password"></i><span>${esc(t('changePin'))}</span></button></div>
    <div class="setting-row"><div><b>${esc(t('autoLock'))}</b><small>${esc(t('autoLockText'))}</small></div><select id="autoLock">${[2, 5, 10].map(m => `<option value="${m}"${m === al ? ' selected' : ''}>${esc(t('minutes', { n: m }))}</option>`).join('')}</select></div>
    <div class="setting-row"><div><b>${esc(t('lockNow'))}</b><small>${esc(t('lockNowText'))}</small></div><button class="outline" id="lockNow" type="button"><i class="ph-bold ph-lock-simple"></i><span>${esc(t('lock'))}</span></button></div>
    <div class="setting-row"><div><b>${esc(t('otherDevices'))}</b><small>${esc(t('otherDevicesText'))}</small></div><button class="outline" id="signOthers" type="button"><i class="ph-bold ph-devices"></i><span>${esc(t('signOutOthers'))}</span></button></div></section></div>`;
  b.querySelectorAll('.eye').forEach(UI.pwToggle); UI.pwMeter($('pwNew'), b.querySelector('.pw-meter'));
  $('autoLock').onchange = e => { localStorage.setItem('autolock', e.target.value); UI.toast(t('saved')); };
  $('lockNow').onclick = () => lockApp();
  $('pinChange').onclick = async () => { const ok = await UI.pinPrompt({ title: t('changePin'), message: t('changePinText'), steps: ['cur', 'new', 'confirm'], curLabel: t('pinCurrent'), submit: v => API.setPin(v.new, v.cur) }); if (ok) UI.success(t('pinChanged'), t('pinChangedText')); };
  $('signOthers').onclick = async () => { if (!await UI.confirm({ title: t('signOutOthers'), message: t('signOutOthersQ'), icon: 'devices' })) return; try { await API.signOutOthers(); UI.toast(t('signedOutOthers')); } catch (e) { UI.toast(API.explain(e), 'err'); } };
  $('pwForm').onsubmit = async e => {
    e.preventDefault(); const m = $('pwMsg'), cur = $('pwCur').value, pw = $('pwNew').value;
    if (!cur) { m.textContent = t('enterCurrentPassword'); return; } if (!UI.pwScore(pw).ok) { m.textContent = t('pwRules'); return; } if (pw !== $('pwNew2').value) { m.textContent = t('pwMismatch'); return; } if (pw === cur) { m.textContent = t('pwSame'); return; } m.textContent = '';
    const ok = await act({ title: 'pinPassword', reload: false, run: async () => { try { await API.verifyPassword(state.profile.email, cur); } catch (er) { throw new Error(t('wrongCurrentPassword')); } await API.changePassword(pw); } });
    if (ok) { e.target.reset(); UI.pwMeter($('pwNew'), b.querySelector('.pw-meter')); UI.success(t('passwordChanged'), t('passwordChangedText')); }
  };
}
function matrixHTML(perms, editable) {
  const hint = m => m === 'data' ? `<small>${esc(t('dataHint'))}</small>` : '';
  return `<div class="matrix"><div class="mx-row mx-head"><span></span>${['view', 'add', 'edit', 'delete'].map(a => `<span>${esc(t('act_' + a))}</span>`).join('')}</div>${MODULES.map(m => `<div class="mx-row"><span class="mx-mod">${esc(t('mod_' + m))}${hint(m)}</span>${['view', 'add', 'edit', 'delete'].map(a => MOD_ACTS[m].includes(a) ? `<label class="mx-cell"><input type="checkbox" data-m="${m}" data-a="${a}"${(perms[m] || []).includes(a) ? ' checked' : ''}${editable ? '' : ' disabled'}><span class="mx-chk"><i class="ph-bold ph-check"></i></span></label>` : '<span class="mx-cell na">—</span>').join('')}</div>`).join('')}</div>`;
}
const readMatrix = root => { const o = {}; root.querySelectorAll('.matrix input:checked').forEach(i => (o[i.dataset.m] = o[i.dataset.m] || []).push(i.dataset.a)); return o; };
const presetOf = perms => { const norm = p => JSON.stringify(MODULES.map(m => [...(p[m] || [])].sort())); for (const k of ['admin', 'manager', 'accountant', 'viewer']) if (norm(PRESETS[k]) === norm(perms)) return k; return 'custom'; };
function wireMatrix(root, onChange) {
  root.addEventListener('change', e => {
    const i = e.target.closest('.matrix input'); if (!i) return; const row = i.closest('.mx-row'), v = row.querySelector('[data-a=view]');
    if (i.dataset.a !== 'view' && i.checked && v) v.checked = true;
    if (i.dataset.a === 'view' && !i.checked) row.querySelectorAll('input').forEach(x => x.checked = false);
    if (onChange) onChange();
  });
}
const chips = (perms, role) => role === 'admin' ? `<span class="chip all">${esc(t('fullAccess'))}</span>` : MODULES.filter(m => (perms[m] || []).length).map(m => `<span class="chip">${esc(t('mod_' + m))}<em>${(perms[m] || []).length}</em></span>`).join('') || `<span class="muted">${esc(t('noAccess'))}</span>`;
function tabAccess(b) {
  const p = state.profile;
  b.innerHTML = `<div class="settings-grid one"><section class="panel"><div class="panel-head"><div><h2>${esc(t('myAccess'))}</h2><p>${esc(t('myAccessText'))}</p></div><span class="pill role-${esc(p.role)}">${esc(roleLabel(p.role))}</span></div>${matrixHTML(p.role === 'admin' ? PRESETS.admin : (p.permissions || {}), false)}</section>
  ${isAdmin() ? `<section class="panel"><div class="panel-head"><div><h2>${esc(t('userAccess'))}</h2><p>${esc(t('userAccessText'))}</p></div></div><div id="accessList" class="user-list"><div class="skeleton"></div><div class="skeleton"></div></div></section>` : ''}</div>`;
  if (isAdmin()) loadUsers().then(us => { const el = $('accessList'); if (!el) return; el.innerHTML = us.map(u => `<div class="user-row">${avA(u,'avatar')}<div class="u-main"><b>${esc(u.full_name || u.email)}</b><small>${esc(u.email)}</small><div class="chips">${chips(u.permissions || {}, u.role)}</div></div><span class="pill role-${esc(u.role)}">${esc(roleLabel(u.role))}</span><button class="icon-sm" data-uact="access" data-id="${esc(u.id)}" aria-label="${esc(t('editAccess'))}"><i class="ph-bold ph-sliders-horizontal"></i></button></div>`).join(''); UI.stagger(el, '.user-row'); }).catch(e => UI.toast(API.explain(e), 'err'));
}
let usersCache = [];
const loadUsers = async () => (usersCache = await API.listProfiles());
let auditPage = 0, auditFilter = '';
const userSel = new Set(), userView = { q: '', role: '' };
const RESET_ITEMS = ['animals', 'tx', 'expenses', 'capital', 'settings', 'audit'];
const AUDIT_ACTIONS = ['INSERT', 'UPDATE', 'DELETE', 'CREATE_USER', 'DELETE_USER', 'RESET_PASSWORD', 'CLEAR_AUDIT'];
const selBox = (attrs, label) => `<label class="sel-box"><input type="checkbox" ${attrs} aria-label="${esc(label)}"><span><i class="ph-bold ph-check"></i></span></label>`;
function tabManagement(b) {
  userSel.clear(); userView.q = ''; userView.role = ''; auditFilter = '';
  b.innerHTML = `<div class="settings-grid one">
  <section class="panel"><div class="panel-head"><div><h2>${esc(t('users'))}</h2><p>${esc(t('usersText'))}</p></div><button class="primary" id="addUserBtn" type="button"><i class="ph-bold ph-user-plus"></i><span>${esc(t('addUser'))}</span></button></div>
    <div id="userStats" class="mgmt-stats"></div>
    <div class="user-tools">${selBox('id="userSelAll"', t('selectAll'))}<input id="userSearch" class="search" type="search" autocomplete="off" placeholder="${esc(t('searchUsers'))}"><select id="userRole" class="filter" aria-label="${esc(t('role'))}"><option value="">${esc(t('allRoles'))}</option>${['admin', 'manager', 'accountant', 'viewer', 'custom'].map(k => `<option value="${k}">${esc(roleLabel(k))}</option>`).join('')}</select></div>
    <div id="userBulk" class="user-bulk" hidden><b id="userBulkCount"></b><button class="outline" type="button" data-ubulk="enable"><i class="ph-bold ph-check-circle"></i><span>${esc(t('enableSelected'))}</span></button><button class="outline" type="button" data-ubulk="disable"><i class="ph-bold ph-prohibit"></i><span>${esc(t('disableSelected'))}</span></button><button class="danger-solid" type="button" data-ubulk="delete"><i class="ph-bold ph-trash"></i><span>${esc(t('deleteSelected'))}</span></button></div>
    <div id="userList" class="user-list"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div></section>
  <section class="panel danger-panel"><div class="panel-head"><div><h2>${esc(t('resetData'))}</h2><p>${esc(t('resetDataText'))}</p></div></div>
    <div class="reset-tools"><button class="text-btn" type="button" id="resetAll">${esc(t('resetAll'))}</button><button class="text-btn" type="button" id="resetNone">${esc(t('resetNone'))}</button></div>
    <div class="reset-list">${RESET_ITEMS.map(k => `<label class="reset-item"><input type="checkbox" data-reset="${k}"><span>${esc(t('rs_' + k))}</span></label>`).join('')}</div>
    <button class="danger-solid wide-btn" id="resetBtn" type="button"><i class="ph-bold ph-arrow-counter-clockwise"></i><span>${esc(t('resetBtn'))}</span></button></section>
  <section class="panel"><div class="panel-head"><div><h2>${esc(t('auditLog'))}</h2><p>${esc(t('auditLogText'))}</p></div><div class="audit-tools"><select id="auditFilter" class="filter" aria-label="${esc(t('auditLog'))}"><option value="">${esc(t('auditAll'))}</option>${AUDIT_ACTIONS.map(k => `<option value="${k}">${esc(t('audit_' + k))}</option>`).join('')}</select><button class="outline" id="auditClear" type="button"><i class="ph-bold ph-broom"></i><span>${esc(t('clearAudit'))}</span></button></div></div><div id="auditList" class="audit-list"><div class="skeleton"></div><div class="skeleton"></div></div><button class="outline wide-btn" id="auditMore" type="button" hidden>${esc(t('loadMore'))}</button></section></div>`;
  $('addUserBtn').onclick = () => openUserForm(null);
  $('userSearch').oninput = e => { userView.q = e.target.value; paintUsers(); };
  $('userRole').onchange = e => { userView.role = e.target.value; paintUsers(); };
  $('userSelAll').onchange = e => { const on = e.target.checked; visibleUsers().filter(u => u.id !== state.profile.id).forEach(u => userSel[on ? 'add' : 'delete'](u.id)); paintUsers(); };
  $('userList').onchange = e => { const c = e.target.closest('input[data-usel]'); if (c) { userSel[c.checked ? 'add' : 'delete'](c.value); paintUsers(); } };
  $('userBulk').onclick = e => { const x = e.target.closest('[data-ubulk]'); if (x) bulkUsers(x.dataset.ubulk); };
  $('resetAll').onclick = () => document.querySelectorAll('[data-reset]').forEach(i => i.checked = true);
  $('resetNone').onclick = () => document.querySelectorAll('[data-reset]').forEach(i => i.checked = false);
  $('resetBtn').onclick = resetDataFlow;
  $('auditFilter').onchange = e => { auditFilter = e.target.value; auditPage = 0; drawAudit(true); };
  $('auditClear').onclick = clearAudit;
  drawUsers(); auditPage = 0; drawAudit(true); $('auditMore').onclick = () => drawAudit(false);
}
const visibleUsers = () => { const q = userView.q.trim().toLowerCase(); return usersCache.filter(u => (!userView.role || u.role === userView.role) && (!q || [u.full_name, u.email, u.phone].some(v => String(v || '').toLowerCase().includes(q)))); };
function paintUsers() {
  const el = $('userList'); if (!el) return; const me = state.profile.id, list = visibleUsers();
  const pick = new Set(list.filter(u => u.id !== me).map(u => u.id)); userSel.forEach(id => { if (!pick.has(id)) userSel.delete(id); });
  const st = (n, k) => `<div><b>${n}</b><span>${esc(t(k))}</span></div>`;
  $('userStats').innerHTML = st(usersCache.length, 'statTotal') + st(usersCache.filter(u => u.active).length, 'statActive') + st(usersCache.filter(u => !u.active).length, 'statDisabled') + st(usersCache.filter(u => u.role === 'admin').length, 'statAdmins');
  el.innerHTML = list.map(u => `<div class="user-row${u.active ? '' : ' off'}${userSel.has(u.id) ? ' is-sel' : ''}">${u.id === me ? '<span style="width:22px;flex:none"></span>' : selBox(`data-usel value="${esc(u.id)}"${userSel.has(u.id) ? ' checked' : ''}`, t('selectRow'))}${avA(u, 'avatar')}<div class="u-main"><b>${esc(u.full_name || u.email)}${u.id === me ? ` <em class="you">${esc(t('you'))}</em>` : ''}</b><small>${esc(u.email)}${u.phone ? ' · ' + esc(u.phone) : ''}</small><small>${esc(t('created'))}: ${esc(fmtDT(u.created_at))}</small></div><span class="pill role-${esc(u.role)}">${esc(roleLabel(u.role))}</span>
      <label class="switch" title="${esc(t('active'))}"><input type="checkbox" data-uact="active" data-id="${esc(u.id)}"${u.active ? ' checked' : ''}${u.id === me ? ' disabled' : ''}><span></span></label>
      <div class="row-actions"><button class="icon-sm" data-uact="edit" data-id="${esc(u.id)}" aria-label="${esc(t('editUser'))}"><i class="ph-bold ph-pencil-simple"></i></button><button class="icon-sm" data-uact="access" data-id="${esc(u.id)}" aria-label="${esc(t('editAccess'))}"><i class="ph-bold ph-sliders-horizontal"></i></button><button class="icon-sm" data-uact="pw" data-id="${esc(u.id)}" aria-label="${esc(t('resetPassword'))}"><i class="ph-bold ph-key"></i></button><button class="icon-sm" data-uact="pin" data-id="${esc(u.id)}" aria-label="${esc(t('resetPin'))}"><i class="ph-bold ph-password"></i></button>${u.id === me ? '' : `<button class="icon-sm del" data-uact="del" data-id="${esc(u.id)}" aria-label="${esc(t('delete'))}"><i class="ph-bold ph-trash"></i></button>`}</div></div>`).join('') || `<div class="empty small"><i class="ph-bold ph-users-three"></i><span>${esc(t('noUsersMatch'))}</span></div>`;
  const all = $('userSelAll'), n = userSel.size; all.checked = pick.size > 0 && n === pick.size; all.indeterminate = n > 0 && n < pick.size; all.disabled = !pick.size;
  $('userBulk').hidden = !n; $('userBulkCount').textContent = t('selected', { n });
}
async function drawUsers() {
  try { await loadUsers(); if ($('userList')) { paintUsers(); UI.stagger($('userList'), '.user-row'); } }
  catch (e) { UI.toast(API.explain(e), 'err'); }
}
async function bulkUsers(kind) {
  const me = state.profile.id, ids = [...userSel].filter(id => id !== me); if (!ids.length) return UI.toast(t('noneSelectable'), 'warn');
  if (kind === 'delete' && !await UI.confirm({ tone: 'danger', icon: 'user-minus', title: t('bulkDeleteQ', { n: ids.length }), message: t('bulkUsersText'), confirmText: t('delete') })) return;
  const op = kind === 'delete' ? id => API.callFn({ action: 'delete_user', id }) : id => API.updateProfile(id, { active: kind === 'enable' });
  let done = 0;
  const ok = await act({ title: 'pinAccess', reload: false, run: async () => { for (const id of ids) { await op(id); done++; } } });
  userSel.clear(); await drawUsers();
  if (ok) UI.toast(t(kind === 'delete' ? 'usersDeleted' : kind === 'enable' ? 'usersEnabled' : 'usersDisabled', { n: done }));
  else if (done) UI.toast(t('bulkPartial', { n: done, m: ids.length }), 'warn', 4500);
}
function openEditUser(u) {
  const html = `<form class="dialog-form" novalidate><div class="user-head">${avA(u, 'avatar')}<div><b>${esc(u.full_name)}</b><small>${esc(u.email)}</small></div></div><div class="grid2">${fld(t('fullName'), `<input id="eName" maxlength="60" autocomplete="off" value="${esc(u.full_name || '')}">`)}${fld(t('phone'), `<input id="ePhone" type="tel" maxlength="30" autocomplete="off" value="${esc(u.phone || '')}">`)}</div><div class="form-message error" data-msg role="alert"></div></form>`;
  const h = UI.modal({
    title: t('editUser'), sub: t('editUserText'), icon: 'pencil-simple', size: 'md', html,
    actions: [{ label: t('cancel'), kind: 'outline' }, {
      label: t('save'), icon: 'check', keepOpen: true, onClick: async () => {
        const q = s => h.body.querySelector(s), name = q('#eName').value.trim(), phone = q('#ePhone').value.trim();
        if (name.length < 2) { q('[data-msg]').textContent = t('nameRequired'); h.shake(); return false; }
        const ok = await act({ title: 'pinUserEdit', reload: false, run: () => API.updateProfile(u.id, { full_name: name, phone: phone || null }), ok: t('userUpdated') });
        if (ok) { h.close(true); await drawUsers(); if (u.id === state.profile.id) { state.profile = await API.profile(u.id); applyPermissions(); } }
        return false;
      }
    }]
  });
}
async function resetDataFlow() {
  const keys = RESET_ITEMS.filter(k => document.querySelector(`[data-reset="${k}"]`)?.checked);
  if (!keys.length) return UI.toast(t('resetPick'), 'warn');
  const word = t('resetWord');
  const h = UI.modal({
    tone: 'danger', icon: 'warning', title: t('resetQ'), sub: t('resetWarn', { list: keys.map(k => t('rs_' + k)).join(', ') }), size: 'sm',
    html: `<label class="confirm-word">${esc(t('resetType', { word }))}<input id="resetWordIn" autocomplete="off" autocapitalize="characters" spellcheck="false"></label><div class="form-message error" data-msg role="alert"></div>`,
    actions: [{ label: t('cancel'), kind: 'outline', value: false }, {
      label: t('resetBtn'), kind: 'danger', icon: 'trash', keepOpen: true, onClick: async hh => {
        if (hh.body.querySelector('#resetWordIn').value.trim().toUpperCase() !== word.toUpperCase()) { hh.body.querySelector('[data-msg]').textContent = t('resetWrong'); hh.shake(); return false; }
        hh.close(true); return false;
      }
    }]
  });
  if (await h.result !== true) return;
  const ok = await act({ title: 'pinResetData', message: 'pinResetDataText', run: async () => { for (const k of keys) await API.resetGroup(k); } });
  if (ok) { document.querySelectorAll('[data-reset]').forEach(i => i.checked = false); Object.values(SEL).forEach(x => x.clear()); syncSel(); UI.success(t('resetDone')); auditPage = 0; drawAudit(true); }
}
async function clearAudit() {
  if (!await UI.confirm({ tone: 'danger', icon: 'broom', title: t('clearAuditQ'), message: t('clearAuditText'), confirmText: t('clearAudit') })) return;
  if (await act({ title: 'pinDelete', message: 'pinDeleteText', reload: false, run: () => API.resetGroup('audit'), ok: t('auditCleared') })) { auditPage = 0; drawAudit(true); }
}
function auditLine(a) {
  const d = a.detail || {}; let what = '';
  switch (a.entity) {
    case 'livestock': what = [d.animal_code, d.animal_type && tn('type', d.animal_type)].filter(Boolean).join(' · '); break;
    case 'livestock_transactions': what = [tn('tx', d.transaction_type), d.reference, d.amount ? money(d.amount) : ''].filter(Boolean).join(' · '); break;
    case 'capital_transactions': what = [tn('cap', d.transaction_type), money(d.amount)].join(' · '); break;
    case 'livestock_valuations': what = `${money(d.old_value)} → ${money(d.new_value)}`; break;
    case 'app_settings': what = `${d.currency} · ${money(d.opening_capital)}`; break;
    case 'profiles': case 'users': what = d.email || d.full_name || ''; break;
    case 'audit_log': what = d.removed != null ? String(d.removed) : ''; break;
  }
  return { title: a.user_name || '—', sub: `${tn('audit', a.action)} · ${tn('ent', a.entity)}${what ? ' · ' + what : ''}`, icon: { INSERT: 'plus-circle', UPDATE: 'pencil-simple', DELETE: 'trash', CREATE_USER: 'user-plus', DELETE_USER: 'user-minus', RESET_PASSWORD: 'key', CLEAR_AUDIT: 'broom' }[a.action] || 'dot-outline', tone: a.action.includes('DELETE') ? 'neg' : a.action.includes('INSERT') || a.action === 'CREATE_USER' ? 'pos' : '' };
}
async function drawAudit(first) {
  const el = $('auditList'), more = $('auditMore'); if (!el) return;
  try {
    const rows = await API.audit(30, auditPage * 30, auditFilter); auditPage++;
    const html = rows.map(a => { const l = auditLine(a); return `<div class="audit-item"><i class="ph-bold ph-${l.icon} ${l.tone}"></i><div><b>${esc(l.title)}</b><small>${esc(l.sub)}</small></div><time>${esc(fmtDT(a.created_at))}</time></div>`; }).join('');
    if (first) el.innerHTML = html || `<div class="empty small"><i class="ph-bold ph-clock-counter-clockwise"></i><span>${esc(t('noAudit'))}</span></div>`; else el.insertAdjacentHTML('beforeend', html);
    more.hidden = rows.length < 30;
  } catch (e) { UI.toast(API.explain(e), 'err'); }
}
function openUserForm(u) {
  const creating = !u, me = u && u.id === state.profile.id, perms0 = u ? (u.role === 'admin' ? PRESETS.admin : (u.permissions || {})) : PRESETS.viewer;
  const presetSel = `<select id="uPreset">${['admin', 'manager', 'accountant', 'viewer', 'custom'].map(k => `<option value="${k}"${k === (u ? u.role : 'viewer') ? ' selected' : ''}>${esc(roleLabel(k))}</option>`).join('')}</select>`;
  const pwField = `${fld(t('password'), `<span class="field-wrap"><input id="uPass" type="text" autocomplete="off" value="${esc(UI.genPassword())}"><button type="button" class="eye gen" tabindex="-1" title="${esc(t('generate'))}"><i class="ph-bold ph-arrows-clockwise"></i></button></span>`)}${UI.pwMeterHTML()}`;
  const html = `<form class="dialog-form" novalidate>${creating ? `<div class="grid2">${fld(t('fullName'), '<input id="uName" maxlength="60" autocomplete="off">')}${fld(t('phone'), '<input id="uPhone" type="tel" maxlength="30" autocomplete="off">')}</div>${fld(t('email'), '<input id="uEmail" type="email" autocomplete="off" maxlength="120">')}${pwField}` : `<div class="user-head">${avA(u,'avatar')}<div><b>${esc(u.full_name)}</b><small>${esc(u.email)}</small></div></div>`}
  ${fld(t('role'), presetSel)}<div class="hint">${esc(t('roleHint'))}</div><div id="uMatrix">${matrixHTML(perms0, true)}</div><div class="form-message error" data-msg role="alert"></div></form>`;
  const h = UI.modal({
    title: creating ? t('addUser') : t('editAccess'), sub: creating ? t('addUserText') : u.full_name, icon: creating ? 'user-plus' : 'sliders-horizontal', size: 'lg', html,
    actions: [{ label: t('cancel'), kind: 'outline' }, {
      label: creating ? t('createUser') : t('save'), icon: 'check', keepOpen: true, onClick: async () => {
        const q = s => h.body.querySelector(s), msg = q('[data-msg]'), role = q('#uPreset').value, perms = role === 'admin' ? PRESETS.admin : readMatrix(h.body);
        if (creating) {
          const name = q('#uName').value.trim(), email = q('#uEmail').value.trim(), pw = q('#uPass').value;
          if (name.length < 2) { msg.textContent = t('nameRequired'); h.shake(); return false; } if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = t('errEmail'); h.shake(); return false; } if (!UI.pwScore(pw).ok) { msg.textContent = t('pwRules'); h.shake(); return false; }
          let res = null; const ok = await act({ title: 'pinCreateUser', reload: false, run: async () => { res = await API.callFn({ action: 'create_user', email, password: pw, full_name: name, phone: q('#uPhone').value.trim(), role, permissions: perms }); } });
          if (ok) { h.close(true); showCredentials(email, pw); if (settingsTab === 'management') drawUsers(); }
        } else {
          const ok = await act({ title: 'pinAccess', reload: false, run: () => API.updateProfile(u.id, { role, permissions: perms }), ok: t('accessSaved') });
          if (ok) { h.close(true); if (u.id === state.profile.id) { state.profile = await API.profile(u.id); applyPermissions(); } renderSettings(); }
        }
        return false;
      }
    }]
  });
  const q = s => h.body.querySelector(s), box = q('#uMatrix');
  const sync = () => { q('#uPreset').value = q('#uPreset').dataset.lock === '1' ? 'admin' : presetOf(readMatrix(box)); };
  wireMatrix(box, () => { const k = presetOf(readMatrix(box)); q('#uPreset').value = k === 'admin' && me ? 'admin' : k; });
  q('#uPreset').addEventListener('change', e => { const k = e.target.value; if (k !== 'custom') { box.innerHTML = matrixHTML(PRESETS[k], true); } });
  if (me) { q('#uPreset').disabled = true; box.querySelectorAll('input').forEach(i => i.disabled = true); }
  if (creating) { UI.pwMeter(q('#uPass'), h.body.querySelector('.pw-meter')); q('.gen').addEventListener('click', () => { q('#uPass').value = UI.genPassword(); q('#uPass').dispatchEvent(new Event('input')); }); }
}
function showCredentials(email, pw) {
  const row = (l, v) => `<div class="cred"><div><small>${esc(l)}</small><b>${esc(v)}</b></div><button class="icon-sm" type="button" data-copy="${esc(v)}" aria-label="${esc(t('copy'))}"><i class="ph-bold ph-copy"></i></button></div>`;
  const h = UI.modal({ title: t('userReady'), sub: t('userReadyText'), icon: 'check-circle', tone: 'success', size: 'sm', html: row(t('email'), email) + row(t('password'), pw) + `<div class="hint">${esc(t('firstLoginHint'))}</div>`, actions: [{ label: t('done') }] });
  h.body.addEventListener('click', async e => { const b = e.target.closest('[data-copy]'); if (!b) return; try { await navigator.clipboard.writeText(b.dataset.copy); UI.toast(t('copied')); } catch (er) { UI.toast(t('copyFail'), 'warn'); } });
}
function openResetPassword(u) {
  const html = `<form class="dialog-form" novalidate>${fld(t('newPassword'), `<span class="field-wrap"><input id="rPass" type="text" autocomplete="off" value="${esc(UI.genPassword())}"><button type="button" class="eye gen" tabindex="-1"><i class="ph-bold ph-arrows-clockwise"></i></button></span>`)}${UI.pwMeterHTML()}<div class="form-message error" data-msg role="alert"></div></form>`;
  const h = UI.modal({
    title: t('resetPassword'), sub: u.email, icon: 'key', size: 'sm', html, actions: [{ label: t('cancel'), kind: 'outline' }, {
      label: t('save'), keepOpen: true, onClick: async () => {
        const pw = h.body.querySelector('#rPass').value; if (!UI.pwScore(pw).ok) { h.body.querySelector('[data-msg]').textContent = t('pwRules'); return false; }
        const ok = await act({ title: 'pinPassword', reload: false, run: () => API.callFn({ action: 'set_password', id: u.id, password: pw }) });
        if (ok) { h.close(true); showCredentials(u.email, pw); } return false;
      }
    }]
  });
  const i = h.body.querySelector('#rPass'); UI.pwMeter(i, h.body.querySelector('.pw-meter'));
  h.body.querySelector('.gen').onclick = () => { i.value = UI.genPassword(); i.dispatchEvent(new Event('input')); };
}
async function userAction(kind, id, target) {
  const u = usersCache.find(x => x.id === id); if (!u) return;
  if (kind === 'edit') return openEditUser(u);
  if (kind === 'access') return openUserForm(u);
  if (kind === 'pw') return openResetPassword(u);
  if (kind === 'pin') { if (await UI.confirm({ title: t('resetPin'), message: t('resetPinQ', { name: u.full_name || u.email }), icon: 'password' })) await act({ title: 'pinAccess', reload: false, run: () => API.resetPin(u.id), ok: t('pinReset') }); return; }
  if (kind === 'del') { if (await UI.confirm({ tone: 'danger', icon: 'user-minus', title: t('deleteUserQ', { name: u.full_name || u.email }), message: t('deleteUserText'), confirmText: t('delete') })) { if (await act({ title: 'pinAccess', reload: false, run: () => API.callFn({ action: 'delete_user', id: u.id }), ok: t('userDeleted') })) drawUsers(); } return; }
  if (kind === 'active') {
    const on = target.checked; target.checked = !on;
    if (await act({ title: 'pinAccess', reload: false, run: () => API.updateProfile(u.id, { active: on }), ok: on ? t('userEnabled') : t('userDisabled') })) drawUsers();
  }
}
function tabData(b) {
  b.innerHTML = `<div class="settings-grid one"><section class="panel"><div class="panel-head"><div><h2>${esc(t('dataTools'))}</h2><p>${esc(t('dataText'))}</p></div></div>
  <div class="export-grid"><button class="outline big" id="csvBtn" type="button"><i class="ph-bold ph-file-csv"></i><span>${esc(t('downloadCsv'))}</span></button><button class="outline big" id="pdfBtn" type="button"><i class="ph-bold ph-file-pdf"></i><span>${esc(t('downloadPdf'))}</span></button><button class="outline big" id="jsonBtn" type="button"><i class="ph-bold ph-file-code"></i><span>${esc(t('exportJson'))}</span></button>${can('data', 'add') && isAdmin() ? `<label class="outline big file-label"><i class="ph-bold ph-upload-simple"></i><span>${esc(t('importJson'))}</span><input id="importJson" type="file" accept="application/json"></label>` : ''}</div>
  <div class="data-stats"><div><b>${state.animals.length}</b><span>${esc(t('animals'))}</span></div><div><b>${state.transactions.length}</b><span>${esc(t('transactions'))}</span></div><div><b>${state.capital.length}</b><span>${esc(t('capitalRecords'))}</span></div></div></section></div>`;
  $('csvBtn').onclick = exportCSV; $('pdfBtn').onclick = openPdfDialog; $('jsonBtn').onclick = exportJSON;
  const im = $('importJson'); if (im) im.onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importJSONFile(f); };
}
function tabLogout(b) {
  b.innerHTML = `<div class="settings-grid one"><section class="panel danger-panel logout-panel"><div class="logout-art"><i class="ph-bold ph-sign-out"></i></div><h2>${esc(t('logout'))}</h2><p>${esc(t('logoutText'))}</p><div class="logout-who">${avA(state.profile,'avatar')}<div><b>${esc(state.profile.full_name)}</b><small>${esc(state.profile.email)}</small></div></div><button class="danger-solid wide-btn" id="logoutBtn" type="button"><i class="ph-bold ph-sign-out"></i><span>${esc(t('logout'))}</span></button></section></div>`;
  $('logoutBtn').onclick = doLogout;
}
async function doLogout() {
  if (!await UI.confirm({ title: t('logoutQ'), message: t('logoutQText'), icon: 'sign-out', confirmText: t('logout') })) return;
  UI.busy(true, t('signingOut')); stopIdle(); appLive = false;
  await API.signOut(); sessionStorage.clear(); resetState(); UI.busy(false); UI.closeAll(); UI.toast(t('signedOut'), 'info'); viewLogin();
}
function resetState() { Object.assign(state, { animals: [], transactions: [], capital: [], profile: null, openingCapital: 0 }); usersCache = []; Object.values(SEL).forEach(x => x.clear()); userSel.clear(); $('bulkBar').hidden = true; }

/* =============== auth screens =============== */
let authRerender = null;
function showAuth(html, rerender) {
  $('app').hidden = true; const a = $('auth'); a.hidden = false; authRerender = rerender || null;
  a.innerHTML = `<div class="auth-bg"><i class="blob b1"></i><i class="blob b2"></i><i class="blob b3"></i><svg class="hills" viewBox="0 0 1440 220" preserveAspectRatio="none"><path class="h1" d="M0 120 C240 40 420 190 720 110 C1000 40 1200 150 1440 90 V220 H0Z"/><path class="h2" d="M0 160 C260 100 520 200 800 150 C1080 100 1240 190 1440 140 V220 H0Z"/></svg><i class="ph-fill ph-cow float f1"></i><i class="ph-fill ph-grains float f2"></i><i class="ph-fill ph-coins float f3"></i><i class="ph-fill ph-chart-line-up float f4"></i></div>
  <div class="auth-tools"><button type="button" class="icon-btn" data-auth="lang"><span>${state.lang === 'so' ? 'SO' : 'EN'}</span></button><button type="button" class="icon-btn" data-auth="theme"><i class="ph-bold ph-${state.dark ? 'sun' : 'moon'}"></i></button></div>${html}`;
  applyI18n(a); UI.hideSplash();
}
$('auth').addEventListener('click', e => {
  const b = e.target.closest('[data-auth]'); if (!b) return;
  if (b.dataset.auth === 'lang') changeLang(state.lang === 'so' ? 'en' : 'so'); else { setDark(!state.dark); authRerender && authRerender(); }
});
const eyeBtn = '<button type="button" class="eye" tabindex="-1" aria-label="show"><i class="ph-bold ph-eye"></i></button>';
async function viewLogin() {
  let setup = false; try { setup = await API.needsSetup(); } catch (e) { }
  const draw = () => setup ? drawSetup() : drawLogin();
  draw();
}
function drawLogin() {
  showAuth(`<div class="auth-card pop"><div class="auth-logo"><img src="assets/icons/icon.svg" alt="" width="64" height="64"></div><h1>${esc(t('appName'))}</h1><p class="auth-sub">${esc(t('loginSubtitle'))}</p>
  <form id="loginForm" novalidate><label class="field"><i class="ph-bold ph-envelope-simple"></i><input id="lEmail" type="email" autocomplete="username" inputmode="email" placeholder="${esc(t('email'))}" value="${esc(localStorage.getItem('lastEmail') || '')}"></label>
  <label class="field"><i class="ph-bold ph-lock-simple"></i><input id="lPass" type="password" autocomplete="current-password" placeholder="${esc(t('password'))}">${eyeBtn}</label>
  <div id="lErr" class="form-message error" role="alert"></div><button class="primary wide" type="submit"><i class="ph-bold ph-sign-in"></i><span>${esc(t('signIn'))}</span></button></form><p class="auth-note"><i class="ph-bold ph-shield-check"></i> ${esc(t('loginNote'))}</p></div>`, drawLogin);
  document.querySelectorAll('#auth .eye').forEach(UI.pwToggle);
  let fails = 0, until = 0;
  $('loginForm').onsubmit = async e => {
    e.preventDefault(); const err = $('lErr'), email = $('lEmail').value.trim(), pw = $('lPass').value, btn = e.target.querySelector('button.primary');
    if (Date.now() < until) { err.textContent = t('tooMany', { s: Math.ceil((until - Date.now()) / 1000) }); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = t('errEmail'); return; } if (!pw) { err.textContent = t('enterPassword'); return; } err.textContent = '';
    try { await UI.withBusy(btn, () => API.signIn(email, pw)); localStorage.setItem('lastEmail', email); fails = 0; await afterLogin(); }
    catch (ex) { fails++; if (fails >= 5) { until = Date.now() + 30000; fails = 0; } err.textContent = API.explain(ex); $('lPass').value = ''; const c = document.querySelector('.auth-card'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); }
  };
}
function drawSetup() {
  showAuth(`<div class="auth-card pop"><div class="auth-logo"><img src="assets/icons/icon.svg" alt="" width="64" height="64"></div><h1>${esc(t('setupTitle'))}</h1><p class="auth-sub">${esc(t('setupText'))}</p>
  <form id="setupForm" novalidate><label class="field"><i class="ph-bold ph-user"></i><input id="sName" maxlength="60" autocomplete="name" placeholder="${esc(t('fullName'))}"></label>
  <label class="field"><i class="ph-bold ph-envelope-simple"></i><input id="sEmail" type="email" autocomplete="username" placeholder="${esc(t('email'))}"></label>
  <label class="field"><i class="ph-bold ph-lock-simple"></i><input id="sPass" type="password" autocomplete="new-password" placeholder="${esc(t('password'))}">${eyeBtn}</label>${UI.pwMeterHTML()}
  <label class="field"><i class="ph-bold ph-lock-simple"></i><input id="sPass2" type="password" autocomplete="new-password" placeholder="${esc(t('confirmPassword'))}"></label>
  <div id="sErr" class="form-message error" role="alert"></div><button class="primary wide" type="submit"><i class="ph-bold ph-rocket-launch"></i><span>${esc(t('createAdmin'))}</span></button></form></div>`, drawSetup);
  document.querySelectorAll('#auth .eye').forEach(UI.pwToggle); UI.pwMeter($('sPass'), document.querySelector('#auth .pw-meter'));
  $('setupForm').onsubmit = async e => {
    e.preventDefault(); const err = $('sErr'), name = $('sName').value.trim(), email = $('sEmail').value.trim(), pw = $('sPass').value, btn = e.target.querySelector('button.primary');
    if (name.length < 2) { err.textContent = t('nameRequired'); return; } if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = t('errEmail'); return; } if (!UI.pwScore(pw).ok) { err.textContent = t('pwRules'); return; } if (pw !== $('sPass2').value) { err.textContent = t('pwMismatch'); return; } err.textContent = '';
    try { await UI.withBusy(btn, async () => { await API.callFn({ action: 'bootstrap', email, password: pw, full_name: name }); await API.signIn(email, pw); }); localStorage.setItem('lastEmail', email); await afterLogin(); }
    catch (ex) { err.textContent = API.explain(ex); }
  };
}
function viewDisabled() {
  showAuth(`<div class="auth-card pop center"><div class="auth-logo warn"><i class="ph-bold ph-prohibit"></i></div><h1>${esc(t('accountDisabled'))}</h1><p class="auth-sub">${esc(t('accountDisabledText'))}</p><button class="outline wide" id="dOut" type="button">${esc(t('logout'))}</button></div>`, viewDisabled);
  $('dOut').onclick = async () => { await API.signOut(); resetState(); viewLogin(); };
}
function viewPin(mode) {
  const p = state.profile, create = mode === 'create';
  showAuth(`<div class="auth-card pop pin-card center">${avA(p,'avatar-lg')}<h1>${esc(t(create ? 'pinCreateTitle' : 'pinVerifyTitle'))}</h1><p class="auth-sub">${esc(t(create ? 'pinCreateText' : 'pinVerifyText', { name: p.full_name }))}</p><div id="pinRoot"></div><button class="text-btn" id="switchAcct" type="button">${esc(t('useAnother'))}</button></div>`, () => viewPin(mode));
  UI.pinFlow($('pinRoot'), {
    steps: create ? ['new', 'confirm'] : ['cur'], submit: v => create ? API.setPin(v.new) : API.verifyPin(v.cur),
    onDone: () => { sessionStorage.setItem('pinOK', p.id); enterApp(); }
  });
  $('switchAcct').onclick = async () => { await API.signOut(); sessionStorage.clear(); resetState(); viewLogin(); };
}
async function afterLogin() {
  const s = await API.getSession(); if (!s) return viewLogin();
  UI.showSplash(t('loadingProfile'));
  try { state.profile = await API.profile(s.user.id); } catch (e) { UI.toast(API.explain(e), 'err'); await API.signOut(); return viewLogin(); }
  if (!state.profile.active) return viewDisabled();
  const saved = getSavedLang(); if (saved && saved !== state.profile.language) API.setLanguage(saved).catch(() => { }); else if (!saved) { state.lang = state.profile.language; setLangCode(state.lang); }
  applyLang();
  const st = await API.pinStatus();
  if (st.has_pin && st.unlocked && sessionStorage.getItem('pinOK') === state.profile.id) return enterApp();
  viewPin(st.has_pin ? 'verify' : 'create');
}
async function enterApp() {
  UI.showSplash(t('loadingData'));
  try { await reload(); }
  catch (e) {
    if (e.message === 'locked') return;
    showAuth(`<div class="auth-card pop center"><div class="auth-logo warn"><i class="ph-bold ph-wifi-slash"></i></div><h1>${esc(t('loadFailed'))}</h1><p class="auth-sub">${esc(API.explain(e))}</p><button class="primary wide" id="retry" type="button">${esc(t('retry'))}</button><button class="text-btn" id="rOut" type="button">${esc(t('logout'))}</button></div>`, null);
    $('retry').onclick = enterApp; $('rOut').onclick = async () => { await API.signOut(); resetState(); viewLogin(); }; return;
  }
  $('auth').hidden = true; $('auth').innerHTML = ''; $('app').hidden = false; authRerender = null;
  applyPermissions(); applyLang(); render(); go('dashboard'); appLive = true; startIdle(); UI.hideSplash();
}

/* =============== idle lock =============== */
const idleMs = () => (+localStorage.getItem('autolock') || 10) * 60000;
let idleBound = false;
function startIdle() {
  lastActive = Date.now(); clearInterval(idleTimer);
  if (!idleBound) { idleBound = true; ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(ev => addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true })); document.addEventListener('visibilitychange', () => { if (!document.hidden) idleTick(); }); }
  idleTimer = setInterval(idleTick, 15000);
}
function stopIdle() { clearInterval(idleTimer); }
async function idleTick() {
  if (!appLive) return;
  if (Date.now() - lastActive > idleMs()) return lockApp();
  if (Date.now() - lastTouch > 60000 && Date.now() - lastActive < 90000) { lastTouch = Date.now(); const ok = await API.touch().catch(() => null); if (ok === false) lockApp(); }
}
function lockApp() {
  if (!state.profile) return; appLive = false; stopIdle(); sessionStorage.removeItem('pinOK');
  UI.closeAll(); API.lock().catch(() => { });
  Object.assign(state, { animals: [], transactions: [], capital: [] }); usersCache = [];
  viewPin('verify');
}

/* =============== wiring & boot =============== */
function wireEvents() {
  document.querySelectorAll('.nav-item').forEach(b => b.onclick = () => go(b.dataset.page));
  document.querySelectorAll('[data-page-link]').forEach(b => b.onclick = () => go(b.dataset.pageLink));
  $('addAnimalBtn').onclick = openAddAnimals; $('addAnimalBtn2').onclick = openAddAnimals; $('birthBtn').onclick = openBirth;
  $('langBtn').onclick = () => changeLang(state.lang === 'so' ? 'en' : 'so'); $('themeBtn').onclick = () => setDark(!state.dark);
  $('avatarBtn').onclick = () => { settingsTab = 'profile'; go('settings'); };
  $('reportPdfBtn').onclick = openPdfDialog;
  ['animalSearch'].forEach(id => $(id).addEventListener('input', renderAnimals)); ['placeFilter', 'statusFilter'].forEach(id => $(id).addEventListener('change', renderAnimals)); $('txTypeFilter').addEventListener('change', renderTx);
  $('settingsTabs').addEventListener('click', e => { const b = e.target.closest('[data-stab]'); if (b) { settingsTab = b.dataset.stab; renderSettings(); } });
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-act]');
    if (a) { const { act: ac, kind, id } = a.dataset; if (kind === 'animal') ac === 'edit' ? openEditAnimal(id) : deleteAnimal(id); else if (kind === 'cap') deleteCap(id); else ac === 'edit' ? openEditTx(id) : deleteTx(id); return; }
    const u = e.target.closest('button[data-uact]'); if (u) { userAction(u.dataset.uact, u.dataset.id, u); return; }
    if (e.target.closest('.sel-col')) return;
    const row = e.target.closest('#animalsTable tr[data-id], #recentAnimals .mini-item[data-id]'); if (row) openProfile(row.dataset.id);
  });
  document.addEventListener('change', e => {
    const c = e.target.closest('input[data-uact=active]'); if (c) { userAction('active', c.dataset.id, c); return; }
    const r = e.target.closest('input[data-sel]'); if (r) { SEL[r.dataset.sel][r.checked ? 'add' : 'delete'](r.value); syncSel(); return; }
    const a = e.target.closest('input[data-selall]'); if (a) { const k = a.dataset.selall; $(SELCFG[k].body).querySelectorAll('input[data-sel]').forEach(b => SEL[k][a.checked ? 'add' : 'delete'](b.value)); syncSel(); }
  });
  $('bulkClear').onclick = () => { const k = PAGE_KIND[currentPage]; if (k) { SEL[k].clear(); syncSel(); } };
  $('bulkDelete').onclick = () => { const k = PAGE_KIND[currentPage]; if (k) bulkDelete(k); };
  wireForms();
}
async function boot() {
  state.dark = localStorage.getItem('dark') === '1'; state.lang = getSavedLang() || 'en'; setLangCode(state.lang);
  applyTheme(); applyLang(); wireEvents();
  API.sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && state.profile && appLive) { appLive = false; stopIdle(); resetState(); UI.closeAll(); viewLogin(); } });
  try { const s = await API.getSession(); if (s) await afterLogin(); else await viewLogin(); }
  catch (e) { console.error(e); await viewLogin(); }
}
window.addEventListener('DOMContentLoaded', () => setTimeout(boot, 350));

/* =============== profile photo: pick, crop (drag + zoom + rotate), upload =============== */
async function afterPhotoChange(okMsg) { state.profile = await API.profile(state.profile.id); applyPermissions(); if (currentPage === 'settings') renderSettings(); UI.toast(okMsg); }
async function removePhoto() {
  if (!await UI.confirm({ title: t('removePhoto'), message: t('removePhotoQ'), icon: 'trash', tone: 'danger', confirmText: t('delete') })) return;
  const old = state.profile.avatar_path;
  const ok = await act({ title: 'pinProfile', reload: false, run: async () => { await API.setAvatar(null); await API.removeAvatarFile(old); } });
  if (ok) await afterPhotoChange(t('photoRemoved'));
}
function openCropper(file) {
  if (!/^image\//.test(file.type) || file.size > 15 * 1024 * 1024) { UI.toast(t('imgBad'), 'err'); return; }
  const url = URL.createObjectURL(file), img = new Image();
  img.onerror = () => { URL.revokeObjectURL(url); UI.toast(t('imgBad'), 'err'); };
  img.onload = () => {
    const S = 280; let z = 1, ox = 0, oy = 0, rot = 0;
    const html = `<div class="crop-stage" id="cropStage"><canvas id="cropCv" width="${S}" height="${S}"></canvas><div class="crop-ring"></div></div>
      <div class="crop-ctl"><i class="ph-bold ph-image"></i><input id="cropZoom" type="range" min="1" max="4" step="0.01" value="1" aria-label="${esc(t('zoom'))}"><i class="ph-bold ph-image" style="font-size:24px"></i><button type="button" class="icon-sm" id="cropRot" aria-label="${esc(t('rotate'))}"><i class="ph-bold ph-arrow-clockwise"></i></button></div><p class="hint center-t">${esc(t('cropHint'))}</p>`;
    const h = UI.modal({
      title: t('cropTitle'), sub: t('cropText'), icon: 'crop', size: 'sm', html, onClose: () => URL.revokeObjectURL(url),
      actions: [{ label: t('cancel'), kind: 'outline' }, {
        label: t('usePhoto'), icon: 'check', keepOpen: true, onClick: async () => {
          const out = document.createElement('canvas'); out.width = out.height = 400; paint(out.getContext('2d'), 400 / S);
          const blob = await new Promise(r => out.toBlob(r, 'image/jpeg', 0.88)); if (!blob) { UI.toast(t('imgBad'), 'err'); return false; }
          const old = state.profile.avatar_path;
          const ok = await act({ title: 'pinProfile', reload: false, run: async () => { const path = await API.uploadAvatar(state.profile.id, blob); try { await API.setAvatar(path); } catch (e) { await API.removeAvatarFile(path); throw e; } await API.removeAvatarFile(old); } });
          if (ok) { h.close(true); await afterPhotoChange(t('photoSaved')); } return false;
        }
      }]
    });
    const cv = h.body.querySelector('#cropCv'), ctx = cv.getContext('2d'), stage = h.body.querySelector('#cropStage');
    const dims = () => { const w = rot % 2 ? img.naturalHeight : img.naturalWidth, hh = rot % 2 ? img.naturalWidth : img.naturalHeight, base = Math.max(S / w, S / hh); return { w, h: hh, base }; };
    const clamp = () => { const d = dims(), hx = Math.max(0, (d.w * d.base * z - S) / 2), hy = Math.max(0, (d.h * d.base * z - S) / 2); ox = Math.min(hx, Math.max(-hx, ox)); oy = Math.min(hy, Math.max(-hy, oy)); };
    function paint(c, k) {
      const d = dims(); c.fillStyle = '#fff'; c.fillRect(0, 0, S * k, S * k); c.save();
      c.translate((S / 2 + ox) * k, (S / 2 + oy) * k); c.rotate(rot * Math.PI / 2); const sc = d.base * z * k; c.scale(sc, sc);
      c.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2); c.restore();
    }
    const draw = () => { clamp(); ctx.clearRect(0, 0, S, S); paint(ctx, 1); };
    let drag = null;
    stage.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, ox, oy }; stage.setPointerCapture(e.pointerId); stage.classList.add('grab'); });
    stage.addEventListener('pointermove', e => { if (!drag) return; ox = drag.ox + (e.clientX - drag.x); oy = drag.oy + (e.clientY - drag.y); draw(); });
    const end = () => { drag = null; stage.classList.remove('grab'); }; stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
    stage.addEventListener('wheel', e => { e.preventDefault(); z = Math.min(4, Math.max(1, z - e.deltaY * 0.002)); h.body.querySelector('#cropZoom').value = z; draw(); }, { passive: false });
    h.body.querySelector('#cropZoom').addEventListener('input', e => { z = +e.target.value; draw(); });
    h.body.querySelector('#cropRot').addEventListener('click', () => { rot = (rot + 1) % 4; ox = oy = 0; draw(); });
    draw();
  };
  img.src = url;
}
