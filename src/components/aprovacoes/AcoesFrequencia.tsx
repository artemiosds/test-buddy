import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { OfflineButton } from "@/components/shared/OfflineButton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  CheckCircle2,
  ClipboardList,
  Eye,
  History,
  ListChecks,
  MoreVertical,
  RotateCcw,
  ScanSearch,
  Upload,
  XCircle,
} from "lucide-react";
import type { AcoesHandlers, FreqRow } from "./tipos";

/** Ações de uma frequência: "Abrir" + menu "Mais ações" + decisões conforme permissão. */
export function AcoesFrequencia({ r, h }: { r: FreqRow; h: AcoesHandlers }) {
  const cu = r.competencia_unidades;
  const pendente = r.status === "enviada" || r.status === "em_analise";

  return (
    <div role="group" aria-label="Ações da frequência" className="flex flex-wrap items-center justify-end gap-2">
      {r.tipo === "contratados" ? (
        <Button asChild size="sm" variant="outline" className="h-9 rounded-lg">
          <Link
            to="/frequencia/contratados"
            search={{
              competenciaId: cu?.competencia_id ?? undefined,
              unidadeId: cu?.unidade_id ?? undefined,
              setorId: r.setor_id ?? undefined,
            }}
          >
            <Eye className="mr-1 h-4 w-4" /> Abrir
          </Link>
        </Button>
      ) : (
        <Button asChild size="sm" variant="outline" className="h-9 rounded-lg">
          <Link
            to="/frequencia/efetivos"
            search={{
              competenciaId: cu?.competencia_id ?? undefined,
              unidadeId: cu?.unidade_id ?? undefined,
              setorId: r.setor_id ?? undefined,
            }}
          >
            <Eye className="mr-1 h-4 w-4" /> Abrir
          </Link>
        </Button>
      )}

      {pendente && h.canAnalisar && r.status === "enviada" && (
        <OfflineButton
          size="sm"
          variant="outline"
          className="h-9 rounded-lg"
          onClick={() => h.onAcao(r.id, "em_analise", r.grupo_ids)}
          requireOnline
        >
          <ScanSearch className="mr-1 h-4 w-4" />
          Analisar
        </OfflineButton>
      )}
      {pendente && h.canAprovar && (
        <OfflineButton
          size="sm"
          className="h-9 rounded-lg"
          onClick={() => h.onAcao(r.id, "aprovar", r.grupo_ids)}
          requireOnline
        >
          <CheckCircle2 className="mr-1 h-4 w-4" />
          Aprovar
        </OfflineButton>
      )}
      {pendente && h.canRejeitar && (
        <>
          <OfflineButton
            size="sm"
            variant="outline"
            className="h-9 rounded-lg"
            onClick={() => h.onAcao(r.id, "retornar", r.grupo_ids)}
            requireOnline
          >
            <ClipboardList className="mr-1 h-4 w-4" />
            Retornar
          </OfflineButton>
          <OfflineButton
            size="sm"
            variant="destructive"
            className="h-9 rounded-lg"
            onClick={() => h.onAcao(r.id, "rejeitar", r.grupo_ids)}
            requireOnline
          >
            <XCircle className="mr-1 h-4 w-4" />
            Rejeitar
          </OfflineButton>
        </>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon"
            variant="ghost"
            className="h-9 w-9 rounded-lg"
            title="Mais ações da folha"
            aria-label="Mais ações da folha"
          >
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52 rounded-xl p-1">
          <DropdownMenuItem className="cursor-pointer rounded-lg py-2" onSelect={() => h.onAnexos(r)}>
            <Upload className="mr-2 h-4 w-4" />
            Anexos
          </DropdownMenuItem>
          <DropdownMenuItem className="cursor-pointer rounded-lg py-2" onSelect={() => h.onTrilha(r)}>
            <History className="mr-2 h-4 w-4" />
            Trilha de auditoria
          </DropdownMenuItem>
          {(h.canAprovar || h.canRejeitar) && (
            <DropdownMenuItem className="cursor-pointer rounded-lg py-2" onSelect={() => h.onLinhas(r)}>
              <ListChecks className="mr-2 h-4 w-4" />
              Analisar linhas
            </DropdownMenuItem>
          )}
          {h.canReabrir && r.status === "aprovada" && h.onReabrir && (
            <DropdownMenuItem className="cursor-pointer rounded-lg py-2" onSelect={() => h.onReabrir?.(r)}>
              <RotateCcw className="mr-2 h-4 w-4" />
              Reabrir para retificação
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export default AcoesFrequencia;
