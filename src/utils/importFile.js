/**
 * Helpers for the bulk item import: reading a spreadsheet in the browser,
 * guessing which of the company's columns match ours, and building the rows
 * the server expects. The server re-checks everything, so nothing here is a
 * security boundary — it only makes the preview quick.
 */

export const MAX_IMPORT_ROWS = 2000;

export const IMPORT_FIELDS = [
  { key: "id", label: "Item ID", required: true, example: "CMC-0001",
    aliases: ["item id", "id", "item code", "code", "stock code", "sku", "item no", "item number", "part number"] },
  { key: "name", label: "Name", required: true, example: "A4 Paper (ream)",
    aliases: ["name", "item name", "description", "item description", "item"] },
  { key: "category", label: "Category", required: true, example: "Stationery",
    aliases: ["category", "group", "item category", "item group"] },
  { key: "type", label: "Type", required: true, example: "Office supplies",
    aliases: ["type", "item type", "sub category", "subcategory", "class"] },
  { key: "quantity", label: "Quantity", required: true, example: "40",
    aliases: ["quantity", "qty", "stock", "on hand", "stock on hand", "balance", "opening balance"] },
  { key: "unit", label: "Unit", required: false, example: "ream",
    aliases: ["unit", "uom", "unit of measure", "unit of issue"] },
  { key: "reorder_level", label: "Reorder Level", required: false, example: "10",
    aliases: ["reorder level", "reorder", "re-order level", "min stock", "minimum", "minimum stock"] },
  { key: "printer_model", label: "Printer Model", required: false, example: "",
    aliases: ["printer model", "printer", "model"] },
  { key: "colour", label: "Colour", required: false, example: "",
    aliases: ["colour", "color"] }
];

const norm = (value) => String(value ?? "").toLowerCase().replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();

const escapeCsv = (value) => {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** The template as CSV text (opens straight in Excel). */
export function buildTemplateCsv() {
  const header = IMPORT_FIELDS.map((f) => f.label).join(",");
  const example = IMPORT_FIELDS.map((f) => escapeCsv(f.example)).join(",");
  return `${header}\n${example}\n`;
}

/** Minimal RFC-4180 CSV parser: quoted fields, escaped quotes, CRLF. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  const source = String(text).replace(/^\uFEFF/, "");

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (inQuotes) {
      if (ch === '"' && source[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i += 1;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

/** Read a .csv or .xlsx File into { headers, rows } (rows are arrays of cells). */
export async function readSpreadsheetFile(file) {
  const name = String(file?.name || "").toLowerCase();
  let table;

  if (name.endsWith(".csv")) {
    table = parseCsv(await file.text());
  } else if (name.endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/browser");
    table = await readSheet(file);
  } else {
    throw new Error("Please choose an .xlsx or .csv file. Older .xls files should be re-saved as .xlsx");
  }

  const nonEmpty = table.filter((r) => r.some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== ""));
  if (nonEmpty.length < 2) throw new Error("The file needs a heading row and at least one item row");
  const headers = nonEmpty[0].map((h) => String(h ?? "").trim());
  return { headers, rows: nonEmpty.slice(1) };
}

/** Guess a { fieldKey: columnIndex | "" } mapping from the headings. */
export function guessMapping(headers) {
  const mapping = {};
  const used = new Set();
  const normalised = headers.map(norm);

  IMPORT_FIELDS.forEach((field) => {
    let index = -1;
    for (const alias of field.aliases) {
      index = normalised.findIndex((h, i) => h === alias && !used.has(i));
      if (index !== -1) break;
    }
    mapping[field.key] = index === -1 ? "" : index;
    if (index !== -1) used.add(index);
  });
  return mapping;
}

/** Turn the table + mapping into the row objects the server expects. */
export function buildRows(table, mapping) {
  return table.map((cells) => {
    const row = {};
    IMPORT_FIELDS.forEach((field) => {
      const column = mapping[field.key];
      if (column === "" || column === undefined) return;
      const cell = cells[column];
      row[field.key] = cell === null || cell === undefined ? "" : typeof cell === "number" ? cell : String(cell);
    });
    return row;
  });
}

export const missingRequiredFields = (mapping) =>
  IMPORT_FIELDS.filter((f) => f.required && (mapping[f.key] === "" || mapping[f.key] === undefined));
