import express from "express";
import { badRequest, forbidden, logUnexpectedError, notFound, serverError } from "../lib/httpResponses.js";
import { canManageInventory, canViewInventory } from "../lib/roles.js";
import { hasText, parsePositiveInteger } from "../lib/validation.js";
import { withTransaction } from "../lib/requisitions.js";

// Same cut-off the stock list and the item look-up use when an item has no
// reorder level of its own.
const DEFAULT_REORDER_LEVEL = 10;
// An item nobody has asked for in this many days is "slow" stock.
const SLOW_STOCK_DAYS = 60;
const USAGE_WINDOW_DAYS = 30;
const BAY_PATTERN = /^[A-Za-z0-9-]{1,10}$/;
const MAX_COUNTS = 500;

const toNumber = (value) => Number(value) || 0;

/** Optional free text, trimmed; null when empty. */
const cleanText = (value, max) => {
  const text = value == null ? "" : String(value).trim();
  return text === "" ? null : text.slice(0, max);
};

const daysSince = (date, now) =>
  date ? Math.floor((now - new Date(date).getTime()) / 86400000) : null;

/**
 * Storekeeper workspace API. Everything here is for the people who run the
 * store (role stores, and admin), and nothing returns a price or a value:
 * this system never deals with money.
 */
export function createStoreRouter({ getDb, requireAuth, requireDatabase, logAudit }) {
  const router = express.Router();

  const requireStoreView = (req, res, next) =>
    canViewInventory(req.user) ? next() : forbidden(res, "Not authorized to view the store workspace");
  const requireStoreWrite = (req, res, next) =>
    canManageInventory(req.user) ? next() : forbidden(res, "Not authorized to change stock");

  // One round trip's worth of everything the dashboard tabs need: the register
  // with usage figures, plus the in/out chart and the most-requested ranking.
  router.get("/store/summary", requireAuth, requireDatabase, requireStoreView, async (req, res) => {
    const db = getDb();
    const now = Date.now();

    try {
      const [items] = await db.execute(
        `SELECT i.id, i.name, i.category, i.unit, i.quantity, i.reorder_level, i.bay, i.updated_at,
                COALESCE(m.issued_window, 0) AS issued_window,
                m.last_issued
         FROM inventory i
         LEFT JOIN (
           SELECT item_id,
                  SUM(CASE WHEN created_at >= NOW() - INTERVAL '${USAGE_WINDOW_DAYS} days' THEN -qty_delta ELSE 0 END) AS issued_window,
                  MAX(created_at) AS last_issued
           FROM stock_movements WHERE kind = 'issue' GROUP BY item_id
         ) m ON m.item_id = i.id
         ORDER BY i.name`,
        []
      );

      const [flow] = await db.execute(
        `SELECT TO_CHAR(created_at::date, 'YYYY-MM-DD') AS day,
                SUM(CASE WHEN qty_delta > 0 THEN qty_delta ELSE 0 END) AS qty_in,
                SUM(CASE WHEN kind = 'issue' THEN -qty_delta ELSE 0 END) AS qty_out
         FROM stock_movements
         WHERE created_at >= NOW() - INTERVAL '14 days'
         GROUP BY created_at::date ORDER BY created_at::date`,
        []
      );

      const register = items.map((row) => {
        const quantity = toNumber(row.quantity);
        const reorderLevel = toNumber(row.reorder_level) > 0 ? toNumber(row.reorder_level) : DEFAULT_REORDER_LEVEL;
        const issuedWindow = toNumber(row.issued_window);
        const lastIssuedDays = daysSince(row.last_issued, now);
        // Cover only means something once issues have been recorded. Without
        // history it stays null and the screen says so, rather than guessing.
        const coverDays = issuedWindow > 0 ? Math.floor(quantity / (issuedWindow / USAGE_WINDOW_DAYS)) : null;

        let status = "ok";
        if (quantity <= 0) status = "out";
        else if (quantity <= reorderLevel) status = "low";
        else if (lastIssuedDays !== null && lastIssuedDays >= SLOW_STOCK_DAYS) status = "slow";

        return {
          id: row.id,
          name: row.name,
          category: row.category,
          unit: row.unit,
          quantity,
          reorder_level: reorderLevel,
          bay: row.bay || null,
          updated_at: row.updated_at,
          issued_30d: issuedWindow,
          last_issued_days: lastIssuedDays,
          cover_days: coverDays,
          status
        };
      });

      const [recent] = await db.execute(
        `SELECT m.created_at, m.qty_delta, i.name
         FROM stock_movements m JOIN inventory i ON i.id = m.item_id
         WHERE m.kind = 'receive' ORDER BY m.created_at DESC, m.id DESC LIMIT 8`,
        []
      );

      const topIssued = register
        .filter((item) => item.issued_30d > 0)
        .sort((a, b) => b.issued_30d - a.issued_30d)
        .slice(0, 6)
        .map(({ id, name, unit, issued_30d }) => ({ id, name, unit, issued: issued_30d }));

      res.json({
        items: register,
        flow: flow.map((row) => ({ day: row.day, in: toNumber(row.qty_in), out: toNumber(row.qty_out) })),
        top_issued: topIssued,
        recent_receipts: recent.map((row) => ({ name: row.name, quantity: toNumber(row.qty_delta), at: row.created_at })),
        has_history: flow.length > 0 || register.some((item) => item.last_issued_days !== null)
      });
    } catch (error) {
      logUnexpectedError(console, "Error building store summary", error);
      return serverError(res, "Failed to load the store summary", error);
    }
  });

  // Balance card for one item: every movement, newest first, with who did it.
  router.get("/store/items/:id/ledger", requireAuth, requireDatabase, requireStoreView, async (req, res) => {
    const db = getDb();

    try {
      const [[item]] = await db.execute(
        "SELECT id, name, unit, quantity, bay FROM inventory WHERE id = ?",
        [req.params.id]
      );
      if (!item) {
        return notFound(res, "Item not found");
      }

      const [rows] = await db.execute(
        `SELECT m.id, m.kind, m.qty_delta, m.balance_after, m.ref, m.note, m.created_at,
                u.name AS user_name
         FROM stock_movements m LEFT JOIN users u ON u.id = m.user_id
         WHERE m.item_id = ?
         ORDER BY m.created_at DESC, m.id DESC LIMIT 60`,
        [req.params.id]
      );

      res.json({
        item: { ...item, quantity: toNumber(item.quantity) },
        movements: rows.map((row) => ({
          id: row.id,
          kind: row.kind,
          qty_delta: toNumber(row.qty_delta),
          balance_after: row.balance_after == null ? null : toNumber(row.balance_after),
          ref: row.ref,
          note: row.note,
          user_name: row.user_name || null,
          created_at: row.created_at
        }))
      });
    } catch (error) {
      logUnexpectedError(console, "Error loading item ledger", error);
      return serverError(res, "Failed to load the item ledger", error);
    }
  });

  // Goods received: adds to the balance and writes the ledger line in one
  // transaction, so a receipt can never change stock without leaving a record.
  router.post("/store/receive", requireAuth, requireDatabase, requireStoreWrite, async (req, res) => {
    const db = getDb();
    const { item_id, delivery_note, bay, condition, supplier, received_by, checked_by, remarks } = req.body || {};
    const quantity = parsePositiveInteger(req.body?.quantity);

    if (!hasText(item_id, 50)) return badRequest(res, "Choose the item received");
    if (!quantity || quantity > 1000000) return badRequest(res, "Enter a quantity greater than zero");
    if (!hasText(delivery_note, 60)) return badRequest(res, "Delivery note number is required");
    const cleanBay = cleanText(bay, 10);
    if (cleanBay && !BAY_PATTERN.test(cleanBay)) return badRequest(res, "Bay must be letters, numbers or a dash (up to 10)");

    const note = [
      `DN ${String(delivery_note).trim()}`,
      cleanText(supplier, 100),
      cleanText(condition, 30),
      cleanText(received_by, 80) && `received by ${cleanText(received_by, 80)}`,
      cleanText(checked_by, 80) && `checked with ${cleanText(checked_by, 80)}`,
      cleanText(remarks, 200)
    ].filter(Boolean).join(" · ");

    try {
      const result = await withTransaction(db, async (conn) => {
        const [[existing]] = await conn.execute("SELECT id, quantity FROM inventory WHERE id = ? FOR UPDATE", [item_id]);
        if (!existing) return null;

        const [updated] = await conn.execute(
          `UPDATE inventory SET quantity = quantity + ?, bay = COALESCE(?, bay), updated_at = NOW()
           WHERE id = ? RETURNING quantity`,
          [quantity, cleanBay, item_id]
        );
        const balance = toNumber(updated[0]?.quantity);

        await conn.execute(
          `INSERT INTO stock_movements (item_id, kind, qty_delta, balance_after, ref, note, user_id)
           VALUES (?, 'receive', ?, ?, ?, ?, ?)`,
          [item_id, quantity, balance, String(delivery_note).trim().slice(0, 64), note, req.user.id]
        );
        await logAudit(req.user.id, "receive_goods", item_id, JSON.stringify({ quantity, delivery_note: String(delivery_note).trim(), balance }));
        return { previous: toNumber(existing.quantity), balance };
      });

      if (!result) return notFound(res, "Item not found");
      res.status(201).json({ success: true, item_id, received: quantity, previous: result.previous, balance: result.balance });
    } catch (error) {
      logUnexpectedError(console, "Error receiving goods", error);
      return serverError(res, "Failed to record the receipt", error);
    }
  });

  // Put an item in a bay (or take it out of one with an empty value).
  router.put("/store/items/:id/bay", requireAuth, requireDatabase, requireStoreWrite, async (req, res) => {
    const db = getDb();
    const bay = cleanText(req.body?.bay, 10);

    if (bay && !BAY_PATTERN.test(bay)) return badRequest(res, "Bay must be letters, numbers or a dash (up to 10)");

    try {
      const [rows] = await db.execute(
        "UPDATE inventory SET bay = ?, updated_at = NOW() WHERE id = ? RETURNING id",
        [bay, req.params.id]
      );
      if (!rows || rows.length === 0) return notFound(res, "Item not found");

      await logAudit(req.user.id, "set_bay", req.params.id, JSON.stringify({ bay }));
      res.json({ success: true, id: req.params.id, bay });
    } catch (error) {
      logUnexpectedError(console, "Error setting bay", error);
      return serverError(res, "Failed to set the bay", error);
    }
  });

  // Stock take: the storekeeper's physical counts replace the system balance.
  // Only lines that differ change stock, and each change is written to the
  // ledger as an adjustment so the difference is on record, not overwritten.
  router.post("/store/stock-take", requireAuth, requireDatabase, requireStoreWrite, async (req, res) => {
    const db = getDb();
    const counts = Array.isArray(req.body?.counts) ? req.body.counts : null;

    if (!counts || counts.length === 0 || counts.length > MAX_COUNTS) {
      return badRequest(res, `Send between 1 and ${MAX_COUNTS} counted items`);
    }

    const lines = [];
    for (const entry of counts) {
      const counted = Number(entry?.counted);
      if (!hasText(entry?.item_id, 50) || !Number.isInteger(counted) || counted < 0) {
        return badRequest(res, "Every counted line needs an item and a whole number of zero or more");
      }
      lines.push({ item_id: entry.item_id, counted });
    }
    const note = cleanText(req.body?.note, 200);

    try {
      const adjusted = await withTransaction(db, async (conn) => {
        const changes = [];
        for (const line of lines) {
          const [[row]] = await conn.execute("SELECT id, quantity FROM inventory WHERE id = ? FOR UPDATE", [line.item_id]);
          if (!row) {
            const error = new Error(`Item ${line.item_id} not found`);
            error.code = "STOCK_TAKE_ITEM_MISSING";
            throw error;
          }
          const system = toNumber(row.quantity);
          if (system === line.counted) continue;

          await conn.execute("UPDATE inventory SET quantity = ?, updated_at = NOW() WHERE id = ?", [line.counted, line.item_id]);
          await conn.execute(
            `INSERT INTO stock_movements (item_id, kind, qty_delta, balance_after, ref, note, user_id)
             VALUES (?, 'adjust', ?, ?, 'stock-take', ?, ?)`,
            [line.item_id, line.counted - system, line.counted, note || `Stock take: counted ${line.counted}, system ${system}`, req.user.id]
          );
          changes.push({ item_id: line.item_id, system, counted: line.counted, difference: line.counted - system });
        }
        await logAudit(req.user.id, "stock_take", null, JSON.stringify({ counted: lines.length, adjusted: changes.length }));
        return changes;
      });

      res.json({ success: true, counted: lines.length, adjusted });
    } catch (error) {
      if (error?.code === "STOCK_TAKE_ITEM_MISSING") return badRequest(res, error.message);
      logUnexpectedError(console, "Error saving stock take", error);
      return serverError(res, "Failed to save the stock take", error);
    }
  });

  // Reports that need history: goods in vs out per month, and issues per
  // department. Everything else on the Reports tab is derived from the summary.
  router.get("/store/reports", requireAuth, requireDatabase, requireStoreView, async (req, res) => {
    const db = getDb();

    try {
      const [monthly] = await db.execute(
        `SELECT TO_CHAR(DATE_TRUNC('month', created_at), 'YYYY-MM') AS month,
                SUM(CASE WHEN kind = 'receive' THEN qty_delta ELSE 0 END) AS qty_in,
                SUM(CASE WHEN kind = 'issue' THEN -qty_delta ELSE 0 END) AS qty_out
         FROM stock_movements
         WHERE created_at >= DATE_TRUNC('month', NOW()) - INTERVAL '5 months'
         GROUP BY 1 ORDER BY 1`,
        []
      );
      const [departments] = await db.execute(
        `SELECT COALESCE(note, 'Unknown') AS department, SUM(-qty_delta) AS qty_out, COUNT(*) AS issues
         FROM stock_movements
         WHERE kind = 'issue' AND created_at >= NOW() - INTERVAL '${USAGE_WINDOW_DAYS} days'
         GROUP BY 1 ORDER BY qty_out DESC LIMIT 8`,
        []
      );

      res.json({
        monthly: monthly.map((row) => ({ month: row.month, in: toNumber(row.qty_in), out: toNumber(row.qty_out) })),
        by_department: departments.map((row) => ({
          department: row.department,
          out: toNumber(row.qty_out),
          issues: toNumber(row.issues)
        }))
      });
    } catch (error) {
      logUnexpectedError(console, "Error building store reports", error);
      return serverError(res, "Failed to load the reports", error);
    }
  });

  return router;
}
