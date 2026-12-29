import { useState } from "react";
import { GitCompareArrows } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  formatarValorComparativo,
  formatarVariacaoPct,
  type LinhaComparada,
} from "@/lib/comparativo-relatorios";

/**
 * Botão padrão "Comparar com mês anterior" dos relatórios (decisão do
 * Artemio, 28/12/2026). Liga/desliga o comparativo dentro do próprio
 * relatório; não muda filtro, permissão nem escopo.
 */
export function BotaoCompararMesAnterior({
  ativo,
  onToggle,
  disabled,
}: {
  ativo: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant={ativo ? "default" : "outline"}
      size="sm"
      aria-pressed={ativo}
      disabled={disabled}
      onClick={onToggle}
    >
      <GitCompareArrows className="mr-1.5 h-4 w-4" aria-hidden="true" />
      Comparar com mês anterior
    </Button>
  );
}

export type ListaComparativo = {
  titulo: string;
  /** Rótulos já prontos (nome + detalhe), sem CPF nem dado salarial. */
  itens: string[];
  vazio?: string;
};

/**
 * Painel do comparativo: tabela atual / anterior / diferença / variação %
 * e listas expansíveis de quem entrou, saiu ou mudou. Mês anterior ausente
 * é declarado ("sem base"), nunca tratado como zero.
 */
export function PainelComparativoMesAnterior({
  titulo,
  rotuloAtual,
  rotuloAnterior,
  linhas,
  listas,
  aviso,
  loading,
  error,
  onRetry,
}: {
  titulo?: string;
  rotuloAtual: string;
  rotuloAnterior: string;
  linhas: LinhaComparada[];
  listas?: ListaComparativo[];
  /** Ex.: "Mês anterior sem folha nesta unidade — comparação sem base." */
  aviso?: string | null;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <section
      aria-label={titulo ?? "Comparativo com o mês anterior"}
      className="rounded-lg border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">
          {titulo ?? "Comparativo com o mês anterior"}
        </h3>
        <p className="text-xs text-muted-foreground">
          {rotuloAtual} × {rotuloAnterior}
        </p>
      </div>

      {loading ? (
        <p className="mt-3 text-sm text-muted-foreground">Carregando o mês anterior…</p>
      ) : error ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-sm text-destructive">
            Não foi possível carregar o mês anterior. O relatório atual não foi alterado.
          </p>
          {onRetry ? (
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              Tentar novamente
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          {aviso ? <p className="mt-2 text-xs text-muted-foreground">{aviso}</p> : null}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Indicador</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">{rotuloAtual}</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">{rotuloAnterior}</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Diferença</th>
                  <th scope="col" className="py-2 text-right font-medium">Variação</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.rotulo} className="border-b border-border/60 last:border-0">
                    <th scope="row" className="py-2 pr-3 text-left font-medium text-foreground">
                      {l.rotulo}
                    </th>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {formatarValorComparativo(l.atual, l.formato)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">
                      {l.anterior === null ? "sem base" : formatarValorComparativo(l.anterior, l.formato)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {l.diferenca === null
                        ? "—"
                        : `${l.diferenca > 0 ? "+" : l.diferenca < 0 ? "−" : ""}${formatarValorComparativo(Math.abs(l.diferenca), l.formato)}`}
                    </td>
                    <td className="py-2 text-right tabular-nums">{formatarVariacaoPct(l.variacaoPct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {listas && listas.length > 0 ? (
            <div className="mt-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={aberto}
                onClick={() => setAberto((v) => !v)}
              >
                {aberto ? "Ocultar listas" : "Ver quem entrou, saiu ou mudou"}
                {" ("}
                {listas.map((l) => `${l.titulo.toLowerCase()} ${l.itens.length}`).join(" · ")}
                {")"}
              </Button>
              {aberto ? (
                <div className="mt-2 grid gap-4 md:grid-cols-3">
                  {listas.map((lista) => (
                    <div key={lista.titulo}>
                      <h4 className="text-xs font-semibold text-foreground">
                        {lista.titulo} ({lista.itens.length})
                      </h4>
                      {lista.itens.length === 0 ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {lista.vazio ?? "Nenhum registro."}
                        </p>
                      ) : (
                        <ul className="mt-1 max-h-56 space-y-1 overflow-y-auto pr-1">
                          {lista.itens.map((item, i) => (
                            <li key={`${lista.titulo}-${i}`} className="text-xs text-foreground">
                              {item}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
