/**
 * Linha do tempo do profissional (módulo puro, somente leitura).
 *
 * Une, numa ordem só, o que já existe: eventos funcionais
 * (profissional_historico_funcional), folhas/competências em que o
 * profissional aparece (efetivos e contratados), afastamentos lançados nas
 * folhas (férias, licenças, atestado) e a situação atual do cadastro
 * (lotação, setor opcional, carga semanal atual).
 *
 * Sem CPF e sem salário. A carga exibida é a atual do cadastro — o sistema
 * não guarda retrato mensal de carga, então ela aparece como situação
 * atual, nunca como mudança histórica inventada. Setor ausente é normal
 * (setor opcional) e não vira pendência.
 */
import { EVENTO_LABELS, type HistoricoEvento } from "./dossie";

export type CategoriaLinhaTempo = "lotacao" | "afastamento" | "folha" | "atual";

export type ItemLinhaTempo = {
  id: string;
  categoria: CategoriaLinhaTempo;
  /** ISO (data ou competência convertida para o 1º dia) para ordenar. */
  data: string;
  rotuloData: string;
  titulo: string;
  detalhe: string;
};

export type FolhaLinhaTempo = {
  id: string;
  ano: number | null;
  mes: number | null;
  tipo: string | null;
  unidadeNome: string | null;
  setorNome?: string | null;
  statusFolha: string | null;
  diasTrabalhados: number | null;
  ferias?: number | null;
  licencas?: number | null;
  licencaPremio?: number | null;
  afastamentos?: number | null;
  atestado?: number | null;
  faltas?: number | null;
};

export type AtualLinhaTempo = {
  unidadeNome: string | null;
  setorNome: string | null;
  cargoNome: string | null;
  funcaoNome: string | null;
  cargaHorariaSemanal: number | null;
  status: string | null;
  situacaoFuncional: string | null;
  dataAdmissao: string | null;
};

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const AFASTAMENTO_TIPOS = new Set(["afastamento", "retorno", "ferias", "licenca", "desligamento"]);

function fmtData(iso: string | null | undefined): string {
  if (!iso) return "sem data";
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : iso;
}
const numero = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function montarLinhaTempoProfissional(entrada: {
  historico: readonly HistoricoEvento[];
  nomes: {
    unidades: ReadonlyMap<string, string>;
    setores: ReadonlyMap<string, string>;
    cargos: ReadonlyMap<string, string>;
    funcoes: ReadonlyMap<string, string>;
  };
  folhas: readonly FolhaLinhaTempo[];
  atual: AtualLinhaTempo | null;
  hoje?: string;
}): ItemLinhaTempo[] {
  const itens: ItemLinhaTempo[] = [];
  const hoje = entrada.hoje ?? new Date().toISOString().slice(0, 10);

  if (entrada.atual) {
    const a = entrada.atual;
    const partes = [
      a.unidadeNome ? `Unidade: ${a.unidadeNome}` : "Sem unidade no cadastro",
      a.setorNome ? `Setor: ${a.setorNome}` : "Sem setor (normal — setor é opcional)",
      a.cargoNome ? `Cargo: ${a.cargoNome}` : null,
      a.funcaoNome ? `Função: ${a.funcaoNome}` : null,
      a.cargaHorariaSemanal != null ? `Carga semanal atual: ${a.cargaHorariaSemanal}h` : "Carga semanal não informada",
      a.situacaoFuncional ? `Situação: ${a.situacaoFuncional}` : a.status ? `Status: ${a.status}` : null,
      a.dataAdmissao ? `Admissão: ${fmtData(a.dataAdmissao)}` : null,
    ].filter(Boolean);
    itens.push({
      id: "atual", categoria: "atual", data: hoje, rotuloData: "Hoje",
      titulo: "Situação atual no cadastro", detalhe: partes.join(" · "),
    });
  }

  for (const ev of entrada.historico) {
    const destino = [
      ev.unidade_novo_id ? entrada.nomes.unidades.get(ev.unidade_novo_id) : null,
      ev.setor_novo_id ? entrada.nomes.setores.get(ev.setor_novo_id) : null,
      ev.cargo_novo_id ? entrada.nomes.cargos.get(ev.cargo_novo_id) : null,
      ev.funcao_novo_id ? entrada.nomes.funcoes.get(ev.funcao_novo_id) : null,
    ].filter(Boolean);
    const detalhe = [
      destino.length ? destino.join(" · ") : null,
      ev.data_fim ? `até ${fmtData(ev.data_fim)}` : null,
      ev.motivo,
      ev.documento_referencia ? `Doc.: ${ev.documento_referencia}` : null,
    ].filter(Boolean).join(" · ");
    itens.push({
      id: `evento-${ev.id}`,
      categoria: AFASTAMENTO_TIPOS.has(ev.tipo_evento) ? "afastamento" : "lotacao",
      data: (ev.data_inicio ?? "").slice(0, 10),
      rotuloData: fmtData(ev.data_inicio),
      titulo: EVENTO_LABELS[ev.tipo_evento] ?? ev.tipo_evento,
      detalhe: detalhe || "Evento funcional registrado.",
    });
  }

  // Uma entrada por competência+unidade+tipo (folha geral e de setor no mesmo
  // mês não duplicam o profissional na linha do tempo).
  const porCompetencia = new Map<string, FolhaLinhaTempo>();
  for (const f of entrada.folhas) {
    if (!f.ano || !f.mes) continue;
    const chave = `${f.ano}-${f.mes}-${f.tipo ?? ""}-${f.unidadeNome ?? ""}`;
    const existente = porCompetencia.get(chave);
    if (!existente || numero(f.diasTrabalhados) > numero(existente.diasTrabalhados)) {
      porCompetencia.set(chave, f);
    }
  }
  for (const f of porCompetencia.values()) {
    const data = `${f.ano}-${String(f.mes).padStart(2, "0")}-01`;
    const rotulo = `${MESES[(f.mes ?? 1) - 1]}/${f.ano}`;
    const afastamentos = [
      numero(f.ferias) > 0 ? `férias ${f.ferias}` : null,
      numero(f.licencas) > 0 ? `licenças ${f.licencas}` : null,
      numero(f.licencaPremio) > 0 ? `licença-prêmio ${f.licencaPremio}` : null,
      numero(f.atestado) > 0 ? `atestado ${f.atestado}` : null,
      numero(f.afastamentos) > 0 ? `afastamentos ${f.afastamentos}` : null,
    ].filter(Boolean);
    itens.push({
      id: `folha-${f.id}`, categoria: "folha", data, rotuloData: rotulo,
      titulo: `Folha de ${rotulo}${f.tipo ? ` (${f.tipo})` : ""}`,
      detalhe: [
        f.unidadeNome,
        f.setorNome ? `Setor: ${f.setorNome}` : null,
        f.statusFolha ? `Folha ${String(f.statusFolha).replaceAll("_", " ")}` : null,
        f.diasTrabalhados != null ? `${f.diasTrabalhados} dia(s) trabalhado(s)` : null,
        numero(f.faltas) > 0 ? `${f.faltas} falta(s)` : null,
      ].filter(Boolean).join(" · ") || "Lançamento de frequência registrado.",
    });
    if (afastamentos.length) {
      itens.push({
        id: `afastamento-folha-${f.id}`, categoria: "afastamento", data, rotuloData: rotulo,
        titulo: `Afastamentos lançados em ${rotulo}`,
        detalhe: afastamentos.join(" · "),
      });
    }
  }

  const peso: Record<CategoriaLinhaTempo, number> = { atual: 0, afastamento: 1, lotacao: 2, folha: 3 };
  return itens.sort((a, b) => b.data.localeCompare(a.data) || peso[a.categoria] - peso[b.categoria]);
}
