/* Supabase data layer: auth, PIN, permissions-aware queries and mutations. */
const sb = window.supabase.createClient(APP_CONFIG.SUPABASE_URL, APP_CONFIG.SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});
const API = { sb };

API.explain = err => {
  const m = String((err && (err.message || err.error_description || err.code)) || err || '');
  const code = err && err.code;
  if (code === '42501' || /row-level security|permission denied/i.test(m)) return t('errPermission');
  if (/pin_required/i.test(m) || code === 'pin_required') return t('errPinRequired');
  if (/last_admin/i.test(m)) return t('errLastAdmin');
  if (code === '23505' || /duplicate key/i.test(m)) return t('errDuplicate');
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return t('errNetwork');
  if (/Invalid login/i.test(m)) return t('errLogin');
  if (/already_setup/.test(m)) return t('errAlreadySetup');
  if (/weak_password/.test(m)) return t('pwRules');
  if (/invalid_email/.test(m)) return t('errEmail');
  if (/create_failed|already.*registered|already been registered/i.test(m + (err && err.detail || ''))) return t('errUserExists');
  if (/admin_clear_audit|PGRST202/.test(m + (code || ''))) return t('errClearAudit');
  if (/forbidden/.test(m)) return t('errPermission');
  if (/Email not confirmed/i.test(m)) return t('errNotConfirmed');
  if (/rate limit|too many/i.test(m)) return t('errRate');
  return t('errGeneric') + (m ? ` (${m.slice(0, 90)})` : '');
};
const must = r => { if (r.error) throw r.error; return r.data; };

/* ----- auth ----- */
API.needsSetup = async () => { const r = await sb.rpc('needs_setup'); if (r.error) throw r.error; return !!r.data; };
API.callFn = async body => {
  const { data, error } = await sb.functions.invoke('admin-users', { body });
  if (error) {
    let j = null; try { j = await error.context.json(); } catch (e) { }
    throw Object.assign(new Error(j && j.error || error.message), { code: j && j.error, detail: j && j.detail });
  }
  if (data && data.error) throw Object.assign(new Error(data.error), { code: data.error, detail: data.detail });
  return data;
};
API.signIn = async (email, password) => must(await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }));
API.signOut = async () => { try { await sb.rpc('lock_session'); } catch (e) { } try { await sb.auth.signOut(); } catch (e) { } };
API.getSession = async () => (await sb.auth.getSession()).data.session;
API.profile = async uid => must(await sb.from('profiles').select('*').eq('id', uid).single());
API.verifyPassword = async (email, password) => { const r = await sb.auth.signInWithPassword({ email, password }); if (r.error) throw r.error; };
API.changePassword = async pw => must(await sb.auth.updateUser({ password: pw }));
API.signOutOthers = async () => must(await sb.auth.signOut({ scope: 'others' }));

/* ----- PIN ----- */
API.pinStatus = async () => must(await sb.rpc('pin_status'));
API.verifyPin = async pin => must(await sb.rpc('verify_pin', { p_pin: pin }));
API.setPin = async (n, c) => must(await sb.rpc('set_pin', { p_new: n, p_current: c || null }));
API.touch = async () => must(await sb.rpc('touch_session'));
API.lock = async () => must(await sb.rpc('lock_session'));
API.updateMyProfile = async (name, phone) => must(await sb.rpc('update_my_profile', { p_name: name, p_phone: phone }));
API.setLanguage = async l => must(await sb.rpc('set_my_language', { p_lang: l }));

/* ----- mapping DB <-> app ----- */
const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;
const mapAnimal = r => ({ id: r.id, code: r.animal_code, type: r.animal_type, gender: r.gender, qty: num(r.quantity), purchasePrice: num(r.purchase_price), currentValue: num(r.current_value), status: r.status, place: r.place || '', date: r.purchase_date || '', by: r.created_by_name || '', note: r.notes || '' });
const dbAnimal = a => ({ animal_code: a.code, animal_type: a.type, gender: a.gender, quantity: a.qty, purchase_price: a.purchasePrice, current_value: a.currentValue, status: a.status || 'live', place: a.place || null, purchase_date: a.date || null, notes: a.note || null });
const mapTx = (r, codes) => ({ id: r.id, animalId: r.livestock_id, type: r.transaction_type, ref: r.reference || (codes && codes[r.livestock_id]) || '', qty: num(r.quantity), amount: num(r.amount), costAmount: num(r.cost_amount), category: r.category || '', place: r.place || '', date: r.transaction_date || '', by: r.created_by_name || '', note: r.notes || '' });
const dbTx = x => ({ livestock_id: x.animalId || null, transaction_type: x.type, quantity: x.qty || 0, amount: x.amount || 0, cost_amount: x.costAmount || 0, category: x.category || null, transaction_date: x.date, reference: x.ref || null, place: x.place || null, notes: x.note || null });
const mapCap = r => ({ id: r.id, type: r.transaction_type, amount: num(r.amount), date: r.transaction_date, note: r.notes || '', by: r.created_by_name || '' });

async function fetchAll(table, order) {
  const out = []; const page = 1000;
  for (let from = 0; ; from += page) {
    const r = await sb.from(table).select('*').order(order, { ascending: false }).range(from, from + page - 1);
    if (r.error) throw r.error; out.push(...r.data);
    if (r.data.length < page) break;
  }
  return out;
}
API.loadAll = async () => {
  const [a, x, c, s] = await Promise.all([fetchAll('livestock', 'created_at'), fetchAll('livestock_transactions', 'created_at'), fetchAll('capital_transactions', 'created_at'), sb.from('app_settings').select('*').eq('id', 1).maybeSingle()]);
  if (s.error) throw s.error;
  const codes = {}; a.forEach(r => codes[r.id] = r.animal_code);
  return {
    animals: a.map(mapAnimal).reverse(), transactions: x.map(r => mapTx(r, codes)).reverse(), capital: c.map(mapCap).reverse(),
    settings: s.data ? { currency: s.data.currency, openingCapital: num(s.data.opening_capital) } : { currency: 'ETB', openingCapital: 0 }
  };
};

/* ----- mutations (RLS + PIN window enforced by the database) ----- */
API.insertAnimals = async list => must(await sb.from('livestock').insert(list.map(dbAnimal)).select('id,animal_code'));
API.updateAnimal = async (id, a) => must(await sb.from('livestock').update(dbAnimal(a)).eq('id', id));
API.patchAnimal = async (id, patch) => must(await sb.from('livestock').update(patch).eq('id', id));
API.deleteAnimal = async id => must(await sb.from('livestock').delete().eq('id', id));
API.insertTx = async list => must(await sb.from('livestock_transactions').insert(list.map(dbTx)).select('id'));
API.updateTx = async (id, x) => must(await sb.from('livestock_transactions').update(dbTx(x)).eq('id', id));
API.patchTx = async (id, patch) => must(await sb.from('livestock_transactions').update(patch).eq('id', id));
API.deleteTx = async id => must(await sb.from('livestock_transactions').delete().eq('id', id));
API.insertValuation = async v => must(await sb.from('livestock_valuations').insert(v));
API.insertCapital = async c => must(await sb.from('capital_transactions').insert({ transaction_type: c.type, amount: c.amount, transaction_date: c.date, notes: c.note || null }));
API.deleteCapital = async id => must(await sb.from('capital_transactions').delete().eq('id', id));
/* bulk delete: returns how many rows were really removed (RLS silently skips rows the user may not delete) */
API.deleteMany = async (table, ids) => {
  let n = 0;
  for (let i = 0; i < ids.length; i += 100) { const r = await sb.from(table).delete().in('id', ids.slice(i, i + 100)).select('id'); if (r.error) throw r.error; n += r.data.length; }
  return n;
};
/* reset data: each key wipes one group of records (users are never touched) */
API.resetGroup = async key => {
  switch (key) {
    case 'animals': return must(await sb.from('livestock').delete().not('id', 'is', null)); // cascades to their activity + valuations
    case 'tx': return must(await sb.from('livestock_transactions').delete().neq('transaction_type', 'EXPENSE'));
    case 'expenses': return must(await sb.from('livestock_transactions').delete().eq('transaction_type', 'EXPENSE'));
    case 'capital': return must(await sb.from('capital_transactions').delete().not('id', 'is', null));
    case 'settings': return must(await sb.from('app_settings').update({ currency: 'ETB', opening_capital: 0 }).eq('id', 1));
    case 'audit': return must(await sb.rpc('admin_clear_audit'));
  }
};
API.saveSettings = async s => must(await sb.from('app_settings').update({ currency: s.currency, opening_capital: s.openingCapital }).eq('id', 1));
API.wipeData = async () => {
  must(await sb.from('livestock_transactions').delete().not('id', 'is', null));
  must(await sb.from('livestock').delete().not('id', 'is', null));
};

/* ----- admin ----- */
API.listProfiles = async () => must(await sb.from('profiles').select('*').order('created_at', { ascending: true }));
API.updateProfile = async (id, patch) => must(await sb.from('profiles').update(patch).eq('id', id));
API.resetPin = async id => must(await sb.rpc('admin_reset_pin', { p_user: id }));
API.audit = async (limit = 40, offset = 0, action = '') => { let q = sb.from('audit_log').select('*').order('created_at', { ascending: false }); if (action) q = q.eq('action', action); return must(await q.range(offset, offset + limit - 1)); };

/* ----- profile photo (Supabase Storage bucket "avatars", folder = user id) ----- */
API.avatarUrl = path => path ? sb.storage.from('avatars').getPublicUrl(path).data.publicUrl : '';
API.uploadAvatar = async (uid, blob) => {
  const path = `${uid}/${Date.now()}.jpg`;
  const r = await sb.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (r.error) throw r.error; return path;
};
API.setAvatar = async path => must(await sb.rpc('set_my_avatar', { p_path: path }));
API.removeAvatarFile = async path => { if (path) try { await sb.storage.from('avatars').remove([path]); } catch (e) { } };
