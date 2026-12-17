# widget.keeway.io: builds the script tag bundle and serves it with Caddy.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json tsup.config.ts ./
COPY src ./src
# Public PostHog project key (empty = no analytics). Set it on the service.
ARG KEEWAY_POSTHOG_KEY=""
ENV KEEWAY_POSTHOG_KEY=$KEEWAY_POSTHOG_KEY
RUN npx tsup && test -s dist/widget/v1/keeway.js

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist/widget /srv
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
