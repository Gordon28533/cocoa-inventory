/**
 * Read-only. Reports the departments the live system actually holds, plus the
 * item-data gaps that stop two of the reviewer requests from working.
 *
 * Nothing is written. Every call is a GET except the login itself.
 *
 * Run (PowerShell):
 *   $env:SHOT_STAFF_ID="ADMIN001"; $env:SHOT_PASSWORD="<password>"
 *   node docs/scripts/department_audit.cjs
 *
 * The credentials are read from the environment rather than written into this
 * file, so the script can be committed without carrying a password.
 *
 * Why this exists: "check all departments are available and correctly listed"
 * cannot be answered from the repository, because the department list is data,
 * not code. This prints what is there so the gap can be named.
 */
const API = process.env.API_URL || "https://cocoa-inventory-backend.onrender.com";
const STAFF_ID = process.env.SHOT_STAFF_ID;
const PASSWORD = process.env.SHOT_PASSWORD;

const TONER_CATEGORIES = ["Toner Stock"];

const pad = (value, width) => String(value ?? "").padEnd(width);
const rule = (char = "=") => console.log(char.repeat(74));

const asArray = (payload, ...keys) => {
  if (Array.isArray(payload)) return payload;
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
};

(async () => {
  if (!STAFF_ID || !PASSWORD) {
    console.error(
      "Set SHOT_STAFF_ID and SHOT_PASSWORD first — this script does not carry credentials."
    );
    process.exit(2);
  }

  const login = await fetch(`${API}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ staffId: STAFF_ID, password: PASSWORD })
  }).then((r) => r.json());

  if (!login.token) {
    console.error("Login failed:", login.message || JSON.stringify(login));
    process.exit(1);
  }

  const auth = { Authorization: `Bearer ${login.token}` };
  const get = (path) => fetch(`${API}${path}`, { headers: auth }).then((r) => r.json());

  const [rawDepts, rawUsers, rawItems, rawReqs] = await Promise.all([
    get("/departments"),
    get("/users"),
    get("/items?limit=500"),
    get("/requisitions?limit=500")
  ]);

  const departments = asArray(rawDepts, "departments");
  const users = asArray(rawUsers, "users");
  const items = asArray(rawItems, "items");
  const requisitions = asArray(rawReqs, "requisitions");

  // ── Departments ────────────────────────────────────────────────────────────
  rule();
  console.log(`DEPARTMENTS — ${departments.length} configured`);
  rule();
  console.log("  " + pad("id", 6) + pad("name", 30) + pad("head office", 13) + pad("users", 7) + "requisitions");

  const usersByDept = new Map();
  for (const u of users) {
    const key = String(u.department_id ?? u.department ?? "");
    usersByDept.set(key, (usersByDept.get(key) || 0) + 1);
  }

  const reqsByDept = new Map();
  for (const r of requisitions) {
    const key = String(r.department_id ?? r.department ?? "");
    reqsByDept.set(key, (reqsByDept.get(key) || 0) + 1);
  }

  for (const d of departments) {
    const id = String(d.id);
    console.log(
      "  " +
        pad(id, 6) +
        pad(d.name, 30) +
        pad(Number(d.is_head_office) === 1 ? "yes" : "no", 13) +
        pad(usersByDept.get(id) || usersByDept.get(d.name) || 0, 7) +
        (reqsByDept.get(id) || reqsByDept.get(d.name) || 0)
    );
  }

  // ── Problems worth naming ──────────────────────────────────────────────────
  const names = departments.map((d) => String(d.name).trim().toLowerCase());
  const duplicates = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];

  const emptyDepts = departments.filter((d) => {
    const id = String(d.id);
    const u = usersByDept.get(id) || usersByDept.get(d.name) || 0;
    const r = reqsByDept.get(id) || reqsByDept.get(d.name) || 0;
    return u === 0 && r === 0;
  });

  /* Departments whose name describes a LOCATION rather than a function.
     These are the rows the multi-site redesign note identifies as locations
     masquerading as departments — flagged, not changed. */
  const locationLike = departments.filter((d) =>
    /takeover|center|centre|branch|head office/i.test(String(d.name))
  );

  // Users whose department does not resolve to a configured department.
  const deptIds = new Set(departments.map((d) => String(d.id)));
  const orphanUsers = users.filter((u) => {
    const key = String(u.department_id ?? "");
    return key !== "" && !deptIds.has(key);
  });

  console.log();
  rule();
  console.log("DEPARTMENT FLAGS");
  rule();
  console.log(`  duplicate names                 : ${duplicates.length ? duplicates.join(", ") : "none"}`);
  console.log(`  no users and no requisitions    : ${emptyDepts.length ? emptyDepts.map((d) => d.name).join(", ") : "none"}`);
  console.log(`  named like a location, not a job: ${locationLike.length ? locationLike.map((d) => d.name).join(", ") : "none"}`);
  console.log(`  users pointing at a missing dept: ${orphanUsers.length}`);
  for (const u of orphanUsers) {
    console.log(`      ${u.name || u.staff_id || u.id} -> department_id=${u.department_id}`);
  }

  // ── Item data gaps that block the reviewer requests ────────────────────────
  const missingUnit = items.filter((i) => !i.unit);
  const toner = items.filter((i) => TONER_CATEGORIES.includes(i.category));
  const tonerMissingPrinter = toner.filter((i) => !i.printer_model);
  const tonerMissingColour = toner.filter((i) => !i.colour);

  console.log();
  rule();
  console.log(`ITEM DATA — ${items.length} items`);
  rule();
  console.log(`  no unit of issue recorded       : ${missingUnit.length} of ${items.length}`);
  for (const i of missingUnit.slice(0, 20)) console.log(`      ${pad(i.id, 12)}${i.name}`);
  if (missingUnit.length > 20) console.log(`      … and ${missingUnit.length - 20} more`);

  console.log(`  toner items                     : ${toner.length}`);
  console.log(`    without a printer model       : ${tonerMissingPrinter.length}`);
  console.log(`    without a colour              : ${tonerMissingColour.length}`);

  console.log();
  rule();
  console.log("WHAT THIS MEANS");
  rule();
  if (missingUnit.length === items.length && items.length > 0) {
    console.log("  Every item lacks a unit. Expected: POST /items never accepted a unit");
    console.log("  until this change, so no item has ever had one stored. The requisition");
    console.log("  form will show a dash until units are filled in against each item.");
  } else if (missingUnit.length > 0) {
    console.log(`  ${missingUnit.length} item(s) will show a dash instead of a unit in the requisition form.`);
  } else {
    console.log("  Every item has a unit — the requisition form can show it for all of them.");
  }
  if (toner.length > 0 && tonerMissingColour.length === toner.length) {
    console.log("  No toner item has a colour yet, so cartridges are still indistinguishable");
    console.log("  until the printer model and colour are entered against each one.");
  }
})().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
