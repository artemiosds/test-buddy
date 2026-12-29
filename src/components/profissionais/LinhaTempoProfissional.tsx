import { useMemo, useState } from "react";
import { Building2, CalendarOff, ClipboardList, History, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CategoriaLinhaTempo, ItemLinhaTempo } from "@/lib/linha-tempo-profissional";

/**
 * Linha do tempo unificada do profissional: situação atual (lotação/setor/
 * carga), eventos funcionais, afastamentos e folhas por competência.
 * Somente apresentação dos dados já carregados na ficha — sem CPF, sem
 * salário, respeitando a permissão/escopo de quem abriu a ficha.
 */

const ICONE: Record<CategoriaLinhaTempo, typeof History> = {
  atual: UserRound,
  lotacao: Building2,
  afastamento: CalendarOff,
  folha: ClipboardList,
};
const ROTULO: Record<CategoriaLinhaTempo, string> = {
  atual: "Atual",
  lotacao: "Lotação",
  afastamento: "Afastamento",
  folha: "Folha",
};
const FILTROS: Array<{ id: CategoriaLinhaTempo | "tudo"; label: string }> = [
  { id: "tudo", label: "Tudo" },
  { id: "lotacao", label: "Lotação e movimentações" },
  { id: "afastamento", label: "Afastamentos" },
  { id: "folha", label: "Folhas / competências" },
];

export function LinhaTempoProfissional({ itens }: { itens: ItemLinhaTempo[] }) {
  const [filtro, setFiltro] = useState<CategoriaLinhaTempo | "tudo">("tudo");
  const visiveis = useMemo(
    () => (filtro === "tudo" ? itens : itens.filter((i) => i.categoria === filtro || i.categoria === "atual")),
    [itens, filtro],
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar linha do tempo">
        {FILTROS.map((f) => (
          <Button
            key={f.id} type="button" size="sm"
            variant={filtro === f.id ? "secondary" : "ghost"}
            aria-pressed={filtro === f.id}
            onClick={() => setFiltro(f.id)}
          >
            {f.label}
          </Button>
        ))}
      </div>
      {!visiveis.length ? (
        <p role="status" className="rounded-lg bg-muted/40 px-3 py-4 text-center text-sm text-muted-foreground">
          Nenhum registro nesta categoria para este profissional.
        </p>
      ) : (
        <ol className="relative space-y-3 border-l border-border/70 pl-5">
          {visiveis.map((item) => {
            const Icone = ICONE[item.categoria];
            return (
              <li key={item.id} className="relative">
                <span
                  aria-hidden="true"
                  className="absolute -left-[31px] flex h-6 w-6 items-center justify-center rounded-full border border-border/70 bg-card text-primary"
                >
                  <Icone className="h-3.5 w-3.5" />
                </span>
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <strong className="font-semibold">{item.titulo}</strong>
                  <span className="text-xs tabular-nums text-muted-foreground">{item.rotuloData}</span>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {ROTULO[item.categoria]}
                  </span>
                </p>
                <p className="mt-0.5 text-xs leading-4 text-muted-foreground">{item.detalhe}</p>
              </li>
            );
          })}
        </ol>
      )}
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        A carga exibida é a atual do cadastro (o sistema não guarda retrato mensal de carga).
        Folhas repetidas no mesmo mês/unidade aparecem uma vez. Sem setor é situação normal.
      </p>
    </div>
  );
}
export default LinhaTempoProfissional;
