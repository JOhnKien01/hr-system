p='backend/controllers/employeeController.js'
s=open(p,encoding='utf-8').read()
needle="\n// GET /employees/contract/:id/service-records — EVERY contract period"
cut=s.index(needle)
# find last "}\n" before needle
cut=s.rfind("}\n",0,cut)+2
assert cut!=-1
addition='''   } finally {
     connection.release();
   }
};

// PUT /employees/contract/:id/service-records/:recordId
exports.updateContractServiceRecord = async (req, res) => {
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    if (await rejectHistoricalWrite(res, req.params.id, connection)) return;
    const b = req.body || {};
    await connection.beginTransaction();
    transactionStarted = true;

    const [[target]] = await connection.query(
      `SELECT csr.contract_service_record_id
       FROM contract_service_record csr
       JOIN contract_employment ce ON ce.contract_employment_id = csr.contract_employment_id
       WHERE csr.contract_service_record_id = ? AND ce.personnel_id = ?
       FOR UPDATE`,
      [req.params.recordId, req.params.id]
    );
    if (!target) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'Contract history record not found' });
    }

    const [result] = await connection.query(
      `UPDATE contract_service_record csr
       JOIN contract_employment ce ON ce.contract_employment_id = csr.contract_employment_id
       SET csr.date_from = ?,
           csr.date_to = ?,
           csr.separation_cause = ?
       WHERE csr.contract_service_record_id = ? AND ce.personnel_id = ?`,
      [b.date_from || null, b.date_to || null, b.separation_cause ?? null, req.params.recordId, req.params.id]
    );
    if (!result.affectedRows) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'Contract history record not found' });
    }

    await connection.commit();
    transactionStarted = false;
    log.info('update_contract_service_record_ok', { employeeId: req.params.id, recordId: req.params.recordId });
    return res.json({ message: 'Contract record updated successfully' });
  } catch (err) {
    if (transactionStarted) await connection.rollback();
    log.error('update_contract_service_record_failed', { employeeId: req.params.id, recordId: req.params.recordId, error: formatError(err) });
    return res.status(err.status || 500).json({ error: err.message });
  } finally {
    connection.release();
  }
};

'''
s=s[:cut]+addition+s[cut:]
open(p,'w',encoding='utf-8').write(s)
print("done")