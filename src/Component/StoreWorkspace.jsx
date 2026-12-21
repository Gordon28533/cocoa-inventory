import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import AppShell from "./shell/AppShell.jsx";
import { buildGroups, roleLabel } from "./shell/navModel.js";
import "./store/storeWorkspace.css";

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
 * Storekeeper workspace: the store officer's working view. It sits in the
 * shared app frame and never scrolls the page, only the cards inside it.
 * Stock figures are quantities only; this system never deals with money.
 */
const StoreWorkspace = ({ onStockChanged, setNotification, moreTabs = [], onOpenTab, accountLinks = [], onNavigate, onLogout, initialScreen = "floor" }) => {
  const { user, role } = useAuth();
  const [screen, setScreen] = useState(initialScreen);
  const [summary, setSummary] = useState(null);
  const [batches, setBatches] = useState([]);
  const [error, setError] = useState("");
  const [bayFilter, setBayFilter] = useState(null);
  const [receiveItemId, setReceiveItemId] = useState("");
  // Where the Add Item form was opened from: "register" or "receive".
  const [addFrom, setAddFrom] = useState(null);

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

  const groups = buildGroups({
    role,
    tabs: moreTabs,
    activeTab: "store",
    activeScreen: screen,
    onScreen: go,
    onTab: (key) => onOpenTab && onOpenTab(key),
    badges: { issue: batches.length }
  });
  const account = [
    { key: "workspace", label: "Workspace", icon: "workspace", onSelect: () => go("floor") },
    ...accountLinks.map((link) => ({
      key: link.key,
      label: link.label,
      icon: link.icon,
      onSelect: () => onNavigate && onNavigate(link.path)
    }))
  ];

  return (
    <>
      <AppShell
        paneLabel="Store Desk side pane"
        brandSub="Storekeeper workspace"
        groups={groups}
        account={account}
        onLogout={onLogout || (() => {})}
        crumb={groups[0]?.items.find((entry) => entry.active)?.label}
        user={user}
        roleText={roleLabel(role)}
        onBell={onOpenTab && moreTabs.some((tab) => tab.key === "notifications") ? () => onOpenTab("notifications") : undefined}
        footer={
          summary ? (
            <div className="sw-health" aria-label="Stock health">
              <div className="t">Stock health</div>
              <div className="r"><em style={{ "--c": "#ef4444" }}>Out of stock</em><b>{health.out}</b></div>
              <div className="r"><em style={{ "--c": "#f59e0b" }}>Below reorder</em><b>{health.low}</b></div>
              <div className="r"><em style={{ "--c": "#22c55e" }}>Healthy</em><b>{health.ok}</b></div>
            </div>
          ) : null
        }
      >
        {content}
      </AppShell>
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
    </>
  );
};

StoreWorkspace.propTypes = {
  onStockChanged: PropTypes.func,
  setNotification: PropTypes.func,
  moreTabs: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string, label: PropTypes.string })),
  onOpenTab: PropTypes.func,
  accountLinks: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string, label: PropTypes.string, path: PropTypes.string, icon: PropTypes.string })),
  onNavigate: PropTypes.func,
  onLogout: PropTypes.func,
  initialScreen: PropTypes.string
};

export default StoreWorkspace;
