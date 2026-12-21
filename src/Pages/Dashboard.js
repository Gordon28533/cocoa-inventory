import React, { useCallback, useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { useLocation, useNavigate } from "react-router-dom";
import InventoryForm from "../Component/InventoryForm.jsx";
import RequisitionForm from "../Component/RequisitionForm.jsx";
import RequisitionApproval from "../Component/RequisitionApproval.jsx";
import RequisitionFulfill from "../Component/RequisitionFulfill.jsx";
import InventoryList from "../Component/InventoryList.jsx";
import StoreWorkspace from "../Component/StoreWorkspace.jsx";
import AuditLogViewer from "../Component/AuditLogViewer.jsx";
import MyRequisitions from "../Component/MyRequisitions.jsx";
import DepartmentManager from "../Component/DepartmentManager.jsx";
import NotificationsPanel from "../Component/NotificationsPanel.jsx";
import ModalCard from "../Component/ui/ModalCard.jsx";
import StateNotice from "../Component/ui/StateNotice.jsx";
import StockAlert from "../Component/StockAlert.jsx";
import AppShell from "../Component/shell/AppShell.jsx";
import { APPROVER_ROLES, NON_REQUESTER_ROLES, buildAccount, buildGroups, buildTabs, roleLabel } from "../Component/shell/navModel.js";
import { useAuth } from "../Context/AuthContext.js";
import useDocumentTitle from "../hooks/useDocumentTitle.js";
import useAutoDismiss from "../hooks/useAutoDismiss.js";
import { api } from "../utils/api.js";
import { INVENTORY_VIEW_ROLES } from "../config/constants.js";
import "../styles.css";

const DASHBOARD_TABS = ["store", "inventory", "notifications", "requisition", "myreq", "approval", "fulfill", "audit", "departments"];

const inferNotificationTone = (message) => {
  const normalizedMessage = String(message || "").toLowerCase();

  if (!normalizedMessage) {
    return "success";
  }

  if (
    normalizedMessage.includes("error") ||
    normalizedMessage.includes("failed") ||
    normalizedMessage.includes("invalid") ||
    normalizedMessage.includes("cannot") ||
    normalizedMessage.includes("unauthorized") ||
    normalizedMessage.includes("not ")
  ) {
    return "error";
  }

  if (normalizedMessage.includes("warning") || normalizedMessage.includes("low")) {
    return "warning";
  }

  return "success";
};

const Dashboard = ({
  inventory,
  setInventory,
  isLoading = false,
  inventoryError = "",
  onRetryInventory
}) => {
  const { token, role: userRole, user, currentPath, setCurrentPath, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const canViewInventoryRole = INVENTORY_VIEW_ROLES.includes(userRole);
  // Another page (Help, Change password…) can send you back to a given tab, and
  // to a given Store Desk section, through the navigation state.
  const arrival = location?.state || {};
  const [storeScreen, setStoreScreen] = useState(arrival.screen || "floor");
  const [activeTab, setActiveTab] = useState(() => {
    if (arrival.tab && DASHBOARD_TABS.includes(arrival.tab)) return arrival.tab;
    if (currentPath && currentPath.includes("tab=")) {
      const params = new URLSearchParams(currentPath.split("?")[1]);
      const tab = params.get("tab");
      if (tab && DASHBOARD_TABS.includes(tab)) return tab;
    }
    return canViewInventoryRole ? "store" : "inventory";
  });
  const [editItem, setEditItem] = useState(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [notification, setNotification] = useState({ message: "", tone: "success" });
  const isApprover = APPROVER_ROLES.includes(userRole);
  const canRequest = !NON_REQUESTER_ROLES.includes(userRole);
  const isAdmin = userRole === "admin";
  const canViewInventory = INVENTORY_VIEW_ROLES.includes(userRole);

  const tabButtons = useMemo(() => buildTabs(userRole), [userRole]);

  /* The page heading used to be the fixed string "Inventory Dashboard", so it
     still said that while you were looking at Create Requisition or Audit
     Logs — the one piece of text on screen whose whole job is to tell you
     where you are was the one piece that never changed.

     It follows the selected tab now, which also gives the browser tab a
     truthful title: this is the page's <h1>, so it is what a screen reader
     announces on arrival and what shows in the window list. */
  const activeTabLabel = useMemo(
    () => tabButtons.find((tab) => tab.key === activeTab)?.label || "Workspace",
    [tabButtons, activeTab]
  );

  useDocumentTitle(activeTabLabel);

  useEffect(() => {
    if (!activeTab || !setCurrentPath) {
      return;
    }

    setCurrentPath(`/dashboard?tab=${activeTab}`);
  }, [activeTab, setCurrentPath]);

  useEffect(() => {
    if (tabButtons.some((tab) => tab.key === activeTab)) {
      return;
    }

    // Plain requesters land on the requisition form. Managers can request too,
    // but they mostly work their approval queue, so they land there. Everyone
    // else lands on their first tab.
    const landingKey = canRequest ? (isApprover ? "approval" : "requisition") : null;
    setActiveTab(
      (tabButtons.find((tab) => tab.key === landingKey) || tabButtons[0])?.key || "notifications"
    );
  }, [activeTab, canRequest, isApprover, tabButtons]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setCurrentPath(`/dashboard?tab=${tab}`);
  };

  const getPanelId = (tab) => `dashboard-panel-${tab}`;

  // Stable callback — safe to pass as a prop to memoized children without
  // causing unnecessary re-renders. setNotification from useState is already
  // stable; inferNotificationTone is at module scope.
  const showNotification = useCallback((nextNotification) => {
    if (!nextNotification) {
      setNotification({ message: "", tone: "success" });
      return;
    }

    if (typeof nextNotification === "string") {
      setNotification({
        message: nextNotification,
        tone: inferNotificationTone(nextNotification)
      });
      return;
    }

    const nextMessage = nextNotification.message || "";
    setNotification({
      message: nextMessage,
      tone: nextNotification.tone || inferNotificationTone(nextMessage)
    });
  }, []);

  // The store workspace changes stock (receipts, issues, stock takes); keep the
  // app-wide inventory list in step with what the server now holds.
  const refreshInventory = useCallback(async () => {
    try {
      setInventory(await api.getItems());
    } catch {
      // The workspace reloads its own figures; the list refreshes on next visit.
    }
  }, [setInventory]);

  const handleEditSubmit = async (updatedItem) => {
    try {
      await api.updateItem(updatedItem.id, updatedItem);
      setInventory((previous) => previous.map((item) => (item.id === updatedItem.id ? updatedItem : item)));
      showNotification({ message: "Item updated successfully!", tone: "success" });
      setEditModalOpen(false);
      setEditItem(null);
    } catch (error) {
      showNotification({ message: error.message || "Network error. Please try again.", tone: "error" });
    }
  };

  // Shared auto-dismiss. Depends on the message string, not the whole object —
  // the object reference changes on every setNotification call.
  useAutoDismiss(notification.message, () => setNotification({ message: "", tone: "success" }));

  const openStoreScreen = (screenKey) => {
    setStoreScreen(screenKey);
    handleTabChange("store");
  };
  const goHome = () => (canViewInventory ? openStoreScreen("floor") : handleTabChange(tabButtons[0]?.key || "notifications"));
  const accountLinks = buildAccount({ role: userRole, onHome: goHome, onGo: navigate });
  const canGoToNotifications = tabButtons.some((tab) => tab.key === "notifications");

  const notificationBanner = notification.message && (
    <div className="notification-banner">
      <div className={`notification-banner__content notification-banner__content--${notification.tone}`}>
        <span>{notification.message}</span>
        <button
          type="button"
          className="notification-banner__close"
          aria-label="Dismiss message"
          onClick={() => setNotification({ message: "", tone: "success" })}
        >
          ×
        </button>
      </div>
    </div>
  );

  // The Store Desk is a full working view with its own pane sections, quantities
  // and the stock-health box, so it brings its own copy of the shared frame.
  if (activeTab === "store" && canViewInventory && !isLoading) {
    return (
      <>
        <h1 className="sr-only">{activeTabLabel}</h1>
        {notification.message && (
          <div className={`notification-banner__content notification-banner__content--${notification.tone} sw-toast`} role="status">
            <span>{notification.message}</span>
            <button
              type="button"
              className="notification-banner__close"
              aria-label="Dismiss message"
              onClick={() => setNotification({ message: "", tone: "success" })}
            >
              ×
            </button>
          </div>
        )}
        <section id={getPanelId("store")} aria-label="Store Desk">
          <StoreWorkspace
            initialScreen={storeScreen}
            onStockChanged={refreshInventory}
            setNotification={showNotification}
            moreTabs={tabButtons.filter((tab) => tab.key !== "store")}
            onOpenTab={handleTabChange}
            accountLinks={[
              { key: "help", label: "Help", path: "/help", icon: "help" },
              ...(isAdmin ? [{ key: "users", label: "User Management", path: "/admin/users", icon: "users" }] : []),
              { key: "password", label: "Change password", path: "/change-password", icon: "lock" }
            ]}
            onNavigate={navigate}
            onLogout={logout}
          />
        </section>
      </>
    );
  }

  const groups = buildGroups({
    role: userRole,
    tabs: tabButtons,
    activeTab,
    activeScreen: storeScreen,
    onScreen: openStoreScreen,
    onTab: handleTabChange
  });

  return (
    <AppShell
      page
      paneLabel="Main navigation"
      brandSub="Inventory & requisitions"
      groups={groups}
      account={accountLinks}
      onLogout={logout}
      crumb={activeTabLabel}
      user={user}
      roleText={roleLabel(userRole)}
      onBell={canGoToNotifications ? () => handleTabChange("notifications") : undefined}
    >
      <div className="sw-sheet">
        <h1 className="sr-only">{activeTabLabel}</h1>
        {isLoading && (
          <div className="loading">
            <h2>Loading Dashboard...</h2>
          </div>
        )}
        {!isLoading && inventoryError && canViewInventory && (
          <StateNotice tone="error">
            <span>Could not load inventory ({inventoryError}). Stock levels and alerts may be missing or out of date. </span>
            {onRetryInventory && (
              <button type="button" className="btn btn-secondary" onClick={onRetryInventory}>
                Retry
              </button>
            )}
          </StateNotice>
        )}
        {!isLoading && !inventoryError && userRole === "stores" && <StockAlert inventory={inventory} />}
        {notificationBanner}

        {!isLoading && activeTab === "inventory" && canViewInventory && (
          <section id={getPanelId("inventory")} aria-label="Inventory List">
            <InventoryList
              inventory={inventory}
              setInventory={setInventory}
              onEditItem={
                userRole !== "user"
                  ? (item) => {
                      setEditItem(item);
                      setEditModalOpen(true);
                    }
                  : undefined
              }
            />
            {editModalOpen && (
              <ModalCard
                title="Edit Inventory Item"
                onClose={() => {
                  setEditModalOpen(false);
                  setEditItem(null);
                }}
              >
                <InventoryForm
                  setInventory={setInventory}
                  initialItem={editItem}
                  onSubmit={handleEditSubmit}
                  onCancel={() => {
                    setEditModalOpen(false);
                    setEditItem(null);
                  }}
                  isEdit
                />
              </ModalCard>
            )}
          </section>
        )}

        {!isLoading && activeTab === "notifications" && (
          <div className="form-container" id={getPanelId("notifications")}>
            <NotificationsPanel inventory={inventory} />
          </div>
        )}

        {!isLoading && activeTab === "requisition" && canRequest && (
          <div className="form-container" id={getPanelId("requisition")}>
            <h3>Create Requisition</h3>
            <RequisitionForm setNotification={showNotification} />
          </div>
        )}

        {!isLoading && activeTab === "approval" && isApprover && (
          <div className="form-container" id={getPanelId("approval")}>
            <RequisitionApproval setNotification={showNotification} inventory={inventory} />
          </div>
        )}

        {!isLoading && activeTab === "fulfill" && userRole === "stores" && (
          <div className="form-container" id={getPanelId("fulfill")}>
            <RequisitionFulfill setNotification={showNotification} inventory={inventory} />
          </div>
        )}

        {!isLoading && activeTab === "audit" && isAdmin && (
          <div className="form-container" id={getPanelId("audit")}>
            <AuditLogViewer />
          </div>
        )}

        {!isLoading && activeTab === "departments" && isAdmin && (
          <div className="form-container" id={getPanelId("departments")}>
            <DepartmentManager setNotification={showNotification} />
          </div>
        )}

        {!isLoading && activeTab === "myreq" && canRequest && (
          <div className="form-container" id={getPanelId("myreq")}>
            <MyRequisitions inventory={inventory} />
          </div>
        )}

        {!token && <div className="error">Your session has ended. Please sign in again.</div>}
      </div>
    </AppShell>
  );
};

Dashboard.propTypes = {
  inventory: PropTypes.array.isRequired,
  setInventory: PropTypes.func.isRequired,
  isLoading: PropTypes.bool,
  inventoryError: PropTypes.string,
  onRetryInventory: PropTypes.func
};

export default Dashboard;
