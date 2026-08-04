const pool = require('../config/db').pool;

// Shared full-detail query, reused by getEmployeeById (and available if getAllEmployees
// ever needs the full shape again later)
const BASE_EMPLOYEE_QUERY = `
  SELECT 
    e.employee_id,
    pi.last_name,
    pi.first_name,
    pi.middle_name,
    pi.sex,
    pi.date_of_birth,
    pi.tin,
    pi.eligibility,
    ai.origin_appointment,
    ai.last_promotion,
    ai.employment_status_code,
    es.employment_status_name,
    CONCAT('OSEC-DOTrB-', pos.position_code, '-', pl.item_number, '-', pl.plantilla_year) AS plantilla_item_no,
    pl.plantilla_year,
    pl.step,
    pl.position_id,
    pos.position_code,
    pos.position_title,
    pl.salary_grade,
    pl.area_code,
    ac.area_name,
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
  JOIN appointment_information ai ON ai.employee_id = e.employee_id
  JOIN employment_statuses es ON es.employment_status_code = ai.employment_status_code
  JOIN plantilla_information pl ON pl.employee_id = e.employee_id
  JOIN positions pos ON pos.position_id = pl.position_id
  JOIN area_codes ac ON ac.area_code = pl.area_code
  JOIN area_types at ON at.area_type_code = pl.area_type_code
  JOIN position_levels plv ON plv.position_level_code = pl.position_level_code
  JOIN assignment_information asg ON asg.employee_id = e.employee_id
  JOIN operating_units ou ON ou.operating_unit_id = asg.operating_unit_id
  JOIN places_of_assignment poa ON poa.place_id = asg.place_id
`;

exports.createEmployee = async (req, res) => {
  const connection = await pool.getConnection();

  try {
    const {
      lastName,
      firstName,
      middleName,
      sex,
      dateOfBirth,
      tin,
      eligibility,
      dateOriginalAppointment,
      dateOfLastPromotion,
      status,
      itemSequence,
      itemYear,
      step,
      positionId,
      salaryGrade,
      areaCode,
      areaType,
      positionLevel,
      ppaAttribution,
      operatingUnit,
      placeOfAssignment,
      effectiveDate
    } = req.body;

    // dateOfLastPromotion is now required by the validator, so no fallback
    // to null is needed here anymore — it's guaranteed present at this point.

    const [existingEmployee] = await connection.query(
      `SELECT employee_id FROM personal_information
       WHERE first_name = ?
       AND last_name = ?`,
      [firstName, lastName]
    );

    if (existingEmployee.length > 0) {
      return res.status(409).json({ error: 'This employee already exists' });
    }

    const [existingTin] = await connection.query(
      'SELECT * FROM personal_information WHERE tin = ?',
      [tin]
    );

    if (existingTin.length > 0) {
      return res.status(409).json({ error: 'An employee with this TIN already exists' });
    }

    await connection.beginTransaction();

    const [result] = await connection.query(`INSERT INTO employees VALUES()`);

    await connection.query(
      `INSERT INTO personal_information (
        employee_id,
        last_name,
        first_name,
        middle_name,
        sex,
        date_of_birth,
        tin,
        eligibility
      ) VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        result.insertId,
        lastName,
        firstName,
        middleName,
        sex,
        dateOfBirth,
        tin,
        eligibility
      ]
    );

    await connection.query(
      `INSERT INTO appointment_information(
        employee_id,
        origin_appointment,
        last_promotion,
        employment_status_code
      ) VALUES(?, ?, ?, ?)`,
      [
        result.insertId,
        dateOriginalAppointment,
        dateOfLastPromotion,
        status
      ]
    );

    await connection.query(
      `INSERT INTO plantilla_information(
        employee_id,
        position_id,
        item_number,
        plantilla_year,
        step,
        salary_grade,
        area_code,
        area_type_code,
        position_level_code
      ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        result.insertId,
        positionId,
        itemSequence,
        itemYear,
        step,
        salaryGrade,
        areaCode,
        areaType,
        positionLevel
      ]
    );

    await connection.query(
      `INSERT INTO assignment_information(
        employee_id,
        place_id,
        operating_unit_id,
        p_pa_attribute
      ) VALUES(?, ?, ?, ?)`,
      [
        result.insertId,
        placeOfAssignment,
        operatingUnit,
        ppaAttribution
      ]
    );

    await connection.commit();

    res.status(201).json({
      message: "Employee created successfully",
      employeeId: result.insertId
    });

  } catch (err) {
    if (connection) {
      await connection.rollback();
    }
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Duplicate TIN or employee' });
    }
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ error: 'One of the selected values (position, area, operating unit, or place of assignment) does not exist' });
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
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Employee not found or already deleted' });
    }

    res.status(200).json({ message: 'Employee deleted successfully' });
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
        CONCAT('OSEC-DOTrB-', pos.position_code, '-', pl.item_number, '-', pl.plantilla_year) AS plantilla_item_no,
        pos.position_title,
        CONCAT(pi.first_name, ' ', 
               COALESCE(CONCAT(pi.middle_name, ' '), ''), 
               pi.last_name) AS full_name,
        ou.operating_unit_name,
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
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    res.status(200).json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};


// GET /employees/dropdowns — fetches all lookup table options needed by the Add Employee form
exports.getDropdownOptions = async (req, res) => {
  try {
    const [positions] = await pool.query(
      'SELECT position_id, position_code, position_title FROM positions'
    );
    const [areaCodes] = await pool.query(
      'SELECT area_code, area_name FROM area_codes'
    );
    const [areaTypes] = await pool.query(
      'SELECT area_type_code, area_type_name FROM area_types'
    );
    const [positionLevels] = await pool.query(
      'SELECT position_level_code, position_level_name FROM position_levels'
    );
    const [operatingUnits] = await pool.query(
      'SELECT operating_unit_id, operating_unit_name FROM operating_units'
    );
    const [placesOfAssignment] = await pool.query(
      'SELECT place_id, place_name FROM places_of_assignment'
    );
    const [employmentStatuses] = await pool.query(
      'SELECT employment_status_code, employment_status_name FROM employment_statuses'
    );

    res.status(200).json({
      positions,
      areaCodes,
      areaTypes,
      positionLevels,
      operatingUnits,
      placesOfAssignment,
      employmentStatuses,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET /dashboard — aggregated stats for the Overview page
exports.getDashboardStats = async (req, res) => {
  try {
    // ---- KPI cards ----
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM employees WHERE is_deleted = 0`
    );

    const [[{ permanent }]] = await pool.query(
      `SELECT COUNT(*) AS permanent
       FROM employees e
       JOIN appointment_information ai ON ai.employee_id = e.employee_id
       JOIN employment_statuses es ON es.employment_status_code = ai.employment_status_code
       WHERE e.is_deleted = 0 AND LOWER(es.employment_status_name) LIKE '%perman%'`
    );

    const [[{ promotions }]] = await pool.query(
      `SELECT COUNT(*) AS promotions
       FROM employees e
       JOIN appointment_information ai ON ai.employee_id = e.employee_id
       WHERE e.is_deleted = 0
         AND ai.last_promotion IS NOT NULL
         AND YEAR(ai.last_promotion) = YEAR(CURDATE())`
    );

    // NOTE: "Vacant Plantilla" can't be computed yet — there's no master
    // plantilla-items table listing ALL item numbers (filled + unfilled),
    // only records for employees who already occupy one. Hardcoded to 0
    // until that table exists.
    const vacantPlantilla = 0;

    // ---- Employee Status distribution ----
    const [employeeStatus] = await pool.query(
      `SELECT es.employment_status_name AS label, COUNT(*) AS count
       FROM employees e
       JOIN appointment_information ai ON ai.employee_id = e.employee_id
       JOIN employment_statuses es ON es.employment_status_code = ai.employment_status_code
       WHERE e.is_deleted = 0
       GROUP BY es.employment_status_name`
    );

    // ---- Operating Units distribution ----
    const [operatingUnits] = await pool.query(
      `SELECT ou.operating_unit_name AS label, COUNT(*) AS count
       FROM employees e
       JOIN assignment_information asg ON asg.employee_id = e.employee_id
       JOIN operating_units ou ON ou.operating_unit_id = asg.operating_unit_id
       WHERE e.is_deleted = 0
       GROUP BY ou.operating_unit_name`
    );

    // ---- Gender distribution ----
    const [gender] = await pool.query(
      `SELECT pi.sex AS label, COUNT(*) AS count
       FROM employees e
       JOIN personal_information pi ON pi.employee_id = e.employee_id
       WHERE e.is_deleted = 0
       GROUP BY pi.sex`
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
       LIMIT 6`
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
       LIMIT 6`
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