# Backup storage

Reserved location for backup artifacts of the Backup & Restore screen.

- Backup artifacts are ignored by `backend/.gitignore` (`storage/*`, with a README-only exception for this folder). Only this README is tracked; never commit backup files.
- Nothing writes here yet: `frontend/src/pages/BackupRecoveryPage.jsx` currently keeps backups in local component state only, with no API or server-side backup job.
- When real backups are implemented, keep generated files in this directory (outside the web root) and expose downloads only through authenticated endpoints.
