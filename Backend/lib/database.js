import crypto from "node:crypto";
import bcrypt from "bcrypt";
import pg from "pg";
import {
  ADMIN_STAFF_NAME,
  ADMIN_STAFF_ID,
  ADMIN_PASSWORD_HASH,
  ADMIN_PASSWORD_HASH_IS_DEFAULT,
  BCRYPT_ROUNDS,
} from "./config.js";

const { Pool } = pg;

export function createDatabaseManager({ env = process.env, logger = console } = {}) {
  let pool = null;

  // ── Compatibility helpers ─────────────────────────────────────────────────
  //
  // The rest of the codebase was written for mysql2, which uses:
  //   • ? placeholders
  //   • db.execute(sql, params) → [rows, fields]
  //   • db.query(sql, params)   → [ResultSetHeader, fields]  (INSERT/UPDATE/DELETE)
  //   • pool.getConnection() / conn.release()
  //
  // This shim makes pg behave the same way so no route file needs changing.
  // ─────────────────────────────────────────────────────────────────────────

  /** Convert MySQL ? placeholders to PostgreSQL $1, $2, … */
  function convertPlaceholders(sql) {
    let i = 0;
    return sql.replace(/\?/g, () => `$${++i}`);
  }

  /**
   * Run a query against any pg Pool or PoolClient.
   * Returns [rows] to mirror mysql2's destructured response.
   * For INSERT statements without RETURNING, automatically appends
   * "RETURNING id" so callers can read rows.insertId (= rows[0].id).
   */
  async function pgQuery(client, sql, params = []) {
    const isInsert = /^\s*INSERT\b/i.test(sql);
    let finalSql = convertPlaceholders(sql);

    if (isInsert && !/\bRETURNING\b/i.test(finalSql)) {
      finalSql += " RETURNING id";
    }

    const result = await client.query(finalSql, params);
    const rows = result.rows;

    // Attach insertId on the array object so callers can do:
    //   const [result] = await db.query(...); result.insertId
    if (isInsert && rows.length > 0) {
      rows.insertId = rows[0].id;
    }

    return [rows];
  }

  /**
   * Wrap a checked-out pg PoolClient to look like a mysql2 Connection.
   * Used by withTransaction() in lib/requisitions.js.
   */
  function wrapConnection(client) {
    return {
      execute:         (sql, params) => pgQuery(client, sql, params),
      query:           (sql, params) => pgQuery(client, sql, params),
      beginTransaction: ()           => client.query("BEGIN"),
      commit:           ()           => client.query("COMMIT"),
      rollback:         ()           => client.query("ROLLBACK"),
      release:          ()           => client.release(),
    };
  }

  // ── Public API ────────────────────────────────────────────────────────────

  function getDb() {
    if (!pool) return null;
    return {
      execute:       (sql, params) => pgQuery(pool, sql, params),
      query:         (sql, params) => pgQuery(pool, sql, params),
      /** Mirrors mysql2 pool.getConnection() – used by withTransaction() */
      getConnection: async () => {
        const client = await pool.connect();
        return wrapConnection(client);
      },
    };
  }

  function getDatabaseStatus() {
    return pool ? "connected" : "disconnected";
  }

  async function connect() {
    try {
      if (!env.DATABASE_URL) {
        logger.error("Missing required DATABASE_URL environment variable");
        return false;
      }

      pool = new Pool({
        connectionString: env.DATABASE_URL,
        // Render (and most hosted PG services) require SSL in production.
        // rejectUnauthorized:false is safe here because the connection string
        // already contains the correct host / credentials.
        ssl: env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false,
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 5_000,
      });

      // Verify connectivity before reporting success
      const client = await pool.connect();
      client.release();

      logger.log("Database connected successfully");
      return true;
    } catch (error) {
      logger.error("Database connection failed:", error.message);
      pool = null;
      return false;
    }
  }

  function requireDatabase(req, res, next) {
    if (!pool) {
      return res.status(503).json({ error: "Database not available" });
    }
    next();
  }

  // ── Schema helpers ────────────────────────────────────────────────────────

  /**
   * Add `column` to `table` only when it does not already exist.
   * Uses information_schema so it is safe to call on every startup.
   */
  async function runIfColumnMissing(db, table, column, alterSql) {
    // NOTE: SQL already uses $1/$2 (not ?), so convertPlaceholders is a no-op.
    const [rows] = await db.execute(
      `SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
      [table, column]
    );
    if (!rows.length) {
      logger.log(`Adding column ${table}.${column}…`);
      await db.execute(alterSql, []);
    }
  }

  /**
   * Change a column's type only when it is not already the wanted type.
   * Safe to call on every startup; the ALTER runs at most once.
   */
  async function runIfColumnType(db, table, column, wantedType, alterSql) {
    const [rows] = await db.execute(
      `SELECT data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
      [table, column]
    );
    if (!rows.length) return;                       // column absent; nothing to convert
    if (rows[0].data_type === wantedType) return;   // already converted

    logger.log(
      `Converting ${table}.${column} from ${rows[0].data_type} to ${wantedType}…`
    );
    await db.execute(alterSql, []);
  }

  /**
   * Add a named constraint only when it is not already present.
   * Any existing rows that violate it are repaired first, since ALTER TABLE
   * validates against current data and would otherwise fail on every boot.
   */
  async function runIfConstraintMissing(db, name, alterSql, repairSql = null) {
    const [rows] = await db.execute(
      "SELECT 1 FROM pg_constraint WHERE conname = $1",
      [name]
    );
    if (rows.length) return;

    if (repairSql) {
      await db.execute(repairSql, []);
    }

    logger.log(`Adding constraint ${name}…`);
    await db.execute(alterSql, []);
  }

  async function ensureSchema() {
    if (!pool) return;

    const db = getDb();

    try {
      // ── Core tables ───────────────────────────────────────────────────────
      // SMALLINT is used for boolean-like columns so that existing code which
      // inserts/compares 0 and 1 continues to work without changes.

      await db.execute(`
        CREATE TABLE IF NOT EXISTS departments (
          id             SERIAL       PRIMARY KEY,
          name           VARCHAR(100) NOT NULL UNIQUE,
          description    TEXT,
          is_head_office SMALLINT     NOT NULL DEFAULT 0
        )
      `, []);

      await db.execute(`
        CREATE TABLE IF NOT EXISTS users (
          id            SERIAL       PRIMARY KEY,
          "staffName"   VARCHAR(100) NOT NULL UNIQUE,
          "staffId"     VARCHAR(50)  NOT NULL UNIQUE,
          password      TEXT         NOT NULL,
          role          VARCHAR(50)  NOT NULL DEFAULT 'user',
          department_id INTEGER      REFERENCES departments(id) ON DELETE SET NULL,
          "isActive"    SMALLINT     NOT NULL DEFAULT 1,
          created_at    TIMESTAMP    NOT NULL DEFAULT NOW()
        )
      `, []);

      await db.execute(`
        CREATE TABLE IF NOT EXISTS inventory (
          id            VARCHAR(50)  PRIMARY KEY,
          name          VARCHAR(255) NOT NULL,
          category      VARCHAR(100),
          type          VARCHAR(100),
          quantity      INTEGER      NOT NULL DEFAULT 0,
          unit          VARCHAR(50),
          reorder_level INTEGER      NOT NULL DEFAULT 0,
          description   TEXT,
          printer_model VARCHAR(100),
          colour        VARCHAR(40),
          created_at    TIMESTAMP    NOT NULL DEFAULT NOW(),
          updated_at    TIMESTAMP    NOT NULL DEFAULT NOW()
        )
      `, []);

      await db.execute(`
        CREATE TABLE IF NOT EXISTS requisitions (
          id                         SERIAL       PRIMARY KEY,
          item_id                    VARCHAR(50)  NOT NULL,
          requested_by               VARCHAR(100),
          department                 VARCHAR(100),
          department_id              INTEGER      REFERENCES departments(id) ON DELETE SET NULL,
          quantity                   INTEGER      NOT NULL DEFAULT 1,
          status                     VARCHAR(50)  NOT NULL DEFAULT 'pending',
          unique_code                VARCHAR(20),
          is_it_item                 SMALLINT     NOT NULL DEFAULT 0,
          is_head_office             SMALLINT     NOT NULL DEFAULT 0,
          batch_id                   VARCHAR(50),
          created_at                 TIMESTAMP    NOT NULL DEFAULT NOW(),
          hod_approved_by            INTEGER,
          branch_account_approved_by INTEGER,
          ho_account_approved_by     INTEGER,
          it_approved_by             INTEGER,
          account_approved_by        INTEGER,
          fulfilled_by               VARCHAR(100),
          rejected_by                INTEGER
        )
      `, []);

      await db.execute(`
        CREATE TABLE IF NOT EXISTS audit_logs (
          id             SERIAL       PRIMARY KEY,
          user_id        INTEGER      REFERENCES users(id) ON DELETE SET NULL,
          action         VARCHAR(100) NOT NULL,
          -- Holds either a numeric requisition id or a hex batch_id, so it must
          -- be textual. As INTEGER it silently discarded every batch-scoped
          -- entry: the whole requisition lifecycle went unaudited.
          requisition_id VARCHAR(64),
          details        TEXT,
          timestamp      TIMESTAMP    NOT NULL DEFAULT NOW()
        )
      `, []);

      // ── Post-create seeds / idempotent migrations ─────────────────────────

      // Flag the canonical Head Office department
      await db.execute(
        `UPDATE departments SET is_head_office = 1
         WHERE name = 'Head Office' AND is_head_office = 0`,
        []
      );

      // Ensure late-added columns are present on existing deployments
      await runIfColumnMissing(db, "departments",  "is_head_office",
        "ALTER TABLE departments ADD COLUMN is_head_office SMALLINT NOT NULL DEFAULT 0");
      await runIfColumnMissing(db, "requisitions", "is_head_office",
        "ALTER TABLE requisitions ADD COLUMN is_head_office SMALLINT NOT NULL DEFAULT 0");
      await runIfColumnMissing(db, "audit_logs",   "details",
        "ALTER TABLE audit_logs ADD COLUMN details TEXT NULL");

      // audit_logs.requisition_id was INTEGER, but every requisition-lifecycle
      // action logs a batch_id — a 12-character hex string from
      // crypto.randomBytes(6). PostgreSQL rejected those with "invalid input
      // syntax for type integer", logAudit caught the error and continued, and
      // the approval still succeeded. The result: creation, approval, rejection
      // and fulfilment were NEVER written to the audit log, while user and
      // password actions (numeric or null ids) were — which is why the table
      // looked populated. Widening the column makes the identifier match what
      // the application actually logs. Existing integer values cast cleanly.
      await runIfColumnType(db, "audit_logs", "requisition_id", "character varying",
        "ALTER TABLE audit_logs ALTER COLUMN requisition_id TYPE VARCHAR(64) " +
        "USING requisition_id::text");
      // inventoryRoutes both SELECTs and INSERTs an item "type", but the column
      // was never in the original CREATE TABLE. Without it, GET /items and
      // POST /items both fail with 'column "type" does not exist' — the latter
      // surfacing to the user as "Failed to add item".
      await runIfColumnMissing(db, "inventory",    "type",
        "ALTER TABLE inventory ADD COLUMN type VARCHAR(100)");
      // InventoryList renders a "Last Updated" column from this value. Without
      // it the field was permanently N/A. Existing rows are seeded from
      // created_at rather than the migration timestamp, so the first render
      // shows when the item was actually added instead of when the column was.
      await runIfColumnMissing(db, "inventory",    "updated_at",
        "ALTER TABLE inventory ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT NOW()");
      // Toner and cartridge stock is only identifiable by the printer it fits
      // and its colour: without these, two rows reading "HP Toner Cartridge"
      // are indistinguishable, and a requester cannot ask for the right one.
      // Both are nullable and only collected for toner categories, so existing
      // stationery and general rows are unaffected.
      await runIfColumnMissing(db, "inventory",    "printer_model",
        "ALTER TABLE inventory ADD COLUMN printer_model VARCHAR(100)");
      await runIfColumnMissing(db, "inventory",    "colour",
        "ALTER TABLE inventory ADD COLUMN colour VARCHAR(40)");
      await db.execute(
        "UPDATE inventory SET updated_at = created_at WHERE updated_at < created_at",
        []
      );

      // Storekeeper workspace: the shelf/bay an item sits in (e.g. "A1"), and a
      // ledger of every receipt, issue and stock-take adjustment. The ledger is
      // what days-of-cover, the bin card and the reports are computed from.
      // There is deliberately no price or value column: this system never
      // handles money. History starts when this table is created; nothing is
      // back-filled, so cover shows as "no history" until issues are recorded.
      await runIfColumnMissing(db, "inventory", "bay",
        "ALTER TABLE inventory ADD COLUMN bay VARCHAR(10) NULL");
      await db.execute(`
        CREATE TABLE IF NOT EXISTS stock_movements (
          id            SERIAL       PRIMARY KEY,
          item_id       VARCHAR(50)  NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
          kind          VARCHAR(10)  NOT NULL,
          qty_delta     INTEGER      NOT NULL,
          balance_after INTEGER,
          ref           VARCHAR(64),
          note          TEXT,
          user_id       INTEGER,
          created_at    TIMESTAMP    NOT NULL DEFAULT NOW()
        )
      `, []);
      await db.execute(
        "CREATE INDEX IF NOT EXISTS stock_movements_item_created_idx ON stock_movements (item_id, created_at DESC)",
        []
      );

      // Final backstop against over-issue. Row locking in
      // deductInventoryForRequisitions already prevents concurrent fulfilments
      // from both deducting the same stock, but a constraint makes a negative
      // quantity unrepresentable no matter what any future code path does.
      await runIfConstraintMissing(
        db,
        "inventory_quantity_non_negative",
        "ALTER TABLE inventory ADD CONSTRAINT inventory_quantity_non_negative CHECK (quantity >= 0)",
        "UPDATE inventory SET quantity = 0 WHERE quantity < 0"
      );
      await runIfColumnMissing(db, "requisitions", "rejected_by",
        "ALTER TABLE requisitions ADD COLUMN rejected_by INTEGER NULL");
      // staffId was added to users after the initial deployment; add it as nullable
      // so existing rows are not broken, then patch them below.
      await runIfColumnMissing(db, "users", "staffId",
        `ALTER TABLE users ADD COLUMN "staffId" VARCHAR(50) DEFAULT ''`);

      // ── Initial seed data (idempotent) ────────────────────────────────────
      // Insert default departments if they don't exist yet.
      await db.execute(`
        INSERT INTO departments (name, description, is_head_office) VALUES
          ('Head Office',             'Head office approvals and fulfillment', 1),
          ('Tema Takeover Center',    'Tema branch operations',                0),
          ('Kumasi Takeover Center',  'Kumasi branch operations',              0),
          ('Takoradi Takeover Center','Takoradi branch operations',            0),
          ('IT',                      'Information Technology',                0),
          ('HR',                      'Human Resources',                       0),
          ('Finance',                 'Finance Department',                    0),
          ('Stores',                  'Stores Department',                     0)
        ON CONFLICT (name) DO NOTHING
      `, []);

      // Insert default admin user if not present yet.
      // Credentials and password hash are read from config.js (env-driven).
      // Override ADMIN_STAFF_NAME, ADMIN_STAFF_ID, and ADMIN_PASSWORD_HASH in
      // environment variables to avoid deploying with the default password.
      //
      // IMPORTANT: this must use VALUES, not `SELECT $1, $2, $3 … WHERE NOT
      // EXISTS (…)`. PostgreSQL gives a bare SELECT list of bind parameters no
      // type context, so that form fails at parse time with
      //   "could not determine data type of parameter $1"
      // which aborted the whole seed block and left the deployment with no
      // admin account at all. With VALUES, PostgreSQL infers each parameter's
      // type from the target column. `ON CONFLICT DO NOTHING` without a
      // conflict target makes the statement safe against any unique violation
      // ("staffName" or "staffId") when it re-runs on every boot.
      // In production the well-known default hash (admin123) is never used:
      // when ADMIN_PASSWORD_HASH is not set, a random one-time password is
      // generated and logged once. Existing admin rows are left untouched.
      let adminPasswordHash = ADMIN_PASSWORD_HASH;
      if (ADMIN_PASSWORD_HASH_IS_DEFAULT && env.NODE_ENV === "production") {
        const oneTimePassword = crypto.randomBytes(12).toString("base64url");
        adminPasswordHash = await bcrypt.hash(oneTimePassword, BCRYPT_ROUNDS);
        logger.warn(
          `ADMIN_PASSWORD_HASH is not set. If the admin account is created on this boot, ` +
          `its one-time password is: ${oneTimePassword} (change it after first login).`
        );
      }
      await db.execute(
        `INSERT INTO users ("staffName", "staffId", password, role, department_id, "isActive")
         VALUES ($1, $2, $3, 'admin',
                 (SELECT id FROM departments WHERE name = 'Head Office' LIMIT 1),
                 1)
         ON CONFLICT DO NOTHING`,
        [ADMIN_STAFF_NAME, ADMIN_STAFF_ID, adminPasswordHash]
      );

      // Patch the admin account: if the row pre-dates the staffId column, it will
      // have an empty staffId. Ensure it is always set to the canonical value.
      await db.execute(
        `UPDATE users SET "staffId" = $1
         WHERE "staffName" = $2 AND ("staffId" IS NULL OR "staffId" = '')`,
        [ADMIN_STAFF_ID, ADMIN_STAFF_NAME]
      );

      // Verify the bootstrap actually landed. A silent failure here is the
      // difference between a working deployment and one nobody can log into,
      // so it is worth an explicit check rather than assuming the INSERT ran.
      const [adminRows] = await db.execute(
        `SELECT id, "staffId", role, "isActive" FROM users WHERE "staffId" = $1`,
        [ADMIN_STAFF_ID]
      );

      if (adminRows.length === 0) {
        logger.error(
          `ADMIN BOOTSTRAP FAILED — no user row with staffId="${ADMIN_STAFF_ID}". ` +
          `Every login attempt will be rejected until this is resolved.`
        );
      } else {
        logger.log(
          `Admin account present — staffId="${adminRows[0].staffId}", ` +
          `role="${adminRows[0].role}", isActive=${adminRows[0].isActive}`
        );
      }

      const [countRows] = await db.execute(
        "SELECT COUNT(*)::int AS count FROM users",
        []
      );
      logger.log(
        `Schema check complete — ${countRows[0].count} user account(s) in database`
      );
    } catch (error) {
      // Surface the full PostgreSQL error detail. Logging the bare error object
      // hid the root cause of the admin-bootstrap failure for an entire
      // deployment cycle, so each diagnostic field is printed explicitly.
      logger.error("Schema check/update FAILED:", error.message);
      if (error.code)     logger.error("  pg code:  ", error.code);
      if (error.detail)   logger.error("  detail:   ", error.detail);
      if (error.hint)     logger.error("  hint:     ", error.hint);
      if (error.position) logger.error("  position: ", error.position);
      logger.error(error.stack);
    }
  }

  return {
    connect,
    ensureSchema,
    getDb,
    getDatabaseStatus,
    requireDatabase,
  };
}
