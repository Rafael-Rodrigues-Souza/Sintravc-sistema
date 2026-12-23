#!/bin/sh
# Põe no ar a versão da pasta atual (o checkout do runner), em homolog ou producao (E81).
#
#   sh infra/deploy/implantar.sh homolog
#
# Ordem: monta a imagem, faz o backup (só produção), migra o banco e só então troca o app.
# Se o backup ou a migração falham, o app que está no ar nem é tocado. Se a versão nova não fica
# saudável, volta a anterior. Os segredos vêm de /opt/sintravc/<ambiente>.env e, os do
# administrador do banco e do backup, de /opt/sintravc/<ambiente>.admin.env (E94; docs/implantacao.md).
set -eu

AMBIENTE="${1:?Uso: implantar.sh homolog|producao}"
ARQUIVO="/opt/sintravc/$AMBIENTE.env"
ADMIN="/opt/sintravc/$AMBIENTE.admin.env"
IMAGEM="sintravc-$AMBIENTE"
VERSAO="$(git rev-parse --short HEAD)"

[ -r "$ARQUIVO" ] || { echo "Falta $ARQUIVO (modelo em infra/deploy/ambiente.exemplo)."; exit 1; }
[ -r "$ADMIN" ] || { echo "Falta $ADMIN (modelo em infra/deploy/ambiente.admin.exemplo)."; exit 1; }
# O app recebe o $ARQUIVO inteiro: os segredos do administrador e do backup não podem estar nele.
sobrando="$(grep -oE '^(POSTGRES_PASSWORD|DATABASE_URL_ADMIN|BACKUP_[A-Z_]*|RCLONE_[A-Z_]*)=' "$ARQUIVO" | tr -d '=' | tr '\n' ' ')"
[ -z "$sobrando" ] || { echo "Passe de $ARQUIVO para $ADMIN: $sobrando"; exit 1; }
dc() { docker compose -f infra/deploy/compose.yml --env-file "$ARQUIVO" --env-file "$ADMIN" "$@"; }

echo "== Montando a versão $VERSAO"
docker build --target migrar -t "$IMAGEM-migrar:nova" .
docker build --target app --build-arg "VERSAO=$VERSAO" -t "$IMAGEM:nova" .

echo "== Serviços"
# Na primeira vez ainda não há "no-ar": o app só sobe depois da migração, lá embaixo.
servicos="$(dc config --services)"
dc up -d --wait --remove-orphans $(echo "$servicos" | grep -vx 'app\|minio-init')
if echo "$servicos" | grep -qx minio-init; then dc run --rm minio-init; fi

if [ "$AMBIENTE" = producao ]; then
  echo "== Backup antes da migração (E28)"
  dc --profile backup run --rm --build backup agora
fi

echo "== Migração"
dc --profile implantar run --rm migrar

echo "== Trocando a versão"
if docker image inspect "$IMAGEM:no-ar" >/dev/null 2>&1; then
  docker tag "$IMAGEM:no-ar" "$IMAGEM:anterior"
fi
docker tag "$IMAGEM:nova" "$IMAGEM:no-ar"
if ! dc up -d --wait --wait-timeout 120 --force-recreate --no-deps app; then
  echo "A versão $VERSAO não ficou saudável. Últimas linhas do app:"
  dc logs --tail 80 app
  if docker image inspect "$IMAGEM:anterior" >/dev/null 2>&1; then
    echo "== Voltando para a versão anterior"
    docker tag "$IMAGEM:anterior" "$IMAGEM:no-ar"
    dc up -d --wait --wait-timeout 120 --force-recreate --no-deps app
  fi
  exit 1
fi

# O checkout novo pode ter mudado o Caddyfile.
dc exec caddy caddy reload --config /etc/caddy/Caddyfile

echo "== Limpeza"
docker image prune -f
docker builder prune -f --filter until=168h

echo "Versão $VERSAO no ar em $AMBIENTE."
