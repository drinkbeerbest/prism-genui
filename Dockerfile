# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ENV PRISM_BUILD_STANDALONE=1

COPY . .
RUN --mount=type=secret,id=npm_ca --mount=type=cache,target=/root/.npm,sharing=locked <<'BUILD'
set -eu
if [ -f /run/secrets/npm_ca ]; then
  export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca
fi
npm ci --no-audit --no-fund
mkdir -p public
npm run build

mv .next/standalone /opt/prism
mv .next/static /opt/prism/.next/static
mv public /opt/prism/public
mkdir /opt/prism/licenses
cp LICENSE docs/licenses.md /opt/prism/
cp node_modules/echarts/LICENSE /opt/prism/licenses/ECharts-LICENSE.txt
cp node_modules/echarts/NOTICE /opt/prism/licenses/ECharts-NOTICE.txt
cp node_modules/@fontsource-variable/dm-sans/LICENSE /opt/prism/licenses/DM-Sans-OFL.txt
cp node_modules/@fontsource/ibm-plex-mono/LICENSE /opt/prism/licenses/IBM-Plex-Mono-OFL.txt
rm -rf node_modules .next
BUILD

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
LABEL org.opencontainers.image.title="Prism" \
      org.opencontainers.image.source="https://github.com/drinkbeerbest/prism-genui" \
      org.opencontainers.image.licenses="MIT"

COPY --from=build --chown=node:node /opt/prism/ ./

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=4s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/', { signal: AbortSignal.timeout(2500) }).then(response => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "server.js"]
