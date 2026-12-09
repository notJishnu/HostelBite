# Encrypted local recovery bundles

`mobile/scripts/backup-bundle.mjs` packages a custom-format PostgreSQL dump, an optional roles SQL export, and a local copy of the private `listing-photos` bucket. It never connects to Supabase, runs restored SQL, uploads off-site, or deletes source exports.

Use a stable, random 32-byte encryption key from the owner's secret manager in `HB_BACKUP_KEY_BASE64`. Keep a separately recoverable copy of that key; losing it makes the bundle unrecoverable. Never put the key in command arguments, Git, a backup manifest or an Expo variable.

From `mobile`, after exporting a consistent database/roles snapshot and photo tree:

```powershell
npm run backup:bundle -- create --database C:/RecoveryExports/database.dump --roles C:/RecoveryExports/roles.sql --photos C:/RecoveryExports/listing-photos --output C:/RecoveryExports/encrypted-run
npm run backup:bundle -- restore --archive C:/RecoveryExports/encrypted-run --output C:/RecoveryExports/restore-drill
```

Both output directories must be new. Creation rejects symlinks, unsafe paths, case-colliding names, nested output directories and oversized photos. Dumps and photo bytes are streamed through AES-256-GCM; SHA-256 and byte counts are stored in the encrypted manifest. `manifest.enc` is written last, so a bundle without it is incomplete. Restoring authenticates every file and checks its manifest hash. It refuses to overwrite existing files and removes each failed file's partial plaintext output. `RESTORE_COMPLETE.json` is written only after all payloads verify; never use files from an incomplete restore.

The input exports and successful restored files are plaintext and need protected storage. The tool avoids creating an additional plaintext dump during encryption; it does not erase the source exports. Windows directory/file permissions depend on the destination's inherited ACLs. Do not restore into a shared/public directory.

After local extraction, restore the dump/roles into a **fresh isolated** database using the supported Supabase restoration process. Review role definitions first. Restore the photo files through the Storage API with their original object keys and verify private access. Match account identities, order relationships and object hashes, and perform actual sign-in before accepting recovery. The existing local PostgreSQL drill validates synthetic database relationships and separate photo bytes; the bundle tests additionally validate encryption, hashes, wrong-key/tamper rejection, empty files and overwrite prevention. They do not establish a managed Auth/Storage restore.

The scripts are ready for an owner-controlled backup runner. A recurring export job, encrypted off-site destination, key escrow, retention policy and hosted restore drill still require setup; no production backup has been created or claimed by these local tests. See [release operations](RELEASE_OPERATIONS.md).
