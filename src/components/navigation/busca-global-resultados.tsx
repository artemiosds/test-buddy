import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Briefcase,
  Building2,
  FileText,
  Loader2,
  Network,
  RotateCcw,
  SearchX,
  TriangleAlert,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { buscarRegistrosGlobais } from "@/lib/busca-global.functions";
import {
  agruparResultadosBusca,
  termoBuscaValido,
  ROTULO_TIPO_BUSCA,
  type TipoResultadoBusca,
} from "@/lib/busca-global";

const ICONE_TIPO: Record<TipoResultadoBusca, LucideIcon> = {
  profissional: UserRound,
  unidade: Building2,
  setor: Network,
  cargo: Briefcase,
  funcao: Briefcase,
  documento: FileText,
};

/**
 * Resultados de registros da busca do menu lateral.
 * A consulta só roda com 2+ caracteres, com pausa de digitação, e o servidor
 * já devolve somente o que o perfil pode ver (permissão + escopo + RLS).
 * Toque: cada resultado tem no mínimo 44px de altura.
 * Teclado: setas para baixo/cima movem entre os resultados; Enter abre.
 */
export function BuscaGlobalResultados({
  termo,
  onNavigate,
}: {
  termo: string;
  onNavigate: () => void;
}) {
  const [termoPausado, setTermoPausado] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setTermoPausado(termo.trim()), 300);
    return () => window.clearTimeout(id);
  }, [termo]);

  const valido = termoBuscaValido(termoPausado);
  const query = useQuery({
    queryKey: ["busca-global", termoPausado],
    enabled: valido,
    staleTime: 30_000,
    retry: false,
    queryFn: () => buscarRegistrosGlobais({ data: { termo: termoPausado } }),
  });

  if (!termoBuscaValido(termo)) return null;

  const grupos = agruparResultadosBusca(query.data?.resultados ?? []);
  const falhas = (query.data?.falhas ?? []) as TipoResultadoBusca[];
  const digitando = termo.trim() !== termoPausado;

  const moverFoco = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const itens = Array.from(
      containerRef.current?.querySelectorAll<HTMLElement>("[data-resultado-busca]") ?? [],
    );
    if (itens.length === 0) return;
    event.preventDefault();
    const atual = itens.indexOf(document.activeElement as HTMLElement);
    const proximo =
      event.key === "ArrowDown"
        ? itens[Math.min(atual + 1, itens.length - 1)]
        : itens[Math.max(atual - 1, 0)];
    (atual === -1 ? itens[0] : proximo)?.focus();
  };

  return (
    <div
      ref={containerRef}
      onKeyDown={moverFoco}
      className="mb-3 border-b border-border/60 pb-3"
      aria-label="Resultados da busca em registros"
    >
      <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Registros
      </p>
      <div aria-live="polite">
        {(digitando || query.isFetching) && grupos.length === 0 && (
          <p className="flex items-center gap-2 px-2 py-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Procurando…
          </p>
        )}
        {query.isError && (
          <div className="px-2 py-2 text-sm text-muted-foreground">
            <p className="flex items-center gap-2">
              <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              Não foi possível procurar agora.
            </p>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 font-medium text-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Tentar de novo
            </button>
          </div>
        )}
        {!query.isFetching && !query.isError && grupos.length === 0 && (
          <p className="flex items-center gap-2 px-2 py-2 text-sm text-muted-foreground">
            <SearchX className="h-4 w-4 shrink-0" aria-hidden="true" />
            Nenhum registro encontrado para “{termoPausado}”.
          </p>
        )}
      </div>
      {grupos.map((grupo) => (
        <div key={grupo.tipo} className="mt-1">
          <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/80">
            {grupo.rotulo}
          </p>
          {grupo.itens.map((item) => {
            const Icone = ICONE_TIPO[item.tipo];
            return (
              <Link
                key={`${item.tipo}-${item.id}`}
                to={item.to}
                params={item.params}
                search={item.search}
                onClick={onNavigate}
                data-resultado-busca=""
                className="sb-item flex min-h-11 items-center gap-2 rounded-md px-2.5 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icone className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate leading-tight">{item.titulo}</span>
                  {item.detalhe && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {item.detalhe}
                    </span>
                  )}
                </span>
              </Link>
            );
          })}
        </div>
      ))}
      {falhas.length > 0 && (
        <p className="px-2 pt-2 text-xs text-muted-foreground">
          Não foi possível procurar em:{" "}
          {falhas.map((tipo) => ROTULO_TIPO_BUSCA[tipo]).join(", ")}. Tente de novo em instantes.
        </p>
      )}
    </div>
  );
}
