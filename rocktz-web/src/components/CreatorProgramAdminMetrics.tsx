"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { Select2Field } from "@/components/Select2Field";
import { api } from "@/lib/api";
import { alertApiError, alertSuccess } from "@/lib/alerts";
import { programLevelColor } from "@/lib/creator-program-level";
import type { CreatorProgram, CreatorProgramContent } from "@/lib/types";

function totals(rows: CreatorProgramContent[]) {
  return rows.reduce(
    (acc, row) => ({
      posts: acc.posts + 1,
      views: acc.views + (row.views ?? 0),
      likes: acc.likes + (row.likes ?? 0),
      comments: acc.comments + (row.comments ?? 0),
    }),
    { posts: 0, views: 0, likes: 0, comments: 0 },
  );
}

export function CreatorProgramAdminMetrics({
  program,
  onProgram,
}: {
  program: CreatorProgram;
  onProgram: (program: CreatorProgram) => void;
}) {
  const { t } = useTranslation("app");
  const [inviteLevel, setInviteLevel] = useState<Record<string, string>>({});
  const contents = program.contents ?? [];
  const memberIds = useMemo(() => new Set(program.members.map((row) => row.creator_id)), [program.members]);
  const analysis = contents.filter((row) => !row.creator_id || !memberIds.has(row.creator_id));
  const grouped = useMemo(() => {
    const map = new Map<string, CreatorProgramContent[]>();
    for (const row of analysis) {
      const key = row.creator_id ? `c-${row.creator_id}` : `h-${row.instagram_handle || row.url}`;
      map.set(key, [...(map.get(key) ?? []), row]);
    }
    return [...map.entries()];
  }, [analysis]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.levelMetricsTitle")}</h2>
      <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.levelMetricsHint")}</p>
      <div className="mt-4 grid gap-4">
        {program.levels.map((level) => {
          const color = programLevelColor(level);
          const summary = (program.level_metrics ?? []).find((row) => row.level_id === level.id);
          const members = program.members.filter((row) => row.level_id === level.id);
          const levelContents = contents.filter((row) => row.level_id === level.id && row.creator_id && memberIds.has(row.creator_id));
          return (
            <article key={level.id} className="rounded-2xl border p-4" style={{ borderColor: `${color}55` }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black text-slate-950">{level.name}</h3>
                <span className="rounded-full px-2 py-1 text-[11px] font-bold text-white" style={{ backgroundColor: color }}>
                  {level.delivery_mode === "recurring" ? t("creatorPrograms.deliveryModes.recurring") : t("creatorPrograms.deliveryModes.links")}
                </span>
              </div>
              <p className="mt-2 text-xs font-bold text-slate-600">
                {t("creatorPrograms.levelMetricsSummary", {
                  posts: summary?.posts ?? levelContents.length,
                  views: summary?.views ?? 0,
                  likes: summary?.likes ?? 0,
                  comments: summary?.comments ?? 0,
                })}
              </p>
              {level.delivery_mode === "recurring" ? (
                <div className="mt-3">
                  <p className="text-xs text-slate-500">{t("creatorPrograms.levelMetricsRecurringHint")}</p>
                  {level.recurring_contract_id ? (
                    <Link href={`/recurring/${level.recurring_contract_id}`} className="mt-2 inline-flex text-xs font-bold text-brand-primary">
                      {level.recurring_contract_title || t("creatorPrograms.openRecurring")}
                    </Link>
                  ) : null}
                </div>
              ) : (
                <ul className="mt-3 flex flex-col gap-2">
                  {members.map((member) => {
                    const rows = levelContents.filter((row) => row.creator_id === member.creator_id);
                    const sum = totals(rows);
                    return (
                      <li key={member.id} className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
                        <p className="font-bold text-slate-800">@{member.artistic_name}</p>
                        <p className="text-xs text-slate-500">
                          {t("creatorPrograms.levelMetricsSummary", sum)}
                        </p>
                        {rows.map((row) => (
                          <p key={row.id} className="mt-1 text-xs">
                            <a href={row.url} target="_blank" rel="noreferrer" className="font-semibold text-brand-primary">{row.url}</a>
                            {" · "}
                            {t("creatorPrograms.contentMetrics", { views: row.views ?? 0, likes: row.likes ?? 0, comments: row.comments ?? 0 })}
                          </p>
                        ))}
                      </li>
                    );
                  })}
                  {members.length === 0 ? <li className="text-xs text-slate-500">{t("creatorPrograms.levelMetricsEmpty")}</li> : null}
                </ul>
              )}
            </article>
          );
        })}
      </div>

      <div className="mt-6">
        <h3 className="text-base font-black text-slate-950">{t("creatorPrograms.analysisTitle")}</h3>
        <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.analysisHint")}</p>
        {grouped.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">{t("creatorPrograms.analysisEmpty")}</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {grouped.map(([key, rows]) => {
              const first = rows[0];
              const sum = totals(rows);
              const handle = first.instagram_handle || first.artistic_name || "";
              return (
                <li key={key} className="rounded-2xl border border-slate-200 p-4">
                  <p className="text-sm font-black text-slate-900">
                    {first.artistic_name ? `@${first.artistic_name}` : `@${handle}`}
                    {first.artistic_name && first.instagram_handle && first.artistic_name !== first.instagram_handle
                      ? ` · @${first.instagram_handle}`
                      : ""}
                  </p>
                  <p className="mt-1 text-xs font-bold text-slate-500">
                    {first.linked ? t("creatorPrograms.analysisRegistered") : t("creatorPrograms.analysisUnlinked")}
                    {" · "}
                    {t("creatorPrograms.levelMetricsSummary", sum)}
                  </p>
                  {rows.map((row) => (
                    <p key={row.id} className="mt-1 text-xs text-slate-600">
                      <a href={row.url} target="_blank" rel="noreferrer" className="font-semibold text-brand-primary">{row.url}</a>
                      {row.caption ? ` · ${row.caption}` : ""}
                    </p>
                  ))}
                  {first.can_invite && first.creator_id ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Select2Field
                        theme="light"
                        placeholder={t("creatorPrograms.levelPh")}
                        value={inviteLevel[key] ?? (first.level_id ? String(first.level_id) : "")}
                        options={program.levels.map((level) => ({ value: String(level.id), label: level.name }))}
                        onChange={(value) => setInviteLevel((current) => ({ ...current, [key]: value }))}
                      />
                      <button
                        type="button"
                        className="h-11 rounded-xl bg-brand-primary px-4 text-sm font-bold text-white shadow-lg shadow-indigo-200 hover:bg-indigo-600"
                        onClick={async () => {
                          try {
                            const res = await api.addCreatorProgramMember(program.id, {
                              creator_id: first.creator_id,
                              level_id: Number(inviteLevel[key] || first.level_id || program.levels[0]?.id),
                              note: t("creatorPrograms.analysisInviteNote", { handle }),
                            });
                            onProgram(res.data);
                            await alertSuccess(t("creatorPrograms.inviteSent"));
                          } catch (err) {
                            await alertApiError(err);
                          }
                        }}
                      >
                        {t("creatorPrograms.addMember")}
                      </button>
                    </div>
                  ) : !first.linked ? (
                    <p className="mt-2 text-xs text-slate-500">{t("creatorPrograms.analysisNeedAccount")}</p>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">{t("creatorPrograms.analysisNeedAvailable")}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
