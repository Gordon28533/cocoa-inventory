import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AuthContext } from "../Context/AuthContext.js";
import RequisitionForm from "./RequisitionForm.jsx";
import { api } from "../utils/api.js";
import { useDepartments } from "../Context/DepartmentsContext.js";

jest.mock("../utils/api.js", () => ({
  api: {
    createRequisition: jest.fn()
  }
}));

jest.mock("../Context/DepartmentsContext.js", () => ({
  useDepartments: jest.fn()
}));

describe("RequisitionForm", () => {
  /* "Toner" carries a unit, a colour and a printer model so the tests can
     check the item-derived unit and the searchable printer fields. "Chair"
     deliberately has NO unit, to pin the placeholder shown when stores has
     not recorded one rather than letting it render "undefined". */
  const inventory = [
    { id: "INV-1", name: "Laptop", category: "IT", type: "Electronics", quantity: 5, unit: "Piece" },
    { id: "INV-2", name: "Chair", category: "Office", type: "Furniture", quantity: 8 },
    {
      id: "INV-3",
      name: "Toner Cartridge",
      category: "Toner Stock",
      type: "HP Toner Cartridge",
      quantity: 12,
      unit: "Box",
      colour: "Cyan",
      printer_model: "HP LaserJet Pro M404"
    }
  ];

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
        <RequisitionForm inventory={inventory} setNotification={setNotification} />
      </AuthContext.Provider>
    );

  /* The form is a two-step wizard: Details (department, purpose, IT flag) then
     Items. On the Items step the requester searches, presses Add on a result,
     and the item appears in a "Your Items" table where only the quantity is
     editable — the unit is read from the item. */
  const goToItemsStep = () =>
    fireEvent.click(screen.getByRole("button", { name: /Next: Add Items/i }));

  const search = (term) =>
    fireEvent.change(screen.getByLabelText("Search inventory items"), {
      target: { value: term }
    });

  /** Press Add on the search result for a named item. */
  const addResult = (name) => {
    const results = screen.getByRole("list", { name: /Search results/i });
    const row = within(results).getByText(name).closest("li");
    fireEvent.click(within(row).getByRole("button", { name: /^Add$/ }));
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

  it("lists the items matching the search term", async () => {
    // The regression this guards: the search box used to filter the <option>
    // list inside each row's hidden dropdown, so typing changed nothing on
    // screen and the search appeared broken.
    renderForm();
    goToItemsStep();

    search("chair");

    const results = screen.getByRole("list", { name: /Search results/i });
    expect(within(results).getByText("Chair")).toBeInTheDocument();
    expect(within(results).queryByText("Laptop")).not.toBeInTheDocument();
    expect(screen.getByText(/1 item found/i)).toBeInTheDocument();
  });

  it("reports when nothing matches instead of silently showing an empty list", () => {
    renderForm();
    goToItemsStep();

    search("nonexistent-item");

    expect(screen.getByText(/No items match your search/i)).toBeInTheDocument();
  });

  it("finds toner by its colour and printer model", () => {
    renderForm();
    goToItemsStep();

    // How someone actually looks for toner: by the printer, not the catalogue
    // name of the cartridge.
    search("M404");
    expect(screen.getByText("Toner Cartridge")).toBeInTheDocument();

    search("cyan");
    expect(screen.getByText("Toner Cartridge")).toBeInTheDocument();
  });

  it("shows the unit recorded against the item, and a placeholder when there is none", () => {
    renderForm();
    goToItemsStep();

    search("toner");
    addResult("Toner Cartridge");
    search("chair");
    addResult("Chair");

    const tonerRow = screen.getByLabelText("Quantity of Toner Cartridge").closest("tr");
    expect(within(tonerRow).getByText("Box")).toBeInTheDocument();

    // Chair has no unit in stock records: show the placeholder rather than
    // inventing one or rendering "undefined".
    const chairRow = screen.getByLabelText("Quantity of Chair").closest("tr");
    expect(within(chairRow).getByText("—")).toBeInTheDocument();
  });

  it("does not add the same item twice", () => {
    const setNotification = jest.fn();
    renderForm({ setNotification });
    goToItemsStep();

    search("laptop");
    addResult("Laptop");

    // Once added, the result's button reports the item is already in the list.
    const results = screen.getByRole("list", { name: /Search results/i });
    expect(within(results).getByRole("button", { name: /Added/i })).toBeDisabled();
    expect(screen.getAllByLabelText("Quantity of Laptop")).toHaveLength(1);
  });

  it("blocks submission when a requested quantity exceeds available stock", async () => {
    const setNotification = jest.fn();

    renderForm({ setNotification });
    goToItemsStep();

    search("laptop");
    addResult("Laptop");
    setQuantity("Laptop", 10); // only 5 Laptops in stock

    fireEvent.click(screen.getByRole("button", { name: /Submit for Approval/i }));

    await waitFor(() => {
      expect(setNotification).toHaveBeenCalledWith(
        "Requested quantity exceeds available stock for Laptop."
      );
    });

    expect(api.createRequisition).not.toHaveBeenCalled();
  });

  it("submits a valid requisition and shows the returned pickup code", async () => {
    const setNotification = jest.fn();
    api.createRequisition.mockResolvedValue({
      success: true,
      unique_code: "PICK1234"
    });

    renderForm({ setNotification });
    goToItemsStep();

    search("laptop");
    addResult("Laptop");
    setQuantity("Laptop", 3);

    fireEvent.click(screen.getByRole("button", { name: /Submit for Approval/i }));

    await waitFor(() => {
      /* No priority field: the form used to collect one and send it, but the
         backend never read it and the requisitions table has no column for
         it. No unit either — it is a property of the item, which the backend
         already joins from inventory, so sending it would be duplicating a
         value the requester cannot set. */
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
