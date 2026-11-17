type ProviderModule = { default: typeof import('oidc-provider').default };
type ProviderClass = ProviderModule['default'];

// oidc-provider is ESM-only. tsc (module: commonjs) rewrites a literal
// `import()` into `require()`, so the compiled build uses an import built at
// runtime to stay a real dynamic import. Inside Vitest's module runner that
// form is unavailable ("A dynamic import callback was not specified"), so
// fall back to the literal import, which Vite handles.
const runtimeImport = new Function('specifier', 'return import(specifier)') as (
  specifier: string,
) => Promise<ProviderModule>;

async function importModule(): Promise<ProviderModule> {
  try {
    return await runtimeImport('oidc-provider');
  } catch (err) {
    if (err instanceof TypeError && /dynamic import callback/i.test(err.message)) {
      return import('oidc-provider');
    }
    throw err;
  }
}

let cached: Promise<ProviderClass> | undefined;

export function loadProviderClass(): Promise<ProviderClass> {
  if (!cached) {
    cached = importModule().then((mod) => mod.default);
    cached.catch(() => {
      cached = undefined;
    });
  }
  return cached;
}
