# Modernização — bloco 3 (fases 7, 8 e 9)

Base: `2232c05e4543c3c92bea789dbcb8fffb02fc6661`, main de `artemiosds/gestaosaude-sms`.

## Fase 7 — navegação na edição profissional

- Anterior e Salvar e próximo seguem a lista filtrada das grades existentes.
- A troca aguarda o flush da fila serial, mantém o profissional em caso de falha e evita avanços duplicados.
- O destino é resolvido novamente depois do salvamento, respeitando mudanças nos filtros.
- Edição fica desabilitada durante a troca; alterações na situação funcional ainda não aplicadas exigem confirmação para descarte.
- Modal com rolagem vertical em telas pequenas e cores compatíveis com o tema.
- Salvar, fechar, anexos, situação funcional, campos e permissões existentes permanecem.

## Fase 8 — Central de Aprovações

- Confirmação contextualiza vínculo, setor e quantidade de profissionais.
- Confirmar e abrir próxima registra uma decisão e abre outra confirmação explícita; não aprova automaticamente outras folhas.
- A escolha ignora folhas já decididas e conjuntos consolidados que se sobrepõem.
- Análise detalhada mantém aprovação/rejeição por linha, anexos, exceções de alçada e sincronização existentes.
- Busca por nome/matrícula e filtro de situação organizam apenas a apresentação das linhas carregadas.
- Anterior/Próxima folha aguardam o salvamento de lançamentos e avisam sobre justificativas ainda não utilizadas.
- A fila de edição da análise detalhada usa o mecanismo serial existente; remove patches somente após resposta confirmada do servidor e oferece nova tentativa em falhas.
- A decisão individual aguarda os lançamentos; zero numérico é preservado nos campos de Contratados.
- Fechar ou navegar não abandona gravações sem confirmação. O aviso nativo de saída cobre alterações e justificativas pendentes.

## Fase 9 — organização de pendências

- Atalhos de atrasadas, críticas, minhas pendências e frequência reutilizam os filtros oficiais.
- Responsável aparece na listagem; o detalhe apresenta o nome da unidade.
- Ordenação por prioridade ou prazo é explicitamente limitada à página atual, preservando paginação do servidor.
- Falha de consulta tem mensagem e nova tentativa, sem parecer uma lista vazia.
- Links para frequência vinculada e folhas devolvidas respeitam as permissões atuais.
- Resolver uma pendência continua separado da decisão de aprovação da folha.

## Preservação e limites

Nenhum arquivo de backend, migration, tabela, trigger, RPC, RLS, enum, cálculo financeiro ou gerador de impressão foi alterado. Não foram executadas gravações de teste no banco real. Os novos controles utilizam as APIs existentes; os fluxos de aprovação por linhas, devolução, reenvio e reabertura continuam nos handlers originais.

A fila da análise detalhada retém patches em memória durante a sessão; não oferece persistência offline completa. Concorrência entre sessões continua sob o contrato atual do servidor. A ordenação de pendências não representa uma ordenação global do conjunto paginado.

## Verificação

- 9 testes novos aprovados: navegação confirmada, falha/retry, edições em voo, bloqueio de gravação, sequência de decisões e ordenação.
- Suíte completa: 363 aprovados e 5 falhas. Os mesmos cinco casos foram reproduzidos na base deste bloco: três timeouts em use-permissions e duas expectativas de importação HMO/HMSDS.
- Compilação de produção: aprovada. Verificação TypeScript: conferida antes do commit.
- A revisão visual autenticada do preview depende do acesso à sessão; o código compilado não substitui essa homologação operacional.

Próximo bloco previsto: fases 10–12, conforme o plano de 15 fases.
