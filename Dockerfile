# Imagem de homologação e produção (E81; docs/implantacao.md). Montada no próprio servidor pelo
# infra/deploy/implantar.sh. Dois alvos:
#   migrar  dependências completas, roda `pnpm db:migrar` antes de trocar a versão
#   app     só a saída standalone do Next
# Debian (glibc), como o Dockerfile.dev: o sharp tem binário pronto para ARM e x86.
FROM node:22.23.5-bookworm-slim AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable pnpm
WORKDIR /app

FROM base AS migrar
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY . .
ENV NODE_ENV=production
CMD ["pnpm", "db:migrar"]

FROM migrar AS build
# As variáveis são lidas a cada pedido (src/lib/env.ts), não no build: nada de segredo aqui.
RUN pnpm build

FROM node:22.23.5-bookworm-slim AS app
# O commit, para conferir em /api/saude qual versão está no ar.
ARG VERSAO=local
ENV VERSAO=$VERSAO \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
# Node como processo 1: recebe o SIGTERM e a fila de tarefas para com calma (E44).
CMD ["node", "server.js"]
