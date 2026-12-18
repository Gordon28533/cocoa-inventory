/**
 * constants.js — frontend application constants.
 *
 * All hardcoded values that belong to business logic (role lists, page sizes,
 * display names, thresholds) live here. Import from this file instead of
 * duplicating literals across components.
 *
 * Architecture layer: Config (L-0) — no imports from other app modules.
 */

// ── Application ───────────────────────────────────────────────────────────────

/** Product name shown in browser tab titles and the app header.
 *
 *  Was "Enterprise Inventory System" — scaffolding, not a decision. The repo
 *  is cocoa-inventory, the departments are CMC's, and a copy of the company
 *  logo had been sitting unused in public/ since July 2025 while a generic
 *  placeholder SVG added in June 2026 took its place on screen. This is one
 *  company's internal system, so it carries that company's name and seal.
 *
 *  Changing it here changes it everywhere (useDocumentTitle imports this one
 *  definition), so renaming the system is a one-line edit. */
export const APP_NAME = "CMC Inventory";

/** Full legal entity, for the places that should state who this belongs to
 *  rather than just what it is — the sign-in page and printed documents. */
export const ORG_NAME = "Cocoa Marketing Company (Ghana) Ltd";

/** The company seal. Kept as a constant so there is one path to change if CMC
 *  ever reissues its mark.
 *
 *  Supplied as a 1080px JPEG on a white ground. Processed to a 128px PNG with
 *  the area OUTSIDE the brown ring made transparent — safe to flood-fill
 *  because that ring is a closed curve, so the white cocoa beans inside it are
 *  untouched. Trimmed to the artwork, squared, and quantised: 171 KB to 7 KB,
 *  which matters on the connections this is actually used over. */
export const APP_LOGO = "/cmc-logo.png";

// ── User roles ────────────────────────────────────────────────────────────────
// Each entry has a machine-readable `value` (matches the backend role string)
// and a human-readable `label` for display in selects and badges.

export const USER_ROLE_OPTIONS = [
  { value: "admin",           label: "Admin" },
  { value: "user",            label: "Staff" },
  { value: "stores",          label: "Stores Staff" },
  { value: "account",         label: "Branch Account" },
  { value: "hod",             label: "Head of Department (HOD)" },
  { value: "deputy_hod",      label: "Deputy HOD" },
  { value: "account_manager", label: "Account Manager" },
  { value: "it_manager",      label: "IT Manager" },
];

/** Flat array of valid role strings — for validation and role-based checks. */
export const USER_ROLES = USER_ROLE_OPTIONS.map((r) => r.value);

/** Roles that have access to the admin panel. */
export const ADMIN_ROLES = ["admin"];

/** Roles allowed to see the inventory list and stock levels. Must match
 *  INVENTORY_VIEW_ROLES in Backend/lib/roles.js, which is what actually
 *  enforces it — everyone else requests items by name and is only told
 *  whether the item is available. */
export const INVENTORY_VIEW_ROLES = ["stores", "admin", "it_manager"];

// ── Pagination ────────────────────────────────────────────────────────────────

export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];
export const DEFAULT_PAGE_SIZE = 25;

// ── Inventory ─────────────────────────────────────────────────────────────────

/** Default reorder-level applied to new inventory items. */
export const DEFAULT_REORDER_LEVEL = 10;

/**
 * Units of issue, set on the ITEM when it is added to stock. The requisition
 * form reads the chosen item's unit rather than asking the requester, so this
 * list is the single place a unit is picked.
 */
export const UNIT_OPTIONS = [
  "Piece",
  "Box",
  "Pack",
  "Ream",
  "Carton",
  "Set",
  "Bottle",
  "Roll",
  "Pair",
  // Most of the stationery catalogue is bound record books and printed form
  // pads. Issuing those "per piece" loses the distinction the storekeeper
  // actually counts in, so both are first-class units.
  "Book",
  "Pad",
];

/**
 * Toner and cartridge colours. A cartridge is identified by the printer it
 * fits plus its colour — without both, two "HP Toner Cartridge" rows are
 * indistinguishable and a requester cannot ask for the right one.
 */
export const TONER_COLOURS = [
  "Black",
  "Cyan",
  "Magenta",
  "Yellow",
  "Tri-colour",
];

/** Categories for which printer model and colour are collected. */
export const PRINTER_CATEGORIES = ["Toner Stock"];

/**
 * Item type options available in the Type dropdown, keyed by category name.
 * Each entry is an ordered array of strings shown in the <select>.
 * The empty-string sentinel ("") is added automatically by the form.
 */
export const ITEM_TYPES = {
  "Toner Stock": [
    "HP Toner Cartridge",
    "Printer Ribbon",
    "Inkjet Cartridge",
    "Other",
  ],
  "Stationery Stock": [
    "Record Book",
    "Writing Instrument",
    "Paper & Pads",
    "Envelope",
    "File & Folder",
    "Stapler & Fasteners",
    "Office Equipment",
    "Office Form",
    "Rubber Stamp Supplies",
    "Adhesive & Tape",
    "Other",
  ],
  "General Stock": [
    "PPE",
    "Cleaning & Hygiene",
    "Safety Equipment",
    "Other",
  ],
};

// ── User feedback ─────────────────────────────────────────────────────────────

/** How long a toast / banner / success or error alert stays on screen before it
 *  dismisses itself. Every transient message goes through useAutoDismiss, so
 *  changing this changes them all. */
export const MESSAGE_AUTO_DISMISS_MS = 4000;
