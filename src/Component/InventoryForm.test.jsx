import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AuthContext } from "../Context/AuthContext.js";
import InventoryForm from "./InventoryForm.jsx";
import { api } from "../utils/api.js";

jest.mock("../utils/api.js", () => ({
  api: {
    getItems: jest.fn(),
    createItem: jest.fn()
  }
}));

describe("InventoryForm", () => {
  const renderForm = (ui, { token = "token" } = {}) =>
    render(
      <AuthContext.Provider
        value={{
          token,
          user: "Stores User",
          role: "stores",
          departmentId: "",
          currentPath: "/dashboard",
          setCurrentPath: jest.fn(),
          logout: jest.fn(),
          isAuthChecked: true
        }}
      >
        {ui}
      </AuthContext.Provider>
    );

  beforeEach(() => {
    jest.clearAllMocks();
    api.getItems.mockResolvedValue([
      { id: "GEN-001", name: "AIR REFRESHNER", quantity: 5, category: "General Stock" }
    ]);
  });

  it("warns before submitting when the typed item ID is already in stock", () => {
    renderForm(<InventoryForm existingIds={["GEN-001"]} />);

    fireEvent.change(screen.getByLabelText(/Item ID/i), { target: { value: "gen-001" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/already in stock/i);

    fireEvent.change(screen.getByLabelText(/Item ID/i), { target: { value: "GEN-999" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("creates a new item in add mode and shows the inventory preview", async () => {
    const setInventory = jest.fn();
    api.createItem.mockResolvedValue({
      id: "GEN-001",
      name: "AIR REFRESHNER",
      category: "General Stock",
      type: "Cleaning & Hygiene",
      quantity: 7
    });

    // showPreview is opt-in — the preview panel is not rendered without it,
    // so it must be passed for the assertion below to have anything to find.
    renderForm(<InventoryForm setInventory={setInventory} showPreview />);

    expect(await screen.findByText(/Current Inventory Items/i)).toBeInTheDocument();
    expect(screen.getByText(/Narrows the item suggestions below to that category/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Category/i), {
      target: { value: "General Stock" }
    });
    fireEvent.change(screen.getByLabelText(/Item ID/i), {
      target: { value: "GEN-001" }
    });

    // Type and unit of issue are properties of the item, so picking the item
    // answers them. Nothing below sets either field by hand — if the auto-fill
    // regresses, the submitted payload at the end of this test changes.
    expect(screen.getByLabelText(/Type/i)).toHaveValue("Cleaning & Hygiene");
    expect(screen.getByLabelText(/Unit of Issue/i)).toHaveValue("Piece");

    fireEvent.change(screen.getByLabelText(/Quantity/i), {
      target: { value: "7" }
    });
    fireEvent.click(screen.getByRole("button", { name: /Add Item/i }));

    await waitFor(() => {
      /* type and unit came from the catalogue entry for GEN-001, not from the
         user. printer_model and colour stay empty because General Stock is not
         a printer category, and the backend stores them as NULL. */
      expect(api.createItem).toHaveBeenCalledWith({
        id: "GEN-001",
        name: "AIR REFRESHNER",
        category: "General Stock",
        type: "Cleaning & Hygiene",
        quantity: 7,
        unit: "Piece",
        printer_model: "",
        colour: ""
      });
    });

    expect(setInventory).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/Item added successfully!/i);
    });

    expect(screen.getByLabelText(/Quantity/i)).toHaveAttribute("aria-describedby", expect.stringContaining("inventory-form-quantity-help"));
  });

  it("supports edit mode through the passed handlers without fetching preview items", async () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    const onCancel = jest.fn();

    renderForm(
      <InventoryForm
        isEdit
        initialItem={{
          id: "STA-007",
          name: "PEN BLUE",
          category: "Stationery Stock",
          type: "Record Book",
          quantity: 12
        }}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    );

    expect(api.getItems).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("STA-007")).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Type/i), {
      target: { value: "Writing Instrument" }
    });
    fireEvent.change(screen.getByLabelText(/Quantity/i), {
      target: { value: "20" }
    });
    // The unit of issue is recorded against the item, which is what lets the
    // requisition form show it instead of asking the requester to guess.
    fireEvent.change(screen.getByLabelText(/Unit of Issue/i), {
      target: { value: "Box" }
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        id: "STA-007",
        name: "PEN BLUE",
        category: "Stationery Stock",
        type: "Writing Instrument",
        quantity: 20,
        unit: "Box",
        printer_model: "",
        colour: ""
      });
    });

    const cancelButton = screen.getByRole("button", { name: /Cancel/i });

    await waitFor(() => {
      expect(cancelButton).not.toBeDisabled();
    });

    fireEvent.click(cancelButton);
    expect(onCancel).toHaveBeenCalled();
  });

  it("fills type and unit from the item name and leaves nothing behind when the item changes", () => {
    // No preview: this test is about the picker, not the inventory list.
    renderForm(<InventoryForm setInventory={jest.fn()} />);

    fireEvent.change(screen.getByLabelText(/Category/i), {
      target: { value: "Stationery Stock" }
    });

    const itemId = screen.getByLabelText(/Item ID/i);
    const itemName = screen.getByLabelText(/Item Name/i);
    const type = screen.getByLabelText(/Type/i);
    const unit = screen.getByLabelText(/Unit of Issue/i);

    // Picking by name settles the ID as well as type and unit.
    fireEvent.change(itemName, { target: { value: "A4 PHOTOCOPIER PAPER" } });
    expect(itemId).toHaveValue("STA-040");
    expect(type).toHaveValue("Paper & Pads");
    expect(unit).toHaveValue("Ream");

    // Switching to a different item must replace both, not keep "Ream" around.
    fireEvent.change(itemId, { target: { value: "STA-007" } });
    expect(itemName).toHaveValue("PEN BLUE");
    expect(type).toHaveValue("Writing Instrument");
    expect(unit).toHaveValue("Piece");

    // Emptying the Item ID box withdraws what the item answered, but the
    // category is the user's own choice and stays.
    fireEvent.change(itemId, { target: { value: "" } });
    expect(itemName).toHaveValue("");
    expect(type).toHaveValue("");
    expect(unit).toHaveValue("");
    expect(screen.getByLabelText(/Category/i)).toHaveValue("Stationery Stock");
  });

  it("does not re-stamp an existing item's identity when its name is edited", () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);

    renderForm(
      <InventoryForm
        isEdit
        initialItem={{
          id: "STA-048",
          name: "STORE REQUISITION & ISSUE VOUCHER",
          category: "Stationery Stock",
          type: "Office Form",
          unit: "Pad",
          quantity: 4
        }}
        onSubmit={onSubmit}
      />
    );

    // Retyping the name into another catalogue item's name must not silently
    // change which record is being edited, nor re-stamp its type and unit.
    fireEvent.change(screen.getByLabelText(/Item Name/i), {
      target: { value: "A4 PHOTOCOPIER PAPER" }
    });

    expect(screen.getByDisplayValue("STA-048")).toBeInTheDocument();
    expect(screen.getByLabelText(/Type/i)).toHaveValue("Office Form");
    expect(screen.getByLabelText(/Unit of Issue/i)).toHaveValue("Pad");
  });

  const suggestedIds = () =>
    Array.from(document.querySelectorAll("#inventory-id-options option"))
      .map((option) => option.value);

  it("suggests only the chosen category's items, and fills the category when none is chosen", () => {
    renderForm(<InventoryForm setInventory={jest.fn()} />);

    // With no category the whole catalogue is searchable — suggesting nothing
    // would make the box useless before a category is chosen.
    expect(suggestedIds()).toEqual(expect.arrayContaining(["COM-003", "STA-040", "GEN-006"]));

    // Typing a known ID settles the category along with everything else.
    fireEvent.change(screen.getByLabelText(/Item ID/i), { target: { value: "COM-003" } });
    expect(screen.getByLabelText(/Category/i)).toHaveValue("Toner Stock");
    expect(screen.getByLabelText(/Item Name/i)).toHaveValue("IBM RIBBON");
    expect(screen.getByLabelText(/Type/i)).toHaveValue("Printer Ribbon");
    expect(screen.getByLabelText(/Unit of Issue/i)).toHaveValue("Piece");

    // And now that there is a category, the suggestions are only its items.
    const ids = suggestedIds();
    expect(ids).toContain("COM-003");
    expect(ids.every((id) => id.startsWith("COM-"))).toBe(true);
  });

  it("names the item and its type on every suggestion, in both boxes", () => {
    renderForm(<InventoryForm setInventory={jest.fn()} />);

    fireEvent.change(screen.getByLabelText(/Category/i), {
      target: { value: "Stationery Stock" }
    });

    // An ID on its own identifies nothing to a human, so each suggestion has
    // to carry the name and the type alongside it.
    const byId = document.querySelector('#inventory-id-options option[value="STA-040"]');
    expect(byId).toHaveAttribute("label", "A4 PHOTOCOPIER PAPER — Paper & Pads");

    // And the name box carries the other two facts for the same reason: two
    // items can share a name, and the type is what separates them.
    const byName = document.querySelector(
      '#inventory-name-options option[value="A4 PHOTOCOPIER PAPER"]'
    );
    expect(byName).toHaveAttribute("label", "STA-040 — Paper & Pads");
  });

  it("matches a typed item ID whatever its case or surrounding spaces", () => {
    renderForm(<InventoryForm setInventory={jest.fn()} />);

    fireEvent.change(screen.getByLabelText(/Category/i), {
      target: { value: "Stationery Stock" }
    });

    // A half-typed ID matches nothing and must not guess at one.
    fireEvent.change(screen.getByLabelText(/Item ID/i), { target: { value: "sta-04" } });
    expect(screen.getByLabelText(/Item Name/i)).toHaveValue("");
    expect(screen.getByLabelText(/Type/i)).toHaveValue("");

    fireEvent.change(screen.getByLabelText(/Item ID/i), { target: { value: "  sta-040 " } });
    expect(screen.getByLabelText(/Item Name/i)).toHaveValue("A4 PHOTOCOPIER PAPER");
    expect(screen.getByLabelText(/Type/i)).toHaveValue("Paper & Pads");
    expect(screen.getByLabelText(/Unit of Issue/i)).toHaveValue("Ream");
  });

  it("saves a type the suggestions do not offer", async () => {
    const setInventory = jest.fn();
    api.createItem.mockResolvedValue({ id: "GEN-006" });

    renderForm(<InventoryForm setInventory={setInventory} />);

    fireEvent.change(screen.getByLabelText(/Category/i), { target: { value: "General Stock" } });
    fireEvent.change(screen.getByLabelText(/Item ID/i), { target: { value: "GEN-006" } });
    expect(screen.getByLabelText(/Type/i)).toHaveValue("PPE");

    // "Hand Protection" is in no category's list. The storekeeper should not be
    // blocked by a vocabulary that has not caught up with the store.
    fireEvent.change(screen.getByLabelText(/Type/i), { target: { value: "Hand Protection" } });
    fireEvent.change(screen.getByLabelText(/Quantity/i), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: /Add Item/i }));

    await waitFor(() => {
      expect(api.createItem).toHaveBeenCalledWith(
        expect.objectContaining({ id: "GEN-006", type: "Hand Protection", unit: "Pair" })
      );
    });
  });
});
