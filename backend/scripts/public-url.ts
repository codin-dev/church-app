import { pool } from '../src/config/database';
import { frontendOrigin, setSavedDomain } from '../src/config/publicUrl';
import { readSavedDomain } from '../src/setup/domainSettings';

/** Prints the address people open the app at: the domain saved by the wizard, else PUBLIC_URL. Used by install.sh. */
async function main(): Promise<void> {
  setSavedDomain(await readSavedDomain());
  // The marker starts on its own line: loading the config can print notices (dotenv) before it
  console.log(`\nADRESA=${frontendOrigin().replace(/[\r\n]/g, '')}`);
}

main()
  .catch(() => {
    console.error('Nu am putut citi adresa.');
    process.exitCode = 1;
  })
  .finally(() => pool.end());
