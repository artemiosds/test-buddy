import { describe, expect, it } from "vitest";
import { auditarPreEnvioFolha, auditarResumoAprovacoes, classificarPendenciasFase37, identificarApontamentosZeradosFase37, resumirEquipeAtivaFase37, resumirStatusCompetenciaUnidadeFase37 } from "./auditoria-inteligente-folhas";

describe("auditoria de pré-envio informativa", () => {
  it("não apresenta advertências quando não há dados suspeitos", () =>
    expect(auditarPreEnvioFolha({})).toEqual([]));
  it("não transforma dias zerados em bloqueio", () => {
    const achados = auditarPreEnvioFolha({ profissionaisSemDias: [
      { id: "p1", nome: "Profissional A" }, { id: "p2", nome: "Profissional B" },
    ] });
    expect(achados[0].quantidade).toBe(2);
    expect(achados[0].severidade).toBe("aviso");
  });
  it("preserva setores já enviados ao sinalizar envio parcial", () => {
    const r = auditarPreEnvioFolha({ setoresEnvio: [
      { id: "a", nome: "A", status: "enviada", jaEnviado: true },
      { id: "b", nome: "B", status: "rascunho", jaEnviado: false },
    ] });
    expect(r.some(a => a.codigo === "ENVIO_SETORIAL_PARCIAL" && a.quantidade === 1)).toBe(true);
  });
  it("sinaliza duplicado, negativo e limiares da grade sem bloquear o envio", () => {
    const achados = auditarPreEnvioFolha({
      folha: "efetivos",
      linhasConferencia: [
        { id: "p1", nome: "Profissional A", valores: { dias_trabalhados: 32, he_50: 401, faltas_injustificadas: -1 } },
        { id: "p1", nome: "Profissional A", valores: { dias_trabalhados: 20 } },
        { id: "p2", nome: "Profissional B", valores: { dias_trabalhados: 22, he_50: 10 } },
      ],
    });
    const codigos = achados.map(a => a.codigo);
    expect(codigos).toContain("PROFISSIONAL_DUPLICADO_NA_FOLHA");
    expect(codigos).toContain("VALOR_NEGATIVO");
    expect(codigos).toContain("HORAS_ACIMA_DO_LIMIAR_DA_GRADE");
    expect(codigos).toContain("DIAS_ACIMA_DO_LIMIAR_DA_GRADE");
    expect(achados.every(a => a.severidade === "aviso")).toBe(true);
    expect(achados.find(a => a.codigo === "PROFISSIONAL_DUPLICADO_NA_FOLHA")?.profissionais?.[0].nome)
      .toBe("Profissional A");
  });
  it("não inventa limiar de carga: lançamento comum não gera alerta", () => {
    const achados = auditarPreEnvioFolha({
      folha: "contratados",
      linhasConferencia: [
        { id: "p1", nome: "Profissional A", valores: { dias_trabalhados: 31, dias_falta: 0, he_50: 400, adn: "12,5" } },
      ],
    });
    expect(achados).toEqual([]);
  });
  it("identifica setor devolvido sem tentar alterar o status", () => {
    const input = [{ id: "a", nome: "A", status: "devolvida", jaEnviado: false }];
    expect(auditarPreEnvioFolha({ setoresEnvio: input }).some(a =>
      a.codigo === "SETOR_CORRECAO_PENDENTE")).toBe(true);
    expect(input[0].status).toBe("devolvida");
  });
});
describe("resumo de conferência de aprovações", () => {
  it("identifica folha sem profissionais como aviso, sem afetar aprovação", () => {
    const r = auditarResumoAprovacoes([{
      id: "a", competencia_unidade_id: "u", tipo: "efetivos",
      setor_id: null, status: "enviada", total_profissionais: 0,
    }]);
    expect(r).toEqual({ avaliadas: 1, aguardando: 1, correcao: 0, semProfissionais: 1, duplicadas: 0 });
  });
  it("não conta status rascunho como aguardando aprovação", () => {
    const r = auditarResumoAprovacoes([{
      id: "a", competencia_unidade_id: "u", tipo: "contratados",
      setor_id: "s", status: "rascunho", total_profissionais: 12,
    }]);
    expect(r.aguardando).toBe(0);
  });
  it("detecta id duplicado sem tratar geral/setor como a mesma folha", () => {
    const base = { id: "a", competencia_unidade_id: "u", tipo: "efetivos", setor_id: null, status: "enviada", total_profissionais: 10 };
    const r = auditarResumoAprovacoes([base, base, { ...base, id: "b", setor_id: "s" }]);
    expect(r.duplicadas).toBe(1);
  });
});


describe("classificação informativa da Fase 37", () => {
  it("sinaliza rascunho vencido, mas mantém retificação e envio no fluxo correto", () => {
    const r = classificarPendenciasFase37({
      agora: new Date("2026-12-19T12:00:00-03:00"),
      folhas: [
        { id: "rascunho-vencido", status: "rascunho", prazo_envio: "2026-12-18" },
        { id: "correcao", status: "devolvida", prazo_envio: "2026-12-18" },
        { id: "enviada", status: "enviada", prazo_envio: "2026-12-18" },
      ],
      profissionaisSemDias: [
        { id: "p1", nome: "Profissional sem dias", folha_id: "rascunho-vencido" },
      ],
    });
    expect(r.criticas.map((x) => x.codigo)).toEqual(["FOLHA_VENCIDA", "CORRECAO_PENDENTE", "APONTAMENTO_ZERO"]);
    expect(r.criticas[0]).toMatchObject({ folha_id: "rascunho-vencido", titulo: "Rascunho com prazo de envio vencido" });
    expect(r.informativas).toEqual([{ codigo: "AGUARDANDO_MASTER", folha_id: "enviada", titulo: "Enviada e aguardando aprovação" }]);
  });
  it("classifica cadastro sem setor, CPF e PIS como conferência não bloqueante", () => {
    const r = classificarPendenciasFase37({ profissionais: [
      { id: "p1", nome: "Profissional", unidade_id: "u1", setor_id: null, cpf: null, pis_pasep: "" },
      { id: "p2", nome: "Sem unidade", unidade_id: null, setor_id: null, cpf: null, pis_pasep: null },
    ] });
    expect(r.cadastrais.map((x) => x.codigo)).toEqual(["SEM_SETOR", "SEM_CPF", "SEM_PIS"]);
    expect(r.criticas).toEqual([]);
    expect(r.informativas).toEqual([]);
  });
  it("não classifica folha aprovada como vencida nem como aguardando aprovação", () => {
    const r = classificarPendenciasFase37({ agora: new Date("2026-12-19T12:00:00Z"), folhas: [
      { id: "ok", status: "aprovada", prazo_envio: "2026-12-01" },
    ] });
    expect(r).toEqual({ criticas: [], cadastrais: [], informativas: [] });
  });
});

describe("Visão 360° da Fase 37", () => {
  it("identifica apontamentos zerados com os mesmos critérios de pré-envio das grades", () => {
    const profissionais = [
      { id: "p1", nome: "Ativo sem dias", unidade_id: "u1", setor_id: "s1", cpf: "123", pis_pasep: "456", status: "ativo" },
      { id: "p2", nome: "Ativo com atestado", unidade_id: "u1", setor_id: "s1", cpf: "123", pis_pasep: "456", status: "ativo" },
      { id: "p3", nome: "Em férias", unidade_id: "u1", setor_id: "s1", cpf: "123", pis_pasep: "456", status: "ativo", situacao_funcional: "ferias" },
    ];
    const alertas = identificarApontamentosZeradosFase37({
      profissionais,
      linhas: [
        { profissional_id: "p1", folha_id: "f1", unidade_id: "u1", tipo: "efetivos", setor_id: "s1", dias_trabalhados: "0" },
        { profissional_id: "p2", folha_id: "f1", unidade_id: "u1", tipo: "efetivos", setor_id: "s1", dias_trabalhados: "", atestado: "1" },
        { profissional_id: "p3", folha_id: "f1", unidade_id: "u1", tipo: "efetivos", setor_id: "s1", dias_trabalhados: "0" },
      ],
    });
    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({
      profissional_id: "p1", nome: "Ativo sem dias", folha_id: "f1",
      unidade_id: "u1", tipo: "efetivos", setor_id: "s1",
    });
  });

  it("conta efetivos e contratados ativos por natureza sem misturar vínculos desconhecidos", () => {
    const resumo = resumirEquipeAtivaFase37([
      { unidade_id: "u1", natureza: "efetivo", status: "ativo" },
      { unidade_id: "u1", natureza: "comissionado", status: "ferias" },
      { unidade_id: "u1", natureza: "temporario", status: "ativo" },
      { unidade_id: "u1", natureza: "celetista", status: "inativo" },
      { unidade_id: "u1", natureza: "terceirizado", status: "licenca_premio" },
      { unidade_id: "u1", natureza: "desconhecido", status: "ativo" },
      { unidade_id: null, natureza: "efetivo", status: "ativo" },
    ]);
    expect(resumo.get("u1")).toEqual({ efetivos: 2, contratados: 2 });
  });

  it("distingue ausência de equipe e competência ainda não iniciada", () => {
    expect(resumirStatusCompetenciaUnidadeFase37({
      folhas: [], efetivosAtivos: 0, contratadosAtivos: 0,
    })).toMatchObject({ status: "SEM_PROFISSIONAIS", folhasEsperadas: 0, folhasIniciadas: 0 });
    expect(resumirStatusCompetenciaUnidadeFase37({
      folhas: [], efetivosAtivos: 2, contratadosAtivos: 0,
    })).toMatchObject({ status: "NAO_INICIADA", folhasEsperadas: 1, folhasIniciadas: 0 });
  });

  it("distingue rascunho, correção e envio setorial sem confundir aprovação geral", () => {
    expect(resumirStatusCompetenciaUnidadeFase37({
      folhas: [{ tipo: "efetivos", status: "rascunho" }],
      efetivosAtivos: 2, contratadosAtivos: 0,
    }).status).toBe("EM_ANDAMENTO");
    expect(resumirStatusCompetenciaUnidadeFase37({
      folhas: [{ tipo: "efetivos", status: "devolvida" }],
      efetivosAtivos: 2, contratadosAtivos: 0,
    }).status).toBe("COM_PENDENCIAS");
    const setoriaisEnviadas = resumirStatusCompetenciaUnidadeFase37({
      folhas: [{ tipo: "efetivos", setor_id: "s1", status: "aprovada" }],
      efetivosAtivos: 2, contratadosAtivos: 0,
    });
    expect(setoriaisEnviadas.status).toBe("ENVIADA");
    expect(setoriaisEnviadas.status).not.toBe("APROVADA");
  });

  it("só exibe aprovado quando a folha geral de todos os tipos ativos está aprovada", () => {
    const resumo = resumirStatusCompetenciaUnidadeFase37({
      folhas: [
        { tipo: "efetivos", status: "aprovada" },
        { tipo: "contratados", status: "aprovadas" },
      ],
      efetivosAtivos: 2, contratadosAtivos: 3,
    });
    expect(resumo.status).toBe("APROVADA");
    expect(resumirStatusCompetenciaUnidadeFase37({
      folhas: [
        { tipo: "efetivos", status: "aprovada", pendencias: 2 },
        { tipo: "contratados", status: "aprovada", pendencias: 1 },
      ],
      efetivosAtivos: 2, contratadosAtivos: 3,
    })).toMatchObject({
      status: "APROVADA",
      folhasEsperadas: 2,
      folhasIniciadas: 2,
      pendencias: 3,
    });
    expect(resumirStatusCompetenciaUnidadeFase37({
      folhas: [{ tipo: "efetivos", status: "enviada", pendencias: 1 }],
      efetivosAtivos: 2, contratadosAtivos: 0,
    }).status).toBe("COM_PENDENCIAS");
  });

  it("não classifica alertas cadastrais para profissionais sem vínculo ativo", () => {
    const r = classificarPendenciasFase37({ profissionais: [
      { id: "p1", nome: "Ativo incompleto", unidade_id: "u1", setor_id: null, cpf: null, pis_pasep: null, status: "ativo" },
      { id: "p2", nome: "Inativo incompleto", unidade_id: "u1", setor_id: null, cpf: null, pis_pasep: null, status: "inativo" },
    ] });
    expect(r.cadastrais.map((item) => item.profissional_id)).toEqual(["p1", "p1", "p1"]);
  });
});
