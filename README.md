# AURORA AI — PWA inicial

Versão 0.1 da interface instalável da AURORA AI.

## Arquivos
- `index.html`: interface, navegação, conversa local, listas e ditado por voz.
- `manifest.json`: metadados de instalação PWA.
- `sw.js`: cache básico para abrir a interface offline após a primeira visita.
- `icon.svg`: ícone.

## Como testar
Abra `index.html` em um servidor local ou publique os arquivos em um serviço HTTPS estático.

## Como instalar no Android
Depois de publicar em HTTPS, abra o endereço no Chrome e escolha **Instalar app** ou **Adicionar à tela inicial**.

## Limitações atuais
Esta versão não está conectada a um modelo de IA, backend, Notion, e-mail ou automações externas. A conversa demonstra o fluxo local. Memórias, projetos e tarefas são armazenados no `localStorage` do navegador e não sincronizam entre dispositivos. O botão de voz usa a API de reconhecimento de fala disponível no navegador e depende de permissão e suporte.

## Segurança
Não coloque chaves de API, senhas ou credenciais neste frontend. Uma futura integração de IA deve passar por um backend com autenticação e gestão segura de segredos.
