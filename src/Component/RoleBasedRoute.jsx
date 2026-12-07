import React from "react";
import PropTypes from "prop-types";
import { Navigate } from "react-router-dom";
import { useAuth } from "../Context/AuthContext.js";

/**
 * RoleBasedRoute - restricts access to a route based on user role(s).
 * @param {ReactNode} children - The component to render if allowed.
 * @param {string[]} allowedRoles - Array of allowed roles (e.g. ['admin'])
 * @param {string} redirectTo - Path to redirect if not allowed.
 * @param {string} userRole - The current user's role.
 */

const RoleBasedRoute = ({ children, allowedRoles, redirectTo = "/dashboard", userRole }) => {
  const auth = useAuth();

  /* Signed out — send them to the login page, never to a permission notice.
   *
   * The token is checked BEFORE the role on purpose, and that ordering is the
   * whole fix for the reported defect: logout() resets the role to "guest",
   * so a user who logged out while sitting on /admin/users used to fall
   * through to the role check below and get redirected to /unauthorized —
   * a "you do not have permission" page shown to someone whose only crime
   * was logging out. Token first means logout always lands on /login. */
  if (!auth.token) {
    return <Navigate to="/login" replace />;
  }

  // Signed in but not entitled to this route: bounce to their own workspace.
  const effectiveRole = userRole || auth.role || "guest";
  if (!allowedRoles.includes(effectiveRole)) {
    return <Navigate to={redirectTo} replace />;
  }
  return children;
};

RoleBasedRoute.propTypes = {
  children: PropTypes.node.isRequired,
  allowedRoles: PropTypes.arrayOf(PropTypes.string).isRequired,
  redirectTo: PropTypes.string,
  userRole: PropTypes.string, // Not required, defaults to 'guest'
};

export default RoleBasedRoute;
