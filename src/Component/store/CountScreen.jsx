import React, { useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { api } from "../../utils/api.js";
import { Tag } from "./Tag.jsx";
import { UNASSIGNED_BAY, groupByBay } from "./storeLogic.js";

const TONE_COLOR = { ok: "#2f9e5b", warn: "#d49a1d", bad: "#d23a3a", empty: "#9aa5b5" };

const CountScreen = ({ items, onSaved }) => {
  const bays = useMemo(() => groupByBay(items), [items]);
  const [bayName, setBayName] = useState(null);
  const [counts, setCounts] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const current = bays.find((bay) => bay.bay === bayName) || bays[0] || null;
  const currentKey = current?.bay;

  // A fresh count sheet whenever you move to another bay.
  useEffect(() => {
    setCounts({});
    setError("");
  }, [currentKey]);

  const countedFor = (item) => (counts[item.id] === undefined || counts[item.id] === "" ? item.quantity : Number(counts[item.id]));
  const differences = current ? current.items.filter((item) => countedFor(item) !== item.quantity) : [];
  const invalid = current ? current.items.some((item) => !Number.isInteger(countedFor(item)) || countedFor(item) < 0) : false;

  const submit = async () => {
    if (invalid) {
      setError("Counts must be whole numbers of zero or more.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api.submitStockTake({
        counts: current.items.map((item) => ({ item_id: item.id, counted: countedFor(item) }))
      });
      const n = result.adjusted.length;
      setCounts({});
      await onSaved(n ? `${n} adjustment${n > 1 ? "s" : ""} logged.` : "Count matches. Nothing to adjust.");
    } catch (err) {
      setError(err.message || "Could not save the count.");
    } finally {
      setBusy(false);
    }
  };

  if (!current) {
    return (
      <section className="sw-screen" aria-label="Stock take">
        <div className="sw-head"><div><h2>Stock Take</h2></div></div>
        <div className="sw-card"><div className="sw-empty">No items to count yet.</div></div>
      </section>
    );
  }

  return (
    <section className="sw-screen" aria-label="Stock take">
      <div className="sw-head">
        <div>
          <h2>Stock Take</h2>
          <p>Count one bay at a time. Differences show before anything is adjusted.</p>
        </div>
      </div>
      <div className="sw-body" style={{ gridTemplateColumns: "260px 1fr" }}>
        <div className="sw-card">
          <h3>Bays</h3>
          <div className="sw-sc">
            <div className="sw-bays">
              {bays.map((bay) => (
                <button type="button" key={bay.bay} className={bay.bay === currentKey ? "on" : ""} onClick={() => setBayName(bay.bay)}>
                  <i style={{ background: TONE_COLOR[bay.tone] }} />
                  <span><b>{bay.bay === UNASSIGNED_BAY ? "No bay set" : `Bay ${bay.bay}`}</b><small>{bay.items.length} item{bay.items.length === 1 ? "" : "s"}</small></span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="sw-card">
          <h3>{currentKey === UNASSIGNED_BAY ? "Items with no bay set" : `Bay ${currentKey}`}</h3>
          <div className="sw-mini">
            <div><b>{current.items.length}</b><span>Items in this bay</span></div>
            <div><b>{current.items.reduce((sum, item) => sum + item.quantity, 0)}</b><span>Units the system expects</span></div>
            <div><b>{differences.length}</b><span>Differences found</span></div>
          </div>
          <div className="sw-sc">
            <table>
              <thead>
                <tr><th>Item</th><th className="num">System says</th><th className="num">You counted</th><th className="c">Difference</th></tr>
              </thead>
              <tbody>
                {current.items.map((item) => {
                  const diff = countedFor(item) - item.quantity;
                  return (
                    <tr key={item.id}>
                      <td>{item.name}<small className="sw-mono">{item.id}</small></td>
                      <td className="num">{item.quantity}</td>
                      <td className="num">
                        <input
                          type="number"
                          min="0"
                          aria-label={`Counted ${item.name}`}
                          className="sw-pill-in"
                          style={{ width: 90 }}
                          value={counts[item.id] ?? item.quantity}
                          onChange={(e) => setCounts((c) => ({ ...c, [item.id]: e.target.value }))}
                        />
                      </td>
                      <td className="c">
                        {diff === 0 ? <Tag tone="ok">Matches</Tag> : <Tag tone={diff < 0 ? "bad" : "warn"}>{diff > 0 ? "+" : ""}{diff} {diff < 0 ? "missing" : "extra"}</Tag>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {error && <div className="sw-error" role="alert">{error}</div>}
          <div className="sw-foot">
            <span className="sw-hint">Each adjustment is logged with your name.</span>
            <button type="button" className="sw-btn" onClick={submit} disabled={busy}>{busy ? "Saving…" : "Submit count for this bay"}</button>
          </div>
        </div>
      </div>
    </section>
  );
};

CountScreen.propTypes = {
  items: PropTypes.array.isRequired,
  onSaved: PropTypes.func.isRequired
};

export default CountScreen;
