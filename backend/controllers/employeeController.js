const pool = require('../config/db');

exports.createEmployee = async (req, res) => {
  const {
    lastName, firstName, middleName, sex, dateOfBirth, tin,
    positionCode, itemSequence, itemYear, positionTitle, salaryGrade, step, level, type,
    dateOriginalAppointment, status, eligibility,
    operatingUnit, placeOfAssignment, ppaAttribution, effectiveDate
  } = req.body;

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Create the plantilla item first (unique per employee)
    const plantillaResult = await client.query(
      `INSERT INTO plantilla_items (position_code, item_sequence, item_year, position_title, salary_grade, step, level, type)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING plantilla_item_id`,
      [positionCode, itemSequence, itemYear, positionTitle, salaryGrade, step, level, type]
    );
    const plantillaItemId = plantillaResult.rows[0].plantilla_item_id;

    // 2. Create the employee
    const employeeResult = await client.query(
      `INSERT INTO employees (last_name, first_name, middle_name, sex, date_of_birth, tin_encrypted)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING employee_id`,
      [lastName, firstName, middleName, sex, dateOfBirth, tin]
    );
    const employeeId = employeeResult.rows[0].employee_id;

    // 3. Create the appointment, now referencing the plantilla item we just made
    const appointmentResult = await client.query(
      `INSERT INTO appointments (employee_id, plantilla_item_id, date_original_appointment, status, eligibility)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING appointment_id`,
      [employeeId, plantillaItemId, dateOriginalAppointment, status, eligibility]
    );
    const appointmentId = appointmentResult.rows[0].appointment_id;

    // 4. Create the assignment
    await client.query(
      `INSERT INTO assignments (appointment_id, operating_unit, place_of_assignment, ppa_attribution, effective_date)
       VALUES ($1, $2, $3, $4, $5)`,
      [appointmentId, operatingUnit, placeOfAssignment, ppaAttribution, effectiveDate]
    );

    await client.query('COMMIT');

    res.status(201).json({ message: 'Employee created successfully', employeeId, plantillaItemId });

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error creating employee:', err);
    res.status(500).json({ error: 'Failed to create employee record' });
  } finally {
    client.release();
  }
};

exports.getEmployee = async (req, res) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      `SELECT
         e.employee_id, e.last_name, e.first_name, e.middle_name, e.sex, e.date_of_birth,
         p.plantilla_item_no, p.position_title, p.salary_grade, p.step, p.level, p.type,
         a.date_original_appointment, a.date_last_promotion, a.status, a.eligibility,
         s.operating_unit, s.place_of_assignment, s.ppa_attribution
       FROM employees e
       JOIN appointments a ON a.employee_id = e.employee_id
       JOIN plantilla_items p ON p.plantilla_item_id = a.plantilla_item_id
       LEFT JOIN assignments s ON s.appointment_id = a.appointment_id AND s.end_date IS NULL
       WHERE e.employee_id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    res.json(result.rows[0]);

  } catch (err) {
    console.error('Error fetching employee:', err);
    res.status(500).json({ error: 'Failed to fetch employee record' });
  }
};