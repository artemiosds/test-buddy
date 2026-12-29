// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockState = vi.hoisted(() => ({
  analise: null as any,
  toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() },
}));

vi.mock("@/lib/toast", () => ({ toast: mockState.toast }));
vi.mock("@/lib/piso-fopag-pdf", () => ({ extrairTextoPdf: vi.fn(), renderizarPaginasJpeg: vi.fn() }));
vi.mock("@/lib/piso-ocr-local", () => ({ ocrLocalPdf: vi.fn() }));
vi.mock("@/lib/piso-extracao-config.functions", () => ({ getExtracaoConfig: vi.fn() }));
vi.mock("@/lib/piso-fopag-parser", () => ({
  janelasContinuas: vi.fn(), parseFopagTexto: vi.fn(), parseFopagIA: vi.fn(),
}));
vi.mock("@/lib/piso-fopag-ia.functions", () => ({ extrairFopagPorIA: vi.fn() }));
vi.mock("@/lib/piso-conferencia-ministerio", () => ({
  auditarPiso: vi.fn(() => mockState.analise),
  carregarXlsx: vi.fn(() => ({ SheetNames: ["CONSOLIDADO_GERAL"], Sheets: {} })),
  extrairFopagPlanilha: vi.fn(() => ({
    fontes: [{ cpf: "01234567890", nome: "Maria da Silva", origem: "FOPAG", unidade: "FOPAG", adicional: 1, encargo: 2, variavel: 3 }],
    competencia: "2026-12",
  })),
  extrairFopagPdf: vi.fn(),
  extrairPrestadores: vi.fn(() => ({ fontes: [], competencia: "2026-12" })),
  exportarPisoConferido: vi.fn(() => new Uint8Array([1, 2, 3])),
}));
vi.mock("@/lib/piso-prestadores-lote", () => ({
  processarPrestadoresLote: vi.fn(), baixarConsolidadoPrestadores: vi.fn(),
}));
vi.mock("@/lib/piso-fopag-planilha-pdf", () => ({ criarPlanilhaFopagPdf: vi.fn() }));
vi.mock("@/lib/piso-conferencia-diagnostico", () => ({
  detalheFalhaPiso: vi.fn((erro: unknown) => erro instanceof Error ? erro.message : String(erro)),
  extracaoLocalApta: vi.fn(() => false),
  falhaEtapaPiso: vi.fn((contexto: string, erro: unknown) =>
    new Error(contexto + ": " + (erro instanceof Error ? erro.message : String(erro)))),
}));

import { PisoConferenciaWizard } from "./piso-conferencia-wizard";
import {
  auditarPiso, exportarPisoConferido,
} from "@/lib/piso-conferencia-ministerio";
import {
  baixarConsolidadoPrestadores, processarPrestadoresLote,
} from "@/lib/piso-prestadores-lote";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

beforeEach(() => {
  mockState.analise = {
    pendencias: [],
    fontes: [
      { cpf: "01234567890", nome: "Maria da Silva", origem: "FOPAG", unidade: "FOPAG", adicional: 1, encargo: 2, variavel: 3 },
    ],
    encontrados: 1,
    totalModelo: 1,
    alteracoes: 3,
    competenciaFopag: "2026-12",
    competenciaPrestadores: "2026-12",
    valores: new Map([[2, { g: 1, i: 2, k: 3 }]]),
  };
  Object.defineProperty(File.prototype, "arrayBuffer", {
    configurable: true,
    value: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
  });
});

function selecionarArquivos(arquivosPrestadores: File[] = [new File(["prestadores"], "prestadores.xlsx")]) {
  fireEvent.change(screen.getByLabelText("Competência (AAAA-MM)"), {
    target: { value: "2026-12" },
  });
  fireEvent.change(screen.getByLabelText(/FOPAG —/), {
    target: { files: [new File(["fopag"], "folha.xlsx")] },
  });
  fireEvent.change(screen.getByLabelText(/Prestadores —/), {
    target: { files: arquivosPrestadores },
  });
  fireEvent.change(screen.getByLabelText(/Modelo original ministerial/), {
    target: { files: [new File(["modelo"], "modelo.xlsx")] },
  });
}

async function concluirAnalise(arquivosPrestadores?: File[]) {
  selecionarArquivos(arquivosPrestadores);
  fireEvent.click(screen.getByRole("button", { name: /Analisar e conciliar/ }));
  await screen.findByText("Diagnóstico da conciliação");
}

function abrirEtapa(nome: RegExp) {
  fireEvent.mouseDown(screen.getByRole("tab", { name: nome }), {
    button: 0,
    ctrlKey: false,
  });
}

describe("PisoConferenciaWizard — fluxo visual em três etapas", () => {
  it("renderiza o Stepper e impede avançar antes de vincular e analisar os arquivos", () => {
    render(<PisoConferenciaWizard />);

    expect(screen.getByRole("tab", { name: /Anexar os arquivos/ })).toBeTruthy();
    expect((screen.getByRole("tab", { name: /Diagnóstico/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("tab", { name: /Downloads oficiais/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByLabelText("Competência (AAAA-MM)")).toBeTruthy();
    expect(screen.getByLabelText(/FOPAG —/)).toBeTruthy();
    expect(screen.getByLabelText(/Prestadores —/)).toBeTruthy();
    expect(screen.getByLabelText(/Modelo original ministerial/)).toBeTruthy();
  });

  it("analisa, mostra indicadores e libera exportação após confirmação explícita", async () => {
    render(<PisoConferenciaWizard />);
    await concluirAnalise();

    expect(screen.getByText("CPFs identificados no modelo oficial")).toBeTruthy();
    expect(screen.getByText("Vínculos conciliados por CPF")).toBeTruthy();
    abrirEtapa(/Downloads oficiais/);

    const checkbox = screen.getByRole("checkbox", { name: /Confirmei a competência, os totais/ }) as HTMLInputElement;
    const exportar = screen.getByRole("button", { name: /Baixar piso-enfermagem \(12\) - DEZEMBRO 2026\.xlsx \(final\)/ }) as HTMLButtonElement;
    expect(exportar.disabled).toBe(true);
    fireEvent.click(checkbox);
    await waitFor(() => expect(exportar.disabled).toBe(false));
  });

  it("mantém exportação bloqueada quando a auditoria retorna uma inconsistência crítica", async () => {
    mockState.analise.pendencias = [
      { tipo: "bloqueio", mensagem: "CPF final 7890 sem correspondência nas origens." },
    ];
    render(<PisoConferenciaWizard />);
    await concluirAnalise();
    abrirEtapa(/Downloads oficiais/);

    const checkbox = screen.getByRole("checkbox", { name: /Confirmei a competência, os totais/ }) as HTMLInputElement;
    const exportar = screen.getByRole("button", { name: /Baixar piso-enfermagem \(12\) - DEZEMBRO 2026\.xlsx \(final\)/ }) as HTMLButtonElement;
    expect(checkbox.disabled).toBe(true);
    expect(exportar.disabled).toBe(true);
    expect(screen.getByText(/Exportação bloqueada/)).toBeTruthy();
  });

  it("filtra pendências por CPF completo ou nome relacionado ao sufixo do apontamento", async () => {
    mockState.analise.pendencias = [
      { tipo: "aviso", mensagem: "CPF final 7890 repetido; verifique o cadastro." },
    ];
    render(<PisoConferenciaWizard />);
    await concluirAnalise();

    const filtro = screen.getByLabelText("Filtrar pendências por CPF ou nome");
    fireEvent.change(filtro, { target: { value: "Maria da Silva" } });
    expect(screen.getByText(/CPF final 7890 repetido/)).toBeTruthy();
    fireEvent.change(filtro, { target: { value: "01234567890" } });
    expect(screen.getByText(/CPF final 7890 repetido/)).toBeTruthy();
  });

  it("invalida a análise e retorna à primeira etapa quando a competência muda", async () => {
    render(<PisoConferenciaWizard />);
    await concluirAnalise();

    // Retorna à primeira etapa para acessar o campo de competência
    fireEvent.click(screen.getByRole("button", { name: /Voltar aos arquivos/ }));

    fireEvent.change(screen.getByLabelText("Competência (AAAA-MM)"), {
      target: { value: "2027-01" },
    });

    expect((screen.getByRole("tab", { name: /Diagnóstico/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("tab", { name: /Downloads oficiais/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByLabelText("Competência (AAAA-MM)")).toHaveProperty("value", "2027-01");
  });

  it("mostra o nome do arquivo quando a leitura da planilha FOPAG falha", async () => {
    render(<PisoConferenciaWizard />);
    selecionarArquivos();
    Object.defineProperty(File.prototype, "arrayBuffer", {
      configurable: true,
      value: vi.fn().mockRejectedValue(new Error("arquivo ilegível")),
    });

    fireEvent.click(screen.getByRole("button", { name: /Analisar e conciliar/ }));
    const alerta = await screen.findByRole("alert");

    expect(alerta.textContent).toContain('FOPAG "folha.xlsx" — leitura da planilha: arquivo ilegível');
    expect((screen.getByRole("tab", { name: /Diagnóstico/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("mostra o nome do arquivo quando a leitura de Prestadores falha", async () => {
    render(<PisoConferenciaWizard />);
    selecionarArquivos();
    const leitura = vi.fn()
      .mockResolvedValueOnce(new ArrayBuffer(8))
      .mockRejectedValueOnce(new Error("arquivo corrompido"));
    Object.defineProperty(File.prototype, "arrayBuffer", {
      configurable: true,
      value: leitura,
    });

    fireEvent.click(screen.getByRole("button", { name: /Analisar e conciliar/ }));
    const alerta = await screen.findByRole("alert");

    expect(alerta.textContent).toContain('Prestadores "prestadores.xlsx" — leitura da planilha: arquivo corrompido');
    expect((screen.getByRole("tab", { name: /Diagnóstico/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("processa arquivos de Prestadores por lote e disponibiliza o consolidado auxiliar", async () => {
    const lote = {
      fontes: [
        { cpf: "09876543210", nome: "Joana da Silva", origem: "PRESTADORES" as const, unidade: "H.M.O.", adicional: 10, encargo: 20, variavel: 30 },
      ],
      competencia: "2026-12",
      workbook: { SheetNames: ["CONSOLIDADO_GERAL"], Sheets: {} },
      totaisPorUnidade: { "H.M.O.": 1 },
      unidadesPresentes: ["H.M.O."],
      unidadesFaltantes: [],
      nomeArquivo: "prestadores.xlsx",
    } as ReturnType<typeof processarPrestadoresLote>;
    vi.mocked(processarPrestadoresLote).mockReturnValue(lote);
    vi.mocked(baixarConsolidadoPrestadores).mockReturnValue(new Uint8Array([4, 5, 6]));

    render(<PisoConferenciaWizard />);
    await concluirAnalise([
      new File(["HMO"], "SAUDE-HMO.xlsx"),
      new File(["UBS"], "SAUDE-UBS.xlsx"),
    ]);

    expect(processarPrestadoresLote).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ nome: "SAUDE-HMO.xlsx" }),
        expect.objectContaining({ nome: "SAUDE-UBS.xlsx" }),
      ]),
      "2026-12",
      expect.any(Array),
    );
    expect(baixarConsolidadoPrestadores).toHaveBeenCalledWith(lote.workbook);
    expect(auditarPiso).toHaveBeenCalledWith(expect.objectContaining({
      prestadores: lote.fontes,
      competenciaPrestadores: "2026-12",
    }));

    abrirEtapa(/Downloads oficiais/);
    expect(screen.getByRole("button", { name: /PRESTADORES_ENFERMAGEM_DEZEMBRO_2026_COMPLETO\.xlsx/ })).toBeTruthy();
  });

  it("permite exportar com avisos após a confirmação explícita do operador", async () => {
    mockState.analise.pendencias = [
      { tipo: "aviso", mensagem: "Confira rubricas complementares no documento original." },
    ];
    render(<PisoConferenciaWizard />);
    await concluirAnalise();
    abrirEtapa(/Downloads oficiais/);

    const checkbox = screen.getByRole("checkbox", { name: /Confirmei a competência, os totais/ });
    const exportar = screen.getByRole("button", { name: /Baixar piso-enfermagem \(12\) - DEZEMBRO 2026\.xlsx \(final\)/ }) as HTMLButtonElement;
    expect(exportar.disabled).toBe(true);
    expect(checkbox).not.toHaveProperty("disabled", true);

    const createAnterior = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const revokeAnterior = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
    const createObjectURL = vi.fn(() => "blob:piso-conferido");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true, writable: true, value: createObjectURL,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true, writable: true, value: revokeObjectURL,
    });
    const cliqueDownload = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    let timersFalsosAtivos = false;

    try {
      fireEvent.click(checkbox);
      await waitFor(() => expect(exportar.disabled).toBe(false));
      vi.useFakeTimers();
      timersFalsosAtivos = true;
      fireEvent.click(exportar);

      expect(exportarPisoConferido).toHaveBeenCalledTimes(1);
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(cliqueDownload).toHaveBeenCalledTimes(1);
      expect(mockState.toast.success).toHaveBeenCalledWith("Arquivo gerado a partir do modelo fornecido.");
    } finally {
      if (timersFalsosAtivos) {
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
      }
      cliqueDownload.mockRestore();
      if (createAnterior) Object.defineProperty(URL, "createObjectURL", createAnterior);
      else Reflect.deleteProperty(URL, "createObjectURL");
      if (revokeAnterior) Object.defineProperty(URL, "revokeObjectURL", revokeAnterior);
      else Reflect.deleteProperty(URL, "revokeObjectURL");
    }
  });

  it("invalida a homologação quando qualquer arquivo de origem é substituído", async () => {
    render(<PisoConferenciaWizard />);
    await concluirAnalise();

    fireEvent.click(screen.getByRole("button", { name: /Voltar aos arquivos/ }));
    fireEvent.change(screen.getByLabelText(/Modelo original ministerial/), {
      target: { files: [new File(["modelo novo"], "modelo-atualizado.xlsx")] },
    });

    expect((screen.getByRole("tab", { name: /Diagnóstico/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("tab", { name: /Downloads oficiais/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByText("modelo-atualizado.xlsx")[0]).toBeTruthy();
  });

  it("guia os anexos: mostra categorias da FOPAG e unidades de prestadores que faltam", () => {
    render(<PisoConferenciaWizard />);
    fireEvent.change(screen.getByLabelText(/FOPAG —/), {
      target: { files: [new File(["a"], "FOPAG-AUXILIAR.pdf"), new File(["e"], "FOPAG-ENFERMEIRO.pdf")] },
    });
    expect(screen.getByText("✓ AUXILIAR")).toBeTruthy();
    expect(screen.getByText("Falta TECNICO")).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Prestadores —/), {
      target: { files: [new File(["h"], "PRESTADORES-HMO.xlsx")] },
    });
    expect(screen.getByText("Falta TFD")).toBeTruthy();
    expect(screen.getByText(/Inclua a planilha do TFD mesmo vazia/)).toBeTruthy();
  });

  it("com checklist G/I/K ok, libera sem checkbox manual e mostra diferença R$ 0,00 e entra/sai", async () => {
    mockState.analise.checklist = {
      g: { origem: 10, gravado: 10, diferenca: 0 },
      i: { origem: 20, gravado: 20, diferenca: 0 },
      k: { origem: 30, gravado: 30, diferenca: 0 },
      ok: true,
    };
    mockState.analise.entraSai = {
      entraram: [1, 2], sairam: [1], fixosPreservados: 5, pendenciasNovos: [],
    };
    render(<PisoConferenciaWizard />);
    await concluirAnalise();

    expect(screen.getAllByText("Diferença R$ 0,00").length).toBeGreaterThan(0);
    expect(screen.getByText("Entraram no mês")).toBeTruthy();
    expect(screen.getByText("Cadastros fixos preservados")).toBeTruthy();

    abrirEtapa(/Downloads oficiais/);
    expect(screen.queryByRole("checkbox", { name: /Confirmei a competência, os totais/ })).toBeNull();
    const exportar = screen.getByRole("button", { name: /Baixar piso-enfermagem \(12\) - DEZEMBRO 2026\.xlsx \(final\)/ }) as HTMLButtonElement;
    expect(exportar.disabled).toBe(false);
  });

  it("com checklist divergente, só libera após explicação da divergência", async () => {
    mockState.analise.checklist = {
      g: { origem: 10, gravado: 10, diferenca: 0 },
      i: { origem: 20, gravado: 20, diferenca: 0 },
      k: { origem: 30, gravado: 25, diferenca: -5 },
      ok: false,
    };
    render(<PisoConferenciaWizard />);
    await concluirAnalise();
    abrirEtapa(/Downloads oficiais/);

    const exportar = screen.getByRole("button", { name: /Baixar piso-enfermagem \(12\) - DEZEMBRO 2026\.xlsx \(final\)/ }) as HTMLButtonElement;
    expect(exportar.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Explique a divergência/), {
      target: { value: "Diferença na coluna K por pendência cadastral a regularizar." },
    });
    await waitFor(() => expect(exportar.disabled).toBe(false));
  });
});
