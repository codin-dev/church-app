# Putting a copy back by hand (Coolify)

Part of the [Coolify guide](../../deploy/COOLIFY.md). You need it in two cases:

- on a **new server**, after the old one was lost (the new Coolify does not list the old server's copies);
- when **moving an old install** ([migrate-existing.md](migrate-existing.md)), with a database copy and a folder of files from the old install.

The commands are longer than in the rest of the guide. Paste them one block at a time in the server's console and read what each one prints. If you can, let an AI assistant guide you with [ai/backup-restore.md](ai/backup-restore.md#coolify-backups-and-restore). Everything saved in the app after the copy was made is not in it.

Before you start, the app must have been deployed once on this server, with the kit's values already in its variables ([COOLIFY.md](../../deploy/COOLIFY.md), section 10e).

## 1. Find the names of the app's parts

```
sudo docker ps --format '{{.Names}}' | grep -E '^(postgres|backend|frontend)-'
sudo docker volume ls --format '{{.Name}}' | grep -E '_uploads$'
```

You should see three names such as `postgres-<id>`, `backend-<id>`, `frontend-<id>` (the same `<id>` in all three) and a volume `<id>_uploads`. In the commands below write them instead of `PG`, `API`, `WEB` and `VOLUME`.

## 2. Bring the copies onto the server

**From the S3 bucket.** Make a private file for the bucket's keys (it is deleted at the end of this step):

```
sudo install -m 600 /dev/null /root/rclone-s3.env
sudo nano /root/rclone-s3.env
```

Write in it these lines, with your values from the kit's S3 section (the endpoint without `https://`), save with Ctrl+O and Enter, close with Ctrl+X:

```
RCLONE_CONFIG_S3_TYPE=s3
RCLONE_CONFIG_S3_PROVIDER=Other
RCLONE_CONFIG_S3_ENDPOINT=<endpoint>
RCLONE_CONFIG_S3_REGION=<region>
RCLONE_CONFIG_S3_ACCESS_KEY_ID=<access key>
RCLONE_CONFIG_S3_SECRET_ACCESS_KEY=<secret key>
RCLONE_CONFIG_S3_NO_CHECK_BUCKET=true
```

List what the bucket holds, then download the newest database copy and the newest copy of the files (write the names exactly as the list shows them):

```
sudo docker run --rm --env-file /root/rclone-s3.env rclone/rclone:1.68.2 lsf -R --files-only s3:<bucket>
sudo install -d -m 700 /root/restore-download
sudo docker run --rm --env-file /root/rclone-s3.env -v /root/restore-download:/data rclone/rclone:1.68.2 copyto s3:<bucket>/<database-copy> /data/database.dump
sudo docker run --rm --env-file /root/rclone-s3.env -v /root/restore-download:/data rclone/rclone:1.68.2 copyto s3:<bucket>/<files-copy> /data/uploads.tar.gz
sudo rm -f /root/rclone-s3.env
sudo ls -l /root/restore-download
```

**When it worked:** the last command shows `database.dump` and `uploads.tar.gz`, neither with size 0. **When it did not:** an error about the keys or the bucket means a value in the file was wrong: make the file again. Delete `/root/rclone-s3.env` anyway.

**When moving an old install**, skip this step: [migrate-existing.md](migrate-existing.md) already put `database.dump` and `uploads.tar.gz` in `/root/restore-download`.

## 3. Stop the app (the database keeps running)

```
sudo docker stop WEB API
```

## 4. Put the database back

First check that the copy can be read:

```
sudo docker exec -i PG pg_restore --list < /root/restore-download/database.dump > /dev/null && echo "copy ok"
```

It must print `copy ok`. If it prints an error, **stop here** and ask for help: nothing has been changed yet. Then:

```
sudo docker exec -i -e PGOPTIONS="-c client_min_messages=warning" PG sh -c 'set -e
sql="$({ printf "%s\n" "DROP SCHEMA IF EXISTS public CASCADE;" "CREATE SCHEMA public AUTHORIZATION pg_database_owner;" "GRANT USAGE ON SCHEMA public TO PUBLIC;"; pg_restore --clean --if-exists --no-owner -f -; })"
printf "%s\n" "$sql" | psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -q -v ON_ERROR_STOP=1 --single-transaction > /dev/null' < /root/restore-download/database.dump
```

**When it worked:** it prints nothing. **When it did not:** it prints an error and the database stays as it was (all or nothing). Ask for help.

## 5. Put the files back

Look at the first names inside the files copy:

```
sudo tar -tzf /root/restore-download/uploads.tar.gz | head -n 5
```

You should see folders such as `branding/` or `certificates/`. If every name starts with another folder first (for example `uploads/branding/…`), add ` --strip-components=1` right after `tar -xzf /from/uploads.tar.gz` in the next command. Then:

```
sudo docker run --rm -v VOLUME:/uploads -v /root/restore-download:/from:ro alpine:3.22 sh -c 'set -e; d=/uploads/.before-restore-$(date +%s); mkdir "$d"
for e in /uploads/* /uploads/.[!.]*; do [ -e "$e" ] || continue; case "$e" in /uploads/.before-restore*) continue ;; esac; mv "$e" "$d"/; done
tar -xzf /from/uploads.tar.gz -C /uploads'
```

The files that were there before are moved into a folder `.before-restore-<number>`; nothing is deleted.

## 6. Start the app again

In Coolify press **Restart**. Open the Backend's **Logs**: you should see „✅ Migrations completed successfully” and **no** „Cod de configurare” line (the administrator from the copy exists). Open the site, sign in with an account from the copy, and check a few records, a logo or a document.

## 7. Clean up

The downloaded copies hold the church's data. After your check, delete them:

```
sudo rm -rf /root/restore-download
```
