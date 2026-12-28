# Off-site database backup

An encrypted copy of the whole live database, stored with a company other than Render, every six hours. It is for the day Render, the Render account or the live database is lost. It is a second line next to [Render's own backups](database-backup-rollback-recovery.md), not a replacement: use those first when Render itself still works.

The files are in [`deploy/offsite-backup/`](../../deploy/offsite-backup). Nothing in the repository creates the job or the storage. The owner does, once, with the steps below.

## What each run does

1. Reads live, and only reads it, from one fixed moment. Entries saved during the run are in the next copy.
2. Restores the copy into a private PostgreSQL inside the job, with every link between tables checked.
3. Compares the copy with live: the row count of every table, voucher debits and credits, stock quantity and value, and factory bale weight. Everything must be equal.
4. Encrypts the copy with the public backup key. The job cannot open its own files, and neither can the storage company.
5. Uploads it: every run to `recent/`, the first of the day to `daily/`, the first of the month to `monthly/`.

The job fails, and Render reports it, when any step fails. Two failures still upload a file:

| Message | Meaning |
| --- | --- |
| `the restored copy does not match live` | The file is in `unverified/`. Read the lines above the message, which name the difference. |
| `rows of these tables may be missing` | A table's row rules hide rows from the job. Everything else is in the file. Give that table's rule the standard maintenance clause. |

Sign-in sessions are left out, so everyone signs in again after a restore.

### Why this copy is complete although it uses `--enable-row-security`

That option can leave rows out without saying so. Three things prevent it here: the job reads in the maintenance scope, which the row rules admit; it first looks for tables whose rules do not admit that scope and reads their size on disk, which no rule can hide; and `tests/offsite-backup-hidden-tables.database.test.ts` fails when a new table joins that list. On 2026-12-28 the list held 11 accounting tables, all empty on live.

## Not in the copy

Keep these with the private key, because a restored database is not enough without them:

- the live service's settings on Render, above all `SESSION_SECRET` and `TWO_FACTOR_ENCRYPTION_KEY`;
- the domain name's sign-in;
- files that are kept outside the database.

## Set it up

1. **Backup key.** On a computer with [age](https://github.com/FiloSottile/age) run `age-keygen -o erp-backup-key.txt`. It prints the public key (`age1...`). Keep the file in two safe places away from Render and away from the storage. Without it no copy can ever be opened. Never send it to anyone or paste it into Render.
2. **Storage.** In Cloudflare R2 create a private bucket. Add these rules in its settings:

   | Folder | Lock (nobody can delete) | Delete after |
   | --- | --- | --- |
   | `recent/` | 6 days | 7 days |
   | `daily/` | 30 days | 35 days |
   | `monthly/` | 365 days | 400 days |
   | `unverified/` | none | 14 days |

3. **Access key.** Create an R2 API token with "Object Read & Write" for that bucket only.
4. **Job.** In Render create a cron job from this repository with the values in [`render.yaml`](../../deploy/offsite-backup/render.yaml), in the same region as the database, and use the database's internal address. It is a paid job.
5. **Alarm.** Turn on Render's failure notifications for the job. For an alarm when a run does not happen at all, put a heartbeat monitor's address in `BACKUP_HEARTBEAT_URL`.
6. **Proof.** Run the job once by hand, then do the restore below into a new database. Write the date and the time it took in the private operations record. Repeat every three months.

## Restore

Needs the PostgreSQL 18 tools, age, rclone, the private key file and a new, empty PostgreSQL 18 database that offers the `pg_trgm` extension. The script refuses a database that is not empty.

```bash
export RCLONE_CONFIG_OFFSITE_TYPE=s3 RCLONE_CONFIG_OFFSITE_PROVIDER=Cloudflare
export RCLONE_CONFIG_OFFSITE_ENDPOINT=... RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID=... RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY=...
export BACKUP_BUCKET=... BACKUP_AGE_IDENTITY_FILE=erp-backup-key.txt RESTORE_DATABASE_URL=...
deploy/offsite-backup/restore.sh list
deploy/offsite-backup/restore.sh recent/erp-20261228T210907Z.dump.age
npm run db:restore:permissions
DATABASE_URL="$RESTORE_DATABASE_URL" npm run db:verify
```

A file downloaded from the storage's website works in place of `recent/...`. The ERP refuses to start until `db:restore:permissions` has run. Start it with the saved settings, check the totals with the accounts team, and only then let people in.
