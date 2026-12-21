import { INVENTORY_VIEW_ROLES, USER_ROLE_OPTIONS } from "../../config/constants.js";

// Roles that approve requisitions, and the managers among them who can also
// raise their own requests. Department approvers and the store keeper stay on
// the approving/supplying side.
export const APPROVER_ROLES = ["account", "hod", "deputy_hod", "it_manager", "account_manager"];
export const MANAGER_ROLES = ["it_manager", "account_manager"];
export const NON_REQUESTER_ROLES = [
  ...APPROVER_ROLES.filter((role) => !MANAGER_ROLES.includes(role)),
  "stores"
];

export const STORE_SCREENS = [
  { key: "floor", label: "Store Floor", icon: "floor" },
  { key: "issue", label: "Issue Desk", icon: "issue" },
  { key: "receive", label: "Receive Goods", icon: "receive" },
  { key: "register", label: "Stock Register", icon: "register" },
  { key: "count", label: "Stock Take", icon: "count" },
  { key: "reports", label: "Reports", icon: "reports" }
];

// Icons for the pages of the app the pane links to.
export const TAB_ICONS = {
  store: "box",
  inventory: "register",
  notifications: "bell",
  requisition: "doc",
  myreq: "list",
  approval: "check",
  fulfill: "issue",
  audit: "shield",
  departments: "users"
};

/** Human-readable role name, e.g. "it_manager" -> "IT Manager". */
export const roleLabel = (value) =>
  USER_ROLE_OPTIONS.find((option) => option.value === value)?.label || value || "";

/** The pages a role may open, in pane order. Departments never get the stock list. */
export const buildTabs = (role) => {
  const canViewInventory = INVENTORY_VIEW_ROLES.includes(role);
  const canRequest = !NON_REQUESTER_ROLES.includes(role);
  const tabs = [];
  if (canViewInventory) {
    tabs.push({ key: "store", label: "Store Desk" });
    tabs.push({ key: "inventory", label: "Inventory List" });
  }
  tabs.push({ key: "notifications", label: "Notifications" });
  if (canRequest) {
    tabs.push({ key: "requisition", label: "Requisition" });
    tabs.push({ key: "myreq", label: "My Requisitions" });
  }
  if (APPROVER_ROLES.includes(role)) tabs.push({ key: "approval", label: "Approvals" });
  if (role === "stores") tabs.push({ key: "fulfill", label: "Fulfill" });
  if (role === "admin") {
    tabs.push({ key: "audit", label: "Audit Logs" });
    tabs.push({ key: "departments", label: "Departments" });
  }
  return tabs;
};

/**
 * The pane's navigation groups, the same on every page. Store roles get the
 * Store Desk sections first; everything else sits under one list of pages.
 */
export const buildGroups = ({ role, tabs = buildTabs(role), activeTab, activeScreen, onScreen, onTab, badges = {} }) => {
  const canStore = INVENTORY_VIEW_ROLES.includes(role);
  const groups = [];
  if (canStore) {
    groups.push({
      key: "store",
      label: "Store Desk",
      ariaLabel: "Store sections",
      items: STORE_SCREENS.map((entry) => ({
        key: entry.key,
        label: entry.label,
        icon: entry.icon,
        badge: badges[entry.key],
        active: activeTab === "store" && activeScreen === entry.key,
        onSelect: () => onScreen(entry.key)
      }))
    });
  }
  groups.push({
    key: "pages",
    label: canStore ? "Elsewhere in the app" : "Workspace",
    ariaLabel: "Other pages",
    iconOnlyWhenTight: true,
    items: tabs
      .filter((tab) => tab.key !== "store")
      .map((tab) => ({
        key: tab.key,
        label: tab.label,
        icon: TAB_ICONS[tab.key] || "box",
        active: activeTab === tab.key,
        onSelect: () => onTab(tab.key)
      }))
  });
  return groups;
};

/** Account links in the pane. Admins also reach User Management here. */
export const buildAccount = ({ role, onHome, onGo }) => [
  { key: "workspace", label: "Workspace", icon: "workspace", onSelect: onHome },
  { key: "help", label: "Help", icon: "help", onSelect: () => onGo("/help") },
  ...(role === "admin" ? [{ key: "users", label: "User Management", icon: "users", onSelect: () => onGo("/admin/users") }] : []),
  { key: "password", label: "Change password", icon: "lock", onSelect: () => onGo("/change-password") }
];
