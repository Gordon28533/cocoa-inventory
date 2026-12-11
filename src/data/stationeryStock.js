/**
 * Stationery stock catalogue.
 *
 * `type` and `unit` are the defaults the Add Item form fills in once an item is
 * picked, so the storekeeper does not re-classify the same item every time.
 * Both stay editable on the form — this is a starting point, not a lock.
 * `type` values must come from ITEM_TYPES["Stationery Stock"] and `unit` values
 * from UNIT_OPTIONS, both in src/config/constants.js.
 *
 * The distinction worth keeping: a "Record Book" is bound and written into over
 * time and is issued as a Book; an "Office Form" is a printed form issued as a
 * Pad. Both were previously indistinguishable.
 */
const stationeryStock = [
  { id: "STA-002", name: "LETTER RECEIVED BOOK",                 category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-003", name: "FOOLSCAP NOTE BOOK",                   category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-004", name: "FREIGHT BOOKING BOOK",                 category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-005", name: "VEHICLE HISTORY BOOK",                 category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-006", name: "APPLICATION FOR COLLECTION",           category: "Stationery Stock", type: "Office Form",           unit: "Pad"    },
  { id: "STA-007", name: "PEN BLUE",                             category: "Stationery Stock", type: "Writing Instrument",    unit: "Piece"  },
  { id: "STA-008", name: "PEN BLACK",                            category: "Stationery Stock", type: "Writing Instrument",    unit: "Piece"  },
  { id: "STA-010", name: "PEN RED",                              category: "Stationery Stock", type: "Writing Instrument",    unit: "Piece"  },
  { id: "STA-011", name: "BAG ENVELOPES L/S",                    category: "Stationery Stock", type: "Envelope",              unit: "Pack"   },
  { id: "STA-012", name: "BAG ENVELOPES Q/S",                    category: "Stationery Stock", type: "Envelope",              unit: "Pack"   },
  { id: "STA-014", name: "STAPLE PINS",                          category: "Stationery Stock", type: "Stapler & Fasteners",   unit: "Box"    },
  { id: "STA-015", name: "PENCIL ERASERS",                       category: "Stationery Stock", type: "Writing Instrument",    unit: "Piece"  },
  { id: "STA-016", name: "OFFICE PINS",                          category: "Stationery Stock", type: "Stapler & Fasteners",   unit: "Box"    },
  { id: "STA-018", name: "ATTENDANCE BOOK",                      category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-019", name: "PLASTIC RULER",                        category: "Stationery Stock", type: "Other",                 unit: "Piece"  },
  { id: "STA-020", name: "FIELD NOTE BOOK",                      category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-021", name: "INTERNAL WAYBILL",                     category: "Stationery Stock", type: "Office Form",           unit: "Pad"    },
  { id: "STA-022", name: "PAPER CLIP L/S",                       category: "Stationery Stock", type: "Stapler & Fasteners",   unit: "Box"    },
  { id: "STA-024", name: "GIANT STAPLER",                        category: "Stationery Stock", type: "Stapler & Fasteners",   unit: "Piece"  },
  { id: "STA-025", name: "CELLOTAPES",                           category: "Stationery Stock", type: "Adhesive & Tape",       unit: "Roll"   },
  { id: "STA-026", name: "HB PENCIL",                            category: "Stationery Stock", type: "Writing Instrument",    unit: "Piece"  },
  { id: "STA-027", name: "GIANT PERFORATOR",                     category: "Stationery Stock", type: "Office Equipment",      unit: "Piece"  },
  { id: "STA-028", name: "GIANT STAPLE PINS",                    category: "Stationery Stock", type: "Stapler & Fasteners",   unit: "Box"    },
  { id: "STA-029", name: "COCOA TAKING OVER RECEIPT BOOKS",      category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-030", name: "ENDORSING INK",                        category: "Stationery Stock", type: "Rubber Stamp Supplies", unit: "Bottle" },
  { id: "STA-031", name: "CORRECTION FLUID",                     category: "Stationery Stock", type: "Writing Instrument",    unit: "Bottle" },
  { id: "STA-032", name: "STAMP PAD",                            category: "Stationery Stock", type: "Rubber Stamp Supplies", unit: "Piece"  },
  { id: "STA-034", name: "STAPLE MACHINE L/S",                   category: "Stationery Stock", type: "Stapler & Fasteners",   unit: "Piece"  },
  { id: "STA-035", name: "PERFORATOR L/S",                       category: "Stationery Stock", type: "Office Equipment",      unit: "Piece"  },
  { id: "STA-036", name: "PAYMENT VOUCHER",                      category: "Stationery Stock", type: "Office Form",           unit: "Pad"    },
  { id: "STA-039", name: "WEIGHING BRIDGE PAD",                  category: "Stationery Stock", type: "Office Form",           unit: "Pad"    },
  { id: "STA-040", name: "A4 PHOTOCOPIER PAPER",                 category: "Stationery Stock", type: "Paper & Pads",          unit: "Ream"   },
  { id: "STA-045", name: "WHITE ENVELOPES",                      category: "Stationery Stock", type: "Envelope",              unit: "Pack"   },
  { id: "STA-046", name: "FLAT FILE",                            category: "Stationery Stock", type: "File & Folder",         unit: "Piece"  },
  { id: "STA-047", name: "COCOA DELIVERY NOTE",                  category: "Stationery Stock", type: "Office Form",           unit: "Pad"    },
  { id: "STA-048", name: "STORE REQUISITION & ISSUE VOUCHER",    category: "Stationery Stock", type: "Office Form",           unit: "Pad"    },
  { id: "STA-049", name: "GOODS RECEIVED NOTE",                  category: "Stationery Stock", type: "Office Form",           unit: "Pad"    },
  { id: "STA-050", name: "ARCH FILES",                           category: "Stationery Stock", type: "File & Folder",         unit: "Piece"  },
  { id: "STA-054", name: "FUEL REQUISITION BOOK",                category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-055", name: "WAYBILL BOOKS",                        category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-056", name: "CARBON PAPER F/S",                     category: "Stationery Stock", type: "Paper & Pads",          unit: "Pack"   },
  { id: "STA-057", name: "C.M.C. RECEIPT BOOKS",                 category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-058", name: "TRIP RECORD BOOK",                     category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-059", name: "WHITE CHALK",                          category: "Stationery Stock", type: "Writing Instrument",    unit: "Box"    },
  { id: "STA-060", name: "SALES INVOICE",                        category: "Stationery Stock", type: "Office Form",           unit: "Pad"    },
  { id: "STA-061", name: "INTERWARE HOUSE TRANSFER REC. BOOKS",  category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-062", name: "EXPORT TALLIES BOOKS",                 category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-063", name: "LETTER DESPATCH BOOKS",                category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-064", name: "REQUEST FOR MAINTENANCE BOOK",         category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-066", name: "MEMO PADS",                            category: "Stationery Stock", type: "Paper & Pads",          unit: "Pad"    },
  { id: "STA-068", name: "CALCULATOR",                           category: "Stationery Stock", type: "Office Equipment",      unit: "Piece"  },
  { id: "STA-083", name: "PIN REMOVER",                          category: "Stationery Stock", type: "Stapler & Fasteners",   unit: "Piece"  },
  { id: "STA-087", name: "OCCURRENCE BOOK",                      category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-092", name: "DUPLICATE BOOKS",                      category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-095", name: "MESSENGER RECEIPT BOOK",               category: "Stationery Stock", type: "Record Book",           unit: "Book"   },
  { id: "STA-097", name: "HOSPITAL CARD",                        category: "Stationery Stock", type: "Office Form",           unit: "Pack"   },
  { id: "STA-098", name: "COLOURED A4 PAPERS",                   category: "Stationery Stock", type: "Paper & Pads",          unit: "Ream"   },
  { id: "STA-100", name: "MARKERS",                              category: "Stationery Stock", type: "Writing Instrument",    unit: "Piece"  },
  { id: "STA-101", name: "HIGHLIGHTERS",                         category: "Stationery Stock", type: "Writing Instrument",    unit: "Piece"  }
];

export default stationeryStock;
