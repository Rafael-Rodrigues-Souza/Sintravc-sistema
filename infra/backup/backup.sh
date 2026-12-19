#!/bin/sh
# Backup do SINTRAVC (T09; E27, E76). Ver docs/backup.md.
#
#   backup cron                           fica ligado e roda o "diario" às 03h00 da Bahia (padrão)
#   backup diario                         cópia do banco nas posições do dia; no domingo, também os arquivos
#   backup agora                          o mesmo que "diario", na hora (teste, antes da migração)
#   backup arquivos                       só a cópia dos arquivos (R2) para o servidor de backup
#   backup restaurar                      lista as posições do banco, com a data de cada uma
#   backup restaurar <posicao> <banco>    restaura a posição num banco novo, com a chave em /chave.txt
#   backup rclone <argumentos>            o rclone com os remotos "destino" e "arquivos" montados
#
# Rotação 7/4/12 pelos nomes, que se sobrescrevem sozinhos:
#   banco/diaria-<1..7>     dia da semana (1 = segunda … 7 = domingo)
#   banco/semanal-<0..3>    no domingo, semana ISO % 4
#   banco/mensal-<01..12>   no dia 1
set -eu

comando="${1:-cron}"
USO="Uso: backup cron | diario | agora | arquivos | restaurar [<posicao> <banco>] | rclone <argumentos>"

if [ "$comando" = cron ]; then
  # O crond não passa as variáveis do container para a tarefa: ficam num arquivo só dele.
  (umask 077 && export -p > /backup/ambiente)
  echo "Backup ligado: todo dia às 03h00 ($TZ)."
  exec crond -f -l 8
fi

PASTA="${BACKUP_DESTINO_PASTA:-sintravc}"
HOJE="${BACKUP_HOJE:-$(date +%Y-%m-%d)}" # BACKUP_HOJE só nos testes

# O mesmo armazenamento do app (R2 ou MinIO), pelas mesmas variáveis S3_*, como o remoto "arquivos".
montar_arquivos() {
  : "${S3_BUCKET:?falta S3_BUCKET}"
  export RCLONE_CONFIG_ARQUIVOS_TYPE=s3 \
    RCLONE_CONFIG_ARQUIVOS_PROVIDER="${S3_PROVEDOR_RCLONE:-Other}" \
    RCLONE_CONFIG_ARQUIVOS_ENDPOINT="$S3_ENDPOINT" \
    RCLONE_CONFIG_ARQUIVOS_REGION="${S3_REGIAO:-auto}" \
    RCLONE_CONFIG_ARQUIVOS_ACCESS_KEY_ID="$S3_CHAVE_ACESSO" \
    RCLONE_CONFIG_ARQUIVOS_SECRET_ACCESS_KEY="$S3_CHAVE_SECRETA" \
    RCLONE_CONFIG_ARQUIVOS_FORCE_PATH_STYLE="${S3_FORCAR_CAMINHO:-false}"
}

case "$comando" in
  diario | agora | arquivos | restaurar) ;;
  rclone)
    shift
    montar_arquivos
    exec rclone "$@"
    ;;
  *)
    echo "$USO" >&2
    exit 2
    ;;
esac

: "${DATABASE_URL:?falta DATABASE_URL}"
SERVIDOR="${DATABASE_URL%/*}"
BANCO_DO_APP="${DATABASE_URL##*/}"
BANCO_DO_APP="${BANCO_DO_APP%%\?*}"
TMP=$(mktemp -d)
etapa="início"
criado="" # banco criado pela restauração; sai se ela falhar

# As últimas linhas de erro, sem a DATABASE_URL nem senha ou chave (troca cada valor secreto por [oculto]).
erros_sem_segredos() {
  [ -s "$TMP/erros.log" ] || return 0
  tail -n 15 "$TMP/erros.log" |
    SEGREDOS="$DATABASE_URL
${SMTP_SENHA:-}
${S3_CHAVE_SECRETA:-}
${RCLONE_CONFIG_DESTINO_PASS:-}
${RCLONE_CONFIG_DESTINO_KEY:-}
$(printf '%s' "$DATABASE_URL" | sed -n 's|^[a-z]*://[^:/@]*:\([^@]*\)@.*|\1|p')" awk '
      BEGIN { n = split(ENVIRON["SEGREDOS"], s, "\n") }
      {
        for (i = 1; i <= n; i++) if (s[i] != "") while ((p = index($0, s[i])) > 0) $0 = substr($0, 1, p - 1) "[oculto]" substr($0, p + length(s[i]))
        gsub(/[a-z]+:\/\/[^ :@\/]+:[^ @]+@/, "[oculto]@")
        print
      }'
}

alertar() {
  remetente=$(printf '%s' "$EMAIL_REMETENTE" | sed -n 's/.*<\(.*\)>.*/\1/p')
  [ -n "$remetente" ] || remetente="$EMAIL_REMETENTE"
  quando=$(date '+%d/%m/%Y às %Hh%M')
  assunto=$(printf 'Backup do SINTRAVC falhou (%s)' "$quando" | base64 | tr -d '\n')
  esquema=smtp
  [ "${SMTP_SECURE:-false}" = true ] && esquema=smtps
  set -- --silent --show-error --url "$esquema://$SMTP_HOST:$SMTP_PORT" \
    --mail-from "$remetente" --mail-rcpt "$BACKUP_ALERTA_EMAIL" --upload-file -
  # Com senha, só por conexão segura (E90): o --ssl sozinho seguiria aberto se o servidor não oferecesse TLS.
  if [ -n "${SMTP_USUARIO:-}" ]; then
    set -- "$@" --ssl-reqd --user "$SMTP_USUARIO:${SMTP_SENHA:-}"
  else
    set -- "$@" --ssl
  fi
  {
    printf 'From: %s\r\nTo: %s\r\nSubject: =?UTF-8?B?%s?=\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n' \
      "$EMAIL_REMETENTE" "$BACKUP_ALERTA_EMAIL" "$assunto"
    printf 'O backup de %s parou na etapa: %s.\r\n\r\n' "$quando" "$etapa"
    printf 'A última cópia boa de cada posição continua no destino do backup.\r\n\r\n'
    printf 'Últimas linhas do erro:\r\n\r\n'
    erros_sem_segredos | sed 's/$/\r/'
    printf '\r\nVeja o log do container (docker compose logs backup) e o docs/backup.md.\r\n'
  } | curl "$@"
}

terminar() {
  codigo=$?
  if [ -n "$alertar_por_email" ]; then
    exec 2>&3 # volta a mostrar os erros na tela (e no log do container)
    cat "$TMP/erros.log" >&2 2> /dev/null || true
  fi
  if [ "$codigo" -ne 0 ]; then
    echo "Parou na etapa: $etapa" >&2
    if [ "$comando" = restaurar ]; then
      if [ -n "$criado" ]; then
        psql -q "$SERVIDOR/postgres" -c "DROP DATABASE IF EXISTS $criado" > /dev/null 2>&1 || true
        echo "O banco $criado, criado agora, foi apagado." >&2
      fi
    else
      alertar || echo "E o alerta por e-mail também falhou." >&2
    fi
  fi
  rm -rf "$TMP" # inclusive a cópia descriptografada da restauração
  exit "$codigo"
}
trap terminar EXIT

# Backup e arquivos: a saída de erro vai para um arquivo, para o e-mail de falha levar as últimas linhas.
alertar_por_email=""
case "$comando" in
  diario | agora | arquivos)
    alertar_por_email=1
    exec 3>&2 2> "$TMP/erros.log"
    ;;
esac

# Envia com nome temporário e só troca pelo antigo no fim: uma falha no meio não destrói a cópia boa.
enviar() {
  temporario="${2%/*}/.tmp-${2##*/}"
  rclone copyto "$1" "destino:$PASTA/$temporario"
  rclone moveto "destino:$PASTA/$temporario" "destino:$PASTA/$2"
  echo "Enviado: $2"
}

banco() {
  : "${BACKUP_CHAVE_PUBLICA:?falta BACKUP_CHAVE_PUBLICA (chave pública do age)}"
  etapa="cópia do banco (pg_dump)"
  pg_dump --format=custom --file="$TMP/banco.dump" "$DATABASE_URL"
  etapa="conferência da cópia (pg_restore --list)"
  pg_restore --list "$TMP/banco.dump" > /dev/null
  etapa="criptografia (age)"
  age --recipient "$BACKUP_CHAVE_PUBLICA" --output "$TMP/banco.dump.age" "$TMP/banco.dump"
  rm "$TMP/banco.dump"

  dia=$(date -d "$HOJE" +%u)
  semana=$(date -d "$HOJE" +%V)
  dia_do_mes=$(date -d "$HOJE" +%d)
  mes=$(date -d "$HOJE" +%m)
  etapa="envio ao servidor de backup"
  enviar "$TMP/banco.dump.age" "banco/diaria-$dia.dump.age"
  if [ "$dia" = 7 ]; then enviar "$TMP/banco.dump.age" "banco/semanal-$((${semana#0} % 4)).dump.age"; fi
  if [ "$dia_do_mes" = 01 ]; then enviar "$TMP/banco.dump.age" "banco/mensal-$mes.dump.age"; fi
}

arquivos() {
  etapa="cópia semanal dos arquivos"
  montar_arquivos
  # O que sumiu ou foi trocado no bucket desde a última cópia não se perde: vai para arquivos-apagados/<data>.
  rclone sync "arquivos:$S3_BUCKET" "destino:$PASTA/arquivos" --backup-dir "destino:$PASTA/arquivos-apagados/$HOJE"
  echo "Arquivos copiados."
}

listar() {
  etapa="lista das posições"
  echo "Posições do banco no destino do backup (data da cópia, horário da Bahia):"
  rclone lsf --files-only --format tp --separator '  ' --exclude '.tmp-*' "destino:$PASTA/banco/" |
    sed 's/\.dump\.age$//' | sort -k3
  echo "Para restaurar: backup restaurar <posicao> <banco_novo>"
}

restaurar() {
  posicao="${1%.dump.age}"
  destino="$2"
  etapa="conferência dos argumentos"
  case "$posicao" in
    diaria-[1-7] | semanal-[0-3] | mensal-0[1-9] | mensal-1[0-2]) ;;
    *) echo "Posição inválida: $posicao. Exemplos: diaria-2, semanal-1, mensal-12. Rode sem argumentos para ver a lista." >&2 && exit 2 ;;
  esac
  case "$destino" in
    *[!a-z0-9_]* | [!a-z_]* | "") echo "Nome de banco inválido: $destino. Use letras minúsculas, números e _." >&2 && exit 2 ;;
  esac
  if [ "$destino" = "$BANCO_DO_APP" ]; then
    echo "Recusado: $destino é o banco do sistema (DATABASE_URL). Restaure num banco novo." >&2
    exit 2
  fi
  CHAVE="${BACKUP_CHAVE_PRIVADA:-/chave.txt}"
  if [ ! -s "$CHAVE" ]; then
    echo "Falta a chave privada em $CHAVE (monte com -v <arquivo da chave>:/chave.txt:ro)." >&2
    exit 2
  fi
  etapa="conferência do banco $destino"
  if [ -n "$(psql -tA "$SERVIDOR/postgres" -c "SELECT 1 FROM pg_database WHERE datname = '$destino'")" ]; then
    echo "Recusado: o banco $destino já existe. Apague antes ou escolha outro nome." >&2
    exit 2
  fi

  etapa="download de $posicao"
  rclone copyto "destino:$PASTA/banco/$posicao.dump.age" "$TMP/banco.dump.age"
  echo "Baixado: $posicao ($(rclone lsf --format t "destino:$PASTA/banco/$posicao.dump.age"))"
  etapa="descriptografia (a chave é a do par desta cópia?)"
  age --decrypt --identity "$CHAVE" --output "$TMP/banco.dump" "$TMP/banco.dump.age"
  etapa="conferência da cópia (pg_restore --list)"
  pg_restore --list "$TMP/banco.dump" > /dev/null
  etapa="criação do banco $destino"
  psql -q "$SERVIDOR/postgres" -c "CREATE DATABASE $destino" > /dev/null
  criado="$destino"
  etapa="restauração (pg_restore)"
  pg_restore --no-owner --exit-on-error --dbname "$SERVIDOR/$destino" "$TMP/banco.dump"
  criado=""
  etapa="comparação com o banco de origem"
  numeros="SELECT (SELECT count(*) FROM parametro), (SELECT count(*) FROM atividade), (SELECT coalesce(to_char(max(quando) AT TIME ZONE 'America/Bahia', 'DD/MM/YYYY HH24:MI'), '- -') FROM atividade)"
  restaurado=$(psql -tA -F ' ' "$SERVIDOR/$destino" -c "$numeros")
  origem=$(psql -tA -F ' ' "$DATABASE_URL" -c "$numeros" 2> /dev/null) || origem="? ? ? ?"
  echo
  echo "Restaurado no banco $destino. Números lado a lado:"
  # shellcheck disable=SC2086 # as palavras de cada consulta viram as colunas
  set -- $restaurado $origem
  printf '  %-24s %-36s %s\n' "" "restaurado ($destino)" "origem ($BANCO_DO_APP)"
  printf '  %-24s %-36s %s\n' parametros "$1" "$5" atividades "$2" "$6" ultima_atividade_bahia "$3 $4" "$7 $8"
  echo "  (A origem é o banco de agora: as atividades de depois da cópia aparecem só nela.)"
  usuario=$(printf '%s' "$DATABASE_URL" | sed -n 's|^[a-z]*://\([^:@/]*\).*|\1|p')
  echo
  echo "Para apagar o banco de teste depois de conferir:"
  echo "  docker compose exec postgres psql -U $usuario -c \"DROP DATABASE $destino\""
}

case "$comando" in
  diario | agora)
    : "${BACKUP_ALERTA_EMAIL:?falta BACKUP_ALERTA_EMAIL}"
    banco
    if [ "$(date -d "$HOJE" +%u)" = 7 ]; then arquivos; fi
    etapa="fim"
    echo "Backup de $HOJE concluído."
    ;;
  arquivos)
    : "${BACKUP_ALERTA_EMAIL:?falta BACKUP_ALERTA_EMAIL}"
    arquivos
    ;;
  restaurar)
    case $# in
      1) listar ;;
      3) restaurar "$2" "$3" ;;
      *) echo "$USO" >&2 && exit 2 ;;
    esac
    ;;
esac
