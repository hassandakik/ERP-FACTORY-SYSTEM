# Trial service on a private copy of the live database: see render.yaml beside this file.
# The ERP is built from a clone of main, because its release version is read from git history.
FROM node:24.22.2-bookworm-slim@sha256:01d566e8d94d8c619591d78652babfccd3c6992a3dffa9ed5ab39e11cf6c70e9
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git locales postgresql-common \
  && sed -i 's/^# *en_US.UTF-8 UTF-8/en_US.UTF-8 UTF-8/' /etc/locale.gen && locale-gen \
  && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
  && sed -i 's/^#\?create_main_cluster.*/create_main_cluster = false/' /etc/postgresql-common/createcluster.conf \
  && apt-get install -y --no-install-recommends postgresql-18 \
  && rm -rf /var/lib/apt/lists/*
ENV PATH=/usr/lib/postgresql/18/bin:$PATH PUPPETEER_SKIP_DOWNLOAD=1
RUN mkdir -p /srv/database /srv/trial /app \
  && chown postgres:postgres /srv/database /srv/trial /app && chmod 700 /srv/database
USER postgres
ENV HOME=/srv/trial
# Render passes the service's variables as build arguments: set TRIAL_REF to try a branch before it is merged.
ARG TRIAL_REF=sandbox/permanent-erp
# Render reuses this step while TRIAL_REF stays the same: to get newer commits, deploy with a cleared build cache.
RUN git clone --branch "$TRIAL_REF" https://github.com/hassandakik/ERP-FACTORY-SYSTEM.git /app
WORKDIR /app
RUN npm ci --include=dev --no-audit
COPY --chown=postgres:postgres client/src/pages/containers/useContainerQueries.ts client/src/pages/containers/ContainerFilters.tsx /app/client/src/pages/containers/
COPY --chown=postgres:postgres client/src/pages/daybook/daybookDesktopRows.tsx client/src/pages/daybook/daybookMobileItems.tsx client/src/pages/daybook/DaybookCondensedRows.tsx client/src/pages/daybook/AngolaTrade.tsx /app/client/src/pages/daybook/
COPY --chown=postgres:postgres server/services/intercompany/supplierDestinationRead.ts /app/server/services/intercompany/supplierDestinationRead.ts
COPY --chown=postgres:postgres server/services/vouchers/loadSupplierPurchaseOrdersPage.ts /app/server/services/vouchers/loadSupplierPurchaseOrdersPage.ts
COPY --chown=postgres:postgres server/routes/vouchers/attributeLedgerDestinations.ts /app/server/routes/vouchers/attributeLedgerDestinations.ts
COPY --chown=postgres:postgres client/src/pages/suppliers/ledgerSummaries.ts /app/client/src/pages/suppliers/ledgerSummaries.ts
COPY --chown=postgres:postgres client/src/pages/suppliers/useSupplierDetailDialogState.ts /app/client/src/pages/suppliers/useSupplierDetailDialogState.ts
COPY --chown=postgres:postgres client/src/pages/daybook/VoucherDetailsDialog.tsx client/src/pages/daybook/AngolaOrderDetails.tsx /app/client/src/pages/daybook/
COPY --chown=postgres:postgres server/routes/containers/syncAngola.ts /app/server/routes/containers/syncAngola.ts
COPY --chown=postgres:postgres server/routes/containers/purchaseOrderItemsUpdate.ts /app/server/routes/containers/purchaseOrderItemsUpdate.ts
COPY --chown=postgres:postgres server/routes/containers/containerFreightWriteRoutesStep.ts /app/server/routes/containers/containerFreightWriteRoutesStep.ts
COPY --chown=postgres:postgres client/src/pages/daybook/VoucherDetailsDialog.tsx /app/client/src/pages/daybook/VoucherDetailsDialog.tsx
COPY --chown=postgres:postgres client/src/pages/daybook/AngolaTrade.tsx /app/client/src/pages/daybook/AngolaTrade.tsx
COPY --chown=postgres:postgres server/services/vouchers/unifiedSupplierLedger.ts /app/server/services/vouchers/unifiedSupplierLedger.ts
COPY --chown=postgres:postgres client/src/pages/suppliers/supplierDisplay.ts /app/client/src/pages/suppliers/supplierDisplay.ts
COPY --chown=postgres:postgres client/src/pages/suppliers/SupplierDetailDialogTabsSection.tsx /app/client/src/pages/suppliers/SupplierDetailDialogTabsSection.tsx
COPY --chown=postgres:postgres client/src/pages/accounts/SupplierAccounts.tsx client/src/pages/accounts/AccountsTabs.tsx /app/client/src/pages/accounts/
COPY --chown=postgres:postgres client/src/pages/ContainerMargins.tsx /app/client/src/pages/ContainerMargins.tsx
COPY --chown=postgres:postgres client/src/app/PropertiesRoutes.tsx /app/client/src/app/PropertiesRoutes.tsx
COPY --chown=postgres:postgres server/routes/vouchers/supplierPurchaseOrderPaginationRoutes.ts /app/server/routes/vouchers/supplierPurchaseOrderPaginationRoutes.ts
RUN NODE_OPTIONS=--max-old-space-size=4096 node build.mjs
COPY deploy/permanent/run.sh /srv/trial/
EXPOSE 10000
CMD ["bash","/srv/trial/run.sh"]
