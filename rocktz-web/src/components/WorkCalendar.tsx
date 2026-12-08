"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/cn";
import { calendarFormatKeys, calendarSourceTone, getCalendarDays, localDateStr, toDateKey } from "@/lib/calendar";
import type { CalendarEvent } from "@/lib/types";
import { intlLocale, normalizeLocale } from "@/i18n/locales";

export function WorkCalendar({
  month,
  events,
  showCreator = true,
  showCompany = false,
}: {
  month: string;
  events: CalendarEvent[];
  showCreator?: boolean;
  showCompany?: boolean;
}) {
  const { t, i18n } = useTranslation("app");
  const locale = intlLocale(normalizeLocale(i18n.language));
  const byDay = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const key = toDateKey(event.date);
    const list = byDay.get(key) ?? [];
    list.push(event);
    byDay.set(key, list);
  }
  for (const list of byDay.values()) {
    list.sort((a, b) => (a.company?.name || "").localeCompare(b.company?.name || "", locale) || a.title.localeCompare(b.title, locale));
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/70 py-3 text-center text-xs font-extrabold tracking-wider text-slate-500 uppercase">
            {[t("recurring.weekMon"), t("recurring.weekTue"), t("recurring.weekWed"), t("recurring.weekThu"), t("recurring.weekFri"), t("recurring.weekSat"), t("recurring.weekSun")].map((day) => (
              <div key={day}>{day}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 auto-rows-[9.5rem] divide-x divide-y divide-slate-100">
            {getCalendarDays(month).map((cell) => {
              const dayEvents = byDay.get(cell.dateStr) ?? [];
              const isToday = cell.dateStr === localDateStr();
              return (
                <div key={cell.dateStr} className={cn("flex h-full min-h-0 flex-col overflow-hidden p-2", cell.isCurrentMonth ? "bg-white" : "bg-slate-50/40 text-slate-300")}>
                  <div className="mb-1.5 flex shrink-0 items-center justify-between">
                    <span className={cn("flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold", isToday ? "bg-brand-primary text-white" : cell.isCurrentMonth ? "text-slate-700" : "text-slate-300")}>{cell.dayNumber}</span>
                    {dayEvents.length > 1 ? (
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[9px] font-black text-slate-500">{dayEvents.length}</span>
                    ) : null}
                  </div>
                  <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain pr-0.5">
                    {dayEvents.map((event) => {
                      const tone = calendarSourceTone(event.source);
                      const formatLabel = calendarFormatKeys(event)
                        .map((key) => t(`recurring.shortFormats.${key}`, { defaultValue: key }))
                        .join(" · ");
                      return (
                        <Link
                          key={event.id}
                          href={event.href}
                          className={cn("block w-full rounded-lg border p-1.5 text-left text-[10px] font-bold transition-all hover:scale-[1.02]", tone.card)}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className={cn("rounded px-1 py-px text-[8px] font-black tracking-wide uppercase", tone.tag)}>{event.source === "recurring" ? t("calendar.sourceRecurring") : t("calendar.sourceCampaign")}</span>
                            {showCreator ? <span className="truncate text-[9px] font-semibold">{event.creator?.artistic_name}</span> : null}
                          </div>
                          <p className="mt-0.5 truncate font-bold">{event.title}</p>
                          {showCompany && event.company?.name ? <p className="truncate text-[9px] font-semibold opacity-70">{event.company.name}</p> : null}
                          <p className="truncate text-[9px] font-medium opacity-80">
                            {t(`calendar.kind.${event.kind}`)}
                            {formatLabel ? ` · ${formatLabel}` : ""}
                          </p>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-3 border-t border-slate-100 px-4 py-3 text-[10px] font-bold uppercase">
        <span className={cn("inline-flex items-center gap-1.5", calendarSourceTone("campaign").legend)}>
          <span className={cn("h-2 w-2 rounded-full", calendarSourceTone("campaign").dot)} /> {t("calendar.sourceCampaign")}
        </span>
        <span className={cn("inline-flex items-center gap-1.5", calendarSourceTone("recurring").legend)}>
          <span className={cn("h-2 w-2 rounded-full", calendarSourceTone("recurring").dot)} /> {t("calendar.sourceRecurring")}
        </span>
        <span className="ml-auto font-medium normal-case tracking-normal text-slate-400">
          {new Date(`${month}-01T00:00:00`).toLocaleDateString(locale, { month: "long", year: "numeric" })}
        </span>
      </div>
    </div>
  );
}
