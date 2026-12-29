/**
 * Comparativo com o mês anterior a partir das folhas de frequência
 * (módulo puro, somente leitura) — Planilha Geral, Unidades, Cargos e
 * Profissionais (decisão do Artemio, 28/12/2026).
 *
 * Fonte histórica real: quem consta na folha da competência.
 *  - Efetivos: `frequencia_profissional` (linha da folha) ligada a
 *    `frequencias` → `competencia_unidades` (competência + unidade).
 *    A linha guarda cargo/função/vínculo da época — mudança de cargo
 *    entre os meses é detectável.
 *  - Contratados: `frequencias_contratados` (competência + unidade +
 *    profissional), sem cargo da época; o cargo exibido vem do cadastro
 *    atual e por isso não gera "mudou de cargo" sozinho.
 *
 * O quantitativo do cadastro (profissionais/unidades/cargos de hoje) NÃO
 * tem retrato do mês anterior: quem chama declara essas linhas com
 * anterior `null` ("sem base"), nunca inventa o passado.
 *
 * Nada aqui busca dado nem expõe CPF/salário: nome + unidade/cargo apenas.
 * Quem chama já aplicou permissão e escopo de unidade nas duas
 * competências, com a mesma trava do relatório.
 */
import {
  compararConjuntos,
  compararLinhas,
  competenciaAnteriorDe,
  linhasExportacaoComparativo,
  rotuloCompetencia,
  type ComparativoConjuntos,
  type LinhaComparada,
  type LinhaComparativoRelatorio,
} from "./comparativo-relatorios";

export type FontePresenca = "efetivos" | "contratados";

/** Linha bruta de presença já resolvida com nomes (sem CPF/salário). */
export type LinhaPresencaBruta = {
  profissionalId: string;
  nome: string;
  unidadeId: string;
  unidadeNome: string;
  cargoId: string | null;
  cargoNome: string | null;
  fonte: FontePresenca;
};

/** Profissional presente na folha do mês (pode constar em >1 folha). */
export type PresencaFolha = {
  profissionalId: string;
  nome: string;
  unidadeIds: string[];
  unidades: string[];
  cargoIds: string[];
  cargos: string[];
  fontes: FontePresenca[];
};

function unicoOrdenado(valores: Iterable<string>): string[] {
  return [...new Set([...valores].filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );
}

/** Agrupa linhas brutas por profissional (última folha não apaga as demais). */
export function agruparPresencas(linhas: readonly LinhaPresencaBruta[]): PresencaFolha[] {
  const porProf = new Map<
    string,
    {
      nome: string;
      unidadeIds: Set<string>;
      unidades: Set<string>;
      cargoIds: Set<string>;
      cargos: Set<string>;
      fontes: Set<FontePresenca>;
    }
  >();
  for (const linha of linhas) {
    if (!linha.profissionalId) continue;
    const atual =
      porProf.get(linha.profissionalId) ??
      {
        nome: linha.nome,
        unidadeIds: new Set<string>(),
        unidades: new Set<string>(),
        cargoIds: new Set<string>(),
        cargos: new Set<string>(),
        fontes: new Set<FontePresenca>(),
      };
    if (linha.nome) atual.nome = linha.nome;
    if (linha.unidadeId) atual.unidadeIds.add(linha.unidadeId);
    if (linha.unidadeNome) atual.unidades.add(linha.unidadeNome);
    if (linha.cargoId) atual.cargoIds.add(linha.cargoId);
    if (linha.cargoNome) atual.cargos.add(linha.cargoNome);
    atual.fontes.add(linha.fonte);
    porProf.set(linha.profissionalId, atual);
  }
  return [...porProf.entries()]
    .map(([profissionalId, p]) => ({
      profissionalId,
      nome: p.nome || "SEM NOME NO CADASTRO",
      unidadeIds: unicoOrdenado(p.unidadeIds),
      unidades: unicoOrdenado(p.unidades),
      cargoIds: unicoOrdenado(p.cargoIds),
      cargos: unicoOrdenado(p.cargos),
      fontes: [...p.fontes].sort(),
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** "NOME — UNIDADE · CARGO" para as listas (sem CPF, sem salário). */
export function rotuloPresenca(p: PresencaFolha): string {
  const detalhe = [p.unidades.join(" + "), p.cargos.join(" + ")].filter(Boolean).join(" · ");
  return detalhe ? `${p.nome} — ${detalhe}` : p.nome;
}

function conjuntosDiferem(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return true;
  const conjuntoB = new Set(b);
  return a.some((v) => !conjuntoB.has(v));
}

/** Mudou = unidade ou cargo da folha diferente entre os dois meses. */
export function presencaMudou(atual: PresencaFolha, anterior: PresencaFolha): boolean {
  return (
    conjuntosDiferem(atual.unidadeIds, anterior.unidadeIds) ||
    conjuntosDiferem(atual.cargoIds, anterior.cargoIds)
  );
}

export type ComparativoPresencas = {
  conjuntos: ComparativoConjuntos<PresencaFolha>;
  /** Linhas agregadas da folha (total e por fonte) para o painel. */
  linhas: LinhaComparada[];
  listas: Array<{ titulo: string; itens: string[]; vazio: string }>;
};

/**
 * Compara a presença nas folhas dos dois meses. `anteriores = null`
 * (competência anterior inexistente/sem folha no escopo) é "sem base":
 * ninguém é presumido como tendo entrado.
 */
export function compararPresencas(
  atuais: readonly PresencaFolha[],
  anteriores: readonly PresencaFolha[] | null,
): ComparativoPresencas {
  const conjuntos = compararConjuntos(
    atuais,
    anteriores,
    (p) => p.profissionalId,
    presencaMudou,
  );
  const contarFonte = (lista: readonly PresencaFolha[], fonte: FontePresenca) =>
    lista.filter((p) => p.fontes.includes(fonte)).length;
  const linhas = compararLinhas([
    {
      rotulo: "Profissionais na folha de frequência",
      atual: atuais.length,
      anterior: anteriores === null ? null : anteriores.length,
    },
    {
      rotulo: "Na folha de efetivos",
      atual: contarFonte(atuais, "efetivos"),
      anterior: anteriores === null ? null : contarFonte(anteriores, "efetivos"),
    },
    {
      rotulo: "Na folha de contratados",
      atual: contarFonte(atuais, "contratados"),
      anterior: anteriores === null ? null : contarFonte(anteriores, "contratados"),
    },
  ]);
  const listas = conjuntos.temAnterior
    ? [
        {
          titulo: "Entraram",
          itens: conjuntos.entraram.map(rotuloPresenca),
          vazio: "Ninguém entrou na folha em relação ao mês anterior.",
        },
        {
          titulo: "Saíram",
          itens: conjuntos.sairam.map(rotuloPresenca),
          vazio: "Ninguém saiu da folha em relação ao mês anterior.",
        },
        {
          titulo: "Mudaram",
          itens: conjuntos.mudaram.map(
            ({ atual, anterior }) =>
              `${atual!.nome} — antes: ${rotuloPresenca(anterior!).split(" — ")[1] ?? "—"}; agora: ${
                rotuloPresenca(atual!).split(" — ")[1] ?? "—"
              }`,
          ),
          vazio: "Ninguém mudou de unidade/cargo entre as folhas.",
        },
      ]
    : [];
  return { conjuntos, linhas, listas };
}

/**
 * Presença distinta por unidade ou por cargo (profissional em duas
 * unidades conta nas duas). `somenteRotulos` restringe às linhas do
 * relatório (ex.: unidades/cargos listados após os filtros da tela).
 */
export function linhasPresencaPorGrupo(
  atuais: readonly PresencaFolha[],
  anteriores: readonly PresencaFolha[] | null,
  grupo: "unidade" | "cargo",
  somenteRotulos?: readonly string[],
): LinhaComparada[] {
  const contar = (lista: readonly PresencaFolha[]) => {
    const mapa = new Map<string, number>();
    for (const p of lista) {
      for (const rotulo of grupo === "unidade" ? p.unidades : p.cargos) {
        mapa.set(rotulo, (mapa.get(rotulo) ?? 0) + 1);
      }
    }
    return mapa;
  };
  const atual = contar(atuais);
  const anterior = anteriores === null ? null : contar(anteriores);
  const rotulos = somenteRotulos
    ? [...somenteRotulos]
    : unicoOrdenado([...atual.keys(), ...(anterior?.keys() ?? [])]);
  const linhas: LinhaComparativoRelatorio[] = rotulos.map((rotulo) => ({
    rotulo: `${grupo === "unidade" ? "Na folha" : "Na folha (cargo)"} — ${rotulo}`,
    atual: atual.get(rotulo) ?? 0,
    anterior: anterior === null ? null : (anterior.get(rotulo) ?? 0),
  }));
  return compararLinhas(linhas);
}

export type CompetenciaComparativo = { id: string; mes: number; ano: number };

/**
 * Competência atual do comparativo: a selecionada no contexto ou, sem
 * seleção, a mais recente cadastrada. A anterior é o mês imediatamente
 * anterior no calendário; se ela não existir no sistema, `anterior` é
 * null (sem base) — não pula para outro mês.
 */
export function resolverCompetenciasComparativo(
  competencias: readonly CompetenciaComparativo[],
  competenciaIdSelecionada: string | null | undefined,
): { atual: CompetenciaComparativo | null; anterior: CompetenciaComparativo | null } {
  const ordenadas = [...competencias].sort((a, b) => b.ano - a.ano || b.mes - a.mes);
  const atual =
    ordenadas.find((c) => c.id === competenciaIdSelecionada) ?? ordenadas[0] ?? null;
  if (!atual) return { atual: null, anterior: null };
  const alvo = competenciaAnteriorDe(atual.mes, atual.ano);
  const anterior =
    ordenadas.find((c) => c.mes === alvo.mes && c.ano === alvo.ano) ?? null;
  return { atual, anterior };
}

export function rotulosComparativo(
  atual: CompetenciaComparativo | null,
  anterior: CompetenciaComparativo | null,
): { rotuloAtual: string; rotuloAnterior: string } {
  return {
    rotuloAtual: atual ? rotuloCompetencia(atual.mes, atual.ano) : "competência atual",
    rotuloAnterior: anterior
      ? rotuloCompetencia(anterior.mes, anterior.ano)
      : "mês anterior (sem competência no sistema)",
  };
}

/** Bloco de tabela do comparativo para o relatório ABNT (PDF). */
export function blocoAbntComparativo(
  linhas: readonly LinhaComparada[],
  rotuloAtual: string,
  rotuloAnterior: string,
  nota?: string,
) {
  return {
    titulo: "Comparativo com o mês anterior",
    nota,
    head: ["Indicador", rotuloAtual, rotuloAnterior, "Diferença", "Variação %"],
    body: linhasExportacaoComparativo(linhas, rotuloAtual, rotuloAnterior).map((l) => [
      String(l.Indicador),
      l[rotuloAtual],
      l[rotuloAnterior],
      l["Diferença"],
      l["Variação %"],
    ]) as Array<Array<string | number>>,
  };
}
