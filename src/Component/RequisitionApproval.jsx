import React, { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../Context/AuthContext.js";
import ConfirmDialog from "./ui/ConfirmDialog.jsx";
import StateNotice from "./ui/StateNotice.jsx";
import StatusBadge from "./ui/StatusBadge.jsx";
import { api } from "../utils/api.js";
import { getBatchStatusMeta } from "../utils/requisitionStatus.js";
import { getStatusLabel } from "../utils/statusLabels.js";
import { formatDateTime as formatDate } from "../utils/formatDate.js";
import { MANAGER_APPROVAL_ROLES, managerCanDecide } from "../utils/approvalSteps.js";

// ─── helpers ─────────────────────────────────────────────────────────────────
/* Shared formatter — see utils/formatDate.js. */

const groupByBatch = (requisitions) => {
  const map = new Map();
  for (const row of requisitions) {
    const key = row.batch_id || `no-batch-${row.id}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  }
  return [...map.entries()].map(([batchId, items]) => ({ batchId, items }));
};

/** Rolls the visible requisitions up to one line per item: how much of it was
 *  asked for in total, across how many requests, and by whom. Only requested
 *  quantities appear here, never stock levels. */
export const summariseByItem = (batches) => {
  const map = new Map();
  for (const { items } of batches) {
    for (const row of items) {
      const key = row.item_id ?? row.item_name ?? row.name ?? row.id;
      if (!map.has(key)) {
        map.set(key, {
          key,
          name: row.item_name ?? row.name ?? row.item_id ?? row.id,
          code: row.item_name && row.item_id ? row.item_id : "",
          unit: row.item_unit || "",
          total: 0,
          batches: new Set(),
          requesters: new Set(),
          latest: row.created_at,
        });
      }
      const entry = map.get(key);
      entry.total += Number(row.quantity) || 0;
      entry.batches.add(row.batch_id || `no-batch-${row.id}`);
      if (row.requested_by_name || row.requested_by_staff_id) {
        entry.requesters.add(row.requested_by_name || row.requested_by_staff_id);
      }
      if (row.created_at && (!entry.latest || new Date(row.created_at) > new Date(entry.latest))) {
        entry.latest = row.created_at;
      }
    }
  }
  return [...map.values()]
    .map((e) => ({ ...e, requests: e.batches.size, requesters: [...e.requesters] }))
    .sort((a, b) => b.total - a.total || String(a.name).localeCompare(String(b.name)));
};

/** The requester's name, falling back through what the row actually carries. */
export const requesterLabel = (item) => {
  const name = item?.requested_by_name;
  const staffId = item?.requested_by_staff_id;
  if (name && staffId) return `${name} (${staffId})`;
  if (name) return name;
  if (staffId) return staffId;
  // Pre-join rows, or a requester since removed: requested_by holds the raw id.
  return item?.requested_by ? `User ${item.requested_by}` : "Unknown requester";
};

// A CSV cell containing a comma would otherwise split into two columns, which
// matters now that item and requester names are free text.
const csvCell = (value) => {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const exportBatchCSV = (batches) => {
  const rows = [["Batch ID", "Item", "Qty", "Requested By", "Staff ID", "Dept", "Status", "Submitted"]];
  for (const { batchId, items } of batches) {
    for (const item of items) {
      rows.push([
        batchId,
        item.item_name ?? item.name ?? item.item_id ?? item.id,
        item.quantity,
        item.requested_by_name ?? "",
        item.requested_by_staff_id ?? "",
        item.department_name ?? item.department ?? item.department_id,
        getStatusLabel(item.status),
        formatDate(item.created_at),
      ]);
    }
  }
  const csv = rows.map((r) => r.map(csvCell).join(",")).join("\n");
  const a = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })),
    download: `requisitions-${Date.now()}.csv`,
  });
  a.click();
  URL.revokeObjectURL(a.href);
};

// ─── component ────────────────────────────────────────────────────────────────
const RequisitionApproval = () => {
  const { role } = useAuth();

  const [batches, setBatches] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState({ msg: "", tone: "success" });

  // approve state
  const [approvingBatchId, setApprovingBatchId] = useState(null);
  const [isApproving, setIsApproving] = useState(false);

  // reject state
  const [rejectingBatchId, setRejectingBatchId] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [isRejecting, setIsRejecting] = useState(false);
  const rejectTextareaRef = useRef(null);

  // search / filter
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [view, setView] = useState("batches");
  // Managers decide at one step of the chain, so they open on just the
  // requisitions waiting for them and can switch to see everything.
  const isManager = MANAGER_APPROVAL_ROLES.includes(role);
  const [waitingOnly, setWaitingOnly] = useState(true);

  // ── fetch ─────────────────────────────────────────────────────────────
  const loadRequisitions = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const data = await api.getRequisitions();
      const all = Array.isArray(data) ? data : (data?.requisitions ?? []);
      setBatches(groupByBatch(all));
    } catch (err) {
      setError(err.message || "Failed to load requisitions.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { loadRequisitions(); }, [loadRequisitions]);

  // focus reject textarea when panel opens
  useEffect(() => {
    if (rejectingBatchId) rejectTextareaRef.current?.focus();
  }, [rejectingBatchId]);

  // ── notice helper ─────────────────────────────────────────────────────
  const showNotice = (msg, tone = "success") => {
    setNotice({ msg, tone });
  };

  // ── approve ───────────────────────────────────────────────────────────
  const handleApproveConfirm = async () => {
    if (!approvingBatchId) return;
    setIsApproving(true);
    try {
      await api.approveRequisition(0, { batch_id: approvingBatchId });
      showNotice(`Batch approved.`);
      await loadRequisitions();
    } catch (err) {
      showNotice(err.message || "Approval failed.", "error");
    } finally {
      setIsApproving(false);
      setApprovingBatchId(null);
    }
  };

  // ── reject ────────────────────────────────────────────────────────────
  const openRejectPanel = (batchId) => {
    setRejectingBatchId(batchId);
    setRejectReason("");
  };

  const closeRejectPanel = () => {
    setRejectingBatchId(null);
    setRejectReason("");
  };

  const handleRejectSubmit = async (batchId) => {
    if (!rejectReason.trim()) {
      showNotice("Please provide a reason for rejection.", "error");
      rejectTextareaRef.current?.focus();
      return;
    }
    setIsRejecting(true);
    try {
      await api.rejectRequisition(0, { batch_id: batchId, reason: rejectReason.trim() });
      showNotice(`Batch rejected.`);
      closeRejectPanel();
      await loadRequisitions();
    } catch (err) {
      showNotice(err.message || "Rejection failed.", "error");
    } finally {
      setIsRejecting(false);
    }
  };

  // ── filtering ─────────────────────────────────────────────────────────
  const waitingCount = isManager
    ? batches.filter(({ items }) => managerCanDecide(role, items)).length
    : 0;

  const visibleBatches = batches.filter(({ batchId, items }) => {
    if (isManager && waitingOnly && !managerCanDecide(role, items)) return false;
    const meta = getBatchStatusMeta(items);
    if (statusFilter && meta.label.toLowerCase() !== statusFilter.toLowerCase()) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        batchId.toString().toLowerCase().includes(q) ||
        items.some(
          (i) =>
            (i.item_name ?? i.name ?? "").toLowerCase().includes(q) ||
            (i.department_name ?? i.department ?? "").toLowerCase().includes(q) ||
            // An approver looking for "whose request was that?" searches by
            // person at least as often as by item.
            (i.requested_by_name ?? "").toLowerCase().includes(q) ||
            (i.requested_by_staff_id ?? "").toLowerCase().includes(q)
        )
      );
    }
    return true;
  });

  const itemSummary = summariseByItem(visibleBatches);

  const uniqueStatuses = [...new Set(batches.map(({ items }) => getBatchStatusMeta(items).label))].sort();

  // ── render ────────────────────────────────────────────────────────────
  if (isLoading) return <StateNotice>Loading requisitions…</StateNotice>;
  if (error) return (
    <StateNotice tone="error">
      {error}{" "}
      <button className="btn btn-secondary btn-sm" onClick={loadRequisitions}>Retry</button>
    </StateNotice>
  );

  return (
    <div className="approval-shell">

      {/* ── Global notice ──────────────────────────────────────────────── */}
      {notice.msg && (
        <StateNotice tone={notice.tone} onDismiss={() => setNotice({ msg: "", tone: "success" })}>{notice.msg}</StateNotice>
      )}

      {/* ── Controls ───────────────────────────────────────────────────── */}
      <div className="approval-controls">
        <input
          type="text"
          placeholder="Search batch ID, item, department…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="approval-search"
          aria-label="Search requisitions"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="approval-status-filter"
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          {uniqueStatuses.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => exportBatchCSV(visibleBatches)}
          disabled={visibleBatches.length === 0}
        >
          Export CSV
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={loadRequisitions}>
          Refresh
        </button>
      </div>

      {isManager && (
        <div className="approval-views" role="tablist" aria-label="Which requisitions">
          {[[true, `Waiting for me (${waitingCount})`], [false, "All requisitions"]].map(([flag, label]) => (
            <button
              key={String(flag)}
              type="button"
              role="tab"
              aria-selected={waitingOnly === flag}
              className={`approval-views__tab${waitingOnly === flag ? " is-active" : ""}`}
              onClick={() => setWaitingOnly(flag)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="approval-views" role="tablist" aria-label="Requisition view">
        {[["batches", "By requisition"], ["items", "By item"]].map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={view === key}
            className={`approval-views__tab${view === key ? " is-active" : ""}`}
            onClick={() => setView(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ── Batch cards ────────────────────────────────────────────────── */}
      {visibleBatches.length === 0 ? (
        <StateNotice>
          {isManager && waitingOnly && !search && !statusFilter
            ? "Nothing is waiting for your decision."
            : "No requisitions match your filters."}
        </StateNotice>
      ) : view === "items" ? (
        <div className="approval-card approval-items">
          <div className="approval-card__table-wrap">
            <table className="approval-card__table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Total requested</th>
                  <th>Requests</th>
                  <th>Requested by</th>
                  <th>Latest</th>
                </tr>
              </thead>
              <tbody>
                {itemSummary.map((row) => (
                  <tr key={row.key}>
                    <td>
                      {row.name}
                      {row.code ? <span className="approval-card__item-code"> {row.code}</span> : null}
                    </td>
                    <td>{row.total}{row.unit ? ` ${row.unit}` : ""}</td>
                    <td>{row.requests}</td>
                    <td>{row.requesters.join(", ") || "—"}</td>
                    <td className="approval-card__date">{formatDate(row.latest)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <ul className="approval-list" role="list">
          {visibleBatches.map(({ batchId, items }) => {
            const meta = getBatchStatusMeta(items);
            const firstItem = items[0];
            const isRejectOpen = rejectingBatchId === batchId;
            const canAct = isManager
              ? managerCanDecide(role, items)
              : meta.label !== "Fulfilled" && meta.label !== "Rejected";

            return (
              <li key={batchId} className="approval-card">

                {/* ── Card header ───────────────────────────────────── */}
                <div className="approval-card__header">
                  <div className="approval-card__meta">
                    <span className="approval-card__batch-id" title={batchId}>
                      Ref: …{batchId.toString().slice(-6).toUpperCase()}
                    </span>
                    <StatusBadge variant={meta.variant} color={meta.color}>
                      {meta.label}
                    </StatusBadge>
                  </div>
                  <div className="approval-card__info">
                    <span className="approval-card__requester" title="Requested by">
                      {requesterLabel(firstItem)}
                    </span>
                    <span>{firstItem?.department_name ?? firstItem?.department ?? `Dept ${firstItem?.department_id}`}</span>
                    <span className="approval-card__date">{formatDate(firstItem?.created_at)}</span>
                  </div>
                </div>

                {/* ── Items table ───────────────────────────────────── */}
                <div className="approval-card__table-wrap">
                  <table className="approval-card__table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Qty</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr key={item.id}>
                          <td>
                            {item.item_name ?? item.name ?? item.item_id ?? item.id}
                            {item.item_name && item.item_id ? (
                              <span className="approval-card__item-code"> {item.item_id}</span>
                            ) : null}
                          </td>
                          <td>
                            {item.quantity}
                            {item.item_unit ? ` ${item.item_unit}` : ""}
                          </td>
                          <td>
                            <span className={`status-chip status-chip--${item.status}`}>
                              {getStatusLabel(item.status)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* ── Action footer ──────────────────────────────────── */}
                {canAct && (
                  <div className="approval-card__footer">
                    {/* Approve */}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setApprovingBatchId(batchId)}
                    >
                      Approve Batch
                    </button>

                    {/* Reject toggle / panel */}
                    {!isRejectOpen ? (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => openRejectPanel(batchId)}
                      >
                        Reject
                      </button>
                    ) : (
                      <div className="approval-reject-panel" role="region" aria-label="Reject batch">
                        <label
                          htmlFor={`reject-reason-${batchId}`}
                          className="approval-reject-panel__label"
                        >
                          Reason for rejection <span aria-hidden="true">*</span>
                        </label>
                        <textarea
                          id={`reject-reason-${batchId}`}
                          ref={rejectTextareaRef}
                          rows={3}
                          placeholder="Explain why this requisition is being rejected…"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          className="approval-reject-panel__textarea"
                          disabled={isRejecting}
                        />
                        <div className="approval-reject-panel__actions">
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleRejectSubmit(batchId)}
                            disabled={isRejecting || !rejectReason.trim()}
                          >
                            {isRejecting ? "Rejecting…" : "Confirm Reject"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={closeRejectPanel}
                            disabled={isRejecting}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* ── Approve confirm dialog ─────────────────────────────────────── */}
      {approvingBatchId && (
        <ConfirmDialog
          title="Approve Batch"
          message={`Approve this batch? This will advance all items to the next stage.`}
          confirmLabel="Approve"
          isLoading={isApproving}
          onConfirm={handleApproveConfirm}
          onCancel={() => setApprovingBatchId(null)}
        />
      )}
    </div>
  );
};

export default RequisitionApproval;
