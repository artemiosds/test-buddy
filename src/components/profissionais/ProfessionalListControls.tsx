import type { ReactNode } from "react";
import { Search, List as ListIcon, LayoutGrid } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FilterBar } from "@/components/shared/FilterBar";
import { MultiSelect } from "@/components/shared/MultiSelect";
import { UnidadeFilter } from "@/components/piso/UnidadeFilter";
import { statusOptions } from "@/lib/status";
import {
  CATEGORIAS_PISO,
  CATEGORIA_LABEL,
  type CategoriaPiso,
} from "@/lib/piso-categorias";
import { CATEGORIAS } from "@/lib/cargo-categorias";

export type ProfessionalSortKey =
  | "nome_asc"
  | "nome_desc"
  | "matricula_asc"
  | "matricula_desc"
  | "unidade_asc"
  | "admissao_desc"
  | "admissao_asc";

export type ProfessionalViewMode = "tabela" | "cards";

export const PROFESSIONAL_SORT_OPTIONS: Array<{
  value: ProfessionalSortKey;
  label: string;
}> = [
  { value: "nome_asc", label: "Nome (A-Z)" },
  { value: "nome_desc", label: "Nome (Z-A)" },
  { value: "matricula_asc", label: "Matrícula (crescente)" },
  { value: "matricula_desc", label: "Matrícula (decrescente)" },
  { value: "unidade_asc", label: "Unidade (A-Z)" },
  { value: "admissao_desc", label: "Admissão (mais recente)" },
  { value: "admissao_asc", label: "Admissão (mais antiga)" },
];

const QUICK_STATUS_OPTIONS = [
  { value: "ativo", label: "Ativos" },
  { value: "ferias", label: "Férias" },
  { value: "licenca", label: "Licenças" },
  { value: "afastado", label: "Afastados" },
  { value: "desligado", label: "Desligados" },
] as const;

type FilterOption = { id: string; nome: string };

export function countProfessionalActiveFilters(filters: {
  nome: string;
  cpf: string;
  matricula: string;
  unidades: readonly string[];
  vinculos: readonly string[];
  status: readonly string[];
  cargos: readonly string[];
  funcoes: readonly string[];
  setores: readonly string[];
  categoriasPiso: readonly string[];
  categoriasConsolidadas: readonly string[];
  gestor: "todos" | "sim" | "nao";
}) {
  return (
    Number(filters.nome.trim().length > 0) +
    Number(filters.cpf.trim().length > 0) +
    Number(filters.matricula.trim().length > 0) +
    filters.unidades.length +
    filters.vinculos.length +
    filters.status.length +
    filters.cargos.length +
    filters.funcoes.length +
    filters.setores.length +
    filters.categoriasPiso.length +
    filters.categoriasConsolidadas.length +
    Number(filters.gestor !== "todos")
  );
}

export function ProfessionalsListToolbar({
  search,
  onSearchChange,
  sortBy,
  onSortChange,
  viewMode,
  onViewModeChange,
  status,
  onStatusChange,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  sortBy: ProfessionalSortKey;
  onSortChange: (value: ProfessionalSortKey) => void;
  viewMode: ProfessionalViewMode;
  onViewModeChange: (value: ProfessionalViewMode) => void;
  status: string[];
  onStatusChange: (value: string[]) => void;
}) {
  return (
    <>
      <section
        aria-label="Pesquisa, ordenação e visualização de profissionais"
        className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border/70 bg-card p-3 shadow-sm sm:p-4 lg:flex-row lg:items-center"
      >
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label="Pesquisar profissionais por nome, CPF ou matrícula"
            className="h-11 rounded-xl md:h-10 pl-9"
            placeholder="Pesquisar por nome, CPF ou matrícula..."
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:flex sm:shrink-0">
          <Select value={sortBy} onValueChange={(value) => onSortChange(value as ProfessionalSortKey)}>
            <SelectTrigger aria-label="Ordenar profissionais" className="h-11 min-w-0 md:h-10 w-full rounded-xl sm:w-[220px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PROFESSIONAL_SORT_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div
            role="group"
            aria-label="Modo de visualização"
            className="inline-flex shrink-0 items-center rounded-xl border border-border bg-muted/40 p-1"
          >
            <Button
              type="button"
              size="icon"
              variant={viewMode === "tabela" ? "secondary" : "ghost"}
              onClick={() => onViewModeChange("tabela")}
              aria-label="Visualizar em tabela"
              aria-pressed={viewMode === "tabela"}
            >
              <ListIcon className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant={viewMode === "cards" ? "secondary" : "ghost"}
              onClick={() => onViewModeChange("cards")}
              aria-label="Visualizar em cards"
              aria-pressed={viewMode === "cards"}
            >
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </section>

      <section
        aria-label="Atalhos de situação funcional"
        className="rounded-2xl border border-border/70 bg-card p-3 shadow-sm sm:p-4"
      >
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-foreground">Acesso rápido por situação</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Aplique uma situação comum sem abrir os filtros detalhados.
          </p>
        </div>
        <div role="group" aria-label="Filtrar por situação funcional" className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={status.length === 0 ? "secondary" : "outline"}
            aria-pressed={status.length === 0}
            onClick={() => onStatusChange([])}
          >
            Todas as situações
          </Button>
          {QUICK_STATUS_OPTIONS.map((option) => {
            const selected = status.length === 1 && status[0] === option.value;
            return (
              <Button
                key={option.value}
                type="button"
                size="sm"
                variant={selected ? "secondary" : "outline"}
                aria-pressed={selected}
                onClick={() => onStatusChange([option.value])}
              >
                {option.label}
              </Button>
            );
          })}
        </div>
      </section>
    </>
  );
}

export function ProfessionalsAdvancedFilterFields({
  nome,
  onNomeChange,
  cpf,
  onCpfChange,
  matricula,
  onMatriculaChange,
  unidades,
  onUnidadeChange,
  vinculos,
  onVinculoChange,
  vinculosOptions,
  status,
  onStatusChange,
  cargos,
  onCargoChange,
  cargosOptions,
  funcoes,
  onFuncaoChange,
  funcoesOptions,
  categoriasPiso,
  onCategoriasPisoChange,
  categoriasConsolidadas,
  onCategoriasConsolidadasChange,
  setores,
  onSetorChange,
  setoresOptions,
  gestor,
  onGestorChange,
}: {
  nome: string;
  onNomeChange: (value: string) => void;
  cpf: string;
  onCpfChange: (value: string) => void;
  matricula: string;
  onMatriculaChange: (value: string) => void;
  unidades: string[];
  onUnidadeChange: (value: string[]) => void;
  vinculos: string[];
  onVinculoChange: (value: string[]) => void;
  vinculosOptions: FilterOption[] | undefined;
  status: string[];
  onStatusChange: (value: string[]) => void;
  cargos: string[];
  onCargoChange: (value: string[]) => void;
  cargosOptions: FilterOption[] | undefined;
  funcoes: string[];
  onFuncaoChange: (value: string[]) => void;
  funcoesOptions: FilterOption[] | undefined;
  categoriasPiso: CategoriaPiso[];
  onCategoriasPisoChange: (value: CategoriaPiso[]) => void;
  categoriasConsolidadas: string[];
  onCategoriasConsolidadasChange: (value: string[]) => void;
  setores: string[];
  onSetorChange: (value: string[]) => void;
  setoresOptions: FilterOption[];
  gestor: "todos" | "sim" | "nao";
  onGestorChange: (value: "todos" | "sim" | "nao") => void;
}) {
  return (
    <>
      <FilterBar.Field label="Nome">
        <Input value={nome} onChange={(event) => onNomeChange(event.target.value)} placeholder="Contém..." />
      </FilterBar.Field>
      <FilterBar.Field label="CPF">
        <Input value={cpf} onChange={(event) => onCpfChange(event.target.value)} placeholder="Somente dígitos" />
      </FilterBar.Field>
      <FilterBar.Field label="Matrícula">
        <Input value={matricula} onChange={(event) => onMatriculaChange(event.target.value)} placeholder="Contém..." />
      </FilterBar.Field>
      <FilterBar.Field label="Unidade">
        <UnidadeFilter
          value={unidades[0] || "all"}
          onChange={(value) => onUnidadeChange(value === "all" ? [] : [value])}
          placeholder="Todas"
        />
      </FilterBar.Field>
      <FilterBar.Field label="Vínculo">
        <MultiSelect
          value={vinculos}
          onChange={onVinculoChange}
          placeholder="Todos"
          searchPlaceholder="Buscar vínculo..."
          options={(vinculosOptions ?? []).map((item) => ({ value: item.id, label: item.nome }))}
        />
      </FilterBar.Field>
      <FilterBar.Field label="Status">
        <MultiSelect
          value={status}
          onChange={onStatusChange}
          placeholder="Todos"
          searchPlaceholder="Buscar status..."
          options={statusOptions("profissional").map((item) => ({
            value: item.value,
            label: item.label,
          }))}
        />
      </FilterBar.Field>
      <FilterBar.Field label="Cargo">
        <MultiSelect
          value={cargos}
          onChange={onCargoChange}
          placeholder="Todos"
          searchPlaceholder="Buscar cargo..."
          options={(cargosOptions ?? []).map((item) => ({ value: item.id, label: item.nome }))}
        />
      </FilterBar.Field>
      <FilterBar.Field label="Função">
        <MultiSelect
          value={funcoes}
          onChange={onFuncaoChange}
          placeholder="Todas"
          searchPlaceholder="Buscar função..."
          options={(funcoesOptions ?? []).map((item) => ({ value: item.id, label: item.nome }))}
        />
      </FilterBar.Field>
      <FilterBar.Field label="Categoria Piso">
        <MultiSelect
          value={categoriasPiso}
          onChange={(value) => onCategoriasPisoChange(value as CategoriaPiso[])}
          placeholder="Todas"
          searchPlaceholder="Buscar categoria..."
          options={CATEGORIAS_PISO.map((item) => ({
            value: item,
            label: CATEGORIA_LABEL[item],
          }))}
        />
      </FilterBar.Field>
      <FilterBar.Field label="Categoria Consolidada">
        <MultiSelect
          value={categoriasConsolidadas}
          onChange={onCategoriasConsolidadasChange}
          placeholder="Todas"
          searchPlaceholder="Buscar categoria consolidada..."
          options={[...CATEGORIAS]
            .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
            .map((item) => ({
              value: item.slug,
              label: item.grupo === "medico" ? `Médico — ${item.nome}` : item.nome,
            }))}
        />
      </FilterBar.Field>
      <FilterBar.Field label="Setor">
        <MultiSelect
          value={setores}
          onChange={onSetorChange}
          placeholder={unidades.length === 0 ? "Todos" : "Todos da(s) unidade(s)"}
          searchPlaceholder="Buscar setor..."
          emptyText="Nenhum setor para a seleção"
          options={setoresOptions.map((item) => ({ value: item.id, label: item.nome }))}
        />
      </FilterBar.Field>
      <FilterBar.Field label="Gestor">
        <Select value={gestor} onValueChange={(value) => onGestorChange(value as typeof gestor)}>
          <SelectTrigger aria-label="Filtrar por gestor">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos</SelectItem>
            <SelectItem value="sim">Sim</SelectItem>
            <SelectItem value="nao">Não</SelectItem>
          </SelectContent>
        </Select>
      </FilterBar.Field>
    </>
  );
}

export function ProfessionalsAdvancedFilters({
  filtersCount,
  onClear,
  children,
}: {
  filtersCount: number;
  onClear: () => void;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Filtros avançados</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Combine identificação, vínculo, lotação e categoria funcional.
          </p>
        </div>
      </div>
      <FilterBar
        className="mb-0"
        actions={
          <div className="flex w-full flex-wrap items-center justify-between gap-2 xl:w-auto xl:justify-end">
            <span
              role="status"
              aria-live="polite"
              className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
            >
              {filtersCount === 0
                ? "Nenhum filtro ativo"
                : filtersCount === 1
                  ? "1 filtro ativo"
                  : `${filtersCount} filtros ativos`}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClear}
              disabled={filtersCount === 0}
              className="whitespace-nowrap"
            >
              Limpar filtros
            </Button>
          </div>
        }
      >
        {children}
      </FilterBar>
    </div>
  );
}
