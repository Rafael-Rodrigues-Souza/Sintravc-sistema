#!/bin/sh
# Backup do SINTRAVC (T09; E27, E76). Ver docs/backup.md.
#
#   backup cron      fica ligado e roda o "diario" às 03h00 da Bahia (padrão do container)
#   backup diario    cópia do banco nas posições do dia; no domingo, também os arquivos
#   backup agora     o mesmo que "diario", na hora (teste de restauração, antes da migração)
#   backup arquivos  só a cópia dos arquivos (R2) para o servidor de backup
#
# Rotação 7/4/12 pelos nomes, que se sobrescrevem sozinhos:
#   banco/diaria-<1..7>     dia da semana (1 = segunda)
#   banco/semanal-<0..3>    no domingo, semana ISO % 4
#   banco/mensal-<01..12>   no dia 1
set -eu

comando="${1:-cron}"

if [ "$comando" = cron ]; then
  # O crond não passa as variáveis do container para a tarefa: ficam num arquivo só dele.
  (umask 077 && export -p > /backup/ambiente)
  echo "Backup ligado: todo dia às 03h00 ($TZ)."
  exec crond -f -l 8
fi

case "$comando" in
  diario | agora | arquivos) ;;
  *)
    echo "Uso: backup cron | diario | agora | arquivos" >&2
    exit 2
    ;;
esac

: "${DATABASE_URL:?falta DATABASE_URL}"
: "${BACKUP_CHAVE_PUBLICA:?falta BACKUP_CHAVE_PUBLICA (chave pública do age)}"
: "${BACKUP_ALERTA_EMAIL:?falta BACKUP_ALERTA_EMAIL}"

PASTA="${BACKUP_DESTINO_PASTA:-sintravc}"
HOJE="${BACKUP_HOJE:-$(date +%Y-%m-%d)}" # BACKUP_HOJE só nos testes
TMP=$(mktemp -d)
etapa="início"

alertar() {
  remetente=$(printf '%s' "$EMAIL_REMETENTE" | sed -n 's/.*<\(.*\)>.*/\1/p')
  [ -n "$remetente" ] || remetente="$EMAIL_REMETENTE"
  assunto=$(printf 'Backup do SINTRAVC falhou (%s)' "$HOJE" | base64 | tr -d '\n')
  esquema=smtp
  [ "${SMTP_SECURE:-false}" = true ] && esquema=smtps
  set -- --silent --show-error --ssl --url "$esquema://$SMTP_HOST:$SMTP_PORT" \
    --mail-from "$remetente" --mail-rcpt "$BACKUP_ALERTA_EMAIL" --upload-file -
  [ -n "${SMTP_USUARIO:-}" ] && set -- "$@" --user "$SMTP_USUARIO:${SMTP_SENHA:-}"
  printf 'From: %s\r\nTo: %s\r\nSubject: =?UTF-8?B?%s?=\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n%s\r\n' \
    "$EMAIL_REMETENTE" "$BACKUP_ALERTA_EMAIL" "$assunto" \
    "O backup de $HOJE parou na etapa: $etapa. A última cópia boa de cada posição continua no servidor de backup. Veja o log do container (docker compose logs backup) e o docs/backup.md." |
    curl "$@"
}

terminar() {
  codigo=$?
  rm -rf "$TMP"
  if [ "$codigo" -ne 0 ]; then
    echo "Backup falhou na etapa: $etapa" >&2
    alertar || echo "E o alerta por e-mail também falhou." >&2
  fi
  exit "$codigo"
}
trap terminar EXIT

# Envia com nome temporário e só troca pelo antigo no fim: uma falha no meio não destrói a cópia boa.
enviar() {
  temporario="${2%/*}/.tmp-${2##*/}"
  rclone copyto "$1" "destino:$PASTA/$temporario"
  rclone moveto "destino:$PASTA/$temporario" "destino:$PASTA/$2"
  echo "Enviado: $2"
}

banco() {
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
  : "${S3_BUCKET:?falta S3_BUCKET}"
  # O mesmo armazenamento do app (R2 ou MinIO), pelas mesmas variáveis S3_*.
  export RCLONE_CONFIG_ARQUIVOS_TYPE=s3 \
    RCLONE_CONFIG_ARQUIVOS_PROVIDER="${S3_PROVEDOR_RCLONE:-Other}" \
    RCLONE_CONFIG_ARQUIVOS_ENDPOINT="$S3_ENDPOINT" \
    RCLONE_CONFIG_ARQUIVOS_REGION="${S3_REGIAO:-auto}" \
    RCLONE_CONFIG_ARQUIVOS_ACCESS_KEY_ID="$S3_CHAVE_ACESSO" \
    RCLONE_CONFIG_ARQUIVOS_SECRET_ACCESS_KEY="$S3_CHAVE_SECRETA" \
    RCLONE_CONFIG_ARQUIVOS_FORCE_PATH_STYLE="${S3_FORCAR_CAMINHO:-false}"
  rclone sync "arquivos:$S3_BUCKET" "destino:$PASTA/arquivos"
  echo "Arquivos copiados."
}

case "$comando" in
  diario | agora)
    banco
    if [ "$(date -d "$HOJE" +%u)" = 7 ]; then arquivos; fi
    ;;
  arquivos) arquivos ;;
esac
etapa="fim"
echo "Backup de $HOJE concluído."
