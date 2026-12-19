import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AuthContext } from "../Context/AuthContext.js";
import RequisitionForm from "./RequisitionForm.jsx";
import { api } from "../utils/api.js";
import { useDepartments } from "../Context/DepartmentsContext.js";

jest.mock("../utils/api.js", () => ({
  api: {
    createRequisition: jest.fn(),
    lookupItem: jest.fn()
  }
}));

jest.mock("../Context/DepartmentsContext.js", () => ({
  useDepartments: jest.fn()
}));

describe("RequisitionForm", () => {
  /* Requesters never receive the stock list: the form only knows what the
     server's lookup tells it, and that never includes a quantity. */
  const laptop = { id: "INV-1", name: "Laptop", category: "IT", type: "Electronics", unit: "Piece" };
  const chair = { id: "INV-2", name: "Chair", category: "Office", type: "Furniture" };

  const respondWith = (...items) =>
    api.lookupItem.mockResolvedValue({ items: items.map((i) => ({ status: "ok", ...i })) });

  beforeEach(() => {
    jest.clearAllMocks();

    useDepartments.mockReturnValue({
      departments: [
        { id: 3, name: "IT" },
        { id: 4, name: "Accounts" }
      ],
      loading: false,
      error: ""
    });
  });

  const renderForm = ({ setNotification = jest.fn(), departmentId = "3" } = {}) =>
    render(
      <AuthContext.Provider
        value={{
          token: "token",
          user: "Grace",
          role: "user",
          departmentId,
          currentPath: "/dashboard",
          setCurrentPath: jest.fn(),
          logout: jest.fn(),
          isAuthChecked: true
        }}
      >
        <RequisitionForm setNotification={setNotification} />
      </AuthContext.Provider>
    );

  /* The form is a two-step wizard: Details (department, purpose, IT flag) then
     Items. On the Items step the requester searches, presses Add on a result,
     and the item appears in a "Your Items" table where only the quantity is
     editable — the unit is read from the item. */
  const goToItemsStep = () =>
    fireEvent.click(screen.getByRole("button", { name: /Next: Add Items/i }));

  /** Type an item name and press "Add item"; resolves once the lookup is done. */
  const requestItem = async (term) => {
    fireEvent.change(screen.getByLabelText("Item name or code"), { target: { value: term } });
    fireEvent.click(screen.getByRole("button", { name: /Add item/i }));
    await waitFor(() => expect(api.lookupItem).toHaveBeenCalledWith(term));
  };

  const setQuantity = (name, quantity) =>
    fireEvent.change(screen.getByLabelText(`Quantity of ${name}`), {
      target: { value: String(quantity) }
    });

  it("shows the requester's own department as a fixed value, with no dropdown to change it", () => {
    renderForm();

    // Taken from the staff record — there is nothing to choose, so the
    // department must not be rendered as a <select> offering other options.
    expect(screen.getByText("IT")).toBeInTheDocument();
    expect(screen.getByText(/Taken from your staff record/i)).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Accounts" })).not.toBeInTheDocument();
  });

  it("still blocks a mismatched department for an account with none on record", async () => {
    // The guard in handleSubmit is the backstop for this path, where a
    // dropdown is genuinely needed because the session carries no department.
    renderForm({ departmentId: "" });

    fireEvent.change(screen.getByLabelText(/Department/i), { target: { value: "4" } });

    expect(screen.getByRole("option", { name: "Accounts" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Submit for Approval/i })).toBeDisabled();
    expect(api.createRequisition).not.toHaveBeenCalled();
  });

  it("never asks for or renders a stock list or stock levels", () => {
    renderForm();
    goToItemsStep();

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/available$/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: /Available/i })).not.toBeInTheDocument();
    expect(api.lookupItem).not.toHaveBeenCalled();
  });

  it("adds an available item to the list, with its unit from the item", async () => {
    respondWith(laptop);
    renderForm();
    goToItemsStep();

    await requestItem("Laptop");

    const row = (await screen.findByLabelText("Quantity of Laptop")).closest("tr");
    expect(within(row).getByText("Piece")).toBeInTheDocument();
  });

  it("shows a placeholder unit when the item has none recorded", async () => {
    respondWith(chair);
    renderForm();
    goToItemsStep();

    await requestItem("Chair");

    const row = (await screen.findByLabelText("Quantity of Chair")).closest("tr");
    expect(within(row).getByText("—")).toBeInTheDocument();
  });

  it("says the item is not available, and adds nothing, when the server says so", async () => {
    const setNotification = jest.fn();
    respondWith();
    renderForm({ setNotification });
    goToItemsStep();

    await requestItem("Unicorn");

    await waitFor(() => expect(setNotification).toHaveBeenCalledWith('"Unicorn" is not available.'));
    expect(screen.queryByLabelText(/Quantity of/i)).not.toBeInTheDocument();
  });

  /** Type without pressing Add item, so only the type-ahead lookup runs. */
  const typeOnly = (term) =>
    fireEvent.change(screen.getByLabelText("Item name or code"), { target: { value: term } });

  it("suggests matching items while typing, without any quantity", async () => {
    const cyan = { id: "T-1", name: "Toner", colour: "Cyan", unit: "Box" };
    const black = { id: "T-2", name: "Toner", colour: "Black", unit: "Box" };
    respondWith(cyan, black);
    renderForm();
    goToItemsStep();

    typeOnly("Ton");

    const suggestions = await screen.findByRole("listbox", { name: /Suggested items/i });
    expect(within(suggestions).getAllByRole("option")).toHaveLength(2);
    expect(suggestions).not.toHaveTextContent(/\d+ (in stock|available)/i);
    expect(api.lookupItem).toHaveBeenCalledWith("Ton");

    fireEvent.click(within(within(suggestions).getByText(/Cyan/).closest("li")).getByRole("button", { name: /Add Toner/i }));

    expect(await screen.findByLabelText("Quantity of Toner")).toBeInTheDocument();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("does not look anything up until two characters are typed", async () => {
    renderForm();
    goToItemsStep();

    typeOnly("T");
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(api.lookupItem).not.toHaveBeenCalled();
  });

  it("tells stores or admin an item is low in stock but still lets it be requested", async () => {
    const setNotification = jest.fn();
    respondWith({ ...laptop, status: "low" });
    renderForm({ setNotification });
    goToItemsStep();

    typeOnly("Lap");
    fireEvent.click(await screen.findByRole("button", { name: /Add Laptop/i }));

    expect(await screen.findByLabelText("Quantity of Laptop")).toBeInTheDocument();
    expect(setNotification).toHaveBeenCalledWith("Laptop is low in stock.");
  });

  it("says an out-of-stock item is not available and does not add it", async () => {
    const setNotification = jest.fn();
    respondWith({ ...laptop, status: "out" });
    renderForm({ setNotification });
    goToItemsStep();

    typeOnly("Lap");
    fireEvent.click(await screen.findByRole("button", { name: /Add Laptop/i }));

    await waitFor(() => expect(setNotification).toHaveBeenCalledWith("Laptop is not available."));
    expect(screen.queryByLabelText(/Quantity of/i)).not.toBeInTheDocument();
  });

  it("lets the keyboard pick a suggestion with the arrow keys and Enter", async () => {
    const cyan = { id: "T-1", name: "Toner", colour: "Cyan" };
    const black = { id: "T-2", name: "Toner", colour: "Black" };
    respondWith(cyan, black);
    renderForm();
    goToItemsStep();

    typeOnly("Ton");
    await screen.findByRole("listbox");
    const input = screen.getByLabelText("Item name or code");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.submit(input.closest("form"));

    await waitFor(() => expect(screen.getByLabelText("Quantity of Toner")).toBeInTheDocument());
    expect(api.createRequisition).not.toHaveBeenCalled();
  });

  it("asks the requester to choose when Add item is pressed and several items match", async () => {
    const setNotification = jest.fn();
    const cyan = { id: "T-1", name: "Toner", colour: "Cyan" };
    const black = { id: "T-2", name: "Toner", colour: "Black" };
    respondWith(cyan, black);
    renderForm({ setNotification });
    goToItemsStep();

    await requestItem("Toner");

    await waitFor(() =>
      expect(setNotification).toHaveBeenCalledWith("Choose the item you need from the suggestions.")
    );
    expect(screen.queryByLabelText(/Quantity of/i)).not.toBeInTheDocument();
  });

  it("does not add the same item twice", async () => {
    const setNotification = jest.fn();
    respondWith(laptop);
    renderForm({ setNotification });
    goToItemsStep();

    await requestItem("Laptop");
    await screen.findByLabelText("Quantity of Laptop");
    await requestItem("Laptop");

    await waitFor(() =>
      expect(setNotification).toHaveBeenCalledWith("Laptop is already in your list below.")
    );
    expect(screen.getAllByLabelText("Quantity of Laptop")).toHaveLength(1);
  });

  it("shows the server's not-available message when submission is refused", async () => {
    const setNotification = jest.fn();
    respondWith(laptop);
    api.createRequisition.mockRejectedValue(new Error("Laptop is not available"));
    renderForm({ setNotification });
    goToItemsStep();

    await requestItem("Laptop");
    await screen.findByLabelText("Quantity of Laptop");
    setQuantity("Laptop", 10);
    fireEvent.click(screen.getByRole("button", { name: /Submit for Approval/i }));

    await waitFor(() => expect(setNotification).toHaveBeenCalledWith("Laptop is not available"));
  });

  it("submits a valid requisition and shows the returned pickup code", async () => {
    const setNotification = jest.fn();
    respondWith(laptop);
    api.createRequisition.mockResolvedValue({ success: true, unique_code: "PICK1234" });

    renderForm({ setNotification });
    goToItemsStep();

    await requestItem("Laptop");
    await screen.findByLabelText("Quantity of Laptop");
    setQuantity("Laptop", 3);

    fireEvent.click(screen.getByRole("button", { name: /Submit for Approval/i }));

    await waitFor(() => {
      expect(api.createRequisition).toHaveBeenCalledWith({
        items: [{ id: "INV-1", quantity: 3 }],
        department_id: 3,
        is_it_item: false,
        purpose: ""
      });
    });

    expect(setNotification).toHaveBeenCalledWith("Requisition submitted! Pickup code: PICK1234");
    await waitFor(() => {
      expect(screen.getByText(/Your pickup code:/i)).toBeInTheDocument();
    });
    expect(screen.getByText("PICK1234")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Requisition Submitted Successfully/i);
  });
});
