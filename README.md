# AURORA AI

Aplicativo PWA pessoal, desenvolvido para Android com ferramentas gratuitas. A arquitetura está sendo construída como um núcleo operacional modular e expansível, sem limitar a AURORA a um único modelo de negócio.

## Arquitetura

- `index.html`: interface PWA, conversa, memória local, projetos, tarefas e configurações.
- `manifest.json`: metadados de instalação.
- `sw.js`: cache offline e atualização da PWA.
- `worker.js`: backend Cloudflare Worker, autenticação, inferência, memória e API de tarefas.
- `src/agent/capability-registry.mjs`: registro allowlisted de capacidades, schemas expostos ao modelo e despacho dos handlers no servidor.
- `tests/`: testes automatizados do registro e do Worker.
- `wrangler.toml`: configuração do Worker, Workers AI e D1.

## Interface e backend

Frontend publicado pelo GitHub Pages:
https://hirakotenge-dev.github.io/Aurora-Ai/

Worker:
`aurora-ai-api`

Endpoint:
https://aurora-ai-api.hirakotenge.workers.dev

Modelo Workers AI:
`@cf/zai-org/glm-4.7-flash`

O Worker exige Bearer token, valida a origem CORS autorizada, limita o histórico e não registra o conteúdo das conversas. A chave `AURORA_ACCESS_KEY` permanece como segredo na Cloudflare e nunca deve ser commitada neste repositório.

## Memória e tarefas

A memória persistente usa Cloudflare D1 pelo binding `MEMORY`. As memórias relevantes são carregadas no contexto do modelo. A API autenticada oferece operações de leitura, gravação e exclusão.

A tabela `tasks` armazena tarefas persistentes. O backend oferece endpoints autenticados para listar, criar, atualizar e excluir tarefas. O agente também dispõe das capacidades `create_task`, `list_tasks` e `complete_task`; ações que alteram tarefas devem respeitar a intenção explícita do usuário e não devem ser inferidas de brainstorming.

## Núcleo de capacidades e execução agentic

O registro modular separa os schemas visíveis ao modelo dos handlers executados no servidor. Apenas capacidades explicitamente registradas podem ser chamadas.

Capacidades atualmente registradas:
- `calculate`: avaliação restrita de expressões aritméticas; não executa JavaScript nem comandos.
- `create_task`: cria uma tarefa persistente após pedido explícito.
- `list_tasks`: consulta tarefas persistentes.
- `complete_task`: conclui uma tarefa pelo título exato e único.

O loop agentic permite turnos sucessivos de decisão e execução, para que o modelo possa usar o resultado de uma ferramenta ao decidir se precisa de outra. Limites atuais por mensagem:
- Até 4 chamadas de ferramentas no total.
- Até 4 turnos de inferência com ferramentas.
- Uma chamada final sem ferramentas é usada quando o limite é atingido e o modelo ainda solicita ferramentas.

Esses limites controlam consumo e evitam ciclos indefinidos. A execução atual é síncrona dentro da requisição; tarefas longas recuperáveis, execução em segundo plano e retomada após falhas ainda não estão implementadas.

## Pesquisa na internet

Quando a pesquisa é solicitada na interface, o Worker consulta Tavily e fornece resultados e URLs ao modelo como contexto não confiável. A integração aceita a secret `TAVILY_API_KEY`; sem ela, utiliza o modo keyless disponível. Limites temporários do provedor (por exemplo, HTTP 429) são tratados com fallback: a conversa continua, mas a AURORA deve informar que não conseguiu confirmar informações atuais e não pode alegar que pesquisou.

## Custos e limites

O projeto mantém como meta orçamento inicial de R$ 0. Workers AI, D1 e serviços auxiliares possuem quotas e limites gratuitos sujeitos a alteração. Ao exceder uma quota, chamadas podem falhar ou aguardar o reset. Não mude para plano pago nem habilite serviços cobrados sem autorização explícita. Confira as franquias vigentes no painel da Cloudflare.

## Capacidades pendentes

- Conectores OAuth e integrações com serviços externos.
- Navegação e operação de sites por browser agent, com autorização e controles de segurança.
- Aprovação humana para ações externas sensíveis.
- Execução durável de tarefas longas, fila, retry e recuperação.
- Módulos configuráveis para processos empresariais, marketing, clientes e outras áreas.
- Voz e respostas faladas integradas.
- Observabilidade e trilha de auditoria mais abrangentes.

A adoção do Cloudflare Agents SDK/Durable Objects deve ser avaliada como evolução arquitetural separada; não é requisito para o registro modular e o loop limitado já existentes.

## Testes e publicação

Execute a suíte com Node.js 22:

```bash
node --test tests/*.test.mjs
```

O workflow GitHub Actions `AURORA Worker tests` executa a mesma suíte em pull requests.

A branch `architecture/modular-agent-core` contém a integração do registro e do loop multi-turn. A alteração precisa ser revisada e integrada antes de chegar à produção. Nenhum deploy do Worker ou GitHub Pages é acionado por este trabalho de branch.

## Desenvolvimento e segurança

- Android + GitHub + GitHub Pages + Cloudflare Workers/Workers AI.
- Replit não faz parte do planejamento.
- Nunca publique tokens, senhas ou segredos.
- A configuração do app fica no armazenamento local deste dispositivo.
- Faça alterações pequenas, versionadas e testadas; preserve conversas e configurações existentes.
- Não trate um teste automatizado como substituto de um teste real no dispositivo ou de uma validação de integração externa.
