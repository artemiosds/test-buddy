import { describe, expect, it } from "vitest";
import { countActiveFilterValues } from "./gestao-pessoas-presentation";

describe("countActiveFilterValues", () => {
  it("returns zero for the default all-options state", () => {
    expect(countActiveFilterValues(["__all__", "__all__", "__all__"])).toBe(0);
  });
  it("counts one selected unit", () => {
    expect(countActiveFilterValues(["unit-1", "__all__", "__all__"])).toBe(1);
  });
  it("counts each active unit, sector and job filter", () => {
    expect(countActiveFilterValues(["unit-1", "sector-2", "job-3"])).toBe(3);
  });
  it("ignores unset values and the all-options sentinel", () => {
    expect(countActiveFilterValues([undefined, null, "", "__all__", "sector-2"])).toBe(1);
  });
});
