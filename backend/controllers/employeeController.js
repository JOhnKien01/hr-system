const pool = require('../config/db').pool;

// =========================================================================
// HELPERS
// =========================================================================

// Normalizes a salary value into a number (strips commas) or null.
function nullableSalary(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const normalized = String(value).replace(/,/g, '').trim();
  const numericValue = Number(normalized);
  if (!Number.isFinite(numericValue)) throw new Error('Salary must be a valid numeric value');
  return numericValue;
}

function nullableDate(value) {
  return value && String(value).trim() ? value : null;
}

// Shared SELECT that joins a personnel row with employment, plantilla,
// latest service record, eligibility, and contact details.
const employeeQuery = `
  SELECT p.personnel_id AS employee_id,
    p.first_name, p.middle_name, p.last_name, p.sex, p.date_of_birth,
    p.civil_status AS civil_status_code, p.citizenship AS citizenship_code,
    p.tin_number AS tin, p.employment_type,
    CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name) AS full_name,
    oe.official_employment_id, oe.step,
    pl.plantilla_id, pl.item_number, pl.plantilla_year, pl.salary_grade,
    pos.position_id, pos.position_code, pos.position_title,
    ou.operating_unit_id, ou.operating_unit_name,
    pa.place_assignment_id AS place_id, pa.place_name,
    COALESCE(
      (
        SELECT DATE_FORMAT(sr_oa.date_from, '%Y-%m-%d')
        FROM service_record sr_oa
        WHERE sr_oa.official_employment_id = oe.official_employment_id
          AND sr_oa.is_original_appointment = 1
        LIMIT 1
      ),
      (
        SELECT DATE_FORMAT(MIN(sr_orig.date_from), '%Y-%m-%d')
        FROM service_record sr_orig
        WHERE sr_orig.official_employment_id = oe.official_employment_id
      )
    ) AS origin_appointment,
    (
  SELECT DATE_FORMAT(MAX(sr_hist.date_to), '%Y-%m-%d')
  FROM service_record sr_hist
  WHERE sr_hist.official_employment_id = oe.official_employment_id
) AS last_promotion,
(
  SELECT sr_hist.designation
  FROM service_record sr_hist
  WHERE sr_hist.official_employment_id = oe.official_employment_id
    AND sr_hist.date_to = (
      SELECT MAX(date_to) FROM service_record WHERE official_employment_id = oe.official_employment_id
    )
  LIMIT 1
) AS last_promotion_designation,
    es.employment_status_id, es.status_name AS employment_status_name,
    sr.designation, sr.salary, sr.separation_date, sr.separation_cause,
    ac.area_code_number AS area_code, ac.area_name,
    atc.area_initial AS area_type_code, atc.area_type_name,
    plv.position_level_initial AS position_level_code, plv.position_level_name,
    ppa.attribute_value AS p_pa_attribute,
    el.eligibility_name AS eligibility,
    ci.email_address, ci.mobile_number, ci.address AS residential_address
  FROM personnel p
  LEFT JOIN official_employment oe ON oe.personnel_id = p.personnel_id
  LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
  LEFT JOIN positions pos ON pos.position_id = pl.position_id
  LEFT JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id
  LEFT JOIN service_record sr ON sr.official_employment_id = oe.official_employment_id
    AND sr.service_record_id = (
      SELECT MAX(service_record_id)
      FROM service_record
      WHERE official_employment_id = oe.official_employment_id
    )
  LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
  LEFT JOIN place_assignment pa ON pa.place_assignment_id = pl.place_assignment_id
  LEFT JOIN area_code ac ON ac.area_id = pl.area_id
  LEFT JOIN area_type_code atc ON atc.area_type_id = pl.area_type_id
  LEFT JOIN position_level plv ON plv.position_level_id = pl.position_level_id
  LEFT JOIN ppa_attribution ppa ON ppa.ppa_attribution_id = pl.ppa_attribution_id
  LEFT JOIN personnel_eligibility pe ON pe.personnel_id = p.personnel_id
  LEFT JOIN eligibility el ON el.eligibility_id = pe.eligibility_id
  LEFT JOIN contact_information ci ON ci.personnel_id = p.personnel_id`;

// Office code prefix for plantilla item numbers (OSEC-DOTrB-{code}-{seq}-{year}).
// The DB stores position_code, item_number, and plantilla_year separately;
// DOTrB is the constant office code — same convention as the hardcoded
// 'OSEC-DOTrB' office_code in the dropdown queries below.
const PLANTILLA_OFFICE_CODE = 'OSEC-DOTrB';

function plantillaNumber(row) {
  return row.plantilla_id ? `${PLANTILLA_OFFICE_CODE}-${row.position_code}-${row.item_number}-${row.plantilla_year}` : '—';
}

// =========================================================================
// EMPLOYEE LISTS
// =========================================================================

exports.getAllEmployees = async (req, res) => {
  try {
    // All non-deleted personnel, including both Official and Contract.
    const [rows] = await pool.query(
      `${employeeQuery} WHERE p.deleted_at IS NULL
       ORDER BY p.last_name, p.first_name`
    );
    res.json(rows.map((row) => ({ ...row, plantilla_item_no: plantillaNumber(row) })));
  } catch (err) { res.status(500).json({ error: err.message }); }
};

exports.getAllOfficialEmployees = async (req, res) => {
  try {
    // Only Official employment-type personnel (plantilla-based).
    const [rows] = await pool.query(
      `${employeeQuery} WHERE p.employment_type = 'Official' AND p.deleted_at IS NULL
       ORDER BY p.last_name, p.first_name`
    );
    res.json(rows.map((row) => ({ ...row, plantilla_item_no: plantillaNumber(row) })));
  } catch (err) { res.status(500).json({ error: err.message }); }
};

exports.getAllContractEmployees = async (req, res) => {
  try {
    // Only Contract employment-type personnel (no plantilla).
    const [rows] = await pool.query(
      `${employeeQuery} WHERE p.employment_type = 'Contract' AND p.deleted_at IS NULL
       ORDER BY p.last_name, p.first_name`
    );
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
};

// =========================================================================
// GET SINGLE EMPLOYEE
// =========================================================================

exports.getEmployeeById = async (req, res) => {
  try {
    // Single non-deleted personnel by id; 404 if missing.
    const [rows] = await pool.query(`${employeeQuery} WHERE p.personnel_id = ? AND p.deleted_at IS NULL`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Employee not found' });
    res.json({ ...rows[0], plantilla_item_no: plantillaNumber(rows[0]) });
  } catch (err) { res.status(500).json({ error: err.message }); }
};

// =========================================================================
// CREATE EMPLOYEE
// =========================================================================

exports.createEmployee = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const b = req.body;
    await connection.beginTransaction();
    // 1) Base personnel row.
    const [personnel] = await connection.query(
      `INSERT INTO personnel
       (first_name, middle_name, last_name, sex, date_of_birth, civil_status, citizenship, tin_number, employment_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [b.firstName, b.middleName || null, b.lastName, b.sex, nullableDate(b.dateOfBirth),
       b.civilStatus || null, b.citizenship || null, b.tinNumber || b.tin || null, b.employmentType || 'Official']
    );
    const personnelId = personnel.insertId;

    // 2) Contact details (linked 1:1 by personnel_id).
    await connection.query(
      `INSERT INTO contact_information (personnel_id, email_address, mobile_number, address) VALUES (?, ?, ?, ?)`,
      [personnelId, b.emailAddress || null, b.mobileNumber || null, b.residentialAddress || null]);

    // 3) Eligibility — reuse existing row or create a new one.
    if (b.eligibility) {
      const [[existing]] = await connection.query('SELECT eligibility_id FROM eligibility WHERE eligibility_name = ?', [b.eligibility]);
      let eligibilityId = existing?.eligibility_id;
      if (!eligibilityId) {
        const [created] = await connection.query('INSERT INTO eligibility (eligibility_name) VALUES (?)', [b.eligibility]);
        eligibilityId = created.insertId;
      }
      await connection.query(
        'INSERT INTO personnel_eligibility (personnel_id, eligibility_id) VALUES (?, ?)',
        [personnelId, eligibilityId]
      );
    }

    // 4) Employment records: contract OR official with initial service record.
    if (b.employmentType === 'Contract') {
      const [contract] = await connection.query('INSERT INTO contract_information (date_hired) VALUES (?)', [b.dateHired || null]);
      await connection.query(
        'INSERT INTO contract_employment (personnel_id, contract_information_id, contract_employment_type_id) VALUES (?, ?, ?)',
        [personnelId, contract.insertId, b.contractEmploymentTypeId || null]
      );
    } else {
      // 5) Official employment: assign the plantilla item.
      //    Appointment info and service records are added later via the
      //    Service Record form, so no initial record is seeded here.
      //    The Service Record is the single source of truth: the earliest
      //    record added there becomes the employee's Original Appointment.
      await connection.query(
        'INSERT INTO official_employment (personnel_id, plantilla_id, appointment_id, step) VALUES (?, ?, ?, ?)',
        [personnelId, b.plantillaId, null, b.step || 1]
      );
    }
    await connection.commit();
    res.status(201).json({ message: 'Employee created successfully', personnelId });
  } catch (err) {
    await connection.rollback();
    res.status(500).json({ error: err.message });
  }
  finally { connection.release(); }
};

// =========================================================================
// GET DROPDOWN OPTIONS
// =========================================================================

exports.getDropdownOptions = async (req, res) => {
  try {
    // Reference data + plantilla lists used to populate form selects.
    // vacantPlantillaItems = items NOT held by a non-deleted official employee.
    const [[employmentStatuses], [operatingUnits], [placesOfAssignment], [vacantPlantillaItems], [plantillaItems], [positions]] = await Promise.all([
      pool.query(`SELECT employment_status_id, status_initial,
        status_name AS employment_status_name FROM employment_statuses`),
      pool.query('SELECT operating_unit_id, operating_unit_initial, operating_unit_name FROM operating_unit'),
      pool.query('SELECT place_assignment_id AS place_id, place_name FROM place_assignment'),
      pool.query(`SELECT pl.plantilla_id, pos.position_id, pos.position_code, pos.position_title,
        pl.item_number, pl.plantilla_year, pl.salary_grade AS salary_grade_value,
        ac.area_code_number AS area_code, ac.area_name,
        atc.area_initial AS area_type_code, atc.area_type_name,
        plv.position_level_initial AS position_level_code, plv.position_level_name,
        ppa.ppa_attribution_id, ppa.attribute_value AS p_pa_attribute,
        pl.operating_unit_id, ou.operating_unit_name,
        pl.place_assignment_id AS place_id, pa2.place_name AS plantilla_place_name,
        'OSEC-DOTrB' AS office_code
        FROM plantilla_information pl
        JOIN positions pos ON pos.position_id = pl.position_id
        LEFT JOIN area_code ac ON ac.area_id = pl.area_id
        LEFT JOIN area_type_code atc ON atc.area_type_id = pl.area_type_id
        LEFT JOIN position_level plv ON plv.position_level_id = pl.position_level_id
        LEFT JOIN ppa_attribution ppa ON ppa.ppa_attribution_id = pl.ppa_attribution_id
        LEFT JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id
        LEFT JOIN place_assignment pa2 ON pa2.place_assignment_id = pl.place_assignment_id
        WHERE pl.plantilla_id NOT IN (
          SELECT oe.plantilla_id
          FROM official_employment oe
          JOIN personnel p ON p.personnel_id = oe.personnel_id
          WHERE p.deleted_at IS NULL
        )
        ORDER BY pos.position_code, pl.item_number`),
        pool.query(`SELECT pl.plantilla_id, pos.position_id, pos.position_code, pos.position_title,
        pl.item_number, pl.plantilla_year, pl.salary_grade AS salary_grade_value,
        ac.area_code_number AS area_code, ac.area_name,
        atc.area_initial AS area_type_code, atc.area_type_name,
        plv.position_level_initial AS position_level_code, plv.position_level_name,
        ppa.ppa_attribution_id, ppa.attribute_value AS p_pa_attribute,
        pl.operating_unit_id, ou.operating_unit_name,
        pl.place_assignment_id AS place_id, pa2.place_name AS plantilla_place_name,
        'OSEC-DOTrB' AS office_code
        FROM plantilla_information pl
        JOIN positions pos ON pos.position_id = pl.position_id
        LEFT JOIN area_code ac ON ac.area_id = pl.area_id
        LEFT JOIN area_type_code atc ON atc.area_type_id = pl.area_type_id
        LEFT JOIN position_level plv ON plv.position_level_id = pl.position_level_id
        LEFT JOIN ppa_attribution ppa ON ppa.ppa_attribution_id = pl.ppa_attribution_id
        LEFT JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id
        LEFT JOIN place_assignment pa2 ON pa2.place_assignment_id = pl.place_assignment_id
        ORDER BY pos.position_code, pl.item_number`),
        pool.query(`SELECT pos.position_id, pos.position_code, pos.position_title
        FROM positions pos
        ORDER BY pos.position_title`),
    ]);
      res.json({ employmentStatuses, operatingUnits, placesOfAssignment, vacantPlantillaItems, plantillaItems, positions });
  } catch (err) { res.status(500).json({ error: err.message }); }
};

// =========================================================================
// DELETE EMPLOYEE (soft delete)
// =========================================================================

exports.deleteEmployee = async (req, res) => {
  try {
    // Soft delete — sets deleted_at; related rows stay intact so the
    // employee's history can be restored later.
    const [result] = await pool.query(
      'UPDATE personnel SET deleted_at = NOW() WHERE personnel_id = ? AND deleted_at IS NULL',
      [req.params.id]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Employee not found' });
    res.json({ message: 'Employee deleted successfully' });
  } catch (err) { res.status(500).json({ error: err.message }); }
};

// =========================================================================
// UPDATE EMPLOYEE
// =========================================================================

exports.updateEmployee = async (req, res) => {
  try {
    const b = req.body;
    // 1) Update basic personnel fields.
    const [result] = await pool.query(`UPDATE personnel SET
        first_name = ?, middle_name = ?, last_name = ?, sex = ?, date_of_birth = ?,
        civil_status = ?, citizenship = ?, tin_number = ?
       WHERE personnel_id = ?`,
      [b.first_name, b.middle_name || null, b.last_name, b.sex, b.date_of_birth,
       b.civil_status_code || null, b.citizenship_code || null, b.tin || null, req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Employee not found' });

    // 2) If a new plantilla item was chosen, re-point the official employment.
    if (b.plantillaId) {
      const [[plantilla]] = await pool.query(
        'SELECT plantilla_id FROM plantilla_information WHERE plantilla_id = ?',
        [b.plantillaId]
      );
      if (!plantilla) return res.status(400).json({ error: 'Selected Plantilla Item not found' });

      const [employmentResult] = await pool.query(
        'UPDATE official_employment SET plantilla_id = ? WHERE personnel_id = ?',
        [b.plantillaId, req.params.id]
      );
      if (!employmentResult.affectedRows) return res.status(400).json({ error: 'Employee has no official employment record' });
    }
    res.json({ message: 'Employee updated successfully' });
  } catch (err) { res.status(500).json({ error: err.message }); }
};

// =========================================================================
// SERVICE RECORD — GET HISTORY
// =========================================================================

exports.getServiceRecordHistory = async (req, res) => {
  try {
    // Full service history for one employee with status, station, and
    // position title resolved for display.
    const [rows] = await pool.query(
      `SELECT sr.*, es.status_name AS status, sr.station_name AS station, pos.position_title
      FROM service_record sr
      JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
      LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
      LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
      LEFT JOIN positions pos ON pos.position_id = pl.position_id
      WHERE oe.personnel_id = ?
      ORDER BY sr.date_from, sr.service_record_id`, [req.params.id]);
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
};

// =========================================================================
// SERVICE RECORD — APPEND (promotion / new entry)
// =========================================================================

exports.appendServiceRecord = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const b = req.body;
    const dateFrom = b.dateFrom && String(b.dateFrom).trim();

    // Load the employee's official employment row for the plantilla/step links.
    const [[employment]] = await connection.query(
      'SELECT official_employment_id FROM official_employment WHERE personnel_id = ?',
      [req.params.id]
    );
    if (!employment) return res.status(400).json({ error: 'Employee has no official employment record' });

    await connection.beginTransaction();

    // Resolve employment status by id or status name.
    let employmentStatusId = b.employmentStatusId || null;
    if (!employmentStatusId && b.employmentStatusName) {
      const [[status]] = await connection.query(
        'SELECT employment_status_id FROM employment_statuses WHERE status_name = ?',
        [b.employmentStatusName]
      );
      employmentStatusId = status?.employment_status_id || null;
    }

    let designation = b.designation || null;
    let salary = nullableSalary(b.salary);
    let stationName = b.stationName || null;

    // If promoting to a plantilla item, prefill designation/station from
    // that item and update the official_employment link + step. Salary is
    // NOT taken from the item's salary grade — a grade number is not an
    // annual salary amount, so the salary carries over instead.
    if (b.plantillaId) {
      const [[plantilla]] = await connection.query(
        `SELECT pos.position_title, pa.place_name AS place_name
         FROM plantilla_information pl
         JOIN positions pos ON pos.position_id = pl.position_id
         LEFT JOIN place_assignment pa ON pa.place_assignment_id = pl.place_assignment_id
         WHERE pl.plantilla_id = ?`,
        [b.plantillaId]
      );
      if (plantilla) {
        designation = designation || plantilla.position_title;
        stationName = stationName || plantilla.place_name || null;
      }

      await connection.query(
        'UPDATE official_employment SET plantilla_id = ?, step = ? WHERE official_employment_id = ?',
        [b.plantillaId, b.step || 1, employment.official_employment_id]
      );
    } else if (b.step) {
      await connection.query(
        'UPDATE official_employment SET step = ? WHERE official_employment_id = ?',
        [b.step, employment.official_employment_id]
      );
    }

    // Find the currently-open record so it can be closed out first, and so
    // any value not supplied by the caller can carry over from it.
    const [[openRecord]] = await connection.query(
      `SELECT service_record_id, designation, salary, employment_status_id,
              station_name,
              DATE_FORMAT(date_from, '%Y-%m-%d') AS date_from_iso
       FROM service_record
       WHERE official_employment_id = ? AND date_to IS NULL
       ORDER BY date_from DESC, service_record_id DESC
       LIMIT 1 FOR UPDATE`,
      [employment.official_employment_id]
    );
    if (!openRecord) {
      await connection.rollback();
      return res.status(400).json({ error: 'Employee has no open service record to close' });
    }

    // The ledger must stay chronological: the promotion date cannot precede
    // the open record's start date, otherwise closing it a day earlier would
    // produce an inverted date range.
    if (openRecord.date_from_iso && String(dateFrom) < openRecord.date_from_iso) {
      await connection.rollback();
      return res.status(400).json({
        error: `Promotion date cannot be earlier than the current service record's start date (${openRecord.date_from_iso}).`,
      });
    }

    // Carry over anything still unset from the open record so a promotion
    // without a plantilla item (same position / step increment) still
    // produces a complete service record row that matches the old one.
    designation = designation || openRecord.designation || null;
    salary = salary ?? openRecord.salary ?? null;
    stationName = stationName || openRecord.station_name || null;
    employmentStatusId = employmentStatusId || openRecord.employment_status_id || null;

    // Close out the open record one day before the new entry's start date.
    await connection.query(
      'UPDATE service_record SET date_to = DATE_SUB(?, INTERVAL 1 DAY) WHERE service_record_id = ?',
      [dateFrom, openRecord.service_record_id]
    );

    // Insert the new (open) service record row.
    const [newRecord] = await connection.query(
      `INSERT INTO service_record
       (official_employment_id, date_from, date_to, designation, employment_status_id,
        salary, station_name, leave_without_pay, separation_date, separation_cause)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
      [employment.official_employment_id, dateFrom, designation, employmentStatusId, salary,
       stationName, b.leaveWithoutPay || 'None', b.separationDate || null, b.separationCause || null]
    );

    // The Original Appointment is an explicit flag: when the new record is
    // flagged, move the one-per-employee flag onto it.
    if (b.isOriginalAppointment) {
      await connection.query(
        'UPDATE service_record SET is_original_appointment = 0 WHERE official_employment_id = ? AND service_record_id <> ?',
        [employment.official_employment_id, newRecord.insertId]
      );
      await connection.query(
        'UPDATE service_record SET is_original_appointment = 1 WHERE service_record_id = ?',
        [newRecord.insertId]
      );
    }

    await connection.commit();
    res.status(201).json({ message: 'Service record appended successfully' });
  } catch (err) {
    await connection.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    connection.release();
  }
};

// =========================================================================
// SERVICE RECORD — ADD PREVIOUS (historical entries)
// =========================================================================

exports.addPreviousServiceRecord = async (req, res) => {
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    const records = Array.isArray(req.body.records) ? req.body.records : [];

    // Trim date strings before insert. Blank dates are normalized to null:
    // MySQL strict mode rejects '' for a DATE column, and a blank Date From
    // is legitimate for legacy records whose start date is unknown.
    const normalizedRecords = records.map((record) => ({
      ...record,
      dateFrom: (record.dateFrom && String(record.dateFrom).trim()) || null,
      dateTo: (record.dateTo && String(record.dateTo).trim()) || null,
    }));

    const [[employment]] = await connection.query(
      'SELECT official_employment_id FROM official_employment WHERE personnel_id = ?',
      [req.params.id]
    );
    if (!employment) return res.status(400).json({ error: 'Employee has no official employment record' });

    await connection.beginTransaction();
    transactionStarted = true;

    // Insert each historical record sequentially inside the transaction.
    const insertedIds = [];
    for (const record of normalizedRecords) {
      const stationName = (record.station ?? record.placeOfAssignment ?? '').trim() || null;

      // Resolve employment status by id or by matching name.
      let employmentStatusId = record.employmentStatusId || null;
      if (!employmentStatusId && record.employmentStatusName) {
        const [[status]] = await connection.query(
          'SELECT employment_status_id FROM employment_statuses WHERE status_name = ?',
          [record.employmentStatusName]
        );
        employmentStatusId = status?.employment_status_id || null;
      }

      const [result] = await connection.query(
        `INSERT INTO service_record
         (official_employment_id, date_from, date_to, designation, employment_status_id,
          salary, station_name, leave_without_pay, separation_date, separation_cause)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          employment.official_employment_id,
          record.dateFrom,
          record.dateTo || null,
          record.designation,
          employmentStatusId,
          nullableSalary(record.salary),
          stationName,
          record.leaveWithoutPay || 'None',
          record.separationDate || null,
          record.separationCause || null,
        ]
      );
      insertedIds.push(result.insertId);
    }

    // Ledger rule: a record with no end date means "Present" — it ends the
    // day before the next record starts. When the batch adds dated records,
    // close every still-open record that now has a successor; the newest
    // record stays open and displays as "Present" in the UI. Encoded end
    // dates are never overwritten, so real gaps (e.g. separated service)
    // are preserved.
    const batchHasDates = normalizedRecords.some((record) => record.dateFrom);
    if (batchHasDates) {
      await connection.query(
        `UPDATE service_record sr
         JOIN (
           SELECT a.service_record_id,
                  (SELECT MIN(b.date_from) FROM service_record b
                   WHERE b.official_employment_id = a.official_employment_id
                     AND b.date_from > a.date_from) AS next_from
           FROM service_record a
           WHERE a.official_employment_id = ?
             AND a.date_to IS NULL
             AND a.date_from IS NOT NULL
         ) open_record ON open_record.service_record_id = sr.service_record_id
         SET sr.date_to = DATE_SUB(open_record.next_from, INTERVAL 1 DAY)
         WHERE open_record.next_from IS NOT NULL`,
        [employment.official_employment_id]
      );
    }

    // Honor an explicit Original Appointment flag within the batch — but only
    // when the employee has no Original Appointment yet. Moving an existing
    // flag is an edit-table action, so it is rejected here.
    const flaggedIndex = normalizedRecords.findIndex((record) => record.isOriginalAppointment);
    if (flaggedIndex !== -1 && insertedIds[flaggedIndex]) {
      const [[existingFlag]] = await connection.query(
        'SELECT service_record_id FROM service_record WHERE official_employment_id = ? AND is_original_appointment = 1 LIMIT 1',
        [employment.official_employment_id]
      );
      if (existingFlag) {
        await connection.rollback();
        return res.status(409).json({
          error: 'This employee already has an Original Appointment. Edit the flagged record and move the flag there instead.',
        });
      }
      await connection.query(
        'UPDATE service_record SET is_original_appointment = 1 WHERE service_record_id = ?',
        [insertedIds[flaggedIndex]]
      );
    }

    await connection.commit();
    res.status(201).json({ message: 'Previous service records added successfully', serviceRecordIds: insertedIds });
  } catch (err) {
    if (transactionStarted) await connection.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    connection.release();
  }
};

// =========================================================================
// SERVICE RECORD — UPDATE ONE ENTRY
// =========================================================================

exports.updateServiceRecord = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const b = req.body;
    await connection.beginTransaction();

    const [result] = await connection.query(
      `UPDATE service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       SET sr.date_from = ?,
           sr.date_to = ?,
           sr.designation = ?,
           sr.employment_status_id = ?,
           sr.salary = ?,
           sr.station_name = ?,
           sr.leave_without_pay = ?,
           sr.separation_date = ?,
           sr.separation_cause = ?
       WHERE sr.service_record_id = ? AND oe.personnel_id = ?`,
      [
        b.date_from,
        b.date_to || null,
        b.designation || null,
        b.employment_status_id || null,
        nullableSalary(b.salary),
        b.place_name?.toString().trim() || null,
        b.leave_without_pay || 'None',
        b.separation_date || null,
        b.separation_cause || null,
        req.params.srId,
        req.params.id,
      ]
    );

    if (!result.affectedRows) {
      await connection.rollback();
      return res.status(404).json({ error: 'Service record entry not found' });
    }

    // Explicitly marking this entry as the Original Appointment moves the
    // one-per-employee flag onto it. Clearing is not allowed here (the flag
    // moves by marking a different record instead) so an employee never ends
    // up without an Original Appointment.
    if (b.is_original_appointment) {
      const [[entry]] = await connection.query(
        'SELECT official_employment_id FROM service_record WHERE service_record_id = ?',
        [req.params.srId]
      );
      if (entry) {
        await connection.query(
          'UPDATE service_record SET is_original_appointment = 0 WHERE official_employment_id = ? AND service_record_id <> ?',
          [entry.official_employment_id, req.params.srId]
        );
        await connection.query(
          'UPDATE service_record SET is_original_appointment = 1 WHERE service_record_id = ?',
          [req.params.srId]
        );
      }
    }

    await connection.commit();
    res.json({ message: 'Service record updated successfully' });
  } catch (err) {
    await connection.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    connection.release();
  }
};

// =========================================================================
// SERVICE RECORD — DELETE ONE ENTRY
// =========================================================================

exports.deleteServiceRecord = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    // The Original Appointment is an explicit flag on the service record.
    // The flagged row is protected from deletion while other records exist so
    // the employee never accidentally loses their Original Appointment; if no
    // row is flagged (legacy data), the earliest record is protected instead.
    // When it is the LAST remaining record, deletion is allowed so an
    // employee's history can be fully cleared and re-encoded.
    const [[protectedRecord]] = await connection.query(
      `SELECT sr.service_record_id, sr.is_original_appointment,
              (SELECT COUNT(*) FROM service_record sr2
               JOIN official_employment oe2 ON oe2.official_employment_id = sr2.official_employment_id
               WHERE oe2.personnel_id = ?) AS total_records
       FROM service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       WHERE oe.personnel_id = ?
       ORDER BY sr.is_original_appointment DESC, sr.date_from ASC, sr.service_record_id ASC
       LIMIT 1`,
      [req.params.id, req.params.id]
    );
    const isLastRecord = protectedRecord && Number(protectedRecord.total_records) <= 1;
    if (protectedRecord && !isLastRecord && String(protectedRecord.service_record_id) === String(req.params.srId)) {
      await connection.rollback();
      return res.status(400).json({
        error: protectedRecord.is_original_appointment
          ? "This record is the employee's Original Appointment. Delete the other records first, or mark a different record as the Original Appointment."
          : "The earliest service record is protected because the employee has no flagged Original Appointment. Delete the other records first.",
      });
    }

    // Capture the target before deleting so we know whether it was the open
    // ("Present") row and which employment it belonged to.
    const [[target]] = await connection.query(
      `SELECT sr.service_record_id, sr.official_employment_id, sr.date_to
       FROM service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       WHERE sr.service_record_id = ? AND oe.personnel_id = ?`,
      [req.params.srId, req.params.id]
    );
    if (!target) {
      await connection.rollback();
      return res.status(404).json({ error: 'Service record entry not found' });
    }

    // Delete a single entry, scoped to the given employee.
    const [result] = await connection.query(
      `DELETE sr FROM service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       WHERE sr.service_record_id = ? AND oe.personnel_id = ?`,
      [req.params.srId, req.params.id]
    );
    if (!result.affectedRows) {
      await connection.rollback();
      return res.status(404).json({ error: 'Service record entry not found' });
    }

    // Backlog rule: the ledger should always end with an open ("Present")
    // record. After a delete, if no open record remains, the latest remaining
    // record is promoted back to Present by clearing its end date. This covers
    // deleting the Present row (the previous entry extends to Present) as well
    // as any other delete that would leave the history without a current entry.
    const [[openRow]] = await connection.query(
      `SELECT service_record_id FROM service_record
       WHERE official_employment_id = ? AND date_to IS NULL
       ORDER BY date_from DESC, service_record_id DESC
       LIMIT 1`,
      [target.official_employment_id]
    );
    if (!openRow) {
      const [[latest]] = await connection.query(
        `SELECT service_record_id FROM service_record
         WHERE official_employment_id = ?
         ORDER BY date_from DESC, service_record_id DESC
         LIMIT 1`,
        [target.official_employment_id]
      );
      if (latest) {
        await connection.query(
          'UPDATE service_record SET date_to = NULL WHERE service_record_id = ?',
          [latest.service_record_id]
        );
      }
    }

    await connection.commit();
    res.json({ message: 'Service record deleted successfully' });
  } catch (err) {
    await connection.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    connection.release();
  }
};

// =========================================================================
// DASHBOARD STATISTICS
// =========================================================================

exports.getDashboardStats = async (req, res) => {
  try {
    // Aggregate statistics + chart data for the dashboard homepage.
    const [
      [[{ totalEmployees }]],
      [[{ permanent }]],
      [[{ vacantPlantilla }]],
      [[{ promotions }]],
      [employeeStatus],
      [placesOfAssignment],
      [gender],
      [upcomingBirthdays],
      [recentPromotions],
    ] = await Promise.all([
      // Headline counters.
      pool.query("SELECT COUNT(*) AS totalEmployees FROM personnel WHERE deleted_at IS NULL"),
      pool.query(`SELECT COUNT(*) AS permanent FROM personnel
        WHERE employment_type = 'Official' AND deleted_at IS NULL`),
      // Plantillas not held by any non-deleted official employee.
      pool.query(`SELECT COUNT(*) AS vacantPlantilla FROM plantilla_information
        WHERE plantilla_id NOT IN (
          SELECT oe.plantilla_id
          FROM official_employment oe
          JOIN personnel p ON p.personnel_id = oe.personnel_id
          WHERE p.deleted_at IS NULL
        )`),
      // Service records opened this calendar year.
      pool.query(`SELECT COUNT(*) AS promotions FROM service_record
        WHERE date_from >= DATE_FORMAT(NOW(), '%Y-01-01')`),
      // Chart: active employees grouped by their current employment status.
      pool.query(`
        SELECT COALESCE(es.status_name, 'Unspecified') AS label, COUNT(DISTINCT p.personnel_id) AS count
        FROM personnel p
        LEFT JOIN official_employment oe ON oe.personnel_id = p.personnel_id
        LEFT JOIN service_record sr ON sr.official_employment_id = oe.official_employment_id
          AND sr.service_record_id = (
            SELECT MAX(sr_latest.service_record_id)
            FROM service_record sr_latest
            WHERE sr_latest.official_employment_id = oe.official_employment_id
          )
        LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
        WHERE p.deleted_at IS NULL
        GROUP BY COALESCE(es.status_name, 'Unspecified')
        ORDER BY count DESC, label
      `),
      // Chart: active employees grouped by their current place of assignment.
      pool.query(`
        SELECT COALESCE(NULLIF(sr.station_name, ''), 'Unassigned') AS label, COUNT(DISTINCT p.personnel_id) AS count
        FROM personnel p
        LEFT JOIN official_employment oe ON oe.personnel_id = p.personnel_id
        LEFT JOIN service_record sr ON sr.official_employment_id = oe.official_employment_id
          AND sr.service_record_id = (
            SELECT MAX(sr_latest.service_record_id)
            FROM service_record sr_latest
            WHERE sr_latest.official_employment_id = oe.official_employment_id
          )
        WHERE p.deleted_at IS NULL
        GROUP BY COALESCE(NULLIF(sr.station_name, ''), 'Unassigned')
        ORDER BY count DESC, label
      `),
      // Chart: active employees grouped by sex.
      pool.query(`
        SELECT COALESCE(NULLIF(p.sex, ''), 'Unspecified') AS label, COUNT(*) AS count
        FROM personnel p
        WHERE p.deleted_at IS NULL
        GROUP BY COALESCE(NULLIF(p.sex, ''), 'Unspecified')
        ORDER BY count DESC, label
      `),
      // Upcoming birthdays (next 6, wrapping the year).
      // Builds each employee's birthday in the current year, clamping Feb 29
      // to Feb 28 on non-leap years (STR_TO_DATE would otherwise return NULL
      // and break the sort), then rolls past dates forward one year so the
      // order is by true next occurrence.
      pool.query(`
        SELECT
          b.id, b.name, b.position, b.sex,
          DATE_FORMAT(b.date_of_birth, '%M %e') AS date
        FROM (
          SELECT
            p.personnel_id AS id,
            CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name) AS name,
            p.sex,
            COALESCE(pos.position_title, '—') AS position,
            p.date_of_birth,
            DATE(CONCAT(
              YEAR(CURDATE()), '-',
              LPAD(MONTH(p.date_of_birth), 2, '0'), '-',
              LEAST(
                DAY(p.date_of_birth),
                DAY(LAST_DAY(CONCAT(YEAR(CURDATE()), '-', LPAD(MONTH(p.date_of_birth), 2, '0'), '-01')))
              )
            )) AS this_year_bd
          FROM personnel p
          LEFT JOIN official_employment oe ON oe.personnel_id = p.personnel_id
          LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
          LEFT JOIN positions pos ON pos.position_id = pl.position_id
          WHERE p.deleted_at IS NULL AND p.date_of_birth IS NOT NULL
        ) b
        ORDER BY
          CASE
            WHEN b.this_year_bd >= CURDATE() THEN b.this_year_bd
            ELSE DATE_ADD(b.this_year_bd, INTERVAL 1 YEAR)
          END,
          b.name
        LIMIT 6
      `),
      // Latest 5 promotion/service-record entries for the "Recent Promotions" list.
      pool.query(`
        SELECT
          sr.service_record_id AS id,
          CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name) AS name,
          p.sex,
          COALESCE(sr.designation, pos.position_title, '—') AS position,
          DATE_FORMAT(sr.date_from, '%M %e, %Y') AS date
        FROM service_record sr
        JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
        JOIN personnel p ON p.personnel_id = oe.personnel_id
        LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
        LEFT JOIN positions pos ON pos.position_id = pl.position_id
        WHERE p.deleted_at IS NULL
        ORDER BY sr.date_from DESC, sr.service_record_id DESC
        LIMIT 5
      `),
    ]);

    res.json({
      statistics: { totalEmployees, permanent, vacantPlantilla, promotions },
      employeeStatus,
      placesOfAssignment,
      gender,
      upcomingBirthdays,
      recentPromotions,
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
};