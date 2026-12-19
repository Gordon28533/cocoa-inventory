import React from "react";
import PropTypes from "prop-types";
import { STATUS_TAGS } from "./storeLogic.js";

export const Tag = ({ tone, children }) => <span className={`sw-tag ${tone}`}>{children}</span>;

Tag.propTypes = { tone: PropTypes.string.isRequired, children: PropTypes.node.isRequired };

export const StatusTag = ({ status }) => {
  const meta = STATUS_TAGS[status] || STATUS_TAGS.ok;
  return <Tag tone={meta.tone}>{meta.label}</Tag>;
};

StatusTag.propTypes = { status: PropTypes.string.isRequired };

/** Paired in/out bars, drawn from real totals. */
export const FlowChart = ({ data, labels }) => {
  const max = Math.max(1, ...data.flatMap((d) => [d.in, d.out]));
  const step = 420 / Math.max(data.length, 1);
  const barWidth = Math.min(26, step / 2 - 3);
  const bar = (value) => (value / max) * 100;
  return (
    <div className="sw-chart">
      <svg viewBox="0 0 420 130" preserveAspectRatio="none" role="img" aria-label="Goods received and issued">
        {data.map((d, index) => (
          <g key={d.key}>
            <rect x={index * step + 4} y={110 - bar(d.in)} width={barWidth} height={bar(d.in)} fill="#1d4ed8" rx="2" />
            <rect x={index * step + 4 + barWidth + 2} y={110 - bar(d.out)} width={barWidth} height={bar(d.out)} fill="#f59e0b" rx="2" />
          </g>
        ))}
        <line x1="0" y1="110" x2="420" y2="110" stroke="#dde4ee" />
      </svg>
      <div className="sw-legend" style={{ marginTop: 4, justifyContent: "space-between" }}>
        <span>
          <i style={{ background: "#1d4ed8" }} />Received &nbsp; <i style={{ background: "#f59e0b" }} />Issued
        </span>
        <span>{labels}</span>
      </div>
    </div>
  );
};

FlowChart.propTypes = {
  data: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string, in: PropTypes.number, out: PropTypes.number })).isRequired,
  labels: PropTypes.string.isRequired
};

/** Ranked horizontal bars. */
export const Rank = ({ rows }) => {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="sw-rank">
      {rows.map((r) => (
        <React.Fragment key={r.label}>
          <span className="nm">{r.label}</span>
          <b>{r.value}</b>
          <div className="tr"><i style={{ width: `${(r.value / max) * 100}%` }} /></div>
        </React.Fragment>
      ))}
    </div>
  );
};

Rank.propTypes = { rows: PropTypes.arrayOf(PropTypes.shape({ label: PropTypes.string, value: PropTypes.number })).isRequired };
