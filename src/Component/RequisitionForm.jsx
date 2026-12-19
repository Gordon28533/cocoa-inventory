import React, { useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useAuth } from "../Context/AuthContext.js";
import { useDepartments } from "../Context/DepartmentsContext.js";
import StateNotice from "./ui/StateNotice.jsx";
import { api } from "../utils/api.js";

const sanitizeQuantity = (raw) => {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
};

/* The unit of measurement is a property of the ITEM, not of the request — a
   ream of paper is a ream whoever asks for it. It used to be a free dropdown
   of seven hardcoded options defaulting to "Each", unrelated to the chosen
   item, and createRequisition never sent it, so whatever the requester picked
   was silently discarded. It is now read from inventory.unit and shown
   read-only. An item with no unit recorded displays the placeholder below,
   which is a prompt to fix the item rather than a box for the requester. */
const UNIT_UNKNOWN = "—";

const unitFor = (item) => (item?.unit ? String(item.unit) : UNIT_UNKNOWN);

const MIN_QUERY_LENGTH = 2;
const SUGGEST_DELAY_MS = 250;

const newRow = (item) => ({
  _key: Date.now() + Math.random(),
  itemId: item.id,
  name: item.name,
  unit: item.unit,
  quantity: 1
});

const RequisitionForm = ({ setNotification }) => {
  const [step, setStep] = useState(1);
  const [departmentId, setDepartmentId] = useState("");
  const [purpose, setPurpose] = useState("");
  const [isItItem, setIsItItem] = useState(false);
  const [itemRows, setItemRows] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [matches, setMatches] = useState([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [isLooking, setIsLooking] = useState(false);
  const lookupSeq = useRef(0);
  const [isLoading, setIsLoading] = useState(false);
  const [deptError, setDeptError] = useState("");
  const [uniqueCode, setUniqueCode] = useState("");
  const successRef = useRef(null);

  const { departments, loading: deptLoading, error: deptLoadError } = useDepartments();
  const { departmentId: userDeptId } = useAuth();

  useEffect(() => {
    if (userDeptId) setDepartmentId(String(userDeptId));
  }, [userDeptId]);

  useEffect(() => {
    if (uniqueCode) successRef.current?.focus();
  }, [uniqueCode]);

  /* The requester's own department. A requisition for any other department is
     rejected on submit, so when the session carries a department there is
     nothing to choose and the field is shown as a fact, not a dropdown of
     options that cannot be used. The dropdown survives only for an account
     with no department on record. */
  const ownDepartment = useMemo(
    () => departments.find((d) => String(d.id) === String(userDeptId)) || null,
    [departments, userDeptId]
  );

  const filledRows = itemRows.filter((r) => r.itemId);

  // The dashboard banner owns the 4-second auto-dismiss (useAutoDismiss).
  const showNotification = (msg) => {
    if (setNotification) setNotification(msg);
  };

  const handleDeptChange = (e) => {
    const val = e.target.value;
    setDepartmentId(val);
    setDeptError("");
    if (!val) { setDeptError("Please select a department."); return; }
    if (userDeptId && val !== String(userDeptId)) {
      setDeptError("You can only submit requisitions for your own department.");
    }
  };

  const updateRow = (key, field, value) => {
    setItemRows((rows) =>
      rows.map((r) => (r._key === key ? { ...r, [field]: value } : r))
    );
  };

  const clearSuggestions = () => {
    lookupSeq.current += 1; // drop any lookup still in flight
    setMatches([]);
    setActiveIndex(-1);
  };

  const addItem = (item) => {
    if (itemRows.some((r) => r.itemId === item.id)) {
      showNotification(`${item.name} is already in your list below.`);
    } else {
      setItemRows((rows) => [...rows, newRow(item)]);
    }
    setSearchTerm("");
    clearSuggestions();
  };

  /* Picking a suggestion. The server only says ok / low / out, never how many:
     out of stock -> not added and the requester is told it is not available;
     low -> added, with a heads-up. The server sends "low" to stores/admin
     only; requesters just ever see ok or out. */
  const chooseItem = (item) => {
    if (item.status === "out") {
      showNotification(`${item.name} is not available.`);
      setSearchTerm("");
      clearSuggestions();
      return;
    }
    addItem(item);
    if (item.status === "low") showNotification(`${item.name} is low in stock.`);
  };

  /* Type-ahead: after a short pause, ask the server for items whose name or
     code matches what has been typed so far. */
  useEffect(() => {
    const query = searchTerm.trim();
    if (query.length < MIN_QUERY_LENGTH) {
      setMatches([]);
      setActiveIndex(-1);
      return undefined;
    }
    const seq = ++lookupSeq.current;
    const timer = setTimeout(async () => {
      try {
        const result = await api.lookupItem(query);
        if (seq !== lookupSeq.current) return;
        setMatches(Array.isArray(result?.items) ? result.items : []);
        setActiveIndex(-1);
      } catch {
        if (seq === lookupSeq.current) setMatches([]);
      }
    }, SUGGEST_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  /* Pressing Enter / "Add item" without picking a suggestion: use the
     highlighted one, else an exact name/code match, else a single match.
     Anything else tells the requester what to do — never silently guesses. */
  const handleLookup = async (event) => {
    event.preventDefault();
    const query = searchTerm.trim();
    if (!query) return;

    if (matches[activeIndex]) { chooseItem(matches[activeIndex]); return; }

    setIsLooking(true);
    try {
      const result = await api.lookupItem(query);
      const found = Array.isArray(result?.items) ? result.items : [];
      const lower = query.toLowerCase();
      const exact = found.filter(
        (i) => i.name?.toLowerCase() === lower || String(i.id).toLowerCase() === lower
      );
      const pick = exact.length === 1 ? exact[0] : (found.length === 1 ? found[0] : null);
      if (found.length === 0) {
        clearSuggestions();
        showNotification(`"${query}" is not available.`);
      } else if (pick) {
        chooseItem(pick);
      } else {
        setMatches(found);
        showNotification("Choose the item you need from the suggestions.");
      }
    } catch (err) {
      showNotification(err.message || "Could not check that item. Please try again.");
    } finally {
      setIsLooking(false);
    }
  };

  const handleSearchKeyDown = (event) => {
    if (matches.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => (i + 1) % matches.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => (i <= 0 ? matches.length - 1 : i - 1));
    } else if (event.key === "Escape") {
      clearSuggestions();
    }
  };

  const removeRow = (key) => setItemRows((rows) => rows.filter((r) => r._key !== key));

  const resetForm = () => {
    setStep(1);
    setPurpose("");
    setIsItItem(false);
    setItemRows([]);
    setSearchTerm("");
    clearSuggestions();
    setDeptError("");
    setDepartmentId(userDeptId ? String(userDeptId) : "");
  };

  const handleSubmit = async () => {
    if (!departmentId) { showNotification("Please select a department."); return; }
    if (userDeptId && departmentId !== String(userDeptId)) {
      const msg = "You can only submit requisitions for your own department.";
      setDeptError(msg); showNotification(msg); return;
    }
    if (filledRows.length === 0) { showNotification("Please add at least one item."); return; }

    const normalizedItems = filledRows.map((r) => ({
      id: r.itemId,
      quantity: sanitizeQuantity(r.quantity)
    }));

    setIsLoading(true);
    try {
      const data = await api.createRequisition({
        items: normalizedItems,
        department_id: Number.parseInt(departmentId, 10),
        is_it_item: isItItem,
        purpose: purpose.trim()
      });
      if (data.success) {
        showNotification(`Requisition submitted! Pickup code: ${data.unique_code}`);
        setUniqueCode(data.unique_code || "");
        resetForm();
      }
    } catch (err) {
      showNotification(err.message || "Server error.");
    } finally {
      setIsLoading(false);
    }
  };

  if (deptLoading) return <StateNotice>Loading departments…</StateNotice>;
  if (deptLoadError) return <StateNotice tone="error">Error loading departments: {deptLoadError}</StateNotice>;
  if (departments.length === 0) return <StateNotice tone="error">No departments available. Please contact admin.</StateNotice>;

  return (
    <div className="rq-shell">

      {/* ── Success card ─────────────────────────────────── */}
      {uniqueCode && (
        <div
          className="requisition-success-card"
          ref={successRef}
          tabIndex={-1}
          role="status"
          aria-live="polite"
        >
          <div>
            <h3>Requisition Submitted Successfully</h3>
            <p className="requisition-success-card__subtitle">Share this pickup code with stores during collection.</p>
          </div>
          <div className="requisition-success-card__code">
            <span>Your pickup code:</span>
            <strong>{uniqueCode}</strong>
          </div>
          <div className="modal-actions requisition-success-card__actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => { navigator.clipboard?.writeText?.(uniqueCode); showNotification("Code copied!"); }}
            >
              Copy Code
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setUniqueCode("")}>Clear</button>
          </div>
        </div>
      )}

      {/* ── Step tabs ────────────────────────────────────── */}
      <div className="rq-steps" role="tablist" aria-label="Form steps">
        {[{ n: 1, label: "Details" }, { n: 2, label: "Items" }].map(({ n, label }) => (
          <button
            key={n}
            role="tab"
            type="button"
            aria-selected={step === n}
            className={`rq-step${step === n ? " rq-step--active" : ""}${n < step ? " rq-step--done" : ""}`}
            onClick={() => setStep(n)}
          >
            <span className="rq-step__num">{n}</span>
            <span className="rq-step__text">
              <span className="rq-step__label">{label}</span>
              <span className="rq-step__sub">Step {n}</span>
            </span>
          </button>
        ))}
      </div>

      {/* ── Layout: main + sidebar ────────────────────────── */}
      <div className="rq-body">
        <div className="rq-main">

          {/* ── STEP 1 ───────────────────────────────────── */}
          {step === 1 && (
            <>
              <section className="rq-section">
                <h3 className="rq-section__title">Requisition Details</h3>
                <div className="rq-details-grid">
                  {/* Department — identified from the signed-in user */}
                  <div className="form-group">
                    <label htmlFor="rq-dept">Department</label>
                    {ownDepartment ? (
                      <>
                        <p id="rq-dept" className="rq-readonly-field">{ownDepartment.name}</p>
                        <span className="field-help">Taken from your staff record.</span>
                      </>
                    ) : (
                      <>
                        <select
                          id="rq-dept"
                          value={departmentId}
                          onChange={handleDeptChange}
                          required
                          className={deptError ? "field-error" : ""}
                          aria-invalid={Boolean(deptError)}
                        >
                          <option value="">Select department</option>
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>{d.name}</option>
                          ))}
                        </select>
                        {deptError && <span className="field-help" style={{ color: "var(--color-danger)" }}>{deptError}</span>}
                      </>
                    )}
                  </div>

                  {/* Purpose */}
                  <div className="form-group">
                    <label htmlFor="rq-purpose">Purpose</label>
                    <textarea
                      id="rq-purpose"
                      rows={4}
                      placeholder="Describe the purpose of this requisition…"
                      value={purpose}
                      onChange={(e) => setPurpose(e.target.value)}
                      className="rq-textarea"
                    />
                  </div>

                  {/* IT flag */}
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={isItItem}
                      onChange={(e) => setIsItItem(e.target.checked)}
                    />
                    <span>Mark as IT requisition</span>
                  </label>
                </div>
              </section>

              <div className="rq-step-nav">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    if (!departmentId) { showNotification("Please select a department first."); return; }
                    if (deptError) return;
                    setStep(2);
                  }}
                >
                  Next: Add Items →
                </button>
              </div>
            </>
          )}

          {/* ── STEP 2 ───────────────────────────────────── */}
          {step === 2 && (
            <>
              {/* Requesters cannot browse stock. They name the item they need
                  (its name or code); the server says whether it can be
                  supplied, and only then does it join the list. */}
              <section className="rq-section">
                <h3 className="rq-section__title">Request an Item</h3>
                <form className="rq-filters" onSubmit={handleLookup}>
                  <input
                    type="text"
                    placeholder="Start typing the item name or code"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    className="rq-search"
                    aria-label="Item name or code"
                    autoComplete="off"
                    role="combobox"
                    aria-expanded={matches.length > 0}
                    aria-controls="rq-suggestions"
                  />
                  <button type="submit" className="btn btn-primary" disabled={isLooking || !searchTerm.trim()}>
                    {isLooking ? "Checking…" : "Add item"}
                  </button>
                </form>

                {matches.length > 0 && (
                  <ul className="rq-results" id="rq-suggestions" role="listbox" aria-label="Suggested items">
                    {matches.map((item, index) => (
                      <li
                        key={item.id}
                        role="option"
                        aria-selected={index === activeIndex}
                        className={`rq-result${index === activeIndex ? " rq-result--active" : ""}`}
                      >
                        <div className="rq-result__text">
                          <span className="rq-result__name">{item.name}</span>
                          <span className="rq-result__meta">
                            {[item.colour, item.printer_model, item.category, item.type].filter(Boolean).join(" · ")}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary rq-result__add"
                          onClick={() => chooseItem(item)}
                          aria-label={`Add ${item.name}`}
                        >
                          Add
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rq-section">
                <h3 className="rq-section__title">Your Items</h3>

                {itemRows.length === 0 ? (
                  <p className="rq-summary__empty">
                    Nothing added yet. Start typing the name or code of an item you need, then pick it from the suggestions.
                  </p>
                ) : (
                  <div className="rq-table-wrap">
                    <table className="rq-table">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Quantity</th>
                          <th>Unit</th>
                          <th aria-label="Remove"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {itemRows.map((row) => (
                          <tr key={row._key}>
                            <td>{row.name}</td>
                            <td>
                              <input
                                type="number"
                                min={1}
                                value={row.quantity}
                                onChange={(e) => updateRow(row._key, "quantity", e.target.value)}
                                className="rq-qty"
                                aria-label={`Quantity of ${row.name}`}
                              />
                            </td>
                            <td className="rq-unit-cell">{unitFor(row)}</td>
                            <td>
                              <button
                                type="button"
                                className="rq-remove-btn"
                                onClick={() => removeRow(row._key)}
                                aria-label={`Remove ${row.name}`}
                              >
                                ×
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <div className="rq-step-nav">
                <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>
                  ← Back
                </button>
              </div>
            </>
          )}
        </div>

        {/* ── Summary sidebar ──────────────────────────── */}
        <aside className="rq-summary" aria-label="Requisition summary">
          <h3 className="rq-summary__title">Summary Items</h3>
          {filledRows.length === 0 ? (
            <p className="rq-summary__empty">No items added yet.</p>
          ) : (
            <ul className="rq-summary__list">
              {filledRows.map((row) => (
                <li key={row._key} className="rq-summary__item">
                  <span className="rq-summary__name">{row.name}</span>
                  <span className="rq-summary__qty">{row.quantity} {unitFor(row)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="rq-summary__total">
            <span>Total Line Items</span>
            <span className="rq-summary__total-val">{filledRows.length}</span>
          </div>
        </aside>
      </div>

      {/* ── Actions ──────────────────────────────────────── */}
      <div className="rq-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={isLoading || filledRows.length === 0 || !departmentId || !!deptError}
          onClick={handleSubmit}
        >
          {isLoading ? "Submitting…" : "Submit for Approval"}
        </button>
      </div>
    </div>
  );
};

RequisitionForm.propTypes = {
  setNotification: PropTypes.func
};

export default RequisitionForm;
