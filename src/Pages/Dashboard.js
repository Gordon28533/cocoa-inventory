import React, { useCallback, useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { useNavigate } from "react-router-dom";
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
import { useAuth } from "../Context/AuthContext.js";
import useDocumentTitle from "../hooks/useDocumentTitle.js";
import useAutoDismiss from "../hooks/useAutoDismiss.js";
import { api } from "../utils/api.js";
import { INVENTORY_VIEW_ROLES } from "../config/constants.js";
import "../styles.css";

const APPROVER_ROLES = ["account", "hod", "deputy_hod", "it_manager", "account_manager"];
// Managers approve at their step and can also raise their own requests.
// Department approvers and the store keeper stay on the approving/supplying side.
const MANAGER_ROLES = ["it_manager", "account_manager"];
const NON_REQUESTER_ROLES = [
  ...APPROVER_ROLES.filter((role) => !MANAGER_ROLES.includes(role)),
  "stores"
];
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
  isLoading = false
}) => {
  const { token, role: userRole, currentPath, setCurrentPath, logout } = useAuth();
  const navigate = useNavigate();
  const canViewInventoryRole = INVENTORY_VIEW_ROLES.includes(userRole);
  const [activeTab, setActiveTab] = useState(() => {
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

  const tabButtons = useMemo(() => {
    // Department / requester roles do not get the stock list at all.
    const tabs = [];
    if (canViewInventory) {
      tabs.push({ key: "store", label: "Store Desk" });
      tabs.push({ key: "inventory", label: "Inventory List" });
    }
    tabs.push({ key: "notifications", label: "Notifications" });

    if (canRequest) {
      tabs.push({ key: "requisition", label: "Requisition" });
      tabs.push({ key: "myreq",       label: "My Requisitions" });
    }

    if (isApprover) {
      tabs.push({ key: "approval", label: "Approvals" });
    }

    if (userRole === "stores") {
      tabs.push({ key: "fulfill", label: "Fulfill" });
    }

    if (isAdmin) {
      tabs.push({ key: "audit",       label: "Audit Logs" });
      tabs.push({ key: "departments", label: "Departments" });
    }

    return tabs;
  }, [canRequest, canViewInventory, isAdmin, isApprover, userRole]);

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
    const state = window.history.state;

    if (state?.tab && DASHBOARD_TABS.includes(state.tab)) {
      setActiveTab(state.tab);
    }
  }, []);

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

  const getTabId = (tab) => `dashboard-tab-${tab}`;

  // WAI-ARIA tabs pattern: inactive tabs have tabIndex -1, so arrow keys,
  // Home and End must move focus and selection between them.
  const handleTabKeyDown = (event, currentKey) => {
    const keys = tabButtons.map((tab) => tab.key);
    const index = keys.indexOf(currentKey);
    let nextIndex = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % keys.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + keys.length) % keys.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = keys.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    handleTabChange(keys[nextIndex]);
    document.getElementById(getTabId(keys[nextIndex]))?.focus();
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

  if (isLoading) {
    return (
      <div className="dashboard-container">
        <div className="loading">
          <h2>Loading Dashboard...</h2>
        </div>
      </div>
    );
  }

  // The Store Desk is a full-width working view with its own dockable pane. The
  // pane carries the other tabs and the account links (Help, Change password,
  // Log out), so it skips the padded dashboard card, the tab strip and the app header.
  if (activeTab === "store" && canViewInventory) {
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

  return (
    <div className="dashboard-container">
      <div className="dashboard-header">
        <div>
          <h1>{activeTabLabel}</h1>
        </div>
      </div>

      {notification.message && (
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
      )}

      <div className="nav-tabs" role="tablist" aria-label="Workspace tabs">
        {tabButtons.map((tab) => (
          <button
            key={tab.key}
            id={getTabId(tab.key)}
            className={`nav-tab ${activeTab === tab.key ? "active" : ""}`}
            onClick={() => handleTabChange(tab.key)}
            onKeyDown={(event) => handleTabKeyDown(event, tab.key)}
            role="tab"
            aria-selected={activeTab === tab.key}
            aria-controls={getPanelId(tab.key)}
            tabIndex={activeTab === tab.key ? 0 : -1}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "inventory" && canViewInventory && (
        <section
          id={getPanelId("inventory")}
          role="tabpanel"
          aria-labelledby={getTabId("inventory")}
          tabIndex={0}
        >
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

      {activeTab === "notifications" && (
        <div
          className="form-container"
          id={getPanelId("notifications")}
          role="tabpanel"
          aria-labelledby={getTabId("notifications")}
          tabIndex={0}
        >
          <NotificationsPanel inventory={inventory} />
        </div>
      )}

      {activeTab === "requisition" && canRequest && (
        <div
          className="form-container"
          id={getPanelId("requisition")}
          role="tabpanel"
          aria-labelledby={getTabId("requisition")}
          tabIndex={0}
        >
          <h3>Create Requisition</h3>
          <RequisitionForm setNotification={showNotification} />
        </div>
      )}

      {activeTab === "approval" && isApprover && (
        <div
          className="form-container"
          id={getPanelId("approval")}
          role="tabpanel"
          aria-labelledby={getTabId("approval")}
          tabIndex={0}
        >
          <RequisitionApproval setNotification={showNotification} inventory={inventory} />
        </div>
      )}

      {activeTab === "fulfill" && userRole === "stores" && (
        <div
          className="form-container"
          id={getPanelId("fulfill")}
          role="tabpanel"
          aria-labelledby={getTabId("fulfill")}
          tabIndex={0}
        >
          <RequisitionFulfill setNotification={showNotification} inventory={inventory} />
        </div>
      )}

      {activeTab === "audit" && isAdmin && (
        <div
          className="form-container"
          id={getPanelId("audit")}
          role="tabpanel"
          aria-labelledby={getTabId("audit")}
          tabIndex={0}
        >
          <AuditLogViewer />
        </div>
      )}

      {activeTab === "departments" && isAdmin && (
        <div
          className="form-container"
          id={getPanelId("departments")}
          role="tabpanel"
          aria-labelledby={getTabId("departments")}
          tabIndex={0}
        >
          <DepartmentManager setNotification={showNotification} />
        </div>
      )}

      {activeTab === "myreq" && canRequest && (
        <div
          className="form-container"
          id={getPanelId("myreq")}
          role="tabpanel"
          aria-labelledby={getTabId("myreq")}
          tabIndex={0}
        >
          <MyRequisitions inventory={inventory} />
        </div>
      )}

      {!token && <div className="error">Your session has ended. Please sign in again.</div>}
    </div>
  );
};

Dashboard.propTypes = {
  inventory: PropTypes.array.isRequired,
  setInventory: PropTypes.func.isRequired,
  isLoading: PropTypes.bool
};

export default Dashboard;
