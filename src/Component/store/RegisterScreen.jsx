import React, { useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { api } from "../../utils/api.js";
import { StatusTag, Tag } from "./Tag.jsx";
import { coverText, shortDate } from "./storeLogic.js";

const FILTERS = [["all", "All"], ["out", "Out"], ["low", "Low"], ["slow", "Slow"]];

const meterColor = (days) => (days < 7 ? "#d23a3a" : days < 30 ? "#d49a1d" : "#2f9e5b");

const RegisterScreen = ({ items, bayFilter = null, onClearBay, onReceive, onBayChanged, onAddItem }) => {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [filter, setFilter] = useState("all");
  const [selectedId, setSelectedId] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [ledgerError, setLedgerError] = useState("");
  const [bayDraft, setBayDraft] = useState("");

  const categories = useMemo(() => [...new Set(items.map((i) => i.category).filter(Boolean))].sort(), [items]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(
      (item) =>
        (!q || `${item.name} ${item.id}`.toLowerCase().includes(q)) &&
        (!category || item.category === category) &&
        (!bayFilter || (bayFilter === "—" ? !item.bay : item.bay === bayFilter)) &&
        (filter === "all" || item.status === filter)
    );
  }, [items, query, category, filter, bayFilter]);

  const selected = rows.find((item) => item.id === selectedId) || rows[0] || null;
  const selectedKey = selected?.id;

  useEffect(() => {
    if (!selectedKey) {
      setLedger(null);
      return undefined;
    }
    let cancelled = false;
    setLedger(null);
    setLedgerError("");
    api.getItemLedger(selectedKey)
      .then((data) => { if (!cancelled) setLedger(data); })
      .catch((err) => { if (!cancelled) setLedgerError(err.message || "Could not load the bin card."); });
    return () => { cancelled = true; };
  }, [selectedKey, selected?.quantity]);

  useEffect(() => {
    setBayDraft(selected?.bay || "");
  }, [selectedKey, selected?.bay]);

  const saveBay = async () => {
    try {
      await api.setItemBay(selected.id, bayDraft.trim());
      await onBayChanged();
    } catch (err) {
      setLedgerError(err.message || "Could not set the bay.");
    }
  };

  return (
    <section className="sw-screen" aria-label="Stock register">
      <div className="sw-head">
        <div>
          <h2>Stock Register</h2>
          <p>Click an item to see its bin card, the full in and out history.</p>
        </div>
        <div className="sw-act">
          <button type="button" className="sw-btn" onClick={onAddItem}>+ Add item</button>
        </div>
      </div>
      <div className="sw-body" style={{ gridTemplateColumns: "minmax(0, 1fr) 340px" }}>
        <div className="sw-card">
          <div className="sw-filters">
            <input aria-label="Search items" placeholder="Search name or code…" value={query} onChange={(e) => setQuery(e.target.value)} />
            <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </select>
            <div className="sw-chips">
              {FILTERS.map(([key, label]) => (
                <button type="button" key={key} className={`sw-chip ${filter === key ? "on" : ""}`} onClick={() => setFilter(key)}>{label}</button>
              ))}
            </div>
            {bayFilter && (
              <span style={{ marginLeft: "auto" }}>
                <Tag tone="blue">{bayFilter === "—" ? "No bay" : `Bay ${bayFilter}`} only</Tag>{" "}
                <button type="button" className="sw-btn ghost sm" onClick={onClearBay}>Clear</button>
              </span>
            )}
          </div>
          <div className="sw-sc">
            <table>
              <thead>
                <tr><th>Item</th><th className="c">Bay</th><th className="num">On shelf</th><th className="num">Reorder at</th><th>Days of cover</th><th>Status</th></tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <tr key={item.id} className={`click ${selected?.id === item.id ? "sel" : ""}`} onClick={() => setSelectedId(item.id)}>
                    <td><b>{item.name}</b><small className="sw-mono">{item.id}{item.category ? ` · ${item.category}` : ""}</small></td>
                    <td className="c">{item.bay || "—"}</td>
                    <td className="num"><b>{item.quantity}</b> <span className="sw-hint">{item.unit}</span></td>
                    <td className="num">{item.reorder_level}</td>
                    <td>
                      {item.cover_days != null && (
                        <div className="sw-meter"><i style={{ width: `${Math.min(item.cover_days / 60, 1) * 100}%`, background: meterColor(item.cover_days) }} /></div>
                      )}
                      <span className="sw-hint">{coverText(item)}</span>
                    </td>
                    <td><StatusTag status={item.status} /></td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan="6" className="sw-empty">Nothing matches.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="sw-card">
          {!selected ? (
            <div className="sw-empty">Select an item to see its bin card.</div>
          ) : (
            <>
              <h3>{selected.name} <span>{selected.id}{selected.bay ? ` · Bay ${selected.bay}` : ""}</span></h3>
              <div className="sw-mini">
                <div><b>{selected.quantity}</b><span>On shelf</span></div>
                <div><b>{selected.reorder_level}</b><span>Reorder at</span></div>
                <div><b>{selected.cover_days == null ? "—" : selected.cover_days}</b><span>Days of cover</span></div>
              </div>
              <div style={{ marginBottom: 8 }}>
                <StatusTag status={selected.status} />{" "}
                <span className="sw-hint">
                  {selected.issued_30d > 0 ? `${selected.issued_30d} issued in 30 days` : "No issues recorded yet"}
                  {selected.last_issued_days != null && ` · last issued ${selected.last_issued_days} day${selected.last_issued_days === 1 ? "" : "s"} ago`}
                </span>
              </div>
              <div className="sw-sc">
                {ledgerError && <div className="sw-error" role="alert">{ledgerError}</div>}
                <table>
                  <thead><tr><th>When</th><th>What happened</th><th className="num">Qty</th><th className="num">Balance</th></tr></thead>
                  <tbody>
                    {ledger?.movements.map((m) => (
                      <tr key={m.id}>
                        <td style={{ whiteSpace: "nowrap" }}>{shortDate(m.created_at)}</td>
                        <td>
                          {m.kind === "issue" ? `Issued${m.note ? ` to ${m.note}` : ""}` : m.kind === "receive" ? "Received" : "Stock take adjustment"}
                          {m.user_name && <small>{m.user_name}</small>}
                        </td>
                        <td className="num" style={{ color: m.qty_delta > 0 ? "var(--sw-ok)" : "var(--sw-bad)" }}><b>{m.qty_delta > 0 ? "+" : ""}{m.qty_delta}</b></td>
                        <td className="num">{m.balance_after ?? ""}</td>
                      </tr>
                    ))}
                    {ledger && ledger.movements.length === 0 && (
                      <tr><td colSpan="4" className="sw-empty">No movements recorded yet. The history starts from the first receipt or issue.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="sw-foot">
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input aria-label="Bay" style={{ width: 80 }} value={bayDraft} maxLength={10} placeholder="Bay" onChange={(e) => setBayDraft(e.target.value)} />
                  <button type="button" className="sw-btn ghost sm" onClick={saveBay} disabled={bayDraft.trim() === (selected.bay || "")}>Set bay</button>
                </div>
                <button type="button" className="sw-btn" onClick={() => onReceive(selected.id)}>Receive more</button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};

RegisterScreen.propTypes = {
  items: PropTypes.array.isRequired,
  bayFilter: PropTypes.string,
  onClearBay: PropTypes.func.isRequired,
  onReceive: PropTypes.func.isRequired,
  onBayChanged: PropTypes.func.isRequired,
  onAddItem: PropTypes.func.isRequired
};

export default RegisterScreen;
