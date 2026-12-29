import { describe, expect, it } from "vitest";
import {
  areaSimplesAuditoria,
  fraseSimplesAuditoria,
  mudancasSimplesAuditoria,
} from "./auditoria-linguagem-simples";

const base = {
  ocorrido_em: "2026-12-28T17:32:00.000Z",
  usuario_email: "gestor@exemplo.invalid",
  usuario_id: "u1",
  registro_id: "r1",
  valor_anterior: null,
  valor_novo: null,
  contexto: null,
};

describe("histórico de alterações — linguagem simples", () => {
  it("traduz área e monta frase de alteração com antes/depois", () => {
    const frase = fraseSimplesAuditoria({
      ...base,
      operacao: "update",
      tabela: "frequencias",
      valor_anterior: { status: "enviada" },
      valor_novo: { status: "aprovada" },
    });
    expect(frase).toContain("gestor@exemplo.invalid alterou folha de frequência");
    expect(frase).toContain("situação: enviada → aprovada");
  });

  it("nunca mostra CPF nem salário na frase simples", () => {
    const mudancas = mudancasSimplesAuditoria(
      { cpf: "00000000000", salario_base: 1000 },
      { cpf: "11111111111", salario_base: 2000 },
    );
    const texto = mudancas.join(" ");
    expect(texto).not.toContain("11111111111");
    expect(texto).not.toContain("2000");
    expect(texto).toContain("valor oculto");
  });

  it("cadastro, exclusão, entrada e saída têm frase própria", () => {
    expect(
      fraseSimplesAuditoria({ ...base, operacao: "insert", tabela: "profissionais" }),
    ).toContain("cadastrou um novo registro em cadastro de profissional");
    expect(
      fraseSimplesAuditoria({ ...base, operacao: "delete", tabela: "pendencias" }),
    ).toContain("excluiu um registro de pendência");
    expect(
      fraseSimplesAuditoria({ ...base, operacao: "login", tabela: "_client_action" }),
    ).toContain("entrou no sistema");
  });

  it("autor ausente não vira 'sistema' e tabela nova é humanizada", () => {
    const frase = fraseSimplesAuditoria({
      ...base,
      usuario_email: null,
      usuario_id: null,
      operacao: "update",
      tabela: "public.tabela_nova_x",
      valor_anterior: { a: 1 },
      valor_novo: { a: 2 },
    });
    expect(frase).toContain("autor não identificado");
    expect(areaSimplesAuditoria("public.tabela_nova_x")).toBe("tabela nova x");
  });

  it("resume muitas mudanças sem listar tudo", () => {
    const anterior = { a: 1, b: 1, c: 1, d: 1, e: 1 };
    const novo = { a: 2, b: 2, c: 2, d: 2, e: 2 };
    const mudancas = mudancasSimplesAuditoria(anterior, novo);
    expect(mudancas).toHaveLength(4);
    expect(mudancas[3]).toContain("mais 2 campo(s)");
  });
});
