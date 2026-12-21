import React, { useEffect, useState } from "react";
import { BrowserRouter as Router, Navigate, NavLink, Route, Routes } from "react-router-dom";
import StockAlert from "./Component/StockAlert.jsx";
import StateNotice from "./Component/ui/StateNotice.jsx";
import AuditLogViewer from "./Component/AuditLogViewer.jsx";
import RoleBasedRoute from "./Component/RoleBasedRoute.jsx";
import { AuthProvider, useAuth } from "./Context/AuthContext.js";
import { DepartmentsProvider } from "./Context/DepartmentsContext.js";
import LoginPage from "./Pages/LoginPage.js";
import Dashboard from "./Pages/Dashboard.js";
import InventoryDetails from "./Component/InventoryDetails.jsx";
import AdminAddUser from "./Pages/AdminAddUser.js";
import ChangePasswordPage from "./Pages/ChangePasswordPage.js";
import HelpPage from "./Pages/HelpPage.js";
import { fetchAllItems } from "./utils/fetchAllItems.js";
import { USER_ROLE_OPTIONS, INVENTORY_VIEW_ROLES, APP_NAME, APP_LOGO, ORG_NAME } from "./config/constants.js";
import "./styles.css";

const getNavLinkClassName = ({ isActive }) => `app-nav__link${isActive ? " app-nav__link--active" : ""}`;

/** Human-readable role name, e.g. "it_manager" -> "IT Manager".
 *  Falls back to the raw value so an unmapped role still shows something. */
const roleLabel = (value) =>
  USER_ROLE_OPTIONS.find((option) => option.value === value)?.label || value || "";

const AppContent = () => {
  const { token, role, user, staffId, currentPath, logout, isAuthChecked, errorMsg } = useAuth();
  const [inventory, setInventory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [inventoryError, setInventoryError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!token) {
      setInventory([]);
      setIsLoading(false);
      return;
    }

    if (!isAuthChecked) {
      setIsLoading(true);
      return;
    }

    // Department / requester roles never receive the stock list (the API
    // refuses it too), so there is nothing to load for them.
    if (!INVENTORY_VIEW_ROLES.includes(role)) {
      setInventory([]);
      setInventoryError("");
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    setIsLoading(true);
    setInventoryError("");

    const loadInventory = async () => {
      try {
        const inventoryData = await fetchAllItems();

        if (isMounted) {
          setInventory(inventoryData);
        }
      } catch (error) {
        console.error("Inventory fetch error:", error);
        if (isMounted) {
          // Keep any previously loaded data, and say so: an empty list with no
          // alerts would look like "no stock" instead of "could not load".
          setInventoryError(error?.message || "Could not load inventory.");
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadInventory();

    return () => {
      isMounted = false;
    };
  }, [isAuthChecked, token, role, reloadKey]);

  useEffect(() => {
    if (!token) {
      setIsMobileMenuOpen(false);
    }
  }, [token]);

  const closeMobileMenu = () => setIsMobileMenuOpen(false);

  const handleLogout = () => {
    closeMobileMenu();
    logout();
  };

  if (!isAuthChecked) {
    return (
      <div className="auth-loading-screen">
        <div className="auth-loading-card">
          <h2>Loading your session...</h2>
          <p>Checking your authentication state before opening the workspace.</p>
          {errorMsg && <div className="auth-loading-error">{errorMsg}</div>}
        </div>
      </div>
    );
  }

  return (
    <DepartmentsProvider>
      <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <div className="container">
          <a href="#main-content" className="skip-link">
            Skip to main content
          </a>
          {token && (
            <header className="app-header">
              <div className="header-content">
                {/* The company's own mark, not the placeholder SVG that had
                    displaced it. alt is the company name because that is what
                    the image conveys; "Logo" adds nothing a screen reader user
                    needs. */}
                <img src={APP_LOGO} alt={ORG_NAME} className="logo" />
                <div className="header-text">
                  <h1>{APP_NAME}</h1>
                  {/* Who am I signed in as — the name and role were already in
                      the session but were never shown anywhere on screen. */}
                  <p className="header-identity">
                    <span className="header-identity__name">{user || staffId}</span>
                    {role && role !== "guest" && (
                      <span className="header-identity__role"> ({roleLabel(role)})</span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  className="app-nav-toggle"
                  aria-expanded={isMobileMenuOpen}
                  aria-controls="app-primary-nav"
                  aria-label={isMobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
                  onClick={() => setIsMobileMenuOpen((current) => !current)}
                >
                  <span className="app-nav-toggle__icon" aria-hidden="true">
                    {isMobileMenuOpen ? "X" : "|||"}
                  </span>
                  <span>{isMobileMenuOpen ? "Close" : "Menu"}</span>
                </button>
                <div className={`app-shell-controls${isMobileMenuOpen ? " app-shell-controls--open" : ""}`}>
                  <nav id="app-primary-nav" className="app-nav" aria-label="Primary navigation">
                    <NavLink to="/dashboard" className={getNavLinkClassName} onClick={closeMobileMenu}>
                      Workspace
                    </NavLink>
                    <NavLink to="/help" className={getNavLinkClassName} onClick={closeMobileMenu}>
                      Help
                    </NavLink>
                    {role === "admin" && (
                      <NavLink to="/admin/users" className={getNavLinkClassName} onClick={closeMobileMenu}>
                        User Management
                      </NavLink>
                    )}
                  </nav>
                  <div className="app-shell-actions">
                    <NavLink to="/change-password" className="btn btn-secondary" onClick={closeMobileMenu}>
                      Change Password
                    </NavLink>
                    <button onClick={handleLogout} className="btn btn-danger">
                      Logout
                    </button>
                  </div>
                </div>
              </div>
            </header>
          )}

          {!isLoading && token && inventoryError && (
            <StateNotice tone="error">
              <span>
                Could not load inventory ({inventoryError}). Stock levels and alerts may be missing or out of date.{" "}
              </span>
              <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((key) => key + 1)}>
                Retry
              </button>
            </StateNotice>
          )}

          {/* The Store Desk shows low and out-of-stock items itself, on one screen with
              no page scroll, so the banner list is left out there. */}
          {!isLoading && token && !inventoryError && role === "stores" && !currentPath?.includes("tab=store") && (
            <StockAlert inventory={inventory} />
          )}

          <main id="main-content" tabIndex={-1}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/" element={<Navigate to="/login" replace />} />
              <Route
                path="/dashboard"
                element={
                  token ? (
                    <Dashboard inventory={inventory} setInventory={setInventory} isLoading={isLoading} />
                  ) : (
                    <Navigate to="/" />
                  )
                }
              />
              <Route path="/inventory" element={token ? <Navigate to="/dashboard?tab=inventory" replace /> : <Navigate to="/" />} />
              <Route
                path="/inventory/:id"
                element={
                  <RoleBasedRoute allowedRoles={INVENTORY_VIEW_ROLES}>
                    <InventoryDetails inventory={inventory} />
                  </RoleBasedRoute>
                }
              />
              {/* RoleBasedRoute sends signed-out visitors to /login and
                  signed-in-but-unentitled ones to their own workspace. The
                  former /unauthorized page has been removed: it was being
                  shown to people who had simply logged out. */}
              <Route
                path="/admin/users"
                element={
                  <RoleBasedRoute allowedRoles={["admin"]}>
                    <AdminAddUser />
                  </RoleBasedRoute>
                }
              />
              <Route
                path="/audit-logs"
                element={
                  <RoleBasedRoute allowedRoles={["admin"]}>
                    <AuditLogViewer />
                  </RoleBasedRoute>
                }
              />
              <Route path="/unauthorized" element={<Navigate to={token ? "/dashboard" : "/login"} replace />} />
              <Route path="/help" element={token ? <HelpPage /> : <Navigate to="/" />} />
              <Route path="/change-password" element={token ? <ChangePasswordPage /> : <Navigate to="/" />} />
              <Route path="*" element={token ? <Navigate to={currentPath} /> : <Navigate to="/" />} />
            </Routes>
          </main>
        </div>
      </Router>
    </DepartmentsProvider>
  );
};

const App = () => (
  <AuthProvider>
    <AppContent />
  </AuthProvider>
);

export default App;
