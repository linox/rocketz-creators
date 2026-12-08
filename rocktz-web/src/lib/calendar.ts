export type CalendarCell = {
  dateStr: string;
  dayNumber: number;
  isCurrentMonth: boolean;
};

export function localDateStr(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function toDateKey(value?: string | null) {
  if (!value) return "";
  return value.slice(0, 10);
}

export function getCalendarDays(selectedMonth: string): CalendarCell[] {
  const [yearStr, monthStr] = selectedMonth.split("-");
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const firstDay = new Date(year, monthIndex, 1);
  const lastDay = new Date(year, monthIndex + 1, 0);
  const startWeek = (firstDay.getDay() + 6) % 7;
  const daysInMonth = lastDay.getDate();
  const grid: CalendarCell[] = [];

  const prevLast = new Date(year, monthIndex, 0).getDate();
  for (let i = startWeek - 1; i >= 0; i -= 1) {
    const day = prevLast - i;
    const prevM = monthIndex === 0 ? 12 : monthIndex;
    const prevY = monthIndex === 0 ? year - 1 : year;
    grid.push({ dateStr: `${prevY}-${String(prevM).padStart(2, "0")}-${String(day).padStart(2, "0")}`, dayNumber: day, isCurrentMonth: false });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    grid.push({ dateStr: `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`, dayNumber: day, isCurrentMonth: true });
  }
  const remaining = grid.length <= 35 ? 35 - grid.length : 42 - grid.length;
  for (let day = 1; day <= remaining; day += 1) {
    const nextM = monthIndex === 11 ? 1 : monthIndex + 2;
    const nextY = monthIndex === 11 ? year + 1 : year;
    grid.push({ dateStr: `${nextY}-${String(nextM).padStart(2, "0")}-${String(day).padStart(2, "0")}`, dayNumber: day, isCurrentMonth: false });
  }
  return grid;
}

export function currentYearMonth(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(value: string, delta: number) {
  const [year, month] = value.split("-").map(Number);
  const next = new Date(year, month - 1 + delta, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
}

export type CalendarSource = "campaign" | "recurring";

export function calendarSourceTone(source: CalendarSource) {
  if (source === "recurring") {
    return {
      card: "border-purple-200 bg-purple-50 text-purple-900",
      tag: "border-purple-200 bg-purple-100 text-purple-800",
      dot: "bg-purple-500",
      legend: "text-purple-800",
      rail: "border-l-purple-400",
    };
  }
  return {
    card: "border-indigo-200 bg-indigo-50 text-indigo-900",
    tag: "border-indigo-200 bg-indigo-100 text-indigo-800",
    dot: "bg-indigo-500",
    legend: "text-indigo-800",
    rail: "border-l-indigo-400",
  };
}

export type PlanningDateKind = "delivery" | "post";

export const CALENDAR_FORMAT_KEYS = [
  "reel",
  "story",
  "post",
  "tiktok",
  "youtube",
  "live_instagram",
  "live_tiktok",
  "live_youtube",
  "live_meli",
  "live",
  "ugc",
  "pinterest",
  "blog",
  "podcast",
  "unboxing",
  "event",
  "other",
] as const;

const FORMAT_ALIASES: Record<string, string> = {
  reels: "reel",
  stories: "story",
  posts: "post",
  feed: "post",
  tik_tok: "tiktok",
  instagram_live: "live_instagram",
  live_ig: "live_instagram",
  live_tt: "live_tiktok",
  live_yt: "live_youtube",
  live_mercado_livre: "live_meli",
  evento: "event",
  outro: "other",
};

export function calendarFormatKeys(event: { formats?: string[] | null; format?: string | null }) {
  const source = event.formats?.length ? event.formats : event.format ? [event.format] : [];
  const keys: string[] = [];
  for (const raw of source) {
    const normalized = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
    const key = FORMAT_ALIASES[normalized] ?? normalized;
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

export function planningDateEvents(item: { id: number; planned_date?: string | null; post_date?: string | null }) {
  const events: { id: number; dateStr: string; kind: PlanningDateKind }[] = [];
  const delivery = toDateKey(item.planned_date);
  const post = toDateKey(item.post_date);
  if (delivery) events.push({ id: item.id, dateStr: delivery, kind: "delivery" });
  if (post) events.push({ id: item.id, dateStr: post, kind: "post" });
  return events;
}
