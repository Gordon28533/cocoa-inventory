export const USER_ROLES = [
  "hod",
  "deputy_hod",
  "stores",
  "user",
  "admin",
  "account",
  "account_manager",
  "it_manager"
];

export const DEPARTMENT_APPROVER_ROLES = new Set(["account", "hod", "deputy_hod"]);
export const INVENTORY_MANAGER_ROLES = new Set(["stores", "admin"]);
/** Roles that may read the stock list: the managers, plus the IT manager, who
 *  already receives stock alerts for IT items. Department roles are excluded. */
export const INVENTORY_VIEW_ROLES = new Set(["stores", "admin", "it_manager"]);

/** H-7: Single source of truth for the Head Office department name.
 *  The approval workflow uses the `is_head_office` boolean on requisitions
 *  (populated at creation time from the departments table), so renaming
 *  this department in the DB does not silently break the workflow. */
export const HEAD_OFFICE_DEPARTMENT_NAME = "Head Office";

export function canManageInventory(user) {
  return !!user && INVENTORY_MANAGER_ROLES.has(user.role);
}

/** Only stores, admin and the IT manager may see the inventory list and stock levels.
 *  Every other role is on the requesting side: they ask for an item by name
 *  and are told whether it can be supplied, but never see what is on the
 *  shelf or how much of it. Enforced here, not just hidden in the UI. */
export function canViewInventory(user) {
  return !!user && INVENTORY_VIEW_ROLES.has(user.role);
}
