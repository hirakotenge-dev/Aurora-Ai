# AURORA AI

Aplicativo PWA pessoal, desenvolvido para Android com ferramentas gratuitas.

## Arquitetura atual
- `index.html`: interface PWA, conversa, memória local, projetos, tarefas e configurações.
- `manifest.json`: metadados de instalação.
- `sw.js`: cache offline e atualização da PWA.
- `worker.js`: código-fonte versionado do backend Cloudflare Worker.
- `wrangler.toml`: configuração do Worker e vínculo Workers AI.

## Interface
Publicada pelo GitHub Pages:
https://hirakotenge-dev.github.io/Aurora-Ai/

## Backend de IA
Worker publicado: `aurora-ai-api`
Endpoint: https://aurora-ai-api.hirakotenge.workers.dev

Modelo configurado: `@cf/zai-org/glm-4.7-flash`

O Worker exige Bearer token, valida a origem CORS autorizada, limita o histórico e não registra o conteúdo das conversas. A chave `AURORA_ACCESS_KEY` permanece como segredo na Cloudflare e nunca deve ser commitada neste repositório.

O endpoint `/health` verifica autenticação e configuração. O endpoint `/chat` encaminha mensagens ao Workers AI. No aplicativo, use **Configurações → Testar servidor** para verificar autenticação e inferência real.

## Custos e limites
O projeto mantém como meta orçamento inicial de R$ 0. A disponibilidade e a franquia gratuita do Workers AI podem mudar; confira o painel da Cloudflare antes de habilitar qualquer cobrança. Não habilite serviços pagos sem decisão explícita.

## Capacidades e pendências
- Conversa com o modelo: backend implantado; o teste completo pelo dispositivo ainda depende da chave configurada localmente.
- Pesquisa na internet em tempo real: ainda não integrada. Tavily está em avaliação como possível provedor com plano gratuito; não há chave nem integração configurada.
- Memória: atualmente local ao navegador, sem sincronização na nuvem.
- Voz: há ditado do navegador quando suportado; respostas faladas ainda não estão implementadas.
- Integrações externas e automações no próprio app: pendentes.

## Desenvolvimento e segurança
- Android + ChatGPT + GitHub + GitHub Pages + Cloudflare Workers/Workers AI.
- Replit não faz parte do planejamento.
- Nunca publique tokens, senhas ou segredos.
- A configuração do app fica no armazenamento local deste dispositivo.
- Faça alterações pequenas, versionadas e testadas; preserve conversas e configurações existentes.
