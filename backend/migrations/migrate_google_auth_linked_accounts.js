const { pool } = require('../config/db');

async function tableExists(connection, table) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS cnt
       FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [table]
  );
  return rows[0].cnt > 0;
}

async function columnExists(connection, table, column) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS cnt
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

async function indexExists(connection, table, indexName) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS cnt
       FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, indexName]
  );
  return rows[0].cnt > 0;
}

async function migrate() {
  const connection = await pool.getConnection();
  try {
    console.log('Starting migration: Google auth linked accounts and avatar fields...');

    if (!(await tableExists(connection, 'user_auth_providers'))) {
      await connection.query(`
        CREATE TABLE user_auth_providers (
          id INT NOT NULL AUTO_INCREMENT,
          user_id INT NOT NULL,
          provider VARCHAR(32) NOT NULL,
          provider_user_id VARCHAR(255) NOT NULL,
          provider_email VARCHAR(255) NULL,
          provider_email_verified TINYINT(1) NOT NULL DEFAULT 0,
          provider_profile_picture_url VARCHAR(500) NULL,
          provider_profile JSON NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          UNIQUE KEY uq_user_auth_provider_identity (provider, provider_user_id),
          UNIQUE KEY uq_user_auth_provider_user (user_id, provider),
          KEY idx_user_auth_provider_user (user_id),
          CONSTRAINT fk_user_auth_providers_user
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      console.log('Table user_auth_providers created.');
    } else {
      console.log('Table user_auth_providers already exists - skipped.');
    }

    if (!(await columnExists(connection, 'users', 'custom_picture_url'))) {
      await connection.query(
        `ALTER TABLE users ADD COLUMN custom_picture_url VARCHAR(500) NULL DEFAULT NULL AFTER picture`
      );
      console.log('Column users.custom_picture_url added.');
    } else {
      console.log('Column users.custom_picture_url already exists - skipped.');
    }

    if (!(await columnExists(connection, 'users', 'google_picture_url'))) {
      await connection.query(
        `ALTER TABLE users ADD COLUMN google_picture_url VARCHAR(500) NULL DEFAULT NULL AFTER custom_picture_url`
      );
      console.log('Column users.google_picture_url added.');
    } else {
      console.log('Column users.google_picture_url already exists - skipped.');
    }

    if (!(await indexExists(connection, 'users', 'idx_users_google_id'))) {
      // google_id may already be UNIQUE in existing DBs; only add if missing.
      const [googleIdx] = await connection.query(
        `SELECT COUNT(*) AS cnt FROM information_schema.STATISTICS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'google_id'`
      );
      if (!googleIdx[0].cnt) {
        await connection.query(`ALTER TABLE users ADD INDEX idx_users_google_id (google_id)`);
        console.log('Index idx_users_google_id added.');
      }
    }

    // Backfill linked Google identities from legacy users.google_id if present.
    const [legacyGoogle] = await connection.query(
      `SELECT id, email, google_id, picture, custom_picture_url, google_picture_url
         FROM users
        WHERE google_id IS NOT NULL AND google_id <> ''`
    );

    for (const user of legacyGoogle) {
      const googlePicture = user.google_picture_url || user.picture || null;
      if (!user.google_picture_url && googlePicture) {
        await connection.query(
          `UPDATE users SET google_picture_url = ? WHERE id = ? AND (google_picture_url IS NULL OR google_picture_url = '')`,
          [googlePicture, user.id]
        );
      }
      // Preserve existing effective picture as custom if it differs? No safe heuristic;
      // do not guess custom uploads during backfill.

      await connection.query(
        `INSERT INTO user_auth_providers
           (user_id, provider, provider_user_id, provider_email, provider_email_verified, provider_profile_picture_url)
         VALUES (?, 'google', ?, ?, 1, ?)
         ON DUPLICATE KEY UPDATE
           user_id = VALUES(user_id),
           provider_email = VALUES(provider_email),
           provider_profile_picture_url = VALUES(provider_profile_picture_url),
           updated_at = CURRENT_TIMESTAMP`,
        [user.id, String(user.google_id), user.email || null, googlePicture]
      );
    }
    if (legacyGoogle.length) {
      console.log(`Backfilled ${legacyGoogle.length} legacy Google-linked user(s).`);
    }

    // Keep effective picture in sync for rows that have a source but empty effective picture.
    await connection.query(
      `UPDATE users
          SET picture = COALESCE(NULLIF(custom_picture_url, ''), NULLIF(google_picture_url, ''), picture)
        WHERE (picture IS NULL OR picture = '')
          AND (NULLIF(custom_picture_url, '') IS NOT NULL OR NULLIF(google_picture_url, '') IS NOT NULL)`
    );

    console.log('Migration successful.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    console.error(err);
    process.exitCode = 1;
  } finally {
    connection.release();
    await pool.end().catch(() => {});
  }
}

migrate();
