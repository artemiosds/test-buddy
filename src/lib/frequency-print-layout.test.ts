import { beforeEach, expect, it, vi } from "vitest";
import type jsPDF from "jspdf";
import type { AssinaturaResolvida } from "./pdf-assinaturas";
import { frequencyPrintAutoFit, frequencyPrintLayout } from "./frequency-print-layout";
import { gerarFolhaEfetivosOficial, type ItemFolha } from "./pdf-folha-efetivos-oficial";
import { gerarFolhaContratadosOficial } from "./pdf-folha-contratados-oficial";
import type { ItemContratado } from "./excel-folha-contratados";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const captured = vi.hoisted(() => ({ signatures: [] as AssinaturaResolvida[], doc: null as jsPDF | null, options: null as any }));
vi.mock("@/lib/pdf-institucional", () => ({ loadMunicipioInfo: async () => ({ data: null, logoData: null }) }));
vi.mock("@/lib/pdf-logos-base64", () => ({ LOGO_BRASAO: "", LOGO_PREFEITURA: "", LOGO_SAUDE: "" }));
vi.mock("@/lib/pdf-assinaturas", () => ({ resolverAssinaturasDocumento: async () => captured.signatures }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => { throw new Error("A PDF layout test must not query a real database"); } } }));
vi.mock("@/lib/pdf-pipeline", () => ({ finalizarPdf: async (doc: jsPDF, options: any) => { captured.doc = doc; captured.options = options; } }));
beforeEach(() => { captured.signatures = []; captured.doc = null; captured.options = null; });
function sample(name: string) {
  if (!process.env.PDF_REVIEW_DIR || !captured.doc) return;
  mkdirSync(process.env.PDF_REVIEW_DIR, { recursive: true });
  writeFileSync(join(process.env.PDF_REVIEW_DIR, name), Buffer.from(captured.doc.output("arraybuffer")));
}
const efetivos = (count: number): ItemFolha[] => Array.from({ length: count }, (_, i) => ({
  profissional: { id: String(i), nome: `PROFISSIONAL TESTE ${i + 1}`, matricula: i + 1, cargo: "ENFERMEIRO", setor: "SETOR TESTE", proj: 0, h_p: 0, c_h: 40, jorn: 8 },
  totais: { dias_trabalhados: 30, he_50: "12,5", incentivo: 0 },
}));
const contratados = (count: number): ItemContratado[] => Array.from({ length: count }, (_, i) => ({
  profissional: { nome: `PRESTADOR TESTE ${i + 1}`, matricula: i + 1, cpf: "00000000000", cargo: "ENFERMEIRO", setor: "SETOR TESTE", banco: "BANCO", agencia: "0001", conta_corrente: "000000-1" },
  linha: { dias_trabalhados: 30, he_50: 12.5 },
}));
const generateEfetivos = (count: number, compacto: boolean) => gerarFolhaEfetivosOficial({ competencia: { mes: 12, ano: 2026 }, emitidoPor: "TESTE SINTETICO", compacto, unidades: [{ codigo_unidade: "1.18.001", nome_unidade: "UNIDADE TESTE", grupos: [{ codigo_setor: "1", nome_setor: "SETOR TESTE", itens: efetivos(count) }] }] });
it("offers dense A4 auto-fit only for groups up to 18 professionals", () => {
  expect(frequencyPrintAutoFit(15).eligible).toBe(true);
  expect(frequencyPrintAutoFit(18).eligible).toBe(true);
  expect(frequencyPrintAutoFit(19).eligible).toBe(false);
  expect(frequencyPrintAutoFit(0).eligible).toBe(false);
  expect(frequencyPrintAutoFit(18).efetivosBottom).toBe(66);
  expect(frequencyPrintAutoFit(18).efetivosFontSize).toBe(5);
  expect(frequencyPrintAutoFit(18).contratadosPadding).toBeLessThan(0.8);
});

it("keeps the original defaults and reserves the signature band in compact mode", () => {
  expect(frequencyPrintLayout(false, false)).toEqual({ efetivosRowMin: 12, efetivosBottom: 74, contratadosBottom: 65, contratadosFont: 7.5, contratadosPadding: 1.2 });
  expect(frequencyPrintLayout(true, true).efetivosBottom).toBe(74);
  expect(frequencyPrintLayout(true, true).contratadosBottom).toBe(65);
  expect(frequencyPrintLayout(true, false).efetivosRowMin).toBeGreaterThanOrEqual(10);
});
it("fits a small synthetic Efetivos group on one compact page without losing rows", async () => {
  await generateEfetivos(8, false);
  const originalPages = captured.doc!.getNumberOfPages();
  await generateEfetivos(8, true);
  expect(captured.doc!.getNumberOfPages()).toBe(1);
  expect(originalPages).toBeGreaterThan(1);
  for (let i = 1; i <= 8; i++) expect(captured.doc!.output()).toContain(`PROFISSIONAL TESTE ${i}`);
  expect(captured.options.ySeloValidacaoMm).toBeCloseTo(180, 0);
  sample("efetivos-compacto.pdf");
});
it("fits small compact Efetivos with a reserved signature band when all measured rows fit", async () => {
  captured.signatures = [{ escopo: "global", titular_nome: "RESPONSAVEL TESTE", imageData: null } as AssinaturaResolvida];

  for (const count of [8, 15, 18]) {
    await generateEfetivos(count, true);
    expect(captured.doc!.getNumberOfPages()).toBe(1);
    expect(captured.options.assinaturas).toBe(captured.signatures);
    expect(captured.options.yPadraoMm).toBeCloseTo(148, 0);
    const output = captured.doc!.output();
    for (let i = 1; i <= count; i++) expect(output).toContain(`PROFISSIONAL TESTE ${i}`);
  }

  sample("efetivos-18-assinaturas-auto-fit.pdf");
  captured.signatures = [];
  await generateEfetivos(35, true);
  expect(captured.doc!.getNumberOfPages()).toBeGreaterThan(1);
  for (let i = 1; i <= 35; i++) expect(captured.doc!.output()).toContain(`PROFISSIONAL TESTE ${i}`);
});
it("fits 18 compact Contratados with signatures while preserving all rows", async () => {
  captured.signatures = [{ escopo: "global", titular_nome: "RESPONSAVEL TESTE", imageData: null } as AssinaturaResolvida];
  await gerarFolhaContratadosOficial({
    competencia: { mes: 12, ano: 2026 },
    unidadeNome: "UNIDADE TESTE",
    emitidoPor: "TESTE SINTETICO",
    itens: contratados(18),
    compacto: true,
  });
  expect(captured.doc!.getNumberOfPages()).toBe(1);
  expect(captured.options.assinaturas).toBe(captured.signatures);
  for (let i = 1; i <= 18; i++) expect(captured.doc!.output()).toContain(`PRESTADOR TESTE ${i}`);
  sample("contratados-18-assinaturas-auto-fit.pdf");
});

it("also keeps the small Contratados auto-fit when no signature is configured", async () => {
  captured.signatures = [];
  await gerarFolhaContratadosOficial({
    competencia: { mes: 12, ano: 2026 },
    unidadeNome: "UNIDADE TESTE",
    emitidoPor: "TESTE SINTETICO",
    itens: contratados(18),
    compacto: true,
  });
  expect(captured.doc!.getNumberOfPages()).toBe(1);
  expect(captured.options.assinaturas).toEqual([]);
  const output = captured.doc!.output();
  for (let i = 1; i <= 18; i++) expect(output).toContain(`PRESTADOR TESTE ${i}`);
});

it("preserves every long Contratados row when auto-fit still needs additional pages", async () => {
  captured.signatures = [{ escopo: "global", titular_nome: "RESPONSAVEL TESTE", imageData: null } as AssinaturaResolvida];
  const itensLongos = contratados(18).map((item, index) => ({
    ...item,
    profissional: {
      ...item.profissional,
      nome: `PRESTADOR LONGO ${index + 1} ${"NOME COMPLETO ".repeat(12)}`,
      cargo: "PROFISSIONAL DE SAUDE COM DESCRICAO EXTENSA ".repeat(4),
      setor: "SETOR DE ATENDIMENTO MULTIDISCIPLINAR ".repeat(4),
    },
  }));
  await gerarFolhaContratadosOficial({
    competencia: { mes: 12, ano: 2026 },
    unidadeNome: "UNIDADE TESTE",
    emitidoPor: "TESTE SINTETICO",
    itens: itensLongos,
    compacto: true,
  });

  expect(captured.doc!.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  const output = captured.doc!.output();
  for (let i = 1; i <= 18; i++) expect(output).toContain(`PRESTADOR LONGO ${i}`);
  expect(captured.options.assinaturas).toBe(captured.signatures);
  sample("contratados-18-conteudo-longo-auto-fit.pdf");
});

it("keeps all Contratados rows and final page totals with both layout modes", async () => {
  captured.signatures = [];
  for (const compacto of [false, true]) {
    await gerarFolhaContratadosOficial({ competencia: { mes: 12, ano: 2026 }, unidadeNome: "UNIDADE TESTE", emitidoPor: "TESTE SINTETICO", itens: contratados(60), compacto });
    const count = captured.doc!.getNumberOfPages();
    expect(count).toBeGreaterThan(1);
    const text = captured.doc!.output();
    for (let i = 1; i <= 60; i++) expect(text).toContain(`PRESTADOR TESTE ${i}`);
    for (let i = 1; i <= count; i++) expect(text).toContain(` ${i} de ${count}`);
    sample(compacto ? "contratados-compacto.pdf" : "contratados-normal.pdf");
  }
});
