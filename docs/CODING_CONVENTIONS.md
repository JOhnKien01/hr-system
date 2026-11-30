# Coding Conventions

> The concise style reference, extracted from the actual codebase (source audited 2026-11-30). The surrounding code is the standard — when a file you edit contradicts something here, follow the file and flag the drift in [PROJECT_KNOWLEDGE.md](PROJECT_KNOWLEDGE.md).

## Naming

| Thing | Convention | Example |
| --- | --- | --- |
| Backend files | camelCase `.js` (CommonJS) | `employeeRoutes.js` |
| Migration scripts | `migrate_<topic>.js` (snake_case topic) | `migrate_security_passcode.js` |
| Backend tests | `<topic>.test.js` | `sessionGuard.test.js` |
| Frontend pages / components | PascalCase `.jsx` | `EmployeeProfile.jsx` |
| Frontend modules/utils | camelCase `.js` (ESM) | `employeeExport.js` |
| Frontend tests | `<topic>.test.mjs` importing `../src/...` | `date.test.mjs` |
| CSS files | named after the component/page they style | `SecurityPasscode.css` |
| API modules | `<area>Api.js` | `securityPasscodeApi.js` |
| Environment variables | `UPPER_SNAKE_CASE`; frontend-config keys `VITE_*` | `SESSION_SECRET`, `VITE_API_URL` |

## File organization

- Backend layering is conventional, not strict: `server.js` → `app.js` → `middleware/` (auth also exports an auth router) → `routes/*.js` → `controllers/*.js` → `config/db.js`; several routes still contain handlers and SQL, so follow the target file's existing layer. Shared logic goes to `utils/` or `services/`; a controller needing a helper exports it for reuse (precedent: `selectPromotionBaseline`, `deriveCurrentStep`).
- Frontend: `pages/` one per route, `components/` reusable components (mostly flat, with `organizational-unit/` and `position-history/` subfolders), `api/` one module per backend area, `utils/` logic files, `hooks/` shared hooks, `context/` + `contexts/` (note the historic two-directory split for contexts).
- Frontend CSS: per-component/page CSS is imported from JS/JSX (`styles/components/*`, `styles/pages/*`, `styles/layout/*`); `global.css` holds shared tokens. Avoid inline styles except single-line overrides.

## Function and component structure

- Backend: async route handler/service functions, `try/catch` with transactions for multi-writes (`connection.beginTransaction/commit/rollback`); tagged error classes (`PlantillaConflictError` 409, `DuplicateTinError` 409) thrown to the caller; no response-shaping inside SQL helpers.
- Frontend: function components, hooks in one place at the top; a page keeps its section logic inline but pushes any logic another page could need into `utils/` or a component.
- Comments explain the *why* (this codebase prefers 1–6 sentence rationale comments); never restate the code.

## Formatting

- No global formatter config exists (no prettier; ESLint flat configs only). Match the file's existing width, quotes (backend CommonJS single quotes, frontend ESM), semicolon and comma style per file. Do not reformat untouched code, ever.

## Error handling

- Backend responses: errors `{ error }` (validation adds `fields`); final `errorHandler` answers escaped exceptions with sanitized `{ error: 'Internal server error' }`. Never log parameter values/secrets (`utils/logger.js` redacts; queries log only parameter count).
- Frontend: user-facing failures through `ToastHost` (`utils/toast.js`), session/transport loss via `OfflineSessionGuard`, per-form errors via `mapServerFieldErrors()` + `focusFirstError()`.
- Timestamps/dates: Asia/Manila strings; DATE columns are strings; no JS `Date` conversions of business dates.

## Reusable implementation patterns

- List-with-toolbar: `EmployeeToolbar`/`Table`/`Row` families; filter/sort via `FilterDropdown`/`SortDropdown`; destructive actions via `ConfirmDialog` + `hooks/useConfirmCountdown` (2 s gate).
- One-rotating-constraint: occupancy checks via `utils/plantillaGuard.js`; archive via `utils/personnelArchive.js`; contract-period reading via `LATEST_CSR_JOIN`.
- Draft autosave (`hooks/useDraft.js`), silent refresh registration (`contexts/RefreshContext.jsx`), API calls via `apiFetch` (raw `fetch` remains only inside it and the public template loaders).
- Adding a new credential-adjacent endpoint: own `express-rate-limit` instance per route (per-user `keyGenerator` for passcode-style endpoints) — see [BACKEND_GUIDE.md](BACKEND_GUIDE.md).
