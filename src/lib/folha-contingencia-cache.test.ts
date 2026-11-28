import { describe, expect, it } from "vitest";
import { chaveContingencia, lerContingencia, registrarAlteracoes, retirarConfirmadas, recuperarContingencia } from "./folha-contingencia-cache";

const contexto = { usuarioId: "usuario-a", tipo: "efetivos" as const, competenciaId: "novembro", unidadeId: "unidade-a", setores: ["setor-a"] };
const chave = chaveContingencia(contexto);
const antes = { p: { profissional_id: "p", dias_trabalhados: "10", he_50: "0", status_linha: "pendente" } };
const depois = { p: { ...antes.p, dias_trabalhados: "12", _dirty: true } };
const draft = () => registrarAlteracoes(chave, antes, depois, null);

describe("contingência das folhas", () => {
  it("isola usuário, competência, unidade, tipo e setor", () => {
    for (const c of [{ ...contexto, usuarioId: "b" }, { ...contexto, competenciaId: "dezembro" }, { ...contexto, unidadeId: "b" }, { ...contexto, tipo: "contratados" as const }, { ...contexto, setores: ["b"] }]) expect(chaveContingencia(c)).not.toBe(chave);
    expect(chaveContingencia({ ...contexto, setores: ["b", "a"] })).toBe(chaveContingencia({ ...contexto, setores: ["a", "b"] }));
  });
  it("registra somente campos alterados, sem nomes ou status", () => {
    const d = registrarAlteracoes(chave, antes, { p: { ...depois.p, status_linha: "aprovada" } }, null);
    expect(d.linhas).toEqual({ p: { dias_trabalhados: { base: "10", valor: "12" } } });
  });
  it("preserva a base original durante várias edições", () => {
    const d = registrarAlteracoes(chave, depois, { p: { ...depois.p, dias_trabalhados: "15" } }, draft());
    expect(d.linhas['p']?.['dias_trabalhados']).toEqual({ base: "10", valor: "15" });
  });
  it("recupera 12 dias explicitamente sem alterar o status", () => {
    const r = recuperarContingencia(draft(), antes, () => true);
    expect(r.recuperadas).toBe(1);
    expect(r.linhas['p']).toMatchObject({ dias_trabalhados: "12", status_linha: "pendente", _dirty: true });
  });
  it("não sobrescreve dados mais recentes de outro usuário", () => {
    const atual = { p: { ...antes.p, dias_trabalhados: "14" } };
    const r = recuperarContingencia(draft(), atual, () => true);
    expect(r.recuperadas).toBe(0);
    expect(r.linhas['p']?.dias_trabalhados).toBe("14");
  });
  it("não recupera linhas bloqueadas ou aprovadas", () => {
    expect(recuperarContingencia(draft(), antes, () => false).recuperadas).toBe(0);
  });
  it("não recria profissional removido da folha", () => {
    expect(recuperarContingencia(draft(), {}, () => true).linhas).toEqual({});
  });
  it("mantém a cópia durante falha ou edição em andamento", () => {
    expect(retirarConfirmadas(draft(), depois).linhas['p']).toBeDefined();
    expect(retirarConfirmadas(draft(), antes).linhas['p']).toBeDefined();
  });
  it("limpa somente após confirmação dos valores e preserva edição posterior", () => {
    expect(retirarConfirmadas(draft(), { p: { ...depois.p, _dirty: false } }).linhas).toEqual({});
    const novo = registrarAlteracoes(chave, depois, { p: { ...depois.p, dias_trabalhados: "15" } }, draft());
    expect(retirarConfirmadas(novo, { p: { ...depois.p, _dirty: false } }).linhas['p']).toBeDefined();
  });
  it("ignora armazenamento inválido e cópia de outro contexto", () => {
    expect(lerContingencia({ getItem: () => "{" }, chave)).toBeNull();
    expect(lerContingencia({ getItem: () => JSON.stringify({ ...draft(), chave: "outro" }) }, chave)).toBeNull();
    expect(lerContingencia({ getItem: () => { throw Error("bloqueado"); } }, chave)).toBeNull();
  });
});