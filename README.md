# AURORA AI

Aplicativo PWA pessoal, desenvolvido com foco em uso no Android e ferramentas gratuitas.

## Estrutura
- `index.html`: interface PWA, conversa, memória, projetos, tarefas e configuração da conexão.
- `manifest.json`: metadados de instalação.
- `sw.js`: cache offline.
- `worker.js`: backend Cloudflare Worker com autenticação e chamada ao modelo Workers AI.
- `wrangler.toml`: configuração do Worker e vínculo `AI`.

## Publicação da interface
A interface estática é publicada pelo GitHub Pages:
`https://hirakotenge-dev.github.io/Aurora-Ai/`

## Backend de IA (Cloudflare Workers)
1. Crie um Worker chamado `aurora-ai-api` e publique o conteúdo de `worker.js`.
2. Configure o vínculo Workers AI com o nome `AI` (o arquivo `wrangler.toml` documenta essa configuração).
3. Crie um segredo chamado `AURORA_ACCESS_KEY` no painel do Worker. Use uma chave aleatória longa, com pelo menos 32 caracteres.
4. No aplicativo, em Configurações, informe a URL HTTPS do Worker e a mesma chave. A chave não deve ser colocada neste repositório.
5. Use “Testar servidor” antes de enviar mensagens.

O Worker aceita apenas a origem do GitHub Pages deste projeto, exige Bearer token, valida o tamanho do histórico e não registra mensagens.

## Modelo e franquia
O backend está preparado para `@cf/zai-org/glm-4.7-flash`. A Cloudflare informa uma franquia gratuita diária de 10.000 Neurons para Workers AI; limites e disponibilidade podem mudar. Ao esgotar a franquia, as inferências podem falhar até a reposição diária. Não habilite cobrança paga para este projeto sem decisão explícita.

## Segurança
- Nunca publique chaves ou tokens no GitHub.
- A chave de acesso do app é um segredo compartilhado; use uma chave forte e não a reutilize em outros serviços.
- O valor digitado no app fica salvo no armazenamento local do navegador deste dispositivo.
- Não existe autenticação individual por usuário nesta versão; revogue/rotacione a chave se o dispositivo for perdido ou compartilhado.

## Estado
A interface ainda funciona em modo local quando o backend não está configurado. A conexão real só fica ativa após publicar e configurar o Worker.
