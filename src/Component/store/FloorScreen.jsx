import React, { useMemo } from "react";
import PropTypes from "prop-types";
import { FlowChart, Rank } from "./Tag.jsx";
import { UNASSIGNED_BAY, buildAttention, groupByBay } from "./storeLogic.js";

const FloorScreen = ({ summary, waitingCount, onGo, onOpenBay }) => {
  const { items } = summary;
  const bays = useMemo(() => groupByBay(items), [items]);
  const attention = useMemo(() => buildAttention(items, waitingCount), [items, waitingCount]);
  const categories = new Set(items.map((item) => item.category).filter(Boolean)).size;
  const flow = summary.flow.map((d) => ({ ...d, key: d.day }));

  return (
    <section className="sw-screen" aria-label="Store floor">
      <div className="sw-head">
        <div>
          <h2>Store Floor</h2>
          <p>How your store looks right now. Quantities only, never money.</p>
        </div>
        <div className="sw-act">
          <button type="button" className="sw-btn" onClick={() => onGo("receive")}>+ Receive goods</button>
          <button type="button" className="sw-btn ghost" onClick={() => onGo("issue")}>Open issue desk</button>
        </div>
      </div>

      <div className="sw-kpis">
        <div className="sw-card sw-kpi"><b>{items.length}</b><span>Items on the register<i>across {categories} categor{categories === 1 ? "y" : "ies"}</i></span></div>
        <div className="sw-card sw-kpi bad"><b>{items.filter((i) => i.status === "out").length}</b><span>Out of stock<i>needs supplier action</i></span></div>
        <div className="sw-card sw-kpi warn"><b>{items.filter((i) => i.status === "low").length}</b><span>Below reorder level<i>about to run out</i></span></div>
        <div className="sw-card sw-kpi"><b>{waitingCount}</b><span>Waiting to be issued<i>approved, not yet handed over</i></span></div>
      </div>

      <div className="sw-body sw-floor-body">
        <div className="sw-card sw-f-map">
          <h3>Store floor map <span>click a bay to open its shelf</span></h3>
          {items.length === 0 ? (
            <div className="sw-empty">No items on the register yet.</div>
          ) : (
            <div className="sw-floor">
              <div className="sw-door">▼ ENTRANCE / ISSUE COUNTER ▼</div>
              <div className="sw-floor-grid">
                {bays.map((bay) => (
                  <button type="button" key={bay.bay} className={`sw-bay ${bay.tone}`} onClick={() => onOpenBay(bay.bay)}>
                    <b>{bay.bay === UNASSIGNED_BAY ? "No bay" : bay.bay}</b>
                    <small>{bay.items.length} item{bay.items.length === 1 ? "" : "s"}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="sw-legend">
            <span><i style={{ background: "#2f9e5b" }} />30+ days left</span>
            <span><i style={{ background: "#d49a1d" }} />Low or under 30 days</span>
            <span><i style={{ background: "#d23a3a" }} />Out, or under 7 days</span>
            <span><i style={{ background: "#9aa5b5" }} />Slow stock</span>
          </div>
        </div>

        <div className="sw-card sw-f-att">
          <h3>Needs your attention <span>most urgent first</span></h3>
          <div className="sw-sc">
            {attention.length === 0 ? (
              <div className="sw-empty">Nothing needs attention.</div>
            ) : (
              <ul className="sw-attn">
                {attention.map((row) => (
                  <li key={row.title}>
                    <span className={`sw-dot ${row.tone}`} />
                    <div>{row.title}<small>{row.detail}</small></div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="sw-card">
          <h3>Goods in vs goods out <span>last 14 days</span></h3>
          {flow.length === 0 ? (
            <div className="sw-empty">No movements recorded yet. They appear as soon as you receive or issue goods.</div>
          ) : (
            <FlowChart data={flow} labels="oldest → today" />
          )}
        </div>

        <div className="sw-card">
          <h3>Most requested <span>units, last 30 days</span></h3>
          <div className="sw-sc">
            {summary.top_issued.length === 0 ? (
              <div className="sw-empty">Builds up as requisitions are issued.</div>
            ) : (
              <Rank rows={summary.top_issued.map((t) => ({ label: t.name, value: t.issued }))} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

FloorScreen.propTypes = {
  summary: PropTypes.shape({
    items: PropTypes.array.isRequired,
    flow: PropTypes.array.isRequired,
    top_issued: PropTypes.array.isRequired
  }).isRequired,
  waitingCount: PropTypes.number.isRequired,
  onGo: PropTypes.func.isRequired,
  onOpenBay: PropTypes.func.isRequired
};

export default FloorScreen;
