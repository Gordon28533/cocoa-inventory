import React, { useMemo, useState } from "react";
import PropTypes from "prop-types";
import { api } from "../../utils/api.js";
import { Tag } from "./Tag.jsx";
import { shortDate, shortLines } from "./storeLogic.js";

// Hand-over reuses the existing fulfilment rules: the department's unique code
// and the receiver's staff ID are checked on the server, and a batch is issued
// in full or not at all.
const IssueScreen = ({ batches, itemsById, onIssued, onError }) => {
  const [selectedId, setSelectedId] = useState(null);
  const [code, setCode] = useState("");
  const [receiverId, setReceiverId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const selected = useMemo(
    () => batches.find((batch) => batch[0].batch_id === selectedId) || null,
    [batches, selectedId]
  );

  const select = (batchId) => {
    setSelectedId(batchId);
    setCode("");
    setReceiverId("");
    setError("");
  };

  const short = selected ? shortLines(selected, itemsById) : [];
  const asked = selected ? selected.reduce((sum, line) => sum + Number(line.quantity), 0) : 0;
  const canFill = selected
    ? selected.reduce((sum, line) => sum + Math.min(Number(line.quantity), itemsById.get(line.item_id)?.quantity ?? 0), 0)
    : 0;

  const confirm = async () => {
    if (!selected) return;
    if (!code.trim() || !receiverId.trim()) {
      setError("Enter the unique code and the receiver's Staff ID.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.fulfillBatch(selected[0].batch_id, { unique_code: code.trim(), receiver_id: receiverId.trim() });
      setSelectedId(null);
      await onIssued(`Issued to ${selected[0].department}. Stock updated.`);
    } catch (err) {
      const message = err.message || "Could not issue this requisition.";
      setError(message);
      if (onError) onError(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="sw-screen" aria-label="Issue desk">
      <div className="sw-head">
        <div>
          <h2>Issue Desk</h2>
          <p>Approved requisitions waiting for hand-over, with the bay to pick from.</p>
        </div>
      </div>
      <div className="sw-body" style={{ gridTemplateColumns: "380px 1fr" }}>
        <div className="sw-card">
          <h3>Waiting <span>{batches.length} open</span></h3>
          <div className="sw-sc">
            {batches.length === 0 ? (
              <div className="sw-empty">All clear. Nothing waiting.</div>
            ) : (
              batches.map((batch) => {
                const isShort = shortLines(batch, itemsById).length > 0;
                const first = batch[0];
                return (
                  <button
                    type="button"
                    key={first.batch_id}
                    className={`sw-q ${selectedId === first.batch_id ? "sel" : ""}`}
                    onClick={() => select(first.batch_id)}
                  >
                    <div className="t"><b>…{String(first.batch_id).slice(-6).toUpperCase()}</b><span className="sw-mono">{shortDate(first.created_at)}</span></div>
                    <div className="m">{first.department}{first.requested_by_name ? ` · ${first.requested_by_name}` : ""}</div>
                    {batch.length} line{batch.length === 1 ? "" : "s"}{" "}
                    {isShort ? <Tag tone="warn">short on shelf</Tag> : <Tag tone="ok">can fill fully</Tag>}
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="sw-card">
          {!selected ? (
            <>
              <h3>Pick list</h3>
              <div className="sw-empty">Select a requisition on the left.</div>
            </>
          ) : (
            <>
              <h3>{selected[0].department} <span>requested {shortDate(selected[0].created_at)}</span></h3>
              <div className="sw-trail">
                <Tag tone="ok">✓ Approved</Tag><i /><Tag tone="blue">● Ready for store</Tag>
              </div>
              <div className="sw-mini">
                <div><b>{selected.length}</b><span>Lines</span></div>
                <div><b>{asked}</b><span>Units asked</span></div>
                <div><b>{canFill}</b><span>Units on shelf</span></div>
              </div>
              <div className="sw-sc">
                <table>
                  <thead>
                    <tr><th>Item and location</th><th className="num">Asked</th><th className="num">On shelf</th></tr>
                  </thead>
                  <tbody>
                    {selected.map((line) => {
                      const item = itemsById.get(line.item_id);
                      const onShelf = item?.quantity ?? 0;
                      return (
                        <tr key={line.id}>
                          <td>{item?.name || line.item_name || line.item_id}<small>{item?.bay ? `Bay ${item.bay}` : "No bay set"}</small></td>
                          <td className="num">{line.quantity}</td>
                          <td className="num">{onShelf} {onShelf < Number(line.quantity) && <Tag tone="bad">short</Tag>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {short.length > 0 && (
                <div className="sw-note">
                  {short.length} line{short.length === 1 ? " is" : "s are"} short on the shelf. A requisition is issued in full or not at all, so receive more stock first.
                </div>
              )}
              {error && <div className="sw-error" role="alert">{error}</div>}
              <div className="sw-foot">
                <div className="sw-verify">
                  <div>
                    <label htmlFor="sw-code">Unique code</label>
                    <input id="sw-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
                  </div>
                  <div>
                    <label htmlFor="sw-receiver">Receiver Staff ID</label>
                    <input id="sw-receiver" value={receiverId} onChange={(e) => setReceiverId(e.target.value)} autoComplete="off" />
                  </div>
                </div>
                <button type="button" className="sw-btn" onClick={confirm} disabled={busy || short.length > 0}>
                  {busy ? "Issuing…" : "Confirm hand-over"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};

IssueScreen.propTypes = {
  batches: PropTypes.arrayOf(PropTypes.array).isRequired,
  itemsById: PropTypes.instanceOf(Map).isRequired,
  onIssued: PropTypes.func.isRequired,
  onError: PropTypes.func
};

export default IssueScreen;
