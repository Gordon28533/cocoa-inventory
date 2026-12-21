// Which manager decides at which step. Mirrors the checks in
// Backend/routes/requisitionRoutes.js (approve), which stays the real gate;
// this only decides what the screen offers, so a manager is never shown a
// button that the server would refuse.

export const MANAGER_APPROVAL_ROLES = ["account_manager", "it_manager"];

/** True when `role` is the one who decides this batch at its current step. */
export const managerCanDecide = (role, items) => {
  const first = items?.[0];
  if (!first || items.some((row) => row.is_own)) return false;
  if (!items.every((row) => row.status === first.status)) return false;
  const isHO = !!first.is_head_office;
  const isIT = !!first.is_it_item;

  if (role === "account_manager") {
    return (
      (first.status === "branch_account_approved" && !isHO) ||
      (first.status === "hod_approved" && !isIT) ||
      first.status === "it_approved"
    );
  }
  if (role === "it_manager") {
    return first.status === "hod_approved" && isIT;
  }
  return false;
};
