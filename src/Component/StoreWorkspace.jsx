import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { createPortal } from "react-dom";
import { useAuth } from "../Context/AuthContext.js";
import { api } from "../utils/api.js";
import { APPROVED_BATCH_STATUSES } from "../utils/requisitionStatus.js";
import StateNotice from "./ui/StateNotice.jsx";
import ModalCard from "./ui/ModalCard.jsx";
import InventoryForm from "./InventoryForm.jsx";
import FloorScreen from "./store/FloorScreen.jsx";
import IssueScreen from "./store/IssueScreen.jsx";
import ReceiveScreen from "./store/ReceiveScreen.jsx";
import RegisterScreen from "./store/RegisterScreen.jsx";
import CountScreen from "./store/CountScreen.jsx";
import ReportsScreen from "./store/ReportsScreen.jsx";
import Icon from "./store/icons.jsx";
import "./store/storeWorkspace.css";

const SCREENS = [
  { key: "floor", label: "Store Floor", icon: "floor" },
  { key: "issue", label: "Issue Desk", icon: "issue" },
  { key: "receive", label: "Receive Goods", icon: "receive" },
  { key: "register", label: "Stock Register", icon: "register" },
  { key: "count", label: "Stock Take", icon: "count" },
  { key: "reports", label: "Reports", icon: "reports" }
];

// Icons for the other pages of the app, which the side pane links to.
const TAB_ICONS = {
  inventory: "box",
  notifications: "bell",
  requisition: "doc",
  myreq: "list",
  approval: "check",
  fulfill: "check",
  audit: "shield",
  departments: "users"
};

const ROLE_LABELS = { stores: "Store officer", admin: "Administrator" };

const initialsOf = (name) =>
  String(name || "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("") || "S";

const groupReadyBatches = (requisitions) => {
  const grouped = new Map();
  requisitions.forEach((line) => {
    if (!grouped.has(line.batch_id)) grouped.set(line.batch_id, []);
    grouped.get(line.batch_id).push(line);
  });
  return [...grouped.values()]
    .filter((batch) => batch.every((line) => APPROVED_BATCH_STATUSES.has(line.status)))
    .sort((a, b) => new Date(b[0].created_at || 0) - new Date(a[0].created_at || 0));
};

/**
 * Storekeeper workspace: the store officer's working view. It fills the space
 * under the dashboard header and never scrolls the page, only the cards inside
 * it. Stock figures are quantities only; this system never deals with money.
 */
const StoreWorkspace = ({ onStockChanged, setNotification, moreTabs = [], onOpenTab }) => {
  const { user, role } = useAuth();
  const [screen, setScreen] = useState("floor");
  const [summary, setSummary] = useState(null);
  const [batches, setBatches] = useState([]);
  const [error, setError] = useState("");
  const [bayFilter, setBayFilter] = useState(null);
  const [receiveItemId, setReceiveItemId] = useState("");
  const [collapsed, setCollapsed] = useState(() => typeof window !== "undefined" && window.innerWidth < 1180);
  // Where the Add Item form was opened from: "register" or "receive".
  const [addFrom, setAddFrom] = useState(null);
  const rootRef = useRef(null);
  const [height, setHeight] = useState(null);

  // Fill exactly the space between the app header and the bottom of the
  // window, so the page itself never scrolls; only cards inside scroll.
  useLayoutEffect(() => {
    const fit = () => {
      if (!rootRef.current) return;
      const top = rootRef.current.getBoundingClientRect().top + window.scrollY;
      setHeight(Math.max(window.innerHeight - top - 22, 520));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  const load = useCallback(async () => {
    try {
      const [nextSummary, requisitions] = await Promise.all([api.getStoreSummary(), api.getRequisitions()]);
      setSummary(nextSummary);
      setBatches(groupReadyBatches(requisitions));
      setError("");
    } catch (err) {
      setError(err.message || "Could not load the store.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // After anything that changes stock: reload this view and the app-wide list.
  const changed = useCallback(
    async (message) => {
      if (message && setNotification) setNotification(message);
      await load();
      if (onStockChanged) await onStockChanged();
    },
    [load, onStockChanged, setNotification]
  );

  const health = useMemo(() => {
    const items = summary?.items || [];
    const out = items.filter((item) => item.status === "out").length;
    const low = items.filter((item) => item.status === "low").length;
    return { out, low, ok: items.length - out - low };
  }, [summary]);

  const todayText = useMemo(
    () => new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
    []
  );

  const itemsById = useMemo(() => new Map((summary?.items || []).map((item) => [item.id, item])), [summary]);

  const go = (key) => {
    if (key !== "register") setBayFilter(null);
    setScreen(key);
  };

  const openBay = (bay) => {
    setBayFilter(bay);
    setScreen("register");
  };

  const receiveMore = (itemId) => {
    setReceiveItemId(itemId);
    setScreen("receive");
  };

  // The existing Add Item form, unchanged. It reports a saved item by calling
  // this with an updater, so we read the new item out of it, refresh the store
  // and, when opened from Receive Goods, hand the new item back to that form.
  const itemAdded = useCallback(
    (updater) => {
      const list = typeof updater === "function" ? updater([]) : updater;
      const added = Array.isArray(list) ? list[list.length - 1] : null;
      changed(added?.name ? `${added.name} added to the store.` : "Item added to the store.").then(() => {
        if (addFrom === "receive" && added?.id) {
          setReceiveItemId(added.id);
          setAddFrom(null);
        }
      });
    },
    [addFrom, changed]
  );

  let content;
  if (error && !summary) {
    content = <StateNotice tone="error">{error}</StateNotice>;
  } else if (!summary) {
    content = <StateNotice>Loading the store…</StateNotice>;
  } else if (screen === "floor") {
    content = <FloorScreen summary={summary} waitingCount={batches.length} onGo={go} onOpenBay={openBay} />;
  } else if (screen === "issue") {
    content = <IssueScreen batches={batches} itemsById={itemsById} onIssued={changed} onError={setNotification} />;
  } else if (screen === "receive") {
    content = (
      <ReceiveScreen
        key={receiveItemId}
        items={summary.items}
        recentReceipts={summary.recent_receipts || []}
        receivedBy={user || ""}
        initialItemId={receiveItemId}
        onSaved={changed}
        onAddItem={() => setAddFrom("receive")}
      />
    );
  } else if (screen === "register") {
    content = (
      <RegisterScreen
        items={summary.items}
        bayFilter={bayFilter}
        onClearBay={() => setBayFilter(null)}
        onReceive={receiveMore}
        onBayChanged={changed}
        onAddItem={() => setAddFrom("register")}
      />
    );
  } else if (screen === "count") {
    content = <CountScreen items={summary.items} onSaved={changed} />;
  } else {
    content = <ReportsScreen items={summary.items} />;
  }

  return (
    <div className="sw" ref={rootRef} style={height ? { height } : undefined}>
      <aside className={`sw-side${collapsed ? " rail" : ""}`} aria-label="Store Desk side pane">
        <div className="sw-logo">
          <i><Icon name="box" size={17} /></i>
          <b>Store Desk<small>Storekeeper workspace</small></b>
        </div>
        <div className="sw-navs">
          <h6>Store Desk</h6>
          <nav aria-label="Store sections">
            {SCREENS.map((entry) => (
              <button
                type="button"
                key={entry.key}
                title={entry.label}
                className={`sw-nv${screen === entry.key ? " on" : ""}`}
                aria-current={screen === entry.key ? "page" : undefined}
                onClick={() => go(entry.key)}
              >
                <span className="ico"><Icon name={entry.icon} /></span>
                <span className="lb">{entry.label}</span>
                {entry.key === "issue" && batches.length > 0 && <span className="n">{batches.length}</span>}
              </button>
            ))}
          </nav>
          {moreTabs.length > 0 && onOpenTab && (
            <>
              <h6>Elsewhere in the app</h6>
              <nav aria-label="Other pages">
                {moreTabs.map((tab) => (
                  <button type="button" key={tab.key} title={tab.label} className="sw-nv" onClick={() => onOpenTab(tab.key)}>
                    <span className="ico"><Icon name={TAB_ICONS[tab.key] || "box"} /></span>
                    <span className="lb">{tab.label}</span>
                    <span className="chev lb"><Icon name="chevron" size={12} /></span>
                  </button>
                ))}
              </nav>
            </>
          )}
        </div>
        {summary && (
          <div className="sw-health" aria-label="Stock health">
            <div className="t">Stock health</div>
            <div className="r"><em style={{ "--c": "#ef4444" }}>Out of stock</em><b>{health.out}</b></div>
            <div className="r"><em style={{ "--c": "#f59e0b" }}>Below reorder</em><b>{health.low}</b></div>
            <div className="r"><em style={{ "--c": "#22c55e" }}>Healthy</em><b>{health.ok}</b></div>
          </div>
        )}
      </aside>
      <div className="sw-col">
        <header className="sw-top">
          <button
            type="button"
            className="sw-ib"
            aria-label={collapsed ? "Expand side pane" : "Collapse side pane"}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((value) => !value)}
          >
            <Icon name="menu" />
          </button>
          <span className="sw-crumb">{SCREENS.find((entry) => entry.key === screen)?.label}</span>
          <div className="sw-topr">
            <span className="sw-date"><Icon name="calendar" size={15} />{todayText}</span>
            {onOpenTab && moreTabs.some((tab) => tab.key === "notifications") && (
              <button type="button" className="sw-ib" aria-label="Open notifications" onClick={() => onOpenTab("notifications")}>
                <Icon name="bell" />
              </button>
            )}
            <div className="sw-me">
              <span className="av" aria-hidden="true">{initialsOf(user)}</span>
              <div><b>{user || "Store officer"}</b><span>{ROLE_LABELS[role] || "Store Desk"}</span></div>
            </div>
          </div>
        </header>
        <main className="sw-main">{content}</main>
      </div>
      {addFrom &&
        summary &&
        createPortal(
          <ModalCard title="Add New Item" minWidth={560} maxWidth={640} onClose={() => setAddFrom(null)}>
            <InventoryForm
              setInventory={itemAdded}
              existingIds={summary.items.map((entry) => entry.id)}
              onCancel={() => setAddFrom(null)}
            />
          </ModalCard>,
          document.body
        )}
    </div>
  );
};

StoreWorkspace.propTypes = {
  onStockChanged: PropTypes.func,
  setNotification: PropTypes.func,
  moreTabs: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string, label: PropTypes.string })),
  onOpenTab: PropTypes.func
};

export default StoreWorkspace;
