import React from "react";
import PropTypes from "prop-types";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../Context/AuthContext.js";
import { INVENTORY_VIEW_ROLES } from "../../config/constants.js";
import AppShell from "./AppShell.jsx";
import { buildAccount, buildGroups, buildTabs, roleLabel } from "./navModel.js";

/**
 * The shared frame around pages that live outside the dashboard (Help, Change
 * password, User Management, Audit logs, item details), so they carry the same
 * pane as everything else. Picking a section sends you to the dashboard there.
 */
const ShellPage = ({ title, children }) => {
  const { role, user, logout, setCurrentPath } = useAuth();
  const navigate = useNavigate();
  const tabs = buildTabs(role);
  const canStore = INVENTORY_VIEW_ROLES.includes(role);

  const toTab = (tab, screen) => {
    if (setCurrentPath) setCurrentPath(`/dashboard?tab=${tab}`);
    navigate("/dashboard", { state: { tab, screen } });
  };
  const home = () => (canStore ? toTab("store", "floor") : toTab(tabs[0]?.key || "notifications"));

  const groups = buildGroups({
    role,
    tabs,
    activeTab: null,
    activeScreen: null,
    onScreen: (screen) => toTab("store", screen),
    onTab: (key) => toTab(key)
  });

  return (
    <AppShell
      page
      paneLabel="Main navigation"
      brandSub="Inventory & requisitions"
      groups={groups}
      account={buildAccount({ role, onHome: home, onGo: navigate })}
      onLogout={logout}
      crumb={title}
      user={user}
      roleText={roleLabel(role)}
      onBell={tabs.some((tab) => tab.key === "notifications") ? () => toTab("notifications") : undefined}
    >
      <div className="sw-sheet">{children}</div>
    </AppShell>
  );
};

ShellPage.propTypes = { title: PropTypes.string.isRequired, children: PropTypes.node.isRequired };

export default ShellPage;
