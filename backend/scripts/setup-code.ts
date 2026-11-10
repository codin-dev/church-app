import { pool } from '../src/config/database';
import { SetupService } from '../src/setup/SetupService';

/** Prints a new setup code, replacing the old one (the backend also issues one at every start until the admin exists). Refuses once the install is complete or has an admin. */
async function main(): Promise<void> {
  const code = await new SetupService().issueCode();
  if (!code) {
    console.error('Nu se poate genera cod: instalarea este configurată sau are deja un administrator. Continuă în asistent cu contul de administrator.');
    process.exitCode = 1;
    return;
  }
  console.log(`Cod de configurare: ${code}`);
}

main()
  .catch(error => {
    console.error('Nu am putut genera codul:', (error as Error).message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
