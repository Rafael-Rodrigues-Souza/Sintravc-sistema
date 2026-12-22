# Backup do SINTRAVC (T09; E27, E76). Ver docs/backup.md.
# A imagem do Postgres traz o pg_dump da mesma versão do banco (18).
FROM postgres:18.6-alpine

RUN apk add --no-cache age minisign rclone curl tzdata

# O cron segue o horário da Bahia: 03h00 de lá.
ENV TZ=America/Bahia

COPY backup.sh /usr/local/bin/backup
COPY testar.sh /backup/testar.sh
# Configuração do rclone vazia: os remotos vêm das variáveis RCLONE_CONFIG_<NOME>_*.
RUN mkdir -p /root/.config/rclone && touch /root/.config/rclone/rclone.conf \
 && chmod +x /usr/local/bin/backup \
 && echo '0 3 * * * . /backup/ambiente; backup diario > /proc/1/fd/1 2>&1' > /etc/crontabs/root

ENTRYPOINT ["backup"]
CMD ["cron"]
