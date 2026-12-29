import type { EventoCicloRetificacao } from "@/lib/frequencia-retificacao";

export type FolhaEnviadaProporcaoRetificacao = {
  id: string;
  unidadeId: string;
  unidadeNome: string;
  tipo: "efetivos" | "contratados";
  setorId?: string | null;
  setorNome?: string | null;
};

export type GrupoProporcaoRetificacao = {
  id: string;
  nome: string;
  enviadas: number;
  devolvidas: number;
  percentual: number;
};

export type IndicadoresProporcaoRetificacao = {
  folhasEnviadas: number;
  folhasDevolvidas: number;
  percentualGeral: number | null;
  unidades: GrupoProporcaoRetificacao[];
  setores: GrupoProporcaoRetificacao[];
  tipos: GrupoProporcaoRetificacao[];
};

type GrupoAcumulado = {
  nome: string;
  enviadas: Set<string>;
  devolvidas: Set<string>;
};

const STATUS_DEVOLUCAO = new Set(["devolvida", "com_pendencias"]);

function finalizarGrupos(grupos: Map<string, GrupoAcumulado>): GrupoProporcaoRetificacao[] {
  return [...grupos.entries()]
    .map(([id, grupo]) => {
      const enviadas = grupo.enviadas.size;
      const devolvidas = grupo.devolvidas.size;
      return {
        id,
        nome: grupo.nome,
        enviadas,
        devolvidas,
        percentual: enviadas ? (devolvidas / enviadas) * 100 : 0,
      };
    })
    .sort((a, b) =>
      b.percentual - a.percentual ||
      b.devolvidas - a.devolvidas ||
      b.enviadas - a.enviadas ||
      a.nome.localeCompare(b.nome, "pt-BR"),
    );
}

/**
 * Calcula a proporção de folhas físicas com ao menos uma devolução real
 * sobre o conjunto de folhas efetivamente enviadas ao RH, no escopo recebido.
 * Reenvios e devoluções repetidas não duplicam o numerador.
 */
export function calcularProporcoesDevolucaoRetificacao(
  folhasDoEscopo: readonly FolhaEnviadaProporcaoRetificacao[],
  eventos: readonly EventoCicloRetificacao[],
): IndicadoresProporcaoRetificacao {
  const idsDevolvidas = new Set(
    eventos
      .filter((evento) => STATUS_DEVOLUCAO.has(String(evento.status_novo ?? "").trim().toLowerCase()))
      .map((evento) => evento.frequencia_id),
  );
  const unidades = new Map<string, GrupoAcumulado>();
  const setores = new Map<string, GrupoAcumulado>();
  const tipos = new Map<string, GrupoAcumulado>();
  const idsProcessados = new Set<string>();

  const registrar = (
    grupos: Map<string, GrupoAcumulado>,
    chave: string,
    nome: string,
    folha: FolhaEnviadaProporcaoRetificacao,
    devolvida: boolean,
  ) => {
    const grupo = grupos.get(chave) ?? {
      nome,
      enviadas: new Set<string>(),
      devolvidas: new Set<string>(),
    };
    grupo.enviadas.add(folha.id);
    if (devolvida) grupo.devolvidas.add(folha.id);
    grupos.set(chave, grupo);
  };

  for (const folha of folhasDoEscopo) {
    if (!folha.id || idsProcessados.has(folha.id)) continue;
    idsProcessados.add(folha.id);
    const devolvida = idsDevolvidas.has(folha.id);

    registrar(unidades, folha.unidadeId, folha.unidadeNome?.trim() || "Unidade sem nome", folha, devolvida);
    const setorId = folha.setorId?.trim();
    const setorNome = folha.setorNome?.trim() || "Sem setor";
    registrar(setores, setorId || "sem-setor", setorNome, folha, devolvida);
    const tipoNome = folha.tipo === "efetivos" ? "Efetivos" : "Contratados";
    registrar(tipos, folha.tipo, tipoNome, folha, devolvida);
  }

  const folhasEnviadas = idsProcessados.size;
  const folhasDevolvidas = [...idsProcessados].filter((id) => idsDevolvidas.has(id)).length;
  return {
    folhasEnviadas,
    folhasDevolvidas,
    percentualGeral: folhasEnviadas ? (folhasDevolvidas / folhasEnviadas) * 100 : null,
    unidades: finalizarGrupos(unidades),
    setores: finalizarGrupos(setores),
    tipos: finalizarGrupos(tipos),
  };
}
