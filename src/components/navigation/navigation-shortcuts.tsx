import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Clock3, Star, type LucideIcon } from "lucide-react";
import { emptyNavigationPreferences, parseNavigationPreferences } from "@/lib/navigation-shortcuts";

export type ShortcutItem = { to: string; label: string; icon: LucideIcon; group: string };

export function useNavigationShortcuts(
  userId: string | undefined,
  pathname: string,
  items: ShortcutItem[],
  onSearchShortcut: () => void,
) {
  const key = userId ? `hsm:navigation:v1:${userId}` : "";
  const [saved, setSaved] = useState(() => ({ key: "", ...emptyNavigationPreferences() }));
  const activeRoute = items.filter(item => item.to === "/" ? pathname === "/" : pathname === item.to || pathname.startsWith(item.to + "/"))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to;

  useEffect(() => {
    let preferences = emptyNavigationPreferences();
    try { if (key) preferences = parseNavigationPreferences(localStorage.getItem(key)); } catch { /* Optional browser preferences. */ }
    setSaved({ key, ...preferences });
  }, [key]);

  useEffect(() => {
    if (!key || !activeRoute) return;
    setSaved(previous => previous.key !== key || previous.recent[0] === activeRoute ? previous : {
      ...previous, recent: [activeRoute, ...previous.recent.filter(path => path !== activeRoute)].slice(0, 5),
    });
  }, [key, activeRoute, saved.key]);

  useEffect(() => {
    if (!key || saved.key !== key) return;
    try { localStorage.setItem(key, JSON.stringify({ favorites: saved.favorites, recent: saved.recent })); } catch { /* Navigation still works without storage. */ }
  }, [key, saved]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.isComposing && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onSearchShortcut();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onSearchShortcut]);

  const preferences = saved.key === key ? saved : emptyNavigationPreferences();
  // Resolve every stored path through the current permissions; never navigate from raw storage.
  const resolve = (paths: string[]) => paths.flatMap(path => items.find(item => item.to === path) ?? []);
  const toggleFavorite = (path: string) => {
    if (!key || !items.some(item => item.to === path)) return;
    setSaved(previous => previous.key !== key ? previous : {
      ...previous,
      favorites: previous.favorites.includes(path) ? previous.favorites.filter(item => item !== path) : [path, ...previous.favorites].slice(0, 8),
    });
  };
  return { favorites: resolve(preferences.favorites), recent: resolve(preferences.recent), toggleFavorite };
}

export function NavigationQuickLinks({ favorites, recent, onNavigate }: {
  favorites: ShortcutItem[]; recent: ShortcutItem[]; onNavigate: () => void;
}) {
  if (!favorites.length && !recent.length) return null;
  return <div className="mb-3 space-y-2 border-b border-border/60 pb-3">
    {[{ label: "Meus favoritos", Icon: Star, items: favorites }, { label: "Acessos recentes", Icon: Clock3, items: recent.slice(0, 3) }].map(section => section.items.length > 0 && (
      <div key={section.label}>
        <p className="flex items-center gap-2 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          <section.Icon className="h-3 w-3" />{section.label}
        </p>
        {section.items.map(item => <Link key={item.to} to={item.to} onClick={onNavigate}
          className="sb-item flex min-h-9 items-center gap-2 rounded-md px-2.5 py-1.5 text-sm">
          <item.icon className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{item.label}</span>
        </Link>)}
      </div>
    ))}
  </div>;
}
