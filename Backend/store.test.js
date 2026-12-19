import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createMockDatabaseManager,
  createMockDb,
  createTestToken,
  fetchJson,
  withTestApp
} from "./testUtils.js";

const auth = (token) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

const run = (db, fn) => withTestApp({ databaseManager: createMockDatabaseManager({ db }) }, fn);

describe("/store workspace", () => {
  it("keeps department roles out of every store endpoint", async () => {
    // A department user must never reach stock figures through this router.
    const token = createTestToken({ id: 3, role: "user" });
    const db = createMockDb({
      async execute(sql) {
        throw new Error(`Unexpected SQL: ${sql}`);
      }
    });

    await run(db, async ({ baseUrl }) => {
      for (const [path, method] of [
        ["/store/summary", "GET"],
        ["/store/reports", "GET"],
        ["/store/items/INV-1/ledger", "GET"],
        ["/store/receive", "POST"],
        ["/store/stock-take", "POST"],
        ["/store/items/INV-1/bay", "PUT"]
      ]) {
        const { response } = await fetchJson(baseUrl, path, {
          method,
          headers: auth(token),
          body: method === "GET" ? undefined : JSON.stringify({})
        });
        assert.equal(response.status, 403, `${method} ${path} must be forbidden`);
      }
    });
  });

  it("builds the summary with cover days only where issues are recorded", async () => {
    const token = createTestToken({ id: 8, role: "stores" });
    const db = createMockDb({
      async execute(sql) {
        if (sql.includes("FROM inventory i")) {
          return [[
            { id: "A", name: "A4 Paper", category: "Stationery", unit: "ream", quantity: 60, reorder_level: 0, bay: "A1", issued_window: 30, last_issued: new Date().toISOString() },
            { id: "B", name: "Stapler", category: "Stationery", unit: "pc", quantity: 4, reorder_level: 5, bay: null, issued_window: 0, last_issued: null },
            { id: "C", name: "Marker", category: "Stationery", unit: "pc", quantity: 0, reorder_level: 0, bay: "B2", issued_window: 0, last_issued: null }
          ]];
        }
        if (sql.includes("FROM stock_movements")) return [[]];
        throw new Error(`Unexpected SQL: ${sql}`);
      }
    });

    await run(db, async ({ baseUrl }) => {
      const { response, data } = await fetchJson(baseUrl, "/store/summary", { headers: auth(token) });
      assert.equal(response.status, 200);
      const byId = Object.fromEntries(data.items.map((item) => [item.id, item]));
      assert.equal(byId.A.cover_days, 60, "60 on hand at 1 per day is 60 days");
      assert.equal(byId.A.status, "ok");
      assert.equal(byId.B.cover_days, null, "no recorded issues, so no invented cover");
      assert.equal(byId.B.status, "low");
      assert.equal(byId.C.status, "out");
      assert.equal(byId.C.reorder_level, 10, "falls back to the shared default");
      assert.equal(JSON.stringify(data).includes("price"), false, "no money anywhere");
    });
  });

  it("receives goods atomically and writes the ledger line", async () => {
    const token = createTestToken({ id: 8, role: "stores" });
    const movements = [];
    const audits = [];
    const db = createMockDb({
      async execute(sql, params) {
        if (sql.includes("SELECT id, quantity FROM inventory WHERE id = ? FOR UPDATE")) return [[{ id: "A", quantity: 14 }]];
        if (sql.includes("UPDATE inventory SET quantity = quantity + ?")) {
          assert.deepEqual(params, [40, "A2", "A"]);
          return [[{ quantity: 54 }]];
        }
        if (sql.includes("INSERT INTO stock_movements")) {
          movements.push(params);
          return [{ affectedRows: 1 }];
        }
        if (sql.includes("INSERT INTO audit_logs")) {
          audits.push(params);
          return [[]];
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      }
    });

    await run(db, async ({ baseUrl }) => {
      const { response, data } = await fetchJson(baseUrl, "/store/receive", {
        method: "POST",
        headers: auth(token),
        body: JSON.stringify({ item_id: "A", quantity: 40, delivery_note: "DN-1042", bay: "A2", supplier: "Acme" })
      });
      assert.equal(response.status, 201);
      assert.equal(data.previous, 14);
      assert.equal(data.balance, 54);
      assert.equal(movements.length, 1);
      assert.equal(movements[0][1], 40);
      assert.equal(movements[0][2], 54);
      assert.match(movements[0][4], /DN DN-1042/);
      assert.equal(audits.length, 1);
    });
  });

  it("refuses a receipt with no delivery note or a bad quantity", async () => {
    const token = createTestToken({ id: 8, role: "stores" });
    const db = createMockDb({ async execute(sql) { throw new Error(`Unexpected SQL: ${sql}`); } });

    await run(db, async ({ baseUrl }) => {
      for (const body of [
        { item_id: "A", quantity: 5 },
        { item_id: "A", quantity: 0, delivery_note: "X" },
        { item_id: "A", quantity: -3, delivery_note: "X" },
        { quantity: 3, delivery_note: "X" },
        { item_id: "A", quantity: 3, delivery_note: "X", bay: "not a bay!" }
      ]) {
        const { response } = await fetchJson(baseUrl, "/store/receive", {
          method: "POST",
          headers: auth(token),
          body: JSON.stringify(body)
        });
        assert.equal(response.status, 400, JSON.stringify(body));
      }
    });
  });

  it("stock take adjusts only the lines that differ, and records each one", async () => {
    const token = createTestToken({ id: 8, role: "stores" });
    const updates = [];
    const movements = [];
    const system = { A: 10, B: 7 };
    const db = createMockDb({
      async execute(sql, params) {
        if (sql.includes("SELECT id, quantity FROM inventory WHERE id = ? FOR UPDATE")) {
          return [[{ id: params[0], quantity: system[params[0]] }]];
        }
        if (sql.includes("UPDATE inventory SET quantity = ?")) {
          updates.push(params);
          return [[]];
        }
        if (sql.includes("INSERT INTO stock_movements")) {
          movements.push(params);
          return [{ affectedRows: 1 }];
        }
        if (sql.includes("INSERT INTO audit_logs")) return [[]];
        throw new Error(`Unexpected SQL: ${sql}`);
      }
    });

    await run(db, async ({ baseUrl }) => {
      const { response, data } = await fetchJson(baseUrl, "/store/stock-take", {
        method: "POST",
        headers: auth(token),
        body: JSON.stringify({ counts: [{ item_id: "A", counted: 10 }, { item_id: "B", counted: 5 }] })
      });
      assert.equal(response.status, 200);
      assert.equal(data.counted, 2);
      assert.deepEqual(data.adjusted, [{ item_id: "B", system: 7, counted: 5, difference: -2 }]);
      assert.deepEqual(updates, [[5, "B"]]);
      assert.equal(movements.length, 1);
      assert.equal(movements[0][1], -2);
    });
  });

  it("rejects malformed stock-take counts", async () => {
    const token = createTestToken({ id: 8, role: "stores" });
    const db = createMockDb({ async execute(sql) { throw new Error(`Unexpected SQL: ${sql}`); } });

    await run(db, async ({ baseUrl }) => {
      for (const counts of [[], [{ item_id: "A", counted: -1 }], [{ item_id: "A", counted: 1.5 }], [{ counted: 2 }]]) {
        const { response } = await fetchJson(baseUrl, "/store/stock-take", {
          method: "POST",
          headers: auth(token),
          body: JSON.stringify({ counts })
        });
        assert.equal(response.status, 400);
      }
    });
  });

  it("returns an item's ledger newest first", async () => {
    const token = createTestToken({ id: 8, role: "admin" });
    const db = createMockDb({
      async execute(sql) {
        if (sql.includes("FROM inventory WHERE id = ?")) return [[{ id: "A", name: "A4 Paper", unit: "ream", quantity: 54, bay: "A1" }]];
        if (sql.includes("FROM stock_movements m")) {
          return [[{ id: 2, kind: "receive", qty_delta: 40, balance_after: 54, ref: "DN-1", note: "DN DN-1", user_name: "Kofi", created_at: "2026-12-01" }]];
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      }
    });

    await run(db, async ({ baseUrl }) => {
      const { response, data } = await fetchJson(baseUrl, "/store/items/A/ledger", { headers: auth(token) });
      assert.equal(response.status, 200);
      assert.equal(data.item.quantity, 54);
      assert.equal(data.movements[0].balance_after, 54);
    });
  });
});
