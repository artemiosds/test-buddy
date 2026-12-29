# Auditoria — Vigilância Sanitária, competência 10/2026

Data da conferência: 14/12/2026  
Escopo: leitura somente; nenhum registro foi alterado.

## Identificação do conjunto

- Unidade: Unidade Vigilância Sanitária Oriximiná.
- Competência: outubro de 2026; status da competência: encerrada.
- O vínculo unidade–competência apresenta status `nao_iniciada`, embora existam cabeçalhos Geral e setoriais com decisões registradas. A semântica desse campo precisa ser confirmada antes de qualquer atualização.

## Estado observado

### Contratados

- Uma folha Geral, cabeçalho `aprovada`.
- 10 linhas de profissionais; as 10 linhas estão aprovadas.
- Cabeçalho possui data de envio e de aprovação.

### Efetivos

| Folha | Linhas | Estado do cabeçalho | Estado das linhas | Observação |
|---|---:|---|---|---|
| Geral | 2 | aprovada | 2 pendentes | Cabeçalho tem data/autor de aprovação; preservar a decisão existente. |
| Centro de Testagem e Aconselhamento CTA | 4 | rascunho | 4 aprovadas | Todas as linhas têm data e analista. |
| Diretoria de Vigilância em Saúde e Saneamento | 10 | rascunho | 10 aprovadas | Todas as linhas têm data e analista. |
| Laboratório Municipal de Análises de Água | 3 | rascunho | 3 aprovadas | Todas as linhas têm data e analista. |
| Setor de Endemias | 24 | rascunho | 24 aprovadas | Todas as linhas têm data e analista. |
| Unidade de Vigilância Epidemiológica | 5 | aprovada | 5 aprovadas | O cabeçalho não possui data de aprovação; há carimbos em parte das linhas. |

As folhas de Efetivos totalizam 48 linhas físicas e 46 profissionais distintos. Dois profissionais aparecem tanto na folha Geral quanto na folha da Diretoria de Vigilância em Saúde e Saneamento. Não foi identificada repetição adicional entre os demais setores. A existência desses dois pares não autoriza exclusão: a folha Geral e as folhas por setor podem cumprir papéis diferentes no consolidado.

## Trilha e consistência

- O histórico de cabeçalho contém eventos para o envio de Contratados, a aprovação da folha Geral de Efetivos e o envio da folha da Vigilância Epidemiológica.
- Não há evento de cabeçalho correspondente à promoção das quatro folhas setoriais que ainda estão em `rascunho`, embora todas as suas linhas estejam marcadas como aprovadas e possuam data/autor de análise.
- A folha da Vigilância Epidemiológica está com cabeçalho aprovado, mas sem data de aprovação no cabeçalho. Duas linhas têm carimbo de aprovação próprio; as demais têm carimbo de análise.
- Não foram detectadas linhas removidas logicamente nas seis folhas de Efetivos consultadas.
- Os profissionais das linhas setoriais continuam vinculados aos respectivos setores no cadastro atual. A consulta atual não substitui um histórico de lotação e não foi usada para reclassificar lançamentos antigos.

## Correção de código entregue

A sincronização de metadados foi ajustada para que, quando todas as linhas estiverem aprovadas, o cabeçalho acompanhe a decisão e complete data/autor somente com o carimbo mais recente existente nas linhas. Carimbos já preenchidos no cabeçalho têm precedência. Quando não existe carimbo de linha, a função não fabrica data ou autor. O bloqueio de retificação foi preservado e há testes unitários para promoção, preservação, retificação e legado sem carimbos.

## O que permanece sem alteração de dados

Nenhum `UPDATE`, `DELETE`, reabertura de competência, reenvio ou aprovação foi executado no banco.

A reconciliação histórica deve ser feita em operação controlada, após autorização explícita, com conferência individual dos cabeçalhos e dos registros de auditoria. Em particular:

1. Reavaliar os quatro cabeçalhos setoriais em rascunho, usando os carimbos de análise das linhas como evidência; não aprovar automaticamente com base apenas em contagem.
2. Completar a data/autor do cabeçalho da Vigilância Epidemiológica somente quando a trilha de linha comprovar a decisão.
3. Preservar a folha Geral aprovada e as duas linhas pendentes até confirmar o significado operacional desse conjunto.
4. Não excluir os dois pares Geral/Setor nem somar cabeçalhos como se fossem pessoas diferentes.
5. Confirmar a regra de status do vínculo unidade–competência antes de alterar `nao_iniciada`.

A correção de código não substitui essa reconciliação histórica e não altera dados de Outubro/2026 retroativamente.
