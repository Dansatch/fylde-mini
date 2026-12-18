export function nextDispatchDate(
  approvedAt: Date,
  closures: string[] = [],
): string {
  // read the approval's calendar date and hour in uk time.
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(approvedAt);

  const value = (type: string) =>
    parts.find((part) => part.type === type)!.value;

  const ukDate = `${value("year")}-${value("month")}-${value("day")}`;
  const ukHour = Number(value("hour"));

  const candidate = new Date(`${ukDate}T00:00:00Z`); // dispatch day candidate, initially set to approval date

  if (ukHour >= 12) {
    candidate.setUTCDate(candidate.getUTCDate() + 1); // dispatch next day if approved after 12
  }

  const closed = new Set(closures);

  while (true) {
    const date = candidate.toISOString().slice(0, 10);
    const weekday = candidate.getUTCDay();

    if (weekday !== 0 && weekday !== 6 && !closed.has(date)) {
      return date;
    }

    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }
}
