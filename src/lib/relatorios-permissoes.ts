import { idsDoEscopo, resolverEscopoUnidades } from "./escopo-unidades";

/**
 * Permissões de dados salariais/sensíveis e escopo de unidades dos relatórios.
 *
 * Módulo puro (sem side-effects), compartilhado pelo Relatório Inteligente
 * (modo comum e salarial) e pelo Cadastro por Categoria.
 *
 * Permissões reais conferidas no código e na tabela `permissoes` em
 * 28/12/2026: `piso.visualizar` e `profissional.dados_salariais` existem e
 * estão ativas. `relatorio.dados_sensiveis` é citada apenas na matriz LGPD
 * (`src/lib/lgpd.ts`) e NÃO existe na tabela `permissoes`; por isso a trava
 * de dados sensíveis usa a permissão salarial existente. O código
 * `relatorio.dados_sensiveis` continua aceito aqui: se o MASTER um dia
 * criar essa permissão, quem a receber também passa na trava, sem precisar
 * mexer nestas telas.
 */

/** Permissões que abrem dado salarial (mesma trava da rota de Salários). */
export const PERMISSOES_DADOS_SALARIAIS = [
  "piso.visualizar",
  "profissional.dados_salariais",
] as const;

/** Citada na matriz LGPD, mas inexistente na tabela `permissoes` (28/12/2026). */
export const PERMISSAO_DADOS_SENSIVEIS = "relatorio.dados_sensiveis";

type QuemPode = {
  isMaster?: boolean | null;
  has?: (codigo: string) => boolean;
};

/** MASTER ou permissão salarial: pode ver bloco/campos salariais e CPF. */
export function podeDadosSalariais({ isMaster, has }: QuemPode): boolean {
  if (isMaster) return true;
  return PERMISSOES_DADOS_SALARIAIS.some((codigo) => has?.(codigo));
}

/**
 * Trava de dados sensíveis do cadastro (RG, PIS/PASEP, CNS, nascimento,
 * contato, endereço, banco/agência/conta). Como `relatorio.dados_sensiveis`
 * não existe na tabela de permissões, a trava efetiva é a salarial.
 */
export function podeDadosSensiveis(quem: QuemPode): boolean {
  if (quem.isMaster) return true;
  if (quem.has?.(PERMISSAO_DADOS_SENSIVEIS)) return true;
  return podeDadosSalariais(quem);
}

/**
 * Campos do Cadastro por Categoria que só entram com a trava de dados
 * sensíveis: sem a trava eles não são selecionáveis nem buscados no banco.
 * O CPF não está aqui porque ele continua no relatório, mas mascarado
 * conforme a matriz LGPD (`nivelPrivacidade`/`cpfVisivel`).
 */
export const CAMPOS_SENSIVEIS_CADASTRO: ReadonlySet<string> = new Set([
  "rg",
  "pis_pasep",
  "cns",
  "data_nascimento",
  "telefone",
  "email",
  "endereco_completo",
  "banco",
  "agencia",
  "conta_corrente",
]);

/**
 * Escopo de unidades dos relatórios — mesma regra já aplicada na busca
 * global e nos avisos úteis (`escopoAvisos`):
 * - MASTER (ou acesso a todas as unidades): rede toda (`null`);
 * - GESTOR/ADMIN_SMS sem vínculo cadastrado: amplo, rede toda (`null`);
 * - vínculo definido pelo MASTER restringe qualquer perfil, inclusive o
 *   GESTOR: só as unidades vinculadas;
 * - CONSULTA/ADMINISTRATIVO/DIRETOR_UNIDADE sem vínculo: nenhuma unidade
 *   (`[]`), nunca "todas".
 * Retorna `null` para "sem filtro de unidade" e a lista de IDs nos demais
 * casos. Usuário ainda não carregado (`null`/`undefined`) é escopo vazio:
 * nenhuma consulta deve rodar antes de o contexto chegar.
 */
export function escopoUnidadesRelatorio(
  usuario:
    | {
        perfil_codigo?: string | null;
        is_master?: boolean | null;
        acesso_todas_unidades?: boolean | null;
        unidades?: readonly string[] | null;
      }
    | null
    | undefined,
): string[] | null {
  return idsDoEscopo(resolverEscopoUnidades(usuario));
}
