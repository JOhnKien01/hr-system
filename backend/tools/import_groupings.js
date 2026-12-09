require('dotenv').config();
const XLSX = require('xlsx');
const { pool } = require('../config/db');

async function main() {
  const wb = XLSX.readFile(require('path').join(__dirname, 'groupings.xlsx'));
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const unitsCreated = new Set();
    const unitsExisting = new Set();
    let assigned = 0;
    const unmatched = [];
    const conflicts = [];
    const duplicates = [];
    let activeUnitId = null;

    for (const r of rows) {
      const c0 = String(r[0] || '').trim();
      const c1 = String(r[1] || '').trim();
      const c2 = String(r[2] || '').trim();
      if (!c1 && !c2) continue;
      const isHeader = c0 === '' && /^\d+\.\d+$/.test(c1);
      if (isHeader) {
        const code = c1;
        const name = c2;
        const [exist] = await conn.query('SELECT id FROM organizational_units WHERE unit_code = ?', [code]);
        if (exist.length) {
          activeUnitId = exist[0].id;
          unitsExisting.add(code);
        } else {
          const [res] = await conn.query('INSERT INTO organizational_units (unit_code, unit_name) VALUES (?,?)', [code, name]);
          activeUnitId = res.insertId;
          unitsCreated.add(code);
        }
        continue;
      }
      const parts = c1.split('-');
      const posCode = parts[2];
      const year = parts[parts.length - 1];
      const m = c1.match(/-(\d+)-\d{4}$/);
      const itemNumber = m ? m[1] : c1;
      const [matches] = await conn.query(
        `SELECT p.plantilla_id, p.organizational_unit_id
         FROM plantilla_information p
         JOIN positions pos ON pos.position_id = p.position_id
         WHERE p.item_number = ? AND pos.position_code = ? AND p.plantilla_year = ?`,
        [itemNumber, posCode, year]
      );
      if (matches.length === 0) { unmatched.push(itemNumber + ' (' + c1 + ')'); continue; }
      if (matches.length > 1) { duplicates.push(itemNumber); continue; }
      const rec = matches[0];
      if (rec.organizational_unit_id && rec.organizational_unit_id !== activeUnitId) {
        conflicts.push({ itemNumber, existing: rec.organizational_unit_id, new: activeUnitId });
        continue;
      }
      await conn.query('UPDATE plantilla_information SET organizational_unit_id = ? WHERE plantilla_id = ?', [activeUnitId, rec.plantilla_id]);
      assigned++;
    }
    await conn.commit();
    console.log('Units created:', unitsCreated.size, [...unitsCreated]);
    console.log('Units existing:', unitsExisting.size, [...unitsExisting]);
    console.log('Assigned:', assigned);
    console.log('Unmatched:', unmatched.length, unmatched.slice(0,10));
    console.log('Duplicates:', duplicates.length, duplicates);
    console.log('Conflicts:', conflicts.length, conflicts);
  } catch (e) {
    await conn.rollback();
    console.error(e);
  } finally {
    conn.release();
    await pool.end();
  }
}
main();
