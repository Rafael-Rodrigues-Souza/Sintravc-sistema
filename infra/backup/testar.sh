#!/bin/sh
# Teste do backup de ponta a ponta (E76): roda dentro da imagem do backup, com o servidor de backup
# simulado, o MinIO e o Mailpit do docker compose. Uso: pnpm teste:backup
set -eu

export BACKUP_DESTINO_PASTA="teste-$(date +%s)"
P="destino:$BACKUP_DESTINO_PASTA"
SERVIDOR="${DATABASE_URL%/*}"
RESTAURADO=sintravc_restaurado
CHAVES=$(mktemp -d)
falhas=0

ok() { echo "  ok   $1"; }
erro() { echo "  ERRO $1" >&2; falhas=$((falhas + 1)); }
conferir() { if [ "$2" = "$3" ]; then ok "$1"; else erro "$1 (esperado: '$3', veio: '$2')"; fi; }
nomes() { rclone lsf "$P/banco/" | sort | tr '\n' ' '; }

limpar() {
  rclone purge "$P" 2> /dev/null || true
  psql -q "$SERVIDOR/postgres" -c "DROP DATABASE IF EXISTS $RESTAURADO" > /dev/null 2>&1 || true
  rm -rf "$CHAVES"
}
trap limpar EXIT

age-keygen -o "$CHAVES/chave.txt" 2> /dev/null
export BACKUP_CHAVE_PUBLICA=$(age-keygen -y "$CHAVES/chave.txt")

echo "Rotação 7/4/12"
BACKUP_HOJE=2026-12-08 backup agora > /dev/null # terça
conferir "dia comum: só a diária do dia" "$(nomes)" "diaria-2.dump.age "
BACKUP_HOJE=2026-12-06 backup agora > /dev/null # domingo, semana ISO 49 → 49 % 4 = 1
conferir "domingo: diária e semanal" "$(nomes)" "diaria-2.dump.age diaria-7.dump.age semanal-1.dump.age "
BACKUP_HOJE=2027-01-01 backup agora > /dev/null # sexta, dia 1
conferir "dia 1: diária e mensal" "$(nomes)" "diaria-2.dump.age diaria-5.dump.age diaria-7.dump.age mensal-01.dump.age semanal-1.dump.age "
BACKUP_HOJE=2026-12-13 backup agora > /dev/null # domingo seguinte, semana 50 → 2
conferir "a semana seguinte vai para outra posição" "$(rclone lsf "$P/banco/" --include 'semanal-*' | sort | tr '\n' ' ')" "semanal-1.dump.age semanal-2.dump.age "
conferir "nenhum temporário sobra" "$(rclone lsf -R --files-only "$P" --include '.tmp-*')" ""

echo "Criptografia"
rclone copyto "$P/banco/diaria-2.dump.age" "$CHAVES/diaria.age"
if pg_restore --list "$CHAVES/diaria.age" > /dev/null 2>&1; then erro "o arquivo enviado abre sem a chave"; else ok "o arquivo enviado não abre sem a chave"; fi

echo "Restauração (passo a passo do docs/backup.md)"
age --decrypt --identity "$CHAVES/chave.txt" --output "$CHAVES/banco.dump" "$CHAVES/diaria.age"
psql -q "$SERVIDOR/postgres" -c "DROP DATABASE IF EXISTS $RESTAURADO" -c "CREATE DATABASE $RESTAURADO" > /dev/null
pg_restore --no-owner --exit-on-error --dbname "$SERVIDOR/$RESTAURADO" "$CHAVES/banco.dump"
contar() { psql -tA "$1" -c "SELECT (SELECT count(*) FROM parametro) || '/' || (SELECT count(*) FROM atividade)"; }
conferir "parametro e atividade iguais aos do banco" "$(contar "$SERVIDOR/$RESTAURADO")" "$(contar "$DATABASE_URL")"

echo "Arquivos"
# O mesmo remoto que o script monta, para pôr um arquivo no bucket.
export RCLONE_CONFIG_BUCKET_TYPE=s3 RCLONE_CONFIG_BUCKET_PROVIDER=Other RCLONE_CONFIG_BUCKET_ENDPOINT="$S3_ENDPOINT"   RCLONE_CONFIG_BUCKET_ACCESS_KEY_ID="$S3_CHAVE_ACESSO" RCLONE_CONFIG_BUCKET_SECRET_ACCESS_KEY="$S3_CHAVE_SECRETA"   RCLONE_CONFIG_BUCKET_REGION="$S3_REGIAO" RCLONE_CONFIG_BUCKET_FORCE_PATH_STYLE=true
TESTE="teste-backup/$BACKUP_DESTINO_PASTA.txt"
echo "arquivo de teste" | rclone rcat "bucket:$S3_BUCKET/$TESTE"
backup arquivos > /dev/null
conferir "o arquivo do bucket chegou ao servidor de backup" "$(rclone cat "$P/arquivos/$TESTE")" "arquivo de teste"
rclone purge "bucket:$S3_BUCKET/teste-backup"

echo "Falha"
antes=$(rclone cat "$P/banco/diaria-2.dump.age" | md5sum)
curl -s -X DELETE "http://mailpit:8025/api/v1/search?query=to:$BACKUP_ALERTA_EMAIL" > /dev/null
if BACKUP_HOJE=2026-12-08 DATABASE_URL="$SERVIDOR/banco_que_nao_existe" backup agora > /dev/null 2>&1; then
  erro "o backup com o banco errado deveria falhar"
else
  ok "o backup com o banco errado sai com erro"
fi
conferir "a cópia boa da posição continua igual" "$(rclone cat "$P/banco/diaria-2.dump.age" | md5sum)" "$antes"
sleep 1
alertas=$(curl -s "http://mailpit:8025/api/v1/search?query=to:$BACKUP_ALERTA_EMAIL" | sed -n 's/.*"messages_count":\([0-9]*\).*/\1/p')
conferir "o alerta chegou por e-mail" "$alertas" "1"
curl -s -X DELETE "http://mailpit:8025/api/v1/search?query=to:$BACKUP_ALERTA_EMAIL" > /dev/null

if [ "$falhas" -gt 0 ]; then
  echo "$falhas conferência(s) falharam." >&2
  exit 1
fi
echo "Backup: tudo certo."
