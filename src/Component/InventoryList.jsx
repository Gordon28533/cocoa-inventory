import React, { useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { useAuth } from "../Context/AuthContext.js";
import ConfirmDialog from "./ui/ConfirmDialog.jsx";
import InventoryForm from "./InventoryForm.jsx";
import ModalCard from "./ui/ModalCard.jsx";
import StateNotice from "./ui/StateNotice.jsx";
import StatusBadge from "./ui/StatusBadge.jsx";
import { api } from "../utils/api.js";
import { formatDate } from "../utils/formatDate.js";

const getStockStatus = (quantity) => {
  if (quantity <= 10) {
    return { label: "Low", variant: "danger" };
  }

  if (quantity <= 30) {
    return { label: "Medium", variant: "warning" };
  }

  return { label: "Good", variant: "success" };
};

const InventoryList = ({ inventory, setInventory, onEditItem }) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState("name");
  const { role: userRole } = useAuth();
  const [showAddModal, setShowAddModal] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackTone, setFeedbackTone] = useState("neutral");
  const [deleteItem, setDeleteItem] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const lowStockItems = inventory.filter((item) => item.quantity <= 10);

  const filteredInventory = inventory
    .filter((item) =>
      item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.type.toLowerCase().includes(searchTerm.toLowerCase())
    )
    .sort((left, right) => {
      switch (sortBy) {
        case "name":
          return left.name.localeCompare(right.name);
        case "category":
          return left.category.localeCompare(right.category);
        case "quantity":
          return right.quantity - left.quantity;
        case "type":
          return left.type.localeCompare(right.type);
        default:
          return 0;
      }
    });

  const showFeedback = (message, tone = "neutral") => {
    setFeedbackMessage(message);
    setFeedbackTone(tone);
  };

  const handleDelete = async () => {
    if (!deleteItem) {
      return;
    }

    setDeleteLoading(true);

    try {
      await api.deleteItem(deleteItem.id);
      setInventory((previous) => previous.filter((item) => item.id !== deleteItem.id));
      showFeedback(`Item ${deleteItem.name} deleted successfully.`, "success");
      setDeleteItem(null);
    } catch (error) {
      showFeedback(error.message || "Network error. Please try again.", "error");
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <div className="inventory-list">
      <div className="inventory-list__header">
        <div className="section-header">
          <h2>Inventory Management</h2>
          <div className="section-header__actions">
            <span className="summary-text inventory-list__summary">Total Items: {inventory.length}</span>
            {(userRole === "stores" || userRole === "admin") && (
              <button type="button" onClick={() => setShowAddModal(true)} className="btn btn-primary">
                Add Item
              </button>
            )}
          </div>
        </div>

        {feedbackMessage && <StateNotice tone={feedbackTone} onDismiss={() => setFeedbackMessage("")}>{feedbackMessage}</StateNotice>}

        <div className="toolbar-row inventory-list__toolbar">
          <label className="toolbar-field inventory-list__toolbar-field">
            <span>Search</span>
            <input
              type="text"
              placeholder="Search items..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
          </label>

          <label className="toolbar-field inventory-list__toolbar-field">
            <span>Sort by</span>
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
              <option value="name">Name</option>
              <option value="category">Category</option>
              <option value="type">Type</option>
              <option value="quantity">Quantity</option>
            </select>
          </label>
        </div>
      </div>

      {/* A compact inline notice, not a banner. This used to carry the
          "stock-alert" class, which is the StockAlert component's own — the
          two share no markup, so the shared name meant each was styled by the
          other's rules. It now has a class of its own.
          The item names sit on one line rather than in a bulleted list: this
          sits directly above the table that already lists every item, so its
          job is to say how many need attention, not to repeat the table. */}
      {lowStockItems.length > 0 && (
        <div className="inventory-lowstock" role="status">
          <span className="inventory-lowstock__count">
            {lowStockItems.length} low
          </span>
          <span className="inventory-lowstock__names">
            {lowStockItems.map((i) => `${i.name} (${i.quantity})`).join(", ")}
          </span>
        </div>
      )}

      {filteredInventory.length === 0 ? (
        <div className="inventory-empty-state">
          <StateNotice>No items match the current search. Try adjusting the filters.</StateNotice>
        </div>
      ) : (
        <div className="table-shell">
          <table>
            <caption className="sr-only">
              Inventory items with category, type, quantity, stock status, and available actions.
            </caption>
            <thead>
              <tr>
                <th scope="col">Item Name</th>
                <th scope="col">Category</th>
                <th scope="col">Type</th>
                <th scope="col">Quantity</th>
                <th scope="col">Status</th>
                <th scope="col">Last Updated</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredInventory.map((item) => {
                const stockStatus = getStockStatus(item.quantity);

                return (
                  <tr key={item.id}>
                    <td>
                      <div>
                        <strong>
                          <Link className="inventory-item-link" to={`/inventory/${item.id}`}>
                            {item.name}
                          </Link>
                        </strong>
                        <div className="inventory-item-meta">ID: {item.id}</div>
                      </div>
                    </td>
                    <td>
                      <span className="inventory-category-chip">{item.category}</span>
                    </td>
                    <td>{item.type}</td>
                    <td>
                      <strong className="inventory-quantity">{item.quantity}</strong>
                    </td>
                    <td>
                      <StatusBadge label={stockStatus.label} variant={stockStatus.variant} />
                    </td>
                    <td>{formatDate(item.updated_at, "N/A")}</td>
                    <td>
                      {(userRole === "stores" || userRole === "admin") && (
                        <div className="table-actions">
                          <button
                            type="button"
                            onClick={() => onEditItem && onEditItem(item)}
                            className="btn btn-secondary btn-compact"
                            aria-label={`Edit ${item.name}`}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteItem(item)}
                            className="btn btn-danger btn-compact"
                            disabled={deleteLoading}
                            aria-label={`Delete ${item.name}`}
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {showAddModal && (
        <ModalCard title="Add New Item" onClose={() => setShowAddModal(false)}>
          <InventoryForm
            setInventory={setInventory}
            existingIds={inventory.map((entry) => entry.id)}
            onCancel={() => setShowAddModal(false)}
          />
        </ModalCard>
      )}

      {deleteItem && (
        <ConfirmDialog
          title="Confirm Delete"
          message={`Are you sure you want to delete ${deleteItem.name}? This action cannot be undone.`}
          confirmLabel="Yes, Delete"
          isLoading={deleteLoading}
          onConfirm={handleDelete}
          onCancel={() => setDeleteItem(null)}
        />
      )}
    </div>
  );
};

InventoryList.propTypes = {
  inventory: PropTypes.array.isRequired,
  setInventory: PropTypes.func,
  onEditItem: PropTypes.func
};

export default InventoryList;
