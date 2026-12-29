import { describe, expect, it } from "vitest";
import { calcularProporcoesDevolucaoRetificacao } from "@/lib/retificacao-proporcoes";
import type { FolhaEnviadaProporcaoRetificacao } from "@/lib/retificacao-proporcoes";
import type { EventoCicloRetificacao } from "@/lib/frequencia-retificacao";

const folhas: FolhaEnviadaProporcaoRetificacao[] = [
  { id: "f1", unidadeId: "u1", unidadeNome: "Unidade A", tipo: "efetivos", setorId: "s1", setorNome: "Enfermagem" },
  { id: "f2", unidadeId: "u1", unidadeNome: "Unidade A", tipo: "efetivos", setorId: "s1", setorNome: "Enfermagem" },
  { id: "f3", unidadeId: "u1", unidadeNome: "Unidade A", tipo: "contratados", setorId: "s2", setorNome: "Recepção" },
  { id: "f4", unidadeId: "u2", unidadeNome: "Unidade B", tipo: "contratados", setorId: "s2", setorNome: "Recepção" },
  { id: "f5", unidadeId: "u2", unidadeNome: "Unidade B", tipo: "contratados" },
];

const eventos: EventoCicloRetificacao[] = [
  { frequencia_id: "f1", status_novo: "devolvida", created_at: "2026-12-01T00:00:00Z" },
  { frequencia_id: "f1", status_novo: "com_pendencias", created_at: "2026-12-02T00:00:00Z" },
  { frequencia_id: "f4", status_novo: "devolvida", created_at: "2026-12-03T00:00:00Z" },
  { frequencia_id: "fora-do-escopo", status_novo: "devolvida", created_at: "2026-12-03T00:00:00Z" },
];

describe("proporções de devolução das retificações", () => {
  it("compara devoluções com folhas efetivamente enviadas por unidade, setor e tipo", () => {
    const resultado = calcularProporcoesDevolucaoRetificacao(folhas, eventos);

    expect(resultado.folhasEnviadas).toBe(5);
    expect(resultado.folhasDevolvidas).toBe(2);
    expect(resultado.percentualGeral).toBe(40);
    expect(resultado.unidades).toEqual([
      { id: "u2", nome: "Unidade B", enviadas: 2, devolvidas: 1, percentual: 50 },
      { id: "u1", nome: "Unidade A", enviadas: 3, devolvidas: 1, percentual: expect.closeTo(100 / 3, 10) },
    ]);
    expect(resultado.setores).toEqual([
      { id: "s1", nome: "Enfermagem", enviadas: 2, devolvidas: 1, percentual: 50 },
      { id: "s2", nome: "Recepção", enviadas: 2, devolvidas: 1, percentual: 50 },
      { id: "sem-setor", nome: "Sem setor", enviadas: 1, devolvidas: 0, percentual: 0 },
    ]);
    expect(resultado.tipos).toEqual([
      { id: "efetivos", nome: "Efetivos", enviadas: 2, devolvidas: 1, percentual: 50 },
      { id: "contratados", nome: "Contratados", enviadas: 3, devolvidas: 1, percentual: expect.closeTo(100 / 3, 10) },
    ]);
  });

  it("não duplica folhas nem devoluções repetidas e não divide por zero", () => {
    const resultado = calcularProporcoesDevolucaoRetificacao(
      [...folhas, folhas[0]],
      eventos,
    );

    expect(resultado.folhasEnviadas).toBe(5);
    expect(resultado.folhasDevolvidas).toBe(2);
    expect(calcularProporcoesDevolucaoRetificacao([], eventos).percentualGeral).toBeNull();
  });

  it("não considera eventos de folhas que não fazem parte do conjunto enviado", () => {
    const resultado = calcularProporcoesDevolucaoRetificacao(
      [folhas[1]],
      eventos,
    );

    expect(resultado.folhasEnviadas).toBe(1);
    expect(resultado.folhasDevolvidas).toBe(0);
    expect(resultado.percentualGeral).toBe(0);
  });
});
