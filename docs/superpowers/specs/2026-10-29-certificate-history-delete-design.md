# Certificate History Deletion Design

> **Historical spec with drift (flagged 2026-11-30):** the implemented controller commits DB/audit rows first and unlinks the PDF afterwards; the migration lives in `backend/migrations/migrate_audit_history.js`. Treat the sections below as original design intent, not current behavior. See [BACKEND_GUIDE.md](../../BACKEND_GUIDE.md) and [PROJECT_KNOWLEDGE.md](../../PROJECT_KNOWLEDGE.md).

## Goal

Allow a signed-in user to permanently delete a generated certificate's
Certificate History row and stored PDF after confirming with their account
password.

## Agreed requirements

- The delete control is hidden at rest and shown when its row is hovered.
- The control remains discoverable by keyboard focus and on touch devices.
- A confirmation dialog identifies the certificate and requires the signed-in
  account password.
- The server verifies the password; frontend-only verification is not trusted.
- Successful deletion removes both the history row and stored PDF.
- A minimal deletion audit event is retained with the actor, timestamp, and
  certificate reference only. The deleted PDF and full certificate details
  are not retained in that event.
- The Certificate History list refreshes after a successful deletion.

## Approaches considered

1. Verify the password in a separate request, then make a delete request. This
   splits one sensitive action across two requests.
2. Verify the password and delete in one authenticated, rate-limited DELETE
   request. This keeps verification at the API boundary and is the selected
   approach.
3. Soft-delete the row or retain the PDF for recovery. This conflicts with the
   requested permanent deletion.

## User interaction and API

Each Certificate History row will have a trash button in its existing actions
cell. CSS will reveal it on row hover, keyboard focus, and touch-capable
layouts. Its accessible name will identify the action and certificate.

Activating the button opens a destructive confirmation dialog that identifies
the certificate and requests the account password. Cancel closes the dialog
without changing data. Submission calls
`DELETE /api/certificates/:certificateId` with the password in the JSON body.
The frontend clears the password after completion and refreshes the list on
success.

The endpoint requires the existing session middleware, validates the numeric
certificate ID and password input, compares the password against the current
session user's bcrypt hash, and rate-limits attempts. Passwords must never be
written to application logs. A missing row returns not found; an incorrect
password returns an authentication error without deleting anything.

## Deletion and audit behavior

The controller loads the certificate row and verifies the password before
changing data. It resolves `stored_name` through the existing safe file-store
helper and strictly removes the PDF. An already-missing PDF is treated as
already removed; path-resolution failures and other filesystem errors are
reported rather than silently ignored.

After file removal, a database transaction deletes the certificate row and
inserts a minimal deletion event into the existing system audit log. The
event records the actor, database timestamp, and certificate reference only.
The transaction ensures a failed audit insert cannot leave a deleted row
without its corresponding event.

The database and filesystem cannot participate in one atomic transaction. If
PDF removal fails, no database changes are made and the request returns an
explicit error. If PDF removal succeeds but the database transaction fails,
the row remains, the request reports that the PDF was removed but the row was
not, and a retry can delete the row while treating the missing PDF as already
removed. This ordering avoids leaving a sensitive PDF orphaned after a
successful row deletion.

## Components and documentation

- `backend/routes/auditHistoryRoutes.js`: add the session-protected,
  rate-limited DELETE route.
- `backend/controllers/auditHistoryController.js`: validate credentials,
  safely remove the file, delete the row, and persist the audit event.
- `backend/utils/recordFileStore.js`: add or adapt a strict removal operation
  that ignores only an already-missing file and surfaces other errors.
- `frontend/src/api/auditHistoryApi.js`: add the DELETE request helper.
- `frontend/src/components/CertificateHistory.jsx`: add the hover/focus
  control, confirmation/password flow, error handling, and refresh.
- `frontend/src/styles/components/RecordAudit.css`: style row-action
  visibility and focus/touch behavior.
- `backend/migrate_audit_history.js`: update the insert-only documentation to
  describe the explicit certificate deletion and minimal deletion event.

## Verification

Focused backend tests will cover invalid password, missing record, successful
row/file deletion with its audit event, filesystem failure, and database
transaction failure. Frontend tests will cover hover/focus access, the
confirmation/password flow, error display, and list refresh. Run the focused
tests and applicable lint/build checks; report any unrelated existing test
failures separately.

## Out of scope

- Deleting export logs or their retained files.
- Soft-delete, restore, or bulk-delete behavior.
- Changing which signed-in roles can view existing certificate history.
- Retaining certificate metadata or file contents in the deletion event.
