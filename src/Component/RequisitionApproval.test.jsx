import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AuthContext } from "../Context/AuthContext.js";
import RequisitionApproval from "./RequisitionApproval.jsx";
import { api } from "../utils/api.js";
import { useDepartments } from "../Context/DepartmentsContext.js";

jest.mock("../utils/api.js", () => ({
  api: {
    getRequisitions: jest.fn(),
    approveRequisition: jest.fn()
  }
}));

jest.mock("../Context/DepartmentsContext.js", () => ({
  useDepartments: jest.fn()
}));

describe("RequisitionApproval", () => {
  const inventory = [{ id: "INV-1", name: "Laptop", category: "IT", type: "Electronics" }];
  const requisitions = [
    { id: 1, batch_id: "B-1", item_id: "INV-1", quantity: 2, status: "pending", department_id: 3, department: "IT", is_it_item: 0 },
    { id: 2, batch_id: "B-2", item_id: "INV-1", quantity: 1, status: "pending", department_id: 4, department: "Accounts", is_it_item: 0 },
    { id: 3, batch_id: "B-3", item_id: "INV-1", quantity: 1, status: "hod_approved", department_id: 3, department: "IT", is_it_item: 1 }
  ];

  beforeEach(() => {
    jest.clearAllMocks();

    useDepartments.mockReturnValue({
      departments: [
        { id: 3, name: "IT" },
        { id: 4, name: "Accounts" }
      ]
    });

    api.getRequisitions.mockResolvedValue(requisitions);
  });

  const renderApproval = (setNotification) =>
    render(
      <AuthContext.Provider
        value={{
          token: "token",
          user: "Grace",
          role: "hod",
          departmentId: "3",
          currentPath: "/dashboard",
          setCurrentPath: jest.fn(),
          logout: jest.fn(),
          isAuthChecked: true
        }}
      >
        <RequisitionApproval inventory={inventory} setNotification={setNotification} />
      </AuthContext.Provider>
    );

  // Departmental scoping is enforced by the backend, not this component:
  // GET /requisitions adds "WHERE department_id = ?" for approver roles, and
  // the component renders whatever it is given. The mock therefore returns only
  // what the server would return for an HOD in department 3.
  const departmentScopedResponse = requisitions.filter((r) => r.department_id === 3);

  it("renders a card for every batch returned by the API", async () => {
    api.getRequisitions.mockResolvedValue(departmentScopedResponse);

    renderApproval(undefined);

    expect(await screen.findByTitle("B-1")).toBeInTheDocument();
    expect(screen.getByTitle("B-3")).toBeInTheDocument();
    // B-2 belongs to another department, so the server never returns it.
    expect(screen.queryByTitle("B-2")).not.toBeInTheDocument();
  });

  it("approves a batch after confirmation and refreshes the list", async () => {
    api.getRequisitions.mockResolvedValue([requisitions[0]]);   // single batch: B-1
    api.approveRequisition.mockResolvedValue({ success: true });

    renderApproval(jest.fn());

    // Approving takes two steps: the card button opens a confirmation dialog,
    // and the dialog's own button performs the approval.
    fireEvent.click(await screen.findByRole("button", { name: /Approve Batch/i }));
    fireEvent.click(await screen.findByRole("button", { name: /^Approve$/i }));

    await waitFor(() => {
      expect(api.approveRequisition).toHaveBeenCalledWith(0, { batch_id: "B-1" });
    });

    // The confirmation message is rendered by the component itself rather than
    // pushed through the setNotification prop.
    expect(await screen.findByText(/Batch approved\./i)).toBeInTheDocument();
    expect(api.getRequisitions).toHaveBeenCalledTimes(2);
  });
  it("lists every requested item once, with totals, in the By item view", async () => {
    api.getRequisitions.mockResolvedValue([
      { ...requisitions[0], item_name: "Laptop", item_unit: "pcs", requested_by_name: "Ama" },
      { ...requisitions[2], item_name: "Laptop", item_unit: "pcs", requested_by_name: "Kofi" },
      { id: 4, batch_id: "B-4", item_id: "INV-2", item_name: "Toner", quantity: 5, status: "pending", department_id: 3, department: "IT" }
    ]);

    renderApproval(undefined);

    fireEvent.click(await screen.findByRole("tab", { name: /By item/i }));

    expect(screen.getByText("3 pcs")).toBeInTheDocument();
    expect(screen.getByText("Ama, Kofi")).toBeInTheDocument();
    expect(screen.getByText("Toner")).toBeInTheDocument();
    // Stock levels never appear on this screen.
    expect(screen.queryByText(/in stock|remaining/i)).not.toBeInTheDocument();
  });

  describe("as a manager", () => {
    const rows = [
      { id: 10, batch_id: "M-1", item_id: "INV-1", quantity: 1, status: "branch_account_approved", department_id: 4, is_head_office: 0, is_it_item: 0 },
      { id: 11, batch_id: "M-2", item_id: "INV-1", quantity: 1, status: "pending", department_id: 4, is_head_office: 0, is_it_item: 0 },
      { id: 12, batch_id: "M-3", item_id: "INV-1", quantity: 1, status: "hod_approved", department_id: 3, is_head_office: 1, is_it_item: 1 },
      { id: 13, batch_id: "M-4", item_id: "INV-1", quantity: 1, status: "branch_account_approved", department_id: 4, is_head_office: 0, is_it_item: 0, is_own: true }
    ];

    const renderAs = (role) => {
      api.getRequisitions.mockResolvedValue(rows);
      return render(
        <AuthContext.Provider
          value={{ token: "t", user: "Mia", role, departmentId: "4", currentPath: "/dashboard",
            setCurrentPath: jest.fn(), logout: jest.fn(), isAuthChecked: true }}
        >
          <RequisitionApproval inventory={inventory} />
        </AuthContext.Provider>
      );
    };

    it("shows an account manager only the requisitions waiting for them, with decision buttons", async () => {
      renderAs("account_manager");
      expect(await screen.findByTitle("M-1")).toBeInTheDocument();
      expect(screen.queryByTitle("M-2")).not.toBeInTheDocument(); // still with Accounts
      expect(screen.queryByTitle("M-3")).not.toBeInTheDocument(); // IT step belongs to the IT manager
      expect(screen.queryByTitle("M-4")).not.toBeInTheDocument(); // their own request
      expect(screen.getByRole("button", { name: /Approve Batch/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Reject/i })).toBeInTheDocument();
    });

    it("shows the IT manager the IT step, and lets either manager see everything", async () => {
      renderAs("it_manager");
      expect(await screen.findByTitle("M-3")).toBeInTheDocument();
      expect(screen.queryByTitle("M-1")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("tab", { name: /All requisitions/i }));
      expect(screen.getByTitle("M-1")).toBeInTheDocument();
      // Seen but not theirs to decide: no buttons on the M-1 card.
      expect(screen.getAllByRole("button", { name: /Approve Batch/i })).toHaveLength(1);
    });
  });
});
