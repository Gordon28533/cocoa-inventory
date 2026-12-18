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
    api.lookupItem.mockResolvedValue({ available: items.length > 0, items });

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

    expect(screen.queryByRole("list", { name: /Search results/i })).not.toBeInTheDocument();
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

  it("lets the requester choose when several items match", async () => {
    const cyan = { id: "T-1", name: "Toner", colour: "Cyan", unit: "Box" };
    const black = { id: "T-2", name: "Toner", colour: "Black", unit: "Box" };
    respondWith(cyan, black);
    renderForm();
    goToItemsStep();

    await requestItem("Toner");

    const choices = await screen.findByRole("list", { name: /Matching items/i });
    fireEvent.click(within(within(choices).getByText(/Cyan/).closest("li")).getByRole("button", { name: /^Add$/ }));

    expect(await screen.findByLabelText("Quantity of Toner")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: /Matching items/i })).not.toBeInTheDocument();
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
