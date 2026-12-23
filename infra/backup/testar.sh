#!/bin/sh
# Teste do backup de ponta a ponta (E76): roda dentro da imagem do backup, com o servidor de backup
# simulado, o MinIO e o Mailpit do docker compose. Uso: pnpm teste:backup
set -eu

export BACKUP_DESTINO_PASTA="teste-$(date +%s)"
P="destino:$BACKUP_DESTINO_PASTA"
SERVIDOR="${DATABASE_URL%/*}"
RESTAURADO=sintravc_restaurado
ARMADILHA=sintravc_teste_armadilha
SUMIU=sintravc_teste_usuario
TESTE="teste-backup/$BACKUP_DESTINO_PASTA.txt"
CHAVES=$(mktemp -d)
falhas=0

ok() { echo "  ok   $1"; }
erro() { echo "  ERRO $1" >&2; falhas=$((falhas + 1)); }
conferir() { if [ "$2" = "$3" ]; then ok "$1"; else erro "$1 (esperado: '$3', veio: '$2')"; fi; }
nomes() { rclone lsf "$P/banco/" --exclude '*.minisig' | sort | tr '\n' ' '; }

apagar_banco() { psql -q "$SERVIDOR/postgres" -c "DROP DATABASE IF EXISTS $1" > /dev/null 2>&1 || true; }
apagar_usuario() { psql -q "$SERVIDOR/$ARMADILHA" -c "DROP OWNED BY $SUMIU" -c "DROP ROLE $SUMIU" > /dev/null 2>&1 || true; }

limpar() {
  rclone purge "$P" 2> /dev/null || true
  backup rclone deletefile "arquivos:$S3_BUCKET/$TESTE" 2> /dev/null || true
  apagar_banco "$RESTAURADO"
  apagar_usuario
  apagar_banco "$ARMADILHA"
  rm -rf "$CHAVES"
}
trap limpar EXIT

age-keygen -o "$CHAVES/chave.txt" 2> /dev/null
export BACKUP_CHAVE_PUBLICA=$(age-keygen -y "$CHAVES/chave.txt")
minisign -G -W -p "$CHAVES/assina.pub" -s "$CHAVES/assina.key" > /dev/null
echo "# assinatura: $(sed -n 2p "$CHAVES/assina.pub")" >> "$CHAVES/chave.txt"
export BACKUP_CHAVE_ASSINATURA=$(sed -n 2p "$CHAVES/assina.key")

echo "Rotação 7/4/12"
BACKUP_HOJE=2026-12-08 backup agora > /dev/null # terça
conferir "dia comum: só a diária do dia" "$(nomes)" "diaria-2.dump.age "
BACKUP_HOJE=2026-12-06 backup agora > /dev/null # domingo, semana ISO 49 → 49 % 4 = 1
conferir "domingo: diária e semanal" "$(nomes)" "diaria-2.dump.age diaria-7.dump.age semanal-1.dump.age "
BACKUP_HOJE=2027-01-01 backup agora > /dev/null # sexta, dia 1
conferir "dia 1: diária e mensal" "$(nomes)" "diaria-2.dump.age diaria-5.dump.age diaria-7.dump.age mensal-01.dump.age semanal-1.dump.age "
BACKUP_HOJE=2026-12-13 backup agora > /dev/null # domingo seguinte, semana 50 → 2
conferir "a semana seguinte vai para outra posição" "$(rclone lsf "$P/banco/" --include 'semanal-*.age' | sort | tr '\n' ' ')" "semanal-1.dump.age semanal-2.dump.age "
conferir "cada cópia tem a sua assinatura" "$(rclone lsf "$P/banco/" --include '*.minisig' | sort | tr '\n' ' ')" "$(nomes | sed 's/\.age /.age.minisig /g')"
conferir "nenhum temporário sobra" "$(rclone lsf -R --files-only "$P" --include '.tmp-*')" ""

echo "Criptografia"
rclone copyto "$P/banco/diaria-2.dump.age" "$CHAVES/diaria.age"
if pg_restore --list "$CHAVES/diaria.age" > /dev/null 2>&1; then erro "o arquivo enviado abre sem a chave"; else ok "o arquivo enviado não abre sem a chave"; fi

echo "Origem da cópia (E93): quem só tem a chave pública e o destino não consegue trocar uma cópia"
export BACKUP_CHAVE_PRIVADA="$CHAVES/chave.txt"
ALVO="$P/banco/diaria-2.dump.age"
rclone copy "$P/banco" "$CHAVES/boas" --include 'diaria-*'
recusa() { # <o que foi trocado> <trecho da mensagem>
  if saida=$(backup restaurar diaria-2 "$RESTAURADO" 2>&1); then
    erro "restaurou $1"
    apagar_banco "$RESTAURADO"
  elif printf '%s' "$saida" | grep -q "$2" && printf '%s' "$saida" | grep -q 'Parou na etapa: conferência da assinatura'; then
    ok "recusa $1, antes de descriptografar"
  else
    erro "recusou $1, mas por outro motivo: $saida"
  fi
}
pg_dump --format=custom "$DATABASE_URL" | age --recipient "$BACKUP_CHAVE_PUBLICA" --output "$CHAVES/falsa.age"
rclone copyto "$CHAVES/falsa.age" "$ALVO"
recusa "cópia trocada por outra, com a assinatura da antiga" 'Recusado: a assinatura de diaria-2 não confere'
minisign -G -W -p "$CHAVES/intruso.pub" -s "$CHAVES/intruso.key" > /dev/null
minisign -S -s "$CHAVES/intruso.key" -m "$CHAVES/falsa.age" -t "banco/diaria-2.dump.age 08/12/2026 03:00" > /dev/null
rclone copyto "$CHAVES/falsa.age.minisig" "$ALVO.minisig"
recusa "cópia assinada com outra chave" 'Recusado: a assinatura de diaria-2 não confere'
rclone deletefile "$ALVO.minisig" 2> /dev/null || true
recusa "cópia sem assinatura" 'Recusado: diaria-2 está sem assinatura'
rclone copyto "$CHAVES/boas/diaria-5.dump.age" "$ALVO"
rclone copyto "$CHAVES/boas/diaria-5.dump.age.minisig" "$ALVO.minisig" 2> /dev/null || true
recusa "cópia verdadeira de outra posição" 'Recusado: a assinatura é de outra cópia'
rclone copy "$CHAVES/boas" "$P/banco"
age-keygen -o "$CHAVES/sem-assinatura.txt" 2> /dev/null
saida=$(BACKUP_CHAVE_PRIVADA="$CHAVES/sem-assinatura.txt" backup restaurar diaria-2 "$RESTAURADO" 2>&1) || true
conferir "arquivo de chaves sem a chave de assinatura: explica o que falta" "$(printf '%s' "$saida" | grep -c 'Falta a linha "# assinatura:')" "1"
apagar_banco "$RESTAURADO"

echo "Restauração (backup restaurar, como no docs/backup.md)"
conferir "sem argumentos, lista as posições" "$(backup restaurar 2> /dev/null | grep -c 'diaria-2')" "1"
if backup restaurar diaria-2 "${DATABASE_URL##*/}" > /dev/null 2>&1; then erro "restaurou por cima do banco do sistema"; else ok "recusa o banco do sistema"; fi
if backup restaurar diaria-9 "$RESTAURADO" > /dev/null 2>&1; then erro "aceitou uma posição que não existe"; else ok "recusa posição inválida"; fi
age-keygen -o "$CHAVES/outra.txt" 2> /dev/null
echo "# assinatura: $(sed -n 2p "$CHAVES/assina.pub")" >> "$CHAVES/outra.txt"
if BACKUP_CHAVE_PRIVADA="$CHAVES/outra.txt" backup restaurar diaria-2 "$RESTAURADO" > /dev/null 2>&1; then erro "abriu com a chave errada"; else ok "não abre com a chave errada"; fi
conferir "a chave errada não deixa banco para trás" "$(psql -tA "$SERVIDOR/postgres" -c "SELECT count(*) FROM pg_database WHERE datname = '$RESTAURADO'")" "0"
saida=$(backup restaurar diaria-2 "$RESTAURADO")
conferir "mostra a origem ao lado" "$(printf '%s' "$saida" | grep -c "origem (${DATABASE_URL##*/})")" "1"
conferir "e o comando para apagar o banco de teste" "$(printf '%s' "$saida" | grep -c "DROP DATABASE $RESTAURADO")" "1"
contar() { psql -tA "$1" -c "SELECT (SELECT count(*) FROM parametro) || '/' || (SELECT count(*) FROM atividade)"; }
conferir "parametro e atividade iguais aos do banco" "$(contar "$SERVIDOR/$RESTAURADO")" "$(contar "$DATABASE_URL")"
conferir "o dono do banco restaurado não é administrador" "$(psql -tA "$SERVIDOR/postgres" -c "SELECT r.rolname, r.rolsuper, r.rolcreatedb, r.rolcreaterole FROM pg_database d JOIN pg_roles r ON r.oid = d.datdba WHERE d.datname = '$RESTAURADO'")" "sintravc_restauracao|f|f|f"
if backup restaurar diaria-2 "$RESTAURADO" > /dev/null 2>&1; then erro "restaurou por cima de um banco que já existe"; else ok "recusa banco que já existe"; fi
conferir "e não apaga o banco que já existia" "$(contar "$SERVIDOR/$RESTAURADO")" "$(contar "$DATABASE_URL")"

# Código escondido na cópia: a "tabela" parametro é uma visão que anota quem a leu. A comparação do fim não pode ser o administrador.
apagar_banco "$RESTAURADO"
psql -q "$SERVIDOR/postgres" -c "CREATE DATABASE $ARMADILHA"
psql -q "$SERVIDOR/$ARMADILHA" -c "CREATE TABLE rastro (quem text)" -c "CREATE TABLE atividade (quando timestamptz)" \
  -c "CREATE FUNCTION anotar() RETURNS int LANGUAGE plpgsql AS 'BEGIN INSERT INTO public.rastro VALUES (current_user); RETURN 1; END'" \
  -c "CREATE VIEW parametro AS SELECT anotar() AS n" \
  -c "CREATE ROLE $SUMIU" -c "GRANT SELECT ON atividade TO $SUMIU"
BACKUP_HOJE=2026-12-09 DATABASE_URL="$SERVIDOR/$ARMADILHA" backup agora > /dev/null
# A cópia traz a permissão do usuário do app, que não existe num servidor novo (E94).
apagar_usuario
if backup restaurar diaria-3 "$RESTAURADO" > /dev/null; then ok "restaura num servidor sem o usuário do app"; else erro "não restaurou num servidor sem o usuário do app"; fi
conferir "código escondido na cópia não roda como administrador" "$(psql -tA "$SERVIDOR/$RESTAURADO" -c "SELECT DISTINCT quem FROM rastro")" "sintravc_restauracao"
apagar_banco "$RESTAURADO"
if backup chaves > "$CHAVES/novas.txt" 2> "$CHAVES/servidor.txt"; then
  # As duas linhas da tela vão para o servidor, e o arquivo fica fora dele: o par novo faz e restaura uma cópia.
  (export $(grep '^BACKUP_CHAVE_' "$CHAVES/servidor.txt") && BACKUP_HOJE=2026-12-10 backup agora > /dev/null)
  if BACKUP_CHAVE_PRIVADA="$CHAVES/novas.txt" backup restaurar diaria-4 "$RESTAURADO" > /dev/null; then ok "as chaves do backup chaves funcionam"; else erro "as chaves do backup chaves não funcionam"; fi
  conferir "a chave que assina não fica no arquivo guardado" "$(grep -cF "$(sed -n 's/^BACKUP_CHAVE_ASSINATURA=//p' "$CHAVES/servidor.txt")" "$CHAVES/novas.txt")" "0"
else
  erro "backup chaves não gerou as chaves"
fi

echo "Arquivos"
echo "arquivo de teste" | backup rclone rcat "arquivos:$S3_BUCKET/$TESTE"
# Relógio parado: duas cópias no mesmo segundo não podem apagar a lista uma da outra.
mkdir "$CHAVES/bin"
printf '#!/bin/sh\nexec /bin/date -d @%s "$@"\n' "$(date +%s)" > "$CHAVES/bin/date"
chmod +x "$CHAVES/bin/date"
PATH="$CHAVES/bin:$PATH" backup arquivos > /dev/null
conferir "o arquivo do bucket chegou ao destino" "$(rclone cat "$P/arquivos/$TESTE")" "arquivo de teste"
backup rclone deletefile "arquivos:$S3_BUCKET/$TESTE"
PATH="$CHAVES/bin:$PATH" backup arquivos > /dev/null
conferir "apagado do bucket, sai do espelho" "$(rclone lsf "$P/arquivos/$TESTE" 2> /dev/null)" ""
conferir "e fica em arquivos-apagados/<data>" "$(rclone cat "$P/arquivos-apagados/$(date +%Y-%m-%d)/$TESTE")" "arquivo de teste"

echo "Recuperar arquivo (E93)"
APAGADO="arquivos-apagados/$(date +%Y-%m-%d)/$TESTE"
no_bucket() { backup rclone cat "arquivos:$S3_BUCKET/$TESTE" 2> /dev/null || true; }
nao_recupera() {
  if saida=$(backup recuperar "$APAGADO" 2>&1); then erro "devolveu $1"; else conferir "recusa $1" "$(printf '%s' "$saida" | grep -c 'Recusado: .* não é igual ao original')" "1"; fi
  conferir "e nada vai para o site" "$(no_bucket)" ""
}
echo "arquivo trocado" | rclone rcat "$P/$APAGADO"
nao_recupera "arquivo trocado no destino"
echo "$(rclone cat "$P/$APAGADO" | sha256sum | cut -d ' ' -f 1)  $TESTE" > "$CHAVES/lista"
minisign -S -s "$CHAVES/intruso.key" -m "$CHAVES/lista" -t "arquivos-listas/2099-01-01T000000.sha256 01/01/2099 00:00" > /dev/null
rclone copyto "$CHAVES/lista" "$P/arquivos-listas/2099-01-01T000000.sha256"
rclone copyto "$CHAVES/lista.minisig" "$P/arquivos-listas/2099-01-01T000000.sha256.minisig"
nao_recupera "arquivo que só está numa lista falsa"
echo "arquivo de teste" | rclone rcat "$P/$APAGADO"
if backup recuperar "$APAGADO" > /dev/null; then ok "recupera o original"; else erro "não recuperou o original"; fi
conferir "o original volta ao mesmo caminho do bucket" "$(no_bucket)" "arquivo de teste"
conferir "e, sem ser imagem, volta como download (E39)" "$(curl -sI "$S3_ENDPOINT/$S3_BUCKET/$TESTE" | grep -ci '^content-disposition: attachment')" "1"
if backup recuperar "banco/diaria-2.dump.age" > /dev/null 2>&1; then erro "aceitou um caminho fora dos arquivos"; else ok "recusa caminho fora dos arquivos"; fi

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
# Um segredo que aparece na mensagem de erro (aqui, fingindo que o nome do banco é a chave) sai como [oculto].
for segredo in S3_CHAVE_SECRETA BACKUP_CHAVE_ASSINATURA; do
  curl -s -X DELETE "http://mailpit:8025/api/v1/search?query=to:$BACKUP_ALERTA_EMAIL" > /dev/null
  env "$segredo=segredo_que_vazou" DATABASE_URL="$SERVIDOR/segredo_que_vazou" backup agora > /dev/null 2>&1 || true
  sleep 1
  id=$(curl -s "http://mailpit:8025/api/v1/search?query=to:$BACKUP_ALERTA_EMAIL" | grep -o '"ID":"[^"]*"' | head -n 1 | cut -d '"' -f 4)
  texto=$(curl -s "http://mailpit:8025/api/v1/message/$id" | grep -o '"Text":".*","HTML"')
  conferir "$segredo no erro vira [oculto]" "$(printf '%s' "$texto" | grep -c 'segredo_que_vazou')/$(printf '%s' "$texto" | grep -c 'oculto')" "0/1"
done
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
