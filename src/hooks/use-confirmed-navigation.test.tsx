// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useConfirmedNavigation } from "./use-confirmed-navigation";
afterEach(cleanup);
const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
it("keeps the current professional when persistence fails", async () => {
  const select = vi.fn();
  const { result } = renderHook(() => useConfirmedNavigation({ items, currentId: "a", select, flush: async () => false }));
  await expect(result.current.move(1)).rejects.toThrow("não foram confirmadas");
  expect(select).not.toHaveBeenCalled();
});
it("waits for confirmation and resolves the latest visible destination without duplicate moves", async () => {
  let resolve!: (value: boolean) => void;
  const flush = vi.fn(() => new Promise<boolean>(r => { resolve = r; }));
  const select = vi.fn();
  const { result, rerender } = renderHook(({ visible }) => useConfirmedNavigation({ items: visible, currentId: "a", select, flush }), { initialProps: { visible: items } });
  const moving = result.current.move(1);
  await result.current.move(1);
  expect(select).not.toHaveBeenCalled();
  rerender({ visible: [items[0], items[2]] });
  await act(async () => { resolve(true); await moving; });
  expect(flush).toHaveBeenCalledTimes(1);
  expect(select).toHaveBeenCalledExactlyOnceWith(items[2]);
});
it("does not change a different professional selected during persistence", async () => {
  let resolve!: (value: boolean) => void;
  const select = vi.fn();
  const flush = () => new Promise<boolean>(r => { resolve = r; });
  const { result, rerender } = renderHook(({ id }) => useConfirmedNavigation({ items, currentId: id, select, flush }), { initialProps: { id: "a" } });
  const moving = result.current.move(1);
  rerender({ id: "c" });
  await act(async () => { resolve(true); await moving; });
  expect(select).not.toHaveBeenCalled();
});
