const pool = require("../config/db").pool;

// Get all employees (Official + Contract) — simple list for the Employees page
exports.getAllEmployees = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        p.personnel_id AS employee_id,
        CONCAT(p.first_name, ' ', IFNULL(CONCAT(p.middle_name, ' '), ''), p.last_name) AS full_name,
        p.sex,
        COALESCE(CONCAT_WS('-', 'OSEC', pos.position_code, pl.item_number, pl.plantilla_year), '—') AS plantilla_item_no,
        COALESCE(pos.position_title, '—') AS position_title,
        COALESCE(ou.operating_unit_name, '—') AS operating_unit_name,
        COALESCE(pa.place_name, '—') AS place_name,
        ai.original_appointment AS origin_appointment,
        COALESCE(es.status_name, '—') AS employment_status_name
      FROM personnel p
      LEFT JOIN official_employment oe ON oe.personnel_id = p.personnel_id
      LEFT JOIN appointment_information ai ON ai.appointment_id = oe.appointment_id
      LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
      LEFT JOIN positions pos ON pos.position_id = pl.position_id
      LEFT JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id
      LEFT JOIN service_record sr ON sr.official_employment_id = oe.official_employment_id
        AND sr.service_record_id = (
          SELECT MAX(service_record_id) FROM service_record
          WHERE official_employment_id = oe.official_employment_id
        )
      LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
      LEFT JOIN place_assignment pa ON pa.place_assignment_id = sr.place_of_assignment_id
      LEFT JOIN contract_employment ce ON ce.personnel_id = p.personnel_id
      LEFT JOIN contract_information con ON con.contract_information_id = ce.contract_information_id
      WHERE p.deleted_at IS NULL
      ORDER BY p.last_name, p.first_name
    `);
    res.status(200).json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Get all Official employees with their plantilla/position info
exports.getAllOfficialEmployees = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        p.personnel_id,
        p.first_name,
        p.middle_name,
        p.last_name,
        p.sex,
        pos.position_code,
        pos.position_title,
        pl.salary_grade,
        oe.step,
        sr.designation,
        es.status_name AS employment_status,
        sr.salary,
        pa.place_name AS place_of_assignment,
        sr.separation_date
      FROM personnel p
      JOIN official_employment oe ON oe.personnel_id = p.personnel_id
      JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
      JOIN positions pos ON pos.position_id = pl.position_id
      LEFT JOIN service_record sr ON sr.official_employment_id = oe.official_employment_id
        AND sr.service_record_id = (
          SELECT MAX(service_record_id) FROM service_record 
          WHERE official_employment_id = oe.official_employment_id
        )
      LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
      LEFT JOIN place_assignment pa ON pa.place_assignment_id = sr.place_of_assignment_id
      WHERE p.employment_type = 'Official' AND p.deleted_at IS NULL
      ORDER BY p.last_name, p.first_name
    `);
    res.status(200).json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Get all Contract employees with their contract info
exports.getAllContractEmployees = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        p.personnel_id,
        p.first_name,
        p.middle_name,
        p.last_name,
        p.sex,
        ci.date_hired,
        ci.date_of_separation,
        ci.separation_cause
      FROM personnel p
      JOIN contract_employment ce ON ce.personnel_id = p.personnel_id
      JOIN contract_information ci ON ci.contract_information_id = ce.contract_information_id
      WHERE p.employment_type = 'Contract' AND p.deleted_at IS NULL
      ORDER BY p.last_name, p.first_name
    `);
    res.status(200).json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Get one employee by ID (handles both Official and Contract)
exports.getEmployeeById = async (req, res) => {
  try {
    const { id } = req.params;

    const [rows] = await pool.query(`
      SELECT
        p.personnel_id AS employee_id,
        p.first_name,
        p.middle_name,
        p.last_name,
        p.sex,
        p.date_of_birth,
        p.civil_status AS civil_status_code,
        p.citizenship AS citizenship_code,
        p.tin_number AS tin,
        el.eligibility_name AS eligibility,
        p.employment_type,
        CASE
          WHEN p.employment_type = 'Official' THEN oe.official_employment_id
          ELSE ce.contract_employment_id
        END AS employment_id,
        pos.position_id,
        pos.position_code,
        pos.position_title,
        pl.plantilla_id,
        pl.salary_grade,
        oe.step,
        (SELECT MAX(date_from) FROM service_record WHERE official_employment_id = oe.official_employment_id) AS last_promotion,
        sr.designation,
        es.status_name AS employment_status_name,
        sr.salary,
        pa.place_name,
        CONCAT_WS('-', 'OSEC', pos.position_code, pl.item_number, pl.plantilla_year) AS plantilla_item_no,
        ou.operating_unit_name,
        plv.position_level_name,
        atc.area_type_name,
        pa2.attribute_value AS p_pa_attribute,
        ai.original_appointment AS origin_appointment,
        sr.separation_date,
        sr.separation_cause,
        cinfo.email_address,
        cinfo.mobile_number,
        cinfo.address AS residential_address,
        ci.date_hired,
        ci.date_of_separation,
        ci.separation_cause AS contract_separation_cause
      FROM personnel p
      LEFT JOIN official_employment oe ON oe.personnel_id = p.personnel_id
      LEFT JOIN appointment_information ai ON ai.appointment_id = oe.appointment_id
      LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
      LEFT JOIN positions pos ON pos.position_id = pl.position_id
      LEFT JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id
      LEFT JOIN position_level plv ON plv.position_level_id = pl.position_level_id
      LEFT JOIN area_type_code atc ON atc.area_type_id = pl.area_type_id
      LEFT JOIN service_record sr ON sr.official_employment_id = oe.official_employment_id
        AND sr.service_record_id = (
          SELECT MAX(service_record_id) FROM service_record
          WHERE official_employment_id = oe.official_employment_id
        )
      LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
      LEFT JOIN place_assignment pa ON pa.place_assignment_id = sr.place_of_assignment_id
      LEFT JOIN ppa_attribution pa2 ON pa2.ppa_attribution_id = pl.ppa_attribution_id
      LEFT JOIN personnel_eligibility pe ON pe.personnel_id = p.personnel_id
      LEFT JOIN eligibility el ON el.eligibility_id = pe.eligibility_id
      LEFT JOIN contact_information cinfo ON cinfo.personnel_id = p.personnel_id
      LEFT JOIN contract_employment ce ON ce.personnel_id = p.personnel_id
      LEFT JOIN contract_information ci ON ci.contract_information_id = ce.contract_information_id
      WHERE p.personnel_id = ?
    `, [id]);

    if (rows.length === 0) {
      return res.status(404).json({ error: "Employee not found" });
    }

    res.status(200).json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Create a new employee (Official or Contract)
exports.createEmployee = async (req, res) => {
  const connection = await pool.getConnection();
  
  try {
    const {
      firstName,
      middleName,
      lastName,
      sex,
      dateOfBirth,
      civilStatus,
      citizenship,
      tinNumber,
      tin,
      emailAddress,
      mobileNumber,
      residentialAddress,
      employmentType,
      eligibility,
      // Official-only
      plantillaId,
      step,
      designation,
      employmentStatusId,
      placeOfAssignmentId,
      salary,
      // Contract-only
      dateOfLastPromotion,
      dateHired,
    } = req.body;

    await connection.beginTransaction();

    // Create personnel record
    const [personnelResult] = await connection.query(
      `INSERT INTO personnel (first_name, middle_name, last_name, sex, date_of_birth, civil_status, citizenship, tin_number, employment_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [firstName, middleName, lastName, sex, dateOfBirth, civilStatus, citizenship, tinNumber || tin || null, employmentType]
    );
    const personnelId = personnelResult.insertId;

    // Always create contact info row
    await connection.query(
      `INSERT INTO contact_information (personnel_id, email_address, mobile_number, address)
       VALUES (?, ?, ?, ?)`,
      [personnelId, emailAddress || null, mobileNumber || null, residentialAddress || null]
    );

    // Save eligibility if provided
    if (eligibility) {
      const [existing] = await connection.query(
        `SELECT eligibility_id FROM eligibility WHERE eligibility_name = ?`,
        [eligibility]
      );
      let eligibilityId;
      if (existing.length > 0) {
        eligibilityId = existing[0].eligibility_id;
      } else {
        const [newEl] = await connection.query(
          `INSERT INTO eligibility (eligibility_name) VALUES (?)`,
          [eligibility]
        );
        eligibilityId = newEl.insertId;
      }
      await connection.query(
        `INSERT INTO personnel_eligibility (personnel_id, eligibility_id)
         VALUES (?, ?)`,
        [personnelId, eligibilityId]
      );
    }

    if (employmentType === 'Official') {
      // Create appointment record
      const [apptResult] = await connection.query(
        `INSERT INTO appointment_information (original_appointment)
         VALUES (?)`,
         [dateOriginalAppointment || new Date()]
      );

      // Create official employment + service record
      const [oeResult] = await connection.query(
        `INSERT INTO official_employment (personnel_id, plantilla_id, appointment_id, step)
         VALUES (?, ?, ?, ?)`,
        [personnelId, plantillaId, apptResult.insertId, step]
      );
      const officialEmploymentId = oeResult.insertId;

      await connection.query(
        `INSERT INTO service_record (official_employment_id, date_from, designation, employment_status_id, salary, place_of_assignment_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [officialEmploymentId, dateOriginalAppointment || new Date(), designation, employmentStatusId, salary || null, placeOfAssignmentId]
      );

      // If a last promotion date is provided, and it differs from original appointment,
      // close the original appointment service record and append the promotion record.
      if (dateOfLastPromotion && dateOfLastPromotion !== dateOriginalAppointment) {
        // Set date_to of original appointment to the day before the promotion
        const dayBeforePromotion = new Date(new Date(dateOfLastPromotion).getTime() - 86400000);
        await connection.query(
          `UPDATE service_record SET date_to = ? WHERE official_employment_id = ? AND date_to IS NULL`,
          [dayBeforePromotion, officialEmploymentId]
        );

        // Insert promotion record
        await connection.query(
          `INSERT INTO service_record (official_employment_id, date_from, designation, employment_status_id, salary, place_of_assignment_id)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [officialEmploymentId, dateOfLastPromotion, designation, employmentStatusId, salary || null, placeOfAssignmentId]
        );
      }
    } else {
      // Create contract employment + contract info
      const [ciResult] = await connection.query(
        `INSERT INTO contract_information (date_hired)
         VALUES (?)`,
        [dateHired]
      );

      await connection.query(
        `INSERT INTO contract_employment (personnel_id, contract_information_id)
         VALUES (?, ?)`,
        [personnelId, ciResult.insertId]
      );
    }

    await connection.commit();
    res.status(201).json({ message: "Employee created successfully", personnelId });
  } catch (err) {
    await connection.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    connection.release();
  }
};

// GET /employees/dropdowns — options needed by the Add Employee form
exports.getDropdownOptions = async (req, res) => {
  try {
    const [employmentStatuses] = await pool.query(
      `SELECT employment_status_id, status_name AS employment_status_name FROM employment_statuses`
    );

    const [operatingUnits] = await pool.query(
      `SELECT operating_unit_id, operating_unit_name FROM operating_unit`
    );

    const [placesOfAssignment] = await pool.query(
      `SELECT place_assignment_id AS place_id, place_name FROM place_assignment`
    );

    // Only plantilla items not already assigned to an official employee
    const [vacantPlantillaItems] = await pool.query(`
      SELECT 
        pl.plantilla_id,
        pos.position_id,
        pos.position_code,
        pos.position_title,
        pl.item_number,
        pl.plantilla_year,
        pl.salary_grade AS salary_grade_value,
        ac.area_code_number AS area_code,
        atc.area_initial AS area_type_code,
        atc.area_type_name,
        plv.position_level_initial AS position_level_code,
        plv.position_level_name,
        'OSEC-DOTrB' AS office_code
      FROM plantilla_information pl
      JOIN positions pos ON pos.position_id = pl.position_id
      LEFT JOIN area_code ac ON ac.area_id = pl.area_id
      LEFT JOIN area_type_code atc ON atc.area_type_id = pl.area_type_id
      LEFT JOIN position_level plv ON plv.position_level_id = pl.position_level_id
      WHERE pl.plantilla_id NOT IN (SELECT plantilla_id FROM official_employment)
      ORDER BY pos.position_code, pl.item_number
    `);

    res.status(200).json({
      employmentStatuses,
      operatingUnits,
      placesOfAssignment,
      vacantPlantillaItems,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// DELETE /employees/:id — soft delete
exports.deleteEmployee = async (req, res) => {
  try {
    const { id } = req.params;

    const [rows] = await pool.query(
      `SELECT deleted_at FROM personnel WHERE personnel_id = ?`,
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: "Employee not found" });
    }
    if (rows[0].deleted_at) {
      return res.status(400).json({ error: "Employee is already deleted" });
    }

    await pool.query(
      `UPDATE personnel SET deleted_at = NOW() WHERE personnel_id = ?`,
      [id]
    );

    res.status(200).json({ message: "Employee deleted successfully" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// PUT /employees/:id
exports.updateEmployee = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { id } = req.params;
    const {
      first_name,
      middle_name,
      last_name,
      sex,
      date_of_birth,
      civil_status_code,
      citizenship_code,
      tin,
      eligibility,
      email_address,
      mobile_number,
      residential_address,
      start_date,
      end_date,
      suspension_remarks,
    } = req.body;

    const [existing] = await connection.query(
      `SELECT personnel_id FROM personnel WHERE personnel_id = ?`,
      [id]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: "Employee not found" });
    }

    await connection.beginTransaction();

    await connection.query(
      `UPDATE personnel
       SET first_name = ?, middle_name = ?, last_name = ?, sex = ?,
           date_of_birth = ?, civil_status = ?, citizenship = ?, tin_number = ?
       WHERE personnel_id = ?`,
      [first_name, middle_name, last_name, sex, date_of_birth, civil_status_code, citizenship_code, tin, id]
    );

    const [ci] = await connection.query(
      `SELECT contact_id FROM contact_information WHERE personnel_id = ?`,
      [id]
    );
    if (ci.length) {
      await connection.query(
        `UPDATE contact_information
         SET email_address = ?, mobile_number = ?, address = ?
         WHERE personnel_id = ?`,
        [email_address, mobile_number, residential_address, id]
      );
    } else if (email_address || mobile_number || residential_address) {
      await connection.query(
        `INSERT INTO contact_information (personnel_id, email_address, mobile_number, address)
         VALUES (?, ?, ?, ?)`,
        [id, email_address, mobile_number, residential_address]
      );
    }

    // Update eligibility
    await connection.query(
      `DELETE FROM personnel_eligibility WHERE personnel_id = ?`,
      [id]
    );
    if (eligibility) {
      const [existing] = await connection.query(
        `SELECT eligibility_id FROM eligibility WHERE eligibility_name = ?`,
        [eligibility]
      );
      let eligibilityId;
      if (existing.length > 0) {
        eligibilityId = existing[0].eligibility_id;
      } else {
        const [newEl] = await connection.query(
          `INSERT INTO eligibility (eligibility_name) VALUES (?)`,
          [eligibility]
        );
        eligibilityId = newEl.insertId;
      }
      await connection.query(
        `INSERT INTO personnel_eligibility (personnel_id, eligibility_id)
         VALUES (?, ?)`,
        [id, eligibilityId]
      );
    }

    await connection.commit();
    res.status(200).json({ message: "Employee updated successfully" });
  } catch (err) {
    await connection.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    connection.release();
  }
};

// GET /employees/:id/service-record — full ordered service record history for an employee
exports.getServiceRecordHistory = async (req, res) => {
  try {
    const { id } = req.params;

    const [[personnel]] = await pool.query(
      `SELECT personnel_id FROM personnel WHERE personnel_id = ? AND deleted_at IS NULL`,
      [id]
    );
    if (!personnel) {
      return res.status(404).json({ error: "Employee not found" });
    }

    const [rows] = await pool.query(`
      SELECT
        sr.service_record_id,
        sr.official_employment_id,
        sr.date_from,
        sr.date_to,
        sr.employment_status_id,
        es.status_name AS status,
        COALESCE(sr.salary, pl.salary_grade) AS salary,
        sr.place_of_assignment_id,
        pa.place_name AS station,
        sr.leave_without_pay,
        sr.separation_date,
        sr.separation_cause,
        COALESCE(sr.designation, pos.position_title) AS designation,
        pl.plantilla_id,
        pl.salary_grade,
        pl.item_number,
        pl.plantilla_year,
        pos.position_id,
        pos.position_code,
        pos.position_title
      FROM service_record sr
      JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
      LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
      LEFT JOIN positions pos ON pos.position_id = pl.position_id
      LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
      LEFT JOIN place_assignment pa ON pa.place_assignment_id = sr.place_of_assignment_id
      WHERE oe.personnel_id = ?
      ORDER BY sr.date_from ASC, sr.service_record_id ASC
    `, [id]);

    const formatted = rows.map((row) => ({
      ...row,
      date_from: row.date_from
        ? new Date(row.date_from).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })
        : null,
      date_to: row.date_to
        ? new Date(row.date_to).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })
        : "Present",
      separation_date: row.separation_date
        ? new Date(row.separation_date).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })
        : "",
      separation_cause: row.separation_cause || "",
      leave_without_pay: row.leave_without_pay && row.leave_without_pay !== "None" ? row.leave_without_pay : "",
      salary: row.salary != null ? `SG-${row.salary}` : "",
    }));

    res.status(200).json(formatted);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// POST /employees/:id/service-record — append a new service record entry (ledger-style)
// Closes the current open row (sets date_to = yesterday) and inserts a new row.
// If a new plantillaId is provided (promotion to new position), also updates official_employment.
exports.appendServiceRecord = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { id } = req.params;
    const {
      designation,
      employmentStatusId,
      employmentStatusName,
      salary,
      placeOfAssignmentId,
      dateFrom,
      leaveWithoutPay,
      separationDate,
      separationCause,
      plantillaId,
      step,
    } = req.body;

    const [[personnel]] = await connection.query(
      `SELECT personnel_id FROM personnel WHERE personnel_id = ? AND deleted_at IS NULL`,
      [id]
    );
    if (!personnel) {
      return res.status(404).json({ error: "Employee not found" });
    }

    const [[officialEmployment]] = await connection.query(
      `SELECT official_employment_id, plantilla_id, step AS current_step
       FROM official_employment WHERE personnel_id = ?`,
      [id]
    );
    if (!officialEmployment) {
      return res.status(400).json({ error: "Employee has no official employment record" });
    }

    const officialEmploymentId = officialEmployment.official_employment_id;

    // Capture the currently open record so we can default the station (and
    // validate the date window) when promoting.
    const [[currentOpen]] = await connection.query(
      `SELECT date_from, designation, place_of_assignment_id, employment_status_id
       FROM service_record WHERE official_employment_id = ? AND date_to IS NULL
       ORDER BY service_record_id DESC LIMIT 1`,
      [officialEmploymentId]
    );

    // Look up the plantilla context (new plantilla if promoted, otherwise the
    // current one) so the new service record's designation + salary can be
    // derived automatically even if the client omits them.
    const targetPlantillaId =
      plantillaId && plantillaId !== officialEmployment.plantilla_id
        ? plantillaId
        : officialEmployment.plantilla_id;

    let derivedDesignation = designation || currentOpen?.designation || null;
    let derivedSalary = salary || null;
    if (targetPlantillaId) {
      const [[plantillaInfo]] = await connection.query(
        `SELECT pl.salary_grade, pos.position_title
         FROM plantilla_information pl
         JOIN positions pos ON pos.position_id = pl.position_id
         WHERE pl.plantilla_id = ?`,
        [targetPlantillaId]
      );
      if (plantillaInfo) {
        if (!derivedDesignation) derivedDesignation = plantillaInfo.position_title;
        if (derivedSalary == null) derivedSalary = plantillaInfo.salary_grade;
      }
    }

    let resolvedStatusId = employmentStatusId || null;
    if (!resolvedStatusId && employmentStatusName) {
      const [[status]] = await connection.query(
        `SELECT employment_status_id FROM employment_statuses WHERE status_name = ?`,
        [employmentStatusName]
      );
      if (status) resolvedStatusId = status.employment_status_id;
    }
    // Default to the current record's employment status if none specified.
    if (!resolvedStatusId && currentOpen?.employment_status_id) {
      resolvedStatusId = currentOpen.employment_status_id;
    }

    let resolvedPlaceId = placeOfAssignmentId || null;
    if (resolvedPlaceId) {
      const [[place]] = await connection.query(
        `SELECT place_assignment_id FROM place_assignment WHERE place_assignment_id = ?`,
        [resolvedPlaceId]
      );
      if (!place) resolvedPlaceId = null;
    }
    // Default to the current record's station if none specified.
    if (!resolvedPlaceId && currentOpen?.place_of_assignment_id) {
      resolvedPlaceId = currentOpen.place_of_assignment_id;
    }

    await connection.beginTransaction();

    // Close the currently open service record (date_to IS NULL)
    const closeDate = dateFrom
      ? new Date(new Date(dateFrom).getTime() - 86400000)
      : new Date();

    await connection.query(
      `UPDATE service_record SET date_to = ? WHERE official_employment_id = ? AND date_to IS NULL`,
      [closeDate, officialEmploymentId]
    );

    // If a new plantilla item is provided, reassign the employee
    const newPlantillaId = plantillaId ? Number(plantillaId) : null;
    if (newPlantillaId && newPlantillaId !== Number(officialEmployment.plantilla_id)) {
      // Validate that the new plantilla item is vacant
      const [[assigned]] = await connection.query(
        `SELECT official_employment_id FROM official_employment WHERE plantilla_id = ?`,
        [plantillaId]
      );
      if (assigned) {
        await connection.rollback();
        return res.status(400).json({ error: "The selected Plantilla Item is already occupied." });
      }

      // Update plantilla item (directly set new value to avoid NOT NULL constraint violation)
      await connection.query(
        `UPDATE official_employment SET plantilla_id = ?, step = ? WHERE official_employment_id = ?`,
        [plantillaId, step || 1, officialEmploymentId]
      );
    } else if (step && step !== officialEmployment.current_step) {
      // Same position, step increase only
      await connection.query(
        `UPDATE official_employment SET step = ? WHERE official_employment_id = ?`,
        [step, officialEmploymentId]
      );
    }

    // Insert the new service record entry
    await connection.query(
      `INSERT INTO service_record
        (official_employment_id, date_from, designation, employment_status_id, salary, place_of_assignment_id, leave_without_pay, separation_date, separation_cause)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        officialEmploymentId,
        dateFrom || new Date(),
        derivedDesignation,
        resolvedStatusId,
        derivedSalary,
        resolvedPlaceId,
        leaveWithoutPay || "None",
        separationDate || null,
        separationCause || null,
      ]
    );

    await connection.commit();

    res.status(201).json({ message: "Service record appended successfully" });
  } catch (err) {
    await connection.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    connection.release();
  }
};

// PUT /employees/:id/service-record/:srId — update a service record entry (e.g. separation fields)
exports.updateServiceRecord = async (req, res) => {
  try {
    const { id, srId } = req.params;
    const { separation_date, separation_cause, leave_without_pay } = req.body;

    const [[personnel]] = await pool.query(
      `SELECT personnel_id FROM personnel WHERE personnel_id = ? AND deleted_at IS NULL`,
      [id]
    );
    if (!personnel) {
      return res.status(404).json({ error: "Employee not found" });
    }

    const [[sr]] = await pool.query(
      `SELECT sr.service_record_id
       FROM service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       WHERE sr.service_record_id = ? AND oe.personnel_id = ?`,
      [srId, id]
    );
    if (!sr) {
      return res.status(404).json({ error: "Service record entry not found" });
    }

    await pool.query(
      `UPDATE service_record
       SET separation_date = ?, separation_cause = ?, leave_without_pay = ?
       WHERE service_record_id = ?`,
      [
        separation_date || null,
        separation_cause || null,
        leave_without_pay || "None",
        srId,
      ]
    );

    res.status(200).json({ message: "Service record updated successfully" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getDashboardStats = async (req, res) => {
  try {
    const [[{ totalEmployees }]] = await pool.query(`SELECT COUNT(*) as totalEmployees FROM personnel WHERE deleted_at IS NULL`);
    const [[{ permanent }]] = await pool.query(`SELECT COUNT(*) as permanent FROM personnel p JOIN official_employment oe ON p.personnel_id = oe.personnel_id WHERE p.deleted_at IS NULL`);
    const [[{ vacantPlantilla }]] = await pool.query(`SELECT COUNT(*) as vacantPlantilla FROM plantilla_information WHERE plantilla_id NOT IN (SELECT plantilla_id FROM official_employment)`);
    const [[{ promotions }]] = await pool.query(`SELECT COUNT(*) as promotions FROM service_record sr JOIN official_employment oe ON sr.official_employment_id = oe.official_employment_id JOIN personnel p ON p.personnel_id = oe.personnel_id WHERE sr.date_from >= DATE_FORMAT(NOW(), '%Y-01-01') AND p.deleted_at IS NULL`);

    res.status(200).json({
      statistics: { totalEmployees, permanent, vacantPlantilla, promotions },
      employeeStatus: [],
      placesOfAssignment: [],
      gender: [],
      upcomingBirthdays: [],
      recentPromotions: []
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
