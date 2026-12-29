type FilterValue = string | null | undefined;

/** Counts only real choices; "__all__" is the existing no-filter sentinel. */
export function countActiveFilterValues(values: readonly FilterValue[]): number {
  return values.filter((value) => Boolean(value) && value !== "__all__").length;
}
