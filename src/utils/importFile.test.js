import { buildRows, buildTemplateCsv, guessMapping, missingRequiredFields, parseCsv } from "./importFile.js";

describe("importFile helpers", () => {
  it("parses CSV with quotes, commas, CRLF and a BOM", () => {
    const text = '\uFEFFCode,Name\r\nA-1,"Pen, blue"\r\nA-2,"He said ""hi"""\r\n';
    expect(parseCsv(text)).toEqual([["Code", "Name"], ["A-1", "Pen, blue"], ["A-2", 'He said "hi"']]);
  });

  it("guesses a mapping from the company's own headings", () => {
    const mapping = guessMapping(["Stock Code", "Item Description", "Group", "Item Type", "Qty", "UOM"]);
    expect(mapping).toMatchObject({ id: 0, name: 1, category: 2, type: 3, quantity: 4, unit: 5, reorder_level: "" });
    expect(missingRequiredFields(mapping)).toEqual([]);
  });

  it("reports required fields that could not be matched", () => {
    const missing = missingRequiredFields(guessMapping(["Code", "Name"]));
    expect(missing.map((f) => f.key)).toEqual(["category", "type", "quantity"]);
  });

  it("builds server rows only from mapped columns and keeps IDs as text", () => {
    const rows = buildRows([["CMC-0012", "Toner", 4], ["007", "Pen", "9"]], { id: 0, name: 1, quantity: 2, unit: "" });
    expect(rows).toEqual([
      { id: "CMC-0012", name: "Toner", quantity: 4 },
      { id: "007", name: "Pen", quantity: "9" }
    ]);
  });

  it("template has every column heading and one example row", () => {
    const lines = buildTemplateCsv().trim().split("\n");
    expect(lines[0]).toBe("Item ID,Name,Category,Type,Quantity,Unit,Reorder Level,Printer Model,Colour");
    expect(lines).toHaveLength(2);
  });
});
