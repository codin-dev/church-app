# Moving an existing install to the new Coolify app

For a church whose app already runs on Coolify in the **previous layout**: a Backend and a Frontend built by Coolify from a Git repository, a separate Coolify **PostgreSQL** database, the uploaded files in a folder on the server, and often the API on its own address (for example `api.biserica.example.test`). After the move, the app is one Coolify resource made from the pasted file ([COOLIFY.md](../../deploy/COOLIFY.md)), with the same data, the same accounts and the same passkeys.

The move keeps the old database and files untouched: if something goes wrong, you start the old apps again ([Going back](#going-back)). An AI assistant can follow the same steps from [ai/migrate-existing.md](ai/migrate-existing.md).

Plan about an hour with the app stopped, and tell the members beforehand. The example domain is `biserica.example.test`.

## 0. Get the new app's file

On the same server: do [COOLIFY.md](../../deploy/COOLIFY.md) step 1 (the files), then run the bootstrap:

```
sudo bash /opt/church-app/deploy/coolify-bootstrap.sh
```

It sees that Coolify is already installed („Coolify este deja instalat pe acest server; nu îl instalez din nou și nu creez alt cont.”), asks only the access key, lets the server download the new app, and prints the file you will paste in step 5. Nothing of the old app is changed.

## 1. Check the database version

The move works only from **PostgreSQL 17** to PostgreSQL 17. In the server's console:

```
sudo docker ps --format '{{.Names}}  {{.Image}}' | grep -i postgres
```

The old database's line shows an image such as `postgres:17-alpine`; its name (first column) is `OLD_PG` below. If the image says 15 or 16, **stop**: this guide does not cover that case. Ask whoever delivered the app.

## 2. Write down the old secret keys

In Coolify open the old **Backend** application, then **Environment Variables**. Copy these values into your password manager, in a note called for example "old kit":

`DB_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `EMAIL_SETTINGS_ENCRYPTION_KEY`, `PUBLIC_CERTIFICATE_VERIFICATION_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and, when they exist, `WEBAUTHN_RP_ID` and `FRONTEND_URL`.

**A name appears twice** (for example once in the list and once in a shared list)? Only one value is the one the app uses. While the old Backend still runs, open its **Terminal** in Coolify and type, for each such name:

```
printenv JWT_SECRET
```

It prints the value in use: write that one down. `EMAIL_SETTINGS_ENCRYPTION_KEY` must be exactly 64 characters, digits and the letters a to f.

## 3. Check the passkey name

Passkeys (sign-in with a phone or a fingerprint) belong to a name. The old name is the value of `WEBAUTHN_RP_ID`, or, when it does not exist, the domain in `FRONTEND_URL` (without `https://`). The new app uses the domain you will give its Frontend.

- Same name (for example both `biserica.example.test`): nothing to do.
- The new domain ends with the old name (old `biserica.example.test`, new `app.biserica.example.test`): you will set `WEBAUTHN_RP_ID` to the old name in step 6.
- Otherwise the passkeys cannot move. People sign in with their password and make a new passkey.

## 4. Stop the old app and take the copies

1. In Coolify press **Stop** on the old **Frontend** and the old **Backend**. Leave the database running.
2. In the old Backend's **Persistent Storage**, note the folder on the server that holds `/app/uploads` (for example `/data/church/uploads`). It is `<old-uploads-folder>` below.
3. In the server's console, write `OLD_PG` and the folder in these commands:

```
sudo install -d -m 700 /root/restore-download
sudo docker exec OLD_PG sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' | sudo tee /root/restore-download/database.dump > /dev/null
sudo tar -czf /root/restore-download/uploads.tar.gz -C <old-uploads-folder> .
sudo ls -l /root/restore-download
```

**When it worked:** the list shows `database.dump` and `uploads.tar.gz`, neither with size 0. **When it did not:** an error from `pg_dump` usually means a wrong `OLD_PG` name; check it with step 1.

## 5. Make the new resource (do not deploy yet)

Follow [COOLIFY.md](../../deploy/COOLIFY.md) steps 5 and 6: paste the file, give the Frontend the address people already use (`https://biserica.example.test`), and the Backend the same address with `/api/v1` and **Keep prefixes**. If Coolify warns that the domain is used by the old Frontend, remove the domain from the old (stopped) Frontend first and note it, for [Going back](#going-back).

## 6. Put the old keys in, before the first Deploy

In the new resource open **Environment Variables** and replace these values with the ones from your old kit:

| Old name | Name in the new resource |
| --- | --- |
| `DB_PASSWORD` | `SERVICE_PASSWORD_64_DBPASSWORD` |
| `JWT_SECRET` | `SERVICE_HEX_64_JWTSECRET` |
| `JWT_REFRESH_SECRET` | `SERVICE_HEX_64_JWTREFRESH` |
| `EMAIL_SETTINGS_ENCRYPTION_KEY` | `SERVICE_HEX_64_EMAILKEY` |
| `PUBLIC_CERTIFICATE_VERIFICATION_SECRET` | `SERVICE_HEX_64_CERTSECRET` |
| `VAPID_PUBLIC_KEY` | `VAPID_PUBLIC_KEY` |
| `VAPID_PRIVATE_KEY` | `VAPID_PRIVATE_KEY` |
| `WEBAUTHN_RP_ID` (only when step 3 said so) | `WEBAUTHN_RP_ID` |

Copy each value exactly, without spaces and without quotes around it. Save. These must be in place **before the first Deploy**: the database is created with the first password, and after that `SERVICE_PASSWORD_64_DBPASSWORD` must never change again.

## 7. Deploy, then put the data in

1. Press **Deploy** and wait until the three parts run. The new database is still empty at this point (its log shows a setup code: ignore it, do **not** open `/setup`).
2. Follow [Putting a copy back by hand](coolify-restore-by-hand.md), steps 1 and 3 to 7 (step 2 is not needed: the copies are already in `/root/restore-download`).

**When it did not work:** the Backend log shows „EMAIL_SETTINGS_ENCRYPTION_KEY trebuie să aibă exact 64 de caractere hexazecimale.”: the value in `SERVICE_HEX_64_EMAILKEY` was pasted with a space or a quote, or is not the old key. Fix it and press **Restart**.

## 8. Check

1. Open `https://biserica.example.test` and sign in with an existing account and its old password.
2. On a phone, sign in with a passkey (if people used them).
3. Open a document or look at the church's logo: the files are there.
4. In **Setări**, at Email, send a test message: the saved e-mail password still works.
5. **Setări** shows „Versiunea instalată: …” in the card „Despre aplicație”. Download the **recovery kit** now and keep it as in [COOLIFY.md](../../deploy/COOLIFY.md) section 9. If you set `WEBAUTHN_RP_ID` in step 6, check that the new kit has a line `WEBAUTHN_RP_ID=` with the same value. Only then delete the "old kit" note.
6. Set up the backups to S3 (COOLIFY.md section 10).

People who installed the app on their phone may have to close it and open it again.

## 9. Keep the old app for a few weeks

Do **not** delete the old Backend, Frontend, database or uploads folder: leave them stopped for some weeks, until you are sure nothing is missing. Then delete them in Coolify.

**The old API address (optional).** Phones that still run the old saved app call the old API address for a while. For one or two weeks you can point it at the new Backend: in the Backend's **Domains** write both addresses separated by a comma, `https://biserica.example.test/api/v1,https://api.biserica.example.test/api/v1`, keep **Keep prefixes**, and press **Redeploy**. Afterwards remove the second address and redeploy again.

## Going back

If the new app does not work and you cannot fix it: press **Stop** on the new resource, put the domain back on the old Frontend if you removed it, and press **Start** on the old Backend and Frontend. The old database was only copied, never changed. Anything saved in the new app in the meantime is lost.
