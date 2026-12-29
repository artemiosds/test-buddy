/**
 * Grade profissional (estilo ERP hospitalar) para as telas de Folha /
 * Piso. Este módulo trata SOMENTE da experiência de interface — não
 * altera server functions, cálculos, permissões nem regras de negócio.
 *
 * O consumidor mantém a mesma máquina de estado local (Record<pid, LinhaState>)
 * e continua chamando `salvar*`/`enviar*` como antes; a grade apenas oferece
 * células com digitação rápida, navegação estilo Excel, colagem em bloco,
 * congelamento de colunas, cabeçalho fixo, totais no rodapé, alertas por
 * situação funcional e barra de inconsistências.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useId,
  useRef,
  useState,
  type ReactNode,
  type KeyboardEvent as ReactKeyboardEvent,
  type ClipboardEvent as ReactClipboardEvent,
  type HTMLAttributes,
  type InputHTMLAttributes,
} from "react";
import { AlertTriangle, ClipboardList, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { resolverAtalhoGrade, type AcaoAtalhoGrade } from "@/lib/frequency-grid-bulk";
import {
  ALERTA_LABEL,
  derivarAlertas,
  derivarSituacao,
  type ProfConferencia,
} from "@/lib/situacao-funcional";

/* -----------------------------------------------------------------------
 * Contexto de teclado / colagem — registra células e move o foco.
 * ----------------------------------------------------------------------- */
type CellId = string;

type Ctx = {
  register: (rowId: string, colKey: string, el: HTMLInputElement | null) => void;
  focusCell: (rowId: string, colKey: string) => void;
  onCellKeyDown: (rowId: string, colKey: string, e: ReactKeyboardEvent<HTMLInputElement>) => void;
  onCellPaste: (rowId: string, colKey: string, e: ReactClipboardEvent<HTMLInputElement>) => void;
  setActiveRow: (rowId: string | null) => void;
  bindTbody: (el: HTMLTableSectionElement | null) => void;
};

const ErpCtx = createContext<Ctx | null>(null);
function useErp(): Ctx {
  const v = useContext(ErpCtx);
  if (!v) throw new Error("<ErpGridProvider> ausente.");
  return v;
}

export type ErpGridProviderProps = {
  /** ordem visual dos ids das linhas (para navegação vertical). */
  rowIds: string[];
  /** ordem visual das colunas editáveis (para navegação horizontal e paste). */
  colKeys: string[];
  /** aplicação de colagem em bloco. Recebe o rowId/colKey de origem e uma matriz
   *  linhas×colunas (TSV do clipboard). Ignora colunas readonly no consumidor. */
  onPaste: (rowId: string, colKey: string, matrix: string[][]) => void;
  /**
   * Atalhos de lançamento (Alt+D 30 dias, Alt+F +1 falta,
   * Ctrl+Enter copiar da linha acima). O consumidor aplica o valor
   * pela mesma fila de salvamento da digitação; sem esta prop os
   * atalhos ficam desligados e o navegador mantém os seus.
   */
  onQuickLaunch?: (rowId: string, colKey: string, acao: AcaoAtalhoGrade) => void;
  children: ReactNode;
};

export function ErpGridProvider({ rowIds, colKeys, onPaste, onQuickLaunch, children }: ErpGridProviderProps) {
  const cells = useRef(new Map<CellId, HTMLInputElement>());
  const rowIdsRef = useRef(rowIds);
  const colKeysRef = useRef(colKeys);
  const tbodyRef = useRef<HTMLTableSectionElement | null>(null);
  const onQuickLaunchRef = useRef(onQuickLaunch);
  onQuickLaunchRef.current = onQuickLaunch;

  useEffect(() => {
    rowIdsRef.current = rowIds;
  }, [rowIds]);
  useEffect(() => {
    colKeysRef.current = colKeys;
  }, [colKeys]);

  const register = useCallback((rowId: string, colKey: string, el: HTMLInputElement | null) => {
    const id = `${rowId}::${colKey}`;
    if (el) cells.current.set(id, el);
    else cells.current.delete(id);
  }, []);

  const focusCell = useCallback((rowId: string, colKey: string): boolean => {
    const el = cells.current.get(`${rowId}::${colKey}`);
    if (!el || !el.isConnected || el.disabled || el.readOnly) return false;

    el.focus();
    if (document.activeElement !== el) return false;
    try {
      el.select();
    } catch {
      /* noop */
    }
    el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    return true;
  }, []);

  const move = useCallback(
    (rowId: string, colKey: string, dr: number, dc: number): boolean => {
      const rs = rowIdsRef.current;
      const cs = colKeysRef.current;
      const r = rs.indexOf(rowId);
      const c = cs.indexOf(colKey);
      if (r < 0 || c < 0 || !rs.length || !cs.length) return false;

      let nr = r + dr;
      let nc = c + dc;
      const maxSteps = rs.length * cs.length;

      // Pula células ausentes, desabilitadas ou somente leitura sem alterar
      // a ordem visual dos lançamentos.
      for (let attempt = 0; attempt < maxSteps; attempt += 1) {
        if (nc >= cs.length) {
          nc = 0;
          nr += 1;
        }
        if (nc < 0) {
          nc = cs.length - 1;
          nr -= 1;
        }
        if (nr < 0 || nr >= rs.length) return false;

        if (focusCell(rs[nr], cs[nc])) return true;

        if (dc === 0) nr += dr;
        else nc += dc;
      }
      return false;
    },
    [focusCell],
  );

  const onCellKeyDown = useCallback(
    (rowId: string, colKey: string, e: ReactKeyboardEvent<HTMLInputElement>) => {
      // Atalhos de lançamento da grade (somente quando o consumidor os liga).
      const acao = onQuickLaunchRef.current ? resolverAtalhoGrade(e) : null;
      if (acao) {
        e.preventDefault();
        onQuickLaunchRef.current?.(rowId, colKey, acao);
        // Alt+D/Alt+F já lançaram: avança para a próxima linha, como o Enter.
        if (acao !== "copiar-acima") move(rowId, colKey, 1, 0);
        return;
      }
      // Mantém disponíveis os atalhos do navegador e do sistema operacional.
      if (e.altKey || e.metaKey || e.ctrlKey) return;

      if (e.key === "PageDown") {
        if (move(rowId, colKey, 10, 0)) e.preventDefault();
        return;
      }
      if (e.key === "PageUp") {
        if (move(rowId, colKey, -10, 0)) e.preventDefault();
        return;
      }

      if (e.key === "Enter") {
        if (move(rowId, colKey, 1, 0)) {
          e.preventDefault();
        } else {
          // Última célula editável: força o blur para confirmar o lançamento.
          e.preventDefault();
          e.currentTarget.blur();
        }
        return;
      }
      if (e.key === "Tab") {
        // Só intercepta quando existe outra célula editável; nos limites,
        // o comportamento nativo permite sair da grade e dispara o blur.
        if (move(rowId, colKey, 0, e.shiftKey ? -1 : 1)) e.preventDefault();
        return;
      }
      if (e.key === "ArrowUp") {
        if (move(rowId, colKey, -1, 0)) e.preventDefault();
        return;
      }
      if (e.key === "ArrowDown") {
        if (move(rowId, colKey, 1, 0)) e.preventDefault();
        return;
      }
      if (e.key === "ArrowRight") {
        const el = e.currentTarget;
        if (el.selectionStart === el.value.length && el.selectionEnd === el.value.length) {
          if (move(rowId, colKey, 0, 1)) e.preventDefault();
        }
        return;
      }
      if (e.key === "ArrowLeft") {
        const el = e.currentTarget;
        if (el.selectionStart === 0 && el.selectionEnd === 0) {
          if (move(rowId, colKey, 0, -1)) e.preventDefault();
        }
      }
    },
    [move],
  );

  const onCellPaste = useCallback(
    (rowId: string, colKey: string, e: ReactClipboardEvent<HTMLInputElement>) => {
      const text = e.clipboardData.getData("text");
      if (!text) return;
      // Uma única célula copiada: mantém o comportamento nativo do input.
      if (!text.includes("\t") && !text.includes("\n")) return;
      e.preventDefault();
      const lines = text.replace(/\r/g, "").split("\n");
      // Descarta a última linha se vier vazia (final com \n).
      while (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
      const matrix = lines.map((row) => row.split("\t"));
      onPaste(rowId, colKey, matrix);
    },
    [onPaste],
  );

  const setActiveRow = useCallback((rowId: string | null) => {
    const tb = tbodyRef.current;
    if (!tb) return;
    // Marca via atributo — evita re-render de todas as linhas.
    const prev = tb.querySelector<HTMLTableRowElement>('tr[data-active="true"]');
    if (prev && prev.dataset.rowId !== rowId) prev.removeAttribute("data-active");
    if (rowId) {
      const next = tb.querySelector<HTMLTableRowElement>(`tr[data-row-id="${cssEsc(rowId)}"]`);
      if (next) next.setAttribute("data-active", "true");
      tb.dataset.activeRow = rowId;
    } else {
      delete tb.dataset.activeRow;
    }
  }, []);

  const bindTbody = useCallback((el: HTMLTableSectionElement | null) => {
    tbodyRef.current = el;
  }, []);

  const value = useMemo<Ctx>(
    () => ({ register, focusCell, onCellKeyDown, onCellPaste, setActiveRow, bindTbody }),
    [register, focusCell, onCellKeyDown, onCellPaste, setActiveRow, bindTbody],
  );

  return <ErpCtx.Provider value={value}>{children}</ErpCtx.Provider>;
}

/** Escape mínimo para query selector CSS.escape (fallback antigo). */
function cssEsc(v: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") return CSS.escape(v);
  return v.replace(/["\\\n]/g, "\\$&");
}

/* -----------------------------------------------------------------------
 * NumberCell — input rápido para lançamentos.
 * ----------------------------------------------------------------------- */
export type NumberCellProps = {
  rowId: string;
  colKey: string;
  value: number | string;
  onChange: (v: number | string) => void | Promise<void>;
  /**
   * Atualização opcional do estado principal durante a digitação.
   * Não dispara persistência por si só; o consumidor controla debounce/flush.
   */
  onInput?: (v: number | string) => void;
  disabled?: boolean;
  /** Sugere o teclado virtual sem alterar type=text nem limitar colagem/valores textuais. */
  inputMode?: InputHTMLAttributes<HTMLInputElement>["inputMode"];
  min?: number;
  max?: number;
  step?: number;
  decimals?: number;
  /** Retorna mensagem se o valor estiver fora do esperado; não bloqueia edição. */
  validate?: (v: number | string) => string | null;
  className?: string;
  title?: string;
  /** Nome acessível do campo, preferencialmente incluindo o profissional. */
  ariaLabel?: string;
};

export function NumberCell({
  rowId,
  colKey,
  value,
  onChange,
  onInput,
  disabled,
  inputMode = "text",
  min = 0,
  max,
  step,
  decimals,
  validate,
  className,
  title,
  ariaLabel,
}: NumberCellProps) {
  const ctx = useErp();
  const ref = useRef<HTMLInputElement | null>(null);
  const focusedRef = useRef(false);
  const editedSinceFocusRef = useRef(false);
  const [local, setLocal] = useState<string>(
    value === null || value === undefined ? "" : String(value),
  );

  useEffect(() => {
    // Durante a edição, o texto local é a fonte de verdade. Um refetch,
    // realtime ou atualização do cache não pode substituir o que está sendo
    // digitado antes do commit da célula.
    if (focusedRef.current) return;
    setLocal(value === null || value === undefined ? "" : String(value));
  }, [value]);

  useEffect(() => {
    ctx.register(rowId, colKey, ref.current);
    return () => ctx.register(rowId, colKey, null);
  }, [ctx, rowId, colKey]);

  const invalid = validate ? validate(value) : null;
  const validationDescriptionId = useId();

  return (
    <>
      <input
        ref={ref}
        type="text"
        inputMode={inputMode}
        aria-label={ariaLabel}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? validationDescriptionId : undefined}
        className={cn("erp-cell-input min-h-9 w-full text-xs tabular-nums", className)}
        value={local}
        disabled={disabled}
        title={invalid ?? title}
        data-invalid={invalid ? "true" : undefined}
        onFocus={(e) => {
          focusedRef.current = true;
          editedSinceFocusRef.current = false;
          e.currentTarget.select();
          ctx.setActiveRow(rowId);
        }}
        onBlur={async () => {
          focusedRef.current = false;
          ctx.setActiveRow(null);

          if (editedSinceFocusRef.current) {
            editedSinceFocusRef.current = false;
            await onChange(local);
          } else {
            // Sem edição nesta passagem de foco, volta a acompanhar o valor externo.
            setLocal(value === null || value === undefined ? "" : String(value));
          }
        }}
        onChange={(e) => {
          const next = e.target.value;
          editedSinceFocusRef.current = true;
          setLocal(next);
          onInput?.(next);
        }}
        onKeyDown={(e) => ctx.onCellKeyDown(rowId, colKey, e)}
        onPaste={(e) => ctx.onCellPaste(rowId, colKey, e)}
      />
      {invalid && <span id={validationDescriptionId} className="sr-only">{invalid}</span>}
    </>
  );
}

function isNumericText(s: string): boolean {
  const t = s.trim();
  if (!t) return false;
  return /^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+([.,]\d+)?$/.test(t);
}

/** 
 * Função central de normalização para soma.
 * Converte valor bruto (inclusive textos como 'Férias') em número seguro para cálculos.
 */
export function normalizarParaSoma(valorBruto: any): number {
  if (valorBruto === null || valorBruto === undefined || valorBruto === "") return 0;
  if (typeof valorBruto === "number") return valorBruto;
  
  const texto = String(valorBruto).trim();
  const textosEspeciais = ['férias', 'falta', 'atestado', 'afastamento', 'licença', 'folga', 'ferias', 'licenca'];
  
  if (textosEspeciais.includes(texto.toLowerCase())) return 0;
  
  const t = texto.replace(/\./g, "").replace(",", ".");
  const n = parseFloat(t);
  return isNaN(n) ? 0 : n;
}

/** Alias para compatibilidade legada */
export function safeParseFloat(v: any): number {
  return normalizarParaSoma(v);
}

function parseNum(s: string): number {
  return normalizarParaSoma(s);
}

function fmtNum(n: number, decimals?: number): string {
  const safe = Number.isFinite(n) ? n : 0;
  // Se o número for inteiro, não força casas decimais.
  if (Number.isInteger(safe)) return String(safe);
  
  // Para decimais, formatamos removendo zeros à direita desnecessários.
  // Ex: 1.50 vira "1,5"
  return safe.toLocaleString("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals ?? 2,
  });
}


/* -----------------------------------------------------------------------
 * TextCell — observação em uma linha, sem borda pesada.
 * ----------------------------------------------------------------------- */
export function TextCell({
  rowId,
  value,
  onChange,
  disabled,
  placeholder,
  ariaLabel,
}: {
  rowId: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const ctx = useErp();
  return (
    <input
      type="text"
      aria-label={ariaLabel}
      className="erp-cell-textarea min-h-9 w-full text-xs leading-5"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onFocus={() => ctx.setActiveRow(rowId)}
      onBlur={() => ctx.setActiveRow(null)}
      disabled={disabled}
      placeholder={placeholder}
    />
  );
}

/* -----------------------------------------------------------------------
 * ErpTbody — encapsula o bind do <tbody> no contexto para permitir
 * o destaque da linha em edição via atributo `data-active-row`.
 * ----------------------------------------------------------------------- */
export function ErpTbody(props: HTMLAttributes<HTMLTableSectionElement>) {
  const ctx = useErp();
  return <tbody ref={ctx.bindTbody} {...props} />;
}

/* -----------------------------------------------------------------------
 * Helpers de colunas congeladas — calculam `left` acumulado
 * ----------------------------------------------------------------------- */
export type FrozenCol = { key: string; label: string; width: number };

export function frozenLeftMap(cols: FrozenCol[]): Record<string, number> {
  const out: Record<string, number> = {};
  let acc = 0;
  for (const c of cols) {
    out[c.key] = acc;
    acc += c.width;
  }
  return out;
}

/* -----------------------------------------------------------------------
 * KpiFolhaBar — painel superior de indicadores da competência.
 * ----------------------------------------------------------------------- */
export type KpiTotais = {
  total: number;
  ativos: number;
  ferias: number;
  licenca: number;
  afastados: number;
  pendencias: number;
  naoElegiveis: number;
  totalHE50: number;
  totalHE100: number;
  totalPlantoes: number;
  totalFaltas: number;
};

export function KpiFolhaBar({ k, className, atualizando = false }: { k: KpiTotais; className?: string; atualizando?: boolean }) {
  const nf = new Intl.NumberFormat("pt-BR");
  const item = (label: string, value: number, tone?: "ok" | "info" | "warn" | "danger") => (
    <div className="erp-kpi" data-tone={tone}>
      <span className="erp-kpi-label" style={{ fontSize: 12 }}>{label}</span>
      {/* Na troca de contexto, zero ainda não confirmado vira "—":
          nunca um 0 transitório como se fosse o total do novo contexto. */}
      <span className="erp-kpi-value">{atualizando && value === 0 ? "—" : nf.format(value)}</span>
    </div>
  );

  return (
    <div className={cn("erp-kpi-bar", className)} role="group" aria-label="Indicadores operacionais da folha" aria-busy={atualizando || undefined}>
      <div className="erp-kpi-group" role="group" aria-label="Situação funcional">
        <h3 className="erp-kpi-group-title">Situação funcional</h3>
        <div className="erp-kpi-group-items">
          {item("Total", k.total)}
          {item("Ativos", k.ativos, "ok")}
          {item("Férias", k.ferias, "info")}
          {item("Licença", k.licenca, "warn")}
          {item("Afastados", k.afastados, "warn")}
          {item("Pendências", k.pendencias, "warn")}
          {item("Não elegíveis (Piso)", k.naoElegiveis, "danger")}
        </div>
      </div>
      <div className="erp-kpi-group" role="group" aria-label="Lançamentos da folha">
        <h3 className="erp-kpi-group-title">Lançamentos da folha</h3>
        <div className="erp-kpi-group-items">
          {item("HE 50%", k.totalHE50, "info")}
          {item("HE 100%", k.totalHE100, "info")}
          {item("Plantões", k.totalPlantoes, "info")}
          {item("Faltas", k.totalFaltas, "danger")}
        </div>
      </div>
    </div>
  );
}
/* -----------------------------------------------------------------------
 * InconsistenciasPanel — botão + drawer com profissionais em alerta.
 * ----------------------------------------------------------------------- */
export function InconsistenciasPanel({
  rows,
  onGoto,
}: {
  rows: ProfConferencia[];
  onGoto?: (rowId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const itens = useMemo(
    () =>
      rows
        .map((p) => ({ p, alertas: derivarAlertas(p) }))
        .filter((x) => x.alertas.length > 0)
        .sort((a, b) => b.alertas.length - a.alertas.length),
    [rows],
  );
  const quantidade = `${itens.length} ${itens.length === 1 ? "profissional" : "profissionais"}`;

  return (
    <>
      <div className="frequency-inconsistencies" role="group" aria-label="Conferência de inconsistências cadastrais">
        <div className="frequency-inconsistencies-copy">
          <span className="frequency-section-eyebrow">Conferência cadastral</span>
          <p className="frequency-section-description">
            {itens.length === 0
              ? "Nenhum profissional com alerta cadastral identificado nesta folha."
              : `${quantidade} com alertas cadastrais nesta folha.`}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="frequency-inconsistency-trigger h-10 gap-2 px-3"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-label={`Abrir lista de inconsistências: ${quantidade}`}
          title="Consultar inconsistências cadastrais desta folha"
        >
          <AlertTriangle className="h-4 w-4 text-warning" />
          Ver profissionais
          <span
            aria-hidden="true"
            className={cn(
              "ml-1 rounded-full px-2 text-xs font-semibold tabular-nums",
              itens.length === 0
                ? "bg-success-soft text-success-soft-foreground"
                : "bg-warning-soft text-warning-soft-foreground",
            )}
          >
            {itens.length}
          </span>
        </Button>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-[min(92vw,420px)] sm:max-w-[440px]">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-primary" />
              Inconsistências cadastrais
            </SheetTitle>
            <SheetDescription>
              {itens.length === 0
                ? "A conferência atual não identificou profissionais com alertas cadastrais."
                : "Cada item mostra o profissional e os alertas encontrados. Selecione um profissional para localizar sua linha na grade."}
              {" "}Estes avisos não bloqueiam os lançamentos.
            </SheetDescription>
          </SheetHeader>
          <div
            className="mt-4 space-y-2 overflow-auto pr-1"
            style={{ maxHeight: "calc(100vh - 180px)" }}
          >
            {itens.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Nenhuma inconsistência encontrada nas linhas conferidas.
              </p>
            )}
            {itens.map(({ p, alertas }) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onGoto?.(p.id);
                }}
                className="w-full text-left rounded-md border border-border bg-card px-3 py-2 hover:bg-muted/40 transition"
                aria-label={`Localizar ${p.nome ?? "profissional"} na grade. ${alertas.length} alertas cadastrais.`}
              >
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium text-sm truncate">{p.nome ?? "—"}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{p.matricula ?? ""}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {alertas.map((a) => (
                    <span
                      key={a}
                      className="rounded-full bg-warning-soft text-warning-soft-foreground px-2 py-0.5 text-xs font-semibold uppercase tracking-wide"
                    >
                      {ALERTA_LABEL[a]}
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
/* -----------------------------------------------------------------------
 * Utilitário para calcular os totais da barra de KPIs a partir do
 * estado local `linhas` já usado pelas páginas da folha. Aceita nomes
 * de campos diferentes entre Efetivos e Contratados.
 * ----------------------------------------------------------------------- */
export function calcularTotais<T extends Record<string, unknown>>(
  entries: T[],
  map: { he50: keyof T; he100: keyof T; plantoes: keyof T; faltas: keyof T },
) {
  let he50 = 0,
    he100 = 0,
    plantoes = 0,
    faltas = 0;
  for (const l of entries) {
    he50 += num(l[map.he50]);
    he100 += num(l[map.he100]);
    plantoes += num(l[map.plantoes]);
    faltas += num(l[map.faltas]);
  }
  return { he50, he100, plantoes, faltas };
}
function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/* Re-exporta derivarSituacao para uso no consumidor. */
export { derivarSituacao };
