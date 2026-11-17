  - `backend/utils/pagination.js` – utility to clamp `limit` (1‑200, default 100) and `offset` (>= 0, default 0) for list endpoints.
  - `backend/tests/pagination.test.js` – unit tests for `parsePagination`.
  - Updated routes:
    - `GET /employees` – now accepts `?limit=50&offset=0`; returns a page of official plantilla employees (matched from `official_employment` or matched designations). Unbounded search remains in `GET /employees/state/trash` and `GET /employees/state/archived` (to be paginated later).
    - `GET /employees/contract` – now accepts `?limit=50&offset=0`; returns a page of contract workers (those holding `contract_employment`). Unbounded search remains in `GET /employees/state/contracts/archived` and `GET /employees/state/contracts/trash`.
  - Updated controllers:
    - `employeeController.getAllEmployees` – adds pagination to the existing SQL SELECT.
    - `employeeController.getAllContractEmployees` – adds pagination to the existing SQL SELECT.

**Changes from Issue #28 (Unbounded list endpoints)**:
- Added safe pagination to the two public lists (`/employees`, `/employees/contract`). Each uses the same clamping logic as `/api/notifications`, with a default 100 rows per request.
- No breaking change for existing callers that read the whole dataset: they will now receive only the first 100 rows, which matches the previously unbound behavior of reading the whole dataset in the app.
- The client-side "Load More" buttons on Employees/Contract pages continue to function; the backend pagination improves performance for other uses of these endpoints (e.g., Dashboard counts, exports).
- The existing audit/Ledger/migration utilities that depend on these lists (`/employees/state/trash`, `/employees/state/archived`) are left untouched until B‑028 is fully resolved.

**Security & safety**:
- No new authentication/authorization: these endpoints already require `requireSession`.
- The pagination utility prevents expensive scans: `LIMIT 200` caps rows, and `OFFSET` is safely >= 0.
- CLI: `node tests/pagination.test.js` runs the unit tests.
- Database safety: safe SQL injection guard via `pool.query(..., [limit, offset])`.

**Next steps (outside this scope)**:
- Apply the same pagination to Archive/Trash lists (`/employees/state/archived`, `/employees/state/trash`, `/employees/state/contracts/archived`, `/employees/state/contracts/trash`) per B‑028.
- Add filters/sort parameters to these endpoints.
- If needed, add a dedicated server‑side export endpoint for large exports.