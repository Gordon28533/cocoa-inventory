import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AuthContext } from "../Context/AuthContext.js";
import { api } from "../utils/api.js";
import StoreWorkspace from "./StoreWorkspace.jsx";

jest.mock("../utils/api.js", () => ({
  api: {
    getStoreSummary: jest.fn(),
    getRequisitions: jest.fn(),
    getStoreReports: jest.fn(),
    getItemLedger: jest.fn(),
    receiveGoods: jest.fn(),
    submitStockTake: jest.fn(),
    fulfillBatch: jest.fn(),
    setItemBay: jest.fn(),
    createItem: jest.fn()
  }
}));

const summary = {
  items: [
    { id: "A", name: "A4 Paper", category: "Stationery", unit: "ream", quantity: 60, reorder_level: 10, bay: "A1", issued_30d: 30, last_issued_days: 1, cover_days: 60, status: "ok" },
    { id: "B", name: "Stapler", category: "Stationery", unit: "pc", quantity: 2, reorder_level: 5, bay: "B1", issued_30d: 0, last_issued_days: null, cover_days: null, status: "low" },
    { id: "C", name: "Marker", category: "Stationery", unit: "pc", quantity: 0, reorder_level: 10, bay: null, issued_30d: 0, last_issued_days: null, cover_days: null, status: "out" }
  ],
  flow: [],
  top_issued: [],
  recent_receipts: [],
  has_history: false
};

const waiting = [
  { id: 1, batch_id: "batch-1", item_id: "A", quantity: 5, status: "account_approved", department: "Finance", created_at: "2026-12-01" },
  { id: 2, batch_id: "batch-2", item_id: "C", quantity: 4, status: "account_approved", department: "IT", created_at: "2026-12-02" },
  { id: 3, batch_id: "batch-3", item_id: "A", quantity: 1, status: "pending", department: "HR", created_at: "2026-12-03" }
];

const renderWorkspace = (props = {}) =>
  render(
    <AuthContext.Provider value={{ user: "Kofi Mensah", token: "t", role: "stores" }}>
      <StoreWorkspace onStockChanged={jest.fn()} setNotification={jest.fn()} {...props} />
    </AuthContext.Provider>
  );

beforeEach(() => {
  jest.clearAllMocks();
  window.innerWidth = 1366;
  api.getStoreSummary.mockResolvedValue(summary);
  api.getRequisitions.mockResolvedValue(waiting);
  api.getStoreReports.mockResolvedValue({ monthly: [], by_department: [] });
  api.getItemLedger.mockResolvedValue({ item: summary.items[0], movements: [] });
});

describe("StoreWorkspace", () => {
  it("shows the store floor with the counts the storekeeper needs", async () => {
    renderWorkspace();
    expect(await screen.findByText(/Store Floor/, { selector: "h2" })).toBeInTheDocument();
    expect(screen.getByText("Items on the register").closest(".sw-kpi")).toHaveTextContent("3");
    expect(screen.getByText("Waiting to be issued").closest(".sw-kpi")).toHaveTextContent("2");
    expect(screen.getByText(/Stapler is below reorder level/)).toBeInTheDocument();
    expect(screen.getByText(/Marker is out of stock/)).toBeInTheDocument();
  });

  it("puts the store sections in a side pane and marks the open one", async () => {
    renderWorkspace();
    await screen.findByText(/Store Floor/, { selector: "h2" });
    const pane = screen.getByRole("complementary", { name: "Store Desk side pane" });
    expect(within(pane).getByRole("button", { name: /Store Floor/ })).toHaveAttribute("aria-current", "page");
    expect(within(pane).getByRole("button", { name: /Issue Desk/ })).toHaveTextContent("2");
    fireEvent.click(within(pane).getByRole("button", { name: /Reports/ }));
    expect(within(pane).getByRole("button", { name: /Reports/ })).toHaveAttribute("aria-current", "page");
    expect(within(pane).getByRole("button", { name: /Store Floor/ })).not.toHaveAttribute("aria-current");
  });

  it("links to the other pages of the app from the side pane", async () => {
    const onOpenTab = jest.fn();
    renderWorkspace({ moreTabs: [{ key: "inventory", label: "Inventory List" }, { key: "notifications", label: "Notifications" }], onOpenTab });
    await screen.findByText(/Store Floor/, { selector: "h2" });
    fireEvent.click(screen.getByRole("button", { name: "Inventory List" }));
    expect(onOpenTab).toHaveBeenCalledWith("inventory");
    fireEvent.click(screen.getByRole("button", { name: "Open notifications" }));
    expect(onOpenTab).toHaveBeenCalledWith("notifications");
  });

  it("shows stock health in the side pane and can fold the pane to icons", async () => {
    renderWorkspace();
    await screen.findByText(/Store Floor/, { selector: "h2" });
    const health = screen.getByLabelText("Stock health");
    expect(health).toHaveTextContent(/Out of stock1/);
    expect(health).toHaveTextContent(/Below reorder1/);
    expect(health).toHaveTextContent(/Healthy1/);
    const toggle = screen.getByRole("button", { name: "Collapse side pane" });
    fireEvent.click(toggle);
    expect(screen.getByRole("complementary")).toHaveClass("rail");
    expect(screen.getByRole("button", { name: "Expand side pane" })).toBeInTheDocument();
  });

  it("carries the account links and logs out from the pane", async () => {
    const onLogout = jest.fn();
    const onNavigate = jest.fn();
    renderWorkspace({ onLogout, onNavigate, accountLinks: [{ key: "help", label: "Help", path: "/help", icon: "help" }, { key: "password", label: "Change password", path: "/change-password", icon: "lock" }] });
    await screen.findByText(/Store Floor/, { selector: "h2" });
    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    expect(onNavigate).toHaveBeenCalledWith("/help");
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(onNavigate).toHaveBeenCalledWith("/change-password");
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    expect(onLogout).toHaveBeenCalled();
    expect(document.body.getAttribute("data-store-desk")).toBe("on");
  });

  it("docks on the left by default, moves to another side and remembers it", async () => {
    window.localStorage.removeItem("storeDeskDock");
    const { container } = renderWorkspace({ onLogout: jest.fn(), onNavigate: jest.fn() });
    await screen.findByText(/Store Floor/, { selector: "h2" });
    expect(container.querySelector(".sw")).toHaveClass("dock-left");
    fireEvent.click(screen.getByRole("button", { name: "Move pane" }));
    fireEvent.click(screen.getByRole("button", { name: "Right" }));
    expect(container.querySelector(".sw")).toHaveClass("dock-right");
    expect(window.localStorage.getItem("storeDeskDock")).toBe("right");
    fireEvent.click(screen.getByRole("button", { name: "Move pane" }));
    fireEvent.click(screen.getByRole("button", { name: "Bottom" }));
    expect(container.querySelector(".sw")).toHaveClass("dock-bottom");
  });

  it("opens in the saved dock position", async () => {
    window.localStorage.setItem("storeDeskDock", "top");
    const { container } = renderWorkspace({ onLogout: jest.fn() });
    await screen.findByText(/Store Floor/, { selector: "h2" });
    expect(container.querySelector(".sw")).toHaveClass("dock-top");
    window.localStorage.removeItem("storeDeskDock");
  });

  it("never shows a price or a money amount", async () => {
    const { container } = renderWorkspace();
    await screen.findByText(/Store Floor/, { selector: "h2" });
    expect(container.textContent).not.toMatch(/GH[₵S]|₵|\$|price|cost|value/i);
  });

  it("lists only fully approved requisitions at the issue desk and blocks a short one", async () => {
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: /Issue Desk/ }));
    expect(screen.getByText("2 open")).toBeInTheDocument();
    expect(screen.queryByText("HR")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText(/IT/, { selector: ".m" }));
    expect(screen.getByRole("button", { name: /Confirm hand-over/ })).toBeDisabled();
    expect(screen.getByText(/issued in full or not at all/)).toBeInTheDocument();
  });

  it("issues a batch with the unique code and receiver ID, then reloads", async () => {
    const onStockChanged = jest.fn();
    api.fulfillBatch.mockResolvedValue({ success: true });
    renderWorkspace({ onStockChanged });
    fireEvent.click(await screen.findByRole("button", { name: /Issue Desk/ }));
    fireEvent.click(screen.getByText(/Finance/, { selector: ".m" }));

    fireEvent.change(screen.getByLabelText("Unique code"), { target: { value: "ABC123" } });
    fireEvent.change(screen.getByLabelText("Receiver Staff ID"), { target: { value: "RCV-7" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm hand-over/ }));

    await waitFor(() => expect(api.fulfillBatch).toHaveBeenCalledWith("batch-1", { unique_code: "ABC123", receiver_id: "RCV-7" }));
    await waitFor(() => expect(onStockChanged).toHaveBeenCalled());
    expect(api.getStoreSummary).toHaveBeenCalledTimes(2);
  });

  it("asks for the code and receiver before issuing", async () => {
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: /Issue Desk/ }));
    fireEvent.click(screen.getByText(/Finance/, { selector: ".m" }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm hand-over/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/unique code/i);
    expect(api.fulfillBatch).not.toHaveBeenCalled();
  });

  it("previews the new balance and saves a receipt", async () => {
    api.receiveGoods.mockResolvedValue({ success: true });
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: /Receive Goods/ }));

    fireEvent.change(screen.getByLabelText("Item"), { target: { value: "B" } });
    fireEvent.change(screen.getByLabelText("Quantity received"), { target: { value: "10" } });
    const preview = screen.getByText("What this will do").closest(".sw-card");
    expect(within(preview).getByText("2")).toBeInTheDocument();
    expect(within(preview).getByText("12")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Delivery note / waybill no."), { target: { value: "DN-9" } });
    fireEvent.click(screen.getByRole("button", { name: /Save to stock/ }));

    await waitFor(() =>
      expect(api.receiveGoods).toHaveBeenCalledWith(expect.objectContaining({ item_id: "B", quantity: 10, delivery_note: "DN-9", received_by: "Kofi Mensah" }))
    );
  });

  it("will not save a receipt without a delivery note", async () => {
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: /Receive Goods/ }));
    fireEvent.change(screen.getByLabelText("Item"), { target: { value: "B" } });
    fireEvent.change(screen.getByLabelText("Quantity received"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: /Save to stock/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/delivery note/i);
    expect(api.receiveGoods).not.toHaveBeenCalled();
  });

  it("shows differences while counting and submits the whole bay", async () => {
    api.submitStockTake.mockResolvedValue({ success: true, adjusted: [{ item_id: "A" }] });
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: /Stock Take/ }));

    fireEvent.change(screen.getByLabelText("Counted A4 Paper"), { target: { value: "58" } });
    expect(screen.getByText("-2 missing")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Submit count for this bay/ }));
    await waitFor(() => expect(api.submitStockTake).toHaveBeenCalledWith({ counts: [{ item_id: "A", counted: 58 }] }));
  });

  it("opens the register filtered to a bay and loads the bin card", async () => {
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: /A1/ }));
    expect(screen.getByText("Bay A1 only")).toBeInTheDocument();
    expect(screen.queryByText("Stapler")).not.toBeInTheDocument();
    await waitFor(() => expect(api.getItemLedger).toHaveBeenCalledWith("A"));
    expect(await screen.findByText(/No movements recorded yet/)).toBeInTheDocument();
  });

  it("says plainly that cover has no history yet instead of inventing one", async () => {
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: /Stock Register/ }));
    expect(screen.getAllByText("no history yet").length).toBeGreaterThan(0);
  });

  it("opens the real Add Item form from the register, with its auto-fill and duplicate warning", async () => {
    api.createItem.mockResolvedValue({ id: "COM-002", name: "HP TONER 55A" });
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: /Stock Register/ }));
    fireEvent.click(screen.getByRole("button", { name: "+ Add item" }));

    const dialog = await screen.findByRole("dialog", { name: "Add New Item" });
    const form = within(dialog);
    // An ID already on the register is flagged before saving, as in the old form.
    fireEvent.change(form.getByLabelText(/Item ID/), { target: { value: "A" } });
    expect(await form.findByRole("alert")).toBeInTheDocument();

    // Picking a catalogue item fills the related fields in.
    fireEvent.change(form.getByLabelText(/Item ID/), { target: { value: "COM-002" } });
    await waitFor(() => expect(form.getByLabelText(/Item Name/).value).not.toBe(""));
    expect(form.getByLabelText(/Category/).value).toBe("Toner Stock");

    fireEvent.click(form.getByRole("button", { name: "Add Item" }));
    await waitFor(() => expect(api.createItem).toHaveBeenCalledWith(expect.objectContaining({ id: "COM-002" })));
    await waitFor(() => expect(api.getStoreSummary).toHaveBeenCalledTimes(2));
  });

  it("offers the same form from Receive Goods and selects the new item afterwards", async () => {
    api.createItem.mockResolvedValue({ id: "COM-002", name: "HP TONER 55A", unit: "Piece" });
    renderWorkspace();
    fireEvent.click(await screen.findByRole("button", { name: /Receive Goods/ }));
    fireEvent.click(screen.getByRole("button", { name: /Not in the list/ }));
    const form = within(await screen.findByRole("dialog", { name: "Add New Item" }));

    api.getStoreSummary.mockResolvedValue({
      ...summary,
      items: [...summary.items, { id: "COM-002", name: "HP TONER 55A", category: "Toner Stock", unit: "Piece", quantity: 0, reorder_level: 10, bay: null, issued_30d: 0, last_issued_days: null, cover_days: null, status: "out" }]
    });
    fireEvent.change(form.getByLabelText(/Item ID/), { target: { value: "COM-002" } });
    await waitFor(() => expect(form.getByLabelText(/Item Name/).value).not.toBe(""));
    fireEvent.click(form.getByRole("button", { name: "Add Item" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add New Item" })).not.toBeInTheDocument());
    expect(screen.getByLabelText("Item", { selector: "select" }).value).toBe("COM-002");
  });
});
