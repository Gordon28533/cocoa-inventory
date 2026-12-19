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
import "./store/storeWorkspace.css";

const SCREENS = [
  { key: "floor", label: "Store Floor", icon: "🏬" },
  { key: "issue", label: "Issue Desk", icon: "📤" },
  { key: "receive", label: "Receive Goods", icon: "📥" },
  { key: "register", label: "Stock Register", icon: "📋" },
  { key: "count", label: "Stock Take", icon: "🔢" },
  { key: "reports", label: "Reports", icon: "📈" }
];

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
  const { user } = useAuth();
  const [screen, setScreen] = useState("floor");
  const [summary, setSummary] = useState(null);
  const [batches, setBatches] = useState([]);
  const [error, setError] = useState("");
  const [bayFilter, setBayFilter] = useState(null);
  const [receiveItemId, setReceiveItemId] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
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
      <header className="sw-bar">
        <div className="sw-brand">Store Desk<small>Storekeeper workspace</small></div>
        <nav className="sw-tabs" aria-label="Store sections">
          {SCREENS.map((entry) => (
            <button
              type="button"
              key={entry.key}
              className={screen === entry.key ? "on" : ""}
              aria-current={screen === entry.key ? "page" : undefined}
              onClick={() => go(entry.key)}
            >
              <span aria-hidden="true">{entry.icon}</span> {entry.label}
              {entry.key === "issue" && batches.length > 0 && <span className="n">{batches.length}</span>}
            </button>
          ))}
        </nav>
        {moreTabs.length > 0 && onOpenTab && (
          <div className="sw-more">
            <button type="button" aria-haspopup="true" aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)}>
              More ▾
            </button>
            {moreOpen && (
              <ul role="menu">
                {moreTabs.map((tab) => (
                  <li key={tab.key} role="none">
                    <button type="button" role="menuitem" onClick={() => onOpenTab(tab.key)}>{tab.label}</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="sw-user"><b>{user || "Store officer"}</b></div>
      </header>
      <main className="sw-main">{content}</main>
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
