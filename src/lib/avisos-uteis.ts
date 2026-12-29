/**
 * Avisos úteis da tela inicial, por perfil (módulo puro, somente leitura).
 *
 * Só entram avisos que o perfil pode ver: cada aviso exige a permissão da
 * tela de destino e os números já vêm restritos ao escopo de unidades do
 * usuário (quem monta os dados aplica o escopo; ver escopoAvisos). Prazos
 * são apenas os cadastrados — prazo_envio/prazo_analise da competência e o
 * prazo de cada pendência. A folha não enviada aparece já antes do prazo
 * (nível azul, fora da janela de 72h) e também sem prazo cadastrado, mas
 * nesse caso nenhum vencimento é inventado: o aviso diz que não há prazo
 * cadastrado. Dentro de 72h o aviso vira amarelo (competência fechando) e
 * vencido vira vermelho (folha atrasada) — nunca os três ao mesmo tempo.
 */
import { resumirContagemPrazo } from "./prazo-envio-etapas";
import { idsDoEscopo, resolverEscopoUnidades } from "./escopo-unidades";

export type AcaoAviso = {
  /** Rótulo do botão direto (ex.: sigla/nome da unidade pendente). */
  rotulo: string;
  destino: "/frequencias";
  /** Grade já na unidade/competência do botão. */
  search: Record<string, string | number | boolean>;
};

export type AvisoUtil = {
  id: "folha-nao-enviada" | "folha-atrasada-envio" | "folha-atrasada-analise" | "folha-correcao"
    | "pendencia-vencida" | "pendencia-vencendo"
    | "competencia-fechando-envio" | "competencia-fechando-analise";
  /** vermelho = já venceu; amarelo = vence em até 72h ou aguarda correção;
   *  azul = folha ainda não enviada, antes do prazo (ou sem prazo cadastrado). */
  nivel: "vermelho" | "amarelo" | "azul";
  titulo: string;
  detalhe: string;
  /** Rota da lista filtrada correspondente ao aviso. */
  destino: "/frequencias" | "/aprovacoes" | "/pendencias";
  search: Record<string, string | number | boolean>;
  /** Botões diretos por unidade pendente (grade da unidade/competência). */
  acoes?: AcaoAviso[];
  /** Unidades pendentes além dos botões exibidos (link para a lista). */
  acoesRestantes?: number;
};

export type DadosAvisos = {
  competenciaId: string | null;
  competenciaLabel: string | null;
  /** Status da competência ativa ("aberta", "em_processamento", ...). */
  competenciaStatus: string | null;
  prazoEnvio: string | null;
  prazoAnalise: string | null;
  /** Unidades do escopo que ainda não enviaram a folha completa. */
  unidadesPendentesEnvio: number;
  /** Única unidade pendente, quando há só uma (filtro direto do clique). */
  unidadePendenteId: string | null;
  /** Unidades pendentes do escopo, para o botão direto de cada grade.
   *  Opcional por compatibilidade; sem a lista, o aviso leva à lista
   *  filtrada pela competência (e pela unidade, se for uma só). */
  unidadesPendentes?: readonly { unidadeId: string; rotulo?: string | null }[];
  folhasAguardandoAnalise: number;
  folhasCorrecao: number;
  /** Pendências em aberto com prazo já vencido, no escopo do usuário. */
  pendenciasVencidas: number;
  /** Pendências em aberto vencendo nas próximas 72h, no escopo. */
  pendenciasVencendo72h: number;
  permissoes: ReadonlySet<string> | readonly string[];
  isMaster?: boolean;
  agora?: Date;
};

const fmtData = (iso: string | null) => {
  if (!iso) return "";
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return dia && mes && ano ? `${dia}/${mes}/${ano}` : iso;
};
const plural = (n: number, singular: string, plural_: string) =>
  `${n} ${n === 1 ? singular : plural_}`;

/** Monta os avisos visíveis ao perfil, do mais urgente para o menos. */
export function montarAvisosUteis(d: DadosAvisos): AvisoUtil[] {
  const agora = d.agora ?? new Date();
  const tem = (codigo: string) =>
    d.isMaster === true ||
    (Array.isArray(d.permissoes) ? d.permissoes.includes(codigo) : (d.permissoes as ReadonlySet<string>).has(codigo));
  const podeFrequencias = tem("frequencia.visualizar");
  const podeAprovar = tem("frequencia.aprovar");
  const podePendencias = tem("pendencia.visualizar") || tem("pendencia.gerenciar");
  const aberta = d.competenciaStatus === "aberta" || d.competenciaStatus === "em_processamento";
  const comp = d.competenciaLabel ? ` (${d.competenciaLabel})` : "";
  const avisos: AvisoUtil[] = [];

  const envio = resumirContagemPrazo(d.prazoEnvio, agora);
  const analise = resumirContagemPrazo(d.prazoAnalise, agora);
  const buscaFrequencias: Record<string, string | number | boolean> = {
    ...(d.competenciaId ? { competenciaId: d.competenciaId } : {}),
    ...(d.unidadesPendentesEnvio === 1 && d.unidadePendenteId
      ? { unidadeId: d.unidadePendenteId } : {}),
  };
  const buscaAprovacoes = (status: string): Record<string, string | number | boolean> => ({
    ...(d.competenciaId ? { competencia: d.competenciaId } : {}),
    status, unidade: "todas", tipo: "todos", q: "", de: "", ate: "", pagina: 1, visao: "tabela",
  });
  // Botão direto para a grade de cada unidade pendente (competência+unidade).
  // Teto de botões para a tela inicial não virar lista; o restante vai pelo
  // link da lista filtrada. IDs repetidos/vazios são descartados.
  const MAX_BOTOES_UNIDADE = 6;
  const pendentesPorId = new Map<string, { unidadeId: string; rotulo?: string | null }>();
  for (const u of d.unidadesPendentes ?? []) {
    if (!u.unidadeId) continue;
    const existente = pendentesPorId.get(u.unidadeId);
    if (!existente || (!existente.rotulo?.trim() && u.rotulo?.trim()))
      pendentesPorId.set(u.unidadeId, u);
  }
  const pendentesUnicas = [...pendentesPorId.values()];
  const acoesFolha: AcaoAviso[] = pendentesUnicas.slice(0, Math.min(MAX_BOTOES_UNIDADE, Math.max(0, d.unidadesPendentesEnvio))).map((u) => ({
    rotulo: u.rotulo?.trim() ? u.rotulo.trim() : "Abrir folha da unidade",
    destino: "/frequencias",
    search: {
      ...(d.competenciaId ? { competenciaId: d.competenciaId } : {}),
      unidadeId: u.unidadeId,
    },
  }));
  const acoesRestantes = Math.max(0, pendentesUnicas.length - acoesFolha.length);
  const botoesFolha = acoesFolha.length
    ? { acoes: acoesFolha, ...(acoesRestantes > 0 ? { acoesRestantes } : {}) }
    : {};

  // Folha atrasada — envio: prazo cadastrado vencido e unidade sem enviar.
  if (aberta && envio.faixa === "vencido" && d.unidadesPendentesEnvio > 0 && podeFrequencias) {
    avisos.push({
      id: "folha-atrasada-envio", nivel: "vermelho",
      titulo: `Folha atrasada${comp}`,
      detalhe: `${plural(d.unidadesPendentesEnvio, "unidade ainda não enviou", "unidades ainda não enviaram")} a folha completa. Prazo de envio era ${fmtData(d.prazoEnvio)} às 23:59.`,
      destino: "/frequencias", search: buscaFrequencias, ...botoesFolha,
    });
  }
  // Folha atrasada — análise: prazo cadastrado vencido e folha aguardando.
  if (aberta && analise.faixa === "vencido" && d.folhasAguardandoAnalise > 0 && podeAprovar) {
    avisos.push({
      id: "folha-atrasada-analise", nivel: "vermelho",
      titulo: `Análise de folhas atrasada${comp}`,
      detalhe: `${plural(d.folhasAguardandoAnalise, "folha aguarda", "folhas aguardam")} aprovação. Prazo de análise era ${fmtData(d.prazoAnalise)} às 23:59.`,
      destino: "/aprovacoes", search: buscaAprovacoes("pendentes"),
    });
  }
  // Folha devolvida/em correção aguarda a unidade (sem prazo inventado).
  if (d.folhasCorrecao > 0 && (podeAprovar || podeFrequencias)) {
    avisos.push({
      id: "folha-correcao", nivel: "amarelo",
      titulo: `Folha devolvida para correção${comp}`,
      detalhe: `${plural(d.folhasCorrecao, "folha aguarda", "folhas aguardam")} correção da unidade.`,
      destino: podeAprovar ? "/aprovacoes" : "/frequencias",
      search: podeAprovar ? buscaAprovacoes("correcoes") : buscaFrequencias,
    });
  }
  // Pendências com prazo cadastrado já vencido / vencendo em 72h.
  if (d.pendenciasVencidas > 0 && podePendencias) {
    avisos.push({
      id: "pendencia-vencida", nivel: "vermelho",
      titulo: "Pendência vencida",
      detalhe: `${plural(d.pendenciasVencidas, "pendência em aberto passou", "pendências em aberto passaram")} do prazo cadastrado.`,
      destino: "/pendencias", search: { atrasadas: true },
    });
  }
  if (d.pendenciasVencendo72h > 0 && podePendencias) {
    avisos.push({
      id: "pendencia-vencendo", nivel: "amarelo",
      titulo: "Pendência vencendo",
      detalhe: `${plural(d.pendenciasVencendo72h, "pendência em aberto vence", "pendências em aberto vencem")} nas próximas 72 horas.`,
      destino: "/pendencias", search: { vencendo: true },
    });
  }
  // Competência fechando: prazo cadastrado nas próximas 72h e trabalho aberto.
  const fechando = (faixa: string) => faixa === "critico" || faixa === "atencao" || faixa === "proximo";
  if (aberta && fechando(envio.faixa) && d.unidadesPendentesEnvio > 0 && podeFrequencias) {
    avisos.push({
      id: "competencia-fechando-envio", nivel: "amarelo",
      titulo: `Competência fechando${comp}`,
      detalhe: `Envio das folhas encerra em ${fmtData(d.prazoEnvio)} às 23:59 (${envio.texto.toLowerCase()}) e ${plural(d.unidadesPendentesEnvio, "unidade ainda não enviou", "unidades ainda não enviaram")}.`,
      destino: "/frequencias", search: buscaFrequencias, ...botoesFolha,
    });
  }
  if (aberta && fechando(analise.faixa) && d.folhasAguardandoAnalise > 0 && podeAprovar) {
    avisos.push({
      id: "competencia-fechando-analise", nivel: "amarelo",
      titulo: `Competência fechando${comp}`,
      detalhe: `Análise das folhas encerra em ${fmtData(d.prazoAnalise)} às 23:59 (${analise.texto.toLowerCase()}) e ${plural(d.folhasAguardandoAnalise, "folha aguarda", "folhas aguardam")} aprovação.`,
      destino: "/aprovacoes", search: buscaAprovacoes("pendentes"),
    });
  }

  // Folha não enviada ANTES do prazo: fora da janela de 72h (faixa regular)
  // ou sem prazo de envio cadastrado/válido. Sem prazo, nenhum vencimento é
  // inventado — o aviso afirma a ausência do cadastro. Vencido e fechando
  // já têm aviso próprio acima, por isso aqui só regular/sem_prazo.
  if (
    aberta && d.unidadesPendentesEnvio > 0 && podeFrequencias &&
    (envio.faixa === "regular" || envio.faixa === "sem_prazo")
  ) {
    const detalhe = envio.faixa === "regular"
      ? `${plural(d.unidadesPendentesEnvio, "unidade ainda não enviou", "unidades ainda não enviaram")} a folha completa. Prazo de envio: ${fmtData(d.prazoEnvio)} às 23:59 (${envio.texto.toLowerCase()}).`
      : d.prazoEnvio
        ? `${plural(d.unidadesPendentesEnvio, "unidade ainda não enviou", "unidades ainda não enviaram")} a folha completa. O prazo de envio cadastrado está inválido — confira o cadastro da competência.`
        : `${plural(d.unidadesPendentesEnvio, "unidade ainda não enviou", "unidades ainda não enviaram")} a folha completa. Sem prazo de envio cadastrado para esta competência.`;
    avisos.push({
      id: "folha-nao-enviada", nivel: "azul",
      titulo: `Folha não enviada${comp}`,
      detalhe,
      destino: "/frequencias", search: buscaFrequencias, ...botoesFolha,
    });
  }

  const peso = { vermelho: 0, amarelo: 1, azul: 2 } as const;
  return avisos.sort((a, b) => peso[a.nivel] - peso[b.nivel]);
}

/**
 * Escopo de unidades dos avisos: MASTER e acesso a todas as unidades veem
 * tudo; vínculos definidos pelo MASTER restringem qualquer perfil —
 * inclusive o GESTOR, que é amplo somente sem restrição cadastrada.
 * Sem vínculo e sem acesso amplo, o escopo é vazio (nunca "todas").
 * Retorna null para "todas as unidades da competência".
 */
export function escopoAvisos(usuario: {
  perfil_codigo?: string | null;
  is_master?: boolean | null;
  acesso_todas_unidades?: boolean | null;
  unidades?: readonly string[] | null;
} | null | undefined): string[] | null {
  // ADMIN_SMS amplo continua limitado à sua secretaria por quem consulta.
  return idsDoEscopo(resolverEscopoUnidades(usuario));
}
