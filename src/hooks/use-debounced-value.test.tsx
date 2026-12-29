// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useDebouncedValue } from "./use-debounced-value";
afterEach(() => { cleanup(); vi.useRealTimers(); });
it("keeps rapid typing local and emits only the final remote search", () => {
  vi.useFakeTimers();
  const { result, rerender, unmount } = renderHook(({ search }) => useDebouncedValue(search), { initialProps: { search: "" } });
  rerender({ search: "h" });
  act(() => { vi.advanceTimersByTime(100); });
  rerender({ search: "hospital" });
  act(() => { vi.advanceTimersByTime(249); });
  expect(result.current).toBe("");
  act(() => { vi.advanceTimersByTime(1); });
  expect(result.current).toBe("hospital");
  rerender({ search: "UBS" });
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
