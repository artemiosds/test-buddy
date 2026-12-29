import { z } from "zod";
import { ALL_UNITS } from "./unidade-escopo";

export const frequencyWorkspaceSearchSchema = z.object({
  aba: z.enum(["geral", "efetivos", "contratados", "profissionais"]).optional().catch(undefined),
  competenciaId: z.string().uuid().optional().catch(undefined),
  unidadeId: z.union([z.string().uuid(), z.literal(ALL_UNITS)]).optional().catch(undefined),
  setorId: z.string().uuid().optional().catch(undefined),
  setores: z.array(z.string().uuid()).max(200).optional().catch(undefined),
});
export type FrequencyWorkspaceSearch = z.infer<typeof frequencyWorkspaceSearchSchema>;
export type FrequencyWorkspaceTab = NonNullable<FrequencyWorkspaceSearch["aba"]>;

export function frequencyTabSearch(aba: FrequencyWorkspaceTab, context: { competenciaId?: string; unidadeId?: string; setores?: string[] }): FrequencyWorkspaceSearch {
  return frequencyWorkspaceSearchSchema.parse({ aba, competenciaId: context.competenciaId || undefined,
    unidadeId: context.unidadeId || undefined, setores: context.unidadeId !== ALL_UNITS ? context.setores : undefined });
}

/** Encaminha cada cartão da Visão geral para a folha do tipo correspondente. */
export type FrequencySheetType = Extract<FrequencyWorkspaceTab, "efetivos" | "contratados">;

export function frequencySheetTarget(
  tipo: FrequencySheetType,
  context: { competenciaId?: string; unidadeId?: string; setores?: string[] },
) {
  const unidadeId = context.unidadeId || undefined;
  return {
    to: tipo === "efetivos" ? "/frequencia/efetivos" as const : "/frequencia/contratados" as const,
    search: {
      competenciaId: context.competenciaId || undefined,
      unidadeId,
      setores: unidadeId && unidadeId !== ALL_UNITS ? context.setores : undefined,
    },
  };
}

/** Updates the shared workspace context without carrying a sector into another unit. */
export function frequencyContextSearch(
  current: FrequencyWorkspaceSearch,
  patch: { competenciaId?: string; unidadeId?: string | undefined },
): FrequencyWorkspaceSearch {
  const unidadeFoiAtualizada = Object.prototype.hasOwnProperty.call(patch, "unidadeId")
    && patch.unidadeId !== current.unidadeId;
  return frequencyWorkspaceSearchSchema.parse({
    ...current,
    ...patch,
    ...(unidadeFoiAtualizada ? { setorId: undefined, setores: undefined } : {}),
  });
}

/** Keep the last selected unit only while it remains inside the caller's allowed scope. */
export function resolveWorkspaceUnit(
  selectedUnitId: string | null | undefined,
  isGlobal: boolean,
  permittedUnitIds: string[],
  availableUnitIds: string[],
): string | undefined {
  const allowedIds = isGlobal ? availableUnitIds : permittedUnitIds;
  if (selectedUnitId && allowedIds.includes(selectedUnitId)) return selectedUnitId;
  return isGlobal ? ALL_UNITS : permittedUnitIds[0];
}

export type FrequencyQuickView = "todas" | "com_folhas" | "sem_folhas" | "com_pendencias";

type FrequencyQuickViewItem = { freq?: { id: string } | null };

/** Localiza unidades pela existência de folhas ou pendências já carregadas na tela. */
export function matchesFrequencyQuickView(
  folhas: readonly FrequencyQuickViewItem[],
  view: FrequencyQuickView,
  pendCountByFreq?: ReadonlyMap<string, number>,
): boolean {
  if (view === "todas") return true;
  const iniciada = folhas.some((item) => !!item.freq);
  if (view === "com_folhas") return iniciada;
  if (view === "sem_folhas") return !iniciada;
  return folhas.some(
    (item) => !!item.freq && (pendCountByFreq?.get(item.freq.id) ?? 0) > 0,
  );
}

/** Conta apenas as folhas iniciadas que permanecem visíveis nos cartões após os filtros. */
export function countVisibleFrequencySheets(
  groups: readonly { folhas: readonly FrequencyQuickViewItem[] }[],
): number {
  return groups.reduce(
    (total, group) => total + group.folhas.reduce((count, item) => count + (item.freq ? 1 : 0), 0),
    0,
  );
}


export type FrequencyLookupState = "loading" | "error" | "ready";

/** Resolve o estado de uma consulta sem transformar ausência de dados em resultado vazio. */
export function resolveFrequencyLookupState(
  isLoading: boolean,
  isError: boolean,
): FrequencyLookupState {
  if (isLoading) return "loading";
  if (isError) return "error";
  return "ready";
}

export type FrequencySheetLookupState = FrequencyLookupState | "started" | "not_started";

/** Só confirma ausência de folha depois de uma consulta concluída sem erro. */
export function resolveFrequencySheetLookupState(args: {
  isLoading: boolean;
  isError: boolean;
  hasFrequency: boolean;
}): FrequencySheetLookupState {
  const state = resolveFrequencyLookupState(args.isLoading, args.isError);
  if (state !== "ready") return state;
  return args.hasFrequency ? "started" : "not_started";
}
