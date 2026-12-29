import type { FreqRow } from "./tipos";
import { auditarResumoAprovacoes } from "@/lib/auditoria-inteligente-folhas";
import { AlertTriangle, ClipboardCheck, FileWarning } from "lucide-react";

function IndicadorAuditoria({
  valor,
  rotulo,
  detalhe,
  tone = "neutral",
}: {
  valor: number;
  rotulo: string;
  detalhe: string;
  tone?: "neutral" | "warning" | "success";
}) {
  const tonalidade = {
    neutral: "border-border/60 bg-background",
    warning: "border-amber-500/20 bg-amber-500/[0.045]",
    success: "border-emerald-500/20 bg-emerald-500/[0.045]",
  }[tone];

  return (
    <div className={`rounded-xl border p-3 ${tonalidade}`}>
      <strong className="block text-2xl font-bold tabular-nums tracking-tight text-foreground">
        {valor.toLocaleString("pt-BR")}
      </strong>
      <span className="mt-1 block text-xs font-semibold text-foreground">{rotulo}</span>
      <span className="mt-0.5 block text-[11px] text-muted-foreground">{detalhe}</span>
    </div>
  );
}

/** Resumo informativo dos registros atualmente exibidos na tela.
 * Não interfere nas ações de análise, aprovação ou rejeição.
 */
export function AuditoriaAprovacoesResumo({ folhas }: { folhas: readonly FreqRow[] }) {
  const dados = auditarResumoAprovacoes(folhas.map(f => ({
    id: f.id,
    competencia_unidade_id: f.competencia_unidade_id ?? "",
    tipo: f.tipo,
    setor_id: f.setor_id,
    status: f.status,
    total_profissionais: f.total_profissionais,
  })));

  return (
    <section
      className="space-y-3 rounded-2xl border border-border/70 bg-gradient-to-br from-card to-muted/25 p-4 shadow-sm sm:p-5"
      aria-label="Auditoria informativa das aprovações"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <ClipboardCheck className="h-4.5 w-4.5" />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">
            Conferência inteligente
          </h3>
          <p className="text-xs text-muted-foreground">
            Verificação informativa dos registros que correspondem à listagem atual.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <IndicadorAuditoria valor={dados.avaliadas} rotulo="Registros exibidos" detalhe="Na listagem atual" />
        <IndicadorAuditoria
          valor={dados.aguardando}
          rotulo="Para análise"
          detalhe="Aguardando decisão"
          tone={dados.aguardando > 0 ? "warning" : "success"}
        />
        <IndicadorAuditoria
          valor={dados.correcao}
          rotulo="Com correções"
          detalhe="Precisam de conferência"
          tone={dados.correcao > 0 ? "warning" : "success"}
        />
        <IndicadorAuditoria
          valor={dados.semProfissionais}
          rotulo="Sem profissionais"
          detalhe="Exigem verificação"
          tone={dados.semProfissionais > 0 ? "warning" : "neutral"}
        />
      </div>

      {(dados.semProfissionais > 0 || dados.duplicadas > 0) && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-3 text-xs text-amber-800 dark:text-amber-200" role="status">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {dados.semProfissionais > 0
              ? `${dados.semProfissionais} registro(s) enviado(s) sem profissionais contabilizados. Confira o conteúdo e a situação setorial.`
              : ""}
            {dados.duplicadas > 0
              ? ` ${dados.duplicadas} identificador(es) repetido(s) na listagem; verifique a consulta.`
              : ""}
          </span>
        </p>
      )}

      <p className="flex items-start gap-2 border-t border-border/60 pt-3 text-[11px] leading-relaxed text-muted-foreground">
        <FileWarning className="mt-0.5 h-4 w-4 shrink-0" />
        Conferência baseada na listagem carregada e nos filtros atuais. Não substitui a validação individual e não altera as regras de aprovação.
      </p>
    </section>
  );
}
