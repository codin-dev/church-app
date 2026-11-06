import { randomUUID } from 'crypto';

/** Random per process. /health returns it, so the certificate check knows it reached this server and not someone else's */
export const INSTANCE_ID = randomUUID();
