/** Dados exclusivamente de apresentação, sem alterar a lotação gravada. */
export interface DadosLotacao {
  unidadeNome?: string | null;
  unidadeSigla?: string | null;
  setorNome?: string | null;
  setorSigla?: string | null;
  isAtencaoBasica?: boolean;
}
const limpa = (s?: string | null) => s?.trim() || "";
export function extrairSiglaOuNome(valor?: string | null): string {
  const nome = limpa(valor);
  // Separador explícito: não corta UBSF-01 ou nomes hifenizados.
  const match = /^([A-ZÀ-Ü0-9][A-ZÀ-Ü0-9.\- ]{0,11})\s+(?:—|–|-)\s+\S.*$/u.exec(nome);
  return match ? match[1].trim() : nome;
}
export function resolverLotacaoCurta(d: DadosLotacao): string {
  if (d.isAtencaoBasica) {
    const setor = limpa(d.setorSigla) || extrairSiglaOuNome(d.setorNome);
    if (setor) return setor;
  }
  return limpa(d.unidadeSigla) || limpa(d.setorSigla) ||
    extrairSiglaOuNome(d.unidadeNome) || extrairSiglaOuNome(d.setorNome) || "-";
}
type Unidade = { id: string; nome?: string | null; sigla?: string | null; tipo_unidade?: string | null };
type Prof = { unidade_id?: string | null; unidade_nome?: string | null; unidade_sigla?: string | null;
  setor_id?: string | null; setor?: string | null; setor_sigla?: string | null };
type Linha = { unidade_id?: string | null; export_unidade_id?: string | null;
  export_setor_id?: string | null } | null | undefined;
export type LotacaoExportacao = DadosLotacao & { unidadeId?: string | null; setorId?: string | null };
/** Usa a unidade da folha antes do cadastro atual. Não importa setor de outra unidade. */
export function dadosLotacaoExportacao(
  p: Prof, linha: Linha, unidades: readonly Unidade[], unidadeDaFolha?: string | null,
  conf?: Prof | null,
): LotacaoExportacao {
  const unidadeId = unidadeDaFolha || linha?.export_unidade_id || linha?.unidade_id || p.unidade_id || null;
  const unidade = unidades.find(u => u.id === unidadeId);
  const mesmaUnidade = !!unidadeId && p.unidade_id === unidadeId;
  const setorId = linha?.export_setor_id || (mesmaUnidade ? p.setor_id : null) || null;
  const mesmoSetor = mesmaUnidade && !!setorId && p.setor_id === setorId;
  const confCompativel = mesmoSetor && conf?.unidade_id === unidadeId && conf?.setor_id === setorId;
  const tipo = limpa(unidade?.tipo_unidade).toUpperCase();
  return {
    unidadeId, setorId,
    unidadeNome: limpa(unidade?.nome) || (mesmaUnidade ? limpa(p.unidade_nome) : "") || null,
    unidadeSigla: limpa(unidade?.sigla) || (mesmaUnidade ? limpa(p.unidade_sigla) : "") || null,
    setorNome: mesmoSetor ? (limpa(p.setor) || (confCompativel ? limpa(conf?.setor) : "")) : null,
    setorSigla: mesmoSetor ? (limpa(p.setor_sigla) || (confCompativel ? limpa(conf?.setor_sigla) : "")) : null,
    isAtencaoBasica: tipo === "UBS" || tipo.includes("ATEN"),
  };
}
/** Chamadas legadas mantêm seu setor, sem atribuir o cabeçalho global como lotação. */
export function lotacaoDoItem(item: { lotacao?: DadosLotacao; lotacao_sigla?: string | null; profissional: { setor?: string | null } }, unidadeNome?: string | null): string {
  if (item.lotacao) return resolverLotacaoCurta(item.lotacao);
  if (limpa(item.lotacao_sigla)) return limpa(item.lotacao_sigla);
  return extrairSiglaOuNome(item.profissional.setor) || extrairSiglaOuNome(unidadeNome === "TODAS AS UNIDADES" ? "" : unidadeNome) || "-";
}
