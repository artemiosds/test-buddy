import { describe, expect, it, vi } from "vitest";
import { fetchAllPages } from "./fetch-all-pages";

describe("fetchAllPages", () => {
  it("reads every server page and preserves inclusive boundaries", async () => {
    const records = Array.from({ length: 1201 }, (_, index) => index + 1);
    const loadPage = vi.fn(async (from: number, to: number) => ({
      data: records.slice(from, to + 1),
      error: null,
    }));

    const result = await fetchAllPages(loadPage, 500);

    expect(result).toEqual(records);
    expect(loadPage.mock.calls).toEqual([[0, 499], [500, 999], [1000, 1499]]);
  });

  it("returns an empty list when the server has no rows", async () => {
    const loadPage = vi.fn(async () => ({ data: [], error: null }));
    await expect(fetchAllPages(loadPage)).resolves.toEqual([]);
    expect(loadPage).toHaveBeenCalledTimes(1);
  });

  it("throws the backend error instead of returning a partial result", async () => {
    const backendError = new Error("Falha na consulta");
    const loadPage = vi.fn(async () => ({ data: null, error: backendError }));
    await expect(fetchAllPages(loadPage)).rejects.toBe(backendError);
  });

  it("rejects an invalid page size", async () => {
    const loadPage = vi.fn(async () => ({ data: [], error: null }));
    await expect(fetchAllPages(loadPage, 0)).rejects.toThrow("inteiro positivo");
    expect(loadPage).not.toHaveBeenCalled();
  });
});
