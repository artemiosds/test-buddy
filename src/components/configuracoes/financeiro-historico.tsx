import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { History, RefreshCw, ShieldAlert, FileClock } from "lucide-react";
import {
  resumirSnapshotFinanceiro,
  resumirSalariosSnapshot,
  resumoAuditoriaFinanceira,
  rotuloAuditoriaFinanceira,
} from "@/lib/financeiro-historico";

type SnapshotRow = {
  id: string;
  tipo: string;
  registro_id: string;
  competencia_id: string | null;
  unidade_id: string | null;
  setor_id: string | null;
  parametros: unknown;
  salarios: unknown;
  salariosResumo: ReturnType<typeof resumirSalariosSnapshot>;
  aprovado_em: string;
  aprovado_por: string | null;
  ativo: boolean;
  substituido_em: string | null;
  motivo_substituicao: string | null;
  competenciaLabel: string;
  unidadeLabel: string;
  setorLabel: string;
};
type AuditRow = {
  id: number;
  ocorrido_em: string;
  operacao: string;
  tabela: string;
  registro_id: string | null;
  usuario_id: string | null;
  usuario_email: string | null;
  valor_anterior: unknown;
  valor_novo: unknown;
  contexto: unknown;
};
type Detalhe =
  | { tipo: "snapshot"; row: SnapshotRow }
  | { tipo: "auditoria"; row: AuditRow }
  | null;

const dataHora = (value: string) => new Date(value).toLocaleString("pt-BR");
const competencia = (ano: number, mes: number) => `${String(mes).padStart(2, "0")}/${ano}`;
const jsonText = (value: unknown) => JSON.stringify(value ?? {}, null, 2);

export function FinanceiroHistorico({ podeAuditar }: { podeAuditar: boolean }) {
  const [limiteSnapshots, setLimiteSnapshots] = useState(30);
  const [limiteAuditoria, setLimiteAuditoria] = useState(30);
  const [detalhe, setDetalhe] = useState<Detalhe>(null);

  const snapshots = useQuery({
    queryKey: ["folha-financeira", "historico-snapshots", limiteSnapshots],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, count, error } = await supabase
        .from("folha_financeira_snapshots")
        .select("id, tipo, registro_id, competencia_id, unidade_id, setor_id, parametros, salarios, aprovado_em, aprovado_por, ativo, substituido_em, motivo_substituicao", { count: "exact" })
        .order("aprovado_em", { ascending: false })
        .range(0, limiteSnapshots - 1);
      if (error) throw error;
      const rows = data ?? [];
      const competenciaIds = [...new Set(rows.map((r) => r.competencia_id).filter((id): id is string => !!id))];
      const unidadeIds = [...new Set(rows.map((r) => r.unidade_id).filter((id): id is string => !!id))];
      const setorIds = [...new Set(rows.map((r) => r.setor_id).filter((id): id is string => !!id))];

      const competencias = new Map<string, string>();
      const unidades = new Map<string, string>();
      const setores = new Map<string, string>();

      if (competenciaIds.length) {
        const result = await supabase.from("competencias").select("id, ano, mes").in("id", competenciaIds);
        for (const c of result.data ?? []) competencias.set(c.id, competencia(c.ano, c.mes));
      }
      if (unidadeIds.length) {
        const result = await supabase.from("unidades").select("id, nome").in("id", unidadeIds);
        for (const u of result.data ?? []) unidades.set(u.id, u.nome);
      }
      if (setorIds.length) {
        const result = await supabase.from("setores").select("id, nome").in("id", setorIds);
        for (const s of result.data ?? []) setores.set(s.id, s.nome);
      }

      return {
        rows: rows.map((r) => ({
          ...r,
          salariosResumo: resumirSalariosSnapshot(r.salarios),
          competenciaLabel: r.competencia_id ? competencias.get(r.competencia_id) ?? "Competência não identificada" : "Competência não registrada",
          unidadeLabel: r.unidade_id ? unidades.get(r.unidade_id) ?? `Unidade ${r.unidade_id.slice(0, 8)}…` : "Unidade não registrada",
          setorLabel: r.setor_id ? setores.get(r.setor_id) ?? `Setor ${r.setor_id.slice(0, 8)}…` : "Geral",
        })),
        count: count ?? rows.length,
      };
    },
  });

  const auditoria = useQuery({
    queryKey: ["folha-financeira", "historico-alteracoes", limiteAuditoria],
    enabled: podeAuditar,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, count, error } = await supabase
        .from("audit_log")
        .select("id, ocorrido_em, operacao, tabela, registro_id, usuario_id, usuario_email, valor_anterior, valor_novo, contexto", { count: "exact" })
        .in("tabela", [
          "folha_financeira_parametros",
          "folha_financeira_nivel_cargo",
          "folha_financeira_sincronizacao",
        ])
        .order("ocorrido_em", { ascending: false })
        .range(0, limiteAuditoria - 1);
      if (error) throw error;
      return { rows: (data ?? []) as AuditRow[], count: count ?? 0 };
    },
  });

  const totalSnapshots = snapshots.data?.count ?? 0;
  const totalAuditoria = auditoria.data?.count ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-muted/20 p-3">
        <div className="flex gap-2">
          <History className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div>
            <p className="text-sm font-medium">Histórico financeiro somente para consulta</p>
            <p className="text-xs text-muted-foreground">
              Cada aprovação registra uma cópia das regras e dos dados salariais usados naquela folha. Em uma reaprovação, a versão anterior é preservada como substituída; nenhuma versão histórica é apagada.
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => { void snapshots.refetch(); if (podeAuditar) void auditoria.refetch(); }}
          disabled={snapshots.isFetching || (podeAuditar && auditoria.isFetching)}
        >
          <RefreshCw className="mr-1 h-3.5 w-3.5" />Atualizar
        </Button>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Regras congeladas por aprovação</h3>
            <p className="text-xs text-muted-foreground">Versões atuais e anteriores dos parâmetros usados em cada folha aprovada.</p>
          </div>
          <Badge variant="outline">{totalSnapshots} versão(ões)</Badge>
        </div>

        {snapshots.isLoading ? (
          <p className="rounded-md border p-4 text-sm text-muted-foreground">Carregando snapshots financeiros…</p>
        ) : snapshots.isError ? (
          <div role="alert" className="rounded-md border border-destructive/40 p-4 text-sm text-destructive">
            Não foi possível consultar os snapshots. Verifique sua permissão de leitura e tente novamente.
            <Button type="button" size="sm" variant="outline" className="ml-2" onClick={() => void snapshots.refetch()}>Tentar novamente</Button>
          </div>
        ) : !snapshots.data?.rows.length ? (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Nenhuma versão financeira aprovada foi encontrada.</p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Competência</th>
                    <th className="px-3 py-2">Unidade / setor</th>
                    <th className="px-3 py-2">Folha</th>
                    <th className="px-3 py-2">Aprovada em</th>
                    <th className="px-3 py-2">Versão</th>
                    <th className="px-3 py-2 text-right">Detalhes</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshots.data.rows.map((r) => (
                    <tr key={r.id} className="border-t border-border">
                      <td className="px-3 py-2 font-medium">{r.competenciaLabel}</td>
                      <td className="px-3 py-2">
                        <div>{r.unidadeLabel}</div>
                        <div className="text-xs text-muted-foreground">{r.setorLabel}</div>
                      </td>
                      <td className="px-3 py-2">{r.tipo === "efetivos" ? "Efetivos" : "Contratados"}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{dataHora(r.aprovado_em)}</td>
                      <td className="px-3 py-2">
                        <Badge variant={r.ativo ? "default" : "secondary"}>{r.ativo ? "Vigente" : "Substituída"}</Badge>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Button type="button" variant="ghost" size="sm" onClick={() => setDetalhe({ tipo: "snapshot", row: r })}>Ver regras</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {snapshots.data.rows.length < totalSnapshots && (
              <div className="flex justify-center">
                <Button type="button" variant="outline" size="sm" onClick={() => setLimiteSnapshots((n) => n + 30)}>Carregar mais versões</Button>
              </div>
            )}
          </>
        )}
      </section>

      <section className="space-y-3 border-t border-border pt-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Alterações na configuração financeira</h3>
            <p className="text-xs text-muted-foreground">Trilha registrada automaticamente quando os parâmetros são salvos ou os níveis e salários são sincronizados.</p>
          </div>
          {podeAuditar && <Badge variant="outline">{totalAuditoria} alteração(ões)</Badge>}
        </div>

        {!podeAuditar ? (
          <div className="flex gap-2 rounded-md border border-dashed p-3 text-xs text-muted-foreground">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            A trilha detalhada exige a permissão existente <code>auditoria.visualizar</code>. Nenhuma permissão foi ampliada nesta fase.
          </div>
        ) : auditoria.isLoading ? (
          <p className="rounded-md border p-4 text-sm text-muted-foreground">Carregando alterações registradas…</p>
        ) : auditoria.isError ? (
          <p role="alert" className="rounded-md border border-destructive/40 p-4 text-sm text-destructive">Não foi possível consultar a trilha financeira. Tente novamente.</p>
        ) : !auditoria.data?.rows.length ? (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Nenhuma alteração financeira foi registrada.</p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full min-w-[680px] text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Data/Hora</th>
                    <th className="px-3 py-2">Alteração</th>
                    <th className="px-3 py-2">Resumo</th>
                    <th className="px-3 py-2">Responsável</th>
                    <th className="px-3 py-2 text-right">Detalhes</th>
                  </tr>
                </thead>
                <tbody>
                  {auditoria.data.rows.map((r) => (
                    <tr key={r.id} className="border-t border-border">
                      <td className="px-3 py-2 whitespace-nowrap">{dataHora(r.ocorrido_em)}</td>
                      <td className="px-3 py-2">{rotuloAuditoriaFinanceira(r.tabela)}</td>
                      <td className="px-3 py-2 text-xs">{resumoAuditoriaFinanceira(r.tabela, r.contexto)}</td>
                      <td className="px-3 py-2">{r.usuario_email ?? (r.usuario_id ? `${r.usuario_id.slice(0, 8)}…` : "Não identificado")}</td>
                      <td className="px-3 py-2 text-right">
                        <Button type="button" variant="ghost" size="sm" onClick={() => setDetalhe({ tipo: "auditoria", row: r })}>Ver antes/depois</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {auditoria.data.rows.length < totalAuditoria && (
              <div className="flex justify-center">
                <Button type="button" variant="outline" size="sm" onClick={() => setLimiteAuditoria((n) => n + 30)}>Carregar mais alterações</Button>
              </div>
            )}
          </>
        )}
      </section>

      <Dialog open={!!detalhe} onOpenChange={(open) => !open && setDetalhe(null)}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{detalhe?.tipo === "snapshot" ? "Parâmetros congelados na aprovação" : "Detalhes da alteração financeira"}</DialogTitle>
            <DialogDescription>
              {detalhe?.tipo === "snapshot"
                ? `${detalhe.row.competenciaLabel} · ${detalhe.row.tipo === "efetivos" ? "Efetivos" : "Contratados"} · ${dataHora(detalhe.row.aprovado_em)}`
                : detalhe ? `${rotuloAuditoriaFinanceira(detalhe.row.tabela)} · ${dataHora(detalhe.row.ocorrido_em)}` : ""}
            </DialogDescription>
          </DialogHeader>
          {detalhe?.tipo === "snapshot" && (
            <div className="space-y-4">
              {resumirSnapshotFinanceiro(detalhe.row.parametros).length ? (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {resumirSnapshotFinanceiro(detalhe.row.parametros).map((item) => (
                    <div key={item.rotulo} className="rounded-md border p-3">
                      <p className="text-xs text-muted-foreground">{item.rotulo}</p>
                      <p className="text-sm font-semibold">{item.valor}</p>
                    </div>
                  ))}
                </div>
              ) : <p className="text-sm text-muted-foreground">O snapshot não contém campos resumíveis; o conteúdo integral está disponível abaixo.</p>}
              <div>
                <h4 className="mb-1 text-xs font-semibold">Registro integral dos parâmetros</h4>
                <pre className="max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs">{jsonText(detalhe.row.parametros)}</pre>
              </div>
              <section className="space-y-2">
                <div>
                  <h4 className="text-xs font-semibold">Dados salariais congelados por profissional</h4>
                  <p className="text-[11px] text-muted-foreground">São os valores salvos no snapshot da aprovação, não os dados atuais do cadastro.</p>
                </div>
                {detalhe.row.salariosResumo.length ? (
                  <div className="overflow-x-auto rounded-md border border-border">
                    <table className="w-full min-w-[620px] text-xs">
                      <thead className="bg-muted/50 text-left text-muted-foreground">
                        <tr>
                          <th className="px-2 py-2">ID do profissional</th>
                          <th className="px-2 py-2">Salário-base congelado</th>
                          <th className="px-2 py-2">ID do cargo</th>
                          <th className="px-2 py-2">Carga semanal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detalhe.row.salariosResumo.map((salario) => (
                          <tr key={salario.profissionalId} className="border-t border-border">
                            <td className="px-2 py-2 font-mono">{salario.profissionalId}</td>
                            <td className="px-2 py-2">{salario.salarioBase}</td>
                            <td className="px-2 py-2 font-mono">{salario.cargoId}</td>
                            <td className="px-2 py-2">{salario.cargaSemanal}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">Esta versão não possui dados salariais individuais registrados.</p>
                )}
              </section>
              <div className="text-xs text-muted-foreground">
                Estado da versão: {detalhe.row.ativo ? "vigente" : "substituída"}{detalhe.row.substituido_em ? ` em ${dataHora(detalhe.row.substituido_em)}` : ""}.
                {detalhe.row.motivo_substituicao ? ` Motivo registrado: ${detalhe.row.motivo_substituicao}.` : ""}
              </div>
            </div>
          )}
          {detalhe?.tipo === "auditoria" && (
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Responsável</p><p className="text-sm">{detalhe.row.usuario_email ?? detalhe.row.usuario_id ?? "Não identificado"}</p></div>
                <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Registro</p><p className="break-all font-mono text-xs">{detalhe.row.registro_id ?? "—"}</p></div>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div><h4 className="mb-1 text-xs font-semibold">Antes</h4><pre className="max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs">{jsonText(detalhe.row.valor_anterior)}</pre></div>
                <div><h4 className="mb-1 text-xs font-semibold">Depois</h4><pre className="max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs">{jsonText(detalhe.row.valor_novo)}</pre></div>
              </div>
              <div><h4 className="mb-1 text-xs font-semibold">Contexto</h4><pre className="max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs">{jsonText(detalhe.row.contexto)}</pre></div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <FileClock className="h-3.5 w-3.5" />
        Consulta histórica: os registros são somente leitura; não há ação para editar, excluir ou restaurar versões.
      </div>
    </div>
  );
}
