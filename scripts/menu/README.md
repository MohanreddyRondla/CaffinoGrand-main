# Official menu

The menu printed in `docs/Menu final copy 1.pdf`: 29 categories, 228 dishes, 12 portions.

| File | What it is |
| --- | --- |
| `official-menu.mjs` | The menu data. Entries with a `check` note need the restaurant's confirmation. |
| `verify-pdf.mjs` | Compares every name and price with the text in the PDF. |
| `import-menu.mjs` | Loads the menu into a database. |
| `photo-sources.json`, `photos.mjs` | Which stock photo belongs to which dish, and the script that downloads and resizes them. |

## Import

From the repository root, with Docker running:

```powershell
node scripts/menu/import-menu.mjs --db=caffino_grand --dry-run   # everything, then rolled back
node scripts/menu/import-menu.mjs --db=caffino_grand
```

- `--db` is required; there is no default database.
- It first writes a checked backup to `backups/` and works in one transaction. If a customer, order, payment, booking or
  coupon would change, or a count is wrong, nothing is saved.
- The first run replaces the old menu. Dishes that past orders or coupons refer to are archived, not deleted.
- Later runs only add official dishes that are missing and photos for dishes without one. Changes made in the admin are
  kept. `--replace` resets the menu to the PDF and **discards menu changes made in the admin**.

Restore a backup into a new database, check it, then switch to it:
`docker exec -i caffino-grand-postgres-1 pg_restore -U caffino -d <new database> < backups/<file>.dump`

## Photos

`node scripts/menu/photos.mjs` downloads missing photos; run the import again to attach them. Credits:
`apps/web/public/menu/credits.json`. They are stock photos of the same kind of food, not Caffino Grand's dishes. To use
your own, put the file in `apps/web/public/menu/items` and enter its path in the dish form in the admin.

## Demo database

For trying things without touching the business data:

```powershell
docker exec caffino-grand-postgres-1 createdb -U caffino caffino_grand_demo    # once
cd apps/api
$env:POSTGRES_DB = "caffino_grand_demo"; $env:RAZORPAY_ENABLED = "false"; $env:PAYMENT_JOBS_ENABLED = "false"
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local"                  # creates the tables and the Owner
cd ../..; node scripts/menu/import-menu.mjs --db=caffino_grand_demo
```

Checks that run only on a `_demo` database, from `apps/web`: `node e2e/premium-menu-check.mjs` (browser) and
`node e2e/official-menu-orders.mjs <api log>` (cart, coupon, checkout).
