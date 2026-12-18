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
  const [isLooking, setIsLooking] = useState(false);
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

  const addItem = (item) => {
    if (itemRows.some((r) => r.itemId === item.id)) {
      showNotification(`${item.name} is already in your list below.`);
    } else {
      setItemRows((rows) => [...rows, newRow(item)]);
    }
    setSearchTerm("");
    setMatches([]);
  };

  const chooseMatch = (item) => addItem(item);

  /* Ask the server whether the named item can be supplied. Not available ->
     a clear message and nothing is added; the stock level is never shown. */
  const handleLookup = async (event) => {
    event.preventDefault();
    const query = searchTerm.trim();
    if (!query) return;

    setIsLooking(true);
    try {
      const result = await api.lookupItem(query);
      const found = Array.isArray(result?.items) ? result.items : [];
      if (!result?.available || found.length === 0) {
        setMatches([]);
        showNotification(`"${query}" is not available.`);
      } else if (found.length === 1) {
        addItem(found[0]);
      } else {
        setMatches(found);
      }
    } catch (err) {
      showNotification(err.message || "Could not check that item. Please try again.");
    } finally {
      setIsLooking(false);
    }
  };

  const removeRow = (key) => setItemRows((rows) => rows.filter((r) => r._key !== key));

  const resetForm = () => {
    setStep(1);
    setPurpose("");
    setIsItItem(false);
    setItemRows([]);
    setSearchTerm("");
    setMatches([]);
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
                    placeholder="Enter the item name or code"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="rq-search"
                    aria-label="Item name or code"
                  />
                  <button type="submit" className="btn btn-primary" disabled={isLooking || !searchTerm.trim()}>
                    {isLooking ? "Checking…" : "Add item"}
                  </button>
                </form>

                {matches.length > 1 && (
                  <>
                    <p className="rq-results-count">Several items match. Choose the one you need:</p>
                    <ul className="rq-results" aria-label="Matching items">
                      {matches.map((item) => (
                        <li key={item.id} className="rq-result">
                          <div className="rq-result__text">
                            <span className="rq-result__name">{item.name}</span>
                            <span className="rq-result__meta">
                              {[item.colour, item.printer_model, item.category, item.type].filter(Boolean).join(" · ")}
                            </span>
                          </div>
                          <button type="button" className="btn btn-secondary rq-result__add" onClick={() => chooseMatch(item)}>
                            Add
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>

              <section className="rq-section">
                <h3 className="rq-section__title">Your Items</h3>

                {itemRows.length === 0 ? (
                  <p className="rq-summary__empty">
                    Nothing added yet. Type the name or code of an item you need and press Add item.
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
