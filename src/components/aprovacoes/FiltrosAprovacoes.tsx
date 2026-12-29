import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterBar } from "@/components/shared/FilterBar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import type { FreqRow } from "./tipos";
import { correspondeStatusAprovacao } from "@/lib/filtros-aprovacao";

export type FiltrosState = {
  q: string;
  unidade: string;
  tipo: string;
  status: string;
  de: string;
  ate: string;
  setor: string;
};

export const STATUS_OPCOES: { value: string; label: string }[] = [
  { value: "todas", label: "Todas" },
  { value: "pendentes", label: "Pendentes (enviada + em análise)" },
  { value: "reanalise", label: "Reenviadas — aguardando RH" },
  { value: "enviada", label: "Enviadas" },
  { value: "em_analise", label: "Em análise" },
  { value: "aprovada", label: "Aprovadas" },
  { value: "rejeitada", label: "Rejeitadas" },
  { value: "com_pendencias", label: "Com pendências" },
  { value: "correcoes", label: "Com correções (devolvidas + rejeitadas)" },
  { value: "rascunho", label: "Rascunhos" },
];

/** Filtros da competência selecionada. Contadores calculados dos dados reais. */
export function FiltrosAprovacoes({
  valores,
  onChange,
  onLimpar,
  rows,
  setores = [],
  totalRows = rows.length,
  visibleRows = rows.length,
  professionalSearchPending = false,
  carregando = false,
  reenvioHistoricoLoading = false,
  reenvioHistoricoError = false,
}: {
  valores: FiltrosState;
  onChange: (patch: Partial<FiltrosState>) => void;
  onLimpar: () => void;
  rows: FreqRow[];
  setores?: { id: string; nome: string }[];
  totalRows?: number;
  visibleRows?: number;
  professionalSearchPending?: boolean;
  carregando?: boolean;
  reenvioHistoricoLoading?: boolean;
  reenvioHistoricoError?: boolean;
}) {
  const unidades = Array.from(
    new Map(
      rows
        .map((r) => r.competencia_unidades?.unidades)
        .filter((u): u is { id: string; nome: string } => !!u)
        .map((u) => [u.id, u]),
    ).values(),
  ).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  const contaStatus = (value: string) => value === "reanalise"
    ? rows.filter((r) => !!r.reenvioEm).length
    : rows.filter((r) => correspondeStatusAprovacao(r.status, value)).length;
  const filtrosAtivos = [
    valores.q.trim().length > 0,
    valores.unidade !== "todas",
    valores.tipo !== "todos",
    valores.status !== "todas",
    valores.de.length > 0,
    valores.ate.length > 0,
    valores.setor !== "todos",
  ].filter(Boolean).length;

  return (
    <section aria-label="Refinar folhas da competência" className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <SlidersHorizontal className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Filtros da listagem</h2>
            <p className="text-xs text-muted-foreground">
              Combine unidade, setor, vínculo, situação e período para localizar a folha correta.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs font-medium tabular-nums text-muted-foreground" aria-live="polite">
            {carregando
              ? "Carregando folhas…"
              : `Exibindo ${visibleRows.toLocaleString("pt-BR")} de ${totalRows.toLocaleString("pt-BR")} folhas`}
          </span>
          {filtrosAtivos > 0 && (
            <span className="rounded-full border border-primary/20 bg-primary/[0.06] px-2.5 py-1 text-xs font-semibold text-primary">
              {filtrosAtivos} filtro{filtrosAtivos === 1 ? "" : "s"} ativo{filtrosAtivos === 1 ? "" : "s"}
            </span>
          )}
          {professionalSearchPending && (
            <span role="status" className="text-xs text-muted-foreground">Buscando profissionais…</span>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onLimpar}
          disabled={filtrosAtivos === 0}
          className="min-h-11 rounded-lg px-3 md:h-9 md:min-h-0"
        >
          <RotateCcw className="mr-1.5 h-4 w-4" />
          Limpar filtros{filtrosAtivos > 0 ? ` (${filtrosAtivos})` : ""}
        </Button>
      </div>

      <FilterBar className="mb-0 rounded-xl border border-border/60 bg-muted/[0.16] shadow-none">
        <FilterBar.Field label="Buscar unidade, setor ou profissional">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={valores.q}
              onChange={(e) => onChange({ q: e.target.value })}
              placeholder="Unidade, setor ou profissional (mín. 2 letras)…"
              className="h-11 rounded-xl md:h-10 pl-9"
              type="search"
              aria-label="Buscar por unidade, setor ou profissional"
            />
          </div>
        </FilterBar.Field>

        <FilterBar.Field label="Unidade">
          <Select value={valores.unidade} onValueChange={(v) => onChange({ unidade: v })}>
            <SelectTrigger className="h-11 rounded-xl md:h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas as unidades</SelectItem>
              {unidades.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterBar.Field>

        <FilterBar.Field label="Setor">
          <Select value={valores.setor} onValueChange={(v) => onChange({ setor: v })}>
            <SelectTrigger className="h-11 rounded-xl md:h-10" aria-label="Filtrar por setor">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os setores</SelectItem>
              {setores.map((setor) => (
                <SelectItem key={setor.id} value={setor.id}>{setor.nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterBar.Field>

        <FilterBar.Field label="Vínculo">
          <Select value={valores.tipo} onValueChange={(v) => onChange({ tipo: v })}>
            <SelectTrigger className="h-11 rounded-xl md:h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os vínculos</SelectItem>
              <SelectItem value="efetivos">Efetivos</SelectItem>
              <SelectItem value="contratados">Contratados</SelectItem>
            </SelectContent>
          </Select>
        </FilterBar.Field>

        <FilterBar.Field label="Situação">
          <Select value={valores.status} onValueChange={(v) => onChange({ status: v })}>
            <SelectTrigger className="h-11 rounded-xl md:h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPCOES.map((o) => (
                <SelectItem
                  key={o.value}
                  value={o.value}
                  disabled={o.value === "reanalise" && (reenvioHistoricoLoading || reenvioHistoricoError)}
                >
                  {o.label} ({o.value === "reanalise" && (reenvioHistoricoLoading || reenvioHistoricoError) ? "—" : contaStatus(o.value)})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterBar.Field>

        <FilterBar.Field label="Enviada a partir de">
          <Input
            type="date"
            value={valores.de}
            onChange={(e) => onChange({ de: e.target.value })}
            className="h-11 rounded-xl md:h-10"
          />
        </FilterBar.Field>

        <FilterBar.Field label="Enviada até">
          <Input
            type="date"
            value={valores.ate}
            onChange={(e) => onChange({ ate: e.target.value })}
            className="h-11 rounded-xl md:h-10"
          />
        </FilterBar.Field>
      </FilterBar>
    </section>
  );
}

export default FiltrosAprovacoes;
