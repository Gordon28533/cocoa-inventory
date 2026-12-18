import { useEffect, useRef } from "react";
import { MESSAGE_AUTO_DISMISS_MS } from "../config/constants.js";

/**
 * The one shared mechanism for transient user messages (toasts, banners,
 * success and error alerts): once `message` is non-empty, call `onDismiss`
 * after `ms`. A new message restarts the countdown; unmounting cancels it.
 *
 * `onDismiss` is read through a ref so callers can pass an inline arrow
 * without restarting the timer on every render.
 */
const useAutoDismiss = (message, onDismiss, ms = MESSAGE_AUTO_DISMISS_MS) => {
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    if (!message || !dismissRef.current) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => dismissRef.current?.(), ms);
    return () => window.clearTimeout(timeoutId);
  }, [message, ms]);
};

export default useAutoDismiss;
