import express from "express";
import {
  badRequest,
  forbidden,
  isDuplicateEntryError,
  isForeignKeyConstraintError,
  logUnexpectedError,
  notFound,
  serverError
} from "../lib/httpResponses.js";
import { canManageInventory, canViewInventory } from "../lib/roles.js";
import { ensureRequiredFields, hasText, isNonNegativeNumber } from "../lib/validation.js";

/** An optional free-text field: absent, empty, or text within the schema cap. */
const isOptionalText = (value, max) =>
  value == null || String(value).trim() === "" || hasText(value, max);

/** Normalise an optional field to trimmed text, or NULL when not supplied. */
const cleanOptional = (value) => {
  const text = value == null ? "" : String(value).trim();
  return text === "" ? null : text;
};

const sendConflict = (res, id) =>
  res.status(409).json({
    error: `An item with ID "${id}" already exists. Use a different Item ID, or edit the existing item to change its quantity.`
  });

// Same cut-off the stock list uses for its "Low" badge.
const LOW_STOCK_THRESHOLD = 10;

export function createInventoryRouter({ getDb, requireAuth, requireDatabase, logAudit }) {
  const router = express.Router();

  // M-6: Accept ?page and ?limit for pagination
  router.get("/items", requireAuth, requireDatabase, async (req, res) => {
    const db = getDb();

    // Department / requester roles must not be able to browse stock. They use
    // /items/lookup, which answers "can this item be supplied?" and nothing more.
    if (!canViewInventory(req.user)) {
      return forbidden(res, "Not authorized to view the inventory list");
    }

    const limit  = Math.min(Math.max(parseInt(req.query.limit)  || 100, 1), 500);
    const offset = Math.max((parseInt(req.query.page) || 1) - 1, 0) * limit;

    try {
      // L-1: Explicit columns
      const [rows] = await db.execute(
        `SELECT id, name, category, type, quantity, reorder_level, unit,
                printer_model, colour, updated_at
         FROM inventory ORDER BY name LIMIT ? OFFSET ?`,
        [limit, offset]
      );
      res.json(rows);
    } catch (error) {
      logUnexpectedError(console, "Error fetching inventory", error);
      return serverError(res, "Failed to fetch inventory", error);
    }
  });

  // Type-ahead suggestions for requesters. Returns items whose name or code
  // contains what was typed (prefix matches first), with a coarse status —
  // "ok", "low" (stores/admin only) or "out" — and never a quantity. At least two characters are
  // required and at most 8 suggestions come back, so this cannot be used to
  // dump the catalogue. The low threshold matches the stock list's "Low" band.
  router.get("/items/lookup", requireAuth, requireDatabase, async (req, res) => {
    const db = getDb();
    const query = typeof req.query.q === "string" ? req.query.q.trim() : "";

    if (!hasText(query, 100) || query.length < 2) {
      return badRequest(res, "Type at least two characters of the item name or code");
    }

    const escaped = query.toLowerCase().replace(/[\\%_]/g, "\\$&");
    const contains = `%${escaped}%`;
    const prefix = `${escaped}%`;

    // Only stores and admin are told an item is running low. Everyone else
    // gets just "ok" or "out", so a requester can never infer how much is left.
    const showLow = canViewInventory(req.user);

    try {
      const [rows] = await db.execute(
        `SELECT id, name, category, type, unit, printer_model, colour,
                CASE WHEN quantity <= 0 THEN 'out'
                     WHEN quantity <= ${LOW_STOCK_THRESHOLD} THEN 'low'
                     ELSE 'ok' END AS status
         FROM inventory
         WHERE LOWER(name) LIKE ? ESCAPE '\\' OR LOWER(id) LIKE ? ESCAPE '\\'
         ORDER BY CASE WHEN LOWER(name) LIKE ? ESCAPE '\\' OR LOWER(id) LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END, name
         LIMIT 8`,
        [contains, contains, prefix, prefix]
      );
      res.json({
        items: showLow ? rows : rows.map((r) => (r.status === "low" ? { ...r, status: "ok" } : r))
      });
    } catch (error) {
      logUnexpectedError(console, "Error looking up item", error);
      return serverError(res, "Failed to check item availability", error);
    }
  });

  router.post("/items", requireAuth, requireDatabase, async (req, res) => {
    const db = getDb();
    const { id, name, category, type, quantity, unit, printer_model, colour } = req.body;

    if (!canManageInventory(req.user)) {
      return forbidden(res, "Not authorized to add items");
    }

    const missingFieldError = ensureRequiredFields({
      "Item ID": id,
      Name: name,
      Category: category,
      Type: type
    });

    // M-7: Apply length caps matching the schema (id VARCHAR(50), name/category/type VARCHAR(100))
    if (
      missingFieldError ||
      !isNonNegativeNumber(quantity) ||
      !hasText(id, 50) ||
      !hasText(name, 100) ||
      !hasText(category, 100) ||
      !hasText(type, 100) ||
      !isOptionalText(unit, 50) ||
      !isOptionalText(printer_model, 100) ||
      !isOptionalText(colour, 40)
    ) {
      return badRequest(res, missingFieldError || "Invalid item data");
    }

    try {
      /* unit was in the schema and in the GET projection from the start, but
         was never accepted here — so every item ever created carried a NULL
         unit, and anything rendering "5 <unit>" had nothing to render. It is
         accepted now because the requisition form shows the item's own unit
         instead of asking the requester to guess one.
         printer_model and colour are what make one toner cartridge tellable
         from another. All three are optional: stationery has no printer. */
      await db.execute(
        `INSERT INTO inventory (id, name, category, type, quantity, unit, printer_model, colour)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id.trim(),
          name.trim(),
          category.trim(),
          type.trim(),
          quantity,
          cleanOptional(unit),
          cleanOptional(printer_model),
          cleanOptional(colour)
        ]
      );

      // H-5: Audit inventory creation
      await logAudit(
        req.user.id,
        "create_item",
        id.trim(),
        JSON.stringify({ name: name.trim(), category: category.trim(), quantity })
      );

      res.status(201).json({
        id: id.trim(),
        name: name.trim(),
        category: category.trim(),
        type: type.trim(),
        quantity,
        unit: cleanOptional(unit),
        printer_model: cleanOptional(printer_model),
        colour: cleanOptional(colour)
      });
    } catch (error) {
      /* Item ID is the primary key. Re-adding an ID that already exists used
         to fall through to a bare 500 "Failed to add item", which gave the
         admin no hint that the real problem was a duplicate ID. It is a
         client mistake, so say so, with the ID and what to do about it. */
      if (isDuplicateEntryError(error)) {
        return sendConflict(res, id.trim());
      }
      logUnexpectedError(console, "Error adding item", error);
      return serverError(res, "Failed to add item", error);
    }
  });

  router.put("/items/:id", requireAuth, requireDatabase, async (req, res) => {
    const db = getDb();
    const { id } = req.params;
    const { quantity } = req.body;

    if (!hasText(id, 50)) {
      return badRequest(res, "Invalid item ID");
    }

    if (!canManageInventory(req.user)) {
      return forbidden(res, "Not authorized to update items");
    }

    if (!isNonNegativeNumber(quantity)) {
      return badRequest(res, "Invalid quantity value");
    }

    try {
      // The audit entry used to record only the new quantity, which cannot be
      // read as an adjustment: "set to 500" says nothing about whether that was
      // a correction of +400 or a write-off of -400. Read the prior value first
      // so the entry carries both.
      //
      // Deliberately a plain SELECT then UPDATE rather than a single
      // UPDATE ... FROM self-join. The single-statement form would close a
      // narrow race where another writer changes the quantity in between, but
      // this is a manual stock adjustment made by a person, not a contended
      // path like fulfilment — which does use a row lock. The race would at
      // worst record a slightly stale "previous"; getting the SQL wrong would
      // break item updates outright on a live system.
      const [priorRows] = await db.execute(
        "SELECT quantity FROM inventory WHERE id = ?",
        [id.trim()]
      );

      if (!priorRows || priorRows.length === 0) {
        return notFound(res, "Item not found");
      }

      const previous = priorRows[0].quantity;

      await db.execute(
        "UPDATE inventory SET quantity = ?, updated_at = NOW() WHERE id = ?",
        [quantity, id.trim()]
      );

      // H-5: Audit inventory update, as a before/after adjustment.
      await logAudit(
        req.user.id,
        "update_item",
        id.trim(),
        JSON.stringify({
          previous_quantity: previous,
          new_quantity: quantity,
          delta: Number(quantity) - Number(previous)
        })
      );

      res.json({ success: true, message: "Item updated successfully" });
    } catch (error) {
      logUnexpectedError(console, "Error updating item", error);
      return serverError(res, "Failed to update item", error);
    }
  });

  router.delete("/items/:id", requireAuth, requireDatabase, async (req, res) => {
    const db = getDb();
    const { id } = req.params;

    if (!hasText(id, 50)) {
      return badRequest(res, "Invalid item ID");
    }

    if (!canManageInventory(req.user)) {
      return forbidden(res, "Not authorized to delete items");
    }

    try {
      await db.execute("DELETE FROM inventory WHERE id = ?", [id.trim()]);

      // H-5: Audit inventory deletion
      await logAudit(req.user.id, "delete_item", id.trim());

      res.json({ success: true, message: "Item deleted successfully" });
    } catch (error) {
      if (isForeignKeyConstraintError(error)) {
        return badRequest(res, "Cannot delete item that is referenced by requisitions");
      }

      logUnexpectedError(console, "Error deleting item", error);
      return serverError(res, "Failed to delete item", error);
    }
  });

  return router;
}
