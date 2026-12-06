/* UI toolkit: splash/loader, modern popups, toasts, PIN pad, motion helpers. No dependencies. */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reduceMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const UI = {};

/* ---------- splash + busy overlay ---------- */
UI.splashText = txt => { const e = $('splashText'); if (e && txt) e.textContent = txt; };
UI.hideSplash = async () => {
  const s = $('splash'); if (!s || s.classList.contains('out')) return;
  s.classList.add('out'); await sleep(reduceMotion() ? 0 : 520); s.hidden = true;
};
UI.showSplash = txt => { const s = $('splash'); s.hidden = false; s.classList.remove('out'); UI.splashText(txt); };
let busyCount = 0;
UI.busy = (on, text) => {
  busyCount = Math.max(0, busyCount + (on ? 1 : -1));
  const b = $('busy'); if (!b) return;
  if (on && text) $('busyText').textContent = text;
  b.hidden = busyCount === 0;
  if (busyCount === 0) $('busyText').textContent = '';
};
UI.btnBusy = (btn, on) => {
  if (!btn) return;
  if (on) { btn.dataset.html = btn.innerHTML; btn.disabled = true; btn.classList.add('is-busy'); btn.innerHTML = '<span class="spinner"></span>'; }
  else if (btn.dataset.html !== undefined) { btn.innerHTML = btn.dataset.html; delete btn.dataset.html; btn.disabled = false; btn.classList.remove('is-busy'); }
};
UI.withBusy = async (btn, fn) => { UI.btnBusy(btn, true); try { return await fn(); } finally { UI.btnBusy(btn, false); } };

/* ---------- toasts ---------- */
UI.toast = (msg, type = 'ok', ms = 3200) => {
  let box = document.querySelector('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; $('layer').appendChild(box); }
  const icon = { ok: 'check-circle', err: 'warning-circle', warn: 'warning', info: 'info' }[type] || 'info';
  const el = document.createElement('div');
  el.className = `toast-item ${type}`; el.setAttribute('role', type === 'err' ? 'alert' : 'status');
  el.style.setProperty('--ms', ms + 'ms');
  el.innerHTML = `<i class="ph-fill ph-${icon}"></i><span>${esc(msg)}</span><b class="toast-bar"></b>`;
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  const kill = () => { el.classList.add('leaving'); setTimeout(() => el.remove(), 260); };
  el.addEventListener('click', kill); setTimeout(kill, ms);
};

/* ---------- modal ---------- */
const modalStack = [];
UI.modal = (o = {}) => {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  const id = 'm' + Math.random().toString(36).slice(2, 8);
  wrap.innerHTML = `<div class="modal-backdrop"></div>
  <div class="modal ${o.size || ''} ${o.tone || ''}" role="dialog" aria-modal="true" aria-labelledby="${id}t" tabindex="-1">
    <div class="modal-head">
      ${o.icon ? `<div class="modal-icon ${o.tone || ''}"><i class="ph-bold ph-${o.icon}"></i></div>` : ''}
      <div class="modal-titles"><h2 id="${id}t">${esc(o.title || '')}</h2>${o.sub ? `<p>${esc(o.sub)}</p>` : ''}</div>
      ${o.closable === false ? '' : `<button class="close" type="button" data-x aria-label="${esc(t('close'))}"><i class="ph-bold ph-x"></i></button>`}
    </div>
    <div class="modal-body"></div>
    ${o.actions && o.actions.length ? '<div class="modal-actions"></div>' : ''}
  </div>`;
  const box = wrap.querySelector('.modal'), body = wrap.querySelector('.modal-body');
  if (o.html != null) body.innerHTML = o.html; else if (o.node) body.appendChild(o.node);
  let resolve; const result = new Promise(r => resolve = r);
  let closed = false;
  const h = { el: wrap, box, body, result, closable: o.closable !== false };
  h.close = async (v) => {
    if (closed) return; closed = true;
    const i = modalStack.indexOf(h); if (i >= 0) modalStack.splice(i, 1);
    if (o.onClose) try { o.onClose(v); } catch (e) { }
    wrap.classList.add('leaving');
    if (!modalStack.length) document.body.classList.remove('modal-open');
    await sleep(reduceMotion() ? 0 : 230); wrap.remove(); resolve(v);
  };
  h.shake = () => { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); };
  if (o.actions) {
    const bar = wrap.querySelector('.modal-actions');
    o.actions.forEach(a => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = a.kind === 'danger' ? 'danger-solid' : a.kind === 'outline' ? 'outline' : 'primary';
      b.innerHTML = (a.icon ? `<i class="ph-bold ph-${a.icon}"></i>` : '') + `<span>${esc(a.label)}</span>`;
      b.addEventListener('click', async () => {
        if (a.onClick) { const r = await a.onClick(h, b); if (r === false) return; if (a.keepOpen) return; }
        if (!a.keepOpen) h.close(a.value);
      });
      if (a.id) b.id = a.id; bar.appendChild(b);
    });
  }
  wrap.addEventListener('pointerdown', e => {
    if (e.target.closest('[data-x]')) { h.close(undefined); return; }
    if (h.closable && e.target.classList.contains('modal-backdrop')) h.close(undefined);
  });
  $('layer').appendChild(wrap); modalStack.push(h); document.body.classList.add('modal-open');
  if (o.onOpen) o.onOpen(h);
  setTimeout(() => { const f = box.querySelector('[autofocus],input:not([type=hidden]):not([readonly]),select'); (f || box).focus({ preventScroll: true }); }, 60);
  return h;
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && modalStack.length) { const m = modalStack[modalStack.length - 1]; if (m.closable) m.close(undefined); }
});

UI.closeAll = () => [...modalStack].forEach(m => m.close());
UI.confirm = (o = {}) => UI.modal({
  title: o.title, sub: o.message, icon: o.icon || (o.tone === 'danger' ? 'warning' : 'question'), tone: o.tone || 'info', size: 'sm',
  actions: [
    { label: o.cancelText || t('cancel'), kind: 'outline', value: false },
    { label: o.confirmText || t('confirm'), kind: o.tone === 'danger' ? 'danger' : 'primary', value: true }
  ]
}).result.then(v => v === true);
UI.alert = (o = {}) => UI.modal({
  title: o.title, sub: o.message, icon: o.icon || 'info', tone: o.tone || 'info', size: 'sm',
  actions: [{ label: o.okText || t('ok'), value: true }]
}).result;
UI.success = (title, message, ms = 1900) => {
  const h = UI.modal({
    size: 'sm', tone: 'success', closable: true,
    html: `<div class="success-pop"><svg viewBox="0 0 52 52" class="check"><circle cx="26" cy="26" r="23" class="check-c"/><path d="M15 27l8 8 14-17" class="check-p"/></svg><h2>${esc(title)}</h2>${message ? `<p>${esc(message)}</p>` : ''}</div>`
  });
  setTimeout(() => h.close(true), ms); return h.result;
};

/* ---------- PIN pad + flow ---------- */
UI.pinError = (r = {}) => {
  switch (r.error) {
    case 'wrong': return t('pinWrong', { n: r.remaining });
    case 'locked': return t('pinLocked', { s: r.locked_seconds });
    case 'weak': return t('pinWeak');
    case 'format': return t('pinFormat');
    case 'no_pin': return t('pinNone');
    case 'inactive': return t('accountDisabledText');
    case 'mismatch': return t('pinMismatch');
    default: return t('errGeneric');
  }
};
UI.pinPad = (root, onComplete) => {
  root.classList.add('pinpad');
  root.innerHTML = `<div class="pin-dots" aria-hidden="true">${'<i></i>'.repeat(6)}</div><div class="pin-error" role="alert"></div>
  <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-k="${n}">${n}</button>`).join('')}<span></span><button type="button" data-k="0">0</button><button type="button" data-k="back" aria-label="${esc(t('delete'))}"><i class="ph-bold ph-backspace"></i></button></div>`;
  const dots = [...root.querySelectorAll('.pin-dots i')], errEl = root.querySelector('.pin-error');
  let v = '', busy = false, dead = false;
  const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i < v.length));
  const press = async k => {
    if (busy || dead) return;
    if (k === 'back') v = v.slice(0, -1); else if (v.length < 6) v += k;
    errEl.textContent = ''; paint();
    if (v.length === 6) { busy = true; root.classList.add('busy'); try { await onComplete(v); } finally { busy = false; root.classList.remove('busy'); } }
  };
  root.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); });
  const key = e => {
    if (!root.isConnected) { document.removeEventListener('keydown', key); dead = true; return; }
    if (root.getClientRects().length === 0) return;               // pad is hidden: never touch the keyboard
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target;
    if (el && el.closest && el.closest('input,textarea,select,[contenteditable="true"]')) return;   // user is typing in a field
    if (/^\d$/.test(e.key)) { press(e.key); e.preventDefault(); }
    else if (e.key === 'Backspace') { press('back'); e.preventDefault(); }
  };
  document.addEventListener('keydown', key);
  return {
    reset() { v = ''; paint(); },
    error(msg) { errEl.textContent = msg || ''; const d = root.querySelector('.pin-dots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake'); },
    get value() { return v; }
  };
};
/* steps: any of 'cur' (current PIN), 'new', 'confirm'. submit(values) -> {ok, error,...}. */
UI.pinFlow = (root, o) => {
  const steps = o.steps, vals = {}; let i = 0;
  const label = document.createElement('div'); label.className = 'pin-label';
  const padBox = document.createElement('div');
  root.innerHTML = ''; root.append(label, padBox);
  const texts = { cur: o.curLabel || t('pinEnter'), new: t('pinNew'), confirm: t('pinConfirm') };
  const show = () => { label.textContent = texts[steps[i]]; };
  const pad = UI.pinPad(padBox, async pin => {
    const s = steps[i]; vals[s] = pin;
    if (s === 'confirm' && vals.confirm !== vals.new) { pad.error(UI.pinError({ error: 'mismatch' })); i = steps.indexOf('new'); show(); pad.reset(); return; }
    if (i < steps.length - 1) { i++; show(); pad.reset(); return; }
    const r = await o.submit({ ...vals });
    if (r && r.ok) { if (o.onDone) o.onDone(vals); return; }
    pad.error(UI.pinError(r || {}));
    if (r && (r.error === 'weak' || r.error === 'format')) i = steps.indexOf('new');
    else i = 0;
    show(); pad.reset();
  });
  show(); return pad;
};
/* modal PIN prompt used before every change. Resolves true when the PIN is accepted. */
UI.pinPrompt = (o = {}) => {
  const root = document.createElement('div');
  let ok = false;
  const h = UI.modal({
    title: o.title || t('pinTitle'), sub: o.message || t('pinPromptText'), icon: 'lock-key', tone: o.tone || 'info', size: 'sm', node: root,
    onClose: () => { }
  });
  UI.pinFlow(root, {
    steps: o.steps || ['cur'], curLabel: o.curLabel, submit: o.submit,
    onDone: () => { ok = true; h.close(true); }
  });
  return h.result.then(() => ok);
};

/* ---------- motion helpers ---------- */
UI.countTo = (el, to, fmt = v => String(Math.round(v))) => {
  if (!el) return;
  const from = el._v ?? 0; el._v = to;
  if (reduceMotion() || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), dur = 750;
  cancelAnimationFrame(el._raf);
  const step = now => {
    const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 4);
    el.textContent = fmt(from + (to - from) * e);
    if (p < 1) el._raf = requestAnimationFrame(step); else el.textContent = fmt(to);
  };
  el._raf = requestAnimationFrame(step);
};
UI.stagger = (container, sel = ':scope > *') => {
  if (!container || reduceMotion()) return;
  container.querySelectorAll(sel).forEach((el, i) => { el.style.setProperty('--i', Math.min(i, 14)); el.classList.add('rise'); });
};
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('.primary,.outline,.danger,.danger-solid,.icon-btn,.nav-item,.tab-btn');
  if (!b || b.disabled || reduceMotion()) return;
  const r = b.getBoundingClientRect(), s = document.createElement('span');
  const d = Math.max(r.width, r.height) * 1.6;
  s.className = 'ripple'; s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  b.appendChild(s); setTimeout(() => s.remove(), 600);
});

/* ---------- passwords ---------- */
UI.pwScore = pw => {
  const rules = { len: pw.length >= 10, low: /[a-z]/.test(pw), up: /[A-Z]/.test(pw), num: /\d/.test(pw), sym: /[^A-Za-z0-9]/.test(pw) };
  return { rules, ok: Object.values(rules).every(Boolean), score: Object.values(rules).filter(Boolean).length + (pw.length >= 14 ? 1 : 0) };
};
UI.pwMeter = (input, meter) => {
  const upd = () => {
    const s = UI.pwScore(input.value);
    meter.dataset.s = input.value ? Math.min(4, Math.max(1, s.score - 1)) : 0;
    meter.querySelector('small').textContent = input.value ? t(['', 'pwWeak', 'pwFair', 'pwGood', 'pwStrong'][meter.dataset.s]) : t('pwRules');
  };
  input.addEventListener('input', upd); upd();
};
UI.pwMeterHTML = () => `<div class="pw-meter" data-s="0"><div class="pw-bars"><i></i><i></i><i></i><i></i></div><small></small></div>`;
UI.genPassword = () => {
  const sets = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!@#$%&*?-_'];
  const rnd = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
  const all = sets.join(''); let out = sets.map(s => s[rnd(s.length)]);
  while (out.length < 14) out.push(all[rnd(all.length)]);
  for (let i = out.length - 1; i > 0; i--) { const j = rnd(i + 1);[out[i], out[j]] = [out[j], out[i]]; }
  return out.join('');
};
UI.pwToggle = btn => {
  btn.addEventListener('click', () => {
    const inp = btn.parentElement.querySelector('input'); const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password'; btn.innerHTML = `<i class="ph-bold ph-${show ? 'eye-slash' : 'eye'}"></i>`;
  });
};
