const pool = require("../config/db").pool;

// Shared full-detail query, reused by getEmployeeById
// BEFORE
// BEFORE (current state)
// AFTER
const BASE_EMPLOYEE_QUERY = `
  SELECT 
    e.employee_id,
    pi.last_name,
    pi.first_name,
    pi.middle_name,
    pi.sex,
    pi.civil_status_code,
    pi.citizenship_code,
    pi.date_of_birth,
    pi.tin,
    pi.eligibility,
    ci.email_address,
    ci.mobile_number,
    ci.residential_address,
    ai.origin_appointment,
    ai.last_promotion,
    ai.employment_status_code,
    es.employment_status_name,
    CONCAT(pl.office_code, '-', pos.position_code, '-', pl.item_number, '-', pl.plantilla_year) AS plantilla_item_no,
    pl.office_code,
    pl.plantilla_year,
    pl.step,
    pl.position_id,
    pos.position_code,
    pos.position_title,
    sg.salary_grade_value AS salary_grade,
    pl.area_code,
    a.area_name,
    pl.area_type_code,
    at.area_type_name,
    pl.position_level_code,
    plv.position_level_name,
    asg.p_pa_attribute,
    asg.operating_unit_id,
    ou.operating_unit_name,
    asg.place_id,
    poa.place_name
  FROM employees e
  JOIN personal_information pi ON pi.employee_id = e.employee_id
  LEFT JOIN contact_information ci ON ci.employee_id = e.employee_id
  JOIN appointment_information ai ON ai.employee_id = e.employee_id
  JOIN employment_statuses es ON es.employment_status_code = ai.employment_status_code
  JOIN plantilla_information pl ON pl.employee_id = e.employee_id
  JOIN positions pos ON pos.position_id = pl.position_id
  JOIN salary_grades sg ON sg.salary_grade_id = pl.salary_grade_id
  LEFT JOIN areas a ON a.area_id = pl.area_code
  JOIN area_types at ON at.area_type_code = pl.area_type_code
  JOIN position_levels plv ON plv.position_level_code = pl.position_level_code
  JOIN assignment_information asg ON asg.employee_id = e.employee_id
  JOIN operating_units ou ON ou.operating_unit_id = asg.operating_unit_id
  JOIN places_of_assignment poa ON poa.place_id = asg.place_id
`;
// POST /employees
//
// Every hire fills an existing vacant plantilla_information row
// (employee_id IS NULL) — there's no "create a brand-new item" path.
// step is user-entered at hire time (the item's pre-loaded step from the
// plantilla import is just a starting default, not necessarily what the new
// hire starts at), so it gets written into plantilla_information here too.
// operatingUnit / placeOfAssignment are optional overrides for
// assignment_information — if omitted, the item's own home location is used.
exports.createEmployee = async (req, res) => {
  const connection = await pool.getConnection();

  try {
    const {
      lastName,
      firstName,
      middleName,
      sex,
      civilStatus,
      citizenship,
      dateOfBirth,
      tin,
      eligibility,
      emailAddress,
      mobileNumber,
      residentialAddress,
      dateOriginalAppointment,
      dateOfLastPromotion,
      status,
      plantillaId,
      step,
      ppaAttribution,
      operatingUnit,
      placeOfAssignment,
    } = req.body;

    const [existingEmployee] = await connection.query(
      `SELECT employee_id FROM personal_information
       WHERE first_name = ?
       AND last_name = ?`,
      [firstName, lastName],
    );

    if (existingEmployee.length > 0) {
      return res.status(409).json({ error: "This employee already exists" });
    }

    const [existingTin] = await connection.query(
      "SELECT * FROM personal_information WHERE tin = ?",
      [tin],
    );

    if (existingTin.length > 0) {
      return res
        .status(409)
        .json({ error: "An employee with this TIN already exists" });
    }

    if (emailAddress) {
      const [existingEmail] = await connection.query(
        "SELECT * FROM contact_information WHERE email_address = ?",
        [emailAddress],
      );
      if (existingEmail.length > 0) {
        return res.status(409).json({
          error: "An employee with this email address already exists",
        });
      }
    }

    if (mobileNumber) {
      const [existingMobile] = await connection.query(
        "SELECT * FROM contact_information WHERE mobile_number = ?",
        [mobileNumber],
      );
      if (existingMobile.length > 0) {
        return res.status(409).json({
          error: "An employee with this mobile number already exists",
        });
      }
    }

    // Confirm the item is still vacant before opening the transaction. Also
    // re-checked with an UPDATE guard below to close the race window.
    const [plantillaRows] = await connection.query(
      `SELECT plantilla_id, place_id, operating_unit_id
       FROM plantilla_information
       WHERE plantilla_id = ? AND employee_id IS NULL`,
      [plantillaId],
    );

    if (plantillaRows.length === 0) {
      return res.status(409).json({
        error: "That plantilla item is no longer vacant, or does not exist",
      });
    }

    const plantillaRow = plantillaRows[0];

    await connection.beginTransaction();

    const [result] = await connection.query(`INSERT INTO employees VALUES()`);
    const employeeId = result.insertId;

    await connection.query(
      `INSERT INTO personal_information (
        employee_id,
        last_name,
        first_name,
        middle_name,
        sex,
        civil_status_code,
        citizenship_code,
        date_of_birth,
        tin,
        eligibility
      ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        employeeId,
        lastName,
        firstName,
        middleName,
        sex,
        civilStatus,
        citizenship,
        dateOfBirth,
        tin,
        eligibility,
      ],
    );

    await connection.query(
      `INSERT INTO contact_information (
        employee_id,
        email_address,
        mobile_number,
        residential_address
      ) VALUES(?, ?, ?, ?)`,
      [employeeId, emailAddress, mobileNumber, residentialAddress],
    );

    await connection.query(
      `INSERT INTO appointment_information(
        employee_id,
        origin_appointment,
        last_promotion,
        employment_status_code
      ) VALUES(?, ?, ?, ?)`,
      [employeeId, dateOriginalAppointment, dateOfLastPromotion, status],
    );

    const [updateResult] = await connection.query(
      `UPDATE plantilla_information
       SET employee_id = ?, step = ?
       WHERE plantilla_id = ? AND employee_id IS NULL`,
      [employeeId, step, plantillaId],
    );

    if (updateResult.affectedRows === 0) {
      const raceErr = new Error(
        "That plantilla item was just filled by someone else. Please pick another.",
      );
      raceErr.code = "ITEM_TAKEN";
      throw raceErr;
    }

    // Default the employee's assignment location to the item's own home
    // location unless the form explicitly overrode it (e.g. a detail assignment)
    const finalOperatingUnit = operatingUnit || plantillaRow.operating_unit_id;
    const finalPlace = placeOfAssignment || plantillaRow.place_id;

    await connection.query(
      `INSERT INTO assignment_information(
        employee_id,
        place_id,
        operating_unit_id,
        p_pa_attribute
      ) VALUES(?, ?, ?, ?)`,
      [employeeId, finalPlace, finalOperatingUnit, ppaAttribution],
    );

    await connection.commit();

    res.status(201).json({
      message: "Employee created successfully",
      employeeId,
    });
  } catch (err) {
    if (connection) {
      await connection.rollback();
    }
    if (err.code === "ITEM_TAKEN") {
      return res.status(409).json({ error: err.message });
    }
    if (err.code === "ER_DUP_ENTRY") {
      return res
        .status(409)
        .json({ error: "Duplicate TIN, email, mobile number, or employee" });
    }
    if (err.code === "ER_NO_REFERENCED_ROW_2") {
      return res.status(400).json({
        error:
          "One of the selected values (operating unit or place) does not exist",
      });
    }
    res.status(500).json({ error: err.message });
  } finally {
    connection.release();
  }
};

exports.deleteEmployee = async (req, res) => {
  const { id } = req.params;

  try {
    const [result] = await pool.query(
      `UPDATE employees SET is_deleted = 1, deleted_at = NOW() WHERE employee_id = ? AND is_deleted = 0`,
      [id],
    );

    if (result.affectedRows === 0) {
      return res
        .status(404)
        .json({ error: "Employee not found or already deleted" });
    }

    res.status(200).json({ message: "Employee deleted successfully" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET /employees — trimmed list, with optional ?lastName= search
exports.getAllEmployees = async (req, res) => {
  const { lastName } = req.query;

  try {
    let query = `
      SELECT 
        e.employee_id,
        CONCAT(pl.office_code, '-', pos.position_code, '-', pl.item_number, '-', pl.plantilla_year) AS plantilla_item_no,
        pos.position_title,
        CONCAT(pi.first_name, ' ', 
               COALESCE(CONCAT(pi.middle_name, ' '), ''), 
               pi.last_name) AS full_name,
        ou.operating_unit_name,
        poa.place_name,
        pi.sex,
        ai.origin_appointment,
        es.employment_status_name
      FROM employees e
      JOIN personal_information pi ON pi.employee_id = e.employee_id
      JOIN appointment_information ai ON ai.employee_id = e.employee_id
      JOIN employment_statuses es ON es.employment_status_code = ai.employment_status_code
      JOIN plantilla_information pl ON pl.employee_id = e.employee_id
      JOIN positions pos ON pos.position_id = pl.position_id
      JOIN assignment_information asg ON asg.employee_id = e.employee_id
      JOIN operating_units ou ON ou.operating_unit_id = asg.operating_unit_id
      JOIN places_of_assignment poa ON poa.place_id = asg.place_id
      WHERE e.is_deleted = 0
    `;
    const params = [];

    if (lastName) {
      query += ` AND pi.last_name LIKE ?`;
      params.push(`%${lastName}%`);
    }

    const [rows] = await pool.query(query, params);
    res.status(200).json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET /employees/:id — full detail for one employee
exports.getEmployeeById = async (req, res) => {
  const { id } = req.params;

  try {
    const [rows] = await pool.query(
      `${BASE_EMPLOYEE_QUERY} WHERE e.employee_id = ? AND e.is_deleted = 0`,
      [id],
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: "Employee not found" });
    }

    res.status(200).json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET /employees/dropdowns — fetches all lookup table options needed by the Add Employee form
//
// vacantPlantillaItems is the list a user picks from — every plantilla_information
// row with employee_id IS NULL — with everything needed to auto-fill the rest
// of the form (position, salary grade, area type, level, home location).
exports.getDropdownOptions = async (req, res) => {
  try {
    const [positions] = await pool.query(
      "SELECT position_id, position_code, position_title FROM positions",
    );
    const [areaTypes] = await pool.query(
      "SELECT area_type_code, area_type_name FROM area_types",
    );
    const [positionLevels] = await pool.query(
      "SELECT position_level_code, position_level_name FROM position_levels",
    );
    const [operatingUnits] = await pool.query(
      "SELECT operating_unit_id, operating_unit_name FROM operating_units",
    );
    const [placesOfAssignment] = await pool.query(
      "SELECT place_id, place_name FROM places_of_assignment",
    );
    const [employmentStatuses] = await pool.query(
      "SELECT employment_status_code, employment_status_name FROM employment_statuses",
    );
    const [vacantPlantillaItems] = await pool.query(
      `-- AFTER (add pl.area_code, join areas, select a.area_name)
SELECT
          pl.plantilla_id,
          pl.office_code,
          pl.item_number,
          pl.plantilla_year,
          pos.position_id,
          pos.position_code,
          pos.position_title,
          sg.salary_grade_value,
          pl.step,
          pl.area_code,
          a.area_name,
          pl.area_type_code,
          at.area_type_name,
          pl.position_level_code,
          plv.position_level_name,
          pl.place_id,
          poa.place_name,
          pl.operating_unit_id,
          ou.operating_unit_name
        FROM plantilla_information pl
        JOIN positions pos ON pos.position_id = pl.position_id
        JOIN salary_grades sg ON sg.salary_grade_id = pl.salary_grade_id
        LEFT JOIN areas a ON a.area_id = pl.area_code
        JOIN area_types at ON at.area_type_code = pl.area_type_code
        JOIN position_levels plv ON plv.position_level_code = pl.position_level_code
        LEFT JOIN places_of_assignment poa ON poa.place_id = pl.place_id
        LEFT JOIN operating_units ou ON ou.operating_unit_id = pl.operating_unit_id
        WHERE pl.employee_id IS NULL
        ORDER BY pl.item_number`,
    );

    res.status(200).json({
      positions,
      areaTypes,
      positionLevels,
      operatingUnits,
      placesOfAssignment,
      employmentStatuses,
      vacantPlantillaItems,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

//  GET /dashboard — aggregated stats for the Overview page
exports.getDashboardStats = async (req, res) => {
  try {
    // ---- KPI cards ----
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM employees WHERE is_deleted = 0`,
    );

    const [[{ permanent }]] = await pool.query(
      `SELECT COUNT(*) AS permanent
       FROM employees e
       JOIN appointment_information ai ON ai.employee_id = e.employee_id
       JOIN employment_statuses es ON es.employment_status_code = ai.employment_status_code
       WHERE e.is_deleted = 0 AND LOWER(es.employment_status_name) LIKE '%perman%'`,
    );

    const [[{ promotions }]] = await pool.query(
      `SELECT COUNT(*) AS promotions
       FROM employees e
       JOIN appointment_information ai ON ai.employee_id = e.employee_id
       WHERE e.is_deleted = 0
         AND ai.last_promotion IS NOT NULL
         AND YEAR(ai.last_promotion) = YEAR(CURDATE())`,
    );

    const [[{ vacantPlantilla }]] = await pool.query(
      `SELECT COUNT(*) AS vacantPlantilla FROM plantilla_information WHERE employee_id IS NULL`,
    );

    // ---- Employee Status distribution ----
    const [employeeStatus] = await pool.query(
      `SELECT es.employment_status_name AS label, COUNT(*) AS count
       FROM employees e
       JOIN appointment_information ai ON ai.employee_id = e.employee_id
       JOIN employment_statuses es ON es.employment_status_code = ai.employment_status_code
       WHERE e.is_deleted = 0
       GROUP BY es.employment_status_name`,
    );

    // ---- Operating Units distribution ----
    const [operatingUnits] = await pool.query(
      `SELECT ou.operating_unit_name AS label, COUNT(*) AS count
       FROM employees e
       JOIN assignment_information asg ON asg.employee_id = e.employee_id
       JOIN operating_units ou ON ou.operating_unit_id = asg.operating_unit_id
       WHERE e.is_deleted = 0
       GROUP BY ou.operating_unit_name`,
    );

    // ---- Gender distribution ----
    const [gender] = await pool.query(
      `SELECT pi.sex AS label, COUNT(*) AS count
       FROM employees e
       JOIN personal_information pi ON pi.employee_id = e.employee_id
       WHERE e.is_deleted = 0
       GROUP BY pi.sex`,
    );

    // ---- Upcoming birthdays (next occurrence, wraps into next year) ----
    const [upcomingBirthdays] = await pool.query(
      `SELECT id, name, position, DATE_FORMAT(next_birthday, '%b %d') AS date
       FROM (
         SELECT
           e.employee_id AS id,
           CONCAT(pi.first_name, ' ', pi.last_name) AS name,
           pos.position_title AS position,
           CASE
             WHEN DATE_ADD(pi.date_of_birth, INTERVAL (YEAR(CURDATE()) - YEAR(pi.date_of_birth)) YEAR) < CURDATE()
               THEN DATE_ADD(pi.date_of_birth, INTERVAL (YEAR(CURDATE()) - YEAR(pi.date_of_birth) + 1) YEAR)
             ELSE DATE_ADD(pi.date_of_birth, INTERVAL (YEAR(CURDATE()) - YEAR(pi.date_of_birth)) YEAR)
           END AS next_birthday
         FROM employees e
         JOIN personal_information pi ON pi.employee_id = e.employee_id
         JOIN plantilla_information pl ON pl.employee_id = e.employee_id
         JOIN positions pos ON pos.position_id = pl.position_id
         WHERE e.is_deleted = 0 AND pi.date_of_birth IS NOT NULL
       ) AS bdays
       ORDER BY next_birthday ASC
       LIMIT 6`,
    );

    // ---- Recent promotions ----
    const [recentPromotions] = await pool.query(
      `SELECT
         e.employee_id AS id,
         CONCAT(pi.first_name, ' ', pi.last_name) AS name,
         pos.position_title AS position,
         DATE_FORMAT(ai.last_promotion, '%b %d') AS date
       FROM employees e
       JOIN personal_information pi ON pi.employee_id = e.employee_id
       JOIN appointment_information ai ON ai.employee_id = e.employee_id
       JOIN plantilla_information pl ON pl.employee_id = e.employee_id
       JOIN positions pos ON pos.position_id = pl.position_id
       WHERE e.is_deleted = 0 AND ai.last_promotion IS NOT NULL
       ORDER BY ai.last_promotion DESC
       LIMIT 6`,
    );

    res.status(200).json({
      statistics: {
        totalEmployees: total,
        permanent,
        vacantPlantilla,
        promotions,
      },
      employeeStatus,
      operatingUnits,
      gender,
      upcomingBirthdays,
      recentPromotions,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.updateEmployee = async (req, res) => {
  const { id } = req.params;
  const connection = await pool.getConnection();

  try {
    const [existing] = await connection.query(
      `SELECT employee_id FROM employees WHERE employee_id = ? AND is_deleted = 0`,
      [id],
    );

    if (existing.length === 0) {
      return res.status(404).json({ error: "Employee not found" });
    }

    // Matches the fields the EmployeeProfile edit form actually collects
    // (personalData + contactData) — snake_case, same as the DB columns.
    // Appointment info (origin_appointment, last_promotion, status) is
    // read-only in that UI, so it's intentionally not handled here.
    const {
      first_name: firstName,
      middle_name: middleName,
      last_name: lastName,
      sex,
      date_of_birth: dateOfBirth,
      civil_status_code: civilStatus,
      citizenship_code: citizenship,
      tin,
      eligibility,
      email_address: emailAddress,
      mobile_number: mobileNumber,
      residential_address: residentialAddress,
    } = req.body;

    if (tin) {
      const [existingTin] = await connection.query(
        `SELECT * FROM personal_information WHERE tin = ? AND employee_id != ?`,
        [tin, id],
      );
      if (existingTin.length > 0) {
        return res
          .status(409)
          .json({ error: "An employee with this TIN already exists" });
      }
    }

    if (emailAddress) {
      const [existingEmail] = await connection.query(
        `SELECT * FROM contact_information WHERE email_address = ? AND employee_id != ?`,
        [emailAddress, id],
      );
      if (existingEmail.length > 0) {
        return res.status(409).json({
          error: "An employee with this email address already exists",
        });
      }
    }

    if (mobileNumber) {
      const [existingMobile] = await connection.query(
        `SELECT * FROM contact_information WHERE mobile_number = ? AND employee_id != ?`,
        [mobileNumber, id],
      );
      if (existingMobile.length > 0) {
        return res.status(409).json({
          error: "An employee with this mobile number already exists",
        });
      }
    }

    await connection.beginTransaction();

    await connection.query(
      `UPDATE personal_information SET
        last_name = ?,
        first_name = ?,
        middle_name = ?,
        sex = ?,
        civil_status_code = ?,
        citizenship_code = ?,
        date_of_birth = ?,
        tin = ?,
        eligibility = ?
       WHERE employee_id = ?`,
      [
        lastName,
        firstName,
        middleName,
        sex,
        civilStatus,
        citizenship,
        dateOfBirth,
        tin,
        eligibility,
        id,
      ],
    );

    // contact_information may not have a row yet (it's a LEFT JOIN in
    // BASE_EMPLOYEE_QUERY), so upsert instead of assuming UPDATE will hit a row.
    await connection.query(
      `INSERT INTO contact_information
        (employee_id, email_address, mobile_number, residential_address)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
        email_address = VALUES(email_address),
        mobile_number = VALUES(mobile_number),
        residential_address = VALUES(residential_address)`,
      [id, emailAddress, mobileNumber, residentialAddress],
    );

    await connection.commit();

    res.status(200).json({ message: "Employee updated successfully" });
  } catch (err) {
    if (connection) {
      await connection.rollback();
    }
    if (err.code === "ER_DUP_ENTRY") {
      return res
        .status(409)
        .json({ error: "Duplicate TIN, email, or mobile number" });
    }
    res.status(500).json({ error: err.message });
  } finally {
    connection.release();
  }
};
