"use client";

import { Trophy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CreatorProgramDeliveryPanel } from "@/components/CreatorProgramDeliveryPanel";
import { UserAvatar } from "@/components/UserAvatar";
import { programLevelById, programLevelColor } from "@/lib/creator-program-level";
import type { CreatorProgram } from "@/lib/types";

export function CreatorProgramBoard({
  program,
  highlightCreatorId,
  showLevelCounts = false,
  showCriteria = false,
  canSubmitContent = false,
  onRefresh,
}: {
  program: CreatorProgram;
  highlightCreatorId?: number | null;
  showLevelCounts?: boolean;
  showCriteria?: boolean;
  canSubmitContent?: boolean;
  onRefresh?: () => void;
}) {
  const { t } = useTranslation("app");
  const primary = program.primary_color || "#8A3FFC";
  const viewer = program.viewer ?? program.ranking.find((row) => row.creator_id === highlightCreatorId) ?? null;
  const viewerLevel = programLevelById(program, viewer?.level_id);
  const viewerColor = programLevelColor(viewerLevel);

  return (
    <div className="flex flex-col gap-6">
      {viewer ? (
        <section className="overflow-hidden rounded-3xl border bg-white shadow-sm" style={{ borderColor: `${viewerColor}55` }}>
          <div className="h-2" style={{ background: `linear-gradient(90deg, ${viewerColor}, ${primary})` }} />
          <div className="p-5">
            <p className="text-[11px] font-bold tracking-wider uppercase" style={{ color: viewerColor }}>{t("creatorPrograms.yourPlace")}</p>
            <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-black text-slate-950">{viewer.level_name || t("creatorPrograms.noLevel")}</h2>
                <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.rankAndScore", { rank: viewer.rank, score: viewer.score })}</p>
              </div>
              <span className="rounded-full px-3 py-1 text-xs font-black text-white" style={{ backgroundColor: viewerColor }}>
                #{viewer.rank}
              </span>
            </div>
          </div>
        </section>
      ) : null}

      {viewer ? (
        <CreatorProgramDeliveryPanel
          program={program}
          creatorId={viewer.creator_id}
          canSubmit={canSubmitContent}
          onRefresh={onRefresh}
        />
      ) : null}

      <section className="grid gap-3 md:grid-cols-2">
        {program.levels.map((level) => {
          const color = programLevelColor(level);
          const mine = viewer?.level_id === level.id;
          return (
            <article
              key={level.id}
              className="overflow-hidden rounded-2xl shadow-sm"
              style={{
                border: mine ? `2px solid ${color}` : `1px solid ${color}40`,
                background: `linear-gradient(180deg, ${color}18 0%, #ffffff 42%)`,
              }}
            >
              <div className="px-4 py-3 text-white" style={{ background: `linear-gradient(135deg, ${color} 0%, ${color}cc 100%)` }}>
                <p className="text-[11px] font-bold tracking-wider text-white/80 uppercase">{t("creatorPrograms.level", { position: level.position })}</p>
                <h3 className="mt-1 text-lg font-black">{level.name}</h3>
              </div>
              <div className="p-4">
                {level.description ? <p className="text-sm text-slate-700">{level.description}</p> : null}
                {level.entry_criterion ? <p className="mt-2 text-xs font-semibold text-slate-600">{t("creatorPrograms.entry")}: {level.entry_criterion}</p> : null}
                {level.delivery ? <p className="text-xs font-semibold text-slate-600">{t("creatorPrograms.delivery")}: {level.delivery}</p> : null}
                {level.perk ? <p className="text-xs font-semibold text-slate-600">{t("creatorPrograms.perk")}: {level.perk}</p> : null}
                {(level.categories ?? []).length > 0 ? (
                  <p className="mt-2 text-xs font-semibold text-slate-600">
                    {t("creatorPrograms.levelCategoriesTitle")}: {(level.categories ?? []).map((category) => category.name).join(" · ")}
                  </p>
                ) : null}
                {showLevelCounts ? (
                  <>
                    <p className="mt-2 text-xs font-bold" style={{ color }}>{t("creatorPrograms.membersCount", { count: level.members_count })}</p>
                    <ul className="mt-3 flex flex-col gap-1">
                      {program.members.filter((member) => member.level_id === level.id).map((member) => (
                        <li key={member.id} className="text-xs font-semibold text-slate-700">
                          @{member.artistic_name}
                          {member.rank ? ` · #${member.rank}` : ""}
                          {member.score != null ? ` · ${member.score}` : ""}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </div>
            </article>
          );
        })}
      </section>

      {showCriteria ? (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.criteriaTitle")}</h2>
          <div className="mt-4 flex flex-col gap-5">
            {program.levels.map((level) => (
              <div key={level.id}>
                <p className="text-sm font-black text-slate-900">{level.name}</p>
                {(level.criteria ?? []).length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">{t("creatorPrograms.emptyLevelCriteria")}</p>
                ) : (
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    {(level.criteria ?? []).map((criterion) => (
                      <div key={criterion.id} className="rounded-2xl bg-slate-50 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-black text-slate-900">{criterion.name}</p>
                          <span className="text-xs font-bold text-slate-500">{criterion.weight}%</span>
                        </div>
                        {criterion.description ? <p className="mt-1 text-xs text-slate-500">{criterion.description}</p> : null}
                        <p className="mt-2 text-xs font-bold text-slate-600">{t("creatorPrograms.target", { value: criterion.target })}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.ranking")}</h2>
        </div>
        {program.ranking.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">{t("creatorPrograms.emptyRanking")}</p>
        ) : (
          <ol className="divide-y divide-slate-100">
            {program.ranking.map((row) => {
              const mine = highlightCreatorId === row.creator_id || viewer?.creator_id === row.creator_id;
              const color = programLevelColor(programLevelById(program, row.level_id));
              return (
                <li key={row.creator_id} className={`flex items-center gap-3 px-5 py-3 ${mine ? "bg-slate-50" : ""}`}>
                  <span className="w-8 text-sm font-black text-slate-400">#{row.rank}</span>
                  <UserAvatar src={row.photo_url} name={row.artistic_name || "?"} size="custom" shape="rounded-xl" className="h-10 w-10" textClassName="text-xs" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black text-slate-900">@{row.artistic_name}</p>
                    <p className="text-xs font-bold" style={{ color }}>{row.level_name || t("creatorPrograms.noLevel")}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-black" style={{ color: primary }}>{row.score}</p>
                    {row.bonus > 0 ? <p className="text-[11px] font-bold text-amber-600">{t("creatorPrograms.bonus", { value: row.bonus })}</p> : null}
                  </div>
                  {row.rank === 1 ? <Trophy size={16} className="text-amber-500" /> : null}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
