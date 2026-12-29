export type NavigationPreferences = { favorites: string[]; recent: string[] };
export const emptyNavigationPreferences = (): NavigationPreferences => ({ favorites: [], recent: [] });

/** Stored paths are preferences only; callers must resolve them against permitted menu items. */
export function parseNavigationPreferences(raw: string | null): NavigationPreferences {
  try {
    const value = JSON.parse(raw ?? "null");
    const paths = (items: unknown, limit: number): string[] => Array.isArray(items)
      ? [...new Set(items.filter((p): p is string => typeof p === "string" && p.startsWith("/") && !p.startsWith("//") && p.length < 200))].slice(0, limit)
      : [];
    return { favorites: paths(value?.favorites, 8), recent: paths(value?.recent, 5) };
  } catch {
    return emptyNavigationPreferences();
  }
}

export function normalizeNavigationSearch(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}
export function matchesNavigationSearch(label: string, group: string, query: string): boolean {
  const normalizedQuery = normalizeNavigationSearch(query);
  if (!normalizedQuery) return true;
  const target = normalizeNavigationSearch(`${label} ${group}`);
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  return tokens.every((token) => target.includes(token));
}
