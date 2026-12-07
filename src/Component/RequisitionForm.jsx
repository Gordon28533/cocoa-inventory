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

const newRow = (itemId) => ({ _key: Date.now() + Math.random(), itemId, quantity: 1 });

/** Most search results rendered at once. */
const RESULT_LIMIT = 60;

const RequisitionForm = ({ inventory, setNotification }) => {
  const [step, setStep] = useState(1);
  const [departmentId, setDepartmentId] = useState("");
  const [purpose, setPurpose] = useState("");
  const [isItItem, setIsItItem] = useState(false);
  const [itemRows, setItemRows] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [deptError, setDeptError] = useState("");
  const [uniqueCode, setUniqueCode] = useState("");
  const successRef = useRef(null);

  const { departments, loading: deptLoading, error: deptLoadError } = useDepartments();
  const { departmentId: userDeptId } = useAuth();
  const notifTimerRef = useRef(null);

  useEffect(() => {
    if (userDeptId) setDepartmentId(String(userDeptId));
  }, [userDeptId]);

  useEffect(() => {
    if (uniqueCode) successRef.current?.focus();
  }, [uniqueCode]);

  // Clear notification timer on unmount — prevents calling setNotification("") on
  // an unmounted component (e.g. user navigates away before the 3 s timeout fires).
  useEffect(() => () => { if (notifTimerRef.current) clearTimeout(notifTimerRef.current); }, []);

  const categories = useMemo(
    () => [...new Set(inventory.map((i) => i.category).filter(Boolean))].sort(),
    [inventory]
  );

  /* The requester's own department. A requisition for any other department is
     rejected on submit, so when the session carries a department there is
     nothing to choose and the field is shown as a fact, not a dropdown of
     options that cannot be used. The dropdown survives only for an account
     with no department on record. */
  const ownDepartment = useMemo(
    () => departments.find((d) => String(d.id) === String(userDeptId)) || null,
    [departments, userDeptId]
  );

  const filteredInventory = useMemo(() => {
    let items = inventory;
    if (categoryFilter) items = items.filter((i) => i.category === categoryFilter);
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      /* Printer model and colour are searchable too: the usual way someone
         looks for toner is by the printer it belongs to ("M404") or the
         colour ("cyan"), not by the cartridge's catalogue name. */
      items = items.filter(
        (i) =>
          i.name?.toLowerCase().includes(q) ||
          i.category?.toLowerCase().includes(q) ||
          i.type?.toLowerCase().includes(q) ||
          i.printer_model?.toLowerCase().includes(q) ||
          i.colour?.toLowerCase().includes(q)
      );
    }
    return items;
  }, [inventory, searchTerm, categoryFilter]);

  /* Cap what is rendered so an unfiltered catalogue cannot put hundreds of
     rows on screen; the count line tells the requester when the list is
     truncated so they know to narrow the search rather than assuming the
     missing items do not exist. */
  const visibleResults = useMemo(() => filteredInventory.slice(0, RESULT_LIMIT), [filteredInventory]);

  const filledRows = itemRows.filter((r) => r.itemId);

  const showNotification = (msg, ms = 3000) => {
    if (!setNotification) return;
    setNotification(msg);
    if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
    notifTimerRef.current = setTimeout(() => setNotification(""), ms);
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

  /* Adding an item is now driven by the search results, not by spawning a
     blank row and hunting through a dropdown. A second click on an item
     already in the list is reported rather than silently duplicating it or
     quietly changing a quantity the requester typed. */
  const addItem = (itemId) => {
    let alreadyAdded = false;
    setItemRows((rows) => {
      if (rows.some((r) => r.itemId === itemId)) {
        alreadyAdded = true;
        return rows;
      }
      return [...rows, newRow(itemId)];
    });
    if (alreadyAdded) showNotification("That item is already in your list below.", 2000);
  };

  const removeRow = (key) => setItemRows((rows) => rows.filter((r) => r._key !== key));

  const resetForm = () => {
    setStep(1);
    setPurpose("");
    setIsItItem(false);
    setItemRows([]);
    setSearchTerm("");
    setCategoryFilter("");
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

    const invalidItem = normalizedItems.find((sel) => {
      const inv = inventory.find((i) => i.id === sel.id);
      return !inv || sel.quantity < 1 || sel.quantity > inv.quantity;
    });

    if (invalidItem) {
      const inv = inventory.find((i) => i.id === invalidItem.id);
      showNotification(`Requested quantity exceeds available stock for ${inv?.name || invalidItem.id}.`);
      return;
    }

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
              onClick={() => { navigator.clipboard?.writeText?.(uniqueCode); showNotification("Code copied!", 2000); }}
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
              {/* Search now shows what it found. Previously this box filtered
                  the <option> list hidden inside each row's dropdown, so
                  typing produced no visible change anywhere on the page and
                  the search looked broken — which is exactly what the
                  reviewers reported. */}
              <section className="rq-section">
                <h3 className="rq-section__title">Find Items</h3>
                <div className="rq-filters">
                  <div className="rq-search-wrap">
                    <svg className="rq-search-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                      <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" strokeWidth="1.6"/>
                      <path d="M13 13l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
                    </svg>
                    <input
                      type="text"
                      placeholder="Search items by name, category or type"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="rq-search"
                      aria-label="Search inventory items"
                    />
                  </div>
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="rq-cat-filter"
                    aria-label="Filter by category"
                  >
                    <option value="">All categories</option>
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <p className="rq-results-count" aria-live="polite">
                  {filteredInventory.length === 0
                    ? "No items match your search."
                    : `${filteredInventory.length} item${filteredInventory.length === 1 ? "" : "s"} found${visibleResults.length < filteredInventory.length ? ` — showing the first ${visibleResults.length}` : ""}.`}
                </p>

                <ul className="rq-results" aria-label="Search results">
                  {visibleResults.map((item) => {
                    const added = itemRows.some((r) => r.itemId === item.id);
                    const outOfStock = Number(item.quantity) <= 0;
                    return (
                      <li key={item.id} className="rq-result">
                        <div className="rq-result__text">
                          <span className="rq-result__name">{item.name}</span>
                          <span className="rq-result__meta">
                            {[item.colour, item.printer_model, item.category, item.type]
                              .filter(Boolean)
                              .join(" · ")}
                            {" — "}
                            {outOfStock ? "out of stock" : `${item.quantity} ${unitFor(item)} available`}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary rq-result__add"
                          onClick={() => addItem(item.id)}
                          disabled={added || outOfStock}
                        >
                          {added ? "Added" : "Add"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section className="rq-section">
                <h3 className="rq-section__title">Your Items</h3>

                {itemRows.length === 0 ? (
                  <p className="rq-summary__empty">
                    Nothing added yet. Search above and press Add on the items you need.
                  </p>
                ) : (
                  <div className="rq-table-wrap">
                    <table className="rq-table">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Quantity</th>
                          <th>Unit</th>
                          <th>Available</th>
                          <th aria-label="Remove"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {itemRows.map((row) => {
                          const item = inventory.find((i) => i.id === row.itemId);
                          const maxQty = item?.quantity ?? 9999;
                          const over = Number(row.quantity) > maxQty;
                          return (
                            <tr key={row._key}>
                              <td>{item?.name ?? row.itemId}</td>
                              <td>
                                <input
                                  type="number"
                                  min={1}
                                  max={maxQty}
                                  value={row.quantity}
                                  onChange={(e) => updateRow(row._key, "quantity", e.target.value)}
                                  className={`rq-qty${over ? " field-error" : ""}`}
                                  aria-invalid={over}
                                  aria-label={`Quantity of ${item?.name ?? row.itemId}`}
                                />
                              </td>
                              {/* Read-only: the unit belongs to the item */}
                              <td className="rq-unit-cell">{unitFor(item)}</td>
                              <td>{maxQty}</td>
                              <td>
                                <button
                                  type="button"
                                  className="rq-remove-btn"
                                  onClick={() => removeRow(row._key)}
                                  aria-label={`Remove ${item?.name ?? row.itemId}`}
                                >
                                  ×
                                </button>
                              </td>
                            </tr>
                          );
                        })}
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
              {filledRows.map((row) => {
                const inv = inventory.find((i) => i.id === row.itemId);
                return (
                  <li key={row._key} className="rq-summary__item">
                    <span className="rq-summary__name">{inv?.name ?? row.itemId}</span>
                    <span className="rq-summary__qty">{row.quantity} {unitFor(inv)}</span>
                  </li>
                );
              })}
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
  inventory: PropTypes.array.isRequired,
  setNotification: PropTypes.func
};

export default RequisitionForm;
