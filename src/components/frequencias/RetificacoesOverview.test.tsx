// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, search, ...props }: any) => (
    <a
      href={String(to ?? "#").replace("$id", params?.id ?? "")}
      data-search={JSON.stringify(search ?? {})}
      {...props}
    >{children}</a>
  ),
}));

import { RetificacoesOverview, type RetificacaoOverviewItem } from "./RetificacoesOverview";
import type { AnaliseTendenciasRetificacao } from "@/lib/retificacao-tendencias";

afterEach(() => cleanup());

const items: RetificacaoOverviewItem[] = [
  {
    id: "freq-1",
    competenciaId: "competencia-1",
    unidadeId: "unidade-1",
    unidadeNome: "Unidade Central",
    tipo: "efetivos",
    status: "devolvida",
    etapa: "aguardando_correcao",
    profissionais: 48,
    ultimaMovimentacao: {
      rotulo: "Folha devolvida para correção",
      data: "2026-12-22T10:00:00.000Z",
      autor: "RH Municipal",
    },
    linhasApontadas: 3,
    setorNome: "Enfermagem",
    setores: ["setor-1"],
    justificativa: "Conferir a carga horária e corrigir os dias apontados.",
  },
  {
    id: "freq-2",
    competenciaId: "competencia-1",
    unidadeId: "unidade-2",
    unidadeNome: "UBS Norte",
    tipo: "contratados",
    status: "com_pendencias",
    etapa: "nova_devolucao",
    profissionais: 16,
    ultimaMovimentacao: {
      rotulo: "Folha devolvida com pendências",
      data: "2026-12-22T11:30:00.000Z",
      autor: "Analista RH",
    },
    linhasApontadas: 2,
  },
];

describe("Central de Pendências e Retificações", () => {
  it("apresenta os indicadores, escopo de setor e apontamentos reais", () => {
    const { container } = render(<RetificacoesOverview items={items} />);

    expect(container.querySelectorAll("[data-kpi-accent]")).toHaveLength(4);
    expect(screen.getByText("Pendências e retificações")).toBeTruthy();
    expect(screen.getAllByText("Aguardando correção").length).toBeGreaterThan(0);
    expect(screen.getByText("Reenviadas / em análise")).toBeTruthy();
    expect(screen.getAllByText("Nova devolução").length).toBeGreaterThan(0);
    expect(screen.getByText("Retificação concluída")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Indicadores do ciclo de retificações" })).getAllByText("1").length).toBeGreaterThan(0);
    expect(screen.getByText(/5 linha\(s\) com apontamentos nas correções abertas/)).toBeTruthy();
    expect(screen.getByText(/2 unidade\(s\) com retificação/)).toBeTruthy();
    expect(screen.getByText(/2 linha\(s\) com apontamento/)).toBeTruthy();
    expect(screen.getByText("Unidade Central")).toBeTruthy();
    expect(screen.getByText(/efetivos · Enfermagem · 48 profissionais/i)).toBeTruthy();
    expect(screen.getByText(/Motivo registrado pelo RH:/)).toBeTruthy();
    expect(screen.getAllByText(/Última movimentação:/).length).toBeGreaterThan(0);
    expect(screen.getByText(/RH Municipal/)).toBeTruthy();
    expect(screen.getByText("Conferir a carga horária e corrigir os dias apontados.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Corrigir folha de efetivos do setor Enfermagem da unidade Unidade Central" })).toBeTruthy();
  });

  it("exibe prazo e classificação sem sugerir bloqueio da retificação", () => {
    render(
      <RetificacoesOverview
        items={items}
        prazoEnvio="2026-12-18"
        classificacao={{
          criticas: [
            { codigo: "FOLHA_VENCIDA", folha_id: "rascunho-1", titulo: "Rascunho com prazo de envio vencido" },
            { codigo: "CORRECAO_PENDENTE", folha_id: "freq-1", titulo: "Folha com correção pendente" },
            { codigo: "APONTAMENTO_ZERO", folha_id: "freq-2", titulo: "Conferir apontamento zerado: João Silva" },
          ],
          cadastrais: [
            { codigo: "SEM_SETOR", profissional_id: "p1", nome: "Maria", unidade_id: "u1" },
            { codigo: "SEM_CPF", profissional_id: "p2", nome: "Carlos", unidade_id: "u1" },
          ],
          informativas: [
            { codigo: "AGUARDANDO_MASTER", folha_id: "freq-3", titulo: "Enviada e aguardando aprovação" },
          ],
        }}
      />,
    );

    expect(screen.getByText("Prazo original de envio:")).toBeTruthy();
    expect(screen.getByText(/Prazo vencido há/)).toBeTruthy();
    expect(screen.getByText(/continuam liberadas para correção e reenvio/i)).toBeTruthy();
    expect(screen.getByText("1 rascunho(s) vencido(s)")).toBeTruthy();
    expect(screen.getByText("1 correção(ões) pendente(s)")).toBeTruthy();
    expect(screen.getByText("1 apontamento(s) zerado(s)")).toBeTruthy();
    expect(screen.getByText("1 enviada(s) aguardando aprovação")).toBeTruthy();
    expect(screen.getByText("1 sem setor (informativo)")).toBeTruthy();
    expect(screen.getByText("1 pendência(s) de PIS/CPF")).toBeTruthy();
    expect(screen.getByText(/alertas cadastrais são informativos e não bloqueiam preenchimento, envio, aprovação ou retificação/i)).toBeTruthy();
  });

  it("apresenta estado vazio acolhedor quando não há folhas devolvidas", () => {
    render(<RetificacoesOverview items={[]} />);

    expect(screen.getByText("Nenhuma retificação identificada")).toBeTruthy();
    expect(screen.getByText(/não há folhas com devolução anterior registrada/i)).toBeTruthy();
  });

  it("não confunde falha de carregamento com estado vazio", () => {
    render(<RetificacoesOverview items={[]} listError />);

    expect(screen.getByText(/não foi possível carregar a lista de frequências/i)).toBeTruthy();
    expect(screen.queryByText("Nenhuma retificação identificada")).toBeNull();
  });

  it("oferece ações rápidas para a folha e o cadastro do profissional com alerta", () => {
    render(
      <RetificacoesOverview
        items={items}
        competenciaId="competencia-1"
        podeAbrirCadastro
        classificacao={{
          criticas: [{
            codigo: "APONTAMENTO_ZERO",
            folha_id: "freq-1",
            titulo: "Conferir apontamento zerado: João Silva",
            profissional_id: "p1",
            nome: "João Silva",
            unidade_id: "unidade-1",
            tipo: "efetivos",
            setor_id: "setor-1",
          }],
          cadastrais: [
            { codigo: "SEM_SETOR", profissional_id: "p2", nome: "Maria Souza", unidade_id: "unidade-1" },
            { codigo: "SEM_CPF", profissional_id: "p2", nome: "Maria Souza", unidade_id: "unidade-1" },
          ],
          informativas: [],
        }}
      />,
    );

    expect(screen.getByText("Ações rápidas para resolver alertas")).toBeTruthy();
    const abrirFolha = screen.getByRole("link", { name: "Abrir folha de efetivos para João Silva" });
    expect(abrirFolha.getAttribute("href")).toBe("/frequencia/efetivos");
    expect(JSON.parse(abrirFolha.getAttribute("data-search") ?? "{}")).toEqual({
      competenciaId: "competencia-1",
      unidadeId: "unidade-1",
      setores: ["setor-1"],
    });
    expect(screen.getByRole("link", { name: "Abrir cadastro de Maria Souza" }).getAttribute("href")).toBe("/profissionais/p2");
    expect(screen.getByText("sem setor · sem CPF")).toBeTruthy();
  });

  it("informa quando a classificação está sendo calculada ou não pôde ser concluída", () => {
    const { rerender } = render(<RetificacoesOverview items={[]} classificacaoCarregando />);
    expect(screen.getByText(/calculando classificação inteligente/i)).toBeTruthy();
    rerender(<RetificacoesOverview items={[]} classificacaoErro />);
    expect(screen.getByText(/alertas de cadastro e apontamentos ficam indisponíveis/i)).toBeTruthy();
  });

  it("não oferece atalho cadastral sem a permissão de visualizar profissionais", () => {
    render(
      <RetificacoesOverview
        items={[]}
        competenciaId="competencia-1"
        classificacao={{
          criticas: [],
          cadastrais: [{ codigo: "SEM_CPF", profissional_id: "p2", nome: "Maria Souza", unidade_id: "unidade-1" }],
          informativas: [],
        }}
      />,
    );
    expect(screen.queryByRole("link", { name: "Abrir cadastro de Maria Souza" })).toBeNull();
  });
});


describe("Acompanhamento do ciclo de retificações", () => {
  it("filtra reenviadas e encaminha para acompanhamento do detalhe", () => {
    const reenviada: RetificacaoOverviewItem = {
      ...items[0],
      id: "freq-reenviada",
      unidadeNome: "UBS Leste",
      status: "em_analise",
      etapa: "reenviada_aguardando_rh",
      justificativa: null,
      linhasApontadas: null,
      ultimaMovimentacao: {
        rotulo: "Folha em nova análise",
        data: "2026-12-22T11:30:00.000Z",
        autor: "RH Municipal",
      },
    };
    render(<RetificacoesOverview items={[...items, reenviada]} />);

    fireEvent.click(screen.getByRole("button", { name: /Reenviadas \/ em análise \(1\)/i }));
    expect(screen.getByText("UBS Leste")).toBeTruthy();
    expect(screen.queryByText("Unidade Central")).toBeNull();
    expect(screen.getByRole("link", { name: "Acompanhar folha de UBS Leste" }).getAttribute("href"))
      .toBe("/frequencias/freq-reenviada");
  });

  it("mostra folha aprovada após retificação com ação de visualização", () => {
    const concluida: RetificacaoOverviewItem = {
      ...items[0],
      id: "freq-concluida",
      unidadeNome: "UBS Sul",
      status: "aprovada",
      etapa: "retificacao_concluida",
      linhasApontadas: null,
      ultimaMovimentacao: {
        rotulo: "Nova análise concluída: folha aprovada",
        data: "2026-12-22T12:00:00.000Z",
        autor: "Gestor RH",
      },
    };
    render(<RetificacoesOverview items={[concluida]} />);

    expect(screen.getAllByText("Retificação concluída").length).toBeGreaterThan(1);
    expect(screen.getAllByText(/Aprovada/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Visualizar folha de UBS Sul" }).getAttribute("href"))
      .toBe("/frequencias/freq-concluida");
  });

  it("permite filtrar separadamente uma nova devolução", () => {
    render(<RetificacoesOverview items={items} />);

    fireEvent.click(screen.getByRole("button", { name: /Nova devolução \(1\)/i }));
    expect(screen.getByText("UBS Norte")).toBeTruthy();
    expect(screen.queryByText("Unidade Central")).toBeNull();
  });

  it("oferece nova tentativa quando o histórico do ciclo está indisponível", () => {
    const onRetry = vi.fn();
    render(<RetificacoesOverview items={[]} cycleError onRetryCycle={onRetry} />);

    expect(screen.getByText(/não foi possível consultar o histórico do ciclo/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("Indicadores de tempo de análise do RH", () => {
  it("apresenta o tempo entre reenvio e decisão e a maior espera atual", () => {
    const now = new Date();
    const dayMs = 86_400_000;
    const reenvioConcluido = new Date(now.getTime() - 5 * dayMs);
    const aprovacao = new Date(reenvioConcluido.getTime() + 3 * dayMs);
    const reenvioPendente = new Date(now.getTime() - 1 * dayMs);
    const concluida: RetificacaoOverviewItem = {
      ...items[0],
      id: "freq-analise-concluida",
      status: "aprovada",
      etapa: "retificacao_concluida",
      ultimaMovimentacao: { rotulo: "Aprovada após retificação", data: aprovacao.toISOString(), autor: "RH" },
    };
    const pendente: RetificacaoOverviewItem = {
      ...items[1],
      id: "freq-analise-pendente",
      status: "em_analise",
      etapa: "reenviada_aguardando_rh",
      ultimaMovimentacao: { rotulo: "Em análise", data: reenvioPendente.toISOString(), autor: "RH" },
    };
    const eventos = [
      { frequencia_id: concluida.id, status_novo: "devolvida", created_at: new Date(reenvioConcluido.getTime() - dayMs).toISOString() },
      { frequencia_id: concluida.id, status_novo: "enviada", created_at: reenvioConcluido.toISOString() },
      { frequencia_id: concluida.id, status_novo: "aprovada", created_at: aprovacao.toISOString() },
      { frequencia_id: pendente.id, status_novo: "com_pendencias", created_at: new Date(reenvioPendente.getTime() - dayMs).toISOString() },
      { frequencia_id: pendente.id, status_novo: "enviada", created_at: reenvioPendente.toISOString() },
      { frequencia_id: pendente.id, status_novo: "em_analise", created_at: new Date(reenvioPendente.getTime() + 60_000).toISOString() },
    ];

    render(<RetificacoesOverview items={[concluida, pendente]} eventos={eventos} />);

    expect(screen.getByRole("region", { name: "Tempo de análise do RH" })).toBeTruthy();
    expect(screen.getByText("Ciclos analisados")).toBeTruthy();
    expect(screen.getByText("Tempo médio de análise")).toBeTruthy();
    expect(screen.getByText("Tempo mediano de análise")).toBeTruthy();
    expect(screen.getByText("Aguardando decisão do RH")).toBeTruthy();
    expect(screen.getByText("Maior espera atual")).toBeTruthy();
    expect(screen.getAllByText("3 dias")).toHaveLength(2);
  });
});


describe("Indicadores proporcionais de devolução", () => {
  it("mostra percentuais com os volumes e denominadores correspondentes no mesmo painel", () => {
    const folhasEnviadasIndicadores = [
      { id: "f1", unidadeId: "u1", unidadeNome: "Unidade A", tipo: "efetivos" as const, setorId: "s1", setorNome: "Enfermagem" },
      { id: "f2", unidadeId: "u1", unidadeNome: "Unidade A", tipo: "efetivos" as const, setorId: "s1", setorNome: "Enfermagem" },
      { id: "f3", unidadeId: "u2", unidadeNome: "UBS Norte", tipo: "contratados" as const, setorId: "s2", setorNome: "Recepção" },
      { id: "f4", unidadeId: "u2", unidadeNome: "UBS Norte", tipo: "contratados" as const, setorId: "s2", setorNome: "Recepção" },
    ];
    const eventos = [
      { frequencia_id: "f1", status_novo: "devolvida", created_at: "2026-12-01T00:00:00Z" },
      { frequencia_id: "f1", status_novo: "com_pendencias", created_at: "2026-12-02T00:00:00Z" },
      { frequencia_id: "f4", status_novo: "devolvida", created_at: "2026-12-03T00:00:00Z" },
    ];

    render(<RetificacoesOverview items={items} eventos={eventos} folhasEnviadasIndicadores={folhasEnviadasIndicadores} />);

    expect(screen.getByRole("region", { name: "Proporção de devoluções" })).toBeTruthy();
    expect(screen.getByText("Taxa geral")).toBeTruthy();
    expect(screen.getAllByText("50%").length).toBeGreaterThan(0);
    expect(screen.getByText("Folhas enviadas ao RH")).toBeTruthy();
    expect(screen.getByText("2 devolvida(s) / 4 enviada(s)")).toBeTruthy();
    expect(screen.getByText("Efetivos")).toBeTruthy();
    expect(screen.getByText("Contratados")).toBeTruthy();
  });

  it("não apresenta um percentual quando não há folhas efetivamente enviadas", () => {
    render(<RetificacoesOverview items={[]} folhasEnviadasIndicadores={[]} />);
    const region = screen.getByRole("region", { name: "Proporção de devoluções" });
    expect(region.textContent).toContain("Folhas enviadas ao RH");
    expect(region.textContent).toContain("—");
    expect(region.textContent).toContain("Sem folhas enviadas neste grupo.");
  });
});


describe("Evolução histórica por competência", () => {
  it("apresenta taxa, volume e tempos sem confundir variação percentual com pontos percentuais", () => {
    render(
      <RetificacoesOverview
        items={items}
        evolucaoCompetencias={[
          { competenciaId: "c1", competencia: "10/2026", folhasEnviadas: 2, folhasDevolvidas: 1, percentualDevolucao: 50, ciclosComReenvio: 1, mediaDiasCorrecao: 2, ciclosAnalisados: 1, mediaDiasAnalise: 1, variacaoPontosPercentuais: null },
          { competenciaId: "c2", competencia: "11/2026", folhasEnviadas: 4, folhasDevolvidas: 1, percentualDevolucao: 25, ciclosComReenvio: 1, mediaDiasCorrecao: 4, ciclosAnalisados: 1, mediaDiasAnalise: 2, variacaoPontosPercentuais: -25 },
        ]}
      />,
    );

    expect(screen.getByRole("region", { name: "Evolução histórica por competência" })).toBeTruthy();
    expect(screen.getByText("10/2026")).toBeTruthy();
    expect(screen.getByText("11/2026")).toBeTruthy();
    expect(screen.getByText("25%")).toBeTruthy();
    expect(screen.getByText("1 devolvida(s) / 4 enviada(s)")).toBeTruthy();
    expect(screen.getByText("-25 p.p. vs. anterior")).toBeTruthy();
    expect(screen.getByText("Correção: 4 dias")).toBeTruthy();
    expect(screen.getByText("Análise RH: 2 dias")).toBeTruthy();
  });

  it("diferencia carregamento e falha de consulta do histórico vazio", () => {
    const { rerender } = render(<RetificacoesOverview items={[]} evolucaoLoading />);
    expect(screen.getByRole("status", { name: "Carregando comparação entre competências" })).toBeTruthy();
    rerender(<RetificacoesOverview items={[]} evolucaoError />);
    expect(screen.getByText(/não foi possível consultar a série histórica/i)).toBeTruthy();
  });
});


describe("Tendências e recorrências das retificações", () => {
  it("apresenta direção das métricas e grupos recorrentes com seus volumes", () => {
    const tendencias: AnaliseTendenciasRetificacao = {
      periodosObservados: 3,
      taxaDevolucao: { direcao: "piora", variacao: 25, valorInicial: 10, valorFinal: 35, competenciaInicial: "10/2026", competenciaFinal: "12/2026" },
      tempoCorrecao: { direcao: "melhora", variacao: -2, valorInicial: 4, valorFinal: 2, competenciaInicial: "10/2026", competenciaFinal: "12/2026" },
      tempoAnalise: { direcao: "estavel", variacao: 0.2, valorInicial: 2, valorFinal: 2.2, competenciaInicial: "10/2026", competenciaFinal: "12/2026" },
      unidadesRecorrentes: [{ id: "u1", nome: "UBS Norte", competenciasObservadas: 3, competenciasComDevolucao: 2, folhasEnviadas: 3, folhasDevolvidas: 2, percentualDevolucao: (2 / 3) * 100 }],
      setoresRecorrentes: [{ id: "s1", nome: "Enfermagem", competenciasObservadas: 3, competenciasComDevolucao: 2, folhasEnviadas: 3, folhasDevolvidas: 2, percentualDevolucao: (2 / 3) * 100 }],
    };

    render(<RetificacoesOverview items={[]} tendenciasRetificacao={tendencias} />);

    const region = screen.getByRole("region", { name: "Tendências e recorrências das retificações" });
    expect(region.textContent).toContain("Tendência do período");
    expect(region.textContent).toContain("Piora observada");
    expect(region.textContent).toContain("Melhora observada");
    expect(region.textContent).toContain("Estável");
    expect(region.textContent).toContain("UBS Norte");
    expect(region.textContent).toContain("Enfermagem");
    expect(region.textContent).toContain("Devoluções em 2 de 3 competências");
    expect(region.textContent).toContain("2 devolvida(s) / 3 enviada(s)");
  });
});

