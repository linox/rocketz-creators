import { currentYearMonth } from "@/lib/calendar";
import type { PlanningItem, PostMetrics, RecurringContract } from "@/lib/types";

export const ALL_RECURRING_MONTHS = "all";

export type RecurringMonthMetrics = {
  month: string;
  briefs: number;
  published: number;
  views: number;
  likes: number;
  comments: number;
  engagement: number | null;
  synced: number;
  cost: number;
  cpm: number | null;
};

export function yearMonthFromDate(value?: string | null): string | null {
  const match = value?.match(/^(\d{4}-\d{2})/);
  return match?.[1] ?? null;
}

export function planningItemMonth(item: Pick<PlanningItem, "month" | "planned_date" | "post_date">): string | null {
  const month = item.month?.match(/^(\d{4}-\d{2})/)?.[1];
  if (month) return month;
  return yearMonthFromDate(item.planned_date) ?? yearMonthFromDate(item.post_date);
}

export function listYearMonths(start: string, end: string): string[] {
  if (!/^\d{4}-\d{2}$/.test(start) || !/^\d{4}-\d{2}$/.test(end) || start > end) return [];
  const months: string[] = [];
  let [year, month] = start.split("-").map(Number);
  const [endYear, endMonth] = end.split("-").map(Number);
  while (year < endYear || (year === endYear && month <= endMonth)) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

export function recurringActiveMonths(
  contract: Pick<RecurringContract, "start_date" | "end_date" | "status">,
  items: Array<Pick<PlanningItem, "month" | "planned_date" | "post_date">>,
  now = currentYearMonth(),
): string[] {
  const itemMonths = items.map(planningItemMonth).filter((month): month is string => Boolean(month));
  const start = yearMonthFromDate(contract.start_date) ?? (itemMonths.length ? [...itemMonths].sort()[0] : now);
  const contractEnd = yearMonthFromDate(contract.end_date);
  let end = now;
  if (contract.status === "finished" && contractEnd) {
    end = contractEnd;
  } else if (contractEnd && contractEnd < now) {
    end = contractEnd;
  }
  if (end < start) end = start;
  return [...new Set([...listYearMonths(start, end), ...itemMonths])].sort();
}

function metricNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asMetrics(value: PostMetrics | null | undefined): PostMetrics {
  if (!value || typeof value !== "object") return {};
  return value;
}

export function summarizeRecurringMonth(
  month: string,
  items: PlanningItem[],
  costByCreator: Map<number, number>,
): RecurringMonthMetrics {
  const monthItems = items.filter((item) => planningItemMonth(item) === month);
  const published = monthItems.filter((item) => Boolean(item.published_url?.trim()));
  let likes = 0;
  let comments = 0;
  let views = 0;
  let engagementSum = 0;
  let engagementCount = 0;
  let synced = 0;
  const costs = new Map<number, number>();

  for (const item of published) {
    const metrics = asMetrics(item.metrics);
    likes += metricNumber(metrics.likes) ?? 0;
    comments += metricNumber(metrics.comments) ?? 0;
    views += metricNumber(metrics.views) ?? 0;
    const engagement = metricNumber(metrics.engagement);
    if (engagement != null) {
      engagementSum += engagement;
      engagementCount += 1;
    }
    if (metrics.synced_at) synced += 1;
    costs.set(item.creator_id, Math.max(costs.get(item.creator_id) ?? 0, costByCreator.get(item.creator_id) ?? 0));
  }

  const cost = [...costs.values()].reduce((sum, value) => sum + value, 0);

  return {
    month,
    briefs: monthItems.length,
    published: published.length,
    views,
    likes,
    comments,
    engagement: engagementCount ? engagementSum / engagementCount : null,
    synced,
    cost,
    cpm: cost > 0 && views > 0 ? (cost / views) * 1000 : null,
  };
}

export function summarizeRecurringMonths(
  months: string[],
  items: PlanningItem[],
  costByCreator: Map<number, number>,
): RecurringMonthMetrics[] {
  return months.map((month) => summarizeRecurringMonth(month, items, costByCreator));
}
