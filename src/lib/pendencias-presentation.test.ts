import { expect, it } from "vitest";
import { ordenarPendenciasPagina } from "./pendencias-presentation";
const items = [
  { id: "a", prioridade: "baixa", prazo: "2026-12-10" },
  { id: "b", prioridade: "critica", prazo: null },
  { id: "c", prioridade: "alta", prazo: "invalid" },
  { id: "d", prioridade: "alta", prazo: "2026-12-11" },
];
it("sorts the current page by priority or deadline without changing source data", () => {
  expect(ordenarPendenciasPagina(items, "prioridade").map(i => i.id)).toEqual(["b", "d", "c", "a"]);
  expect(ordenarPendenciasPagina(items, "prazo").map(i => i.id)).toEqual(["a", "d", "b", "c"]);
  expect(items.map(i => i.id)).toEqual(["a", "b", "c", "d"]);
  expect(ordenarPendenciasPagina(items, "recentes")).toEqual(items);
});
it("keeps equal and unknown priorities stable and tolerates empty pages", () => {
  const equal = [{ id: 1, prioridade: null }, { id: 2, prioridade: null }];
  expect(ordenarPendenciasPagina(equal, "prazo")).toEqual(equal);
  expect(ordenarPendenciasPagina([], "prioridade")).toEqual([]);
});
