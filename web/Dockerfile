FROM node:24.24.0-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24.24.0-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/next.config.js ./next.config.js
USER node
EXPOSE 5173
HEALTHCHECK --interval=5s --timeout=5s --start-period=30s --retries=12 CMD node -e "fetch('http://127.0.0.1:5173/api/service/health').then(async r => { await r.arrayBuffer(); process.exit(r.ok ? 0 : 1); }).catch(() => process.exit(1))"
CMD ["npm", "start"]
