# Off-site backup job of the live database: see docs/operations/offsite-backup.md.
FROM postgres:18-bookworm@sha256:d010eedf02d9fddccef1645e12d6ea4154b2b412606e130bc2149740613fcbc0
RUN apt-get update \
  && apt-get install -y --no-install-recommends age ca-certificates curl rclone \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /srv/backup && chown postgres:postgres /srv/backup
COPY --chown=postgres:postgres deploy/offsite-backup/*.sh deploy/offsite-backup/*.sql /srv/backup/
USER postgres
ENV HOME=/srv/backup
ENTRYPOINT []
CMD ["bash", "/srv/backup/backup.sh"]
