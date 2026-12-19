// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import JourneyStrip, { REPLAY_STEP_MS } from "../src/shell/ui/JourneyStrip.tsx";

const JOURNEY = {
  scenarioId: "EX-QA-2",
  title: "다시 와서 로그인하기",
  steps: [
    { stateId: "Default", caption: "열기" },
    { stateId: "Empty", caption: "실수" },
    { stateId: "Default", caption: "다시 열기" },
  ],
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const current = () =>
  screen
    .getAllByRole("button")
    .find((button) => button.getAttribute("aria-current") === "step")
    ?.textContent;

describe("여정 줄", () => {
  it("단계를 누르면 그 상태를 비춰요", () => {
    const onStepSelect = vi.fn();
    render(
      <JourneyStrip
        journey={JOURNEY}
        focusedStateId="Empty"
        onStepSelect={onStepSelect}
      />,
    );

    expect(current()).toBe("실수");
    fireEvent.click(screen.getByRole("button", { name: "다시 열기" }));
    expect(onStepSelect).toHaveBeenCalledWith("Default");
  });

  it("재생하면 첫 단계부터 차례로 비추고 끝에서 멈춰요", () => {
    const onStepSelect = vi.fn();
    render(
      <JourneyStrip
        journey={JOURNEY}
        focusedStateId={null}
        onStepSelect={onStepSelect}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "여정 처음부터 재생" }));
    expect(onStepSelect).toHaveBeenLastCalledWith("Default");
    expect(current()).toBe("열기");

    act(() => void vi.advanceTimersByTime(REPLAY_STEP_MS));
    expect(onStepSelect).toHaveBeenLastCalledWith("Empty");
    expect(current()).toBe("실수");

    act(() => void vi.advanceTimersByTime(REPLAY_STEP_MS));
    // 같은 상태가 두 번 나와도 지금 단계를 따라가요
    expect(current()).toBe("다시 열기");

    act(() => void vi.advanceTimersByTime(REPLAY_STEP_MS));
    expect(onStepSelect).toHaveBeenCalledTimes(3);
    expect(
      screen
        .getByRole("button", { name: "여정 처음부터 재생" })
        .getAttribute("aria-pressed"),
    ).toBe("false");
  });

  it("재생 중에 멈추거나 단계를 누르면 재생을 그쳐요", () => {
    const onStepSelect = vi.fn();
    render(
      <JourneyStrip
        journey={JOURNEY}
        focusedStateId={null}
        onStepSelect={onStepSelect}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "여정 처음부터 재생" }));
    fireEvent.click(screen.getByRole("button", { name: "여정 재생 멈추기" }));
    act(() => void vi.advanceTimersByTime(REPLAY_STEP_MS * 3));
    expect(onStepSelect).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "여정 처음부터 재생" }));
    fireEvent.click(screen.getByRole("button", { name: "실수" }));
    act(() => void vi.advanceTimersByTime(REPLAY_STEP_MS * 3));
    expect(onStepSelect.mock.calls.map(([id]) => id)).toEqual([
      "Default",
      "Default",
      "Empty",
    ]);
  });
});
