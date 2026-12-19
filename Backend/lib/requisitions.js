import crypto from "crypto";

export const READY_FOR_FULFILLMENT_STATUSES = new Set(["ho_account_approved", "account_approved"]);

function createInventoryError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export function generateUniqueCode() {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

export function buildSqlPlaceholders(values) {
  return values.map(() => "?").join(",");
}

export async function getTargetRequisitions(db, { requisitionId, batchId }) {
  if (batchId) {
    const [rows] = await db.execute(
      `SELECT id, item_id, requested_by, department, department_id, quantity, status,
              unique_code, is_it_item, is_head_office, batch_id, created_at,
              hod_approved_by, branch_account_approved_by, ho_account_approved_by,
              it_approved_by, account_approved_by, fulfilled_by, rejected_by
       FROM requisitions WHERE batch_id = ?`,
      [batchId]
    );
    return rows;
  }

  const [[requisition]] = await db.execute(
    `SELECT id, item_id, requested_by, department, department_id, quantity, status,
            unique_code, is_it_item, is_head_office, batch_id, created_at,
            hod_approved_by, branch_account_approved_by, ho_account_approved_by,
            it_approved_by, account_approved_by, fulfilled_by, rejected_by
     FROM requisitions WHERE id = ?`,
    [requisitionId]
  );
  return requisition ? [requisition] : [];
}

const ALLOWED_UPDATE_FIELDS = new Set([
  "status", "hod_approved_by", "branch_account_approved_by", "ho_account_approved_by",
  "it_approved_by", "account_approved_by", "fulfilled_by", "rejected_by"
]);

export async function updateRequisitionBatch(db, requisitions, updates) {
  for (const field of Object.keys(updates)) {
    if (!ALLOWED_UPDATE_FIELDS.has(field)) {
      throw new Error(`Disallowed update field: ${field}`);
    }
  }

  const ids = requisitions.map((r) => r.id);
  const assignments = Object.keys(updates).map((field) => `${field} = ?`).join(", ");

  await db.execute(
    `UPDATE requisitions SET ${assignments} WHERE id IN (${buildSqlPlaceholders(ids)})`,
    [...Object.values(updates), ...ids]
  );
}

/**
 * Atomically moves the requisitions to "fulfilled" only if they are still in a
 * fulfillable status. Must run inside the fulfilment transaction, before the
 * stock is deducted.
 *
 * The status check done by the route before the transaction is only a fast
 * path: two requests can both pass it. This UPDATE is the real guard. The
 * second request blocks on the row lock until the first commits, then
 * re-evaluates the WHERE clause, matches no rows, and is rejected, so stock is
 * never deducted twice.
 */
export async function claimRequisitionsForFulfillment(db, requisitions, fulfilledBy) {
  const ids = requisitions.map((r) => r.id);
  const statuses = [...READY_FOR_FULFILLMENT_STATUSES];

  const [claimed] = await db.execute(
    `UPDATE requisitions SET status = ?, fulfilled_by = ?
     WHERE id IN (${buildSqlPlaceholders(ids)}) AND status IN (${buildSqlPlaceholders(statuses)})
     RETURNING id`,
    ["fulfilled", fulfilledBy, ...ids, ...statuses]
  );

  if (!claimed || claimed.length !== ids.length) {
    throw createInventoryError(
      "ALREADY_FULFILLED",
      "This requisition was already fulfilled or is no longer ready for fulfillment"
    );
  }
}

export async function deductInventoryForRequisitions(db, requisitions, userId = null) {
  const groupedQuantities = requisitions.reduce((totals, requisition) => {
    const itemId = requisition.item_id;
    const quantity = Number(requisition.quantity) || 0;
    totals.set(itemId, (totals.get(itemId) || 0) + quantity);
    return totals;
  }, new Map());

  for (const [itemId, quantityToDeduct] of groupedQuantities.entries()) {
    // FOR UPDATE takes a row-level lock held until the enclosing transaction
    // commits. Without it, the availability check below and the decrement that
    // follows are two separate statements under READ COMMITTED, so two
    // simultaneous fulfilments of the same item could both read sufficient
    // stock and both deduct — issuing goods that are not there and driving the
    // recorded quantity negative.
    const [[inventoryItem]] = await db.execute(
      "SELECT id, quantity FROM inventory WHERE id = ? FOR UPDATE",
      [itemId]
    );

    if (!inventoryItem) {
      throw createInventoryError("INVENTORY_ITEM_NOT_FOUND", `Inventory item ${itemId} not found`);
    }

    if (Number(inventoryItem.quantity) < quantityToDeduct) {
      throw createInventoryError("INSUFFICIENT_STOCK", `Insufficient stock for item ${itemId}`);
    }

    // The WHERE clause repeats the availability condition so the statement is
    // safe on its own terms, independent of the check above. RETURNING lets us
    // confirm a row actually matched: none means the stock moved underneath us,
    // which is reported as insufficient stock rather than silently ignored.
    const [updatedRows] = await db.execute(
      `UPDATE inventory SET quantity = quantity - ?, updated_at = NOW()
       WHERE id = ? AND quantity >= ?
       RETURNING id`,
      [quantityToDeduct, itemId, quantityToDeduct]
    );

    if (!updatedRows || updatedRows.length === 0) {
      throw createInventoryError("INSUFFICIENT_STOCK", `Insufficient stock for item ${itemId}`);
    }

    // Ledger entry for the storekeeper's bin card and usage statistics. It runs
    // inside the fulfilment transaction, so it is written if and only if the
    // stock was actually deducted. balance_after is read back in the same
    // transaction (the row is still locked), so it is exact.
    const forItem = requisitions.filter((requisition) => requisition.item_id === itemId);
    const departments = [...new Set(forItem.map((requisition) => requisition.department).filter(Boolean))];
    await db.execute(
      `INSERT INTO stock_movements (item_id, kind, qty_delta, balance_after, ref, note, user_id)
       VALUES (?, 'issue', ?, (SELECT quantity FROM inventory WHERE id = ?), ?, ?, ?)`,
      [
        itemId,
        -quantityToDeduct,
        itemId,
        String(forItem[0].batch_id || forItem[0].id).slice(0, 64),
        departments.join(", ").slice(0, 200) || null,
        userId
      ]
    );
  }
}

export function isReadyForFulfillment(status) {
  return READY_FOR_FULFILLMENT_STATUSES.has(status);
}

export function validateReceiverId(receiverId) {
  if (receiverId && receiverId.trim() === "") {
    return "Receiver Staff ID is required";
  }
  return null;
}

export function hasMixedStatuses(requisitions) {
  return new Set(requisitions.map((r) => r.status)).size > 1;
}

/**
 * Runs `operation` inside a DB transaction.
 * Works with both mysql2 Pool (getConnection) and single Connection objects (used in tests).
 * The operation receives the connection/db to use for its queries.
 */
export async function withTransaction(db, operation) {
  // Pool path: acquire a dedicated connection so BEGIN/COMMIT/ROLLBACK are scoped to it
  if (typeof db.getConnection === "function") {
    const conn = await db.getConnection();
    await conn.beginTransaction();
    try {
      const result = await operation(conn);
      await conn.commit();
      return result;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  // Single-connection path (test mock / legacy)
  if (typeof db.beginTransaction === "function") {
    await db.beginTransaction();
    try {
      const result = await operation(db);
      await db.commit();
      return result;
    } catch (error) {
      await db.rollback();
      throw error;
    }
  }

  // Fallback: no transaction support (shouldn't happen in production)
  return operation(db);
}

export function getInventoryDeductionErrorMessage(error) {
  if (!error?.code) return null;
  if (error.code === "INVENTORY_ITEM_NOT_FOUND") return error.message;
  if (error.code === "INSUFFICIENT_STOCK") return error.message;
  if (error.code === "ALREADY_FULFILLED") return error.message;
  return null;
}
