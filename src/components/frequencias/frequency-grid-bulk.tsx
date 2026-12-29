/**
 * Peças compartilhadas das melhorias profissionais das grades de
 * frequência (efetivos e contratados): destaque da busca, barra de
 * preenchimento em lote, diálogo de cópia do mês anterior e atalho
 * para focar a busca. A gravação continua sendo a da página
 * (revisão do plano + checkpoint + autosave existentes).
 */
import { useEffect, useId, useState } from "react";
import { Copy, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { segmentosDestaque, type PlanoCopiaMesAnterior } from "@/lib/frequency-grid-bulk";

/** Texto com as ocorrências do termo de busca destacadas. */
export function TextoDestacado({ texto, termo }: { texto: string; termo?: string }) {
  const segmentos = segmentosDestaque(texto, termo ?? "");
  if (segmentos.length === 1 && !segmentos[0].destaque) return <>{texto}</>;
  return (
    <>
      {segmentos.map((segmento, indice) =>
        segmento.destaque ? (
          <mark
            key={indice}
            className="rounded-sm bg-amber-300/70 px-px text-inherit dark:bg-amber-400/40"
          >
            {segmento.texto}
          </mark>
        ) : (
          <span key={indice}>{segmento.texto}</span>
        ),
      )}
    </>
  );
}

/** Caixa de seleção da linha para o preenchimento em lote. */
export function SelecaoLinhaCheckbox({
  nome,
  selecionado,
  disabled,
  onToggle,
}: {
  nome: string;
  selecionado: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <input
      type="checkbox"
      className="h-5 w-5 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-40"
      checked={selecionado}
      disabled={disabled}
      onChange={onToggle}
      onClick={(event) => event.stopPropagation()}
      aria-label={`Selecionar ${nome} para preenchimento em lote`}
      title="Selecionar para preenchimento em lote"
    />
  );
}

/** Caixa de seleção do cabeçalho: marca/desmarca os visíveis editáveis. */
export function SelecaoVisiveisCheckbox({
  totalVisiveis,
  totalSelecionados,
  disabled,
  onToggleTodos,
}: {
  totalVisiveis: number;
  totalSelecionados: number;
  disabled?: boolean;
  onToggleTodos: (selecionar: boolean) => void;
}) {
  const todos = totalVisiveis > 0 && totalSelecionados >= totalVisiveis;
  return (
    <input
      type="checkbox"
      className="mr-1.5 h-5 w-5 shrink-0 cursor-pointer align-middle accent-primary disabled:cursor-not-allowed disabled:opacity-40"
      checked={todos}
      disabled={disabled || totalVisiveis === 0}
      ref={(el) => {
        if (el) el.indeterminate = !todos && totalSelecionados > 0;
      }}
      onChange={() => onToggleTodos(!todos)}
      aria-label="Selecionar todos os profissionais visíveis para preenchimento em lote"
      title="Selecionar todos os visíveis"
    />
  );
}

export type CampoLote = { key: string; label: string };

/**
 * Barra de preenchimento em lote e cópia do mês anterior. Fica visível
 * acima da grade; o lançamento em lote só aparece com seleção ativa.
 * `onAplicarLote`/`onCopiarMesAnterior` montam o plano na página e
 * abrem a conferência existente antes de gravar.
 */
export function FrequencyBulkBar({
  campos,
  totalSelecionados,
  totalVisiveis,
  podeEditar,
  motivoIndisponivel = null,
  copiando,
  rotuloMesAnterior,
  onSelecionarVisiveis,
  onLimparSelecao,
  onAplicarLote,
  onCopiarMesAnterior,
}: {
  campos: readonly CampoLote[];
  totalSelecionados: number;
  totalVisiveis: number;
  podeEditar: boolean;
  /**
   * Mês fechado / folha somente leitura / troca de contexto: a barra
   * continua visível, desabilitada, com o motivo — em vez de sumir e
   * deixar o usuário sem saber por que não dá para copiar/lançar.
   * Null mantém o comportamento anterior (oculta sem permissão).
   */
  motivoIndisponivel?: string | null;
  copiando: boolean;
  /** Ex.: "11/2026"; null quando não há competência anterior cadastrada. */
  rotuloMesAnterior: string | null;
  onSelecionarVisiveis: () => void;
  onLimparSelecao: () => void;
  onAplicarLote: (campo: string, valor: string) => void;
  onCopiarMesAnterior: () => void;
}) {
  const [campo, setCampo] = useState(campos[0]?.key ?? "");
  const [valor, setValor] = useState("");
  const valorValido = /^\d+([.,]\d+)?$/.test(valor.trim());
  const campoId = useId();
  const valorId = useId();
  const indisponivel = !podeEditar && !!motivoIndisponivel;

  if (!podeEditar && !motivoIndisponivel) return null;

  return (
    <section
      aria-label="Preenchimento em lote e cópia do mês anterior"
      className="flex w-full max-w-full flex-wrap items-center gap-2 overflow-visible rounded-lg border border-border/70 bg-muted/30 px-3 py-2"
    >
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-9 rounded-lg px-3 text-xs"
        onClick={onCopiarMesAnterior}
        disabled={indisponivel || copiando || !rotuloMesAnterior || totalVisiveis === 0}
        title={
          indisponivel
            ? motivoIndisponivel ?? undefined
            : rotuloMesAnterior
              ? `Copiar dias e horários de ${rotuloMesAnterior} para os profissionais visíveis, conferindo antes de gravar`
              : "Não há competência do mês anterior cadastrada"
        }
      >
        <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
        {copiando
          ? "Buscando mês anterior..."
          : rotuloMesAnterior
            ? `Copiar mês anterior (${rotuloMesAnterior})`
            : "Copiar mês anterior"}
      </Button>

      {indisponivel ? (
        <>
          <div className="flex flex-wrap items-center gap-2" aria-disabled="true">
            <span className="text-xs font-semibold text-muted-foreground">
              Lançamento em lote
            </span>
            <label className="sr-only" htmlFor={campoId}>Campo do lançamento em lote</label>
            <select
              id={campoId}
              className="h-9 rounded-lg border border-border bg-background px-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
              value={campo}
              disabled
              title={motivoIndisponivel ?? undefined}
              onChange={(event) => setCampo(event.target.value)}
            >
              {campos.map((opcao) => (
                <option key={opcao.key} value={opcao.key}>{opcao.label}</option>
              ))}
            </select>
            <label className="sr-only" htmlFor={valorId}>Valor do lançamento em lote</label>
            <input
              id={valorId}
              type="text"
              inputMode="decimal"
              className="h-9 w-20 rounded-lg border border-border bg-background px-2 text-right text-xs tabular-nums disabled:cursor-not-allowed disabled:opacity-50"
              placeholder="Valor"
              value={valor}
              disabled
              title={motivoIndisponivel ?? undefined}
              onChange={(event) => setValor(event.target.value)}
            />
            <Button
              type="button"
              size="sm"
              className="h-9 shrink-0 whitespace-nowrap rounded-lg px-3 text-xs"
              disabled
              title={motivoIndisponivel ?? undefined}
            >
              Conferir e lançar
            </Button>
          </div>
          <p className="w-full min-w-0 whitespace-normal break-words text-xs leading-relaxed text-muted-foreground" role="status">
            {motivoIndisponivel}
          </p>
        </>
      ) : totalSelecionados === 0 ? (
        <p className="text-xs text-muted-foreground">
          Marque profissionais na grade para lançar o mesmo dia, falta ou hora extra em lote.
          {totalVisiveis > 0 && (
            <>
              {" "}
              <button
                type="button"
                className="font-medium text-primary underline-offset-2 hover:underline"
                onClick={onSelecionarVisiveis}
              >
                Selecionar os {totalVisiveis} visíveis
              </button>
            </>
          )}
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold" role="status" aria-live="polite">
            {totalSelecionados} selecionado{totalSelecionados === 1 ? "" : "s"}
          </span>
          <label className="sr-only" htmlFor={campoId}>Campo do lançamento em lote</label>
          <select
            id={campoId}
            className="h-9 rounded-lg border border-border bg-background px-2 text-xs"
            value={campo}
            onChange={(event) => setCampo(event.target.value)}
          >
            {campos.map((opcao) => (
              <option key={opcao.key} value={opcao.key}>{opcao.label}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor={valorId}>Valor do lançamento em lote</label>
          <input
            id={valorId}
            type="text"
            inputMode="decimal"
            className="h-9 w-20 rounded-lg border border-border bg-background px-2 text-right text-xs tabular-nums"
            placeholder="Valor"
            value={valor}
            onChange={(event) => setValor(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && valorValido) onAplicarLote(campo, valor.trim());
            }}
          />
          <Button
            type="button"
            size="sm"
            className="h-9 shrink-0 whitespace-nowrap rounded-lg px-3 text-xs"
            disabled={!valorValido}
            onClick={() => onAplicarLote(campo, valor.trim())}
          >
            Conferir e lançar
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-9 rounded-lg px-2 text-xs"
            onClick={onLimparSelecao}
          >
            <X className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            Limpar seleção
          </Button>
        </div>
      )}
    </section>
  );
}

/**
 * Diálogo de escolha da cópia do mês anterior. A opção segura nunca
 * sobrescreve lançamento existente; sobrescrever exige o botão
 * explícito. Nos dois casos a página abre a conferência detalhada
 * (atual → novo) antes de gravar.
 */
export function CopyPreviousMonthDialog({
  plano,
  rotuloMesAnterior,
  camposCopiados,
  onCancel,
  onChoose,
}: {
  plano: PlanoCopiaMesAnterior | null;
  rotuloMesAnterior: string;
  camposCopiados: string;
  onCancel: () => void;
  onChoose: (modo: "seguro" | "completo") => void;
}) {
  const seguro = plano?.seguro.changes.length ?? 0;
  const completo = plano?.completo.changes.length ?? 0;
  const sobrescritas = completo - seguro;

  return (
    <Dialog open={!!plano} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Copiar mês anterior ({rotuloMesAnterior})</DialogTitle>
          <DialogDescription>
            Copia somente dias e horários ({camposCopiados}) dos profissionais visíveis na
            grade. Faltas, atestado, férias, licença e incentivo não são copiados.
          </DialogDescription>
        </DialogHeader>
        {plano && (
          <ul className="space-y-1.5 text-sm">
            <li>
              <strong>{plano.comOrigem}</strong> profissionais visíveis têm lançamento em{" "}
              {rotuloMesAnterior}
              {plano.semOrigem > 0 && <> · {plano.semOrigem} sem lançamento no mês anterior</>}.
            </li>
            <li>
              <strong>{seguro}</strong> campos serão preenchidos onde este mês ainda está zerado.
            </li>
            {plano.jaLancados > 0 && (
              <li>
                <strong>{plano.jaLancados}</strong> profissionais já têm lançamento neste mês
                ({sobrescritas} campos diferentes do mês anterior). Eles só mudam se você
                escolher sobrescrever.
              </li>
            )}
            {plano.comEdicaoPendente > 0 && (
              <li>
                {plano.comEdicaoPendente} com edição ainda não salva serão preservados nos
                dois modos.
              </li>
            )}
            {plano.bloqueados > 0 && (
              <li>{plano.bloqueados} bloqueados pela situação da folha não serão alterados.</li>
            )}
          </ul>
        )}
        <DialogFooter className="flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>
          {sobrescritas > 0 && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => onChoose("completo")}
            >
              Conferir sobrescrevendo os já lançados
            </Button>
          )}
          <Button type="button" disabled={seguro === 0} onClick={() => onChoose("seguro")}>
            {seguro > 0 ? "Conferir cópia nos zerados" : "Nada zerado para copiar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Ctrl+K (ou Cmd+K) foca a busca da grade; Esc dentro da busca limpa o
 * termo. Não interfere na digitação das células.
 */
export function useBuscaShortcut(inputId: string, onLimpar: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const input = document.getElementById(inputId) as HTMLInputElement | null;
      if (!input) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.focus();
        input.select();
      } else if (event.key === "Escape" && document.activeElement === input && input.value) {
        event.preventDefault();
        onLimpar();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [inputId, onLimpar]);
}

/** Dica visual do atalho da busca, ao lado do campo. */
export function BuscaShortcutHint() {
  return (
    <span
      className="pointer-events-none absolute right-9 top-1/2 hidden -translate-y-1/2 items-center gap-1 text-xs text-muted-foreground lg:inline-flex"
      aria-hidden="true"
    >
      <Search className="h-3 w-3" />
      Ctrl+K
    </span>
  );
}
