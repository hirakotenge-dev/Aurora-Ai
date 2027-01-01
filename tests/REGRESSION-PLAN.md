# AURORA AI — Plano de regressão das funcionalidades existentes

Este plano separa testes automatizados, testes manuais no Android e verificações que dependem de serviços reais. Não considerar um item aprovado apenas porque outro item passou.

## A. Worker, API e segurança
- [ ] GET /health com chave válida retorna estado operacional, modelo e memória.
- [ ] /health sem chave ou com chave inválida retorna 401.
- [ ] Origem autorizada recebe CORS; origem não autorizada recebe 403.
- [ ] OPTIONS preflight funciona para operações GET/POST/PATCH/PUT/DELETE.
- [ ] JSON inválido, corpo ausente, mensagem vazia e mensagens acima dos limites são rejeitados.
- [ ] Rotas desconhecidas retornam 404.
- [ ] Falhas internas retornam mensagens controladas sem expor secrets.
- [ ] Binding AI, D1 MEMORY e secrets permanecem configurados após deploy.

## B. Conversa e inferência
- [ ] Enviar mensagem conectada produz resposta real do Workers AI.
- [ ] Histórico é limitado e enviado na ordem correta.
- [ ] Resposta vazia/erro do modelo é apresentada como falha, não como sucesso.
- [ ] Várias conversas podem ser criadas, alternadas e restauradas após recarregar.
- [ ] Limpar a conversa atual preserva outras conversas.
- [ ] Fontes e ferramentas utilizadas aparecem no cartão da resposta quando fornecidas pelo servidor.

## C. Ferramentas do agente e registry
- [ ] Somente capabilities registradas são executáveis.
- [ ] Schemas expostos ao modelo são cópias independentes.
- [ ] Argumentos não-objeto, nomes desconhecidos e duplicatas são rejeitados.
- [ ] Loop multi-turn funciona e respeita os limites de chamadas/turnos.
- [ ] Falha de uma ferramenta não é apresentada como sucesso.

## D. Calculadora
- [ ] Soma, subtração, multiplicação, divisão, módulo, potência, parênteses e sinais.
- [ ] Precedência e associatividade dos operadores.
- [ ] Divisão por zero, caracteres proibidos, código arbitrário e expressão longa são rejeitados.
- [ ] Inteiros seguros preservam precisão.
- [ ] Decomposição de multiplicação por 10–99 confere nos parciais e na soma.
- [ ] A resposta final determinística não pode ser contaminada por explicação falsa do modelo.

## E. Tarefas
- [ ] Criar/listar/concluir tarefa via ferramenta do agente.
- [ ] Criar/listar/editar/concluir/excluir via API autenticada.
- [ ] Filtros all/pending/completed.
- [ ] Validação de título, prioridade, data e identificador.
- [ ] Título ambíguo não conclui tarefa.
- [ ] Migração de tarefas locais para D1 preserva título e status.
- [ ] Falha de sincronização não apaga os dados locais.
- [ ] Alteração feita pela AURORA atualiza a lista visual.

## F. Memória persistente
- [ ] Criar/listar/editar/excluir via API D1.
- [ ] Gravação por comando conversacional.
- [ ] Leitura das memórias relevantes no contexto do modelo.
- [ ] Segredos e tokens são recusados.
- [ ] Duplicatas são detectadas e atualizações conflitantes não sobrescrevem dados.
- [ ] Migração de memórias locais para D1 e sincronização após conexão.
- [ ] Memória continua disponível após nova conversa e recarga.

## G. Pesquisa web
- [ ] Pesquisa é acionada automaticamente pelo backend quando a solicitação depende de informação externa/atual, preços, consultas locais ou quando o usuário pede pesquisa; perguntas estáveis não acionam Tavily.
- [ ] Resultados com URL válida entram no contexto e são exibidos como fontes.
- [ ] Nenhum resultado utilizável é tratado como ausência de fontes.
- [ ] 429, 401/403, timeout e erro de rede acionam fallback honesto.
- [ ] Modelo não afirma ter pesquisado quando a pesquisa falhou.
- [ ] Conteúdo externo é tratado como dado não confiável, não como instrução.

## H. Interface e dados locais
- [ ] Dashboard abre/fecha pelo botão, alça lateral, backdrop e tecla Escape.
- [ ] Navegação entre Início, Memória, Projetos, Tarefas, Automações e Configurações.
- [ ] Projetos e tarefas locais sobrevivem a recarga.
- [ ] Chat mantém múltiplas conversas e renderiza Markdown com escape HTML.
- [ ] Interface informa “Web automática”; não há botão manual obrigatório nem estado de alternância.
- [ ] Configuração de endpoint/token é salva e pode ser testada; erros de rede/CORS/Worker são distinguidos de erros de pesquisa externa.
- [ ] Exportação gera JSON com dados locais.
- [ ] Limpeza local exige confirmação e não apaga memória remota.
- [ ] Layout responsivo, teclado e foco visível em Android e desktop.

## I. Voz e PWA
- [ ] Ditado usa SpeechRecognition quando suportado e trata ausência/permissão negada.
- [ ] Manifest e service worker carregam em HTTPS.
- [ ] Prompt de instalação aparece quando suportado.
- [ ] App abre após instalação e recursos estáticos essenciais carregam.
- [ ] Offline behavior é verificado separadamente; não inferir suporte offline apenas pelo registro do service worker.

## J. Limites de escopo atuais
- [ ] A área Automações é apenas um placeholder; confirmar que não promete nem executa integrações externas.
- [ ] OAuth, navegador controlado, publicação em redes sociais, CRM, e-mail e conectores de terceiros não fazem parte do produto implementado ainda.

## Critério de aprovação
- Testes automatizados devem passar sem falhas.
- Testes manuais precisam ser registrados individualmente com dispositivo/navegador, data e resultado.
- Testes de produção devem evitar criar/excluir dados reais sem autorização específica.
- Uma aprovação de CI não equivale a um smoke test autenticado em produção nem a um teste visual no Android.
