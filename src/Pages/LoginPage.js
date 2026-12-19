import React, { useEffect, useLayoutEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../Context/AuthContext.js";
import useDocumentTitle from "../hooks/useDocumentTitle.js";
import useAutoDismiss from "../hooks/useAutoDismiss.js";
import { api } from "../utils/api.js";
import { APP_NAME, APP_LOGO, ORG_NAME } from "../config/constants.js";
import "../styles.css";

const LoginPage = () => {
  const [staffId, setStaffId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [helpMessage, setHelpMessage] = useState("");
  useAutoDismiss(error, () => setError(""));
  useAutoDismiss(helpMessage, () => setHelpMessage(""));
  const navigate = useNavigate();
  const { login } = useAuth();
  const subtitleId = "login-subtitle";
  const errorId = error ? "login-error" : undefined;
  const sharedDescription = [subtitleId, errorId].filter(Boolean).join(" ");

  useDocumentTitle("Sign In");

  useEffect(() => {
    const saved = localStorage.getItem("rememberedStaffId");
    if (saved) {
      setStaffId(saved);
      setRememberMe(true);
    }
  }, []);

  useLayoutEffect(() => {
    const input = document.getElementById("staffId");
    if (input) input.focus();
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      const data = await api.login({ staffId, password });

      if (data.success && data.token) {
        if (rememberMe) {
          localStorage.setItem("rememberedStaffId", staffId);
        } else {
          localStorage.removeItem("rememberedStaffId");
        }

        login({
          token: data.token,
          role: data.role,
          user: data.staffName || staffId,
          staffId: data.staffId || staffId,
          departmentId: data.department_id
        });

        navigate("/dashboard");
      }
    } catch (err) {
      setError(err.message || "Network error. Please check your connection.");
    } finally {
      setIsLoading(false);
    }
  };

  /* Was a raw window.alert(), which is the one thing on this page that looks
     like unfinished work: an OS-styled dialog with the site's hostname in the
     title, outside the page's own design. The same sentence is now shown
     inline, announced to screen readers, and dismissible by signing in. */
  const handleForgotPassword = () => {
    setHelpMessage("To reset your password, please contact the IT department.");
  };

  return (
    <div className="login-split">
      {/* Left decorative panel */}
      <div className="login-panel login-panel--left" aria-hidden="true">
        <span className="login-diamond login-diamond--1" />
        <span className="login-diamond login-diamond--2" />
        <span className="login-diamond login-diamond--3" />
        <span className="login-diamond login-diamond--4" />
        {/* The four-square SVG that sat here was stock template decoration
            standing in for a brand mark. The real mark is on the sign-in card
            where it belongs, so this panel carries one true sentence instead
            of a meaningless icon. */}
        <div className="login-panel__copy">
          <p className="login-panel__tagline">
            Stock levels, requisitions and approvals<br />
            for every CMC department.
          </p>
        </div>
      </div>

      {/* Right form panel */}
      <div className="login-panel login-panel--right">
        <div className="login-card">
          <div className="login-logo">
            <img src={APP_LOGO} alt={ORG_NAME} />
          </div>
          {/* The sign-in page is the one screen that should name the owning
              organisation in full — it is where someone decides whether they
              are at the right place before typing a credential. */}
          <p className="login-brand">{APP_NAME}</p>
          <p className="login-org">{ORG_NAME}</p>
          <h2 id={subtitleId}>Sign in</h2>

          {error && (
            <div id="login-error" className="error login-error" role="alert">
              {error}
              <button type="button" className="state-notice__close" aria-label="Dismiss message" onClick={() => setError("")}>×</button>
            </div>
          )}

          {helpMessage && (
            <div className="login-help" role="status">
              {helpMessage}
              <button type="button" className="state-notice__close" aria-label="Dismiss message" onClick={() => setHelpMessage("")}>×</button>
            </div>
          )}

          <form onSubmit={handleLogin} aria-label="Login form" aria-describedby={sharedDescription}>
            <div className="form-group">
              <label htmlFor="staffId">Employee ID</label>
              <input
                id="staffId"
                name="staffId"
                type="text"
                /* The placeholder repeated the label word for word, which is
                   wasted space and reads as a template. It now carries the
                   one thing the label cannot: what an ID looks like. */
                placeholder="e.g. CMC001"
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
                required
                disabled={isLoading}
                autoComplete="username"
                aria-invalid={Boolean(error)}
              />
            </div>

            <div className="form-group">
              {/* The Show/Hide button used to sit INSIDE this <label>, which
                  made the label describe the button as well as the input —
                  both answered to the name "Password". A label wraps only the
                  thing it names; the row is a plain container. */}
              <div className="login-password-label">
                <label htmlFor="password">Password</label>
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="login-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={isLoading}
                autoComplete="current-password"
                aria-invalid={Boolean(error)}
              />
            </div>

            <div className="login-row">
              <label className="login-remember">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  disabled={isLoading}
                />
                <span>Remember Me</span>
              </label>
              <button
                type="button"
                className="login-link"
                onClick={handleForgotPassword}
              >
                Forgot Password?
              </button>
            </div>

            <button className="login-submit" type="submit" disabled={isLoading}>
              {isLoading ? "Signing In..." : "Sign In"}
            </button>
          </form>

          <p className="login-support">Need help? Contact IT Support</p>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
