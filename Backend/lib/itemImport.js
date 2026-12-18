/**
 * Pure validation for the bulk item import (no database access here, so the
 * rules can be tested on their own).
 *
 * A row arrives as an object keyed by our field names — the browser has already
 * matched the company's column headings to these. Nothing the browser says is
 * trusted: every row is re-checked here, because this endpoint adds stock.
 */

export const MAX_IMPORT_ROWS = 2000;

/* Same caps as POST /items so an imported item is indistinguishable from one
   added by hand (id VARCHAR(50), name/category/type VARCHAR(100), ...). */
const TEXT_LIMITS = {
  id: 50,
  name: 100,
  category: 100,
  type: 100,
  unit: 50,
  printer_model: 100,
  colour: 40
};

const REQUIRED_TEXT = ["id", "name", "category", "type"];
const OPTIONAL_TEXT = ["unit", "printer_model", "colour"];
const LABELS = {
  id: "Item ID",
  name: "Name",
  category: "Category",
  type: "Type",
  quantity: "Quantity",
  unit: "Unit",
  reorder_level: "Reorder level",
  printer_model: "Printer model",
  colour: "Colour"
};

const asText = (value) => (value == null ? "" : String(value).trim());

/** A whole number >= 0, from a number or a numeric string like "12". */
function parseWholeNumber(value) {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 0 ? value : null;
  }
  const text = asText(value);
  if (!/^\d+$/.test(text)) return null;
  const parsed = Number(text);
  return Number.isSafeInteger(parsed) && parsed <= 2147483647 ? parsed : null;
}

/**
 * Check one row. Returns { errors: string[], clean } where `clean` holds the
 * trimmed, typed values (only the fields the row actually supplied).
 */
export function validateImportRow(row) {
  const errors = [];
  const clean = {};
  const source = row && typeof row === "object" ? row : {};

  for (const field of REQUIRED_TEXT) {
    const text = asText(source[field]);
    if (text === "") {
      errors.push(`${LABELS[field]} is required`);
    } else if (text.length > TEXT_LIMITS[field]) {
      errors.push(`${LABELS[field]} is longer than ${TEXT_LIMITS[field]} characters`);
    } else {
      clean[field] = text;
    }
  }

  for (const field of OPTIONAL_TEXT) {
    const text = asText(source[field]);
    if (text === "") continue;
    if (text.length > TEXT_LIMITS[field]) {
      errors.push(`${LABELS[field]} is longer than ${TEXT_LIMITS[field]} characters`);
    } else {
      clean[field] = text;
    }
  }

  if (asText(source.quantity) === "") {
    errors.push("Quantity is required");
  } else {
    const quantity = parseWholeNumber(source.quantity);
    if (quantity === null) errors.push("Quantity must be a whole number, 0 or more");
    else clean.quantity = quantity;
  }

  if (asText(source.reorder_level) !== "") {
    const level = parseWholeNumber(source.reorder_level);
    if (level === null) errors.push("Reorder level must be a whole number, 0 or more");
    else clean.reorder_level = level;
  }

  return { errors, clean };
}

/**
 * Validate the whole file. `existingIds` is a Set of IDs already in the
 * database. Returns the per-row report plus the rows to write.
 *
 * Row statuses:
 *   new     — will be added
 *   exists  — ID already in the system: skipped, or updated when updateExisting
 *   error   — cannot be imported; any error blocks the entire import
 */
export function buildImportPlan(rows, existingIds, { updateExisting = false } = {}) {
  const firstSeen = new Map(); // lowercased id -> first row number
  const report = [];
  const toInsert = [];
  const toUpdate = [];
  let skipped = 0;

  rows.forEach((row, index) => {
    const rowNumber = index + 1;
    const { errors, clean } = validateImportRow(row);

    if (clean.id) {
      const key = clean.id.toLowerCase();
      if (firstSeen.has(key)) {
        errors.push(`Item ID "${clean.id}" appears twice in this file (first on row ${firstSeen.get(key)})`);
      } else {
        firstSeen.set(key, rowNumber);
      }
    }

    if (errors.length > 0) {
      report.push({ row: rowNumber, id: clean.id || asText(row?.id), status: "error", messages: errors });
      return;
    }

    if (existingIds.has(clean.id)) {
      if (updateExisting) {
        toUpdate.push(clean);
        report.push({ row: rowNumber, id: clean.id, status: "update", messages: ["Already exists: will be updated"] });
      } else {
        skipped += 1;
        report.push({ row: rowNumber, id: clean.id, status: "skip", messages: ["Already exists: will be skipped"] });
      }
      return;
    }

    toInsert.push(clean);
    report.push({ row: rowNumber, id: clean.id, status: "new", messages: [] });
  });

  const errorCount = report.filter((r) => r.status === "error").length;
  return {
    report,
    toInsert,
    toUpdate,
    summary: {
      total: rows.length,
      added: toInsert.length,
      updated: toUpdate.length,
      skipped,
      errors: errorCount
    }
  };
}
