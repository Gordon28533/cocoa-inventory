import { bayTone, buildAttention, groupByBay, suggestedReorder, shortLines, coverText } from "./storeLogic.js";

const item = (over) => ({ id: "X", name: "X", quantity: 20, reorder_level: 10, status: "ok", cover_days: null, bay: "A1", ...over });

describe("bayTone", () => {
  it("is red when anything is out or under a week of cover", () => {
    expect(bayTone([item({ status: "out", quantity: 0 })])).toBe("bad");
    expect(bayTone([item({ cover_days: 3 })])).toBe("bad");
  });
  it("is amber for low stock or under a month of cover", () => {
    expect(bayTone([item({ status: "low" })])).toBe("warn");
    expect(bayTone([item({ cover_days: 20 })])).toBe("warn");
  });
  it("does not guess when there is no history", () => {
    expect(bayTone([item({ cover_days: null })])).toBe("ok");
  });
  it("is grey for an empty bay or one holding only slow stock", () => {
    expect(bayTone([])).toBe("empty");
    expect(bayTone([item({ status: "slow" })])).toBe("empty");
  });
});

describe("groupByBay", () => {
  it("orders bays naturally and puts unassigned items last", () => {
    const groups = groupByBay([item({ bay: "B2" }), item({ bay: null }), item({ bay: "A10" }), item({ bay: "A2" })]);
    expect(groups.map((g) => g.bay)).toEqual(["A2", "A10", "B2", "—"]);
  });
});

describe("buildAttention", () => {
  it("lists out-of-stock first, then low, then waiting work", () => {
    const rows = buildAttention(
      [item({ id: "1", name: "Gone", status: "out", quantity: 0 }), item({ id: "2", name: "Few", status: "low", quantity: 3 })],
      2
    );
    expect(rows.map((r) => r.tone)).toEqual(["bad", "warn", "info"]);
    expect(rows[2].title).toMatch(/2 requisitions waiting/);
  });
});

describe("helpers", () => {
  it("suggests topping up to twice the reorder level", () => {
    expect(suggestedReorder(item({ quantity: 3, reorder_level: 10 }))).toBe(17);
    expect(suggestedReorder(item({ quantity: 50, reorder_level: 10 }))).toBe(1);
  });
  it("finds lines the shelf cannot cover", () => {
    const itemsById = new Map([["A", { quantity: 2 }], ["B", { quantity: 9 }]]);
    const lines = [{ item_id: "A", quantity: 5 }, { item_id: "B", quantity: 5 }];
    expect(shortLines(lines, itemsById)).toEqual([lines[0]]);
  });
  it("says so when there is no usage history", () => {
    expect(coverText({ cover_days: null })).toBe("no history yet");
    expect(coverText({ cover_days: 1 })).toBe("1 day");
  });
});
