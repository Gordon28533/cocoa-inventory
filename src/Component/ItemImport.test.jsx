import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ItemImport from "./ItemImport.jsx";
import { api } from "../utils/api.js";

jest.mock("../utils/api.js", () => ({
  api: { importItems: jest.fn(), getItems: jest.fn() }
}));

const csvFile = (text) => {
  const file = new File([text], "stock.csv", { type: "text/csv" });
  file.text = () => Promise.resolve(text);
  return file;
};

const CSV = "Stock Code,Description,Group,Item Type,Qty\nCMC-1,Pen,Stationery,Office,5\nCMC-2,Ink,Stationery,Office,2\n";

describe("ItemImport", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    api.getItems.mockResolvedValue([]);
  });

  const upload = async () => {
    const setInventory = jest.fn();
    const setNotification = jest.fn();
    const { container } = render(<ItemImport setInventory={setInventory} setNotification={setNotification} />);
    fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [csvFile(CSV)] } });
    await screen.findByText(/2 items found/);
    return { setInventory, setNotification };
  };

  it("auto-matches columns and dry-runs without saving", async () => {
    api.importItems.mockResolvedValue({
      dryRun: true,
      summary: { total: 2, added: 1, updated: 0, skipped: 1, errors: 0 },
      rows: [
        { row: 1, id: "CMC-1", status: "new", messages: [] },
        { row: 2, id: "CMC-2", status: "skip", messages: ["Already exists: will be skipped"] }
      ]
    });
    await upload();

    expect(screen.getByLabelText(/Item ID/)).toHaveValue("0");
    fireEvent.click(screen.getByRole("button", { name: /check file/i }));

    await screen.findByText(/1 to add, 0 to update, 1 skipped/);
    expect(api.importItems).toHaveBeenCalledWith(expect.objectContaining({ dryRun: true, updateExisting: false, fileName: "stock.csv" }));
    expect(api.importItems.mock.calls[0][0].rows[0]).toEqual({
      id: "CMC-1", name: "Pen", category: "Stationery", type: "Office", quantity: "5"
    });
  });

  it("blocks the import and shows problem rows when the server finds errors", async () => {
    const err = Object.assign(new Error("1 row(s) have problems. Nothing was imported"), {
      data: {
        summary: { total: 2, added: 1, updated: 0, skipped: 0, errors: 1 },
        rows: [
          { row: 1, id: "CMC-1", status: "new", messages: [] },
          { row: 2, id: "", status: "error", messages: ["Item ID is required"] }
        ]
      }
    });
    api.importItems.mockRejectedValue(err);
    await upload();
    fireEvent.click(screen.getByRole("button", { name: /check file/i }));

    await screen.findByText("Item ID is required");
    expect(screen.queryByRole("button", { name: /^Import \d/ })).not.toBeInTheDocument();
  });

  it("only saves after the dry run, then refreshes the inventory", async () => {
    api.importItems
      .mockResolvedValueOnce({ summary: { total: 2, added: 2, updated: 0, skipped: 0, errors: 0 }, rows: [] })
      .mockResolvedValueOnce({ summary: { total: 2, added: 2, updated: 0, skipped: 0, errors: 0 }, rows: [] });
    api.getItems.mockResolvedValue([{ id: "CMC-1" }]);
    const { setInventory, setNotification } = await upload();

    fireEvent.click(screen.getByRole("button", { name: /check file/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Import 2 item(s)" }));

    await waitFor(() => expect(setInventory).toHaveBeenCalledWith([{ id: "CMC-1" }]));
    expect(api.importItems.mock.calls[1][0].dryRun).toBe(false);
    expect(setNotification).toHaveBeenCalledWith(expect.objectContaining({ tone: "success" }));
  });

  it("rejects unsupported file types", async () => {
    const { container } = render(<ItemImport setInventory={jest.fn()} />);
    fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [new File(["x"], "old.xls")] } });
    expect(await screen.findByText(/choose an .xlsx or .csv/i)).toBeInTheDocument();
  });
});
