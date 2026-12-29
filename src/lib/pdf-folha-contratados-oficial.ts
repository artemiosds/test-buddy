import { frequencyPrintAutoFit, frequencyPrintLayout } from "@/lib/frequency-print-layout";
import { lotacaoDoItem } from "@/lib/lotacao-formatador";
/**
 * Gerador de PDF "Folha de Frequência — Contratados/Prestadores".
 *
 * Réplica visual do padrão AGILIBlue aplicado ao modelo CER/HMO
 * (uma linha por prestador, com dados bancários). A4 paisagem, margens 10 mm.
 * Só deve ser chamado com folhas cujas linhas estejam APROVADAS.
 */
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { loadMunicipioInfo, type MunicipioInfo } from "@/lib/pdf-institucional";
import { fmtCPF, fmtConta, type ItemContratado } from "@/lib/excel-folha-contratados";
import { resolverAssinaturasDocumento } from "@/lib/pdf-assinaturas";
import { finalizarPdf } from "@/lib/pdf-pipeline";
import { LOGO_PREFEITURA, LOGO_SAUDE, LOGO_BRASAO } from "@/lib/pdf-logos-base64";

export type PdfContratadosInput = {
  competencia: { mes: number; ano: number };
  unidadeNome: string;
  itens: ItemContratado[];
  emitidoPor: string;
  secretariaId?: string | null;
  unidadeId?: string | null;
  compacto?: boolean;
};

const MARGEM = 10;
const LINHA_ALTURA = 10;

const COR_NIVEL_1: [number, number, number] = [139, 106, 42];
const COR_NIVEL_2: [number, number, number] = [184, 147, 74];
const COR_NIVEL_3: [number, number, number] = [212, 168, 83];
const COR_BORDA: [number, number, number] = [0, 0, 0];
const COR_TEXTO: [number, number, number] = [0, 0, 0];

type Col = {
  key: string;
  w: number;
  label: string;
  align: "left" | "center" | "right";
  mono?: boolean;
};

// larguras somam ~277 mm (A4 landscape com 10 mm de margem)
const COLS: Col[] = [
  { key: "n", w: 8, label: "Nº", align: "center" },
  { key: "nome", w: 52, label: "NOME", align: "left" },
  { key: "cpf", w: 26, label: "C.P.F.", align: "center", mono: true },
  { key: "cargo", w: 30, label: "CARGO", align: "left" },
  { key: "lot", w: 28, label: "LOTAÇÃO", align: "left" },
  { key: "dias", w: 9, label: "DIAS", align: "center", mono: true },
  { key: "falta", w: 9, label: "FALTA", align: "center", mono: true },
  { key: "att", w: 9, label: "ATT", align: "center", mono: true },
  { key: "he50", w: 11, label: "H.E\n50%", align: "center", mono: true },
  { key: "he100", w: 11, label: "H.E\n100%", align: "center", mono: true },
  { key: "adn", w: 9, label: "ADN", align: "center", mono: true },
  { key: "plant", w: 12, label: "PLAN-\nTÕES", align: "center", mono: true },
  { key: "sob", w: 13, label: "SOBRE-\nAVISOS", align: "center", mono: true },
  { key: "inc", w: 12, label: "INCEN-\nTIVO", align: "center", mono: true },
  { key: "conta", w: 38, label: "CONTA", align: "left", mono: true },
];

function n(v: number | string | null | undefined): string {
  if (v == null || v === "") return "-";
  const texto = String(v).trim();
  if (!texto) return "-";
  const x = Number(texto.replace(",", "."));
  if (isNaN(x)) return String(v);
  if (x === 0) return "-";
  return Number.isInteger(x) ? String(x) : (/^-?\d+[.,]\d+$/.test(texto) ? texto.replace(".", ",") : x.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
}

function drawInstitutionalBox(
  doc: jsPDF,
  info: { data: MunicipioInfo | null; logoData: string | null },
  logos: { prefeitura: string; brasao: string; saude: string },
  subtitulo: string,
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const x = MARGEM;
  const y = 8;
  const w = pageWidth - MARGEM * 2;
  const h = 22;

  doc.setDrawColor(...COR_BORDA);
  doc.setLineWidth(0.3);
  doc.rect(x, y, w, h);

  const logoSize = 18;
  // Logo 1 (esquerda)
  if (logos.prefeitura) {
    try {
      doc.addImage(logos.prefeitura, "JPEG", x + 2, y + 2, logoSize, logoSize);
    } catch { /* ignore */ }
  }

  // Logo 3 (direita)
  if (logos.saude) {
    try {
      doc.addImage(logos.saude, "PNG", x + w - logoSize - 2, y + 2, logoSize, logoSize);
    } catch { /* ignore */ }
  }

  const cx = x + w / 2;
  // Logo 2 (centro)
  if (logos.brasao) {
    try {
      doc.addImage(logos.brasao, "PNG", cx - (logoSize * 0.8) / 2, y + 1, logoSize * 0.8, logoSize * 0.8);
    } catch { /* ignore */ }
  }

  const uf = info.data?.uf ?? "PA";
  const nome = (info.data?.nome_municipio ?? "ORIXIMINÁ").toUpperCase();

  doc.setTextColor(...COR_TEXTO);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(`ESTADO DO ${uf === "PA" ? "PARÁ" : uf}`, cx, y + 15.5, { align: "center" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(`PREFEITURA MUNICIPAL DE ${nome}`, cx, y + 19.5, { align: "center" });
  // doc.setFont("helvetica", "normal");
  // doc.setFontSize(9);
  // doc.text("SECRETARIA MUNICIPAL DE SAÚDE", x + 24, y + 17);
  if (subtitulo) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(subtitulo, x + w - 2, y + 6, { align: "right" });
  }
}

function drawHierBar(doc: jsPDF, y: number, color: [number, number, number], text: string): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const w = pageWidth - MARGEM * 2;
  const h = 4.8;
  doc.setFillColor(...color);
  doc.rect(MARGEM, y, w, h, "F");
  doc.setDrawColor(...COR_BORDA);
  doc.setLineWidth(0.2);
  doc.rect(MARGEM, y, w, h);
  doc.setTextColor(255, 255, 255);
  doc.setFont("courier", "bold");
  doc.setFontSize(8.5);
  doc.text(text, MARGEM + 2, y + 3.4);
  return y + h;
}

function drawTableHeader(doc: jsPDF, y: number): number {
  const h = 9;
  let x = MARGEM;
  doc.setDrawColor(...COR_BORDA);
  doc.setLineWidth(0.2);
  doc.setFillColor(240, 240, 240);
  const totalW = COLS.reduce((s, c) => s + c.w, 0);
  doc.rect(MARGEM, y, totalW, h, "F");
  doc.setTextColor(...COR_TEXTO);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  for (const c of COLS) {
    doc.rect(x, y, c.w, h);
    const lines = c.label.split("\n");
    if (lines.length === 1) {
      doc.text(lines[0], x + c.w / 2, y + h / 2 + 1.1, { align: "center" });
    } else {
      doc.text(lines[0], x + c.w / 2, y + 3.4, { align: "center" });
      doc.text(lines[1], x + c.w / 2, y + 6.6, { align: "center" });
    }
    x += c.w;
  }
  return y + h;
}

function drawRow(doc: jsPDF, y: number, idx: number, item: ItemContratado): number {
  const p = item.profissional;
  const l = item.linha ?? {};
  const values: Record<string, string> = {
    n: String(idx),
    nome: p.nome ?? "",
    cpf: fmtCPF(p.cpf),
    cargo: p.cargo ?? "-",
    lot: p.setor ?? "-",
    dias: n(l.dias_trabalhados as number),
    falta: n(l.dias_falta as number),
    att: n(l.atestado as number),
    he50: n(l.he_50 as number),
    he100: n(l.he_100 as number),
    adn: n(l.adn as number),
    plant: n(l.plantoes as number),
    sob: n(l.sobreaviso as number),
    inc: n(l.incentivo as number),
    conta: fmtConta(p),
  };

  let x = MARGEM;
  doc.setDrawColor(...COR_BORDA);
  doc.setLineWidth(0.15);
  doc.setTextColor(...COR_TEXTO);
  for (const c of COLS) {
    doc.rect(x, y, c.w, LINHA_ALTURA);
    doc.setFont(c.mono ? "courier" : "helvetica", "normal");
    doc.setFontSize(7.5);
    const val = values[c.key] ?? "";
    const tx = c.align === "left" ? x + 1.5 : c.align === "right" ? x + c.w - 1.5 : x + c.w / 2;
    const isTextoLongo =
      c.key === "nome" || c.key === "cargo" || c.key === "lot" || c.key === "conta";
    if (isTextoLongo) {
      // Quebra em até 2 linhas, com truncamento (elipse) se ultrapassar
      const linhas = doc.splitTextToSize(val, c.w - 2) as string[];
      const usadas = linhas.slice(0, 2);
      if (linhas.length > 2) {
        const ult = usadas[1];
        usadas[1] = ult.length > 3 ? ult.slice(0, ult.length - 1).trimEnd() + "…" : ult;
      }
      const startY = usadas.length === 1 ? y + LINHA_ALTURA / 2 + 1.2 : y + LINHA_ALTURA / 2 - 1.2;
      usadas.forEach((ln, i) => {
        doc.text(ln, tx, startY + i * 3.2, { align: c.align });
      });
    } else {
      const ty = y + LINHA_ALTURA / 2 + 1.2;
      doc.text(val, tx, ty, { align: c.align, maxWidth: c.w - 2 });
    }
    x += c.w;
  }
  return y + LINHA_ALTURA;
}

function drawFooter(doc: jsPDF, emitidoPor: string, emissaoStr: string) {
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  const total = doc.getNumberOfPages();
  const y1 = pageHeight - 12;
  const y2 = pageHeight - 7;
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setDrawColor(...COR_BORDA);
    doc.setLineWidth(0.2);
    doc.line(MARGEM, y1 - 3, pageWidth - MARGEM, y1 - 3);
    doc.setTextColor(...COR_TEXTO);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(`Data: ${emissaoStr}`, MARGEM, y1);
    doc.text(`Página: ${i} de ${total}`, pageWidth / 2, y1, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(90, 90, 90);
    doc.text(`Data da emissão: ${emissaoStr}`, MARGEM, y2);
    doc.text("ÁGILIBlue Recursos Humanos - Ágili Software Brasil", pageWidth / 2, y2, {
      align: "center",
    });
    doc.text(`Emitido por: ${emitidoPor}`, pageWidth - MARGEM, y2, { align: "right" });
  }
}

export async function gerarFolhaContratadosOficial(input: PdfContratadosInput): Promise<void> {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const info = await loadMunicipioInfo();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const MARGEM_PDF = 10;

  const logoPrefeitura = LOGO_PREFEITURA;
  const logoBrasaoAlt = LOGO_BRASAO;
  const logoSaude = LOGO_SAUDE;

  const assinaturas = await resolverAssinaturasDocumento("folha_contratados", {
    secretariaId: input.secretariaId ?? null,
    unidadeId: input.unidadeId ?? null,
  });

  const MESES = [
    "JANEIRO",
    "FEVEREIRO",
    "MARÇO",
    "ABRIL",
    "MAIO",
    "JUNHO",
    "JULHO",
    "AGOSTO",
    "SETEMBRO",
    "OUTUBRO",
    "NOVEMBRO",
    "DEZEMBRO",
  ];
  const compStr = `${MESES[(input.competencia.mes - 1 + 12) % 12]}/${input.competencia.ano}`;
  const unidadeUp = (input.unidadeNome || "-").toUpperCase();

  const nomeMunicipio = (info.data?.nome_municipio ?? "ORIXIMINÁ").toUpperCase();
  const ufTexto = (info.data?.uf ?? "PA") === "PA" ? "PARÁ" : (info.data?.uf ?? "PA");

  const drawHeader = () => {
    // NÍVEL 1 — linha de logos no topo (y = 6 .. 22 mm, altura máx. 16 mm)
    const logoH = 16;
    const logoY = 6;
    const cx = pageW / 2;

    if (logoPrefeitura) {
      try {
        doc.addImage(logoPrefeitura, "JPEG", MARGEM_PDF, logoY, logoH, logoH);
      } catch (e) { console.warn(e); }
    }
    if (logoBrasaoAlt) {
      try {
        doc.addImage(logoBrasaoAlt, "PNG", cx - logoH / 2, logoY, logoH, logoH);
      } catch (e) { console.warn(e); }
    }
    if (logoSaude) {
      try {
        doc.addImage(logoSaude, "PNG", pageW - MARGEM_PDF - logoH, logoY, logoH, logoH);
      } catch (e) { console.warn(e); }
    }

    // NÍVEL 2 — bloco de texto institucional, abaixo das imagens
    doc.setTextColor(0, 0, 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(`ESTADO DO ${ufTexto}`, cx, 25, { align: "center" });
    doc.setFontSize(10);
    doc.text(`PREFEITURA MUNICIPAL DE ${nomeMunicipio}`, cx, 30, { align: "center" });
    doc.setFontSize(9);
    doc.text("SECRETARIA MUNICIPAL DE SAÚDE", cx, 35, { align: "center" });
    const tituloUnidade = `${unidadeUp} — FREQUÊNCIA DOS PRESTADORES — MÊS ${compStr}`;
    doc.text(tituloUnidade, cx, 40, { align: "center", maxWidth: pageW - MARGEM_PDF * 2 - 4 });

    // Linha divisória
    doc.setDrawColor(120, 120, 120);
    doc.setLineWidth(0.3);
    doc.line(MARGEM_PDF, 42, pageW - MARGEM_PDF, 42);
  };


  const head = [
    [
      "Nº",
      "NOME",
      "C.P.F.",
      "CARGO",
      "LOTAÇÃO",
      "DIAS",
      "FLT",
      "ATT",
      "50%",
      "100%",
      "ADN",
      "PLANT.",
      "SOBR.",
      "INC.",
      "CONTA",
    ],
  ];


  const body = input.itens.map((it, i) => {
    const p = it.profissional;
    const l = it.linha ?? {};
    const situacao = (it as any).situacao;
    const nVal = (v: any) => {
      if (v == null || v === "") return "-";
      const texto = String(v).trim();
      if (!texto) return "-";
      const x = Number(texto.replace(",", "."));
      if (isNaN(x)) return String(v);
      if (x === 0) return "-";
      return Number.isInteger(x) ? String(x) : (/^-?\d+[.,]\d+$/.test(texto) ? texto.replace(".", ",") : x.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
    };
    return [
      String(i + 1),
      p.nome ?? "",
      fmtCPF(p.cpf),
      p.cargo ?? "",
      lotacaoDoItem(it, input.unidadeNome),


      (situacao && situacao !== "Ativo" ? situacao : nVal(l.dias_trabalhados)),
      nVal(l.dias_falta),
      nVal(l.atestado),
      nVal(l.he_50),
      nVal(l.he_100),
      nVal(l.adn),
      nVal(l.plantoes),
      nVal(l.sobreaviso),
      nVal(l.incentivo),
      fmtConta(p),
    ];
  });

  const hasSignatures = assinaturas.some(a => a.escopo !== "ausente" && (!!a.imageData || !!a.titular_nome));
  const layout = frequencyPrintLayout(!!input.compacto, hasSignatures);
  const autoFit = input.compacto ? frequencyPrintAutoFit(input.itens.length) : null;
  const usarAjusteDenso = !!autoFit?.eligible;
  autoTable(doc, {
    head,
    body,
    startY: 44,
    tableWidth: "auto",
    // Faixa compacta: tabela até 145 mm, assinaturas até 177 mm e validação abaixo.
    margin: { left: 10, right: 10, top: 44, bottom: layout.contratadosBottom },
    rowPageBreak: "avoid",
    styles: {
      fontSize: usarAjusteDenso ? autoFit!.contratadosFont : layout.contratadosFont,
      textColor: [0, 0, 0],
      cellPadding: usarAjusteDenso ? autoFit!.contratadosPadding : layout.contratadosPadding,
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      overflow: "linebreak",
      valign: "middle",
    },
    headStyles: {
      fillColor: [240, 243, 246],
      textColor: [0, 0, 0],
      fontStyle: "bold",
      halign: "center",
      valign: "middle",
      fontSize: 7,
      cellPadding: 1.2,
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      1: { cellWidth: 45, halign: "left" },
      2: { cellWidth: 24, halign: "center" },
      3: { cellWidth: 32, halign: "left" },
      4: { cellWidth: 28, halign: "center" },
      5: { halign: "center" },
      6: { halign: "center" },
      7: { halign: "center" },
      8: { halign: "center" },
      9: { halign: "center" },
      10: { halign: "center" },
      11: { halign: "center" },
      12: { halign: "center" },
      13: { halign: "center" },
      14: { cellWidth: 38, halign: "left" },
    },
    didDrawPage: (data) => {
      drawHeader();
      const emissao = new Date().toLocaleString("pt-BR");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(90, 90, 90);
      

      
      // Rodapé da página (não confundir com bloco de assinaturas)
      doc.text(`Emissão: ${emissao} | Emitido por: ${input.emitidoPor}`, MARGEM_PDF, pageH - 5);

    },
  });

  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(90, 90, 90);
    doc.text(`Página ${page} de ${doc.getNumberOfPages()}`, pageW / 2, pageH - 5, { align: "center" });
  }

  // Assinaturas compactas em todas as páginas; validação eletrônica só na última.
  const assinaturaBaseY: number | undefined =
    assinaturas.length > 0 ? pageH - 62 : undefined;

  const compFile = `${String(input.competencia.mes).padStart(2, "0")}-${input.competencia.ano}`;
  await finalizarPdf(doc, {
    filename: `folha-contratados-oficial-${compFile}.pdf`,
    tipo: "folha_contratados",
    unidadeId: input.unidadeId ?? null,
    secretariaId: input.secretariaId ?? null,
    assinaturas,
    yPadraoMm: assinaturaBaseY,
    ySeloValidacaoMm: pageH - 30,
    tamanhoMaximoAssinaturaPercentual: 55,
    forcarYPadraoAssinaturas: true,
    xPadraoMm: MARGEM_PDF,
    competencia: input.competencia,
  });

}
