// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAutosaveFolha } from "./use-autosave-folha";
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("serial autosave regression", () => {
  it("debounces edits and confirms only after persistence", async () => {
    vi.useFakeTimers();
    const run = vi.fn(async () => true);
    const { result } = renderHook(() => useAutosaveFolha({ enabled: true, run }));
    act(() => { result.current.schedule(); vi.advanceTimersByTime(200); result.current.schedule(); vi.advanceTimersByTime(299); });
    expect(run).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(1); await Promise.resolve(); });
    expect(run).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("saved");
  });
  it("keeps concurrent edits queued and never runs two writes at once", async () => {
    let complete: ((ok: boolean) => void) | undefined;
    const run = vi.fn().mockImplementationOnce(() => new Promise<boolean>((resolve) => { complete = resolve; })).mockResolvedValue(true);
    const { result } = renderHook(() => useAutosaveFolha({ enabled: true, run }));
    let saving: Promise<boolean> | undefined;
    act(() => { saving = result.current.saveNow(); });
    act(() => { result.current.schedule(); });
    expect(run).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("saving");
    await act(async () => { complete?.(true); await saving; });
    expect(run).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("saved");
  });
  it("keeps failed writes pending and supports retry", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const run = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { result } = renderHook(() => useAutosaveFolha({ enabled: true, run }));
    await act(async () => { expect(await result.current.saveNow()).toBe(false); });
    expect(result.current.status).toBe("error");
    expect(result.current.hasPending()).toBe(true);
    await act(async () => { expect(await result.current.retry()).toBe(true); });
    expect(result.current.status).toBe("saved");
    expect(result.current.hasPending()).toBe(false);
    vi.restoreAllMocks();
  });
  it("does not save disabled sheets or invent work on flush", async () => {
    const run = vi.fn(async () => true);
    const { result, rerender } = renderHook(({ enabled }) => useAutosaveFolha({ enabled, run }), { initialProps: { enabled: false } });
    await act(async () => { result.current.schedule(); await result.current.saveNow(); });
    rerender({ enabled: true });
    await act(async () => { await result.current.flush(); });
    expect(run).not.toHaveBeenCalled();
    expect(result.current.status).toBe("idle");
  });
  it("shows queued edits immediately and does not confirm them after permission is revoked", async () => {
    vi.useFakeTimers();
    const run = vi.fn(async () => true);
    const { result, rerender } = renderHook(({ enabled }) => useAutosaveFolha({ enabled, run }), { initialProps: { enabled: true } });
    act(() => result.current.schedule());
    expect(result.current.status).toBe("pending");
    rerender({ enabled: false });
    await act(async () => { expect(await result.current.flush()).toBe(false); });
    expect(run).not.toHaveBeenCalled();
    expect(result.current.hasPending()).toBe(true);
  });
  it("does not label the queue saved when permission changes during a write with another edit queued", async () => {
    let complete!: (value: boolean) => void;
    const run = vi.fn(() => new Promise<boolean>(resolve => { complete = resolve; }));
    const { result, rerender } = renderHook(({ enabled }) => useAutosaveFolha({ enabled, run }), { initialProps: { enabled: true } });
    let saving!: Promise<boolean>;
    act(() => { saving = result.current.saveNow(); result.current.schedule(); });
    rerender({ enabled: false });
    await act(async () => { complete(true); expect(await saving).toBe(false); });
    expect(result.current.status).toBe("error");
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("retries a failed queue on reconnection without concurrent writes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const run = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const { result } = renderHook(() => useAutosaveFolha({ enabled: true, run }));
    await act(async () => { await result.current.saveNow(); });
    await act(async () => { window.dispatchEvent(new Event("online")); window.dispatchEvent(new Event("online")); });
    expect(run).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("saved");
    vi.restoreAllMocks();
  });
});
