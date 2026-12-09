# Architecture

> Verified against the codebase (source audited 2026-11-30). For setup/run commands see the [README](../README.md); for module rules see the [AI Guidebook](AI_GUIDEBOOK.md).

## Real-time synchronization (2026-11-19)

- The authoritative store is **MySQL 8** (the request's "PostgreSQL" label does not match this codebase). REST remains the only CRUD path. One `ws` hub (`backend/utils/realtime.js`) attaches to the HTTP server returned by `app.listen()` in `backend/server.js`; no module starts its own server or socket.
- Events are small hints — `{type, payload:{id…}, timestamp, eventId}` — never database rows. Event types are fixed: employee/leave/client (types registered, no client entity exists yet)/notification. Broadcasts happen only after the DB commits; controller rollbacks and duplicate-key notification no-ops emit nothing.
- Clients keep **one** connection (`frontend/src/api/realtimeClient.js`) started by `RealtimeProvider` under `AccountProvider` in `MainLayout`. It maps employee events to `employees`, `contracts`, `dashboard`, `employee-detail`, `archive`, `trash`, leave events to `leave`, `employee-detail`, and `client.*` events to `clients` (no loader is registered for `clients` yet); it reuses the existing `notifications-changed` bus and does not refetch every query. Reconnect re-runs all mounted loaders because missed events cannot be replayed. There is no durable outbox: delivery is at-most-once, and REST re-fetch is the recovery mechanism.
- Vite proxies `/ws` with `ws: true` so the browser uses the same origin and the httpOnly session cookie; see `docs/BACKEND_GUIDE.md` and `docs/SECURITY_RULES.md`.

## System architecture

```
Browser (LAN, http://<host>:5173)
  │  React 19 SPA, react-router-dom 7 (data router)
  │  apiFetch → fetch, credentials: 'include', /api/*
  ▼
Vite dev server (5173, host: true) ──proxy /api──▶ Express 5 API (:5000, 0.0.0.0)
                                                    │  express-session → MySQL session store
                                                    │  bcrypt + passport session auth
                                                    │  controllers ──▶ mysql2 pool ──▶ MySQL 8
                                                    │  nodemailer ──▶ Gmail SMTP
                                                    └─ periodic schedulers (7 jobs; leave accrual monthly) + maintenance service
```

- **Single origin in dev:** the Vite dev server proxies `/api` to the backend, so the browser sees one origin per LAN host. `VITE_API_PROXY_TARGET` (default `http://localhost:5000`) points the proxy at the backend; `VITE_API_URL` overrides the base the SPA calls directly (default `/api`).
- **No cloud dependency:** everything runs on one office machine; the only optional external services are SMTP and (opt-in to Aiven via `DB_SSL_CA`) a remote MySQL.

## Frontend/backend communication

- Every call uses `apiFetch` (`frontend/src/utils/logger.js`): forces `credentials: 'include'`, adds `X-Request-Id` and, on mutations, `X-Actor` (actor email from localStorage, set at sign-in). `X-Actor` is legacy transport only — the backend derives audit attribution from the session and ignores the header. `fetchWithTimeout` adds a 20 s abort.
- Auth state is the httpOnly session cookie; there is no client token. Guards call `GET /api/auth/me` (`getMe()`) with a 10 s positive cache.
- Origins: Express CORS accepts localhost/LAN-IP origins on any port plus `CORS_ORIGINS`; reset/email links are built with a LAN-address allow-list (`utils/appUrl.js`).

## Application modules

Backend (CommonJS, Express 5):

| Module | Role |
| --- | --- |
| `middleware/auth.js` | Auth router (register → PIN verify → login → logout → forgot/reset) + `requireSession`, `verifyAccountPassword` |
| `routes/accountRoutes.js`, `routes/securityPasscodeRoutes.js` | Profile, preferences, password, login-email change; per-user passcode app-lock |
| `routes/employeeRoutes.js` + `controllers/employeeController.js` | Personnel CRUD, bulk create, service records, promotions/step-ups, suspensions, contract profile/decisions/history |
| `routes/employeeRoutes.js` + `controllers/recordStateController.js` | Archive/trash/restore/purge lifecycle + historical record view |
| `routes/positionHistoryRoutes.js` + `controllers/positionHistoryController.js` | Position Title History: plantilla listing + combined search/filter, and one item's current/previous holders; only explicit `service_record.plantilla_id` links count (title/station inference disabled) |
| `routes/activityLogRoutes.js` + `controllers/activityLogController.js` | History feed, system log intake, history purge |
| `routes/auditHistoryRoutes.js` + `controllers/auditHistoryController.js` | Certificate history (metadata + stored file, sha256-verified) |
| `routes/notificationRoutes.js` + `controllers/notificationController.js` | Notification Center (per-user read/archive state in `user_notifications`; active + archived inboxes; no permanent delete) + manual maintenance trigger |
| `services/hrMaintenanceService.js` | Central sweep running all job checks with bookkeeping |

Frontend:

| Module | Role |
| --- | --- |
| `src/routes/index.jsx` | Route map; public (login, register, verify, reset, support) vs protected (dashboard, employees, contract-of-service, archive, trash-bin, history, settings, profile) |
| `src/layout/mainlayout.jsx` | Providers + Navbar/Sidebar shell |
| `src/context/*` | Account profile, 2 themes — Light/Blue, persisted server-side, security-passcode lock with inactivity timer, WebSocket-driven refresh bus (RefreshContext + RealtimeProvider) |
| `src/pages/Dashboard.jsx`, `Employees.jsx`, `EmployeeProfile.jsx`, `ContractServiceProfile.jsx` | Four large working pages (logic kept inline) |
<<<<<<< HEAD
| `src/utils/*` export/certificate generators | pdf-lib template fills (DOTr letterhead), SheetJS XLSX, jsPDF |
=======
| `src/utils/*` export/certificate generators | pdf-lib template fills (DOTr letterhead), SheetJS XLSX |
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

## Data flow (example: promotion)

1. User picks a vacant plantilla item in `components/Promote.jsx` → `POST /api/employees/:id/service-record` (validator chain → `appendServiceRecord`).
2. Controller transaction: locks the plantilla item (`utils/plantillaGuard.js` → 409 if occupied), closes the current service record (`separation_cause='Promotion'`), inserts the new record, writes `audit_log` rows.
3. Frontend refresh: page re-fetches via the `RefreshContext` bus; History page reflects the new `audit_log` entry.

## Major dependencies

Backend: express 5, express-session, passport (session serialization only, no strategy), bcryptjs, mysql2, nodemailer, express-validator, express-rate-limit, cors, cookie-signature, google-auth-library, ws, csv-parse, xlsx (import scripts), dotenv. Dev: nodemon.

<<<<<<< HEAD
Frontend: react 19, react-router-dom 7, lucide-react (icons, 108 files), chart.js + react-chartjs-2, pdf-lib + jsPDF + jszip, SheetJS xlsx (CDN build), react-helmet-async. Dev: vite 8, esbuild, eslint 10 (+react-hooks/react-refresh plugins).
=======
Frontend: react 19, react-router-dom 7, lucide-react (icons, 108 files), chart.js + react-chartjs-2, pdf-lib + jszip, SheetJS xlsx (CDN build), react-helmet-async. Dev: vite 8, esbuild, eslint 10 (+react-hooks/react-refresh plugins).
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

## Important architectural decisions

1. **Sessions in MySQL** (`utils/sessionStore.js`, `hris_sessions` table) — backend restarts don't log everyone out.
2. **Soft-delete lifecycle** (`archived_at`, `trashed_at`) before any hard delete; purge requires confirmation (and re-verified password for destructive certificate deletes).
3. **Append-only history** for service records and contract periods (`contract_service_record`; promotion/step-increment close the previous row). Historical accuracy is a stated requirement of the HR domain.
4. **Timezone pinning** — every connection runs `SET time_zone = '+08:00'`; DATE columns arrive as strings (`dateStrings: ['DATE']`) to avoid JS Date timezone drift (see [DATABASE_GUIDE.md](DATABASE_GUIDE.md)).
5. **Server-side periodic schedulers** instead of browser timers for separations/retirements/notifications and monthly leave accrual.
6. **Single-part front/back deployment on a LAN** with CORS patterns for localhost/private ranges rather than token-based auth.
