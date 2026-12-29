/**
 * Fechamento guiado da competência (módulo puro, somente leitura).
 *
 * Passo a passo com semáforo para a pessoa decidir o encerramento:
 * envio das folhas, aprovação, pendências abertas, Piso consolidado e
 * prazos cadastrados. Nada aqui fecha a competência — encerrar continua
 * sendo ação humana, com a permissão e a confirmação já existentes.
 *
 * Prazos são só os cadastrados (prazo_envio/prazo_analise, corte 23:59:59
 * de Brasília via prazo-envio-etapas). O Piso não tem prazo no sistema:
 * mostra progresso de importação/consolidação, sem vencimento inventado e
 * sem valores individuais.
 */
import { resumirContagemPrazo } from "./prazo-envio-etapas";
import type { Semaforo } from "./painel-prazos-mes";

export type PassoFechamento = {
  id: "envio" | "aprovacao" | "pendencias" | "piso" | "prazos" | "fechar";
  titulo: string;
  semaforo: Semaforo;
  rotulo: string;
  detalhe: string;
  progresso: number | null;
};

export type EntradaFechamento = {
  status: string;
  prazoEnvio: string | null;
  prazoAnalise: string | null;
  unidades: number;
  /** Unidades que concluíram o envio (regra Geral prevalece sobre setor). */
  unidadesEnviadas: number;
  folhas: number;
  folhasAprovadas: number;
  folhasAguardandoAnalise: number;
  folhasCorrecao: number;
  /** null quando o perfil não pode ver pendências. */
  pendenciasAbertas: number | null;
  /** null quando o perfil não pode ver o Piso. Só contagens agregadas. */
  piso: { elegiveis: number; importados: number; divergentes: number } | null;
  agora?: Date;
};

const pct = (parte: number, total: number) =>
  total > 0 ? Math.round((parte / total) * 100) : null;
const urgente = (faixa: string) => faixa === "critico" || faixa === "atencao" || faixa === "proximo";

export function montarPassosFechamento(e: EntradaFechamento): PassoFechamento[] {
  const agora = e.agora ?? new Date();
  const aberta = e.status === "aberta" || e.status === "em_processamento";
  const envioPrazo = resumirContagemPrazo(e.prazoEnvio, agora);
  const analisePrazo = resumirContagemPrazo(e.prazoAnalise, agora);
  const passos: PassoFechamento[] = [];

  // 1 — Envio
  if (e.unidades === 0) {
    passos.push({ id: "envio", titulo: "Folhas enviadas", semaforo: "neutro", rotulo: "Sem unidades vinculadas", detalhe: "Nenhuma unidade vinculada a esta competência no seu escopo.", progresso: null });
  } else if (e.unidadesEnviadas >= e.unidades && e.folhasCorrecao === 0) {
    passos.push({ id: "envio", titulo: "Folhas enviadas", semaforo: "verde", rotulo: "Envio concluído", detalhe: `${e.unidadesEnviadas} de ${e.unidades} unidade(s) concluíram o envio.`, progresso: 100 });
  } else {
    const faltam = e.unidades - e.unidadesEnviadas;
    const correcao = e.folhasCorrecao > 0 ? ` · ${e.folhasCorrecao} folha(s) em correção` : "";
    const semaforo: Semaforo = !aberta || envioPrazo.faixa === "vencido" ? "vermelho"
      : e.folhasCorrecao > 0 || urgente(envioPrazo.faixa) ? "amarelo" : "neutro";
    passos.push({
      id: "envio", titulo: "Folhas enviadas", semaforo,
      rotulo: semaforo === "vermelho" ? "Envio em atraso" : "Aguardando envio",
      detalhe: `${e.unidadesEnviadas} de ${e.unidades} unidade(s) enviaram · ${faltam} pendente(s)${correcao}${aberta ? ` · ${envioPrazo.texto.toLowerCase()}` : " · competência não está aberta"}`,
      progresso: pct(e.unidadesEnviadas, e.unidades),
    });
  }

  // 2 — Aprovação
  if (e.folhas === 0) {
    passos.push({ id: "aprovacao", titulo: "Folhas aprovadas", semaforo: "neutro", rotulo: "Sem folhas", detalhe: "Nenhuma folha lançada nesta competência no seu escopo.", progresso: null });
  } else if (e.folhasAprovadas >= e.folhas) {
    passos.push({ id: "aprovacao", titulo: "Folhas aprovadas", semaforo: "verde", rotulo: "Aprovação concluída", detalhe: `${e.folhasAprovadas} de ${e.folhas} folha(s) aprovada(s).`, progresso: 100 });
  } else {
    const semaforo: Semaforo = e.folhasCorrecao > 0 ? "vermelho"
      : aberta && analisePrazo.faixa === "vencido" && e.folhasAguardandoAnalise > 0 ? "vermelho"
      : aberta && urgente(analisePrazo.faixa) && e.folhasAguardandoAnalise > 0 ? "amarelo"
      : !aberta ? "vermelho" : "neutro";
    passos.push({
      id: "aprovacao", titulo: "Folhas aprovadas", semaforo,
      rotulo: e.folhasCorrecao > 0 ? "Devolvida / em correção" : semaforo === "vermelho" ? "Aprovação em atraso" : "Aguardando aprovação",
      detalhe: `${e.folhasAprovadas} de ${e.folhas} folha(s) aprovada(s) · ${e.folhasAguardandoAnalise} aguardando análise${e.folhasCorrecao > 0 ? ` · ${e.folhasCorrecao} em correção` : ""}`,
      progresso: pct(e.folhasAprovadas, e.folhas),
    });
  }

  // 3 — Pendências
  if (e.pendenciasAbertas === null) {
    passos.push({ id: "pendencias", titulo: "Pendências abertas", semaforo: "neutro", rotulo: "Sem permissão para ver", detalhe: "Seu perfil não visualiza pendências; confira com quem gerencia.", progresso: null });
  } else if (e.pendenciasAbertas === 0) {
    passos.push({ id: "pendencias", titulo: "Pendências abertas", semaforo: "verde", rotulo: "Nenhuma pendência aberta", detalhe: "Não há pendências abertas desta competência no seu escopo.", progresso: 100 });
  } else {
    passos.push({ id: "pendencias", titulo: "Pendências abertas", semaforo: "amarelo", rotulo: `${e.pendenciasAbertas} pendência(s) aberta(s)`, detalhe: "Resolva ou registre o motivo antes de encerrar; pendência aberta não fecha sozinha.", progresso: null });
  }

  // 4 — Piso
  if (e.piso === null) {
    passos.push({ id: "piso", titulo: "Piso da Enfermagem consolidado", semaforo: "neutro", rotulo: "Sem permissão para ver", detalhe: "Seu perfil não visualiza o Piso; confira com quem consolida.", progresso: null });
  } else if (e.piso.elegiveis === 0) {
    passos.push({ id: "piso", titulo: "Piso da Enfermagem consolidado", semaforo: "neutro", rotulo: "Sem elegíveis", detalhe: "Nenhum profissional elegível no seu escopo para esta competência.", progresso: null });
  } else if (e.piso.importados >= e.piso.elegiveis && e.piso.divergentes === 0) {
    passos.push({ id: "piso", titulo: "Piso da Enfermagem consolidado", semaforo: "verde", rotulo: "Piso consolidado", detalhe: `${e.piso.importados} de ${e.piso.elegiveis} elegível(is) importado(s), sem divergência.`, progresso: 100 });
  } else {
    passos.push({
      id: "piso", titulo: "Piso da Enfermagem consolidado", semaforo: "amarelo",
      rotulo: e.piso.divergentes > 0 ? "Divergência a conferir" : e.piso.importados > 0 ? "Importação parcial" : "Sem importação no mês",
      detalhe: `${e.piso.importados} de ${e.piso.elegiveis} elegível(is) importado(s)${e.piso.divergentes > 0 ? ` · ${e.piso.divergentes} divergente(s)` : ""}. O Piso não tem prazo cadastrado no sistema.`,
      progresso: pct(e.piso.importados, e.piso.elegiveis),
    });
  }

  // 5 — Prazos
  const prazosDetalhe = [
    `Envio: ${e.prazoEnvio ? envioPrazo.texto.toLowerCase() : "prazo não definido"}`,
    `Análise: ${e.prazoAnalise ? analisePrazo.texto.toLowerCase() : "prazo não definido"}`,
  ].join(" · ");
  const algumVencido = aberta && (envioPrazo.faixa === "vencido" || analisePrazo.faixa === "vencido");
  const algumUrgente = aberta && (urgente(envioPrazo.faixa) || urgente(analisePrazo.faixa));
  passos.push({
    id: "prazos", titulo: "Prazos da competência",
    semaforo: !aberta ? "neutro" : algumVencido ? "vermelho" : algumUrgente ? "amarelo" : "neutro",
    rotulo: !aberta ? "Competência não está aberta" : algumVencido ? "Prazo vencido" : algumUrgente ? "Prazo próximo" : "Prazos cadastrados",
    detalhe: `${prazosDetalhe}. Corte às 23h59 (horário de Brasília).`,
    progresso: null,
  });

  // 6 — Fechar (humano)
  const bloqueios = passos.filter((p) => p.semaforo === "vermelho" || p.semaforo === "amarelo").length;
  passos.push({
    id: "fechar", titulo: "Fechar a competência",
    semaforo: !aberta ? "verde" : bloqueios === 0 ? "verde" : "amarelo",
    rotulo: !aberta ? "Já encerrada/arquivada" : bloqueios === 0 ? "Pronta para a decisão de encerrar" : `${bloqueios} passo(s) pedem atenção`,
    detalhe: aberta
      ? "Encerrar é decisão humana, com permissão e confirmação. Este guia não fecha nada automaticamente."
      : "A competência não está aberta; reabrir também é ação humana com permissão.",
    progresso: null,
  });

  return passos;
}
