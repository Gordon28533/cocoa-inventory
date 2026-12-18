import express from "express";
import {
  badRequest,
  forbidden,
  isForeignKeyConstraintError,
  logUnexpectedError,
  notFound,
  serverError
} from "../lib/httpResponses.js";
import { canManageInventory } from "../lib/roles.js";
import { ensureRequiredFields, hasText, isNonNegativeNumber } from "../lib/validation.js";
import { MAX_IMPORT_ROWS, buildImportPlan } from "../lib/itemImport.js";
import { withTransaction } from "../lib/requisitions.js";

/** An optional free-text field: absent, empty, or text within the schema cap. */
const isOptionalText = (value, max) =>
  value == null || String(value).trim() === "" || hasText(value, max);

/** Normalise an optional field to trimmed text, or NULL when not supplied. */
const cleanOptional = (value) => {
  const text = value == null ? "" : String(value).trim();
  return text === "" ? null : text;
};

export function createInventoryRouter({ getDb, requireAuth, requireDatabase, logAudit }) {
  const router = express.Router();

  // M-6: Accept ?page and ?limit for pagination
  router.get("/items", requireAuth, requireDatabase, async (req, res) => {
    const db = getDb();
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
      logUnexpectedError(console, "Error adding item", error);
      return serverError(res, "Failed to add item", error);
    }
  });

  /* Bulk import. One endpoint serves both the dry run and the real thing so
     the preview can never disagree with what is then saved: both run the same
     buildImportPlan. With dryRun=true nothing is written. Otherwise any row
     error rejects the whole file (422) and a single transaction means a failure
     part-way leaves the inventory untouched. Existing IDs are skipped unless
     updateExisting is set. */
  router.post("/items/import", requireAuth, requireDatabase, async (req, res) => {
    const db = getDb();

    if (!canManageInventory(req.user)) {
      return forbidden(res, "Not authorized to import items");
    }

    const { rows, dryRun = false, updateExisting = false, fileName } = req.body || {};

    if (!Array.isArray(rows) || rows.length === 0) {
      return badRequest(res, "No rows to import");
    }
    if (rows.length > MAX_IMPORT_ROWS) {
      return badRequest(res, `Too many rows: ${rows.length}. The limit is ${MAX_IMPORT_ROWS} per import`);
    }

    try {
      const ids = rows
        .map((row) => (row && row.id != null ? String(row.id).trim() : ""))
        .filter((id) => id !== "" && id.length <= 50);
      const existingIds = new Set();
      if (ids.length > 0) {
        const placeholders = ids.map(() => "?").join(", ");
        const [found] = await db.execute(
          `SELECT id FROM inventory WHERE id IN (${placeholders})`,
          ids
        );
        (found || []).forEach((r) => existingIds.add(r.id));
      }

      const plan = buildImportPlan(rows, existingIds, { updateExisting: updateExisting === true });
      const result = { dryRun: dryRun === true, summary: plan.summary, rows: plan.report };

      if (plan.summary.errors > 0) {
        return res.status(422).json({
          error: `${plan.summary.errors} row(s) have problems. Nothing was imported`,
          ...result
        });
      }
      if (dryRun === true) {
        return res.json(result);
      }

      await withTransaction(db, async (conn) => {
        for (const item of plan.toInsert) {
          await conn.execute(
            `INSERT INTO inventory (id, name, category, type, quantity, unit, reorder_level, printer_model, colour)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              item.id, item.name, item.category, item.type, item.quantity,
              item.unit ?? null, item.reorder_level ?? 0,
              item.printer_model ?? null, item.colour ?? null
            ]
          );
        }
        for (const item of plan.toUpdate) {
          /* Only fields the file supplied are touched; blanks never erase data. */
          await conn.execute(
            `UPDATE inventory SET name = ?, category = ?, type = ?, quantity = ?,
                    unit = COALESCE(?, unit), reorder_level = COALESCE(?, reorder_level),
                    printer_model = COALESCE(?, printer_model), colour = COALESCE(?, colour),
                    updated_at = NOW()
             WHERE id = ?`,
            [
              item.name, item.category, item.type, item.quantity,
              item.unit ?? null, item.reorder_level ?? null,
              item.printer_model ?? null, item.colour ?? null, item.id
            ]
          );
        }
      });

      await logAudit(
        req.user.id,
        "import_items",
        `import-${Date.now()}`,
        JSON.stringify({
          file: typeof fileName === "string" ? fileName.slice(0, 200) : null,
          ...plan.summary,
          update_existing: updateExisting === true
        })
      );

      res.status(201).json(result);
    } catch (error) {
      if (error && error.code === "23505") {
        return res.status(409).json({
          error: "Another change added one of these item IDs while importing. Nothing was imported; please run it again"
        });
      }
      logUnexpectedError(console, "Error importing items", error);
      return serverError(res, "Failed to import items", error);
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
