import React, { useMemo, useState } from "react";
import PropTypes from "prop-types";
import { api } from "../../utils/api.js";
import { shortDate } from "./storeLogic.js";

const CONDITIONS = ["All good", "Some damaged", "Short delivery"];
const EMPTY = { quantity: "", deliveryNote: "", bay: "", condition: CONDITIONS[0], supplier: "", checkedBy: "", remarks: "" };

const ReceiveScreen = ({ items, recentReceipts, receivedBy = "", initialItemId = "", onSaved, onAddItem }) => {
  const [itemId, setItemId] = useState(initialItemId || "");
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const item = useMemo(() => items.find((entry) => entry.id === itemId) || null, [items, itemId]);
  const bays = useMemo(() => [...new Set(items.map((entry) => entry.bay).filter(Boolean))].sort(), [items]);
  const quantity = Number(form.quantity) || 0;
  const after = item ? item.quantity + quantity : 0;

  const set = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const pick = (event) => {
    setItemId(event.target.value);
    const chosen = items.find((entry) => entry.id === event.target.value);
    setForm((current) => ({ ...current, bay: chosen?.bay || "" }));
  };

  const save = async () => {
    setError("");
    if (!item) return setError("Choose the item that arrived.");
    if (!Number.isInteger(quantity) || quantity < 1) return setError("Enter a whole quantity greater than zero.");
    if (!form.deliveryNote.trim()) return setError("Enter the delivery note or waybill number.");

    setBusy(true);
    try {
      await api.receiveGoods({
        item_id: item.id,
        quantity,
        delivery_note: form.deliveryNote.trim(),
        bay: form.bay.trim() || undefined,
        condition: form.condition,
        supplier: form.supplier,
        received_by: receivedBy,
        checked_by: form.checkedBy,
        remarks: form.remarks
      });
      setForm(EMPTY);
      setItemId("");
      await onSaved(`${quantity} × ${item.name} added to stock.`);
    } catch (err) {
      setError(err.message || "Could not save this receipt.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="sw-screen" aria-label="Receive goods">
      <div className="sw-head">
        <div>
          <h2>Receive Goods</h2>
          <p>Record what arrived and see the effect before you save.</p>
        </div>
      </div>
      <div className="sw-body" style={{ gridTemplateColumns: "1.15fr 1fr", gridTemplateRows: "1fr 1fr" }}>
        <div className="sw-card" style={{ gridRow: "1 / 3" }}>
          <h3>Delivery details</h3>
          <div className="sw-sc">
            <div className="sw-form">
              <div className="w">
                <div className="sw-labelrow">
                  <label htmlFor="sw-r-item">Item</label>
                  <button type="button" className="sw-link" onClick={onAddItem}>Not in the list? + Add new item</button>
                </div>
                <select id="sw-r-item" value={itemId} onChange={pick}>
                  <option value="">Choose an item…</option>
                  {items.map((entry) => <option key={entry.id} value={entry.id}>{entry.id} · {entry.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="sw-r-qty">Quantity received</label>
                <input id="sw-r-qty" type="number" min="1" value={form.quantity} onChange={set("quantity")} />
              </div>
              <div>
                <label htmlFor="sw-r-unit">Unit</label>
                <input id="sw-r-unit" value={item?.unit || ""} disabled />
              </div>
              <div>
                <label htmlFor="sw-r-dn">Delivery note / waybill no.</label>
                <input id="sw-r-dn" value={form.deliveryNote} onChange={set("deliveryNote")} placeholder="e.g. DN-20418" />
              </div>
              <div>
                <label htmlFor="sw-r-bay">Shelf bay</label>
                <input id="sw-r-bay" list="sw-bay-list" value={form.bay} onChange={set("bay")} placeholder="e.g. A1" maxLength={10} />
                <datalist id="sw-bay-list">{bays.map((bay) => <option key={bay} value={bay} />)}</datalist>
              </div>
              <div>
                <label htmlFor="sw-r-cond">Condition on arrival</label>
                <select id="sw-r-cond" value={form.condition} onChange={set("condition")}>
                  {CONDITIONS.map((entry) => <option key={entry}>{entry}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="sw-r-by">Received by</label>
                <input id="sw-r-by" value={receivedBy} disabled />
              </div>
              <div>
                <label htmlFor="sw-r-sup">Supplier / received from</label>
                <input id="sw-r-sup" value={form.supplier} onChange={set("supplier")} placeholder="Supplier or sender" />
              </div>
              <div>
                <label htmlFor="sw-r-chk">Checked with</label>
                <input id="sw-r-chk" value={form.checkedBy} onChange={set("checkedBy")} placeholder="Name of witness / driver" />
              </div>
              <div className="w">
                <label htmlFor="sw-r-rem">Remarks</label>
                <textarea id="sw-r-rem" value={form.remarks} onChange={set("remarks")} placeholder="Anything worth noting about this delivery" />
              </div>
            </div>
          </div>
          {error && <div className="sw-error" role="alert">{error}</div>}
          <div className="sw-foot">
            <span className="sw-hint">Written to the audit log with your name.</span>
            <button type="button" className="sw-btn" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save to stock"}</button>
          </div>
        </div>

        <div className="sw-card">
          <h3>What this will do</h3>
          <div className="sw-preview">
            {!item ? (
              <p>Choose an item to see its balance before and after.</p>
            ) : (
              <>
                <div>{item.name}</div>
                <div style={{ margin: "8px 0" }}>
                  <span className="sw-big">{item.quantity}</span>
                  <span className="sw-arrow">→</span>
                  <span className="sw-big" style={{ color: "var(--sw-brand)" }}>{after}</span>
                </div>
                <div>{item.unit || "units"} on the shelf.</div>
                <div style={{ marginTop: 8 }}>
                  {after > item.reorder_level
                    ? <span className="sw-tag ok">Above reorder level ({item.reorder_level})</span>
                    : <span className="sw-tag warn">Still below reorder level ({item.reorder_level})</span>}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="sw-card">
          <h3>Recent receipts</h3>
          <div className="sw-sc">
            {recentReceipts.length === 0 ? (
              <div className="sw-empty">Receipts you save here will be listed.</div>
            ) : (
              recentReceipts.map((receipt, index) => (
                <div className="sw-row" key={`${receipt.at}-${index}`}>
                  <span>{receipt.name}<small className="sw-mono" style={{ display: "block" }}>{shortDate(receipt.at)}</small></span>
                  <b>+{receipt.quantity}</b>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

ReceiveScreen.propTypes = {
  items: PropTypes.array.isRequired,
  recentReceipts: PropTypes.array.isRequired,
  receivedBy: PropTypes.string,
  initialItemId: PropTypes.string,
  onSaved: PropTypes.func.isRequired,
  onAddItem: PropTypes.func.isRequired
};

export default ReceiveScreen;
