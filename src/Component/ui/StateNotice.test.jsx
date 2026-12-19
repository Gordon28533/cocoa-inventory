import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import StateNotice from "./StateNotice.jsx";
import { MESSAGE_AUTO_DISMISS_MS } from "../../config/constants.js";

describe("StateNotice auto-dismiss", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("dismisses itself after the shared timeout", () => {
    const onDismiss = jest.fn();
    render(<StateNotice tone="success" onDismiss={onDismiss}>Saved</StateNotice>);

    act(() => { jest.advanceTimersByTime(MESSAGE_AUTO_DISMISS_MS - 1); });
    expect(onDismiss).not.toHaveBeenCalled();

    act(() => { jest.advanceTimersByTime(1); });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("can still be closed by hand", () => {
    const onDismiss = jest.fn();
    render(<StateNotice onDismiss={onDismiss}>Saved</StateNotice>);

    fireEvent.click(screen.getByRole("button", { name: /dismiss message/i }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("restarts the countdown when the message changes", () => {
    const onDismiss = jest.fn();
    const { rerender } = render(<StateNotice onDismiss={onDismiss}>First</StateNotice>);

    act(() => { jest.advanceTimersByTime(3000); });
    rerender(<StateNotice onDismiss={onDismiss}>Second</StateNotice>);
    act(() => { jest.advanceTimersByTime(3000); });
    expect(onDismiss).not.toHaveBeenCalled();

    act(() => { jest.advanceTimersByTime(1000); });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("leaves persistent notices (no onDismiss) alone", () => {
    render(<StateNotice>Loading…</StateNotice>);
    act(() => { jest.advanceTimersByTime(60000); });

    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
