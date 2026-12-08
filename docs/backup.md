# Backup e restauração

Como funciona o backup do SINTRAVC, como restaurar e onde registrar cada teste de restauração. Decisões: E27 e E76. A tarefa de limpeza (T10), que apaga o que passou do prazo de guarda, está no E76 e roda dentro do app; este documento trata só do backup (T09).

## Como funciona

- Um container próprio, `backup` (`infra/backup/`), roda todo dia às **03h00 da Bahia**.
- Ele faz uma cópia completa do banco (`pg_dump`) e confere se a cópia abre (`pg_restore --list`).
- Depois, criptografa a cópia com a **chave pública** do [age](https://age-encryption.org). O servidor da aplicação só tem a chave pública: nem quem invadir o servidor consegue abrir o backup.
- Por fim, envia a cópia ao servidor de backup do sindicato.
- Aos domingos, copia também os arquivos do armazenamento (imagens e PDFs do R2) para o mesmo servidor.
- Se qualquer passo falhar, o container manda um e-mail para o responsável técnico (`BACKUP_ALERTA_EMAIL`). A última cópia boa de cada posição continua no servidor.

### O que fica no servidor de backup

```
<BACKUP_DESTINO_PASTA>/
  banco/
    diaria-1.dump.age … diaria-7.dump.age    7 diárias (1 = segunda … 7 = domingo)
    semanal-0.dump.age … semanal-3.dump.age  4 semanais (domingo, semana ISO % 4)
    mensal-01.dump.age … mensal-12.dump.age  12 mensais (dia 1 de cada mês)
  arquivos/                                  cópia dos arquivos do R2 (domingo)
```

Os nomes se repetem e cada cópia nova substitui a antiga da mesma posição: é assim que a rotação 7/4/12 acontece sozinha. A data de cada cópia é a data do arquivo no servidor. Cada envio vai primeiro com um nome temporário (`.tmp-…`) e só troca o antigo quando termina, para uma falha no meio não estragar a cópia boa.

Perda máxima: 1 dia de dados no banco (E27). Nos arquivos, até 1 semana, coberta pelo versionamento do bucket (a ligar na #103).

## Comandos

```sh
docker compose --profile backup run --rm backup agora      # backup do banco agora (nas posições de hoje)
docker compose --profile backup run --rm backup arquivos   # só a cópia dos arquivos
docker compose --profile backup up -d backup               # deixa ligado, com o cron das 03h00
docker compose logs backup                                 # o que aconteceu
pnpm teste:backup                                          # teste completo, com o servidor simulado
```

No desenvolvimento, o servidor do sindicato é simulado pelo serviço `servidor-backup-simulado`. Antes do primeiro `backup agora`, gere um par de chaves (veja abaixo) e ponha a chave pública em `BACKUP_CHAVE_PUBLICA`, no `.env.local`.

## Variáveis

| Variável | Para quê |
| --- | --- |
| `DATABASE_URL` | Banco de onde sai a cópia. |
| `BACKUP_CHAVE_PUBLICA` | Chave **pública** do age (`age1…`). |
| `BACKUP_ALERTA_EMAIL` | Quem recebe o aviso de falha (o responsável técnico). |
| `BACKUP_DESTINO_PASTA` | Pasta no servidor de backup (padrão: `sintravc`). |
| `RCLONE_CONFIG_DESTINO_*` | O servidor de backup, como um remoto do rclone chamado `destino`. Com SFTP: `TYPE=sftp`, `HOST`, `USER`, `KEY_FILE` (chave SSH só do backup) e `KNOWN_HOSTS_FILE` (obrigatório em produção). Outros tipos: [documentação do rclone](https://rclone.org/docs/#config-file). |
| `S3_*` | As mesmas do app, para copiar os arquivos. No R2, acrescente `S3_PROVEDOR_RCLONE=Cloudflare`. |
| `SMTP_*`, `EMAIL_REMETENTE` | As mesmas do app, para o e-mail de alerta. |

## A chave do backup

A chave privada **nunca** fica no servidor da aplicação.

1. Num computador de confiança, fora do servidor, gere o par:
   ```sh
   docker run --rm --entrypoint age-keygen sintravc-backup > chave-backup-sintravc.txt
   ```
   O arquivo tem a chave privada (`AGE-SECRET-KEY-…`) e, num comentário, a pública (`age1…`).
2. Ponha só a chave pública em `BACKUP_CHAVE_PUBLICA`, no servidor.
3. Guarde o arquivo em dois lugares: com o responsável técnico (num gerenciador de senhas) e uma cópia com o sindicato (por exemplo, num pendrive no cofre). Sem ela, **nenhum backup pode ser aberto**.
4. Se a chave vazar: gere outra, troque a pública no servidor e rode `backup agora`. As cópias antigas continuam abrindo só com a chave antiga e somem sozinhas com a rotação, em até 12 meses.

## Restauração, passo a passo

Faça sempre num banco **separado** (outro servidor ou outro nome de banco), nunca por cima da produção, a não ser numa recuperação de verdade combinada com o sindicato.

1. **Baixe a cópia** do servidor de backup. Escolha a posição pela data do arquivo (a mais recente costuma ser a `diaria` de hoje ou de ontem):
   ```sh
   rclone copyto destino:sintravc/banco/diaria-2.dump.age ./backup.dump.age
   ```
   (ou `scp`/`sftp` direto do servidor do sindicato).
2. **Abra com a chave privada**, no computador onde ela está:
   ```sh
   age --decrypt --identity chave-backup-sintravc.txt --output backup.dump backup.dump.age
   ```
3. **Confira** se a cópia abre e o que tem dentro:
   ```sh
   pg_restore --list backup.dump | head
   ```
4. **Crie o banco** que vai receber a cópia (Postgres 18):
   ```sh
   psql "postgres://usuario:senha@servidor:5432/postgres" -c "CREATE DATABASE sintravc_restaurado"
   ```
5. **Restaure**:
   ```sh
   pg_restore --no-owner --exit-on-error --dbname "postgres://usuario:senha@servidor:5432/sintravc_restaurado" backup.dump
   ```
6. **Confira os dados**: compare algumas contagens com o banco de origem (ou com o que se espera) e abra o painel apontando para o banco restaurado:
   ```sh
   psql "…/sintravc_restaurado" -c "SELECT count(*) FROM parametro" -c "SELECT count(*) FROM atividade" -c "SELECT max(quando) FROM atividade"
   ```
   O `max(quando)` da Atividade mostra até quando a cópia vai.
7. **Arquivos**: se for preciso, copie de volta a pasta `arquivos/` para o bucket (`rclone copy destino:sintravc/arquivos r2:<bucket>`).
8. **Apague** o arquivo descriptografado (`backup.dump`) e o banco de teste quando terminar, e **registre** o teste na tabela abaixo.

O `pnpm teste:backup` faz os passos 2 a 6 sozinho, com o servidor simulado, em todo PR (job “Backup e restauração” do CI).

## Testes de restauração

A cada 3 meses (E27), uma restauração completa em ambiente separado, seguindo o passo a passo acima.

| Data | Quem | Ambiente | Cópia usada | Resultado |
| --- | --- | --- | --- | --- |
| 08/12/2026 | Claude Code (issue #25) | Desenvolvimento, servidor simulado (`pnpm teste:backup`) | `diaria-2` gerada no teste | Restaurou; contagens de `parametro` e `atividade` iguais às do banco de origem. Ainda não vale como o teste trimestral: o primeiro em produção é da #103. |
