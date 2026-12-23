# SINTRAVC 2.0

Site público, Painel de gestão e Área do associado do SINTRAVC (Sindicato dos Rodoviários de Vitória da Conquista).

A especificação está em [`docs/spec.md`](docs/spec.md). As regras para quem desenvolve estão no [`CLAUDE.md`](CLAUDE.md).

## O que precisa estar instalado

- **Node 22.23.5** (`.nvmrc`). Com o nvm-windows: `nvm install 22.23.5` e `nvm use 22.23.5`.
- **pnpm 10**: `corepack enable pnpm` ou `npm i -g pnpm@10`.
- **Docker Desktop**, com WSL2.

## Rodar no computador (jeito padrão)

Os serviços rodam no Docker e o app roda direto no Windows. É mais rápido do que montar a pasta do Windows dentro de um container.

```sh
cp .env.example .env.local   # os valores já apontam para localhost
pnpm install
docker compose up -d         # Postgres, Mailpit e MinIO (cria o bucket sozinho)
pnpm dev                     # aplica as migrações e sobe http://localhost:3000
```

| O quê | Endereço |
|---|---|
| Site | http://localhost:3000 |
| Painel | http://localhost:3000/painel |
| Saúde (app + banco) | http://localhost:3000/api/saude |
| Caixa de e-mails (Mailpit) | http://localhost:8025 |
| Console de arquivos (MinIO) | http://localhost:9001 (usuário `sintravc`, senha `sintravc-segredo`) |
| Postgres | `localhost:5432` (usuário, senha e banco: `sintravc`) |

Para parar: `docker compose down`. Para apagar também os dados: `docker compose down -v`.

## Rodar o app também em container (jeito alternativo)

```sh
docker compose --profile app up --build
```

O compose já troca os endereços para a rede interna (`postgres`, `mailpit`, `minio`); não precisa mudar o `.env.local`. A URL pública dos arquivos continua em `localhost:9000`, porque quem abre é o navegador. Os comandos rodam dentro do container:

```sh
docker compose exec app pnpm teste:email --para teste@exemplo.com
docker compose exec app pnpm teste:arquivo
```

## Comandos

| Comando | O que faz |
|---|---|
| `pnpm dev` | Aplica as migrações e sobe o app em modo de desenvolvimento |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | O mesmo que o CI roda em todo PR. `pnpm test` precisa do Postgres ligado |
| `pnpm test:unidade` | Só os testes que não usam o banco |
| `pnpm test:e2e` | Testes de ponta a ponta no navegador (Playwright; veja abaixo) |
| `pnpm dev:pessoas-teste` | Só em desenvolvimento: cria um ADM, uma pessoa da Comunicação e uma do Atendimento para entrar no painel (veja abaixo) |
| `pnpm dev:*-exemplo` | Só em desenvolvimento: dados de exemplo para ver as telas com conteúdo (veja “Dados de exemplo”) |
| `pnpm db:gerar` | Gera uma migração a partir de `src/lib/db/schema` |
| `pnpm db:migrar` | Aplica as migrações pendentes com o administrador do banco (`DATABASE_URL_ADMIN`) e as permissões do usuário do app (`DATABASE_URL`, E94) |
| `pnpm db:studio` | Abre o Drizzle Studio |
| `pnpm teste:email --para x@y` | Envia um e-mail de teste (aparece no Mailpit) |
| `pnpm teste:arquivo` | Envia um arquivo de teste e imprime a URL pública |
| `pnpm criar-admin --email x@y --nome "Nome"` | Cria o convite de um Administrador geral, imprime o link e envia o e-mail (veja abaixo) |

## Primeiro Administrador geral

O primeiro ADM nasce por um comando, igual em desenvolvimento, homologação e produção (E33). Não use SQL manual.

```sh
pnpm criar-admin --email ana@sintravc.org.br --nome "Ana Souza"
```

- O comando cria a pessoa (Administrador geral, pendente) e um convite de 48 h, registra a ação na Atividade, imprime o link e o envia por e-mail. Em desenvolvimento, o e-mail aparece no Mailpit (http://localhost:8025).
- `--sem-email`: faz tudo, menos enviar o e-mail; só imprime o link. Use quando o SMTP ainda não estiver pronto e entregue o link à pessoa por um canal seguro.
- Se o e-mail for inválido ou já estiver cadastrado (sem diferenciar maiúsculas), o comando recusa e não cria nada. Se o envio do e-mail falhar, nada fica gravado e o comando pode ser rodado de novo.
- O link usa `URL_SITE` (no `.env.local`). Com o app em container: `docker compose exec app pnpm criar-admin …`.
- O link abre a tela de aceite (`/painel/convite/…`): a pessoa cria a senha, ativa as duas etapas pelo QR code e guarda os 8 códigos de recuperação. O link vale até o fim do aceite; reabrir antes disso recomeça do zero (E37).

## Convidar pela tela

Depois do primeiro ADM, os convites saem por **Equipe e perfis → Convidar pessoa** (só o Administrador geral). Na Fase 1, os perfis são Administrador geral, ADM Comunicação, ADM Atendimento, Comunicação e Atendimento (E65, E66). Os serviços de cada pessoa do Atendimento são marcados no próprio serviço, em Serviços. Em desenvolvimento, abra o e-mail no Mailpit (http://localhost:8025) e siga o botão “Criar minha senha”.

## Entrar no painel em desenvolvimento

Para não precisar passar pelo convite, use as pessoas de teste. O comando recusa rodar com `NODE_ENV=production`.

```sh
pnpm dev:pessoas-teste            # cria as que faltam: adm@sintravc.local (ADM), com@sintravc.local (Comunicação) e atd@sintravc.local (Atendimento)
pnpm dev:pessoas-teste --recriar  # apaga as três e cria de novo, com segredos novos
```

1. O comando imprime, para cada pessoa, o e-mail, a senha, o segredo das duas etapas, os códigos de recuperação e um QR code.
2. No celular, abra um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, Authy…), escolha adicionar conta e leia o QR code. Se o terminal não mostrar o QR direito, digite o segredo à mão (tipo "baseado em tempo").
3. Abra http://localhost:3000/painel/entrar, informe o e-mail e a senha e, depois, o código de 6 números do aplicativo.

Regras que valem também aqui: 5 tentativas erradas (senha ou código) bloqueiam a conta por 15 minutos, e a sessão acaba depois de 2 h sem uso ou 12 h após o login.

## Dados de exemplo (só em desenvolvimento)

Comandos para ver as telas com conteúdo no banco de desenvolvimento. Nenhum roda com `NODE_ENV=production`, e rodar de novo não duplica nada. Os textos são de mentira, de propósito, ou trazem o marcador “[Conteúdo a definir pelo sindicato]” onde o conteúdo é do sindicato.

| Comando | O que cria |
|---|---|
| `pnpm dev:noticias-exemplo` | Notícias “[Exemplo]”, com e sem capa, em várias categorias (#15) |
| `pnpm dev:documentos-exemplo` | Editais e acordos “[Exemplo]”, com prazos em aberto e vencidos (#16) |
| `pnpm dev:home-exemplo` | Um carrossel com um slide de cada tipo, incluindo duas Chamadas (#75). Rode antes o `dev:noticias-exemplo` |
| `pnpm dev:beneficios-exemplo` | Parceiros “(exemplo)” em Benefícios: no site, agendado, vencendo, arquivado e vencido (#19) |
| `pnpm dev:parceiros-varrer` | Roda uma vez a varredura diária dos parceiros (T06), sem esperar a meia-noite |
| `pnpm dev:servicos-exemplo` | Os 5 serviços do sindicato (Marcação de exames como indisponível), com horários de exemplo (#81). Com `atd@sintravc.local` criado, ela vira responsável pelos dois salões. Rode antes o `dev:pessoas-teste` |

## Testes

- `pnpm test` roda os testes de unidade e os de integração. Os de integração (`*.int.test.ts`) usam um banco próprio, `sintravc_teste`, que é apagado e recriado a cada rodada. O banco de desenvolvimento não é tocado: a Atividade não deixa apagar nada (RN18).
- Por padrão, o banco de teste fica no mesmo Postgres de `DATABASE_URL`, com o sufixo `_teste`. Para usar outro, defina `DATABASE_URL_TESTE` (o usuário do app) e `DATABASE_URL_ADMIN` (quem cria o banco). Os testes rodam com o usuário do app, sem poderes de administrador (E94).
- `pnpm test:e2e` compila o app numa pasta própria (`.next-e2e`, sem atrapalhar o `pnpm dev`), sobe na porta 3100 com o banco `sintravc_e2e` (recriado a cada rodada) e testa no Chromium o login, o bloqueio, o menu por perfil, o 403, a sessão expirada e o convite do e-mail ao painel. O convite chega pelo Mailpit: suba o compose antes (`docker compose up -d`). Na primeira vez, instale o navegador: `pnpm exec playwright install chromium`.
- Os testes marcados com `@responsivo` rodam também em cada perfil de `RESPONSIVO` (celulares, tablets e iPads em pé e deitados, notebook e computador, todos no Chromium), um projeto do Playwright por perfil. O CI roda todos. No computador, rode um perfil de cada vez, com um worker: `pnpm test:e2e --project=celular --workers=1` (ou `--project=chromium` para o desktop com a varredura da janela). Para um arquivo só, junte o caminho: `pnpm test:e2e e2e/responsivo.spec.ts --project=tablet-em-pe`.

## Chave do acesso (`BETTER_AUTH_SECRET`)

Assina os cookies e criptografa os segredos das duas etapas. Use uma chave diferente em cada ambiente, com 32 caracteres ou mais:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

**Em produção, guarde a chave fora do servidor, como a chave do backup (E27, E36).** Se ela se perder, toda a equipe precisa refazer as duas etapas.

## Homologação e produção: SMTP e R2 reais

O código é o mesmo. Só os valores das variáveis mudam (E32). O `.env.example` traz um exemplo comentado de cada uma:

- **E-mail (D2):** `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE=true` (porta 465), `SMTP_USUARIO`, `SMTP_SENHA`, `EMAIL_REMETENTE`.
- **Arquivos (D3, Cloudflare R2):** `S3_ENDPOINT=https://<conta>.r2.cloudflarestorage.com`, `S3_REGIAO=auto`, `S3_FORCAR_CAMINHO=false`, as chaves do token R2 e `S3_URL_PUBLICA` com o domínio público do bucket.

Se faltar alguma variável, o app para com uma mensagem que diz qual variável falta.

## Tema e componentes

- Os tokens do Figma (coleção “SINTRAVC 2.0”, modos Claro e Escuro) estão em `src/app/globals.css`. Uma variável `grupo/nome` do Figma vira `--grupo-nome` no CSS e a classe `bg-grupo-nome` (ou `text-…`, `border-…`) no Tailwind.
- Os estilos de texto 2.0 viram utilitários: `texto-botao`, `texto-corpo`, `texto-titulo-secao`…
- Componentes: `Button` (Botão 2.0: `primario`, `secundario`, `sobre-escuro`, `marinho`, `perigo`), `Input`, `Label` e `Campo` (Campo 2.0, com ajuda e erro) em `src/components/ui`.
