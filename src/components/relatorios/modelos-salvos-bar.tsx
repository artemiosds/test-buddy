/**
 * Fase 7 — Barra "Meus modelos" da tela de Relatórios.
 * Salva filtros/colunas/formato por usuário na tabela relatorio_modelos
 * (RLS: cada um só vê os próprios). Se a tabela ainda não estiver disponível
 * (migration não aplicada no ambiente), guarda no navegador, na chave do
 * próprio usuário, e avisa na tela — nunca mistura modelo de outro usuário.
 * Remover modelo é exclusão lógica (deleted_at); nada é apagado do banco.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Play, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  nomeModeloValido,
  podeGerarModeloRelatorio,
  resumoModeloRelatorio,
  sanitizarConfiguracaoModelo,
  TELA_MODELO_RELATORIO,
  type ConfiguracaoModeloRelatorio,
  type FormatoModeloRelatorio,
  type ModeloRelatorio,
} from "@/lib/relatorios-modelos";

type LinhaModelo = {
  id: string;
  nome: string;
  configuracao: unknown;
  atualizado_em: string;
};

/**
 * A tabela relatorio_modelos é nova (migration 20261228210000) e ainda não
 * está nos tipos gerados do Supabase; o acesso fica isolado neste recorte
 * tipado até a regeneração dos tipos. Não usar `any` fora daqui.
 */
type Resultado<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
interface TabelaModelos {
  select: (cols: string) => {
    eq: (col: string, v: string) => {
      is: (col: string, v: null) => {
        order: (col: string, opts: { ascending: boolean }) => Resultado<LinhaModelo[]>;
      };
    };
  };
  insert: (row: Record<string, unknown>) => {
    select: (cols: string) => { single: () => Resultado<LinhaModelo> };
  };
  update: (row: Record<string, unknown>) => {
    eq: (col: string, v: string) => Resultado<unknown>;
  };
}
function tabelaModelos(): TabelaModelos {
  const db = supabase as unknown as { from: (t: string) => TabelaModelos };
  return db.from("relatorio_modelos");
}

function chaveLocal(usuarioId: string): string {
  return `rel-modelos:${usuarioId}`;
}
function lerLocais(usuarioId: string): ModeloRelatorio[] {
  try {
    const raw = window.localStorage.getItem(chaveLocal(usuarioId));
    const arr = raw ? (JSON.parse(raw) as ModeloRelatorio[]) : [];
    return arr.map((m) => ({
      ...m,
      origem: "navegador" as const,
      configuracao: sanitizarConfiguracaoModelo(m.configuracao),
    }));
  } catch {
    return [];
  }
}
function gravarLocais(usuarioId: string, modelos: ModeloRelatorio[]) {
  try {
    window.localStorage.setItem(chaveLocal(usuarioId), JSON.stringify(modelos));
  } catch {
    /* quota do navegador: modelo continua só na sessão */
  }
}

export function ModelosSalvosBar({
  usuarioId,
  isMaster,
  canExport,
  configAtual,
  onFormatoChange,
  onAplicar,
  onGerar,
}: {
  usuarioId: string | undefined;
  isMaster: boolean;
  canExport: boolean;
  configAtual: ConfiguracaoModeloRelatorio;
  onFormatoChange: (f: FormatoModeloRelatorio) => void;
  onAplicar: (modelo: ModeloRelatorio) => void;
  onGerar: (modelo: ModeloRelatorio) => void;
}) {
  const [nome, setNome] = useState("");
  const queryClient = useQueryClient();
  const podeGerar = podeGerarModeloRelatorio({ isMaster, canExport });

  const { data, isLoading } = useQuery({
    queryKey: ["relatorio-modelos", usuarioId],
    enabled: !!usuarioId,
    queryFn: async (): Promise<{ modelos: ModeloRelatorio[]; noBanco: boolean }> => {
      const { data: rows, error } = await tabelaModelos()
        .select("id, nome, configuracao, atualizado_em")
        .eq("tela", TELA_MODELO_RELATORIO)
        .is("deleted_at", null)
        .order("atualizado_em", { ascending: false });
      if (error || !rows) {
        return { modelos: usuarioId ? lerLocais(usuarioId) : [], noBanco: false };
      }
      return {
        noBanco: true,
        modelos: rows.map((r) => ({
          id: r.id,
          nome: r.nome,
          origem: "banco" as const,
          atualizadoEm: r.atualizado_em,
          configuracao: sanitizarConfiguracaoModelo(r.configuracao),
        })),
      };
    },
  });

  const modelos = data?.modelos ?? [];
  const noBanco = data?.noBanco ?? true;

  function invalidar() {
    void queryClient.invalidateQueries({ queryKey: ["relatorio-modelos", usuarioId] });
  }

  const salvar = useMutation({
    mutationFn: async () => {
      if (!usuarioId) throw new Error("Sessão não identificada.");
      const nomeLimpo = nome.trim();
      if (!nomeModeloValido(nomeLimpo)) {
        throw new Error("Dê um nome ao modelo (2 a 80 caracteres).");
      }
      const existente = modelos.find(
        (m) => m.nome.trim().toLowerCase() === nomeLimpo.toLowerCase(),
      );
      if (noBanco && existente?.origem === "banco") {
        const { error } = await tabelaModelos()
          .update({
            configuracao: configAtual,
            atualizado_em: new Date().toISOString(),
          })
          .eq("id", existente.id);
        if (error) throw new Error(error.message);
        return "atualizado";
      }
      if (noBanco) {
        const { error } = await tabelaModelos()
          .insert({
            usuario_id: usuarioId,
            tela: TELA_MODELO_RELATORIO,
            nome: nomeLimpo,
            configuracao: configAtual,
          })
          .select("id, nome, configuracao, atualizado_em")
          .single();
        if (!error) return "salvo";
        // Cai para o navegador abaixo, com aviso.
      }
      const locais = lerLocais(usuarioId).filter(
        (m) => m.nome.trim().toLowerCase() !== nomeLimpo.toLowerCase(),
      );
      locais.unshift({
        id: existente?.id ?? `local_${Date.now().toString(36)}`,
        nome: nomeLimpo,
        origem: "navegador",
        atualizadoEm: new Date().toISOString(),
        configuracao: configAtual,
      });
      gravarLocais(usuarioId, locais);
      return "navegador";
    },
    onSuccess: (resultado) => {
      setNome("");
      invalidar();
      toast.success(
        resultado === "atualizado"
          ? "Modelo atualizado com os filtros atuais."
          : resultado === "navegador"
            ? "Modelo salvo neste navegador (tabela de modelos indisponível agora)."
            : "Modelo salvo. Ele é só seu e fica disponível ao entrar de novo.",
      );
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao salvar o modelo."),
  });

  const remover = useMutation({
    mutationFn: async (modelo: ModeloRelatorio) => {
      if (!usuarioId) return;
      if (modelo.origem === "banco") {
        const { error } = await tabelaModelos()
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", modelo.id);
        if (error) throw new Error(error.message);
      } else {
        gravarLocais(
          usuarioId,
          lerLocais(usuarioId).filter((m) => m.id !== modelo.id),
        );
      }
    },
    onSuccess: () => {
      invalidar();
      toast.success("Modelo removido da sua lista.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao remover o modelo."),
  });

  return (
    <section
      aria-label="Meus modelos de relatório"
      className="space-y-3 rounded-lg border bg-card p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Bookmark className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold">Meus modelos</h2>
        <span className="text-xs text-muted-foreground">
          Salve os filtros, as colunas e o formato de agora e gere de novo com um clique.
          {!noBanco && " (guardados neste navegador por enquanto)"}
        </span>
      </div>

      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <Input
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          placeholder="Nome do modelo (ex.: Fechamento do mês)"
          aria-label="Nome do modelo"
          className="md:max-w-sm"
          maxLength={80}
        />
        <Select
          value={configAtual.formato}
          onValueChange={(v) => onFormatoChange(v as FormatoModeloRelatorio)}
        >
          <SelectTrigger className="md:w-44" aria-label="Formato do modelo">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="xlsx">Excel (XLSX)</SelectItem>
            <SelectItem value="csv">CSV</SelectItem>
            <SelectItem value="pdf_abnt">PDF (ABNT)</SelectItem>
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          onClick={() => salvar.mutate()}
          disabled={salvar.isPending || !usuarioId}
        >
          <Save className="mr-2 h-4 w-4" /> Salvar modelo
        </Button>
      </div>

      {isLoading ? (
        <p className="text-xs text-muted-foreground">Carregando seus modelos...</p>
      ) : modelos.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Nenhum modelo salvo ainda. Ajuste os filtros abaixo, dê um nome e salve.
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {modelos.map((m) => (
            <li
              key={m.id}
              className="flex flex-wrap items-center gap-1 rounded-md border px-2 py-1"
              title={resumoModeloRelatorio(m.configuracao)}
            >
              <span className="max-w-48 truncate text-sm font-medium">{m.nome}</span>
              <Button type="button" size="sm" variant="ghost" onClick={() => onAplicar(m)}>
                Aplicar
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => onGerar(m)}
                disabled={!podeGerar}
                title={podeGerar ? undefined : "Sem permissão para exportar relatórios"}
              >
                <Play className="mr-1 h-3.5 w-3.5" /> Gerar
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Remover modelo ${m.nome}`}
                onClick={() => remover.mutate(m)}
                disabled={remover.isPending}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!podeGerar && (
        <p className="text-xs text-muted-foreground">
          Você pode aplicar modelos para ver os filtros; gerar o arquivo exige permissão de
          exportação de relatórios.
        </p>
      )}
    </section>
  );
}
