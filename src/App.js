import React, { useEffect, useState } from "react";
import { BrowserRouter as Router, Navigate, Route, Routes } from "react-router-dom";
import ShellPage from "./Component/shell/ShellPage.jsx";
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
import { INVENTORY_VIEW_ROLES } from "./config/constants.js";
import "./styles.css";

const AppContent = () => {
  const { token, role, currentPath, isAuthChecked, errorMsg } = useAuth();
  const [inventory, setInventory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [inventoryError, setInventoryError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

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
        <div className={token ? "app-frame" : "container"}>
          <a href="#main-content" className="skip-link">
            Skip to main content
          </a>
          <main id="main-content" tabIndex={-1}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/" element={<Navigate to="/login" replace />} />
              <Route
                path="/dashboard"
                element={
                  token ? (
                    <Dashboard
                      inventory={inventory}
                      setInventory={setInventory}
                      isLoading={isLoading}
                      inventoryError={inventoryError}
                      onRetryInventory={() => setReloadKey((key) => key + 1)}
                    />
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
                    <ShellPage title="Item details"><InventoryDetails inventory={inventory} /></ShellPage>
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
                    <ShellPage title="User Management"><AdminAddUser /></ShellPage>
                  </RoleBasedRoute>
                }
              />
              <Route
                path="/audit-logs"
                element={
                  <RoleBasedRoute allowedRoles={["admin"]}>
                    <ShellPage title="Audit Logs"><AuditLogViewer /></ShellPage>
                  </RoleBasedRoute>
                }
              />
              <Route path="/unauthorized" element={<Navigate to={token ? "/dashboard" : "/login"} replace />} />
              <Route path="/help" element={token ? <ShellPage title="Help"><HelpPage /></ShellPage> : <Navigate to="/" />} />
              <Route path="/change-password" element={token ? <ShellPage title="Change password"><ChangePasswordPage /></ShellPage> : <Navigate to="/" />} />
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
