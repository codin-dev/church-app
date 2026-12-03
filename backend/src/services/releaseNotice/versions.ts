const RELEASE_VERSION = /^\d+\.\d+\.\d+$/;

export function isReleaseVersion(v: string): boolean {
  return RELEASE_VERSION.test(v);
}

/** Negative, zero or positive. Both arguments must be release versions (X.Y.Z). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}
