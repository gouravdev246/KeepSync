export default function DevicesLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-8 sm:px-6" aria-busy="true">
      <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="h-44 animate-pulse rounded-xl bg-slate-200" />
        <div className="h-44 animate-pulse rounded-xl bg-slate-200" />
      </div>
    </div>
  );
}
