import { createClient } from "npm:@supabase/supabase-js@2";

// Admin-only user management (deployed with verify_jwt = false because `bootstrap` is anonymous).
// Every other action authenticates the caller: active admin + PIN verified in the last 90 seconds.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

const MODULES: Record<string, string[]> = {
  animals: ["view", "add", "edit", "delete"], transactions: ["view", "add", "edit", "delete"],
  expenses: ["view", "add", "edit", "delete"], capital: ["view", "add", "edit", "delete"],
  reports: ["view"], data: ["view", "add"],
};
const ROLES = ["admin", "manager", "accountant", "viewer", "custom"];
function cleanPerms(p: unknown) {
  const out: Record<string, string[]> = {};
  if (p && typeof p === "object") for (const [m, acts] of Object.entries(p as Record<string, unknown>))
    if (MODULES[m] && Array.isArray(acts)) out[m] = acts.filter((a) => MODULES[m].includes(String(a))).map(String);
  return out;
}
const strongPassword = (pw: unknown) => typeof pw === "string" && pw.length >= 10 && pw.length <= 72 &&
  /[a-z]/.test(pw) && /[A-Z]/.test(pw) && /\d/.test(pw) && /[^A-Za-z0-9]/.test(pw);
const validEmail = (e: unknown) => typeof e === "string" && e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { autoRefreshToken: false, persistSession: false } });
  let body: any; try { body = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const action = String(body?.action || "");

  if (action === "bootstrap") {
    const { count } = await admin.from("profiles").select("id", { count: "exact", head: true });
    if ((count ?? 0) > 0) return json({ error: "already_setup" }, 403);
    if (!validEmail(body.email)) return json({ error: "invalid_email" }, 400);
    if (!strongPassword(body.password)) return json({ error: "weak_password" }, 400);
    const name = String(body.full_name || "").trim().slice(0, 60);
    if (name.length < 2) return json({ error: "name_required" }, 400);
    const { data, error } = await admin.auth.admin.createUser({ email: body.email.trim().toLowerCase(), password: body.password, email_confirm: true, user_metadata: { full_name: name } });
    if (error) return json({ error: "create_failed", detail: error.message }, 400);
    return json({ ok: true, id: data.user?.id });
  }

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "unauthorized" }, 401);
  const { data: u, error: ue } = await admin.auth.getUser(token);
  if (ue || !u?.user) return json({ error: "unauthorized" }, 401);
  const caller = u.user.id;
  const { data: prof } = await admin.from("profiles").select("role,active,full_name").eq("id", caller).single();
  if (!prof || !prof.active || prof.role !== "admin") return json({ error: "forbidden" }, 403);
  const { data: pin } = await admin.from("user_pins").select("verified_until").eq("user_id", caller).single();
  if (!pin?.verified_until || new Date(pin.verified_until).getTime() < Date.now()) return json({ error: "pin_required" }, 403);
  const log = (act: string, target: string, detail: Record<string, unknown>) =>
    admin.from("audit_log").insert({ user_id: caller, user_name: prof.full_name, action: act, entity: "users", record_id: target, detail });

  if (action === "create_user") {
    if (!validEmail(body.email)) return json({ error: "invalid_email" }, 400);
    if (!strongPassword(body.password)) return json({ error: "weak_password" }, 400);
    const name = String(body.full_name || "").trim().slice(0, 60);
    if (name.length < 2) return json({ error: "name_required" }, 400);
    const role = ROLES.includes(body.role) ? body.role : "viewer";
    const perms = role === "admin" ? Object.fromEntries(Object.entries(MODULES)) : cleanPerms(body.permissions);
    const email = body.email.trim().toLowerCase();
    const { data, error } = await admin.auth.admin.createUser({ email, password: body.password, email_confirm: true, user_metadata: { full_name: name } });
    if (error || !data.user) return json({ error: "create_failed", detail: error?.message }, 400);
    const { error: pe } = await admin.from("profiles").update({ full_name: name, phone: body.phone ? String(body.phone).slice(0, 30) : null, role, permissions: perms, active: true }).eq("id", data.user.id);
    if (pe) { await admin.auth.admin.deleteUser(data.user.id); return json({ error: "profile_failed", detail: pe.message }, 500); }
    await log("CREATE_USER", data.user.id, { email, role });
    return json({ ok: true, id: data.user.id });
  }
  if (action === "set_password") {
    if (!strongPassword(body.password)) return json({ error: "weak_password" }, 400);
    const { error } = await admin.auth.admin.updateUserById(String(body.id), { password: body.password });
    if (error) return json({ error: "update_failed", detail: error.message }, 400);
    await log("RESET_PASSWORD", String(body.id), {});
    return json({ ok: true });
  }
  if (action === "delete_user") {
    if (String(body.id) === caller) return json({ error: "cannot_delete_self" }, 400);
    const { error } = await admin.auth.admin.deleteUser(String(body.id));
    if (error) return json({ error: "delete_failed", detail: error.message }, 400);
    await log("DELETE_USER", String(body.id), {});
    return json({ ok: true });
  }
  return json({ error: "unknown_action" }, 400);
});
