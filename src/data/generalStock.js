/**
 * General stock catalogue.
 *
 * `type` and `unit` are the defaults the Add Item form fills in once an item is
 * picked, so the storekeeper does not re-classify the same item every time.
 * Both stay editable on the form — this is a starting point, not a lock.
 * `type` values must come from ITEM_TYPES["General Stock"] and `unit` values
 * from UNIT_OPTIONS, both in src/config/constants.js.
 *
 * PPE is what a person wears; "Safety Equipment" is reserved for kit that is
 * not worn, so goggles, boots and jackets are PPE.
 */
const generalStock = [
  { id: "GEN-001", name: "AIR REFRESHNER",                  category: "General Stock", type: "Cleaning & Hygiene", unit: "Piece"  },
  { id: "GEN-002", name: "ALCOHOL BASE HAND SANITIZER",     category: "General Stock", type: "Cleaning & Hygiene", unit: "Bottle" },
  { id: "GEN-003", name: "DISPOSABLE PROTECTION NOSE MASK", category: "General Stock", type: "PPE",                unit: "Box"    },
  { id: "GEN-004", name: "DUSTER",                          category: "General Stock", type: "Cleaning & Hygiene", unit: "Piece"  },
  { id: "GEN-005", name: "EYE SAFETY GOGGLES",              category: "General Stock", type: "PPE",                unit: "Piece"  },
  { id: "GEN-006", name: "HAND GLOVES",                     category: "General Stock", type: "PPE",                unit: "Pair"   },
  { id: "GEN-007", name: "LIQUID SOAP",                     category: "General Stock", type: "Cleaning & Hygiene", unit: "Bottle" },
  { id: "GEN-008", name: "OVER COAT",                       category: "General Stock", type: "PPE",                unit: "Piece"  },
  { id: "GEN-009", name: "RAINCOATS",                       category: "General Stock", type: "PPE",                unit: "Piece"  },
  { id: "GEN-010", name: "REFLECTIVE JACKETS",              category: "General Stock", type: "PPE",                unit: "Piece"  },
  { id: "GEN-011", name: "SAFETY BOOTS",                    category: "General Stock", type: "PPE",                unit: "Pair"   },
  { id: "GEN-012", name: "VIRGIN T. ROLL",                  category: "General Stock", type: "Cleaning & Hygiene", unit: "Roll"   },
  { id: "GEN-013", name: "HAND TISSUE",                     category: "General Stock", type: "Cleaning & Hygiene", unit: "Pack"   },
  { id: "GEN-014", name: "REFLECTIVE OVERCOATS",            category: "General Stock", type: "PPE",                unit: "Piece"  },
  { id: "GEN-015", name: "FULL FACE MASK",                  category: "General Stock", type: "PPE",                unit: "Piece"  }
];

export default generalStock;
