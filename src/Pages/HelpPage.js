import React, { useState } from "react";
import { useAuth } from "../Context/AuthContext.js";
import useDocumentTitle from "../hooks/useDocumentTitle.js";
import { GUIDE_TITLE, defaultGuideTab, guideTabsForRole } from "./helpContent.js";

/** In-app user guide: Basics plus the signed-in user's own role only. */
const HelpPage = () => {
  const { role } = useAuth();
  const [activeKey, setActiveKey] = useState(() => defaultGuideTab(role));
  useDocumentTitle("Help");

  const tabs = guideTabsForRole(role);
  const active = tabs.find((tab) => tab.key === activeKey) || tabs[0];

  return (
    <div className="dashboard-container help-page">
      <h1 className="help-page__title">{GUIDE_TITLE}</h1>
      <div className="nav-tabs" role="tablist" aria-label="Your guide">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            id={`help-tab-${tab.key}`}
            type="button"
            role="tab"
            className={`nav-tab ${tab.key === active.key ? "active" : ""}`}
            aria-selected={tab.key === active.key}
            aria-controls="help-panel"
            onClick={() => setActiveKey(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <section id="help-panel" role="tabpanel" aria-labelledby={`help-tab-${active.key}`}>
        <p className="help-page__intro">{active.intro}</p>
        <div className="help-grid">
          {active.tasks.map((task) => (
            <article key={task.title} className="help-card">
              <h2>{task.title}</h2>
              <ol>
                {task.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
};

export default HelpPage;
