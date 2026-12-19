import React from "react";
import PropTypes from "prop-types";
import useAutoDismiss from "../../hooks/useAutoDismiss.js";

/* Pass `onDismiss` for a transient message (success/error feedback after an
   action): it then closes itself after MESSAGE_AUTO_DISMISS_MS and shows a
   close button. Leave it off for persistent states — "Loading…", "No results",
   a failed load with a Retry — which must stay until the situation changes. */
const StateNotice = ({ children, tone = "neutral", onDismiss }) => {
  const text = typeof children === "string" ? children : React.Children.toArray(children).join("|");
  useAutoDismiss(onDismiss ? text : "", onDismiss);

  return (
    <div
      className={`state-notice state-notice--${tone}${onDismiss ? " state-notice--dismissible" : ""}`}
      role={tone === "error" ? "alert" : "status"}
      aria-live={tone === "error" ? "assertive" : "polite"}
      aria-atomic="true"
    >
      <div className="state-notice__body">{children}</div>
      {onDismiss && (
        <button type="button" className="state-notice__close" aria-label="Dismiss message" onClick={onDismiss}>
          ×
        </button>
      )}
    </div>
  );
};

StateNotice.propTypes = {
  children: PropTypes.node.isRequired,
  tone: PropTypes.oneOf(["neutral", "error", "success", "warning"]),
  onDismiss: PropTypes.func
};

export default StateNotice;
