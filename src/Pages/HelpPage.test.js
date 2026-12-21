import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HelpPage from "./HelpPage.js";
import { useAuth } from "../Context/AuthContext.js";

jest.mock("../Context/AuthContext.js", () => ({ useAuth: jest.fn() }));

describe("HelpPage", () => {
  it("shows only Basics and the signed-in role's own guide", () => {
    useAuth.mockReturnValue({ role: "stores" });
    render(<HelpPage />);
    expect(screen.getByRole("tab", { name: "Stores" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Issue approved items")).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Basics", "Stores"]);

    userEvent.click(screen.getByRole("tab", { name: "Basics" }));
    expect(screen.getByText("Sign in")).toBeInTheDocument();
  });

  it("shows managers only the Managers guide", () => {
    useAuth.mockReturnValue({ role: "account_manager" });
    render(<HelpPage />);
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Basics", "Managers"]);
  });

  it("falls back to Basics for an unknown role", () => {
    useAuth.mockReturnValue({ role: "guest" });
    render(<HelpPage />);
    expect(screen.getByRole("tab", { name: "Basics" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tab")).toHaveLength(1);
  });
});
