// Shown straight away while a screen loads, so a tap never feels ignored.
export default function PageLoading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse">
      <div className="mb-5 mt-1 h-7 w-40 rounded-lg bg-line" />
      <div className="flex flex-col gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-2xl border border-line bg-white p-4">
            <div className="h-3 w-24 rounded bg-line" />
            <div className="mt-3 h-4 w-3/4 rounded bg-line" />
            <div className="mt-2 h-4 w-1/2 rounded bg-line" />
          </div>
        ))}
      </div>
    </div>
  );
}
