import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildImportPlan, validateImportRow } from "./lib/itemImport.js";
import {
  createMockDatabaseManager,
  createMockDb,
  createTestToken,
  fetchJson,
  withTestApp
} from "./testUtils.js";

const good = (id, extra = {}) => ({
  id, name: `Item ${id}`, category: "Stationery", type: "Office", quantity: 5, ...extra
});

describe("validateImportRow", () => {
  it("accepts a complete row and trims text", () => {
    const { errors, clean } = validateImportRow(good("  CMC-1  ", { quantity: "12" }));
    assert.deepEqual(errors, []);
    assert.equal(clean.id, "CMC-1");
    assert.equal(clean.quantity, 12);
  });

  it("flags missing required fields, bad quantity and over-long text", () => {
    const { errors } = validateImportRow({
      id: "", name: "x".repeat(101), category: "C", type: "", quantity: "-3"
    });
    assert.ok(errors.includes("Item ID is required"));
    assert.ok(errors.includes("Type is required"));
    assert.ok(errors.some((e) => /Name is longer than 100/.test(e)));
    assert.ok(errors.some((e) => /Quantity must be a whole number/.test(e)));
  });

  it("rejects decimals and a blank quantity", () => {
    assert.ok(validateImportRow(good("A", { quantity: 2.5 })).errors.length > 0);
    assert.ok(validateImportRow(good("A", { quantity: "" })).errors.includes("Quantity is required"));
  });
});

describe("buildImportPlan", () => {
  it("separates new, existing (skip) and duplicate-in-file rows", () => {
    const plan = buildImportPlan(
      [good("A"), good("B"), good("a"), good("C")],
      new Set(["B"])
    );
    assert.deepEqual(plan.report.map((r) => r.status), ["new", "skip", "error", "new"]);
    assert.match(plan.report[2].messages[0], /appears twice.*row 1/);
    assert.equal(plan.summary.added, 2);
    assert.equal(plan.summary.skipped, 1);
    assert.equal(plan.summary.errors, 1);
  });

  it("marks existing rows as updates when updateExisting is on", () => {
    const plan = buildImportPlan([good("B")], new Set(["B"]), { updateExisting: true });
    assert.equal(plan.report[0].status, "update");
    assert.equal(plan.toUpdate.length, 1);
    assert.equal(plan.summary.skipped, 0);
  });
});

const setup = ({ existing = [], failOnInsertId = null, role = "stores" } = {}) => {
  const calls = { inserts: [], updates: [], audits: [], committed: 0, rolledBack: 0 };
  const db = createMockDb({
    async execute(sql, params) {
      if (sql.includes("SELECT id FROM inventory WHERE id IN")) {
        return [existing.filter((id) => params.includes(id)).map((id) => ({ id }))];
      }
      if (sql.includes("INSERT INTO inventory")) {
        if (params[0] === failOnInsertId) {
          const err = new Error("boom");
          err.code = "XX000";
          throw err;
        }
        calls.inserts.push(params[0]);
        return [[]];
      }
      if (sql.includes("UPDATE inventory SET name")) {
        calls.updates.push(params[params.length - 1]);
        return [[]];
      }
      if (sql.includes("INSERT INTO audit_logs")) {
        calls.audits.push(params);
        return [[]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    }
  });
  const origCommit = db.commit;
  db.commit = async () => { calls.committed += 1; return origCommit(); };
  db.rollback = async () => { calls.rolledBack += 1; };
  db.getConnection = async () => ({ ...db, release() {} });
  return { db, calls, token: createTestToken({ id: 3, role }) };
};

const post = (baseUrl, token, body) =>
  fetchJson(baseUrl, "/items/import", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

describe("POST /items/import", () => {
  it("forbids roles that cannot manage inventory", async () => {
    const { db, token } = setup({ role: "user" });
    await withTestApp({ databaseManager: createMockDatabaseManager({ db }) }, async ({ baseUrl }) => {
      const { response } = await post(baseUrl, token, { rows: [good("A")] });
      assert.equal(response.status, 403);
    });
  });

  it("dry run reports the outcome and writes nothing", async () => {
    const { db, calls, token } = setup({ existing: ["B"] });
    await withTestApp({ databaseManager: createMockDatabaseManager({ db }) }, async ({ baseUrl }) => {
      const { response, data } = await post(baseUrl, token, { rows: [good("A"), good("B")], dryRun: true });
      assert.equal(response.status, 200);
      assert.equal(data.summary.added, 1);
      assert.equal(data.summary.skipped, 1);
      assert.equal(calls.inserts.length, 0);
      assert.equal(calls.audits.length, 0);
    });
  });

  it("imports new items, skips existing ones and writes one audit entry", async () => {
    const { db, calls, token } = setup({ existing: ["B"] });
    await withTestApp({ databaseManager: createMockDatabaseManager({ db }) }, async ({ baseUrl }) => {
      const { response, data } = await post(baseUrl, token, {
        rows: [good("A"), good("B"), good("C")], fileName: "stock.xlsx"
      });
      assert.equal(response.status, 201);
      assert.deepEqual(calls.inserts, ["A", "C"]);
      assert.equal(calls.committed, 1);
      assert.equal(data.summary.skipped, 1);
      assert.equal(calls.audits.length, 1);
      assert.equal(calls.audits[0][1], "import_items");
      assert.match(calls.audits[0][3], /stock\.xlsx/);
    });
  });

  it("updates existing items only when asked to", async () => {
    const { db, calls, token } = setup({ existing: ["B"] });
    await withTestApp({ databaseManager: createMockDatabaseManager({ db }) }, async ({ baseUrl }) => {
      const { response } = await post(baseUrl, token, { rows: [good("B")], updateExisting: true });
      assert.equal(response.status, 201);
      assert.deepEqual(calls.updates, ["B"]);
      assert.equal(calls.inserts.length, 0);
    });
  });

  it("rejects the whole file with 422 when any row is bad", async () => {
    const { db, calls, token } = setup();
    await withTestApp({ databaseManager: createMockDatabaseManager({ db }) }, async ({ baseUrl }) => {
      const { response, data } = await post(baseUrl, token, { rows: [good("A"), good("A")] });
      assert.equal(response.status, 422);
      assert.equal(data.summary.errors, 1);
      assert.equal(calls.inserts.length, 0);
      assert.equal(calls.audits.length, 0);
    });
  });

  it("rolls back and writes no audit entry when a database write fails", async () => {
    const { db, calls, token } = setup({ failOnInsertId: "C" });
    await withTestApp({ databaseManager: createMockDatabaseManager({ db }) }, async ({ baseUrl }) => {
      const { response } = await post(baseUrl, token, { rows: [good("A"), good("C")] });
      assert.equal(response.status, 500);
      assert.equal(calls.rolledBack, 1);
      assert.equal(calls.committed, 0);
      assert.equal(calls.audits.length, 0);
    });
  });

  it("enforces the row limit and rejects an empty file", async () => {
    const { db, token } = setup();
    await withTestApp({ databaseManager: createMockDatabaseManager({ db }) }, async ({ baseUrl }) => {
      const empty = await post(baseUrl, token, { rows: [] });
      assert.equal(empty.response.status, 400);
      const huge = await post(baseUrl, token, { rows: Array.from({ length: 2001 }, (_, i) => good(`I${i}`)) });
      assert.equal(huge.response.status, 400);
      assert.match(huge.data.error, /2000/);
    });
  });
});
