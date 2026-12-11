/**
 * Toner stock catalogue.
 *
 * `type` and `unit` are the defaults the Add Item form fills in once an item is
 * picked, so the storekeeper does not re-classify the same cartridge every
 * time. Both stay editable on the form — this is a starting point, not a lock.
 * `type` values must come from ITEM_TYPES["Toner Stock"] and `unit` values from
 * UNIT_OPTIONS, both in src/config/constants.js.
 */
const tonerStock = [
  { id: "COM-002", name: "HP TONER 55A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-003", name: "IBM RIBBON",    category: "Toner Stock", type: "Printer Ribbon",     unit: "Piece" },
  { id: "COM-004", name: "HP TONER 12A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-005", name: "HP TONER 35A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-006", name: "HP TONER 36A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-007", name: "HP TONER 78A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-008", name: "HP TONER 83A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-009", name: "HP TONER 85A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-010", name: "HP TONER 201A", category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-011", name: "HP TONER 305A", category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-012", name: "HP TONER 410A", category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-013", name: "HP TONER 415A", category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-014", name: "HP TONER 507A", category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-015", name: "HP TONER 17A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-016", name: "HP TONER 26A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-017", name: "HP TONER 30A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-018", name: "HP TONER 44A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-019", name: "HP TONER 79A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-020", name: "HP TONER 80A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  // COM-021 was a second "HP TONER 85A", identical to COM-009 in every field
  // but the ID — the later batch re-listed a cartridge the first run already
  // had. Retired as a duplicate, so the gap below is deliberate: 85A is
  // COM-009. Please don't re-add it.
  { id: "COM-022", name: "HP TONER 88A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-023", name: "HP TONER 90A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-024", name: "HP TONER 94A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-025", name: "HP TONER 96A",  category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" },
  { id: "COM-088", name: "HP 147A TONER", category: "Toner Stock", type: "HP Toner Cartridge", unit: "Piece" }
];

export default tonerStock;
