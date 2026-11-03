// The soft state change used by every archive path. Callers keep their own
// response and audit handling; sharing the UPDATE here keeps concurrent and
// automatic archive attempts from deleting or duplicating anything.
async function archivePersonnelRecord(db, personnelId) {
  const [result] = await db.query(
    `UPDATE personnel
        SET archived_at = NOW(), trashed_at = NULL, deleted_at = NULL
      WHERE personnel_id = ?
        AND deleted_at IS NULL
        AND archived_at IS NULL
        AND trashed_at IS NULL`,
    [personnelId]
  );

  return Number(result?.affectedRows || 0);
}

module.exports = { archivePersonnelRecord };
