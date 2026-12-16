'use strict';

// Database helper for the setup, service and check scripts. It runs on the
// backend's own mysql2 driver (started with the app executable as Node), so
// the setup no longer depends on whichever mysql.exe happens to be on the PC.
// An old mysql.exe (for example the MariaDB client in XAMPP) cannot load the
// caching_sha2_password plugin that MySQL 8 accounts use, and every login
// check made with it reported a false failure.
//
// Input: environment variables only (passwords stay out of argv and logs).
//   HRIS_DB_CMD        probe | query | execfile | setup-app-user
//   HRIS_DB_HOST       database host (default 127.0.0.1)
//   HRIS_DB_PORT       database port (default 3306)
//   HRIS_DB_USER       login user (default root)
//   HRIS_DB_PASSWORD   login password
//   HRIS_DB_NAME       database name (optional; also the database to grant)
//   HRIS_DB_SQL        SQL for "query"
//   HRIS_DB_SQL_FILE   SQL file for "execfile"
//   HRIS_APP_USER      application account for "setup-app-user"
//   HRIS_APP_PASSWORD  password for "setup-app-user" (generated when empty)
// Output: one JSON line on stdout: {"ok":true,...} or {"ok":false,"error":"..."}

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function writeResult(result) {
    process.stdout.write(JSON.stringify(result) + '\n');
}

function loadMysql(appDir) {
    const bundled = path.join(appDir, 'resources', 'backend', 'node_modules', 'mysql2', 'promise.js');
    try {
        return require(bundled);
    } catch (err) {
        // Local test run from the repository: use the backend dependencies.
        return require('mysql2/promise');
    }
}

function sqlString(value) {
    return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
}

function escapeIdent(value) {
    if (!/^[A-Za-z0-9_]+$/.test(value)) {
        throw new Error('unexpected database name: ' + value);
    }
    return '`' + value + '`';
}

function generatePassword() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = crypto.randomBytes(24);
    let out = '';
    for (let i = 0; i < 24; i++) {
        out += chars[bytes[i] % chars.length];
    }
    return out;
}

function connectionOptions(host, port, user, password, database) {
    const options = {
        host: host,
        port: port,
        user: user,
        password: password,
        connectTimeout: 10000
    };
    if (database) {
        options.database = database;
    }
    return options;
}

// Split a mysqldump-style SQL script into single statements. The dump uses
// DELIMITER ;; around trigger bodies, which the mysql2 multi-statement parser
// cannot read, so the delimiter is tracked here.
function splitSqlScript(text) {
    const statements = [];
    let delimiter = ';';
    let buffer = '';

    for (const rawLine of text.split(/\r?\n/)) {
        const directive = rawLine.match(/^\s*DELIMITER\s+(\S+)\s*$/i);
        if (directive) {
            if (buffer.trim()) {
                statements.push(buffer.trim());
                buffer = '';
            }
            delimiter = directive[1];
            continue;
        }
        buffer += rawLine + '\n';
        while (true) {
            const idx = buffer.indexOf(delimiter);
            if (idx < 0) break;
            const stmt = buffer.slice(0, idx).trim();
            buffer = buffer.slice(idx + delimiter.length);
            if (stmt) statements.push(stmt);
        }
    }
    if (buffer.trim()) {
        statements.push(buffer.trim());
    }
    return statements;
}

async function main() {
    const cmd = (process.env.HRIS_DB_CMD || '').trim();
    const appDir = process.env.HRIS_APP_DIR || path.resolve(__dirname, '..');
    const host = process.env.HRIS_DB_HOST || '127.0.0.1';
    const port = parseInt(process.env.HRIS_DB_PORT || '3306', 10) || 3306;
    const user = process.env.HRIS_DB_USER || 'root';
    const password = process.env.HRIS_DB_PASSWORD || '';
    const database = process.env.HRIS_DB_NAME || '';

    if (!cmd) {
        writeResult({ ok: false, error: 'no command given' });
        return;
    }

    let mysql;
    try {
        mysql = loadMysql(appDir);
    } catch (err) {
        writeResult({ ok: false, error: 'the MySQL driver is missing from the installation (' + err.message + ')' });
        return;
    }

    if (cmd === 'probe') {
        let conn;
        try {
            conn = await mysql.createConnection(connectionOptions(host, port, user, password, database));
            await conn.query('SELECT 1');
            writeResult({ ok: true });
        } catch (err) {
            writeResult({ ok: false, error: err.message });
        } finally {
            if (conn) { try { await conn.end(); } catch (e) {} }
        }
        return;
    }

    if (cmd === 'query') {
        let sql = process.env.HRIS_DB_SQL || '';
        const sqlFile = process.env.HRIS_DB_SQL_FILE || '';
        if (!sql && sqlFile) {
            sql = fs.readFileSync(sqlFile, 'utf8');
        }
        if (!sql.trim()) {
            writeResult({ ok: false, error: 'no SQL given' });
            return;
        }
        let conn;
        try {
            conn = await mysql.createConnection(connectionOptions(host, port, user, password, database));
            const results = await conn.query(sql);
            const rows = Array.isArray(results[0]) ? results[0] : [];
            writeResult({ ok: true, rows: rows });
        } catch (err) {
            writeResult({ ok: false, error: err.message });
        } finally {
            if (conn) { try { await conn.end(); } catch (e) {} }
        }
        return;
    }

    if (cmd === 'execfile') {
        const sqlFile = process.env.HRIS_DB_SQL_FILE || '';
        if (!sqlFile || !fs.existsSync(sqlFile)) {
            writeResult({ ok: false, error: 'SQL file not found: ' + sqlFile });
            return;
        }
        const statements = splitSqlScript(fs.readFileSync(sqlFile, 'utf8'));
        let conn;
        try {
            conn = await mysql.createConnection(connectionOptions(host, port, user, password, database));
            for (let i = 0; i < statements.length; i++) {
                try {
                    await conn.query(statements[i]);
                } catch (err) {
                    writeResult({ ok: false, error: 'statement ' + (i + 1) + ' of ' + statements.length + ' failed: ' + err.message });
                    return;
                }
            }
            writeResult({ ok: true, statements: statements.length });
        } catch (err) {
            writeResult({ ok: false, error: err.message });
        } finally {
            if (conn) { try { await conn.end(); } catch (e) {} }
        }
        return;
    }

    if (cmd === 'setup-app-user') {
        const appUser = process.env.HRIS_APP_USER || 'hris';
        const appPassword = process.env.HRIS_APP_PASSWORD || generatePassword();
        const dbName = database || 'hris';
        let conn;
        try {
            const dbIdent = escapeIdent(dbName);
            const hosts = ['localhost', '127.0.0.1'];
            conn = await mysql.createConnection(connectionOptions(host, port, user, password, ''));
            for (const accountHost of hosts) {
                const account = sqlString(appUser) + '@' + sqlString(accountHost);
                await conn.query('CREATE USER IF NOT EXISTS ' + account + ' IDENTIFIED BY ' + sqlString(appPassword));
                await conn.query('ALTER USER ' + account + ' IDENTIFIED BY ' + sqlString(appPassword));
                await conn.query('GRANT ALL PRIVILEGES ON ' + dbIdent + '.* TO ' + account);
            }
            await conn.query('FLUSH PRIVILEGES');
        } catch (err) {
            writeResult({ ok: false, error: err.message });
            return;
        } finally {
            if (conn) { try { await conn.end(); } catch (e) {} }
        }
        // Verify the new login before the caller writes it to .env.
        let check;
        try {
            check = await mysql.createConnection(connectionOptions(host, port, appUser, appPassword, dbName));
            await check.query('SELECT 1');
            writeResult({ ok: true, user: appUser, password: appPassword });
        } catch (err) {
            writeResult({ ok: false, error: 'the account "' + appUser + '" could not log in after it was set up: ' + err.message });
        } finally {
            if (check) { try { await check.end(); } catch (e) {} }
        }
        return;
    }

    writeResult({ ok: false, error: 'unknown command: ' + cmd });
}

main().catch((err) => {
    writeResult({ ok: false, error: err && err.message ? err.message : String(err) });
});
