import { pool } from '../src/config/database';
import { config } from '../src/config/env';
import { setSavedDomain } from '../src/config/publicUrl';
import { DomainService } from '../src/setup/DomainService';
import { SetupService } from '../src/setup/SetupService';
import { readSavedDomain } from '../src/setup/domainSettings';
import { USAGE_MESSAGE, fetchRunningAddress, fetchRunningInstanceId, runDomainClear, runDomainPreflight, runDomainSet, runDomainShow } from '../src/setup/domainCli';

/**
 * Domain of a finished install, from the server: domain.js set <name> | clear | show. Run inside the backend container by
 * deploy/domain.sh. The exit code tells the caller whether the domain changed (0) so it can restart the backend.
 */
async function main(): Promise<number> {
  const [command, name] = process.argv.slice(2);
  const base = { caddyAdminUrl: config.proxy.caddyAdminUrl, out: (line: string) => console.log(line), err: (line: string) => console.error(line) };
  setSavedDomain(await readSavedDomain());
  if (command === 'show') return runDomainShow({ ...base, fetchRunningAddress: () => fetchRunningAddress() });
  if (command === 'check' && (name === 'set' || name === 'clear')) {
    // Before the confirmation: refuses an open wizard or a missing proxy without asking anything
    return runDomainPreflight(name, { ...base, isSetupComplete: () => new SetupService().isComplete() });
  }
  if (command === 'clear') return runDomainClear({ ...base, makeService: async () => new DomainService(), isSetupComplete: async () => true });
  if (command === 'set') {
    return runDomainSet(name, {
      ...base,
      isSetupComplete: () => new SetupService().isComplete(),
      // The certificate check must reach the running server, not this process: its instance id comes from /health
      makeService: async () => new DomainService({ expectedInstanceId: await fetchRunningInstanceId() }),
    });
  }
  console.error(USAGE_MESSAGE);
  return 2;
}

main()
  .then(code => { process.exitCode = code; })
  .catch(error => {
    console.error('Comanda a eșuat:', (error as Error).message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
