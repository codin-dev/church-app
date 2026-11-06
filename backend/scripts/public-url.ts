import { pool } from '../src/config/database';
import { publicUrlConfig, setSavedDomain } from '../src/config/publicUrl';
import { readSavedDomain } from '../src/setup/domainSettings';

/** Prints the address people open the app at: the domain saved by the wizard, else PUBLIC_URL. Used by install.sh. */
async function main(): Promise<void> {
  setSavedDomain(await readSavedDomain());
  // The marker starts on its own line: loading the config can print notices (dotenv) before it
  console.log(`\nADRESA=${publicUrlConfig().frontendUrl}`);
}

main()
  .catch(error => {
    console.error('Nu am putut citi adresa:', (error as Error).message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
