// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useConfirmedPatchQueue } from "./use-confirmed-patch-queue";
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it("retains failed patches and retries before confirming persistence", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const save = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
  const { result } = renderHook(() => useConfirmedPatchQueue({ enabled: true, save }));
  act(() => result.current.enqueue("a", { value: 0 }));
  await act(async () => { expect(await result.current.flush()).toBe(false); });
  expect(result.current.hasPending()).toBe(true);
  await act(async () => { expect(await result.current.retry()).toBe(true); });
  expect(save).toHaveBeenCalledTimes(2);
  expect(result.current.hasPending()).toBe(false);
});
it("serializes new edits received while the same field is saving", async () => {
  let resolve!: () => void;
  const save = vi.fn().mockImplementationOnce(() => new Promise<void>(r => { resolve = r; })).mockResolvedValue(undefined);
  const { result } = renderHook(() => useConfirmedPatchQueue({ enabled: true, save }));
  act(() => result.current.enqueue("field", { value: 1 }));
  let pending!: Promise<boolean>;
  act(() => { pending = result.current.flush(); });
  act(() => result.current.enqueue("field", { value: 0 }));
  expect(save).toHaveBeenCalledTimes(1);
  await act(async () => { resolve(); expect(await pending).toBe(true); });
  expect(save.mock.calls.map(call => call[0].value)).toEqual([1, 0]);
  expect(result.current.hasPending()).toBe(false);
});
it("cannot confirm retained patches when saving becomes disabled", async () => {
  const save = vi.fn(async () => {});
  const { result, rerender } = renderHook(({ enabled }) => useConfirmedPatchQueue({ enabled, save }), { initialProps: { enabled: true } });
  act(() => result.current.enqueue("a", 1));
  rerender({ enabled: false });
  await act(async () => { expect(await result.current.flush()).toBe(false); });
  expect(save).not.toHaveBeenCalled();
  expect(result.current.hasPending()).toBe(true);
});
