import React, { useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import Icon from "../store/icons.jsx";
import { APP_NAME } from "../../config/constants.js";
import "../store/storeWorkspace.css";

/**
 * The one frame every signed-in page sits in: a dockable pane (left, right,
 * top or bottom) carrying the navigation, the account links and Log out, a
 * slim top bar, and the page itself. The pane replaces the old header and the
 * old tab strip, so every page and every role looks and behaves the same.
 */
const DOCKS = [
  { key: "left", label: "Left" },
  { key: "right", label: "Right" },
  { key: "top", label: "Top" },
  { key: "bottom", label: "Bottom" }
];
const DOCK_STORAGE_KEY = "storeDeskDock";

const readDock = () => {
  try {
    const saved = window.localStorage.getItem(DOCK_STORAGE_KEY);
    return DOCKS.some((entry) => entry.key === saved) ? saved : "left";
  } catch {
    return "left";
  }
};

const initialsOf = (name) =>
  String(name || "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("") || "U";

const AppShell = ({
  paneLabel = "Main navigation",
  brandSub = "",
  groups = [],
  account = [],
  onLogout,
  crumb,
  user,
  roleText,
  onBell,
  footer = null,
  page = false,
  children
}) => {
  const [dock, setDock] = useState(readDock);
  const [dockOpen, setDockOpen] = useState(false);
  const [popStyle, setPopStyle] = useState({});
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.innerWidth < 1000);
  const [collapsed, setCollapsed] = useState(() => typeof window !== "undefined" && window.innerWidth < 1180);

  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < 1000);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!dockOpen) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") setDockOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dockOpen]);

  const activeDock = narrow ? "top" : dock;
  const horizontal = activeDock === "top" || activeDock === "bottom";

  const chooseDock = (key) => {
    setDock(key);
    setDockOpen(false);
    try {
      window.localStorage.setItem(DOCK_STORAGE_KEY, key);
    } catch {
      /* the choice just will not be remembered */
    }
  };

  const toggleDockPicker = (event) => {
    if (dockOpen) {
      setDockOpen(false);
      return;
    }
    const r = event.currentTarget.getBoundingClientRect();
    const pane = event.currentTarget.closest(".sw-side")?.getBoundingClientRect() || r;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const where = w < 1000 ? "top" : dock;
    const style =
      where === "right" ? { right: w - pane.left + 8, bottom: Math.max(h - r.bottom, 8) }
      : where === "top" ? { top: pane.bottom + 8, right: Math.max(w - r.right, 8) }
      : where === "bottom" ? { bottom: h - pane.top + 8, right: Math.max(w - r.right, 8) }
      : { left: pane.right + 8, bottom: Math.max(h - r.bottom, 8) };
    setPopStyle(style);
    setDockOpen(true);
  };

  const todayText = useMemo(
    () => new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
    []
  );

  return (
    <div className={`sw dock-${activeDock}${page ? " sw-pg" : ""}`}>
      <aside className={`sw-side${collapsed && !horizontal ? " rail" : ""}`} aria-label={paneLabel}>
        <div className="sw-logo">
          <i><Icon name="box" size={17} /></i>
          <b>{APP_NAME}<small>{brandSub}</small></b>
        </div>
        <div className="sw-navs">
          {groups.map((group) => (
            <React.Fragment key={group.key}>
              <h6>{group.label}</h6>
              <nav aria-label={group.ariaLabel || group.label} className={group.iconOnlyWhenTight ? "ic" : undefined}>
                {group.items.map((item) => (
                  <button
                    type="button"
                    key={item.key}
                    title={item.label}
                    className={`sw-nv${item.active ? " on" : ""}`}
                    aria-current={item.active ? "page" : undefined}
                    onClick={item.onSelect}
                  >
                    <span className="ico"><Icon name={item.icon || "box"} /></span>
                    <span className="lb">{item.label}</span>
                    {item.badge ? <span className="n">{item.badge}</span> : null}
                  </button>
                ))}
              </nav>
            </React.Fragment>
          ))}
        </div>
        <div className="sw-acct">
          <h6>Account</h6>
          {account.map((link) => (
            <button type="button" key={link.key} title={link.label} className="sw-nv" onClick={link.onSelect}>
              <span className="ico"><Icon name={link.icon || "box"} /></span><span className="lb">{link.label}</span>
            </button>
          ))}
          <button type="button" title="Log out" className="sw-nv out" onClick={onLogout}>
            <span className="ico"><Icon name="logout" /></span><span className="lb">Log out</span>
          </button>
          <div className="sw-dockwrap">
            <button
              type="button"
              title="Move pane"
              className="sw-nv"
              aria-haspopup="true"
              aria-expanded={dockOpen}
              onClick={toggleDockPicker}
            >
              <span className="ico"><Icon name="dock" /></span><span className="lb">Move pane</span>
            </button>
            {dockOpen && (
              <div className="sw-dockpop" style={popStyle} role="group" aria-label="Dock the pane to">
                <h5>Dock the pane to</h5>
                <div className="sw-dockgrid">
                  {DOCKS.map((entry) => (
                    <button
                      type="button"
                      key={entry.key}
                      className={dock === entry.key ? "on" : ""}
                      aria-pressed={dock === entry.key}
                      onClick={() => chooseDock(entry.key)}
                    >
                      <i className={`d-${entry.key}`} aria-hidden="true" />
                      {entry.label}
                    </button>
                  ))}
                </div>
                <p>It stays put and remembers your choice on this computer.</p>
              </div>
            )}
          </div>
          <div className="sw-me" title={user || "Signed in"}>
            <span className="av" aria-hidden="true">{initialsOf(user)}</span>
            <div className="nm"><b>{user || "Signed in"}</b><span>{roleText}</span></div>
          </div>
        </div>
        {!horizontal && footer}
      </aside>
      <div className="sw-col">
        <header className="sw-top">
          {!horizontal && (
            <button
              type="button"
              className="sw-ib"
              aria-label={collapsed ? "Expand side pane" : "Collapse side pane"}
              aria-expanded={!collapsed}
              onClick={() => setCollapsed((value) => !value)}
            >
              <Icon name="menu" />
            </button>
          )}
          <span className="sw-crumb">{crumb}</span>
          <div className="sw-topr">
            <span className="sw-date"><Icon name="calendar" size={15} />{todayText}</span>
            {onBell && (
              <button type="button" className="sw-ib" aria-label="Open notifications" onClick={onBell}>
                <Icon name="bell" />
              </button>
            )}
          </div>
        </header>
        <div className={`sw-main${page ? " sw-page" : ""}`}>{children}</div>
      </div>
    </div>
  );
};

AppShell.propTypes = {
  paneLabel: PropTypes.string,
  brandSub: PropTypes.string,
  groups: PropTypes.arrayOf(
    PropTypes.shape({
      key: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      ariaLabel: PropTypes.string,
      iconOnlyWhenTight: PropTypes.bool,
      items: PropTypes.arrayOf(
        PropTypes.shape({
          key: PropTypes.string.isRequired,
          label: PropTypes.string.isRequired,
          icon: PropTypes.string,
          badge: PropTypes.number,
          active: PropTypes.bool,
          onSelect: PropTypes.func.isRequired
        })
      ).isRequired
    })
  ),
  account: PropTypes.arrayOf(
    PropTypes.shape({ key: PropTypes.string.isRequired, label: PropTypes.string.isRequired, icon: PropTypes.string, onSelect: PropTypes.func.isRequired })
  ),
  onLogout: PropTypes.func.isRequired,
  crumb: PropTypes.node,
  user: PropTypes.string,
  roleText: PropTypes.string,
  onBell: PropTypes.func,
  footer: PropTypes.node,
  page: PropTypes.bool,
  children: PropTypes.node
};

export default AppShell;
