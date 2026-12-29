/**
 * Devolução guiada da folha (módulo puro, sem banco novo).
 *
 * Quem devolve escolhe o(s) motivo(s) numa lista fechada e escreve o detalhe
 * (profissionais/campos). O texto montado aqui é gravado no campo que já
 * existe — `observacoes` da decisão — e por isso chega, sem migration, a
 * todos os lugares que já exibem a justificativa para a unidade corrigir:
 * histórico da retificação nas grades de efetivos/contratados, visão de
 * retificações, detalhe da folha, pendência e notificação/e-mail.
 *
 * O formato é texto estruturado e legível também fora do sistema (e-mail):
 *
 *   MOTIVO DA DEVOLUÇÃO: Dias trabalhados incorretos; Falta justificativa/anexo
 *   O QUE CORRIGIR:
 *   - Conferir e corrigir os dias trabalhados ...
 *   DETALHE DO RH: Maria Silva — dias 22, conferir escala.
 *   Após corrigir, reenvie a folha para nova análise.
 *
 * Devoluções antigas (texto livre) continuam válidas: a leitura dos motivos
 * só reconhece o cabeçalho acima e devolve lista vazia para o restante.
 */

export type MotivoDevolucao = {
  id: string;
  rotulo: string;
  /** Orientação objetiva que a unidade recebe: exatamente o que corrigir. */
  oQueCorrigir: string;
};

export const MOTIVOS_DEVOLUCAO: readonly MotivoDevolucao[] = [
  {
    id: "dias_incorretos",
    rotulo: "Dias trabalhados incorretos",
    oQueCorrigir:
      "Conferir e corrigir os dias trabalhados dos profissionais citados no detalhe, conforme a escala/registro de ponto do mês.",
  },
  {
    id: "horas_incorretas",
    rotulo: "Horas extras / adicional incorretos",
    oQueCorrigir:
      "Conferir e corrigir as horas lançadas (HE 50%, HE 100% e adicional noturno) dos profissionais citados no detalhe.",
  },
  {
    id: "faltas_afastamentos",
    rotulo: "Faltas, atestados ou afastamentos incorretos",
    oQueCorrigir:
      "Corrigir faltas (justificadas/injustificadas), atestados, férias, licenças ou afastamentos dos profissionais citados no detalhe.",
  },
  {
    id: "falta_justificativa_anexo",
    rotulo: "Falta justificativa ou documento anexo",
    oQueCorrigir:
      "Anexar o documento de justificativa que falta (atestado, escala, autorização ou outro citado no detalhe) antes de reenviar.",
  },
  {
    id: "profissional_faltando_excedente",
    rotulo: "Profissional faltando ou a mais na folha",
    oQueCorrigir:
      "Incluir o profissional que falta ou retirar quem não pertence a esta folha/unidade, conforme o detalhe.",
  },
  {
    id: "cadastro_setor_vinculo",
    rotulo: "Cadastro, setor ou vínculo incorreto",
    oQueCorrigir:
      "Corrigir o cadastro/setor/vínculo indicado no detalhe (ou solicitar a correção ao RH) e conferir se a linha ficou na folha certa.",
  },
  {
    id: "duplicidade",
    rotulo: "Lançamento duplicado",
    oQueCorrigir:
      "Remover a duplicidade citada no detalhe, mantendo uma única linha correta por profissional.",
  },
  {
    id: "outro",
    rotulo: "Outro motivo (descrito no detalhe)",
    oQueCorrigir: "Corrigir exatamente o que está descrito no detalhe do RH abaixo.",
  },
] as const;

const POR_ID = new Map(MOTIVOS_DEVOLUCAO.map((m) => [m.id, m]));

export function motivoDevolucao(id: string): MotivoDevolucao | undefined {
  return POR_ID.get(id);
}

/** Devolução guiada válida: ao menos um motivo conhecido e detalhe escrito. */
export function devolucaoGuiadaValida(
  motivoIds: readonly string[],
  detalhe: string,
): boolean {
  return (
    motivoIds.some((id) => POR_ID.has(id)) && detalhe.trim().length >= 3
  );
}

/**
 * Monta o texto que a unidade recebe. Motivos desconhecidos/repetidos são
 * ignorados e a ordem é a da lista oficial (estável para leitura e busca).
 */
export function montarTextoDevolucao(
  motivoIds: readonly string[],
  detalhe: string,
): string {
  const escolhidos = MOTIVOS_DEVOLUCAO.filter((m) => motivoIds.includes(m.id));
  const detalheLimpo = detalhe.trim();
  if (!escolhidos.length) return detalheLimpo;
  const linhas = [
    `MOTIVO DA DEVOLUÇÃO: ${escolhidos.map((m) => m.rotulo).join("; ")}`,
    "O QUE CORRIGIR:",
    ...escolhidos.map((m) => `- ${m.oQueCorrigir}`),
  ];
  if (detalheLimpo) linhas.push(`DETALHE DO RH: ${detalheLimpo}`);
  linhas.push("Após corrigir, reenvie a folha para nova análise.");
  return linhas.join("\n");
}

const CABECALHO = "MOTIVO DA DEVOLUÇÃO:";

/**
 * Lê os motivos de um texto gravado (para exibir como marcadores onde a
 * unidade corrige). Texto livre antigo, sem o cabeçalho, retorna [].
 */
export function extrairMotivosDevolucao(
  texto: string | null | undefined,
): string[] {
  const primeiraLinha = String(texto ?? "").split("\n", 1)[0]?.trim() ?? "";
  if (!primeiraLinha.startsWith(CABECALHO)) return [];
  const conhecidos = new Set(MOTIVOS_DEVOLUCAO.map((m) => m.rotulo));
  return primeiraLinha
    .slice(CABECALHO.length)
    .split(";")
    .map((parte) => parte.trim())
    .filter((parte) => conhecidos.has(parte));
}
