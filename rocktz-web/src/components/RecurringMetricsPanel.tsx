"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PostMetricsPanel, type PostMetricsRow, type PostMetricsSyncStatusView } from "@/components/CampaignMetricsPanel";
import { formatMonthLabel } from "@/components/MonthScopeBar";
import { Select2Field } from "@/components/Select2Field";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/laravel";
import { userHidesCreatorValues } from "@/lib/auth";
import { useAuth } from "@/lib/use-auth";
import { alertApiError, alertSuccess, alertWarning } from "@/lib/alerts";
import { moneyCurrency } from "@/lib/geo";
import { usePrivacy } from "@/lib/privacy";
import {
  ALL_RECURRING_MONTHS,
  planningItemMonth,
  recurringActiveMonths,
  summarizeRecurringMonths,
} from "@/lib/recurring-metrics";
import type { PlanningItem, PostMetricsSyncProgress, RecurringContract } from "@/lib/types";

type Props = {
  contract: RecurringContract;
  items: PlanningItem[];
  month: string;
  onMonthChange: (month: string) => void;
  locale: string;
  formatNumber: (value: number) => string;
  onContract: (contract: RecurringContract) => void;
};

function networkHint(contentType: string): string {
  const type = contentType.toLowerCase();
  if (type.includes("tiktok")) return "tiktok";
  if (type.includes("youtube")) return "youtube";
  if (type.includes("instagram") || ["reel", "reels", "story", "stories", "post", "posts"].includes(type)) return "instagram";
  return "";
}

function statusFromProgress(
  phase: PostMetricsSyncStatusView["phase"],
  scopeLabel: string,
  progress: PostMetricsSyncProgress | null | undefined,
  message?: string | null,
): PostMetricsSyncStatusView | null {
  if (!progress) return null;
  return {
    phase,
    scopeLabel,
    total: progress.total,
    processed: progress.processed,
    message: message ?? null,
    items: progress.items,
  };
}

function formatEngagement(value: number | null, locale: string): string {
  if (value == null) return "—";
  return `${value.toLocaleString(locale, { maximumFractionDigits: 2 })}%`;
}

export function RecurringMetricsPanel({ contract, items, month, onMonthChange, locale, formatNumber, onContract }: Props) {
  const { t } = useTranslation("app");
  const hideCreatorValues = userHidesCreatorValues(useAuth());
  const { formatCurrency } = usePrivacy();
  const [scope, setScope] = useState(ALL_RECURRING_MONTHS);
  const [syncing, setSyncing] = useState<"all" | number | null>(null);
  const [syncStatus, setSyncStatus] = useState<PostMetricsSyncStatusView | null>(null);

  const activeMonths = useMemo(() => recurringActiveMonths(contract, items), [contract, items]);
  const showingAll = scope === ALL_RECURRING_MONTHS;

  const monthOptions = useMemo(() => {
    const months = [...activeMonths].sort().reverse();
    if (month && !months.includes(month)) {
      months.unshift(month);
    }
    return [
      { value: ALL_RECURRING_MONTHS, label: t("recurringDetail.metricsScopeAll") },
      ...months.map((value) => ({
        value,
        label: formatMonthLabel(value, locale),
      })),
    ];
  }, [activeMonths, locale, month, t]);

  const monthLabel = showingAll
    ? t("recurringDetail.metricsScopeAll")
    : monthOptions.find((option) => option.value === scope)?.label ?? scope;
  const scopedItems = useMemo(
    () => (showingAll ? items : items.filter((item) => planningItemMonth(item) === scope)),
    [items, scope, showingAll],
  );

  useEffect(() => {
    setSyncStatus(null);
  }, [scope]);

  const costByCreator = useMemo(() => {
    const map = new Map<number, number>();
    for (const row of contract.creators ?? []) {
      map.set(row.creator_id, hideCreatorValues ? 0 : Number(row.monthly_cache ?? row.monthly_fee ?? 0));
    }
    return map;
  }, [contract.creators, hideCreatorValues]);

  const monthRows = useMemo(
    () => summarizeRecurringMonths(activeMonths, items, costByCreator),
    [activeMonths, costByCreator, items],
  );

  const rows = useMemo<PostMetricsRow[]>(
    () =>
      scopedItems.map((item) => {
        const itemMonth = planningItemMonth(item);
        const title = item.title;
        return {
          id: item.id,
          creator: item.creator,
          published_link: item.published_url,
          metrics: item.metrics,
          subtitle: showingAll && itemMonth ? `${formatMonthLabel(itemMonth, locale)} · ${title}` : title,
          networkHint: networkHint(item.content_type),
          videoDownloadUrl:
            item.video_status === "approved" || item.status === "approved"
              ? item.video_download_url || item.media_url || item.submission_url || null
              : null,
          cost: costByCreator.get(item.creator_id) ?? 0,
          costKey: showingAll && itemMonth ? `${item.creator_id}:${itemMonth}` : item.creator_id,
        };
      }),
    [costByCreator, locale, scopedItems, showingAll],
  );

  function changeScope(next: string) {
    setScope(next);
    if (next !== ALL_RECURRING_MONTHS) onMonthChange(next);
  }

  async function refresh(itemId?: number) {
    const targets = rows.filter((row) => row.published_link?.trim() && (itemId == null || row.id === itemId));
    if (!targets.length) {
      await alertWarning(
        t("campaignDetail.metricsEmpty"),
        showingAll ? t("recurringDetail.metricsEmptyHintAll") : t("recurringDetail.metricsEmptyHint"),
      );
      return;
    }

    const initial: PostMetricsSyncStatusView = {
      phase: "queued",
      scopeLabel: monthLabel,
      total: targets.length,
      processed: 0,
      items: targets.map((row) => ({ id: row.id, status: "pending" })),
    };
    setSyncStatus(initial);
    setSyncing(itemId ?? "all");

    const refreshedItem = itemId == null ? null : items.find((item) => item.id === itemId);
    const itemMonth = refreshedItem ? planningItemMonth(refreshedItem) : null;
    const body =
      itemId != null
        ? { content_planning_item_id: itemId, ...(itemMonth ? { month: itemMonth } : {}) }
        : showingAll
          ? {}
          : { month: scope };

    try {
      const response = await api.syncRecurringPostMetrics(contract.id, body, (state) => {
        const phase = state.status === "queued" ? "queued" : "running";
        const next = statusFromProgress(phase, monthLabel, state.progress, state.message);
        setSyncStatus(next ?? { ...initial, phase });
      });
      if (response.data) onContract(response.data);
      const failures = Object.values(response.sync ?? {}).filter((item) => item && !item.ok);
      const message = failures.find((item) => item.message)?.message ?? null;
      setSyncStatus(
        statusFromProgress(failures.length > 0 ? "partial" : "done", monthLabel, response.progress, message) ?? {
          ...initial,
          phase: failures.length > 0 ? "partial" : "done",
          processed: targets.length,
          message,
          items: targets.map((row) => ({
            id: row.id,
            status: failures.length > 0 ? "failed" : "done",
            message,
          })),
        },
      );
      if (failures.length > 0) {
        await alertWarning(
          t("campaignDetail.metricsPartialTitle"),
          message || t("campaignDetail.metricsPartialHint", { count: failures.length }),
        );
      } else {
        await alertSuccess(t("campaignDetail.metricsUpdated"));
      }
    } catch (err) {
      const payload = err instanceof ApiError && err.payload && typeof err.payload === "object"
        ? err.payload as { progress?: PostMetricsSyncProgress; message?: string }
        : undefined;
      const message = err instanceof ApiError ? err.message : t("campaignDetail.metricsSyncFailed");
      setSyncStatus(statusFromProgress("failed", monthLabel, payload?.progress, message) ?? { ...initial, phase: "failed", message });
      if (err instanceof ApiError && err.status === 422) {
        await alertWarning(t("campaignDetail.metricsSyncFailed"), message);
      } else {
        await alertApiError(err);
      }
    } finally {
      setSyncing(null);
    }
  }

  const periodStart = activeMonths[0];
  const periodEnd = activeMonths[activeMonths.length - 1];
  const monthTotals = monthRows.reduce(
    (acc, row) => ({
      briefs: acc.briefs + row.briefs,
      published: acc.published + row.published,
      views: acc.views + row.views,
      likes: acc.likes + row.likes,
      comments: acc.comments + row.comments,
      cost: acc.cost + row.cost,
    }),
    { briefs: 0, published: 0, views: 0, likes: 0, comments: 0, cost: 0 },
  );
  const totalCpm = monthTotals.cost > 0 && monthTotals.views > 0 ? (monthTotals.cost / monthTotals.views) * 1000 : null;
  const currency = moneyCurrency(contract);

  return (
    <div className="flex flex-col gap-6">
      {showingAll ? (
        <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <h2 className="text-lg font-black text-slate-900">{t("recurringDetail.metricsByMonth")}</h2>
              <p className="mt-1 text-xs text-slate-500">{t("recurringDetail.metricsByMonthHint")}</p>
              {periodStart && periodEnd ? (
                <p className="mt-1 text-[11px] font-medium text-slate-400">
                  {t("recurringDetail.metricsActivePeriod", {
                    from: formatMonthLabel(periodStart, locale),
                    to: formatMonthLabel(periodEnd, locale),
                    count: activeMonths.length,
                  })}
                </p>
              ) : null}
            </div>
            <div className="w-full sm:w-56">
              <Select2Field
                theme="light"
                placeholder={t("recurringDetail.refMonth")}
                value={scope}
                options={monthOptions}
                disabled={syncing !== null}
                onChange={changeScope}
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-black tracking-wider text-slate-500 uppercase">
                  <th className="px-4 py-3">{t("recurringDetail.colMonth")}</th>
                  <th className="px-4 py-3">{t("recurringDetail.metricsMonthBriefs")}</th>
                  <th className="px-4 py-3">{t("campaignDetail.kpiPosts")}</th>
                  <th className="px-4 py-3">{t("campaignDetail.colViews")}</th>
                  <th className="px-4 py-3">{t("campaignDetail.colLikes")}</th>
                  <th className="px-4 py-3">{t("campaignDetail.colComments")}</th>
                  <th className="px-4 py-3">{t("campaignDetail.colEngagement")}</th>
                  <th className="px-4 py-3">{t("campaignDetail.kpiCpm")}</th>
                  <th className="px-4 py-3 text-right">{t("campaignDetail.colActions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                      {t("recurringDetail.metricsEmptyAll")}
                    </td>
                  </tr>
                ) : (
                  monthRows.map((row) => (
                    <tr key={row.month} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5 font-bold text-slate-900">{formatMonthLabel(row.month, locale)}</td>
                      <td className="px-4 py-3.5 font-medium text-slate-600">{formatNumber(row.briefs)}</td>
                      <td className="px-4 py-3.5 font-black text-slate-900">{formatNumber(row.published)}</td>
                      <td className="px-4 py-3.5 font-black text-slate-900">{row.published ? formatNumber(row.views) : "—"}</td>
                      <td className="px-4 py-3.5 font-black text-slate-900">{row.published ? formatNumber(row.likes) : "—"}</td>
                      <td className="px-4 py-3.5 font-black text-slate-900">{row.published ? formatNumber(row.comments) : "—"}</td>
                      <td className="px-4 py-3.5 font-black text-slate-900">{formatEngagement(row.engagement, locale)}</td>
                      <td className="px-4 py-3.5 font-black text-slate-900">{row.cpm == null ? "—" : formatCurrency(row.cpm, currency)}</td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => changeScope(row.month)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-black tracking-wider text-slate-600 uppercase hover:bg-slate-50"
                        >
                          {t("recurringDetail.metricsViewMonth")}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {monthRows.length > 0 ? (
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50 text-xs font-black text-slate-900">
                    <td className="px-4 py-3">{t("recurringDetail.metricsAllMonthsTotal")}</td>
                    <td className="px-4 py-3">{formatNumber(monthTotals.briefs)}</td>
                    <td className="px-4 py-3">{formatNumber(monthTotals.published)}</td>
                    <td className="px-4 py-3">{formatNumber(monthTotals.views)}</td>
                    <td className="px-4 py-3">{formatNumber(monthTotals.likes)}</td>
                    <td className="px-4 py-3">{formatNumber(monthTotals.comments)}</td>
                    <td className="px-4 py-3">—</td>
                    <td className="px-4 py-3">{totalCpm == null ? "—" : formatCurrency(totalCpm, currency)}</td>
                    <td className="px-4 py-3" />
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </div>
      ) : null}

      <PostMetricsPanel
        rows={rows}
        locale={locale}
        formatNumber={formatNumber}
        syncing={syncing}
        syncStatus={syncStatus}
        onRefresh={(rowId) => void refresh(rowId)}
        emptyLabel={showingAll ? t("recurringDetail.metricsEmptyAll") : t("recurringDetail.metricsEmpty")}
        emptyHint={showingAll ? t("recurringDetail.metricsHintAll") : t("recurringDetail.metricsHint")}
        currency={currency}
        syncQueuedHint={showingAll ? t("recurringDetail.metricsSyncQueuedHintAll") : undefined}
        headerExtra={
          showingAll ? null : (
            <div className="w-full sm:w-56">
              <Select2Field
                theme="light"
                placeholder={t("recurringDetail.refMonth")}
                value={scope}
                options={monthOptions}
                disabled={syncing !== null}
                onChange={changeScope}
              />
            </div>
          )
        }
      />
    </div>
  );
}
