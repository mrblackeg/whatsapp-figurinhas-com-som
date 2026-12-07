# The bot process: WhatsApp socket, session state, ffmpeg conversion and the two pages.
# Vercel serves the UI (see web/); this image is the long-running side, and it runs anywhere with Docker.
FROM node:22-bookworm-slim

# ffmpeg/ffprobe do the conversion; tini reaps the child processes the launcher spawns.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV NODE_ENV=production \
    AUTH_DIR=/data/sessao \
    DATA_DIR=/data/dados \
    PAGE_HOST=0.0.0.0 \
    QR_PORT=3999 \
    LOCAL_INBOX_PORT=3998 \
    AUTO_UPDATE=false

# tsx runs the TypeScript sources directly, so dev dependencies are needed at runtime too.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# /data holds the WhatsApp session and the pending queue: mount a volume or the bot asks to be linked again.
VOLUME ["/data"]
EXPOSE 3999 3998

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["npm", "start"]
