export type PageFetchResult<T> = {
  data: readonly T[] | null | undefined;
  error?: unknown | null;
};

/**
 * Reads every server page using inclusive range boundaries.
 * Query filters and ordering remain owned by the caller.
 */
export async function fetchAllPages<T>(
  loadPage: (from: number, to: number) => PromiseLike<PageFetchResult<T>>,
  pageSize = 500,
): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new Error("O tamanho da página deve ser um inteiro positivo.");
  }

  const all: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await loadPage(from, from + pageSize - 1);
    if (error) throw error;
    const page = data ? Array.from(data) : [];
    all.push(...page);
    if (page.length < pageSize) return all;
  }
}
