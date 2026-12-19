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

echo "Restauração (backup restaurar, como no docs/backup.md)"
export BACKUP_CHAVE_PRIVADA="$CHAVES/chave.txt"
conferir "sem argumentos, lista as posições" "$(backup restaurar 2> /dev/null | grep -c 'diaria-2')" "1"
if backup restaurar diaria-2 "${DATABASE_URL##*/}" > /dev/null 2>&1; then erro "restaurou por cima do banco do sistema"; else ok "recusa o banco do sistema"; fi
if backup restaurar diaria-9 "$RESTAURADO" > /dev/null 2>&1; then erro "aceitou uma posição que não existe"; else ok "recusa posição inválida"; fi
age-keygen -o "$CHAVES/outra.txt" 2> /dev/null
if BACKUP_CHAVE_PRIVADA="$CHAVES/outra.txt" backup restaurar diaria-2 "$RESTAURADO" > /dev/null 2>&1; then erro "abriu com a chave errada"; else ok "não abre com a chave errada"; fi
conferir "a chave errada não deixa banco para trás" "$(psql -tA "$SERVIDOR/postgres" -c "SELECT count(*) FROM pg_database WHERE datname = '$RESTAURADO'")" "0"
saida=$(backup restaurar diaria-2 "$RESTAURADO")
conferir "mostra a origem ao lado" "$(printf '%s' "$saida" | grep -c "origem (${DATABASE_URL##*/})")" "1"
conferir "e o comando para apagar o banco de teste" "$(printf '%s' "$saida" | grep -c "DROP DATABASE $RESTAURADO")" "1"
contar() { psql -tA "$1" -c "SELECT (SELECT count(*) FROM parametro) || '/' || (SELECT count(*) FROM atividade)"; }
conferir "parametro e atividade iguais aos do banco" "$(contar "$SERVIDOR/$RESTAURADO")" "$(contar "$DATABASE_URL")"
if backup restaurar diaria-2 "$RESTAURADO" > /dev/null 2>&1; then erro "restaurou por cima de um banco que já existe"; else ok "recusa banco que já existe"; fi
conferir "e não apaga o banco que já existia" "$(contar "$SERVIDOR/$RESTAURADO")" "$(contar "$DATABASE_URL")"

echo "Arquivos"
TESTE="teste-backup/$BACKUP_DESTINO_PASTA.txt"
echo "arquivo de teste" | backup rclone rcat "arquivos:$S3_BUCKET/$TESTE"
backup arquivos > /dev/null
conferir "o arquivo do bucket chegou ao destino" "$(rclone cat "$P/arquivos/$TESTE")" "arquivo de teste"
backup rclone deletefile "arquivos:$S3_BUCKET/$TESTE"
backup arquivos > /dev/null
conferir "apagado do bucket, sai do espelho" "$(rclone lsf "$P/arquivos/$TESTE" 2> /dev/null)" ""
conferir "e fica em arquivos-apagados/<data>" "$(rclone cat "$P/arquivos-apagados/$(date +%Y-%m-%d)/$TESTE")" "arquivo de teste"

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
busca=$(curl -s "http://mailpit:8025/api/v1/search?query=to:$BACKUP_ALERTA_EMAIL")
id=$(printf '%s' "$busca" | grep -o '"ID":"[^"]*"' | head -n 1 | cut -d '"' -f 4)
assunto=$(printf '%s' "$busca" | grep -o '"Subject":"[^"]*"' | head -n 1 | cut -d '"' -f 4)
if printf '%s' "$assunto" | grep -Eq '^Backup do SINTRAVC falhou \([0-9]{2}/[0-9]{2}/[0-9]{4} às [0-9]{2}h[0-9]{2}\)$'; then ok "assunto com data e hora do Brasil"; else erro "assunto fora do formato: $assunto"; fi
texto=$(curl -s "http://mailpit:8025/api/v1/message/$id" | grep -o '"Text":".*","HTML"')
conferir "o texto traz a linha do erro" "$(printf '%s' "$texto" | grep -c 'banco_que_nao_existe')" "1"
conferir "e fala em destino do backup" "$(printf '%s' "$texto" | grep -c 'destino do backup')" "1"
senha=$(printf '%s' "$DATABASE_URL" | sed -n 's|^[a-z]*://[^:/@]*:\([^@]*\)@.*|\1|p')
conferir "sem a DATABASE_URL nem a senha" "$(printf '%s' "$texto" | grep -c -e "$SERVIDOR" -e ":$senha@")" "0"
# Um segredo que aparece na mensagem de erro (aqui, fingindo que o nome do banco é a chave do S3) sai como [oculto].
curl -s -X DELETE "http://mailpit:8025/api/v1/search?query=to:$BACKUP_ALERTA_EMAIL" > /dev/null
S3_CHAVE_SECRETA=segredo_que_vazou DATABASE_URL="$SERVIDOR/segredo_que_vazou" backup agora > /dev/null 2>&1 || true
sleep 1
id=$(curl -s "http://mailpit:8025/api/v1/search?query=to:$BACKUP_ALERTA_EMAIL" | grep -o '"ID":"[^"]*"' | head -n 1 | cut -d '"' -f 4)
texto=$(curl -s "http://mailpit:8025/api/v1/message/$id" | grep -o '"Text":".*","HTML"')
conferir "segredo no erro vira [oculto]" "$(printf '%s' "$texto" | grep -c 'segredo_que_vazou')/$(printf '%s' "$texto" | grep -c 'oculto')" "0/1"
curl -s -X DELETE "http://mailpit:8025/api/v1/search?query=to:$BACKUP_ALERTA_EMAIL" > /dev/null
# Com usuário e senha, o alerta só sai por conexão segura (E90). O Mailpit aceita senha, mas não tem TLS.
for seguro in false true; do
  log=$(SMTP_USUARIO=backup SMTP_SENHA=senha_do_smtp SMTP_SECURE=$seguro DATABASE_URL="$SERVIDOR/banco_que_nao_existe" backup agora 2>&1) || true
  sleep 1
  alertas=$(curl -s "http://mailpit:8025/api/v1/search?query=to:$BACKUP_ALERTA_EMAIL" | sed -n 's/.*"messages_count":\([0-9]*\).*/\1/p')
  conferir "SMTP_SECURE=$seguro: com senha e sem conexão segura, o alerta não sai" "$alertas" "0"
  conferir "SMTP_SECURE=$seguro: e o log mostra o erro do envio" "$(printf '%s' "$log" | grep -c -e '^curl: ([0-9]*)' -e 'alerta por e-mail também falhou')" "2"
  conferir "SMTP_SECURE=$seguro: sem a senha" "$(printf '%s' "$log" | grep -c 'senha_do_smtp')" "0"
  curl -s -X DELETE "http://mailpit:8025/api/v1/search?query=to:$BACKUP_ALERTA_EMAIL" > /dev/null
done

if [ "$falhas" -gt 0 ]; then
  echo "$falhas conferência(s) falharam." >&2
  exit 1
fi
echo "Backup: tudo certo."
