# Livestock Accounting System v3.3

Full livestock accounting web app (English / Somali) on **Supabase**.

## What is new in v3.3
- **Desktop sidebar**: on screens wider than 1000 px the bottom tab bar becomes a fixed left sidebar (phones/tablets keep the floating tab bar).
- **Selection delete**: Animals, Activity, Expenses and Capital tables have tick-boxes + select-all and a floating *Delete selected* bar (confirm + PIN, respects each user's Delete permission).
- **Management → Users**: search, role filter, counters, select users and *Enable / Disable / Delete* in bulk, new *Edit user* (name, phone).
- **Management → Reset data**: tick what to erase (animals, activity, expenses, capital, opening capital, activity log), type `RESET`, enter PIN. Users are never touched.
- **Management → Activity log**: filter by action and *Clear log*.
- **Database**: run `supabase/migrations_v3_3_management.sql` once (adds `admin_clear_audit()`; already appended to `supabase/schema.sql`).

## What is new in v3
- **Real backend**: Supabase PostgreSQL (`supabase/schema.sql`), Auth, Row Level Security and an Edge Function (`admin-users`).
- **Secure login**: email + strong password (min 10 chars, upper/lower/number/symbol). No public sign-up.
- **6-digit hidden PIN**: asked after login, before **every** change/export, and after idle auto-lock. Stored as a bcrypt hash; 5 wrong tries lock for 2 minutes. Enforced **by the database** (writes need a PIN verified in the last 90 s, reads need an unlocked PIN session).
- **Role based access**: Admin = full access. Admin creates users and sets per-module permissions (View / Add / Edit / Delete) for Animals, Activity, Expenses, Capital, Reports, Data. Presets: Admin, Manager, Accountant, Viewer, Custom.
- **Settings**: Profile, Security, Access, Management (users + audit log), Data (CSV / PDF / JSON / import), Logout.
- **New features**: sell, death, transfer, value update, birth, capital in/out and loans, herd-by-type, by-place report, audit log.
- Animals default to **Male**. IDs are per type (SH-001, GT-001, CT-001, CM-001).
- Complete English/Somali UI (incl. PDF), modern loading screen, animated popups, toasts, motion graphics, dark mode.
- App icons moved to `assets/icons/`.
- **Profile photo**: pick an image, crop (drag, zoom, rotate), saved in Supabase Storage (`avatars`) and shown across the app.

## First run
1. Open `index.html` (or host the folder on any static host / `npx serve`).
2. The first screen is **Create the admin account** (only shown while no user exists). Then create your PIN.
3. Settings → Management → **Add user** to create staff and give permissions.

## Supabase
`assets/js/config.js` holds the project URL and the *publishable* key (safe in the browser).
The database was already created on the project from `supabase/schema.sql`; to recreate it elsewhere run that file in the SQL editor and deploy `supabase/functions/admin-users` with **verify_jwt = off**.

Recommended in Supabase dashboard → Authentication: turn **off** "Allow new users to sign up" after creating the admin, and enable leaked-password protection.

## Folder
```
index.html
assets/icons/   app icons, favicons, apple-touch-icon
assets/css/styles.css
assets/js/      config, i18n, ui, api, pdf, app
supabase/       schema.sql, functions/admin-users
```
