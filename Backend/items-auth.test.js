 
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createMockDatabaseManager,
  createMockDb,
  createTestToken,
  fetchJson,
  withTestApp
} from "./testUtils.js";

describe("/items auth flow", () => {
  it("rejects unauthenticated inventory requests", async () => {
    const db = createMockDb();

    await withTestApp(
      {
        databaseManager: createMockDatabaseManager({ db })
      },
      async ({ baseUrl }) => {
        const { response, data } = await fetchJson(baseUrl, "/items");

        assert.equal(response.status, 401);
        assert.match(data.error, /no token provided/i);
      }
    );
  });

  it("returns database unavailable when auth succeeds but no database is connected", async () => {
    const token = createTestToken({ role: "stores" });

    await withTestApp(
      {
        databaseManager: createMockDatabaseManager()
      },
      async ({ baseUrl }) => {
        const { response, data } = await fetchJson(baseUrl, "/items", {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });

        assert.equal(response.status, 503);
        assert.match(data.error, /database not available/i);
      }
    );
  });

  it("returns inventory to stores when the database is connected", async () => {
    const token = createTestToken({ id: 11, role: "stores" });
    const db = createMockDb({
      async execute(sql, params) {
        if (sql.includes("SELECT isActive, role, department_id FROM users WHERE id = ?")) {
          assert.equal(params[0], 11);
          return [[{ isActive: 1 }]];
        }

        if (sql.includes("FROM inventory ORDER BY name")) {
          return [[{ id: "INV-1", name: "Mouse", category: "Peripherals", type: "IT", quantity: 12 }]];
        }

        throw new Error(`Unexpected SQL: ${sql}`);
      }
    });

    await withTestApp(
      {
        databaseManager: createMockDatabaseManager({ db })
      },
      async ({ baseUrl }) => {
        const { response, data } = await fetchJson(baseUrl, "/items", {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });

        assert.equal(response.status, 200);
        assert.deepEqual(data, [
          { id: "INV-1", name: "Mouse", category: "Peripherals", type: "IT", quantity: 12 }
        ]);
      }
    );
  });

  // PUT /items/:id had no test at all, which is how it reached production
  // recording only the new quantity. "Set to 500" is not an adjustment record:
  // it cannot distinguish a correction of +400 from a write-off of -400, and a
  // stock adjustment is exactly the action an auditor needs to reconstruct.
  it("records a stock adjustment as previous, new and delta", async () => {
    const token = createTestToken({ id: 8, role: "stores" });
    const audits = [];

    const db = createMockDb({
      async execute(sql, params) {
        if (sql.includes("SELECT quantity FROM inventory WHERE id = ?")) {
          assert.deepEqual(params, ["INV-1"]);
          return [[{ quantity: 120 }]];
        }
        if (sql.includes("UPDATE inventory SET quantity = ?")) {
          assert.deepEqual(params, [40, "INV-1"]);
          return [[]];
        }
        if (sql.includes("INSERT INTO audit_logs")) {
          audits.push(params);
          return [[]];
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      }
    });

    await withTestApp(
      { databaseManager: createMockDatabaseManager({ db }) },
      async ({ baseUrl }) => {
        const { response } = await fetchJson(baseUrl, "/items/INV-1", {
          method: "PUT",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ quantity: 40 })
        });
        assert.equal(response.status, 200);
      }
    );

    assert.equal(audits.length, 1, "a stock adjustment must be audited");
    const [userId, action, entityId, details] = audits[0];
    assert.equal(userId, 8);
    assert.equal(action, "update_item");
    assert.equal(entityId, "INV-1");
    assert.deepEqual(JSON.parse(details), {
      previous_quantity: 120,
      new_quantity: 40,
      delta: -80
    });
  });

  it("returns 404 rather than auditing an adjustment to an item that does not exist", async () => {
    const token = createTestToken({ id: 8, role: "stores" });
    const audits = [];

    const db = createMockDb({
      async execute(sql) {
        if (sql.includes("SELECT quantity FROM inventory WHERE id = ?")) return [[]];
        if (sql.includes("UPDATE inventory SET quantity = ?")) {
          throw new Error("must not update an item that was not found");
        }
        if (sql.includes("INSERT INTO audit_logs")) {
          audits.push(true);
          return [[]];
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      }
    });

    await withTestApp(
      { databaseManager: createMockDatabaseManager({ db }) },
      async ({ baseUrl }) => {
        const { response } = await fetchJson(baseUrl, "/items/NOPE-9", {
          method: "PUT",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ quantity: 5 })
        });
        assert.equal(response.status, 404);
      }
    );

    assert.equal(audits.length, 0, "nothing happened, so nothing should be audited");
  });

  // Department / requester roles must never see the stock list or quantities.
  for (const role of ["user", "hod", "deputy_hod", "account", "account_manager", "it_manager"]) {
    it(`refuses the inventory list to the ${role} role without querying stock`, async () => {
      const token = createTestToken({ id: 11, role });
      const db = createMockDb({
        async execute(sql) {
          throw new Error(`Unexpected SQL: ${sql}`);
        }
      });

      await withTestApp(
        { databaseManager: createMockDatabaseManager({ db }) },
        async ({ baseUrl }) => {
          const { response, data } = await fetchJson(baseUrl, "/items", {
            headers: { Authorization: `Bearer ${token}` }
          });
          assert.equal(response.status, 403);
          assert.match(data.error, /not authorized/i);
        }
      );
    });
  }

  it("tells the admin when the Item ID already exists instead of a generic 500", async () => {
    const token = createTestToken({ id: 1, role: "admin" });
    const db = createMockDb({
      async execute(sql) {
        if (sql.includes("INSERT INTO inventory")) {
          throw Object.assign(
            new Error('duplicate key value violates unique constraint "inventory_pkey"'),
            { code: "23505" }
          );
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      }
    });

    await withTestApp(
      { databaseManager: createMockDatabaseManager({ db }) },
      async ({ baseUrl }) => {
        const { response, data } = await fetchJson(baseUrl, "/items", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ id: "INV-1", name: "Mouse", category: "Peripherals", type: "IT", quantity: 5 })
        });
        assert.equal(response.status, 409);
        assert.match(data.error, /"INV-1" already exists/);
      }
    );
  });

  it("still returns the inventory list to admin", async () => {
   for (const role of ["admin"]) {
    const token = createTestToken({ id: 1, role });
    const db = createMockDb({
      async execute(sql) {
        if (sql.includes("FROM inventory ORDER BY name")) return [[{ id: "INV-1", quantity: 3 }]];
        throw new Error(`Unexpected SQL: ${sql}`);
      }
    });

    await withTestApp(
      { databaseManager: createMockDatabaseManager({ db }) },
      async ({ baseUrl }) => {
        const { response, data } = await fetchJson(baseUrl, "/items", {
          headers: { Authorization: `Bearer ${token}` }
        });
        assert.equal(response.status, 200);
        assert.equal(data.length, 1);
      }
    );
   }
  });

  describe("/items/lookup", () => {
    const lookup = async (role, q, rows) => {
      const token = createTestToken({ id: 11, role });
      let seenParams = null;
      const db = createMockDb({
        async execute(sql, params) {
          if (sql.includes("FROM inventory") && sql.includes("LIKE")) {
            seenParams = params;
            return [rows];
          }
          throw new Error(`Unexpected SQL: ${sql}`);
        }
      });
      let result;
      await withTestApp(
        { databaseManager: createMockDatabaseManager({ db }) },
        async ({ baseUrl }) => {
          result = await fetchJson(baseUrl, `/items/lookup?q=${encodeURIComponent(q)}`, {
            headers: { Authorization: `Bearer ${token}` }
          });
        }
      );
      return { ...result, seenParams };
    };

    it("suggests matching items to a department user with a status but no quantity", async () => {
      const rows = [
        { id: "INV-1", name: "A4 Paper", category: "Stationery", type: "Paper", unit: "Ream", status: "ok" },
        { id: "INV-2", name: "A4 Envelope", category: "Stationery", type: "Paper", unit: "Box", status: "low" },
        { id: "INV-3", name: "A4 Folder", category: "Stationery", type: "Paper", unit: "Box", status: "out" }
      ];
      const { response, data, seenParams } = await lookup("user", "A4", rows);
      assert.equal(response.status, 200);
      assert.deepEqual(seenParams, ["%a4%", "%a4%", "a4%", "a4%"]);
      // A department user never sees "low": it is reported as plain "ok".
      assert.deepEqual(data, { items: rows.map((r) => (r.status === "low" ? { ...r, status: "ok" } : r)) });
      assert.equal(JSON.stringify(data).includes("quantity"), false);
    });

    it("never tells a department user an item is low, but does tell stores", async () => {
      const rows = [{ id: "INV-2", name: "A4 Envelope", status: "low" }];
      const asUser = await lookup("user", "A4", rows);
      assert.equal(asUser.data.items[0].status, "ok");
      const asStores = await lookup("stores", "A4", rows);
      assert.equal(asStores.data.items[0].status, "low");
    });

    it("escapes LIKE wildcards typed by the user", async () => {
      const { seenParams } = await lookup("hod", "50%_x", []);
      assert.deepEqual(seenParams, ["%50\\%\\_x%", "%50\\%\\_x%", "50\\%\\_x%", "50\\%\\_x%"]);
    });

    it("returns an empty list when nothing matches", async () => {
      const { response, data } = await lookup("hod", "Unicorn", []);
      assert.equal(response.status, 200);
      assert.deepEqual(data, { items: [] });
    });

    it("rejects an empty or one-character query", async () => {
      for (const q of ["   ", "a"]) {
        const { response } = await lookup("user", q, []);
        assert.equal(response.status, 400);
      }
    });
  });
});
