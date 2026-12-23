# Implantação (deploy)

Como a homologação e a produção vão ao ar (E28, E81). Decisões em `decisoes.md` (E81); backup em `backup.md`.

## Como funciona

- **Homologação:** cada merge na `main` vai ao ar sozinho, depois que o CI da `main` passa.
- **Produção:** uma tag `v*` (ex.: `v1.0.0`) vai ao ar, com backup e migração antes. Ainda não há servidor de produção (D8, D14).
- O deploy roda num **runner próprio do GitHub instalado no servidor** (`.github/workflows/implantar.yml`). Ele não gasta minutos do GitHub e monta a imagem ali mesmo. O GitHub não guarda segredo nenhum, e o servidor não guarda chave nem token do GitHub além do registro do runner. O código chega pelo `actions/checkout`, com o token temporário de cada execução.
- O runner chama `infra/deploy/implantar.sh <ambiente>`, nesta ordem:
  1. monta as imagens `migrar` e `app` (`Dockerfile`);
  2. só na produção: `backup agora` (`backup.md`);
  3. aplica as migrações com a imagem nova, e com elas as permissões do usuário do app (E94);
  4. troca o app e espera o `/api/saude` responder.
- Se o backup ou a migração falham, o app que está no ar **nem é tocado**. Se o app novo não responde em 2 minutos, **volta sozinho** a versão anterior. Nos dois casos, o job fica vermelho na aba Actions.
- Na frente de tudo fica o **Caddy** (`infra/deploy/Caddyfile`), com HTTPS automático e a senha da homologação. Enquanto não há domínio (D14), o endereço é do **sslip.io**, que transforma o IP em nome: `homolog.203-0-113-10.sslip.io` aponta para `203.0.113.10`. Ele também limita o tamanho do que o navegador manda: 11 MB no geral e 2 KB nas “Mais lidas” (E89). Se o limite da Mídia (`midia.tamanho_maximo_bytes`) passar de 10 MB, aumente o `max_size` no `Caddyfile` junto.
- Na homologação, os arquivos ficam num **MinIO** e os e-mails num **Mailpit**, no próprio servidor, até haver R2 (D3) e SMTP (D2).

| Endereço | O que é |
|---|---|
| `https://<SITE_HOST>` | o site e o painel |
| `https://<SITE_HOST>/mailpit` | os e-mails enviados (convites, avisos) |
| `https://<SITE_HOST>/arquivos/...` | imagens e PDFs |
| `https://<SITE_HOST>/api/saude` | `status`, `banco` e `versao` (o commit no ar) |

## Primeira vez: preparar a VPS da homologação

VPS da Oracle Cloud (Ubuntu 24.04, ARM, 1 OCPU, 6 GB, Docker instalado). Rode os comandos por SSH, com o seu usuário.

### 1. Abrir as portas 80 e 443 na Oracle

No console da Oracle: **Networking › Virtual Cloud Networks ›** a rede da VPS **› Security Lists › Default › Add Ingress Rules**:

- origem `0.0.0.0/0`, TCP, porta de destino `80`;
- origem `0.0.0.0/0`, TCP, porta de destino `443`.

O Ubuntu da Oracle também fecha as portas no próprio firewall (iptables). Abra as duas e grave:

```sh
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

A porta 22 (SSH) já vem aberta. Não abra outras: o banco, o MinIO e o Mailpit não têm porta para fora.

### 2. Memória de troca (swap)

O `next build` usa 2 a 3 GB com o site no ar. Uma área de troca evita que ele pare por falta de memória:

```sh
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### 3. Usuário do runner e pasta dos segredos

```sh
sudo useradd -m -s /bin/bash github-runner
sudo usermod -aG docker github-runner
sudo mkdir -p /opt/sintravc
sudo chown github-runner: /opt/sintravc && sudo chmod 700 /opt/sintravc
```

Quem está no grupo `docker` tem o mesmo poder que o root no servidor. Por isso o runner tem usuário próprio, só para isso.

### 4. Arquivos do ambiente

São dois (E94). O app recebe só o primeiro; o segundo tem os segredos do administrador do banco e do backup, e só a migração e o backup leem. O deploy para se faltar um deles ou se um segredo do segundo estiver no primeiro.

```sh
sudo -iu github-runner
nano /opt/sintravc/homolog.env      # cole o infra/deploy/ambiente.exemplo e preencha
nano /opt/sintravc/homolog.admin.env   # cole o infra/deploy/ambiente.admin.exemplo e preencha
chmod 600 /opt/sintravc/homolog.env /opt/sintravc/homolog.admin.env
```

- `SITE_HOST` e `URL_SITE`: o IP público da VPS com hífens (console da Oracle › Instances).
- Senhas: gere cada uma com `openssl rand -hex 24`. A do usuário do app vai dentro da `DATABASE_URL`; a do administrador, na `POSTGRES_PASSWORD` e dentro da `DATABASE_URL_ADMIN`; a do MinIO também no `S3_CHAVE_SECRETA`.
- `BETTER_AUTH_SECRET`: `openssl rand -base64 32`, só desta homologação (E36).
- `SENHA_HASH`, entre aspas simples:

  ```sh
  docker run --rm caddy:2.10.2-alpine caddy hash-password --plaintext 'a senha da homologação'
  ```

Ainda como `github-runner`, continue no passo 5.

### 5. Instalar o runner

No GitHub: **Settings › Actions › Runners › New self-hosted runner › Linux › ARM64**. Copie de lá os comandos de **Download** (a versão e o hash mudam) e rode na pasta `~/actions-runner`. No **Configure**, use o token que a página mostra (é de uso único e vence em 1 hora) com o rótulo do ambiente:

```sh
./config.sh --url https://github.com/Rafael-Rodrigues-Souza/Sintravc-sistema --token <TOKEN-DA-PÁGINA> \
  --name oracle-homolog --labels sintravc-homolog --unattended
exit   # volta para o seu usuário
```

Como serviço, para voltar sozinho quando a VPS reinicia:

```sh
sudo bash -c "cd /home/github-runner/actions-runner && ./svc.sh install github-runner; ./svc.sh start; ./svc.sh status"
```

Em **Settings › Actions › Runners**, o `oracle-homolog` aparece como **Idle**.

### 6. Primeiro deploy

Um merge na `main` (ou **Actions › Implantar › Run workflow**) põe a homologação no ar. A primeira vez demora mais (baixa as imagens e monta tudo). Depois, abra `https://<SITE_HOST>`: o navegador pede o usuário e a senha da homologação. O certificado sai sozinho no primeiro acesso.

Crie a primeira conta do painel pelo próprio servidor:

```sh
sudo -iu github-runner
homolog() { docker compose -f ~/actions-runner/_work/Sintravc-sistema/Sintravc-sistema/infra/deploy/compose.yml --env-file /opt/sintravc/homolog.env --env-file /opt/sintravc/homolog.admin.env "$@"; }
homolog --profile implantar run --rm migrar pnpm criar-admin --email ana@exemplo.com --nome "Ana Souza"
```

O convite chega em `https://<SITE_HOST>/mailpit`.

**Antes do merge da #2**, um gatilho temporário no `implantar.yml` (push nas branches `2-implantar` e `teste-implantar-*`) fez o primeiro deploy e os testes de falha pelo próprio runner, sem clonar o repositório na VPS. Ele saiu antes do merge: hoje só a `main`, as tags e o disparo manual fazem deploy.

## No dia a dia

Os comandos abaixo rodam como `github-runner`, com a função `homolog` do passo 6 (cole de novo a cada sessão, ou ponha no `~/.bashrc`).

| Para | Comando |
|---|---|
| ver o que está rodando | `homolog ps` |
| ver os logs do site | `homolog logs -f --tail 100 app` |
| reiniciar o site | `homolog restart app` |
| abrir o banco | `homolog exec postgres psql -U sintravc` |

### Ligar e desligar a senha da homologação

Para testar a prévia do link no WhatsApp, por exemplo:

1. Em `/opt/sintravc/homolog.env`, deixe `SENHA_HASH=` (vazio). Guarde o valor antigo.
2. `homolog up -d caddy`. O site abre sem senha, e o Mailpit fecha (os convites têm link de acesso).
3. Depois do teste, volte o valor antigo e rode `homolog up -d caddy` de novo. Não deixe desligada: a homologação tem dados de teste e não é indexada, mas qualquer pessoa com o link entra.

### Voltar a versão anterior à mão

```sh
docker tag sintravc-homolog:anterior sintravc-homolog:no-ar
homolog up -d --wait --force-recreate --no-deps app
```

A migração não volta: o código antigo roda sobre o banco novo. Por isso as migrações só acrescentam (coluna nova, tabela nova); apagar ou renomear vem numa versão seguinte, quando ninguém mais usa.

### Tirar o administrador do app (uma vez só, E94)

Para um servidor que já estava no ar com o app entrando como administrador. Faça **pouco antes** do merge que traz a E94, como `github-runner`:

1. Copie o arquivo atual, para poder voltar: `cp -p /opt/sintravc/homolog.env /opt/sintravc/homolog.env.antes`.
2. Crie o `/opt/sintravc/homolog.admin.env` pelo modelo `infra/deploy/ambiente.admin.exemplo`. A `POSTGRES_PASSWORD` é **a mesma de hoje**, e a `DATABASE_URL_ADMIN` é igual à `DATABASE_URL` de hoje. Proteja com `chmod 600`.
3. No `homolog.env`, apague a linha `POSTGRES_PASSWORD`, gere uma senha nova (`openssl rand -hex 24`) e troque a `DATABASE_URL` por `postgres://sintravc_app:<senha nova>@postgres:5432/sintravc`.
4. **Não reinicie nem recrie o app até o deploy:** o usuário novo só passa a existir na migração. O que está no ar continua com a conexão antiga.
5. Faça o merge. O deploy cria o usuário, passa a fila para ele sem perder os agendamentos e troca o app.
6. Confira: `homolog exec postgres psql -U sintravc -c "SELECT DISTINCT usename FROM pg_stat_activity WHERE datname = 'sintravc'"` mostra o `sintravc_app` (o `sintravc` é a própria consulta).
7. Apague a cópia do passo 1, que tem a senha do administrador: `rm /opt/sintravc/homolog.env.antes`.

Se a versão nova não ficar saudável, o deploy volta sozinho para a anterior, que também funciona com o usuário do app.

## Produção

Mesmo caminho, com três diferenças:

- arquivos `/opt/sintravc/producao.env` e `/opt/sintravc/producao.admin.env` (E94). No primeiro, `AMBIENTE=producao`, `INDEXAR_SITE=true`, `SENHA_HASH=` vazio, `COMPOSE_PROFILES=backup`, R2 (D3) e SMTP (D2). No segundo, o administrador do banco e o backup (`backup.md`, #103);
- runner com `--labels sintravc-producao`;
- vai ao ar com uma tag: `git tag v1.0.0 && git push origin v1.0.0`.

Guarde a `BETTER_AUTH_SECRET` da produção fora do servidor, junto com a chave do backup (E36).

## Cloudflare (#117, depois da D14)

Com o domínio e a conta no Cloudflare, a #117 troca a entrada: Cloudflare Tunnel (sem porta 80 e 443 abertas, o servidor só recebe pelo Cloudflare), HTTPS pelo Cloudflare, `cf-connecting-ip` em `src/lib/acesso/ip.ts` e o endereço definitivo. O Caddy continua atrás do túnel, com a senha da homologação.
