import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HelpPage from "./HelpPage.js";
import { useAuth } from "../Context/AuthContext.js";

jest.mock("../Context/AuthContext.js", () => ({ useAuth: jest.fn() }));

describe("HelpPage", () => {
  it("opens on the signed-in role's tab and switches tabs", () => {
    useAuth.mockReturnValue({ role: "stores" });
    render(<HelpPage />);
    expect(screen.getByRole("tab", { name: "Stores" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Issue approved items")).toBeInTheDocument();

    userEvent.click(screen.getByRole("tab", { name: "Staff" }));
    expect(screen.getByText("Raise a requisition")).toBeInTheDocument();
  });

  it("falls back to Basics for an unknown role", () => {
    useAuth.mockReturnValue({ role: "guest" });
    render(<HelpPage />);
    expect(screen.getByRole("tab", { name: "Basics" })).toHaveAttribute("aria-selected", "true");
  });
});
