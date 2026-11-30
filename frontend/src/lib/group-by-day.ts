export type Dated = { updated_at: string };

/** Group items (already sorted newest first) into Today / Yesterday / date sections, in local time. */
export function groupByDay<T extends Dated>(items: T[], now = new Date()): { label: string; items: T[] }[] {
  const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  const groups: { label: string; items: T[] }[] = [];
  for (const item of items) {
    const d = new Date(item.updated_at);
    const label =
      dayKey(d) === dayKey(now)
        ? "Today"
        : dayKey(d) === dayKey(yesterday)
          ? "Yesterday"
          : d.toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
            });
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}
