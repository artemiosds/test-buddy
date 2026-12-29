# Fase 43 — Etapa 4: Matriz única de homologação operacional e técnica

**Data:** 21/12/2026  
**Base:** branch `main`  
**Natureza:** preparação de roteiro executável para homologação; este documento não representa a execução dos testes em sessão real.

## 1. Objetivo e regra de preservação

Reunir em uma sequência prática as conferências operacionais que permaneceram pendentes nas Fases 34, 35, 36, 37, 38, 39 e 42, evitando repetir auditorias ou criar fluxos paralelos.

**A homologação deve confirmar o comportamento já implementado, não redesenhar as regras do sistema.**

Durante esta etapa:
- não alterar tabelas, colunas, migrations, policies RLS, triggers, RPCs, grants, permissões ou vínculos;
- não alterar a tramitação, os estados das folhas, os cálculos, as regras de prazo, a memória financeira ou as fórmulas dos painéis;
- não usar folhas oficiais em fechamento para simular erros, devoluções ou aprovações;
- usar ambiente e registros designados para homologação; quando não houver registro seguro, marcar o cenário como bloqueado, sem improvisar em produção;
- preservar a regra funcional informada pela Secretaria: Diretor opera no escopo da unidade autorizada; Master conserva o escopo administrativo global previsto;
- registrar evidências sem nomes, CPF, CNS, dados salariais individuais ou outros dados pessoais.

## 2. Matriz de testes operacionais

| ID | Fluxo | Perfil e cenário | Resultado esperado |
|---|---|---|---|
| OP-34 | Modal inteligente | Diretor/Gestor; lançamento de teste com mais de um profissional e anexo | Salvar e próximo só avança após confirmação do servidor; voltar/reabrir mantém o que foi salvo; falha não descarta nem troca o profissional atual; anexo permanece acessível conforme a permissão. |
| OP-35 | Central de Aprovações | Perfil com alçada de aprovação; folha de homologação Geral e, se aplicável, setorial | Pré-conferência mostra os totais da folha selecionada; erro ou inconsistência bloqueia a decisão; lote revalida o grupo físico completo; cada decisão exige confirmação explícita e gera histórico. |
| OP-37 | Pendências e retificação | Diretor; folha de homologação previamente devolvida, inclusive em cenário após o prazo original | A folha devolvida continua corrigível e reenviável segundo a regra vigente; apenas a folha/setor devolvido é alterado; folhas irmãs não devolvidas permanecem intactas. Conferir a visão de retificação em Frequências e a central operacional em Pendências. |
| OP-36 | Impressão A4 | Efetivos e Contratados; amostras pequenas e extensas, com e sem assinatura | PDF A4 paisagem mantém cabeçalho, colunas, conteúdo, assinaturas, validação, selo e paginação; nenhuma linha ou campo é cortado; legibilidade física é conferida em escala 100%. |
| OP-38 | Histórico financeiro | Master e perfil autorizado para auditoria; snapshot já existente de homologação | Filtros de competência/unidade/tipo recuperam a versão correta; parâmetros e salários apresentados correspondem ao snapshot congelado, não ao cadastro atual; trilha identifica evento, responsável e data. Consulta somente leitura; não alterar tarifas nem reaprovar folhas oficiais. |
| OP-39 | Wizard do Piso | Perfil com permissão de importação; arquivos de teste de uma mesma competência | Importação, diagnóstico e homologação seguem a ordem prevista; avisos e bloqueios são distinguíveis; entrada alterada invalida o diagnóstico anterior; exportação só ocorre após os critérios e confirmação do operador. |
| OP-42 | Painéis de RH | Master e Diretor, cada um no escopo que lhe cabe; mesma data de referência e mesmos filtros | Total, Ativos, Disponível para escala e demais indicadores correspondem à regra institucional. Cadastro atual não é confundido com frequência da competência. A comparação usa totais atuais obtidos no ambiente autorizado, não fixtures de teste. |

### Evidência mínima por cenário

Para cada ID, registrar:
1. ambiente e data/hora;
2. perfil usado e unidade de teste identificada por código não pessoal;
3. competência/tipo/setor selecionados, quando aplicável;
4. passos executados e resultado esperado;
5. resultado observado, aprovado/reprovado/bloqueado;
6. evidência anonimizada (captura sem dados pessoais ou resumo dos totais);
7. responsável pela conferência.

Não registrar credenciais, tokens, nomes de pacientes/profissionais, CPF/CNS ou valores salariais individuais.

## 3. Percurso integrado

Executar os cenários na ordem abaixo, somente com registros de homologação:

1. lançar apontamentos e anexo pelo modal da Fase 34;
2. sair e retornar à folha para confirmar persistência e contingência;
3. enviar a folha de teste e conferir a pré-conferência na Central de Aprovações;
4. aprovar ou devolver apenas o registro de homologação, conforme o cenário autorizado;
5. se devolvida, corrigir pela visão de retificações em Frequências e reenviar;
6. conferir pendências, prazo original, histórico e estado final;
7. quando a folha de teste tiver snapshot disponível, comparar a memória financeira;
8. executar o Wizard com arquivos de teste da mesma competência;
9. comparar os painéis de RH com a mesma data, unidade e filtros;
10. gerar o PDF de teste e conferir sua leitura física em A4 a 100%.

O percurso deve terminar com os registros de homologação em estado conhecido e documentado. Não realizar limpeza ou exclusão de registros de produção como parte deste roteiro.

## 4. Verificação preventiva de unidade e alçadas — sem correção automática

Os apontamentos de autorização da Etapa 3 permanecem separados da homologação funcional. A presente etapa **não altera permissões nem presume que uma tela usada normalmente esteja apresentando dados de outra unidade**.

Para validar o comportamento efetivo sem interferir nos fluxos:

- entrar pelo fluxo normal da aplicação com uma conta Diretor de homologação vinculada à Unidade A;
- confirmar que a navegação, seletores, consultas e relatórios exibem apenas o escopo que essa conta está autorizada a utilizar;
- testar uma leitura permitida na Unidade A e uma leitura negativa de um registro controlado da Unidade B, sem alterar dados;
- quando houver ambiente e credenciais de teste apropriados, repetir a verificação por uma chamada autenticada com JWT assinado emitido pelo fluxo normal de login; a simulação SQL com claims injetados não substitui essa prova ponta a ponta;
- repetir com Master para confirmar a visão global prevista e com Gestor/Auditor para confirmar suas alçadas específicas.

Se a interface e a chamada autenticada apresentarem resultados diferentes, registrar o comportamento, preservar os logs mínimos e abrir uma análise técnica isolada. Qualquer proposta de correção deve vir acompanhada de: arquivos/policies responsáveis, diff pequeno, comparação antes/depois, testes positivos e negativos para Master/Gestor/Diretor/Auditor e evidência de que o fluxo normal foi preservado.

**Nenhuma correção de segurança será aplicada automaticamente nesta etapa.** Uma mudança só será proposta separadamente, depois de confirmar o comportamento desejado com a Secretaria e validar regressões.

## 5. Homologação técnica

Executar em ambiente de desenvolvimento/homologação com dependências instaladas e memória suficiente para o build. O GitHub Actions permanece fora deste roteiro; os comandos são manuais:

```bash
bun x tsc --noEmit
bun run test
bun run build
```

O script `test` do `package.json` executa `vitest run`; o script `build` executa `vite build` com o limite de memória configurado no próprio projeto.

Registrar a saída integral e o código de retorno dos três comandos. Não considerar a homologação concluída com base apenas no número histórico de testes: comparar com a suíte e a quantidade de arquivos efetivamente executados no commit testado. Em caso de falha, identificar se é nova ou preexistente antes de qualquer correção.

## 6. Critérios de encerramento da Etapa 4

- [ ] OP-34 a OP-42 aplicáveis executados com evidência e resultado.
- [ ] Percurso Frequência → Aprovação → Retificação/Pendências → Histórico/Piso → RH concluído em homologação.
- [ ] PDF A4 conferido fisicamente a 100%.
- [ ] Indicadores RH conciliados com data, unidade e filtros idênticos.
- [ ] Matriz de perfis conferida por sessão autenticada normal, com resultados positivos e negativos.
- [ ] TypeScript estrito, suíte Vitest completa e build de produção executados no mesmo commit, com logs anexados.
- [ ] Nenhuma regressão funcional, alteração de escopo ou mudança de regra sem aprovação específica.

**Estado da Etapa 4:** roteiro consolidado e documentado; execução operacional e homologação técnica ainda pendentes. Esta preparação não altera código de aplicação nem banco de dados.
