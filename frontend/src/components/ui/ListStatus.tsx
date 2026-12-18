type Props = { loading: boolean; message: string; retry: () => void };

export default function ListStatus({ loading, message, retry }: Props) {
  if (loading) {
    return (
      <div role="status" className="space-y-3 rounded-2xl border border-line bg-surface p-5">
        <span className="sr-only">Se încarcă…</span>
        {[1, 2, 3].map(row => (
          <div key={row} className="h-10 rounded-lg bg-slate-100 motion-safe:animate-pulse" />
        ))}
      </div>
    );
  }
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800">
      <p>{message}</p>
      <button type="button" className="min-h-12 rounded-xl border border-current px-4 font-semibold" onClick={retry}>
        Încearcă din nou
      </button>
    </div>
  );
}
