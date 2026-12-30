FROM node:22-slim

# Claude Code (el programa que habla con tu cuenta de Claude)
RUN npm install -g @anthropic-ai/claude-code@latest && npm cache clean --force

ENV NODE_ENV=production \
    PORT=8787 \
    DATA_DIR=/data \
    DISABLE_AUTOUPDATER=1

WORKDIR /app
COPY server.mjs health.mjs ./
RUN mkdir -p /data && chown -R node:node /data

# corre como usuario sin privilegios
USER node
EXPOSE 8787

# si queda colgado (3 controles fallidos seguidos), Docker lo reinicia solo
HEALTHCHECK --interval=60s --timeout=10s --start-period=30s --retries=3 CMD ["node", "health.mjs"]

CMD ["node", "server.mjs"]
