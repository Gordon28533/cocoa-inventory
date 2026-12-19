// Pure helpers for the storekeeper workspace. Quantities only: this system
// never deals with money, so nothing here knows what anything costs.

export const UNASSIGNED_BAY = "—";

export const STATUS_TAGS = {
  out: { label: "Out of stock", tone: "bad" },
  low: { label: "Low", tone: "warn" },
  slow: { label: "Slow mover", tone: "dead" },
  ok: { label: "Healthy", tone: "ok" }
};

/** "12 days", or a plain statement that there is no history yet. */
export const coverText = (item) =>
  item.cover_days == null ? "no history yet" : `${item.cover_days} day${item.cover_days === 1 ? "" : "s"}`;

/** Bay colour: red when anything is out or about to be; amber when something is low or short of cover. */
export const bayTone = (bayItems) => {
  if (bayItems.length === 0) return "empty";
  const covers = bayItems.map((item) => item.cover_days).filter((days) => days != null);
  if (bayItems.some((item) => item.status === "out") || covers.some((days) => days < 7)) return "bad";
  if (bayItems.some((item) => item.status === "low") || covers.some((days) => days < 30)) return "warn";
  if (bayItems.every((item) => item.status === "slow")) return "empty";
  return "ok";
};

/** Items grouped by bay, bays in natural order, items with no bay last. */
export const groupByBay = (items) => {
  const groups = new Map();
  items.forEach((item) => {
    const key = item.bay || UNASSIGNED_BAY;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  });
  return [...groups.entries()]
    .sort(([a], [b]) => {
      if (a === UNASSIGNED_BAY) return 1;
      if (b === UNASSIGNED_BAY) return -1;
      return a.localeCompare(b, undefined, { numeric: true });
    })
    .map(([bay, bayItems]) => ({ bay, items: bayItems, tone: bayTone(bayItems) }));
};

/** The "needs your attention" list: worst first, then approved work waiting. */
export const buildAttention = (items, waitingCount) => {
  const rows = [];
  items.filter((item) => item.status === "out").forEach((item) =>
    rows.push({ tone: "bad", title: `${item.name} is out of stock`, detail: item.last_issued_days == null ? "Never issued from this system" : `Last issued ${item.last_issued_days} day${item.last_issued_days === 1 ? "" : "s"} ago` })
  );
  items
    .filter((item) => item.status === "low")
    .sort((a, b) => (a.cover_days ?? 1e9) - (b.cover_days ?? 1e9))
    .forEach((item) =>
      rows.push({
        tone: "warn",
        title: `${item.name} is below reorder level`,
        detail: `${item.quantity} left, reorder at ${item.reorder_level}${item.cover_days == null ? "" : ` · lasts about ${item.cover_days} days`}`
      })
    );
  if (waitingCount > 0) {
    rows.push({ tone: "info", title: `${waitingCount} requisition${waitingCount === 1 ? "" : "s"} waiting to be issued`, detail: "Approved and ready for hand-over" });
  }
  return rows;
};

/** Suggested quantity to request so the item is back to twice its reorder level. */
export const suggestedReorder = (item) => Math.max(item.reorder_level * 2 - item.quantity, 1);

/** Lines of a batch that the shelf cannot cover in full. */
export const shortLines = (batch, itemsById) =>
  batch.filter((line) => (itemsById.get(line.item_id)?.quantity ?? 0) < Number(line.quantity));

/** Short date for ledger and receipt rows. */
export const shortDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};
