import { describe, expect, it } from "vitest";
import { bloqueadoPorPrazo, emRetificacao } from "./prazo-envio";
import { statusSincronizadoContratados } from "./frequencia-status-sincronizacao";

describe("prazo de envio e retificação", () => {
  const opts = { prazo: "2026-11-26", agora: new Date("2026-11-28T02:00:00Z"), perfilCodigo: "DIRETOR_UNIDADE" };
  it.each(["rascunho", "aprovada", "arquivada", "enviada", "em_analise", null])("mantém bloqueio: %s", statusFolha => {
    expect(bloqueadoPorPrazo({ ...opts, statusFolha })).toBe(true);
  });
  it.each(["devolvida", "com_pendencias", "rejeitada"])("libera retificação: %s", statusFolha => {
    expect(bloqueadoPorPrazo({ ...opts, statusFolha })).toBe(false);
    expect(statusSincronizadoContratados(statusFolha, ["rascunho"], "FOLHA_SALVA")).toBe(statusFolha);
  });
  it("não amplia a permissão a outros perfis", () => {
    expect(bloqueadoPorPrazo({ ...opts, perfilCodigo: "OPERACIONAL_ADM", statusFolha: "devolvida" })).toBe(true);
    expect(bloqueadoPorPrazo({ ...opts, perfilCodigo: "GESTOR", statusFolha: "rascunho" })).toBe(false);
  });
  it("preserva prazo aberto e corte UTC-3", () => {
    expect(bloqueadoPorPrazo({ ...opts, agora: new Date("2026-11-27T02:59:59Z"), statusFolha: "rascunho" })).toBe(false);
    expect(bloqueadoPorPrazo({ ...opts, agora: new Date("2026-11-27T03:00:00Z"), statusFolha: "rascunho" })).toBe(true);
  });
  it("filtra somente setores devolvidos, nunca o rascunho irmão", () => {
    expect(["rascunho", "devolvida", "aprovada", "com_pendencias"].filter(emRetificacao)).toEqual(["devolvida", "com_pendencias"]);
  });
});
