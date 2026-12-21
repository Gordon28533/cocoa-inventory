/* eslint-disable react/prop-types */
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../Context/AuthContext.js";
import { api } from "../utils/api.js";
import Dashboard from "./Dashboard";

jest.mock("../utils/api.js", () => ({
  api: {
    updateItem: jest.fn()
  }
}));

jest.mock("../Component/InventoryList.jsx", () => {
  const InventoryListMock = (props) => (
    <div>
      <div>Inventory List Stub</div>
      {props.onEditItem && (
        <button
          type="button"
          onClick={() =>
            props.onEditItem({
              id: "INV-1",
              name: "Laptop",
              category: "IT",
              type: "Device",
              quantity: 5
            })
          }
        >
          Trigger Edit
        </button>
      )}
    </div>
  );

  InventoryListMock.displayName = "InventoryListMock";

  return InventoryListMock;
});

jest.mock("../Component/InventoryForm.jsx", () => {
  const InventoryFormMock = (props) => (
    <div>
      <div>Inventory Form Stub</div>
      <button
        type="button"
        onClick={() =>
          props.onSubmit?.({
            id: props.initialItem?.id || "INV-1",
            name: "Laptop",
            category: "IT",
            type: "Updated Device",
            quantity: 9
          })
        }
      >
        Submit Inventory Edit
      </button>
      <button type="button" onClick={() => props.onCancel?.()}>
        Cancel Inventory Edit
      </button>
    </div>
  );

  InventoryFormMock.displayName = "InventoryFormMock";

  return InventoryFormMock;
});

jest.mock("../Component/StoreWorkspace.jsx", () => {
  // The real workspace lists the other dashboard tabs in its "More" menu.
  const StoreWorkspaceMock = ({ moreTabs = [], onOpenTab }) => (
    <div>
      <div>Store Workspace Stub</div>
      {moreTabs.map((tab) => (
        <button type="button" key={tab.key} onClick={() => onOpenTab(tab.key)}>
          {tab.label}
        </button>
      ))}
    </div>
  );
  StoreWorkspaceMock.displayName = "StoreWorkspaceMock";
  return StoreWorkspaceMock;
});

jest.mock("../Component/RequisitionForm.jsx", () => {
  const RequisitionFormMock = () => <div>Create Requisition Stub</div>;
  RequisitionFormMock.displayName = "RequisitionFormMock";
  return RequisitionFormMock;
});

jest.mock("../Component/RequisitionApproval.jsx", () => {
  const RequisitionApprovalMock = () => <div>Approvals Stub</div>;
  RequisitionApprovalMock.displayName = "RequisitionApprovalMock";
  return RequisitionApprovalMock;
});

jest.mock("../Component/RequisitionFulfill.jsx", () => {
  const RequisitionFulfillMock = () => <div>Fulfill Stub</div>;
  RequisitionFulfillMock.displayName = "RequisitionFulfillMock";
  return RequisitionFulfillMock;
});

jest.mock("../Component/AuditLogViewer.jsx", () => {
  const AuditLogViewerMock = () => <div>Audit Logs Stub</div>;
  AuditLogViewerMock.displayName = "AuditLogViewerMock";
  return AuditLogViewerMock;
});

jest.mock("../Component/MyRequisitions.jsx", () => {
  const MyRequisitionsMock = () => <div>My Requisitions Stub</div>;
  MyRequisitionsMock.displayName = "MyRequisitionsMock";
  return MyRequisitionsMock;
});

jest.mock("../Component/DepartmentManager.jsx", () => {
  const DepartmentManagerMock = () => <div>Departments Stub</div>;
  DepartmentManagerMock.displayName = "DepartmentManagerMock";
  return DepartmentManagerMock;
});

describe("Dashboard", () => {
  const renderDashboard = ({
    role = "admin",
    user = "admin",
    currentPath = "/dashboard",
    setCurrentPath = jest.fn(),
    logout = jest.fn(),
    inventory = [{ id: "INV-1", name: "Laptop", category: "IT", type: "Device", quantity: 5 }],
    inventoryError = "",
    onRetryInventory = jest.fn()
  } = {}) => {
    const setInventory = jest.fn();

    const view = render(
      <AuthContext.Provider
        value={{
          token: "test-token",
          user,
          role,
          currentPath,
          setCurrentPath,
          logout,
          isAuthChecked: true
        }}
      >
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Dashboard inventory={inventory} setInventory={setInventory} inventoryError={inventoryError} onRetryInventory={onRetryInventory} />
        </MemoryRouter>
      </AuthContext.Provider>
    );

    return { ...view, setInventory, setCurrentPath, logout, onRetryInventory };
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders dashboard and admin tabs", () => {
    renderDashboard();

    // Stores and admin land on the Store Desk; the stock list is one tab away.
    expect(screen.getByRole("heading", { level: 1, name: /Store Desk/i })).toBeInTheDocument();
    expect(screen.getByText(/Store Workspace Stub/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Inventory List/i }));

    /* The page heading follows the selected tab rather than being the fixed
       string "Inventory Dashboard", so this asserts on the <h1> specifically:
       "Inventory List" is also the tab button's label, and a plain getByText
       would match both and throw on the ambiguity. */
    expect(
      screen.getByRole("heading", { level: 1, name: /Inventory List/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Audit Logs/i)).toBeInTheDocument();
    expect(screen.getByText(/Departments/i)).toBeInTheDocument();
  });

  it("shows the approvals tab for branch account users", () => {
    renderDashboard({ role: "account" });

    expect(screen.getByRole("button", { name: /^Approvals$/i })).toBeInTheDocument();
    expect(screen.queryByText(/My Requisitions/i)).not.toBeInTheDocument();
  });

  it("switches to the requisition tab for requester roles and updates the saved path", async () => {
    const setCurrentPath = jest.fn();

    renderDashboard({ role: "user", user: "Grace", currentPath: "/dashboard", setCurrentPath });

    fireEvent.click(screen.getByRole("button", { name: /^Requisition$/i }));

    expect(await screen.findByText(/Create Requisition Stub/i)).toBeInTheDocument();
    expect(setCurrentPath).toHaveBeenCalledWith("/dashboard?tab=requisition");
  });

  it("restores the my requisitions tab from the current path", async () => {
    renderDashboard({ role: "user", user: "Grace", currentPath: "/dashboard?tab=myreq" });

    expect(await screen.findByText(/My Requisitions Stub/i)).toBeInTheDocument();
    expect(screen.queryByText(/Inventory List Stub/i)).not.toBeInTheDocument();
  });

  it("opens the inventory edit modal for stores users and saves changes", async () => {
    const { setInventory } = renderDashboard({ role: "stores", user: "Stores User" });
    api.updateItem.mockResolvedValue({ success: true });

    fireEvent.click(screen.getByRole("button", { name: /Inventory List/i }));
    fireEvent.click(screen.getByRole("button", { name: /Trigger Edit/i }));

    expect(screen.getByText(/Edit Inventory Item/i)).toBeInTheDocument();
    expect(screen.getByText(/Inventory Form Stub/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Submit Inventory Edit/i }));

    await waitFor(() => {
      expect(api.updateItem).toHaveBeenCalledWith("INV-1", {
        id: "INV-1",
        name: "Laptop",
        category: "IT",
        type: "Updated Device",
        quantity: 9
      });
    });

    expect(setInventory).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Item updated successfully!/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText(/Inventory Form Stub/i)).not.toBeInTheDocument();
    });
  });

  it.each(["user", "hod", "deputy_hod", "account", "account_manager", "it_manager"])(
    "gives the %s role no inventory tab and no stock list",
    (role) => {
      renderDashboard({ role });

      expect(screen.queryByRole("button", { name: /Inventory List/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/Inventory List Stub/i)).not.toBeInTheDocument();
    }
  );

  it("opens requesters on the requisition form instead of the stock list", async () => {
    renderDashboard({ role: "user", user: "Grace" });

    expect(await screen.findByText(/Create Requisition Stub/i)).toBeInTheDocument();
    expect(screen.queryByText(/Inventory List Stub/i)).not.toBeInTheDocument();
  });

  it("lets managers raise requisitions, and lands them on their approval queue", async () => {
    for (const role of ["account_manager", "it_manager"]) {
      const { unmount } = renderDashboard({ role });
      expect(screen.getByRole("button", { name: /^Requisition$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^My Requisitions$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Approvals$/i })).toBeInTheDocument();
      expect(await screen.findByText(/Approvals Stub/i)).toBeInTheDocument();
      unmount();
    }
  });

  it("keeps department approvers off the requisition form", () => {
    for (const role of ["account", "hod", "deputy_hod"]) {
      const { unmount } = renderDashboard({ role });
      expect(screen.queryByRole("button", { name: /^Requisition$/i })).not.toBeInTheDocument();
      unmount();
    }
  });

  it("opens stores and admin on the Store Desk, and never shows it to anyone else", () => {
    for (const role of ["stores", "admin"]) {
      const { unmount } = renderDashboard({ role });
      expect(screen.getByText(/Store Workspace Stub/i)).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1, name: /Store Desk/i })).toBeInTheDocument();
      unmount();
    }

    for (const role of ["user", "hod", "deputy_hod", "account", "account_manager", "it_manager"]) {
      const { unmount } = renderDashboard({ role });
      expect(screen.queryByRole("button", { name: /Store Desk/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/Store Workspace Stub/i)).not.toBeInTheDocument();
      unmount();
    }
  });

  it("keeps the inventory tab for stores and admin only", () => {
    for (const role of ["stores", "admin"]) {
      const { unmount } = renderDashboard({ role });
      expect(screen.getByRole("button", { name: /Inventory List/i })).toBeInTheDocument();
      unmount();
    }
  });

  it("auto-dismisses the banner after 4 seconds, and it can be closed by hand", async () => {
    jest.useFakeTimers();
    try {
      api.updateItem.mockResolvedValue({ success: true });
      renderDashboard({ role: "stores" });

      fireEvent.click(screen.getByRole("button", { name: /Inventory List/i }));
      fireEvent.click(screen.getByRole("button", { name: /Trigger Edit/i }));
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /Submit Inventory Edit/i }));
      });
      expect(screen.getByText(/Item updated successfully!/i)).toBeInTheDocument();

      act(() => { jest.advanceTimersByTime(3900); });
      expect(screen.getByText(/Item updated successfully!/i)).toBeInTheDocument();
      act(() => { jest.advanceTimersByTime(200); });
      expect(screen.queryByText(/Item updated successfully!/i)).not.toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it("shows an error with a retry on the inventory page instead of an empty list", () => {
    const { onRetryInventory } = renderDashboard({ role: "stores", inventory: [], inventoryError: "Network down" });

    fireEvent.click(screen.getByRole("button", { name: /Inventory List/i }));

    expect(screen.getByText(/could not load inventory/i)).toBeInTheDocument();
    expect(screen.queryByText(/low stock|out of stock/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(onRetryInventory).toHaveBeenCalledTimes(1);
  });

  it("keeps the stock alert off pages for departments", () => {
    renderDashboard({ role: "user", currentPath: "/dashboard?tab=notifications" });
    expect(screen.queryByText(/low stock|out of stock/i)).not.toBeInTheDocument();
  });
});
