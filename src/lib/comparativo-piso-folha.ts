/**
 * Comparativo com o mês anterior dos relatórios do Piso e da Folha
 * (módulo puro, somente leitura; decisão do Artemio em 28/12/2026).
 *
 * Regras:
 * - Mês anterior ausente (null) é "sem base", nunca zero: ninguém é
 *   presumido como tendo entrado.
 * - Valores do Piso só agregados (totais e por unidade). As listas de
 *   quem entrou/saiu/mudou trazem nome + unidade, sem CPF e sem valor
 *   individual — mesmo a tela já exigindo permissão salarial.
 * - A chave interna do profissional do Piso (CPF/matrícula/nome) serve
 *   só para casar os dois meses em memória; nunca é exibida nem exportada.
 * - Folha: dias e horas lançadas (HE 50% + HE 100% + adicional noturno),
 *   no espírito de comparativo-aprovacao.ts, sobre as linhas oficiais
 *   aprovadas que o relatório já usa.
 * - Nada aqui busca dado: quem chama aplicou permissão e escopo nas
 *   duas competências, com a mesma trava do relatório.
 */
import {
  compararConjuntos,
  compararLinhas,
  type ComparativoConjuntos,
  type LinhaComparada,
  type LinhaComparativoRelatorio,
} from "./comparativo-relatorios";

const num = (v: number | null | undefined) => Number(v ?? 0) || 0;
const centavos = (v: number) => Math.round(v * 100);
const ordenarNome = (a: { nome: string }, b: { nome: string }) =>
  a.nome.localeCompare(b.nome, "pt-BR");

// ---------------------------------------------------------------- Piso

export type LinhaPisoComparativo = {
  nome: string | null;
  /** Só chave interna de casamento entre meses; nunca exibido/exportado. */
  cpf?: string | null;
  matricula?: string | null;
  unidade: string | null;
  piso_complementacao: number | null;
  valor_final: number | null;
};

export type ProfissionalPisoComparativo = {
  chave: string;
  nome: string;
  unidades: string[];
  registros: number;
  complementacao: number;
  valorFinal: number;
  beneficiado: boolean;
};

function chavePiso(r: LinhaPisoComparativo): string {
  const cpf = (r.cpf ?? "").replace(/\D/g, "");
  if (cpf) return `cpf:${cpf}`;
  const matricula = (r.matricula ?? "").trim();
  if (matricula) return `mat:${matricula}`;
  const nome = (r.nome ?? "").trim().toLowerCase();
  return nome ? `nome:${nome}` : "";
}

/** Uma linha por profissional: vários vínculos/registros somam. */
export function agregarPisoPorProfissional(
  rows: readonly LinhaPisoComparativo[],
): ProfissionalPisoComparativo[] {
  const mapa = new Map<string, ProfissionalPisoComparativo>();
  for (const r of rows) {
    const chave = chavePiso(r);
    if (!chave) continue;
    let p = mapa.get(chave);
    if (!p) {
      p = {
        chave,
        nome: (r.nome ?? "").trim() || "Profissional sem nome",
        unidades: [],
        registros: 0,
        complementacao: 0,
        valorFinal: 0,
        beneficiado: false,
      };
      mapa.set(chave, p);
    }
    p.registros += 1;
    p.complementacao += num(r.piso_complementacao);
    p.valorFinal += num(r.valor_final);
    if (num(r.piso_complementacao) > 0) p.beneficiado = true;
    const unidade = (r.unidade ?? "").trim();
    if (unidade && !p.unidades.includes(unidade)) p.unidades.push(unidade);
  }
  return Array.from(mapa.values()).sort(ordenarNome);
}

function totaisPiso(rows: readonly LinhaPisoComparativo[]) {
  const profissionais = agregarPisoPorProfissional(rows);
  const complementacao = rows.reduce((t, r) => t + num(r.piso_complementacao), 0);
  const valorFinal = rows.reduce((t, r) => t + num(r.valor_final), 0);
  const beneficiados = rows.filter((r) => num(r.piso_complementacao) > 0).length;
  return {
    registros: rows.length,
    profissionaisDistintos: profissionais.length,
    beneficiados,
    complementacao,
    valorFinal,
    ticketMedio: beneficiados ? complementacao / beneficiados : 0,
    cobertura: rows.length ? (beneficiados / rows.length) * 100 : 0,
    profissionais,
  };
}

function complementacaoPorUnidade(rows: readonly LinhaPisoComparativo[]) {
  const mapa = new Map<string, number>();
  for (const r of rows) {
    const unidade = (r.unidade ?? "").trim() || "Sem unidade";
    mapa.set(unidade, (mapa.get(unidade) ?? 0) + num(r.piso_complementacao));
  }
  return mapa;
}

export type ComparativoPiso = {
  linhas: LinhaComparada[];
  conjuntos: ComparativoConjuntos<ProfissionalPisoComparativo>;
};

export function compararPisoMesAnterior(
  atuais: readonly LinhaPisoComparativo[],
  anteriores: readonly LinhaPisoComparativo[] | null,
): ComparativoPiso {
  const atual = totaisPiso(atuais);
  const anterior = anteriores === null ? null : totaisPiso(anteriores);
  const linhas: LinhaComparativoRelatorio[] = [
    { rotulo: "Profissionais (registros)", atual: atual.registros, anterior: anterior?.registros ?? null },
    {
      rotulo: "Profissionais distintos",
      atual: atual.profissionaisDistintos,
      anterior: anterior?.profissionaisDistintos ?? null,
    },
    { rotulo: "Beneficiados com complementação", atual: atual.beneficiados, anterior: anterior?.beneficiados ?? null },
    {
      rotulo: "Complementação total",
      atual: atual.complementacao,
      anterior: anterior?.complementacao ?? null,
      formato: "moeda",
    },
    { rotulo: "Valor final total", atual: atual.valorFinal, anterior: anterior?.valorFinal ?? null, formato: "moeda" },
    {
      rotulo: "Ticket médio da complementação",
      atual: atual.ticketMedio,
      anterior: anterior?.ticketMedio ?? null,
      formato: "moeda",
    },
    { rotulo: "Cobertura", atual: atual.cobertura, anterior: anterior?.cobertura ?? null, formato: "percentual" },
  ];

  // Complementação por unidade (agregado), só quando há mais de uma
  // unidade no recorte — com filtro de unidade única seria repetição.
  const complAtual = complementacaoPorUnidade(atuais);
  const complAnterior = anteriores === null ? null : complementacaoPorUnidade(anteriores);
  const unidades = new Set([...complAtual.keys(), ...(complAnterior?.keys() ?? [])]);
  if (unidades.size > 1) {
    for (const unidade of Array.from(unidades).sort((a, b) => a.localeCompare(b, "pt-BR"))) {
      linhas.push({
        rotulo: `Complementação — ${unidade}`,
        atual: complAtual.get(unidade) ?? 0,
        anterior: complAnterior === null ? null : (complAnterior.get(unidade) ?? 0),
        formato: "moeda",
      });
    }
  }

  const conjuntos = compararConjuntos(
    atual.profissionais,
    anterior?.profissionais ?? null,
    (p) => p.chave,
    (a, b) =>
      centavos(a.complementacao) !== centavos(b.complementacao) ||
      centavos(a.valorFinal) !== centavos(b.valorFinal) ||
      a.unidades.join("|") !== b.unidades.join("|"),
  );
  conjuntos.entraram.sort(ordenarNome);
  conjuntos.sairam.sort(ordenarNome);
  conjuntos.mudaram.sort((x, y) => ordenarNome(x.atual!, y.atual!));

  return { linhas: compararLinhas(linhas), conjuntos };
}

/** "Nome — Unidade" (sem CPF, sem valor individual). */
export function rotuloProfissionalPiso(p: ProfissionalPisoComparativo): string {
  return p.unidades.length ? `${p.nome} — ${p.unidades.join(", ")}` : p.nome;
}

// ---------------------------------------------------------------- Folha

export type LinhaFolhaComparativo = {
  tipo: string;
  profissional_id: string;
  profissional_nome: string;
  unidade_nome: string;
  diasTrabalhados: number;
  /** HE 50% + HE 100% (horas). */
  heTotal: number;
  /** Adicional noturno lançado (horas). */
  adn: number;
};

export type ProfissionalFolhaComparativo = {
  chave: string;
  nome: string;
  unidades: string[];
  dias: number;
  /** HE total + adicional noturno. */
  horas: number;
};

export type TotaisFolhaComparativo = {
  folhas: number;
  profissionais: number;
  dias: number;
  faltas: number;
  horasExtras: number;
  aprovadas: number;
  pendentes: number;
};

/** Uma linha por profissional/tipo: várias unidades somam dias e horas. */
export function agregarFolhaPorProfissional(
  linhas: readonly LinhaFolhaComparativo[],
): ProfissionalFolhaComparativo[] {
  const mapa = new Map<string, ProfissionalFolhaComparativo>();
  for (const l of linhas) {
    if (!l.profissional_id) continue;
    const chave = `${l.tipo}:${l.profissional_id}`;
    let p = mapa.get(chave);
    if (!p) {
      p = {
        chave,
        nome: (l.profissional_nome ?? "").trim() || "Profissional sem nome",
        unidades: [],
        dias: 0,
        horas: 0,
      };
      mapa.set(chave, p);
    }
    p.dias += num(l.diasTrabalhados);
    p.horas += num(l.heTotal) + num(l.adn);
    const unidade = (l.unidade_nome ?? "").trim();
    if (unidade && !p.unidades.includes(unidade)) p.unidades.push(unidade);
  }
  return Array.from(mapa.values()).sort(ordenarNome);
}

export type ComparativoFolha = {
  linhas: LinhaComparada[];
  conjuntos: ComparativoConjuntos<ProfissionalFolhaComparativo>;
};

export function compararFolhaMesAnterior(
  atuais: readonly LinhaFolhaComparativo[],
  anteriores: readonly LinhaFolhaComparativo[] | null,
  totaisAtual: TotaisFolhaComparativo,
  totaisAnterior: TotaisFolhaComparativo | null,
): ComparativoFolha {
  const linhas: LinhaComparativoRelatorio[] = [
    { rotulo: "Folhas", atual: totaisAtual.folhas, anterior: totaisAnterior?.folhas ?? null },
    {
      rotulo: "Profissionais (lançamentos aprovados)",
      atual: totaisAtual.profissionais,
      anterior: totaisAnterior?.profissionais ?? null,
    },
    { rotulo: "Dias trabalhados", atual: totaisAtual.dias, anterior: totaisAnterior?.dias ?? null },
    { rotulo: "Faltas", atual: totaisAtual.faltas, anterior: totaisAnterior?.faltas ?? null },
    { rotulo: "Horas extras (HE 50% + HE 100%)", atual: totaisAtual.horasExtras, anterior: totaisAnterior?.horasExtras ?? null },
    { rotulo: "Folhas aprovadas", atual: totaisAtual.aprovadas, anterior: totaisAnterior?.aprovadas ?? null },
    { rotulo: "Folhas em análise", atual: totaisAtual.pendentes, anterior: totaisAnterior?.pendentes ?? null },
  ];

  const conjuntos = compararConjuntos(
    agregarFolhaPorProfissional(atuais),
    anteriores === null ? null : agregarFolhaPorProfissional(anteriores),
    (p) => p.chave,
    (a, b) => a.dias !== b.dias || a.horas !== b.horas,
  );
  conjuntos.entraram.sort(ordenarNome);
  conjuntos.sairam.sort(ordenarNome);
  conjuntos.mudaram.sort((x, y) => ordenarNome(x.atual!, y.atual!));

  return { linhas: compararLinhas(linhas), conjuntos };
}

/** "Nome — Unidade" (sem CPF). */
export function rotuloProfissionalFolha(p: ProfissionalFolhaComparativo): string {
  return p.unidades.length ? `${p.nome} — ${p.unidades.join(", ")}` : p.nome;
}

const fmtNumero = (v: number) =>
  v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** "Nome — Unidade · dias 20 → 22 · horas 10 → 12" (dias/horas, sem valor). */
export function rotuloMudancaFolha(
  atual: ProfissionalFolhaComparativo,
  anterior: ProfissionalFolhaComparativo,
): string {
  return `${rotuloProfissionalFolha(atual)} · dias ${fmtNumero(anterior.dias)} → ${fmtNumero(atual.dias)} · horas ${fmtNumero(anterior.horas)} → ${fmtNumero(atual.horas)}`;
}
