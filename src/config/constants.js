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
 *  is cocoa-inventory, the departments are CMC's, public/cmc_logo1.jpg has sat
 *  there since July 2025, and the generic SVG that displaced it was added in
 *  June 2026. This is one company's internal system, so it carries that
 *  company's name.
 *
 *  Changing it here changes it everywhere (useDocumentTitle imports this one
 *  definition), so renaming the system is a one-line edit. */
export const APP_NAME = "CMC Inventory";

/** Full legal entity, for the places that should state who this belongs to
 *  rather than just what it is — the sign-in page and printed documents. */
export const ORG_NAME = "Cocoa Marketing Company (Ghana) Ltd";

/** The real mark. Kept as a constant so there is one path to change if the
 *  company ever reissues its logo. */
export const APP_LOGO = "/cmc_logo1.jpg";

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
