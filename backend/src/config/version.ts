/** The release version baked into the image (APP_VERSION build arg), or 'dev' for local runs. */
export function appVersion(env: NodeJS.ProcessEnv = process.env): string {
  return env.APP_VERSION?.trim() || 'dev';
}
