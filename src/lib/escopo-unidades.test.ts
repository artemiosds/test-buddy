import { describe, expect, it } from "vitest";
import {
  aplicarEscopoUnidades,
  idsDoEscopo,
  intersectarUnidadeSolicitada,
  resolverEscopoUnidades,
  unidadeDentroDoEscopo,
} from "./escopo-unidades";

describe("escopo de unidades tipado (GLOBAL | UNIDADES | NENHUMA)", () => {
  it("MASTER é GLOBAL mesmo com vínculos cadastrados", () => {
    expect(resolverEscopoUnidades({ is_master: true, perfil_codigo: "MASTER", unidades: ["u1"] }))
      .toEqual({ tipo: "GLOBAL" });
    expect(resolverEscopoUnidades({ perfil_codigo: "ADMINISTRADOR_MASTER", unidades: [] }))
      .toEqual({ tipo: "GLOBAL" });
    expect(resolverEscopoUnidades({ perfil_codigo: "CONSULTA", acesso_todas_unidades: true, unidades: [] }))
      .toEqual({ tipo: "GLOBAL" });
  });

  it("GESTOR sem vínculo é amplo (GLOBAL), não fica trancado", () => {
    expect(resolverEscopoUnidades({ perfil_codigo: "GESTOR", unidades: [] }))
      .toEqual({ tipo: "GLOBAL" });
    expect(resolverEscopoUnidades({ perfil_codigo: "ADMIN_SMS", unidades: null }))
      .toEqual({ tipo: "GLOBAL" });
  });

  it("vínculo do MASTER restringe inclusive o GESTOR", () => {
    expect(resolverEscopoUnidades({ perfil_codigo: "GESTOR", unidades: ["u1", "u2", "u1"] }))
      .toEqual({ tipo: "UNIDADES", unidadeIds: ["u1", "u2"] });
  });

  it("sem vínculo e sem acesso amplo é NENHUMA, nunca todas", () => {
    for (const perfil of ["CONSULTA", "ADMINISTRATIVO", "DIRETOR_UNIDADE", null]) {
      expect(resolverEscopoUnidades({ perfil_codigo: perfil, unidades: [] }))
        .toEqual({ tipo: "NENHUMA" });
    }
    expect(resolverEscopoUnidades(null)).toEqual({ tipo: "NENHUMA" });
    expect(resolverEscopoUnidades(undefined)).toEqual({ tipo: "NENHUMA" });
  });

  it("idsDoEscopo distingue GLOBAL (null) de NENHUMA ([])", () => {
    expect(idsDoEscopo({ tipo: "GLOBAL" })).toBeNull();
    expect(idsDoEscopo({ tipo: "NENHUMA" })).toEqual([]);
    expect(idsDoEscopo({ tipo: "UNIDADES", unidadeIds: ["u1"] })).toEqual(["u1"]);
  });

  it("unidade solicitada fora do escopo é recusada", () => {
    const escopo = resolverEscopoUnidades({ perfil_codigo: "CONSULTA", unidades: ["u1"] });
    expect(unidadeDentroDoEscopo(escopo, "u1")).toBe(true);
    expect(unidadeDentroDoEscopo(escopo, "u2")).toBe(false);
    expect(intersectarUnidadeSolicitada(escopo, "u2")).toBeUndefined();
    expect(intersectarUnidadeSolicitada(escopo, null)).toBeNull();
    expect(intersectarUnidadeSolicitada({ tipo: "GLOBAL" }, "u9")).toBe("u9");
    expect(intersectarUnidadeSolicitada({ tipo: "NENHUMA" }, "u9")).toBeUndefined();
  });

  it("aplicarEscopoUnidades: GLOBAL sem filtro, UNIDADES in, NENHUMA zero linhas", () => {
    const chamadas: string[] = [];
    const q = {
      in: (coluna: string, valores: string[]) => {
        chamadas.push(`in:${coluna}:${valores.join(",")}`);
        return q;
      },
      eq: (coluna: string, valor: string) => {
        chamadas.push(`eq:${coluna}:${valor}`);
        return q;
      },
    };
    aplicarEscopoUnidades(q, "unidade_id", { tipo: "GLOBAL" });
    aplicarEscopoUnidades(q, "unidade_id", { tipo: "UNIDADES", unidadeIds: ["u1", "u2"] });
    aplicarEscopoUnidades(q, "unidade_id", { tipo: "NENHUMA" });
    aplicarEscopoUnidades(q, "unidade_id", { tipo: "UNIDADES", unidadeIds: ["u1"] }, "u2");
    aplicarEscopoUnidades(q, "unidade_id", { tipo: "GLOBAL" }, "u7");
    expect(chamadas).toEqual([
      "in:unidade_id:u1,u2",
      "in:unidade_id:",
      "in:unidade_id:",
      "eq:unidade_id:u7",
    ]);
  });
});
