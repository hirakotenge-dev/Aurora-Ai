# AURORA AI

Aplicativo PWA pessoal, desenvolvido para Android com ferramentas gratuitas.

## Arquitetura atual
- `index.html`: interface PWA, conversa, memória local, projetos, tarefas e configurações.
- `manifest.json`: metadados de instalação.
- `sw.js`: cache offline e atualização da PWA.
- `worker.js`: backend Cloudflare Worker, autenticação, inferência e API de memória persistente.
- `wrangler.toml`: configuração do Worker e vínculo Workers AI.

## Interface
Publicada pelo GitHub Pages:
https://hirakotenge-dev.github.io/Aurora-Ai/

## Backend de IA
Worker publicado: `aurora-ai-api`
Endpoint: https://aurora-ai-api.hirakotenge.workers.dev

Modelo configurado: `@cf/zai-org/glm-4.7-flash`

O Worker exige Bearer token, valida a origem CORS autorizada, limita o histórico e não registra o conteúdo das conversas. A memória persistente usa Cloudflare D1 no plano gratuito, vinculada como `MEMORY`; a API autenticada oferece leitura, gravação e exclusão de memórias. A chave `AURORA_ACCESS_KEY` permanece como segredo na Cloudflare e nunca deve ser commitada neste repositório.

O endpoint `/health` verifica autenticação e configuração. O endpoint `/chat` encaminha mensagens ao Workers AI. No aplicativo, use **Configurações → Testar servidor** para verificar autenticação e inferência real. A tela **Memória** sincroniza notas com o backend quando conectado; sem conexão, as notas ficam apenas no dispositivo.

## Custos e limites
O projeto mantém como meta orçamento inicial de R$ 0. D1 no Workers Free inclui limites diários de leitura e gravação e armazenamento total; ao exceder os limites, consultas podem falhar até o reset diário. Não mude para plano pago para contornar limites sem autorização explícita. Confira as franquias vigentes no painel da Cloudflare. Não habilite serviços pagos sem decisão explícita.

## Capacidades e pendências
- Conversa com o modelo: backend implantado; o teste completo pelo dispositivo ainda depende da chave configurada localmente.
- Pesquisa na internet em tempo real: ainda não integrada. Tavily está em avaliação como possível provedor com plano gratuito; não há chave nem integração configurada.
- Memória: sincronizada com Cloudflare D1; o chat inclui automaticamente as memórias salvas no contexto do modelo. Memórias inseridas antes desta atualização no armazenamento local não são enviadas automaticamente ao servidor.
- Voz: há ditado do navegador quando suportado; respostas faladas ainda não estão implementadas.
- Integrações externas e automações no próprio app: pendentes.

## Desenvolvimento e segurança
- Android + ChatGPT + GitHub + GitHub Pages + Cloudflare Workers/Workers AI.
- Replit não faz parte do planejamento.
- Nunca publique tokens, senhas ou segredos.
- A configuração do app fica no armazenamento local deste dispositivo.
- Faça alterações pequenas, versionadas e testadas; preserve conversas e configurações existentes.
