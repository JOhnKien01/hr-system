const pool = require('../config/db');

// GET /plantilla-items — list all plantilla item slots
exports.getAllPlantillaItems = async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT plantilla_item_id, plantilla_item_no, position_title, salary_grade, step, level, type
             FROM plantilla_items
             ORDER BY plantilla_item_id`
        );
        res.json(result.rows);
    } catch (err) {
        console.error('Error fetching plantilla items:', err);
        res.status(500).json({ error: 'Failed to fetch plantilla items' });
    }
};

// POST /plantilla-items — create a new plantilla item slot
exports.createPlantillaItem = async (req, res) => {
    const {
        positionCode, itemSequence, itemYear, positionTitle,
        salaryGrade, step, level, type
    } = req.body;

    try {
        const result = await pool.query(
            `INSERT INTO plantilla_items (position_code, item_sequence, item_year, position_title, salary_grade, step, level, type)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             RETURNING plantilla_item_id, plantilla_item_no`,
            [positionCode, itemSequence, itemYear, positionTitle, salaryGrade, step, level, type]
        );

        res.status(201).json({
            message: 'Plantilla item created',
            plantillaItemId: result.rows[0].plantilla_item_id,
            plantillaItemNo: result.rows[0].plantilla_item_no
        });

    } catch (err) {
        console.error('Error creating plantilla item:', err);
        res.status(500).json({ error: 'Failed to create plantilla item' });
    }
};