FROM node:24-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM dependencies AS demo
COPY index.html vite.config.mjs tsconfig.json ./
COPY src ./src
COPY demo ./demo
RUN mkdir -p node_modules/.vite && chown node:node node_modules/.vite
USER node
CMD ["npm", "run", "dev:demo", "--", "--host", "0.0.0.0", "--configLoader", "native"]

FROM dependencies AS build
COPY index.html vite.config.mjs tsconfig.json Caddyfile ./
COPY src ./src
COPY public ./public
COPY demo ./demo
COPY tests ./tests
COPY contract ./contract
COPY scripts ./scripts
COPY THIRD-PARTY-NOTICES.md ./
RUN npm test && npm run licenses && npm run build

FROM caddy:2-alpine AS production
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
