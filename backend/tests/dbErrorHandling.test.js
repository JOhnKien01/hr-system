// A failing query must NOT take the server down.
//
// The query instrumentation in config/db.js logs failures on a side promise.
// Re-throwing there made that side promise an unhandled rejection, and Node
// exits on unhandled rejections - one bad SELECT killed the whole backend.
//
// Run with:  node tests/dbErrorHandling.test.js
const { pool } = require('../config/db');

async function main() {
  let failed = 0;

  // 1. The caller still receives the rejection (its own try/catch sees it).
  let code = null;
  try {
    await pool.query('SELECT * FROM a_table_that_does_not_exist');
  } catch (err) {
    code = err.code;
  }
  console.log(`${code ? 'ok  ' : 'FAIL'} - the caller still catches the query error (${code})`);
  if (!code) failed = 1;

  // 2. Nothing escaped as an unhandled rejection: the pool still works and
  //    the process is still running.
  await new Promise((resolve) => setTimeout(resolve, 500));
  const [rows] = await pool.query('SELECT 1 AS ok');
  const alive = rows[0]?.ok === 1;
  console.log(`${alive ? 'ok  ' : 'FAIL'} - the server is still alive after the failed query`);
  if (!alive) failed = 1;

  await pool.end();
  process.exit(failed);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
