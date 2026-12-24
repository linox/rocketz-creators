"use client";

import { useTranslation } from "react-i18next";
import { UserAvatar } from "@/components/UserAvatar";
import { programLevelColor } from "@/lib/creator-program-level";
import type { CreatorProgram, CreatorProgramMember } from "@/lib/types";

export function CreatorProgramLevelRoster({
  program,
  members,
  emptyLabel,
}: {
  program: CreatorProgram;
  members: CreatorProgramMember[];
  emptyLabel?: string;
}) {
  const { t } = useTranslation("app");

  return (
    <div className="grid gap-4">
      {program.levels.map((level) => {
        const color = programLevelColor(level);
        const rows = members
          .filter((member) => member.level_id === level.id)
          .slice()
          .sort((a, b) => (a.rank ?? 9999) - (b.rank ?? 9999));
        const metrics = (program.level_metrics ?? []).find((row) => row.level_id === level.id);
        return (
          <article key={level.id} className="overflow-hidden rounded-2xl border bg-white" style={{ borderColor: `${color}55` }}>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-white" style={{ backgroundColor: color }}>
              <div>
                <p className="text-[11px] font-bold tracking-wider text-white/80 uppercase">{t("creatorPrograms.level", { position: level.position })}</p>
                <h3 className="text-base font-black">{level.name}</h3>
              </div>
              <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-black">
                {t("creatorPrograms.membersCount", { count: rows.length })}
              </span>
            </div>
            <div className="p-4">
              {metrics ? (
                <p className="text-xs font-bold text-slate-600">
                  {t("creatorPrograms.levelMetricsSummary", {
                    posts: metrics.posts,
                    views: metrics.views,
                    likes: metrics.likes,
                    comments: metrics.comments,
                  })}
                </p>
              ) : null}
              {rows.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">{emptyLabel || t("creatorPrograms.levelRosterEmpty")}</p>
              ) : (
                <ol className="mt-3 divide-y divide-slate-100">
                  {rows.map((member, index) => (
                    <li key={member.id} className="flex items-center gap-3 py-2">
                      <span className="w-8 text-xs font-black text-slate-400">#{member.rank ?? index + 1}</span>
                      <UserAvatar src={member.photo_url} name={member.artistic_name || "?"} size="custom" shape="rounded-xl" className="h-9 w-9" textClassName="text-xs" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-black text-slate-900">@{member.artistic_name}</p>
                        <p className="text-xs text-slate-500">
                          {member.score ?? "—"}
                          {" · "}
                          {member.consistent ? t("creatorPrograms.consistent") : t("creatorPrograms.notConsistent")}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
