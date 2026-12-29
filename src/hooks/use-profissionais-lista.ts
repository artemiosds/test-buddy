import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser, usePermissions } from "./use-permissions";
import { cpfVisivel, nivelPrivacidade } from "@/lib/lgpd";
import {
  escopoUnidadesRelatorio,
  podeDadosSalariais,
} from "@/lib/relatorios-permissoes";

/** Corte da lista nominal do Relatório Inteligente (avisado na tela). */
export const LIMITE_PROFISSIONAIS_LISTA = 5000;

const SELECT_BASE =
  "id, nome_completo, matricula, sexo, data_nascimento, data_admissao, telefone, email, carga_horaria_semanal, status, cargo_id, unidade:unidade_id(nome), setor:setor_id(nome), cargo:cargo_id(nome, carga_horaria_semanal), funcao:funcao_id(nome), vinculo:vinculo_id(nome), atuacao_esf";

/** Só entra no select de quem tem permissão salarial. */
const SELECT_SALARIAL =
  ", cpf, salario_base, salario_bruto, salario_liquido, horas_extras, adicional_noturno, gratificacao_incentivo, vencimento_liquido";

export type ProfissionalLista = {
  id: string;
  atuacao_esf: string;
  nome_completo: string;
  matricula: string;
  sexo: string;
  data_nascimento: string;
  data_admissao: string;
  telefone: string;
  email: string;
  carga_horaria_semanal: number;
  status: string;
  unidade: string;
  setor: string;
  cargo: string;
  cargo_id: string | null;
  carga_cargo: number | null;
  funcao: string;
  vinculo: string;
  /** Presentes só com permissão salarial; CPF já conforme a matriz LGPD. */
  cpf?: string;
  salario_base?: number;
  salario_bruto?: number;
  salario_liquido?: number;
  horas_extras?: number;
  adicional_noturno?: number;
  gratificacao_incentivo?: number;
  vencimento_liquido?: number;
};

/**
 * Lista simplificada (com joins nominais) usada pelo Gerador Corporativo.
 * Uma única query, cacheada, respeitando RLS.
 *
 * - Escopo de unidades: GESTOR amplo salvo restrição do MASTER;
 *   CONSULTA/ADMINISTRATIVO limitados aos vínculos (sem vínculo, lista
 *   vazia — nunca a rede toda). Ver `escopoUnidadesRelatorio`.
 * - Sem permissão salarial (`piso.visualizar` ou
 *   `profissional.dados_salariais`, ou MASTER) o select é mínimo: CPF e
 *   valores salariais nem são buscados no banco.
 * - Com a permissão, o CPF sai mascarado conforme a matriz LGPD, salvo
 *   nível completo (MASTER ou `relatorio.dados_sensiveis`).
 * - Corte de 5.000 linhas detectado buscando uma linha a mais e devolvido
 *   em `truncado`, para a tela avisar em vez de cortar em silêncio.
 */
export function useProfissionaisLista() {
  const { data: user, isLoading: userLoading } = useCurrentUser();
  const { has, isLoading: permLoading } = usePermissions();
  const isMaster = !!user?.is_master;
  const podeSalarial = podeDadosSalariais({ isMaster, has });
  const nivel = nivelPrivacidade({ isMaster, has });
  const escopo = escopoUnidadesRelatorio(user);
  const escopoKey = escopo === null ? "global" : escopo.join(",");

  return useQuery({
    queryKey: [
      "prof-lista-relatorio-inteligente",
      user?.id ?? "sem-usuario",
      escopoKey,
      podeSalarial,
      nivel,
    ],
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    // Nunca buscar antes de saber quem é o usuário e o que ele pode ver:
    // sem contexto, o escopo seria vazio e a permissão, negada.
    enabled: !!user && !userLoading && !permLoading,
    queryFn: async (): Promise<{
      rows: ProfissionalLista[];
      truncado: boolean;
      limite: number;
    }> => {
      if (escopo !== null && escopo.length === 0) {
        return { rows: [], truncado: false, limite: LIMITE_PROFISSIONAIS_LISTA };
      }

      let q = supabase
        .from("profissionais")
        .select(podeSalarial ? SELECT_BASE + SELECT_SALARIAL : SELECT_BASE)
        .is("deleted_at", null);

      if (escopo !== null) {
        q = q.in("unidade_id", escopo);
      }

      const { data, error } = await q
        .order("nome_completo", { ascending: true })
        .limit(LIMITE_PROFISSIONAIS_LISTA + 1);
      if (error) throw error;

      const todos = (data ?? []) as unknown as Array<Record<string, unknown>>;
      const truncado = todos.length > LIMITE_PROFISSIONAIS_LISTA;
      type Named = { nome: string | null } | null;
      const rows = todos
        .slice(0, LIMITE_PROFISSIONAIS_LISTA)
        .map((r: Record<string, unknown>) => {
          const base: ProfissionalLista = {
            id: (r.id as string) ?? "",
            atuacao_esf: r.atuacao_esf ? "SIM" : "NÃO",
            nome_completo: (r.nome_completo as string) ?? "",
            matricula: (r.matricula as string) ?? "",
            sexo: (r.sexo as string) ?? "",
            data_nascimento: (r.data_nascimento as string) ?? "",
            data_admissao: (r.data_admissao as string) ?? "",
            telefone: (r.telefone as string) ?? "",
            email: (r.email as string) ?? "",
            carga_horaria_semanal: (r.carga_horaria_semanal as number) ?? 0,
            status: (r.status as string) ?? "",
            unidade: (r.unidade as Named)?.nome ?? "",
            setor: (r.setor as Named)?.nome ?? "",
            cargo: (r.cargo as Named)?.nome ?? "",
            cargo_id: (r.cargo_id as string) ?? null,
            carga_cargo:
              ((r.cargo as { carga_horaria_semanal?: number | null } | null)
                ?.carga_horaria_semanal) ?? null,
            funcao: (r.funcao as Named)?.nome ?? "",
            vinculo: (r.vinculo as Named)?.nome ?? "",
          };
          if (podeSalarial) {
            base.cpf = cpfVisivel((r.cpf as string) ?? "", nivel);
            base.salario_base = (r.salario_base as number) ?? 0;
            base.salario_bruto = (r.salario_bruto as number) ?? 0;
            base.salario_liquido = (r.salario_liquido as number) ?? 0;
            base.horas_extras = (r.horas_extras as number) ?? 0;
            base.adicional_noturno = (r.adicional_noturno as number) ?? 0;
            base.gratificacao_incentivo =
              (r.gratificacao_incentivo as number) ?? 0;
            base.vencimento_liquido = (r.vencimento_liquido as number) ?? 0;
          }
          return base;
        });
      return { rows, truncado, limite: LIMITE_PROFISSIONAIS_LISTA };
    },
  });
}
