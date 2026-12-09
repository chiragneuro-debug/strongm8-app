// Shown the moment Chat is tapped, shaped like the thread so nothing jumps
// when the messages arrive.
export default function Loading() {
  const bubbles = [
    { mine: false, w: "w-3/5" },
    { mine: true, w: "w-2/5" },
    { mine: false, w: "w-4/5" },
    { mine: true, w: "w-1/2" },
    { mine: false, w: "w-2/5" },
  ];
  return (
    <div aria-busy="true" aria-label="Loading chat" className="animate-pulse">
      <div className="mb-1 mt-1 h-3 w-20 rounded bg-line" />
      <div className="mb-5 h-7 w-32 rounded-lg bg-line" />
      <div className="flex min-h-[60vh] flex-col justify-end gap-2 pb-4">
        {bubbles.map((b, i) => (
          <div key={i} className={`flex ${b.mine ? "justify-end" : "justify-start"}`}>
            <div className={`h-10 ${b.w} rounded-2xl ${b.mine ? "rounded-br-md bg-navy/20" : "rounded-bl-md border border-line bg-white"}`} />
          </div>
        ))}
      </div>
    </div>
  );
}
