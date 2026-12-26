# HMD connector read-only test service: see docs/hmd-connector-staging.md.
# Build from the repository root. The database is created empty inside the image
# and listens only inside the container. No ERP data or credential goes in.
FROM node:24.22.2-bookworm-slim@sha256:01d566e8d94d8c619591d78652babfccd3c6992a3dffa9ed5ab39e11cf6c70e9 AS builder
WORKDIR /app
ENV PUPPETEER_SKIP_DOWNLOAD=1
COPY package.json package-lock.json ./
COPY scripts/setup-git-hooks.mjs ./scripts/setup-git-hooks.mjs
COPY vendor/ ./vendor/
RUN npm ci --no-audit --bin-links=true
COPY . .
RUN node scripts/connector-staging/build.mjs /out/service.mjs

FROM node:24.22.2-bookworm-slim@sha256:01d566e8d94d8c619591d78652babfccd3c6992a3dffa9ed5ab39e11cf6c70e9 AS runtime
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates postgresql-common \
  && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
  && sed -i 's/^#\?create_main_cluster.*/create_main_cluster = false/' /etc/postgresql-common/createcluster.conf \
  && apt-get install -y --no-install-recommends postgresql-18 \
  && rm -rf /var/lib/apt/lists/*
ENV PATH=/usr/lib/postgresql/18/bin:$PATH \
  NODE_ENV=test \
  PGSSLMODE=disable \
  DATABASE_URL=postgres://postgres@127.0.0.1:5432/hmd_connector_staging
RUN mkdir -p /srv/database /srv/service && chown postgres:postgres /srv/database && chmod 700 /srv/database
COPY deploy/connector-staging/database.sh deploy/connector-staging/start.sh /srv/service/
USER postgres

FROM runtime AS database
COPY --from=builder /app /app
WORKDIR /app
RUN bash /srv/service/database.sh

FROM runtime
COPY --from=database --chown=postgres:postgres /srv/database /srv/database
COPY --from=builder /out/service.mjs /srv/service/service.mjs
WORKDIR /srv/service
EXPOSE 10000
CMD ["bash", "/srv/service/start.sh"]
