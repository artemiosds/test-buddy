import { downloadCsv, type CsvColumn } from "@/lib/csv-export";
import type { GeralCargosDados, LinhaCargo, ModoGeralCargos } from "@/lib/geral-cargos";

type GeralCargosCsvRow = {
  secao: string;
  item: string;
  efetivos: number | "";
  prestadores: number | "";
  ativos: number | "";
  disponivel: number | "";
  total: number | "";
  quantidade: number | "";
  detalhes: string;
  unidadeFiltro: string;
  competenciaReferencia: string;
};

/** Exporta resumo e os mesmos blocos selecionados na exportação Excel. */
export function exportarGeralCargosCsv(
  dados: GeralCargosDados,
  opts: {
    modo: ModoGeralCargos;
    competencia: string;
    unidade?: string;
    agrupamento: string;
    agrupamentoFuncoes?: string;
    blocos?: Set<string>;
  },
) {
  const inclui = (k: string) => !opts.blocos || opts.blocos.has(k);
  const unidadeFiltro = opts.unidade ?? "Todas as unidades permitidas";
  const competenciaReferencia = opts.competencia;
  const rows: GeralCargosCsvRow[] = [];
  const resumo: Array<[string, number]> = [
    ["Total de cadastros", dados.total],
    ["Ativos (ativo + férias + licença prêmio)", dados.ativos],
    ["Disponível para escala (ativo)", dados.disponivel],
    ["Efetivos ativos", dados.efetivosAtivos],
    ["Prestadores/Contratados", dados.prestadoresAtivos],
    ["Prestadores de Serviços ativos", dados.prestadoresServicoAtivos],
    ["Comissionados ativos", dados.comissionadosAtivos],
    ["Terceirizados ativos", dados.terceirizadosAtivos],
    ["Ativos fora de escala (férias/licença prêmio)", dados.foraDeEscala],
    ["Fora dos ativos", dados.foraDosAtivos],
  ];
  for (const [item, quantidade] of resumo) {
    rows.push({
      secao: "Resumo", item, efetivos: "", prestadores: "", ativos: "", disponivel: "",
      total: "", quantidade, detalhes: "", unidadeFiltro, competenciaReferencia,
    });
  }
  const adicionarQuadro = (secao: string, lista: LinhaCargo[]) => {
    for (const item of lista) {
      rows.push({
        secao, item: item.nome, efetivos: item.efetivos, prestadores: item.prestadores,
        ativos: item.ativos, disponivel: item.disponivel, total: item.total,
        quantidade: "", detalhes: "", unidadeFiltro, competenciaReferencia,
      });
    }
  };
  if (inclui("unidades")) {
    for (const item of dados.unidades) {
      rows.push({
        secao: "Unidades", item: item.sigla ? `${item.nome} (${item.sigla})` : item.nome,
        efetivos: item.efetivos, prestadores: item.prestadores, ativos: item.ativos,
        disponivel: item.disponivel, total: item.total, quantidade: "",
        detalhes: `Prestadores de serviços: ${item.prestadores_servico}; comissionados: ${item.comissionados}; terceirizados: ${item.terceirizados}`,
        unidadeFiltro, competenciaReferencia,
      });
    }
  }
  if (inclui("cargos")) adicionarQuadro(`Cargos (${opts.agrupamento})`, dados.cargos);
  if (inclui("funcoes")) adicionarQuadro(`Funções (${opts.agrupamentoFuncoes ?? "função exata"})`, dados.funcoes);
  if (inclui("medicos")) adicionarQuadro("Quadro médico", dados.medicos);
  if (inclui("cruzamento")) {
    for (const unidade of dados.cruzamento) {
      for (const cargo of unidade.cargos) {
        rows.push({
          secao: `Composição por unidade: ${unidade.unidade}`, item: cargo.nome,
          efetivos: cargo.efetivos, prestadores: cargo.prestadores, ativos: "",
          disponivel: "", total: cargo.total, quantidade: "",
          detalhes: `Total da unidade: ${unidade.total}`, unidadeFiltro, competenciaReferencia,
        });
      }
    }
  }
  if (inclui("setores")) {
    for (const unidade of dados.setoresPorUnidade) {
      for (const setor of unidade.setores) {
        rows.push({
          secao: `Setores da unidade: ${unidade.unidade}`, item: setor.nome,
          efetivos: setor.efetivos, prestadores: setor.prestadores, ativos: "",
          disponivel: "", total: setor.total, quantidade: "", detalhes: "",
          unidadeFiltro, competenciaReferencia,
        });
      }
    }
  }
  if (inclui("afastamentos")) {
    for (const item of dados.afastamentos) {
      rows.push({
        secao: "Afastamentos", item: item.label, efetivos: "", prestadores: "",
        ativos: "", disponivel: "", total: "", quantidade: item.qtd,
        detalhes: item.cargos.join(" · "), unidadeFiltro, competenciaReferencia,
      });
    }
    for (const item of dados.afastamentosPorUnidade) {
      rows.push({
        secao: "Afastamentos por unidade", item: item.nome, efetivos: "",
        prestadores: "", ativos: "", disponivel: "", total: "", quantidade: item.qtd,
        detalhes: item.tipos.join(" · "), unidadeFiltro, competenciaReferencia,
      });
    }
    for (const item of dados.afastamentosPorSetor) {
      rows.push({
        secao: "Afastamentos por setor", item: item.nome, efetivos: "",
        prestadores: "", ativos: "", disponivel: "", total: "", quantidade: item.qtd,
        detalhes: item.tipos.join(" · "), unidadeFiltro, competenciaReferencia,
      });
    }
  }
  const columns: CsvColumn<GeralCargosCsvRow>[] = [
    { header: "Seção", value: (row) => row.secao },
    { header: "Indicador/Item", value: (row) => row.item },
    { header: "Unidade do filtro", value: (row) => row.unidadeFiltro },
    { header: "Competência de frequência (referência)", value: (row) => row.competenciaReferencia },
    { header: "Efetivos", value: (row) => row.efetivos },
    { header: "Prestadores/Contratados", value: (row) => row.prestadores },
    { header: "Ativos", value: (row) => row.ativos },
    { header: "Disponível", value: (row) => row.disponivel },
    { header: "Total", value: (row) => row.total },
    { header: "Quantidade", value: (row) => row.quantidade },
    { header: "Detalhes", value: (row) => row.detalhes },
  ];
  downloadCsv(`geral-cargos-${opts.modo}`, rows, columns);
}
