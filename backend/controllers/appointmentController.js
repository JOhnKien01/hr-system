const pool = require('../config/db');

exports.getAppointmentHistory = async (req, res) => {
    const { id } = req.params;

    try {
        const result = await pool.query(
            `SELECT
                a.appointment_id, a.date_original_appointment, a.date_last_promotion,
                a.status, a.eligibility,
                p.plantilla_item_no, p.position_title, p.salary_grade, p.step
            FROM appointments a
            JOIN plantilla_items p ON p.plantilla_item_id = a.plantilla_item_id
            WHERE a.employee_id = $1
            ORDER BY a.date_original_appointment DESC`,
            [id]
        );
        res.json(result.rows);
    } catch (err) {
        console.error('Error fetching appointment history:', err);
        res.status(500).json({ error: 'Failed to fetch appointment history' });
    }
};

exports.addAppointment = async (req, res) => {
    const { id } = req.params;
    const {
        plantillaItemId, dateOriginalAppointment, status, eligibility
    } = req.body;

    try {
        const result = await pool.query(
            `INSERT INTO appointments (employee_id, plantilla_item_id, date_original_appointment, status, eligibility)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING appointment_id`,
            [id, plantillaItemId, dateOriginalAppointment, status, eligibility]
        );

        res.status(201).json({
            message: 'New appointment added',
            appointmentId: result.rows[0].appointment_id
        });

    } catch (err) {
        console.error('Error adding appointment:', err);
        res.status(500).json({ error: 'Failed to add appointment' });
    }
};