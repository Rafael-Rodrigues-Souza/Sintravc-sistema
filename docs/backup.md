# Backup e restauração

Como funciona o backup do SINTRAVC, como restaurar e onde registrar cada teste de restauração. Decisões: E27 e E76. A tarefa de limpeza (T10), que apaga o que passou do prazo de guarda, está no E76 e roda dentro do app; este documento trata só do backup (T09).

## Como funciona

- Um container próprio, `backup` (`infra/backup/`), roda todo dia às **03h00 da Bahia**.
- Ele faz uma cópia completa do banco (`pg_dump`) e confere se a cópia abre (`pg_restore --list`).
- Depois, criptografa a cópia com a **chave pública** do [age](https://age-encryption.org). O servidor da aplicação só tem a chave pública: nem quem invadir o servidor consegue abrir o backup.
- Por fim, envia a cópia ao **destino do backup**: um bucket privado no **Backblaze B2**, numa conta no nome do sindicato, separada da hospedagem e da Cloudflare (E27, E76). O servidor do sindicato (SFTP) pode virar uma segunda cópia, se a D8 liberar (#103).
- Aos domingos, copia também os arquivos do armazenamento (imagens e PDFs do R2) para o mesmo destino.
- Se qualquer passo falhar, o container manda um e-mail para o responsável técnico (`BACKUP_ALERTA_EMAIL`), com o assunto “Backup do SINTRAVC falhou (08/12/2026 às 03h00)”. O texto diz em que etapa parou e traz as últimas linhas da mensagem de erro, sem a `DATABASE_URL` e sem senhas ou chaves (cada uma vira `[oculto]`). A última cópia boa de cada posição continua no destino.

### O que fica no destino

```
<BACKUP_DESTINO_PASTA>/
  banco/
    diaria-1.dump.age … diaria-7.dump.age    7 diárias (1 = segunda … 7 = domingo)
    semanal-0.dump.age … semanal-3.dump.age  4 semanais (domingo, semana ISO % 4)
    mensal-01.dump.age … mensal-12.dump.age  12 mensais (dia 1 de cada mês)
  arquivos/                                  cópia dos arquivos do R2 (domingo)
  arquivos-apagados/<AAAA-MM-DD>/            o que sumiu ou foi trocado no bucket desde a cópia anterior
```

Os nomes se repetem e cada cópia nova substitui a antiga da mesma posição: é assim que a rotação 7/4/12 acontece sozinha. A data de cada cópia é a data do arquivo no destino. Cada envio vai primeiro com um nome temporário (`.tmp-…`) e só troca o antigo quando termina, para uma falha no meio não estragar a cópia boa.

Na cópia dos arquivos, o que foi apagado ou trocado no bucket desde o domingo anterior não some do destino: vai para `arquivos-apagados/<data da cópia>/`, no mesmo caminho que tinha no bucket. Essa pasta não tem limpeza automática: o prazo de guarda dela fica para a #103, com a D9.

Perda máxima: 1 dia de dados no banco (E27). Nos arquivos, até 1 semana, coberta pelo versionamento do bucket (a ligar na #103).

## Comandos

```sh
docker compose --profile backup run --rm backup agora      # backup do banco agora (nas posições de hoje)
docker compose --profile backup run --rm backup arquivos   # só a cópia dos arquivos
docker compose --profile backup run --rm backup restaurar  # lista as posições do banco, com a data de cada uma
docker compose --profile backup up -d backup               # deixa ligado, com o cron das 03h00
docker compose logs backup                                 # o que aconteceu
pnpm teste:backup                                          # teste completo, com o servidor simulado
```

No desenvolvimento e no CI, o destino é o serviço `servidor-backup-simulado` (SFTP). O script é o mesmo para o B2: só as variáveis `RCLONE_CONFIG_DESTINO_*` mudam. Antes do primeiro `backup agora`, gere um par de chaves (veja abaixo) e ponha a chave pública em `BACKUP_CHAVE_PUBLICA`, no `.env.local`.

## Variáveis

| Variável | Para quê |
| --- | --- |
| `DATABASE_URL` | Banco de onde sai a cópia. |
| `BACKUP_CHAVE_PUBLICA` | Chave **pública** do age (`age1…`). |
| `BACKUP_ALERTA_EMAIL` | Quem recebe o aviso de falha (o responsável técnico). |
| `BACKUP_DESTINO_PASTA` | Onde as cópias ficam dentro do destino (padrão: `sintravc`). No B2, começa pelo **nome do bucket**: `sintravc-backup-xxxx` ou `sintravc-backup-xxxx/producao`. Nos exemplos deste documento, troque `destino:sintravc/…` por `destino:<BACKUP_DESTINO_PASTA>/…`. |
| `RCLONE_CONFIG_DESTINO_*` | O destino, como um remoto do rclone chamado `destino`. No **B2** (o principal): `TYPE=b2`, `ACCOUNT` (o keyID da chave de aplicação), `KEY` (a applicationKey), **sem** `HARD_DELETE`: o que o backup tira do lugar fica escondido por 30 dias (veja “Proteção se o servidor for invadido”); veja o exemplo abaixo. Com SFTP (segunda cópia ou o simulado): `TYPE=sftp`, `HOST`, `USER`, `KEY_FILE` (chave SSH só do backup) e `KNOWN_HOSTS_FILE` (obrigatório em produção). Outros tipos: [documentação do rclone](https://rclone.org/docs/#config-file). |
| `S3_*` | As mesmas do app, para copiar os arquivos. No R2, acrescente `S3_PROVEDOR_RCLONE=Cloudflare`. |
| `SMTP_*`, `EMAIL_REMETENTE` | As mesmas do app, para o e-mail de alerta. Com `SMTP_USUARIO`, o alerta só sai por conexão segura (E90): se ela falhar, o erro aparece em `docker compose logs backup`, sem a senha. |

### Exemplo para o Backblaze B2

```sh
BACKUP_DESTINO_PASTA=sintravc-backup-xxxx            # o nome do bucket criado no passo a passo abaixo
RCLONE_CONFIG_DESTINO_TYPE=b2
RCLONE_CONFIG_DESTINO_ACCOUNT=<keyID da chave de aplicação>
RCLONE_CONFIG_DESTINO_KEY=<applicationKey da chave de aplicação>
# Sem RCLONE_CONFIG_DESTINO_HARD_DELETE: o rclone só esconde, nunca apaga de vez.
```

Use a chave de aplicação **restrita ao bucket** e **sem permissão de apagar**, nunca a chave mestra da conta. Ela fica só nas variáveis do servidor (e do GitHub, se o deploy precisar), nunca no repositório.

### Proteção se o servidor for invadido

A chave do B2 fica no servidor da aplicação. Se alguém invadir o servidor, pode pegar essa chave e tentar destruir os backups. Por isso, duas travas:

1. **A chave não apaga.** Ela só pode listar, ler e gravar (`listBuckets`, `listFiles`, `readFiles`, `writeFiles`), sem `deleteFiles`. No B2, “apagar” com essa chave só **esconde** o arquivo: a versão anterior continua guardada.
2. **O bucket guarda as versões anteriores por 30 dias.** A regra do bucket apaga de vez uma versão só 30 dias depois de ela ser escondida (`daysFromHidingToDeleting = 30`). Vale tanto para o arquivo que alguém escondeu quanto para a cópia que foi sobrescrita por uma nova.

Na prática: quem invadir pode sobrescrever ou esconder as cópias, mas as boas continuam no B2 por 30 dias, e só quem entra na conta do sindicato (com senha e verificação em duas etapas) consegue apagar de vez. Para isso funcionar, a invasão precisa ser percebida em menos de 30 dias.

Como o backup do dia a dia funciona com essa chave:

- trocar uma posição (`diaria-2` nova no lugar da antiga) e mover o temporário (`.tmp-…`) viram “copiar e esconder a origem”: funcionam sem `deleteFiles`, e a cópia antiga fica 30 dias escondida;
- a cópia dos arquivos (`rclone sync` com a pasta `arquivos-apagados`) também só copia e esconde;
- a limpeza futura da pasta `arquivos-apagados` (#103) precisa usar `rclone delete`, que esconde. Os comandos `rclone purge` e `rclone cleanup` apagam versões de vez no B2 e vão falhar com essa chave, de propósito;
- o espaço usado inclui as versões escondidas: na prática, cerca de 30 cópias do banco a mais.

**Recuperar uma versão escondida** (só numa emergência). Liste as versões de uma posição, com data:

```bat
docker compose --profile backup run --rm backup rclone lsl --b2-versions destino:sintravc-backup-xxxx/banco
```

Baixe a versão de uma data para a pasta `recuperado`, dentro da pasta do projeto:

```bat
docker compose --profile backup run --rm -v "%CD:\=/%/recuperado:/recuperado" backup rclone copyto --b2-version-at "2026-12-07 04:00:00" destino:sintravc-backup-xxxx/banco/diaria-1.dump.age /recuperado/diaria-1.dump.age
```

Depois, siga o “Caminho manual” da restauração com esse arquivo.

## Como criar o bucket e a chave no Backblaze

Feito uma vez, por quem cuida da conta do sindicato, num computador de confiança (nunca no servidor da aplicação).

> **Atenção:** os nomes dos botões e menus abaixo foram escritos em dezembro de 2026 e **podem ter mudado** no site do Backblaze. Se não achar um botão com o mesmo nome, procure o de mesma função. O que importa é o resultado: bucket privado, versões anteriores guardadas por 30 dias e chave só daquele bucket, sem permissão de apagar.

1. **Crie a conta.** Em backblaze.com, crie uma conta de **B2 Cloud Storage** com o e-mail do sindicato (não um e-mail pessoal). Escolha a região (Estados Unidos ou Europa): ela não muda depois. Ligue a **verificação em duas etapas** em *My Settings*. O cartão do sindicato só é preciso se o uso passar dos 10 GB grátis (confira o preço atual no site do Backblaze).
2. **Crie o bucket.** Em *B2 Cloud Storage* → *Buckets* → **Create a Bucket**:
   - *Bucket Unique Name*: um nome que ninguém no mundo use, por exemplo `sintravc-backup-` seguido de letras e números aleatórios;
   - *Files in Bucket are*: **Private** (privado; nunca público);
   - *Default Encryption*: **Enable** (o Backblaze guarda criptografado, além da nossa criptografia);
   - *Object Lock*: **Disable**.
3. **Regra de versões.** No bucket criado, clique em **Lifecycle Settings** e escolha **Keep prior versions for this number of days** (manter as versões anteriores por um número de dias), com **30** dias. É o `daysFromHidingToDeleting = 30` da documentação do B2. Não escolha “Keep only the last version” (sem proteção) nem “Keep all versions” (o espaço só cresce).
4. **Crie a chave do backup pelo B2 CLI, não pelo painel.** A documentação do Backblaze não diz quais permissões o “Read and Write” do painel dá, e ele pode incluir a de apagar. O B2 CLI (programa oficial do Backblaze, de linha de comando) cria a chave com a lista exata:
   - instale o B2 CLI seguindo a página oficial (*B2 Command Line Tool*, no site do Backblaze);
   - no painel, em *Application Keys*, crie uma chave **temporária** com a permissão de criar chaves (a *Master Application Key* serve) e entre com ela: `b2 account authorize <keyID> <applicationKey>`;
   - crie a chave do backup, só para o bucket do passo 2 e sem `deleteFiles`:
     ```bat
     b2 key create --bucket sintravc-backup-xxxx backup-sintravc listBuckets,listFiles,readFiles,writeFiles
     ```
   - a resposta traz o **keyID** e a **applicationKey** da chave nova, nessa ordem;
   - confira as permissões com `b2 key list --long`: a linha de `backup-sintravc` não pode ter `deleteFiles`;
   - saia (`b2 account clear`) e, se criou uma chave temporária, apague-a no painel.
5. **Guarde na hora.** A applicationKey aparece uma vez só. Guarde o keyID e a applicationKey no gerenciador de senhas do responsável técnico e ponha nas variáveis do servidor (`RCLONE_CONFIG_DESTINO_ACCOUNT` e `RCLONE_CONFIG_DESTINO_KEY`). Se perder a applicationKey, apague a chave no painel e crie outra.
6. **Teste.** No servidor, rode `backup agora` e depois `backup restaurar` (lista as posições). A cópia de hoje deve aparecer. O arquivo também aparece no painel do Backblaze, em *Browse Files*, com o nome `banco/diaria-<dia>.dump.age`, e não abre sem a chave do age.

## A chave do backup

A chave privada **nunca** fica no servidor da aplicação.

1. Num computador de confiança, fora do servidor, gere o par:
   ```sh
   docker compose --profile backup build backup
   docker run --rm --entrypoint age-keygen sintravc-backup > chave-backup-sintravc.txt
   ```
   O arquivo tem a chave privada (`AGE-SECRET-KEY-…`) e, num comentário, a pública (`age1…`).
2. Ponha só a chave pública em `BACKUP_CHAVE_PUBLICA`, no servidor.
3. Guarde o arquivo em dois lugares: com o responsável técnico (num gerenciador de senhas) e uma cópia com o sindicato (por exemplo, num pendrive no cofre). Sem ela, **nenhum backup pode ser aberto**.
4. Se a chave vazar: gere outra, troque a pública no servidor e rode `backup agora`. As cópias antigas continuam abrindo só com a chave antiga e somem sozinhas com a rotação, em até 12 meses.

## Restauração, passo a passo

Faça sempre num banco **novo**, nunca por cima do banco do sistema. O comando recusa o banco do `DATABASE_URL` e qualquer banco que já exista. Recuperar a produção de verdade é outra coisa: combine com o sindicato antes.

Tudo roda dentro do container do backup, então funciona no Windows sem instalar nada além do Docker. Os exemplos abaixo são para o **Prompt de Comando (cmd)**, na pasta do projeto, com a chave privada em `%USERPROFILE%\chave-teste.txt` (a sua pasta de usuário) e o Postgres do docker compose.

### 1. Veja as posições disponíveis

```bat
docker compose --profile backup run --rm backup restaurar
```

Sai uma linha por posição, com a data e a hora da cópia (horário da Bahia):

```
2026-12-08 03:00:12  diaria-2
2026-12-06 03:00:09  diaria-7
2026-12-06 03:00:09  semanal-1
```

Como ler o nome:

- `diaria-1` é a cópia de segunda-feira, `diaria-2` a de terça… `diaria-7` a de domingo. Cada uma é da semana mais recente.
- `semanal-0` a `semanal-3` são as 4 últimas de domingo.
- `mensal-01` a `mensal-12` são as do dia 1 de cada mês (`mensal-12` = 1º de dezembro).

Escolha pela data, não pelo nome: a mais recente costuma ser a `diaria` de hoje ou de ontem.

### 2. Restaure num banco novo

```bat
docker compose --profile backup run --rm -v "%USERPROFILE:\=/%/chave-teste.txt:/chave.txt:ro" backup restaurar diaria-2 sintravc_restaurado
```

O `%USERPROFILE:\=/%` troca as barras `\` por `/` (vira `C:/Users/<você>`): o `docker compose run -v` recusa o caminho do Windows com `\` (“too many colons”). No PowerShell, escreva o caminho com `/`, por exemplo `-v "C:/Users/<você>/chave-teste.txt:/chave.txt:ro"`.

O comando:

1. baixa a posição;
2. abre com a chave (`/chave.txt`, montada só para leitura e só durante o comando);
3. confere se a cópia está inteira;
4. cria o banco `sintravc_restaurado` e restaura;
5. mostra os números do banco restaurado ao lado dos do banco de origem: parâmetros, registros da Atividade e a data da última atividade (até onde a cópia vai);
6. apaga a cópia aberta;
7. mostra o comando pronto para apagar o banco de teste.

A saída termina assim:

```
Restaurado no banco sintravc_restaurado. Números lado a lado:
                           restaurado (sintravc_restaurado)     origem (sintravc)
  parametros               58                                   58
  atividades               272                                  275
  ultima_atividade_bahia   08/12/2026 03:00                     08/12/2026 15:42
  (A origem é o banco de agora: as atividades de depois da cópia aparecem só nela.)

Para apagar o banco de teste depois de conferir:
  docker compose exec postgres psql -U sintravc -c "DROP DATABASE sintravc_restaurado"
```

Se algo falhar depois de criar o banco, ele apaga o banco criado. Chave errada para essa cópia, posição que não existe ou banco que já existe: recusa sem mexer em nada.

### 3. Confira

Os parâmetros devem ser iguais. A Atividade da origem pode ter mais registros e uma data mais nova: é o que aconteceu depois da cópia. Se a restaurada tiver **mais** registros que a origem, ou uma data muito antiga, algo está errado: avise o responsável técnico.

Se precisar olhar mais de perto, abra o banco restaurado:

```bat
docker compose exec postgres psql -U sintravc -d sintravc_restaurado
```

### 4. Apague o banco de teste

Use o comando que o `restaurar` mostrou no fim. No desenvolvimento:

```bat
docker compose exec postgres psql -U sintravc -c "DROP DATABASE sintravc_restaurado"
```

Depois, registre o teste na tabela do fim deste documento.

### Recuperar um arquivo apagado (imagem ou PDF)

1. Ache o arquivo. O caminho é o mesmo do bucket, dentro da pasta da data da cópia que percebeu a exclusão:
   ```bat
   docker compose --profile backup run --rm backup rclone lsf -R destino:sintravc/arquivos-apagados
   ```
2. Ponha de volta no bucket, no mesmo caminho, para os links do site voltarem a funcionar (troque a data e o caminho pelos que apareceram no passo 1, e `sintravc` pelo `S3_BUCKET` do ambiente):
   ```bat
   docker compose --profile backup run --rm backup rclone copyto destino:sintravc/arquivos-apagados/2026-12-13/midia/2026/12/foto.jpg arquivos:sintravc/midia/2026/12/foto.jpg
   ```
   Se o arquivo foi apagado só do bucket, isso basta. Se a mídia também foi excluída no painel, envie de novo pela Mídia.

Um arquivo que ainda existe no bucket está na pasta `arquivos/`, no mesmo caminho.

### Caminho manual (com as ferramentas instaladas)

Para quem tiver age e o cliente do Postgres 18 (`pg_restore`, `psql`) instalados, sem o container. A cópia pode ser baixada pelo painel do Backblaze (*Browse Files*, no bucket, pasta `banco`) ou pelo rclone:

```sh
rclone copyto destino:sintravc/banco/diaria-2.dump.age backup.dump.age     # ou baixe pelo painel do Backblaze
age --decrypt --identity chave-backup-sintravc.txt --output backup.dump backup.dump.age
pg_restore --list backup.dump > /dev/null                                   # confere se a cópia está inteira
psql "postgres://usuario:senha@servidor:5432/postgres" -c "CREATE DATABASE sintravc_restaurado"
pg_restore --no-owner --exit-on-error --dbname "postgres://usuario:senha@servidor:5432/sintravc_restaurado" backup.dump
psql "postgres://usuario:senha@servidor:5432/sintravc_restaurado" -c "SELECT count(*) FROM parametro" -c "SELECT max(quando) FROM atividade"
rm backup.dump                                                              # não deixe a cópia aberta no disco
```

O `pnpm teste:backup` usa o comando `restaurar` em todo PR (job “Backup e restauração” do CI).

## Testes de restauração

A cada 3 meses (E27), uma restauração completa em ambiente separado, seguindo o passo a passo acima.

| Data | Quem | Ambiente | Cópia usada | Resultado |
| --- | --- | --- | --- | --- |
| 08/12/2026 | Claude Code (issue #25) | Desenvolvimento, servidor simulado (`pnpm teste:backup`) | `diaria-2` gerada no teste | Restaurou; contagens de `parametro` e `atividade` iguais às do banco de origem. Ainda não vale como o teste trimestral: o primeiro em produção é da #103. |
