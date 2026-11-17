type ProviderModule = typeof import('oidc-provider');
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

let cached: Promise<ProviderModule> | undefined;

/** The whole module (the class, `interactionPolicy`, `errors`), loaded once */
export function loadProviderModule(): Promise<ProviderModule> {
  if (!cached) {
    cached = importModule();
    cached.catch(() => {
      cached = undefined;
    });
  }
  return cached;
}

export async function loadProviderClass(): Promise<ProviderClass> {
  return (await loadProviderModule()).default;
}
