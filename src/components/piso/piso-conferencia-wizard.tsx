import { useMemo, useState } from "react";
import { toast } from "@/lib/toast";
import {
  AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, ClipboardCheck,
  Download, FileSpreadsheet, FileText, Loader2, Search, ShieldCheck, Upload,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { extrairTextoPdf, renderizarPaginasJpeg } from "@/lib/piso-fopag-pdf";
import { ocrLocalPdf } from "@/lib/piso-ocr-local";
import { getExtracaoConfig } from "@/lib/piso-extracao-config.functions";
import { janelasContinuas, parseFopagTexto, parseFopagIA, type FopagExtracao } from "@/lib/piso-fopag-parser";
import { extrairFopagPorIA } from "@/lib/piso-fopag-ia.functions";
import {
  auditarPiso, carregarXlsx, extrairFopagPlanilha, extrairFopagPdf,
  extrairPrestadores, exportarPisoConferido,
  type AnalisePiso, type PendenciaPiso,
} from "@/lib/piso-conferencia-ministerio";
import type * as XLSX from "xlsx-js-style";
import { processarPrestadoresLote, baixarConsolidadoPrestadores } from "@/lib/piso-prestadores-lote";
import { criarPlanilhaFopagPdf } from "@/lib/piso-fopag-planilha-pdf";
import { detalheFalhaPiso, extracaoLocalApta, falhaEtapaPiso } from "@/lib/piso-conferencia-diagnostico";
import {
  nomeArquivoFopag, nomeArquivoPisoFinal, nomeArquivoPrestadoresOficial,
} from "@/lib/piso-nomes-arquivos";

type Progresso = { feito: number; total: number; etapa: string };
type EntradaFopag = { fontes: ReturnType<typeof extrairFopagPdf>["fontes"]; competencia: string | null };

type Etapa = "1" | "2" | "3";

/** Contrato da frente B: pode não existir em análises/dados antigos. */
type ChecklistTotais = {
  g: { origem: number; gravado: number; diferenca: number };
  i: { origem: number; gravado: number; diferenca: number };
  k: { origem: number; gravado: number; diferenca: number };
  ok: boolean;
};
type EntraSai = {
  entraram?: unknown[] | number;
  sairam?: unknown[] | number;
  fixosPreservados?: unknown[] | number;
  pendenciasNovos?: unknown[] | number;
};
type AnaliseComChecklist = AnalisePiso & { checklist?: ChecklistTotais; entraSai?: EntraSai };

const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const contagem = (v: unknown[] | number | undefined) =>
  Array.isArray(v) ? v.length : typeof v === "number" ? v : 0;
const semAcento = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

const CATEGORIAS_FOPAG = ["AUXILIAR", "ENFERMEIRO", "TECNICO"] as const;
function categoriaDoNome(nome: string): (typeof CATEGORIAS_FOPAG)[number] | null {
  const n = semAcento(nome);
  if (/AUXILIAR|\bAUX\b/.test(n)) return "AUXILIAR";
  if (/TECNIC|\bTEC\b/.test(n)) return "TECNICO";
  if (/ENFERMEIR/.test(n)) return "ENFERMEIRO";
  return null;
}

/** As 10 unidades de prestadores esperadas no fechamento (incl. TFD, mesmo vazia). */
const UNIDADES_PRESTADORES: { rotulo: string; padrao: RegExp }[] = [
  { rotulo: "H.M.O.", padrao: /HMO|HOSPITAL MUNICIPAL/ },
  { rotulo: "H.M.S.D.S.", padrao: /HMSDS|MATERNIDADE|SAO DOMINGOS/ },
  { rotulo: "UBS", padrao: /UBS|UNIDADE BASICA/ },
  { rotulo: "SAMU", padrao: /SAMU/ },
  { rotulo: "CAPS", padrao: /CAPS/ },
  { rotulo: "CER", padrao: /CER|CENTRO ESPECIALIZADO/ },
  { rotulo: "CTA/Vig. Saúde", padrao: /CTA|VIG SAUDE/ },
  { rotulo: "Vig. Epidemiológica", padrao: /EPIDEMIOLOG/ },
  { rotulo: "TFD", padrao: /TFD/ },
  { rotulo: "Prédio/Secretaria", padrao: /PREDIO|SECRETARIA/ },
];
function unidadesDosArquivos(arquivos: File[]) {
  return UNIDADES_PRESTADORES.filter(u =>
    arquivos.some(f => u.padrao.test(semAcento(f.name).replace(/[^A-Z0-9]+/g, " "))));
}

const ETAPAS: { value: Etapa; numero: string; titulo: string; descricao: string }[] = [
  { value: "1", numero: "01", titulo: "Anexar os arquivos", descricao: "FOPAG → Prestadores → Piso do mês anterior" },
  { value: "2", numero: "02", titulo: "Diagnóstico", descricao: "Diferença, entra/sai e checklist G/I/K" },
  { value: "3", numero: "03", titulo: "Downloads oficiais", descricao: "Os 3 arquivos conferidos do mês" },
];

function normalizarBusca(valor: string) {
  return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}

function contextoPendencia(pendencia: PendenciaPiso, analise: AnalisePiso) {
  const finaisCpf = [...pendencia.mensagem.matchAll(/final\s*(\d{4})/gi)].map((match) => match[1]);
  return analise.fontes
    .filter((fonte) => finaisCpf.some((final) => fonte.cpf.endsWith(final)))
    .map((fonte) => fonte.cpf + " " + fonte.nome)
    .join(" ");
}

function Indicador({ rotulo, valor, detalhe, icone: Icon }: {
  rotulo: string;
  valor: string | number;
  detalhe: string;
  icone: LucideIcon;
}) {
  return (
    <Card className="border-border/80 bg-card">
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{rotulo}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{valor}</p>
          <p className="mt-1 text-xs text-muted-foreground">{detalhe}</p>
        </div>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </CardContent>
    </Card>
  );
}

async function lerPdf(file: File, competencia: string, usarIA: boolean): Promise<FopagExtracao> {
  if (file.size > 80 * 1024 * 1024) throw new Error(`PDF ${file.name} excede 80MB.`);
  const contexto = `PDF "${file.name}"`;
  let texto: Awaited<ReturnType<typeof extrairTextoPdf>>;
  try {
    texto = await extrairTextoPdf(file);
  } catch (erro) {
    throw falhaEtapaPiso(`${contexto} — leitura do arquivo`, erro);
  }
  if (texto.paginasComErro.length) {
    const primeiras = texto.paginasComErro.slice(0, 3)
      .map(p => `página ${p.pagina}: ${p.erro}`).join("; ");
    throw new Error(`${contexto}: falha na leitura de ${texto.paginasComErro.length} página(s). ${primeiras}`);
  }

  const local = texto.pesquisavel ? parseFopagTexto(texto.paginas) : null;
  // Reutiliza PDF pesquisável com extração íntegra e profissionais reconhecidos.
  // Havendo divergência, não substitui o documento original por dados presumidos.
  if (local && extracaoLocalApta(local)) return local;
  // Sem autorização para IA, mantém leitura local/OCR com a validação financeira
  // existente; uma extração parcial continuará bloqueada na conciliação oficial.
  if (!usarIA) {
    if (local?.funcionarios.length) return local;
    try {
      const config = await getExtracaoConfig();
      const ocr = await ocrLocalPdf(file, texto.numPages, { idioma: config.ocr_idioma });
      if (ocr.paginasComErro.length) {
        throw new Error(`${ocr.paginasComErro.length} página(s) falharam no OCR local.`);
      }
      const extraido = parseFopagTexto(ocr.paginas);
      if (extraido.funcionarios.length) return extraido;
      throw new Error("nenhum profissional identificado no texto/OCR. Verifique se é FOPAG de enfermagem ou autorize a leitura por IA.");
    } catch (erro) {
      throw falhaEtapaPiso(`${contexto} — OCR local`, erro);
    }
  }

  try {
    const janelas = janelasContinuas(texto.numPages, texto.paginas, 12);
    const payloads: { competencia?: string | null; funcionarios?: unknown[] }[] = [];
    for (const janela of janelas) {
      const paginas = await renderizarPaginasJpeg(file, janela);
      if (!paginas.length) throw new Error("nenhuma página foi renderizada.");
      // Motor externo configurado com múltiplos provedores e failover.
      const retorno = await extrairFopagPorIA({ data: { paginas, competencia_hint: competencia } });
      payloads.push({ competencia: retorno.competencia, funcionarios: retorno.funcionarios });
    }
    const extracao = parseFopagIA(payloads);
    if (!extracao.funcionarios.length) {
      throw new Error("a IA não identificou profissionais de enfermagem neste documento. Confira se é um PDF complementar e se os vínculos foram reconhecidos.");
    }
    return extracao;
  } catch (erro) {
    throw falhaEtapaPiso(`${contexto} — extração por IA`, erro);
  }
}

function salvarArquivo(bytes: Uint8Array, nome: string) {
  const copia = new Uint8Array(bytes.byteLength);
  copia.set(bytes);
  const url = URL.createObjectURL(new Blob([copia], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function ChecklistTotaisView({ checklist }: { checklist?: ChecklistTotais }) {
  if (!checklist) {
    return (
      <div className="rounded-xl border border-border/70 bg-muted/20 p-3 text-sm text-muted-foreground">
        Checklist automático de totais G/I/K não disponível nesta análise. Confira os totais
        das origens contra o arquivo final antes de liberar.
      </div>
    );
  }
  const linhas = [
    { coluna: "G — Adicional noturno", ...checklist.g },
    { coluna: "I — Encargos (INSS/IRRF · ISS)", ...checklist.i },
    { coluna: "K — Vantagens variáveis", ...checklist.k },
  ];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold">Checklist de totais G/I/K — origens × gravado no Piso</p>
        <Badge variant={checklist.ok ? "secondary" : "destructive"}>
          {checklist.ok ? "Diferença R$ 0,00" : "Há diferença a explicar"}
        </Badge>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border/70">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border/70 bg-muted/30 text-left text-xs text-muted-foreground">
              <th className="px-3 py-2 font-medium">Coluna</th>
              <th className="px-3 py-2 text-right font-medium">FOPAG + Prestadores</th>
              <th className="px-3 py-2 text-right font-medium">Gravado no Piso</th>
              <th className="px-3 py-2 text-right font-medium">Diferença</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map(l => (
              <tr key={l.coluna} className="border-b border-border/50 last:border-0">
                <td className="px-3 py-2 font-medium">{l.coluna}</td>
                <td className="px-3 py-2 text-right tabular-nums">{fmtBRL(l.origem)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{fmtBRL(l.gravado)}</td>
                <td className={`px-3 py-2 text-right font-semibold tabular-nums ${Math.abs(l.diferenca) < 0.005 ? "text-primary" : "text-destructive"}`}>
                  {fmtBRL(l.diferenca)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EntraSaiView({ entraSai }: { entraSai?: EntraSai }) {
  if (!entraSai) return null;
  const itens = [
    { rotulo: "Entraram no mês", valor: contagem(entraSai.entraram), detalhe: "Incluídos no arquivo final" },
    { rotulo: "Saíram no mês", valor: contagem(entraSai.sairam), detalhe: "Retirados do arquivo final" },
    { rotulo: "Cadastros fixos preservados", valor: contagem(entraSai.fixosPreservados), detalhe: "Mantidos como no mês anterior" },
    { rotulo: "Novos com pendência", valor: contagem(entraSai.pendenciasNovos), detalhe: "Entradas que exigem conferência" },
  ];
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">Entra/sai em relação ao mês anterior</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {itens.map(item => (
          <div key={item.rotulo} className="rounded-xl border border-border/70 bg-muted/20 p-3">
            <p className="text-xs text-muted-foreground">{item.rotulo}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{item.valor}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{item.detalhe}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PisoConferenciaWizard({ competenciaInicial }: { competenciaInicial?: string } = {}) {
  const [competencia, setCompetencia] = useState(
    competenciaInicial && /^20\d{2}-(0[1-9]|1[0-2])$/.test(competenciaInicial) ? competenciaInicial : "",
  );
  const [fopag, setFopag] = useState<File[]>([]);
  const [prestadores, setPrestadores] = useState<File[]>([]);
  const [consolidadoPrestadores, setConsolidadoPrestadores] = useState<Uint8Array | null>(null);
  const [rascunhoFopag, setRascunhoFopag] = useState<Uint8Array | null>(null);
  const [modelo, setModelo] = useState<File | null>(null);
  const [usarIA, setUsarIA] = useState(false);
  const [progresso, setProgresso] = useState<Progresso | null>(null);
  const [analise, setAnalise] = useState<AnalisePiso | null>(null);
  const [modeloLido, setModeloLido] = useState<XLSX.WorkBook | null>(null);
  const [confirmado, setConfirmado] = useState(false);
  const [justificativaDivergencia, setJustificativaDivergencia] = useState("");
  const [erroAnalise, setErroAnalise] = useState<string | null>(null);
  const [etapa, setEtapa] = useState<Etapa>("1");
  const [filtroPendencias, setFiltroPendencias] = useState("");

  const bloqueios = analise?.pendencias.filter(p => p.tipo === "bloqueio") ?? [];
  const avisos = analise?.pendencias.filter(p => p.tipo === "aviso") ?? [];
  const fontesFopag = analise?.fontes.filter(f => f.origem === "FOPAG").length ?? 0;
  const fontesPrestadores = analise?.fontes.filter(f => f.origem === "PRESTADORES").length ?? 0;
  const emProcessamento = !!progresso && progresso.feito < progresso.total;
  const checklist = (analise as AnaliseComChecklist | null)?.checklist;
  const entraSai = (analise as AnaliseComChecklist | null)?.entraSai;
  // Com checklist automático, a liberação é condicionada a ele (ok ou
  // divergência explicada); sem checklist (dados antigos), vale a
  // confirmação manual do operador.
  const liberacaoTotais = checklist
    ? checklist.ok || justificativaDivergencia.trim().length >= 10
    : confirmado;
  const pronto = !!analise && !bloqueios.length && liberacaoTotais && !!modeloLido;
  const conferido = !!analise && !bloqueios.length && (checklist ? checklist.ok : confirmado);
  // Nomes oficiais do guia; a FOPAG só sai com o nome oficial quando
  // conferida — antes disso o prefixo RASCUNHO_ evita confundir com o
  // arquivo oficial do fechamento (o título interno da planilha idem).
  const nomeFopag = `${conferido ? "" : "RASCUNHO_"}${nomeArquivoFopag(competencia)}`;
  const nomePrestadores = nomeArquivoPrestadoresOficial(competencia);
  const nomePisoFinal = nomeArquivoPisoFinal(competencia);
  const somentePlanilha = fopag.length === 1 && /\.xlsx$/i.test(fopag[0]?.name ?? "");
  const somentePdf = fopag.length > 0 && fopag.every(f => /\.pdf$/i.test(f.name));
  const formatoFopagValido = somentePlanilha || somentePdf;
  const formatoPrestadoresValido = prestadores.length > 0 && prestadores.every(f => /\.xlsx$/i.test(f.name));
  const formatoModeloValido = !!modelo && /\.xlsx$/i.test(modelo.name);
  const competenciaValida = /^20\d{2}-(0[1-9]|1[0-2])$/.test(competencia);
  const entradasProntas = competenciaValida && formatoFopagValido && formatoPrestadoresValido && formatoModeloValido;
  const categoriasFopag = CATEGORIAS_FOPAG.filter(c =>
    fopag.some(f => categoriaDoNome(f.name) === c));
  const categoriasFaltantes = CATEGORIAS_FOPAG.filter(c => !categoriasFopag.includes(c));
  const unidadesPresentes = unidadesDosArquivos(prestadores);
  const unidadesFaltantes = UNIDADES_PRESTADORES.filter(u => !unidadesPresentes.includes(u));
  const prestadoresConsolidado = prestadores.length === 1 && /CONSOLIDADO/i.test(prestadores[0]?.name ?? "");
  const pendenciasFiltradas = useMemo(() => {
    if (!analise) return [];
    const termo = normalizarBusca(filtroPendencias);
    if (!termo) return analise.pendencias;
    return analise.pendencias.filter(p =>
      normalizarBusca(p.mensagem + " " + contextoPendencia(p, analise)).includes(termo)
    );
  }, [analise, filtroPendencias]);
  const bloqueiosFiltrados = pendenciasFiltradas.filter(p => p.tipo === "bloqueio");
  const avisosFiltrados = pendenciasFiltradas.filter(p => p.tipo === "aviso");

  function invalidarAnalise() {
    setAnalise(null);
    setModeloLido(null);
    setConfirmado(false);
    setJustificativaDivergencia("");
    setConsolidadoPrestadores(null);
    setRascunhoFopag(null);
    setErroAnalise(null);
    setProgresso(null);
    setFiltroPendencias("");
    setEtapa("1");
  }

  async function analisar() {
    setAnalise(null);
    setModeloLido(null);
    setConfirmado(false);
    setJustificativaDivergencia("");
    setConsolidadoPrestadores(null);
    setRascunhoFopag(null);
    setErroAnalise(null);
    setProgresso(null);
    setFiltroPendencias("");
    setEtapa("1");
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(competencia)) {
      toast.error("Informe a competência no formato AAAA-MM.");
      return;
    }
    if (!fopag.length || !prestadores.length || !modelo) {
      toast.error("Anexe FOPAG, Prestadores e o modelo original do Ministério.");
      return;
    }
    const somentePlanilha = fopag.length === 1 && /\.xlsx$/i.test(fopag[0].name);
    const somentePdf = fopag.length >= 1 && fopag.every(f => /\.pdf$/i.test(f.name));
    if (!somentePlanilha && !somentePdf) {
      toast.error("Envie uma planilha FOPAG .xlsx ou PDFs complementares. Não misture Excel e PDF.");
      return;
    }
    if (prestadores.some(f => !/\.xlsx$/i.test(f.name))) {
      toast.error("Envie somente arquivos de Prestadores no formato .xlsx.");
      return;
    }
    if (!/\.xlsx$/i.test(modelo.name)) {
      toast.error("O modelo original do Ministério deve estar no formato .xlsx.");
      return;
    }
    setProgresso({ etapa: "Conferindo documentos e competência", feito: 0, total: 4 });
    try {
      const pendencias: PendenciaPiso[] = [];
      if (somentePdf && categoriasFaltantes.length) {
        pendencias.push({ tipo: "aviso", mensagem: `FOPAG: categoria(s) não identificada(s) pelo nome do arquivo: ${categoriasFaltantes.join(", ")}. Confira se foram anexados os 3 PDFs (AUXILIAR, ENFERMEIRO e TÉCNICO), um de cada.` });
      }
      if (!prestadoresConsolidado && unidadesFaltantes.length) {
        pendencias.push({ tipo: "aviso", mensagem: `Prestadores: unidade(s) não identificada(s) pelo nome do arquivo: ${unidadesFaltantes.map(u => u.rotulo).join(", ")}. O fechamento espera as 10 planilhas, inclusive a do TFD mesmo vazia.` });
      }
      let origem: EntradaFopag;
      if (somentePlanilha) {
        let fopagWorkbook: XLSX.WorkBook;
        try {
          fopagWorkbook = carregarXlsx(await fopag[0].arrayBuffer());
        } catch (erro) {
          throw falhaEtapaPiso(`FOPAG "${fopag[0].name}" — leitura da planilha`, erro);
        }
        origem = extrairFopagPlanilha(fopagWorkbook, pendencias);
      } else {
        const resultados: FopagExtracao[] = [];
        for (const pdf of fopag) {
          setProgresso(p => p ? ({ ...p, etapa: `Extraindo ${pdf.name}` }) : null);
          resultados.push(await lerPdf(pdf, competencia, usarIA));
        }
        origem = extrairFopagPdf(resultados, pendencias);
        try {
          setRascunhoFopag(criarPlanilhaFopagPdf(resultados, competencia));
        } catch (e) {
          pendencias.push({tipo:"aviso", mensagem:`Rascunho FOPAG não disponível: ${e instanceof Error?e.message:String(e)}`});
        }
      }
      setProgresso({ etapa: "Conferindo Prestadores", feito: 1, total: 4 });
      let origemPrest: { fontes: ReturnType<typeof extrairPrestadores>["fontes"]; competencia: string | null };
      if (prestadores.length === 1) {
        let bytesPrestadores: ArrayBuffer;
        let unico: XLSX.WorkBook;
        try {
          bytesPrestadores = await prestadores[0].arrayBuffer();
          unico = carregarXlsx(bytesPrestadores);
        } catch (erro) {
          throw falhaEtapaPiso(`Prestadores "${prestadores[0].name}" — leitura da planilha`, erro);
        }
        if (unico.SheetNames.some(nome => /CONSOLIDADO_GERAL/i.test(nome))) {
          origemPrest = extrairPrestadores(unico, pendencias);
          setConsolidadoPrestadores(new Uint8Array(bytesPrestadores));
        } else {
          const resultadoLote = processarPrestadoresLote(
            [{nome: prestadores[0].name, workbook: unico}], competencia, pendencias,
          );
          origemPrest = resultadoLote;
          setConsolidadoPrestadores(baixarConsolidadoPrestadores(resultadoLote.workbook));
        }
      } else {
        const arquivos = [];
        for (const arquivo of prestadores) {
          if (!/\.xlsx$/i.test(arquivo.name)) throw new Error(`Prestadores "${arquivo.name}": envie somente arquivos .xlsx.`);
          try {
            arquivos.push({nome: arquivo.name, workbook: carregarXlsx(await arquivo.arrayBuffer())});
          } catch (erro) {
            throw falhaEtapaPiso(`Prestadores "${arquivo.name}" — leitura da planilha`, erro);
          }
        }
        const resultadoLote = processarPrestadoresLote(arquivos, competencia, pendencias);
        origemPrest = resultadoLote;
        setConsolidadoPrestadores(baixarConsolidadoPrestadores(resultadoLote.workbook));
      }
      setProgresso({ etapa: "Validando arquivo original do Ministério", feito: 2, total: 4 });
      let ministerio: XLSX.WorkBook;
      try {
        ministerio = carregarXlsx(await modelo.arrayBuffer());
      } catch (erro) {
        throw falhaEtapaPiso(`Modelo do Ministério "${modelo.name}" — leitura da planilha`, erro);
      }
      const resultado = auditarPiso({
        competencia, fopag: origem.fontes, prestadores: origemPrest.fontes,
        competenciaFopag: origem.competencia, competenciaPrestadores: origemPrest.competencia,
        modelo: ministerio, pendencias,
      });
      setModeloLido(ministerio);
      setAnalise(resultado);
      setProgresso({ etapa: "Conciliação concluída", feito: 4, total: 4 });
      setEtapa("2");
      if (resultado.pendencias.some(p => p.tipo === "bloqueio"))
        toast.warning("Conciliação com pendências: a planilha oficial não será liberada.");
      else toast.success("Conciliação concluída. Confira os avisos e confirme a exportação.");
    } catch (e) {
      setProgresso(null);
      const mensagem = detalheFalhaPiso(e);
      setErroAnalise(mensagem);
      toast.error(mensagem);
    }
  }

  function baixar() {
    if (!pronto || !modeloLido || !analise) return;
    try {
      const bytes = exportarPisoConferido(modeloLido, analise);
      salvarArquivo(bytes, nomePisoFinal);
      toast.success("Arquivo gerado a partir do modelo fornecido.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao gerar planilha.");
    }
  }

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden border-border/80 bg-card">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <Badge variant="secondary">Fechamento mensal · FOPAG → Prestadores → Piso</Badge>
              <CardTitle className="text-xl">Conferência do Piso em 3 etapas</CardTitle>
              <CardDescription className="max-w-3xl">
                Anexe os 3 PDFs da FOPAG, as 10 planilhas de prestadores e o piso-enfermagem
                do mês anterior. O sistema cruza por CPF, mostra a diferença e libera os
                3 arquivos oficiais — tudo aqui, sem sair do sistema.
              </CardDescription>
            </div>
            <Badge variant="outline" className="gap-1.5 px-3 py-1.5">
              <ShieldCheck className="h-3.5 w-3.5" /> Fluxo protegido
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <Tabs value={etapa} onValueChange={(valor) => {
            if (valor === "1") setEtapa("1");
            else if ((valor === "2" || valor === "3") && analise && !emProcessamento) setEtapa(valor);
          }}>
            <TabsList aria-label="Etapas da conferência do Piso da Enfermagem"
              className="grid h-auto w-full grid-cols-1 gap-2 rounded-2xl bg-muted/40 p-2 sm:grid-cols-3">
              {ETAPAS.map(item => (
                <TabsTrigger key={item.value} value={item.value}
                  disabled={item.value !== "1" && (!analise || emProcessamento)}
                  className="group flex h-auto min-h-[76px] w-full min-w-0 items-center justify-start gap-3 whitespace-normal rounded-xl border border-transparent px-3 py-3 text-left text-foreground/70 shadow-none transition-colors hover:bg-background/70 data-[state=active]:border-primary/20 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-background/70 text-sm font-bold text-muted-foreground group-data-[state=active]:bg-primary/10 group-data-[state=active]:text-primary">
                    {item.value === "1" ? item.numero : item.value === "2" && etapa === "3" && analise ? <Check className="h-4 w-4" /> : item.numero}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{item.titulo}</span>
                    <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{item.descricao}</span>
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="1" className="mt-4 space-y-4">
              <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(280px,0.85fr)]">
                <Card className="border-border/80">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base"><Upload className="h-4 w-4 text-primary" />Anexos do fechamento</CardTitle>
                    <CardDescription>Competência e os três conjuntos de arquivos, nesta ordem: FOPAG, Prestadores e Piso do mês anterior.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <div className="space-y-2">
                      <Label htmlFor="piso-wizard-competencia">Competência (AAAA-MM)</Label>
                      <Input id="piso-wizard-competencia" type="month" value={competencia} disabled={emProcessamento}
                        onChange={e => { setCompetencia(e.target.value); invalidarAnalise(); }} className="max-w-xs" />
                      <p className="text-xs text-muted-foreground">A competência será validada contra os documentos importados.</p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="piso-wizard-fopag">1 · FOPAG — 3 PDFs, um por categoria (AUXILIAR, ENFERMEIRO, TÉCNICO)</Label>
                      <Input id="piso-wizard-fopag" type="file" accept=".pdf,.xlsx" multiple disabled={emProcessamento}
                        onChange={e => {
                          const arquivos = Array.from(e.target.files ?? []);
                          setFopag(arquivos);
                          if (!arquivos.length || arquivos.some(f => !/\.pdf$/i.test(f.name))) setUsarIA(false);
                          invalidarAnalise();
                        }} className="cursor-pointer" />
                      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
                        {fopag.length ? fopag.map(f => <span key={f.name + "-" + f.size + "-" + f.lastModified}
                          className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border/70 bg-muted/30 px-2.5 py-1.5 text-xs">
                          <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{f.name}</span>
                        </span>) : <span className="text-xs text-muted-foreground">Nenhum arquivo FOPAG selecionado.</span>}
                        {fopag.length > 0 && <Badge variant={formatoFopagValido ? "secondary" : "destructive"}>{formatoFopagValido ? "Pronto para leitura" : "Verifique o formato"}</Badge>}
                      </div>
                      {somentePdf && (
                        <div className="flex flex-wrap items-center gap-1.5" aria-live="polite">
                          {CATEGORIAS_FOPAG.map(c => (
                            <Badge key={c} variant={categoriasFopag.includes(c) ? "secondary" : "outline"}
                              className={categoriasFopag.includes(c) ? "" : "border-amber-500/50 text-amber-600"}>
                              {categoriasFopag.includes(c) ? "✓ " : "Falta "}{c}
                            </Badge>
                          ))}
                          {categoriasFaltantes.length > 0 && (
                            <span className="text-xs text-amber-600">Confira um PDF de cada categoria antes de analisar.</span>
                          )}
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground">Alternativa: uma única planilha FOPAG .xlsx. Não misture PDF e Excel.</p>
                      {somentePdf && <label className="flex items-center gap-2 text-xs text-muted-foreground">
                        <input type="checkbox" checked={usarIA} disabled={emProcessamento}
                          onChange={e => { setUsarIA(e.target.checked); invalidarAnalise(); }} className="h-3.5 w-3.5 accent-primary" />
                        <span>Leitura por IA do Motor de Extração (opcional, desligada) — só se a leitura local/OCR não bastar.</span>
                      </label>}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="piso-wizard-prestadores">2 · Prestadores — 10 planilhas, uma por unidade (.xlsx)</Label>
                      <Input id="piso-wizard-prestadores" type="file" accept=".xlsx" multiple disabled={emProcessamento}
                        onChange={e => { setPrestadores(Array.from(e.target.files ?? [])); invalidarAnalise(); }} className="cursor-pointer" />
                      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
                        {prestadores.length ? prestadores.map(f => <span key={f.name + "-" + f.size + "-" + f.lastModified}
                          className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border/70 bg-muted/30 px-2.5 py-1.5 text-xs">
                          <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{f.name}</span>
                        </span>) : <span className="text-xs text-muted-foreground">Nenhum arquivo de Prestadores selecionado.</span>}
                        {prestadores.length > 0 && <Badge variant={formatoPrestadoresValido ? "secondary" : "destructive"}>{formatoPrestadoresValido ? "Pronto para leitura" : "Verifique o formato"}</Badge>}
                      </div>
                      {prestadores.length > 0 && !prestadoresConsolidado && (
                        <div className="flex flex-wrap items-center gap-1.5" aria-live="polite">
                          {UNIDADES_PRESTADORES.map(u => (
                            <Badge key={u.rotulo} variant={unidadesPresentes.includes(u) ? "secondary" : "outline"}
                              className={unidadesPresentes.includes(u) ? "" : "border-amber-500/50 text-amber-600"}>
                              {unidadesPresentes.includes(u) ? "✓ " : "Falta "}{u.rotulo}
                            </Badge>
                          ))}
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {prestadoresConsolidado
                          ? "Consolidado geral detectado: será lido sem recriar o arquivo."
                          : "Inclua a planilha do TFD mesmo vazia. Alternativa: um único consolidado geral .xlsx."}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="piso-wizard-modelo">3 · Modelo original ministerial — piso-enfermagem do mês anterior (.xlsx)</Label>
                      <Input id="piso-wizard-modelo" type="file" accept=".xlsx" disabled={emProcessamento}
                        onChange={e => { setModelo(e.target.files?.[0] ?? null); invalidarAnalise(); }} className="cursor-pointer" />
                      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
                        {modelo ? <span className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border/70 bg-muted/30 px-2.5 py-1.5 text-xs">
                          <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{modelo.name}</span>
                        </span> : <span className="text-xs text-muted-foreground">Falta o piso-enfermagem do mês anterior.</span>}
                        {modelo && <Badge variant={formatoModeloValido ? "secondary" : "destructive"}>{formatoModeloValido ? "Pronto para leitura" : "Verifique o formato"}</Badge>}
                      </div>
                    </div>
                    {erroAnalise && <div role="alert" className="rounded-xl border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
                      <strong>Não foi possível concluir a análise.</strong><p className="mt-1 break-words">{erroAnalise}</p>
                      <p className="mt-1 text-xs">Os arquivos permanecem selecionados. Corrija a etapa indicada e tente novamente.</p>
                    </div>}
                    {emProcessamento && progresso && <div role="status" aria-live="polite" className="space-y-2 rounded-xl border border-primary/20 bg-primary/5 p-3">
                      <div className="flex items-center gap-2 text-sm font-medium"><Loader2 className="h-4 w-4 animate-spin text-primary" />{progresso.etapa}</div>
                      <Progress value={Math.round((progresso.feito / progresso.total) * 100)} aria-label="Progresso da conciliação" />
                    </div>}
                    {progresso && !emProcessamento && analise && <div className="flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">
                      <CheckCircle2 className="h-4 w-4 text-primary" />{progresso.etapa}
                    </div>}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4">
                      <p className="text-xs text-muted-foreground">{entradasProntas ? "Anexos prontos: analise para ver o diagnóstico e a diferença." : "Falta: " + [!competenciaValida && "competência", !formatoFopagValido && "FOPAG (3 PDFs ou planilha)", !formatoPrestadoresValido && "prestadores (10 planilhas)", !formatoModeloValido && "piso do mês anterior"].filter(Boolean).join(" · ")}</p>
                      <Button onClick={() => void analisar()} disabled={!entradasProntas || emProcessamento} className="gap-2">
                        {emProcessamento ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
                        {emProcessamento ? "Processando..." : "Analisar e conciliar"}
                        {!emProcessamento && <ArrowRight className="h-4 w-4" />}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
                <Card className="border-border/80 bg-muted/10">
                  <CardHeader><CardTitle className="text-base">Conferência antes da leitura</CardTitle>
                    <CardDescription>O modelo original é a referência. Dados de identificação não são substituídos automaticamente.</CardDescription></CardHeader>
                  <CardContent className="space-y-3">
                    {[
                      { titulo: "Competência definida", ok: competenciaValida, detalhe: competencia || "Aguardando seleção" },
                      { titulo: "FOPAG — 3 PDFs por categoria", ok: formatoFopagValido && (somentePlanilha || !categoriasFaltantes.length), detalhe: !fopag.length ? "Faltam AUXILIAR, ENFERMEIRO e TÉCNICO" : somentePlanilha ? "Planilha FOPAG única" : categoriasFaltantes.length ? "Falta identificar: " + categoriasFaltantes.join(", ") : "AUXILIAR, ENFERMEIRO e TÉCNICO anexados" },
                      { titulo: "Prestadores — 10 unidades", ok: formatoPrestadoresValido && (prestadoresConsolidado || !unidadesFaltantes.length), detalhe: !prestadores.length ? "Faltam as 10 planilhas (incl. TFD, mesmo vazia)" : prestadoresConsolidado ? "Consolidado geral anexado" : unidadesFaltantes.length ? "Falta: " + unidadesFaltantes.map(u => u.rotulo).join(", ") : "As 10 unidades anexadas" },
                      { titulo: "Piso do mês anterior", ok: formatoModeloValido, detalhe: modelo?.name ?? "Falta o piso-enfermagem do mês anterior" },
                    ].map(item => <div key={item.titulo} className="flex items-start gap-3 rounded-xl border border-border/70 bg-card p-3">
                      {item.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> : <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full border border-muted-foreground/50" />}
                      <div className="min-w-0"><p className="text-sm font-medium">{item.titulo}</p><p className="break-words text-xs text-muted-foreground">{item.detalhe}</p></div>
                    </div>)}
                    <div className="rounded-xl border border-border/70 bg-card p-3 text-xs text-muted-foreground">Tudo é conferido dentro do sistema: leitura local/OCR dos PDFs e cruzamento por CPF. O Motor de Extração (IA) fica fora do fluxo mensal e só entra se você autorizar no anexo da FOPAG.</div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="2" className="mt-4 space-y-4">
              {analise && <>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  <Indicador rotulo="Total no Ministério" valor={analise.totalModelo} detalhe="CPFs identificados no modelo oficial" icone={FileSpreadsheet} />
                  <Indicador rotulo="Fontes lidas" valor={analise.fontes.length} detalhe={"FOPAG: " + fontesFopag + " · Prestadores: " + fontesPrestadores} icone={FileText} />
                  <Indicador rotulo="Correspondências" valor={analise.encontrados} detalhe="Vínculos conciliados por CPF" icone={CheckCircle2} />
                </div>
                <Card className="border-border/80">
                  <CardContent className="space-y-4 p-4">
                    <ChecklistTotaisView checklist={checklist} />
                    <EntraSaiView entraSai={entraSai} />
                  </CardContent>
                </Card>
                <Card className="border-border/80">
                  <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div><CardTitle className="flex items-center gap-2 text-base"><ClipboardCheck className="h-4 w-4 text-primary" />Diagnóstico da conciliação</CardTitle>
                      <CardDescription>Competência {competencia}. Revise bloqueios críticos e avisos antes de homologar.</CardDescription></div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant={bloqueios.length ? "destructive" : "secondary"}>Bloqueios: {bloqueios.length}</Badge>
                      <Badge variant="outline">Avisos: {avisos.length}</Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2"><Label htmlFor="piso-wizard-filtro">Filtrar pendências por CPF ou nome</Label>
                      <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input id="piso-wizard-filtro" value={filtroPendencias} onChange={e => setFiltroPendencias(e.target.value)}
                          placeholder="Digite CPF ou nome para localizar apontamentos" className="pl-9" /></div>
                    </div>
                    <div className="grid gap-4 lg:grid-cols-2">
                      <Card className="border-destructive/30 bg-destructive/[0.03]">
                        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-sm"><AlertTriangle className="h-4 w-4 text-destructive" />Bloqueios <Badge variant="destructive">{bloqueios.length}</Badge></CardTitle>
                          <CardDescription>Inconsistências críticas que impedem a exportação oficial.</CardDescription></CardHeader>
                        <CardContent className="space-y-2">
                          {bloqueiosFiltrados.length ? bloqueiosFiltrados.map((p, i) => <div key={"b-" + i + "-" + p.mensagem} className="rounded-lg border border-destructive/20 bg-background/70 p-3 text-sm">
                            <Badge variant="destructive" className="mb-2">Bloqueio</Badge><p className="break-words">{p.mensagem}</p>
                          </div>) : <p className="rounded-lg border border-border/70 p-3 text-sm text-muted-foreground">{bloqueios.length ? "Nenhum bloqueio corresponde ao filtro informado." : "Nenhum bloqueio crítico identificado."}</p>}
                        </CardContent>
                      </Card>
                      <Card className="border-amber-500/30 bg-amber-500/[0.03]">
                        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-sm"><AlertTriangle className="h-4 w-4 text-amber-600" />Avisos <Badge variant="outline">{avisos.length}</Badge></CardTitle>
                          <CardDescription>Alertas informativos que exigem atenção, mas não bloqueiam por si só.</CardDescription></CardHeader>
                        <CardContent className="space-y-2">
                          {avisosFiltrados.length ? avisosFiltrados.map((p, i) => <div key={"a-" + i + "-" + p.mensagem} className="rounded-lg border border-amber-500/20 bg-background/70 p-3 text-sm">
                            <Badge variant="outline" className="mb-2">Aviso</Badge><p className="break-words">{p.mensagem}</p>
                          </div>) : <p className="rounded-lg border border-border/70 p-3 text-sm text-muted-foreground">{avisos.length ? "Nenhum aviso corresponde ao filtro informado." : "Nenhum aviso informativo identificado."}</p>}
                        </CardContent>
                      </Card>
                    </div>
                  </CardContent>
                </Card>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button variant="outline" onClick={() => setEtapa("1")} className="gap-2"><ArrowLeft className="h-4 w-4" />Voltar aos arquivos</Button>
                  <Button onClick={() => setEtapa("3")} className="gap-2">Ir aos downloads oficiais <ArrowRight className="h-4 w-4" /></Button>
                </div>
              </>}
            </TabsContent>

            <TabsContent value="3" className="mt-4 space-y-4">
              {analise && <Card className="border-border/80">
                <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-5 w-5 text-primary" />Downloads oficiais do mês</CardTitle>
                  <CardDescription>Os 3 arquivos do fechamento, com os nomes padrão. O piso-enfermagem final só é liberado sem bloqueios e com o checklist de totais fechado (ou divergência explicada).</CardDescription></CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-border/70 bg-muted/20 p-3"><p className="text-xs text-muted-foreground">Competência conferida</p><p className="mt-1 font-semibold">{competencia}</p></div>
                    <div className="rounded-xl border border-border/70 bg-muted/20 p-3"><p className="text-xs text-muted-foreground">Total do modelo</p><p className="mt-1 font-semibold tabular-nums">{analise.totalModelo}</p></div>
                    <div className="rounded-xl border border-border/70 bg-muted/20 p-3"><p className="text-xs text-muted-foreground">Correspondências</p><p className="mt-1 font-semibold tabular-nums">{analise.encontrados}</p></div>
                  </div>
                  <ChecklistTotaisView checklist={checklist} />
                  <EntraSaiView entraSai={entraSai} />
                  <div className={bloqueios.length ? "flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4" : "flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4"} role="status">
                    {bloqueios.length ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" /> : <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />}
                    <div><p className="text-sm font-semibold">{bloqueios.length ? "Exportação bloqueada: " + bloqueios.length + " inconsistência(s) crítica(s)" : "Sem bloqueios críticos identificados"}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{avisos.length ? avisos.length + " aviso(s) cadastral(is)/informativo(s) permanecem disponíveis para consulta." : "Nenhum aviso adicional registrado."}</p></div>
                  </div>
                  {checklist ? (
                    checklist.ok ? (
                      <div className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm" role="status">
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                        <p><span className="font-semibold">Totais conferidos automaticamente — diferença R$ 0,00.</span>
                          <span className="mt-1 block text-xs text-muted-foreground">Nenhuma confirmação manual de totais é necessária: o checklist G/I/K acima é a conferência.</span></p>
                      </div>
                    ) : (
                      <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
                        <Label htmlFor="piso-wizard-justificativa">Explique a divergência dos totais para liberar o arquivo final</Label>
                        <textarea id="piso-wizard-justificativa" value={justificativaDivergencia}
                          disabled={bloqueios.length > 0 || emProcessamento}
                          onChange={e => setJustificativaDivergencia(e.target.value)} rows={3}
                          placeholder="Ex.: diferença de R$ X na coluna K por inclusão de profissional com pendência cadastral, a regularizar no próximo mês."
                          className="w-full rounded-lg border border-border/80 bg-background p-2 text-sm" />
                        <p className="text-xs text-muted-foreground">A liberação fica condicionada a esta explicação (mínimo de 10 caracteres) enquanto o checklist não fechar em R$ 0,00.</p>
                      </div>
                    )
                  ) : (
                    <label className="flex items-start gap-3 rounded-xl border border-border/80 bg-muted/20 p-4 text-sm">
                      <input type="checkbox" checked={confirmado} disabled={bloqueios.length > 0 || emProcessamento}
                        onChange={e => setConfirmado(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
                      <span className="font-medium">Confirmei a competência, os totais e a correspondência dos documentos de origem com o modelo
                        <span className="mt-1 block text-xs font-normal text-muted-foreground">Sem checklist automático nesta análise, a conferência dos totais é manual nesta sessão e não altera os documentos de origem.</span>
                      </span>
                    </label>
                  )}
                  <div className="space-y-3 border-t border-border/70 pt-4">
                    <div><p className="text-sm font-semibold">Arquivos oficiais do fechamento</p>
                      <p className="text-xs text-muted-foreground">{conferido ? "Conferido: arquivos sem rótulo de rascunho." : "Enquanto houver bloqueio ou diferença não explicada, a FOPAG sai como RASCUNHO e o piso final fica retido."}</p></div>
                    <div className="flex flex-wrap gap-2">
                      {rascunhoFopag ? <Button variant="outline" onClick={() => salvarArquivo(rascunhoFopag, nomeFopag)} className="gap-2">
                        <Download className="h-4 w-4" />{nomeFopag}
                      </Button> : <Badge variant="outline" className="gap-1.5 py-2"><FileText className="h-3.5 w-3.5" />CALCULO_PISO_FOPAG não gerado para esta origem (planilha)</Badge>}
                      {consolidadoPrestadores ? <Button variant="outline" onClick={() => salvarArquivo(consolidadoPrestadores, nomePrestadores)} className="gap-2">
                        <Download className="h-4 w-4" />{nomePrestadores}
                      </Button> : <Badge variant="outline" className="gap-1.5 py-2"><FileSpreadsheet className="h-3.5 w-3.5" />{nomePrestadores} — já enviado em consolidado</Badge>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4">
                    <Button variant="outline" onClick={() => setEtapa("2")} className="gap-2"><ArrowLeft className="h-4 w-4" />Voltar ao diagnóstico</Button>
                    <Button onClick={baixar} disabled={!pronto} className="gap-2"><Download className="h-4 w-4" />Baixar {nomePisoFinal} (final)</Button>
                  </div>
                </CardContent>
              </Card>}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
