# Modernização — fases 13 a 15

Base deste bloco: `00cd90e6a7bd611215eefee47613ce8bfe4fc745`, main de `artemiosds/gestaosaude-sms`.

## 13 — Documentos e impressão

- Opção explícita PDF Oficial compacto nas grades de Efetivos e Contratados. Desativada por padrão, conserva o modelo original.
- Efetivos: mínimo da linha reduzido de 12 para 10 mm; permanece o crescimento para ocorrências extensas, sem redução das fontes ou alteração das colunas.
- Contratados: corpo de 7 pt e padding de 0,8 mm no compacto; padrão permanece 7,5 pt e 1,2 mm. Conteúdo continua com quebra de linha e paginação.
- A reserva das assinaturas permanece 74 mm em Efetivos e 65 mm em Contratados. Somente no compacto sem assinaturas aplicáveis, a área de tabela pode crescer, mantendo separação do selo de validação.
- Paginação adicional é conservada quando necessária; setores/grupos não são fundidos. Nenhum profissional é removido para caber em uma página.
- A numeração final de Contratados é aplicada depois de a tabela conhecer o total de páginas.
- Excel, Modelo Gestão-SMS, dados, filtros, assinatura institucional e pipeline de emissão continuam nos contratos atuais.
- Busca sem acentos no catálogo de relatórios gerenciais; links, destinos e modelos foram mantidos.

## 14 — Revisão visual e desempenho

- Modais compartilhados possuem margem lateral e altura máxima relativa à janela, com rolagem, mantendo a possibilidade de cada tela sobrescrever seu tamanho. Fechar tem rótulo em português.
- Linhas clicáveis de DataTable são acessíveis com Enter/Espaço; teclas de controles internos não acionam o handler de teclado da linha.
- Navegação dos relatórios indica a página atual e tem foco visível.
- Busca remota de unidades tem debounce de 250 ms; o campo acompanha cada tecla imediatamente, e consultas intermediárias são canceladas antes de emitidas. A consulta mantém paginação, filtros e escopo atuais.
- As melhorias de unidades, setores e Piso das fases 10–12 complementam a revisão de tema, rolagem e carregamento sob demanda.

Não foram alterados índices ou políticas. A redução de consultas iniciais no Piso é verificável pela ativação de duas consultas somente nas abas correspondentes; não foi apresentada como medição de latência de produção.

## 15 — Validação técnica e limite de homologação

Os testes de PDF geram documentos reais com jsPDF e tabelas reais. Consultas, assinaturas resolvidas e finalização são substituídas por dados sintéticos/mocks: não há emissão oficial nem escrita no banco. Foram cobertos:

1. Modo padrão e reservas de assinatura preservados.
2. Oito profissionais de Efetivos completos em uma página compacta sem assinaturas; o mesmo grupo usa mais de uma página no padrão.
3. Reserva para assinatura e grupos maiores mantêm páginas extras.
4. Sessenta Contratados preservados em ambos os modos, com contagem final de páginas.
5. Debounce em digitação rápida e cancelamento ao desmontar.
6. Teclado em tabela sem interferência no handler de controles internos.
7. Erro de consulta distinto de carregamento e nova tentativa.

As primeiras páginas dos PDFs sintéticos de Efetivos/Contratados foram rasterizadas e inspecionadas. O pipeline real de assinatura/selo não foi executado nos testes; sua implementação não foi modificada.

### Resultado final

- TypeScript: aprovado.
- Compilação de produção: aprovada.
- Suíte completa: 370 testes aprovados e 5 falhas em 375 testes (68 arquivos). As cinco falhas são idênticas às reproduzidas na base: três timeouts de use-permissions e duas expectativas HMO/HMSDS em import-templates. Os módulos financeiros e as expectativas preexistentes não foram alterados para mascarar esse resultado.
- Nenhuma migration, alteração de backend, tabela, RLS, enum, trigger, salário, cálculo de Piso ou snapshot financeiro.
- Nenhuma gravação de teste nos registros reais, aprovação automática ou mudança direta no Lovable.

### Homologação que exige sessão operacional

O preview foi consultado e apresentou a tela de login. Assim, não foi declarada validação autenticada da interface em smartphone/tablet/desktop nem aprovação operacional por Master/Gestor/Diretor. A revisão de código responsivo e os testes sintéticos não substituem essa etapa.

Os achados da auditoria prévia sobre concorrência entre sessões, privilégios de funções/view, integridade histórica e entrega de e-mails continuam fora deste pacote de interface: não foram corrigidos por mudanças visuais, nem houve autorização para modificar o banco. A implementação das fases restantes está entregue no repositório; o fechamento operacional integral depende dessas verificações específicas. Não há garantia de ausência absoluta de regressões.

## Inventário da preservação

| Fluxo | Situação neste bloco |
| --- | --- |
| Autosave e contingência | Mecanismos existentes mantidos |
| Aprovar/rejeitar por linha e folha | Handlers e permissões mantidos |
| Devolução e retificação após prazo | Regras existentes mantidas |
| Master e reabertura de aprovada | Sem alteração das autorizações |
| Competência encerrada/arquivada | Sem alteração de bloqueios |
| Exclusão por competência/transferência | Sem restauração ou reconstrução histórica |
| Cálculos, salários e snapshots | Sem alteração |
| PDF Oficial | Modo padrão mantido; compacto opcional e paginado |
| Excel e Modelo Gestão-SMS | Sem alteração |

### Revisão posterior de engenharia

A eliminação das cinco falhas preexistentes, a instalação limpa pelo lockfile e a matriz adicional de ações estão documentadas em [modernizacao-fechamento-engenharia.md](./modernizacao-fechamento-engenharia.md). Os resultados acima retratam a execução daquele bloco; consulte a revisão posterior para o estado mais recente.
