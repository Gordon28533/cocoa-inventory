import React, { useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { api } from "../../utils/api.js";
import { FlowChart, Rank, Tag } from "./Tag.jsx";
import { suggestedReorder } from "./storeLogic.js";

const exportCsv = (items) => {
  const lines = [["Item", "Code", "Category", "Bay", "On shelf", "Unit", "Reorder at", "Status"]];
  items.forEach((i) => lines.push([i.name, i.id, i.category || "", i.bay || "", i.quantity, i.unit || "", i.reorder_level, i.status]));
  const csv = lines.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "stock-register.csv";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const ReportsScreen = ({ items }) => {
  const [reports, setReports] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api.getStoreReports()
      .then((data) => { if (!cancelled) setReports(data); })
      .catch((err) => { if (!cancelled) setError(err.message || "Could not load the reports."); });
    return () => { cancelled = true; };
  }, []);

  const reorder = useMemo(() => items.filter((i) => i.status === "out" || i.status === "low"), [items]);
  const slow = useMemo(() => items.filter((i) => i.status === "slow" || (i.last_issued_days != null && i.last_issued_days >= 60)), [items]);
  const outNow = useMemo(() => items.filter((i) => i.status === "out"), [items]);
  const byCategory = useMemo(() => {
    const totals = new Map();
    items.forEach((i) => totals.set(i.category || "Other", (totals.get(i.category || "Other") || 0) + i.quantity));
    return [...totals.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  }, [items]);

  const monthly = (reports?.monthly || []).map((m) => ({ ...m, key: m.month }));
  const empty = (text) => <div className="sw-empty">{text}</div>;

  return (
    <section className="sw-screen" aria-label="Reports">
      <div className="sw-head">
        <div>
          <h2>Reports</h2>
          <p>Ready-made answers to what management asks the store.</p>
        </div>
        <div className="sw-act"><button type="button" className="sw-btn" onClick={() => exportCsv(items)}>Export register (CSV)</button></div>
      </div>
      {error && <div className="sw-error" role="alert">{error}</div>}
      <div className="sw-body" style={{ gridTemplateColumns: "repeat(3,1fr)", gridTemplateRows: "1fr 1fr" }}>
        <div className="sw-card">
          <h3>Reorder list <span>suggested request</span></h3>
          <div className="sw-sc">
            {reorder.length === 0 ? empty("Nothing to reorder.") : reorder.map((i) => (
              <div className="sw-row" key={i.id}>
                <span>{i.name}<small className="sw-hint" style={{ display: "block" }}>{i.quantity} left, reorder at {i.reorder_level}</small></span>
                <b>Request {suggestedReorder(i)}</b>
              </div>
            ))}
          </div>
        </div>
        <div className="sw-card">
          <h3>Issued by department <span>units, last 30 days</span></h3>
          <div className="sw-sc">
            {!reports || reports.by_department.length === 0
              ? empty("Builds up as requisitions are issued.")
              : <Rank rows={reports.by_department.map((d) => ({ label: d.department, value: d.out }))} />}
          </div>
        </div>
        <div className="sw-card">
          <h3>Slow and dead stock <span>no issue in 60+ days</span></h3>
          <div className="sw-sc">
            {slow.length === 0 ? empty("No slow stock found.") : slow.map((i) => (
              <div className="sw-row" key={i.id}>
                <span>{i.name}<small className="sw-hint" style={{ display: "block" }}>{i.quantity} on shelf{i.bay ? ` · Bay ${i.bay}` : ""}</small></span>
                <Tag tone="dead">{i.last_issued_days} days idle</Tag>
              </div>
            ))}
          </div>
        </div>
        <div className="sw-card">
          <h3>Stock by category <span>units on shelf</span></h3>
          <div className="sw-sc">{byCategory.length === 0 ? empty("No items yet.") : <Rank rows={byCategory} />}</div>
        </div>
        <div className="sw-card">
          <h3>Goods in vs out <span>last 6 months</span></h3>
          {monthly.length === 0 ? empty("Needs a few weeks of receipts and issues.") : <FlowChart data={monthly} labels={`${monthly[0].month} → ${monthly[monthly.length - 1].month}`} />}
        </div>
        <div className="sw-card">
          <h3>Out of stock now <span>needs supplier action</span></h3>
          <div className="sw-sc">
            {outNow.length === 0 ? empty("Everything is in stock.") : outNow.map((i) => (
              <div className="sw-row" key={i.id}>
                <span>{i.name}<small className="sw-hint" style={{ display: "block" }}>{i.bay ? `Bay ${i.bay}` : "No bay set"}</small></span>
                <Tag tone="bad">Out now</Tag>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

ReportsScreen.propTypes = { items: PropTypes.array.isRequired };

export default ReportsScreen;
