import React, { useMemo, useState } from "react";
import PropTypes from "prop-types";
import StateNotice from "./ui/StateNotice.jsx";
import { api } from "../utils/api.js";
import { fetchAllItems } from "../utils/fetchAllItems.js";
import {
  IMPORT_FIELDS,
  MAX_IMPORT_ROWS,
  buildRows,
  buildTemplateCsv,
  guessMapping,
  missingRequiredFields,
  readSpreadsheetFile
} from "../utils/importFile.js";

const STATUS_LABEL = { new: "Will add", skip: "Will skip", update: "Will update", error: "Problem" };
const STATUS_COLOUR = { new: "#1b7f3b", skip: "#9a6b00", update: "#1f5fbf", error: "#b3261e" };

const downloadTemplate = () => {
  const blob = new Blob([buildTemplateCsv()], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: "item-import-template.csv" });
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

const ItemImport = ({ setInventory, setNotification }) => {
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState([]);
  const [table, setTable] = useState([]);
  const [mapping, setMapping] = useState({});
  const [updateExisting, setUpdateExisting] = useState(false);
  const [preview, setPreview] = useState(null); // server report from a dry run
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(null);

  const missing = useMemo(() => missingRequiredFields(mapping), [mapping]);
  const step = done ? 4 : preview ? 3 : table.length ? 2 : 1;

  const reset = () => {
    setFileName(""); setHeaders([]); setTable([]); setMapping({});
    setPreview(null); setError(""); setDone(null); setUpdateExisting(false);
  };

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    reset();
    try {
      const parsed = await readSpreadsheetFile(file);
      if (parsed.rows.length > MAX_IMPORT_ROWS) {
        throw new Error(`This file has ${parsed.rows.length} items. The limit is ${MAX_IMPORT_ROWS} per import: please split it into smaller files`);
      }
      setFileName(file.name);
      setHeaders(parsed.headers);
      setTable(parsed.rows);
      setMapping(guessMapping(parsed.headers));
    } catch (err) {
      setError(err.message || "Could not read that file");
    }
  };

  const changeMapping = (key, value) => {
    setMapping((current) => ({ ...current, [key]: value === "" ? "" : Number(value) }));
    setPreview(null);
  };

  const run = async (dryRun) => {
    setBusy(true);
    setError("");
    try {
      const result = await api.importItems({
        rows: buildRows(table, mapping), dryRun, updateExisting, fileName
      });
      if (dryRun) {
        setPreview(result);
      } else {
        setDone(result);
        setNotification?.({
          message: `Import finished: ${result.summary.added} added, ${result.summary.updated} updated, ${result.summary.skipped} skipped`,
          tone: "success"
        });
        try { setInventory(await fetchAllItems()); } catch { /* list refreshes on next load */ }
      }
    } catch (err) {
      // A 422 from the server still carries the row-by-row report.
      setError(err.message || "Import failed");
      if (err.data?.rows) setPreview({ ...err.data });
    } finally {
      setBusy(false);
    }
  };

  const summary = (done || preview)?.summary;
  const rows = (done || preview)?.rows || [];

  return (
    <div className="item-import">
      <h3>Import items from Excel</h3>
      <p>Bring in a company&apos;s existing item list and keep its own item IDs. Nothing is saved until you confirm at the end.</p>
      <p><strong>Step {step} of 4</strong></p>

      <section aria-label="Step 1: file">
        <p>
          <button type="button" className="btn btn-secondary" onClick={downloadTemplate}>Download template</button>
        </p>
        <label>
          Choose an .xlsx or .csv file{" "}
          <input type="file" accept=".xlsx,.csv" onChange={handleFile} disabled={busy} />
        </label>
        {fileName && <p>File: <strong>{fileName}</strong> ({table.length} items found)</p>}
      </section>

      {error && <StateNotice tone="error">{error}</StateNotice>}

      {table.length > 0 && !done && (
        <section aria-label="Step 2: match columns">
          <h4>Match your columns</h4>
          <table>
            <thead><tr><th>Our field</th><th>Your column</th></tr></thead>
            <tbody>
              {IMPORT_FIELDS.map((field) => (
                <tr key={field.key}>
                  <td><label htmlFor={`map-${field.key}`}>{field.label}{field.required ? " *" : ""}</label></td>
                  <td>
                    <select id={`map-${field.key}`} value={mapping[field.key] ?? ""} onChange={(e) => changeMapping(field.key, e.target.value)}>
                      <option value="">{field.required ? "Choose a column" : "Not in my file"}</option>
                      {headers.map((header, index) => (
                        <option key={`${header}-${index}`} value={index}>{header || `Column ${index + 1}`}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            <label>
              <input type="checkbox" checked={updateExisting} onChange={(e) => { setUpdateExisting(e.target.checked); setPreview(null); }} />{" "}
              Update items whose ID already exists (otherwise they are skipped)
            </label>
          </p>
          {missing.length > 0 && <StateNotice tone="warning">{`Still to match: ${missing.map((f) => f.label).join(", ")}`}</StateNotice>}
          <button type="button" className="btn btn-primary" disabled={busy || missing.length > 0} onClick={() => run(true)}>
            {busy && !preview ? "Checking..." : "Check file (nothing is saved)"}
          </button>
        </section>
      )}

      {summary && (
        <section aria-label="Step 3: results">
          <h4>{done ? "Import complete" : "Check results"}</h4>
          <p>
            {summary.added} to add, {summary.updated} to update, {summary.skipped} skipped, {summary.errors} with problems
            {" "}(of {summary.total})
          </p>
          <div style={{ maxHeight: 320, overflow: "auto" }}>
            <table>
              <thead><tr><th>Row</th><th>Item ID</th><th>Result</th><th>Details</th></tr></thead>
              <tbody>
                {rows.filter((r) => r.status !== "new" || rows.length <= 50).map((r) => (
                  <tr key={r.row}>
                    <td>{r.row}</td>
                    <td>{r.id}</td>
                    <td style={{ color: STATUS_COLOUR[r.status], fontWeight: 600 }}>{STATUS_LABEL[r.status]}</td>
                    <td>{r.messages.join("; ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!done && summary.errors > 0 && (
            <StateNotice tone="error">Fix the rows marked Problem in your file and upload it again. A file with problems is never partly imported.</StateNotice>
          )}
          {!done && summary.errors === 0 && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(false)}>
              {busy ? "Importing..." : `Import ${summary.added + summary.updated} item(s)`}
            </button>
          )}
          {done && <button type="button" className="btn btn-secondary" onClick={reset}>Import another file</button>}
        </section>
      )}
    </div>
  );
};

ItemImport.propTypes = {
  setInventory: PropTypes.func.isRequired,
  setNotification: PropTypes.func
};

export default ItemImport;
