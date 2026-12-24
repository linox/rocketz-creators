"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import {
  BarChart3,
  Globe,
  Hash,
  Layers,
  Palette,
  Pencil,
  Trophy,
  Truck,
  Users,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { UserAvatar } from "@/components/UserAvatar";
import { programLevelById, programLevelColor } from "@/lib/creator-program-level";
import { creatorProgramLandingPath, creatorProgramPath } from "@/lib/landing-origin";
import type { CreatorProgram } from "@/lib/types";

type SetupStep = "visual" | "levels" | "delivery" | "landing";

function Kpi({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">{label}</p>
      <p className="mt-2 text-2xl font-black text-slate-950">{value}</p>
      {hint ? <p className="mt-1 text-xs font-medium text-slate-500">{hint}</p> : null}
    </article>
  );
}

function Shortcut({
  icon,
  title,
  hint,
  onClick,
  href,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  onClick?: () => void;
  href?: string;
}) {
  const className = "flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-slate-300 hover:bg-slate-50";
  const body = (
    <>
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">{icon}</span>
      <span className="mt-3 text-sm font-black text-slate-950">{title}</span>
      <span className="mt-1 text-xs font-medium text-slate-500">{hint}</span>
    </>
  );
  if (href) {
    return (
      <Link href={href} className={className}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={className}>
      {body}
    </button>
  );
}

export function CreatorProgramAdminDashboard({
  program,
  isAdmin,
  onOpenPeople,
  onOpenMetrics,
  onOpenSetup,
}: {
  program: CreatorProgram;
  isAdmin: boolean;
  onOpenPeople: () => void;
  onOpenMetrics: () => void;
  onOpenSetup: (step: SetupStep) => void;
}) {
  const { t } = useTranslation("app");
  const pendingInvites = (program.invites ?? []).filter((invite) => invite.status === "pending" || invite.status === "negotiating");
  const pendingApplications = (program.applications ?? []).filter((row) => row.status === "pending");
  const consistentCount = program.members.filter((member) => member.consistent).length;
  const readyCount = program.members.filter((member) => member.ready_for_invite && member.next_level_id).length;
  const metrics = program.level_metrics ?? [];
  const totals = metrics.reduce(
    (acc, row) => ({
      posts: acc.posts + row.posts,
      views: acc.views + row.views,
      likes: acc.likes + row.likes,
      comments: acc.comments + row.comments,
    }),
    { posts: 0, views: 0, likes: 0, comments: 0 },
  );
  const memberIds = new Set(program.members.map((row) => row.creator_id));
  const unlinkedCount = (program.contents ?? []).filter((row) => !row.creator_id || !memberIds.has(row.creator_id)).length;
  const challenges = program.levels.flatMap((level) => [
    ...(level.challenges ?? []),
    ...(level.categories ?? []).flatMap((category) => category.challenges ?? []),
  ]);
  const ranking = [...program.ranking].sort((a, b) => a.rank - b.rank).slice(0, 8);
  const landingLive = program.landing_status === "published";

  return (
    <div className="flex flex-col gap-6">
      <section>
        <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.adminDash.title")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.adminDash.hint")}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label={t("creatorPrograms.adminDash.participants")} value={program.members.length} hint={t("creatorPrograms.levelsCount", { count: program.levels.length })} />
          <Kpi label={t("creatorPrograms.adminDash.openInvites")} value={pendingInvites.length} hint={t("creatorPrograms.adminDash.applicationsCount", { count: pendingApplications.length })} />
          <Kpi label={t("creatorPrograms.adminDash.consistent")} value={consistentCount} hint={t("creatorPrograms.adminDash.readyInviteCount", { count: readyCount })} />
          <Kpi label={t("creatorPrograms.adminDash.posts")} value={totals.posts} hint={t("creatorPrograms.levelMetricsSummary", totals)} />
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.adminDash.shortcutsTitle")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.adminDash.shortcutsHint")}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Shortcut icon={<Palette size={16} />} title={t("creatorPrograms.adminDash.editVisual")} hint={t("creatorPrograms.adminDash.editVisualHint")} onClick={() => onOpenSetup("visual")} />
          <Shortcut icon={<Layers size={16} />} title={t("creatorPrograms.adminDash.editLevels")} hint={t("creatorPrograms.adminDash.editLevelsHint")} onClick={() => onOpenSetup("levels")} />
          <Shortcut icon={<Truck size={16} />} title={t("creatorPrograms.adminDash.editDelivery")} hint={t("creatorPrograms.adminDash.editDeliveryHint")} onClick={() => onOpenSetup("delivery")} />
          {isAdmin ? (
            <Shortcut icon={<Globe size={16} />} title={t("creatorPrograms.adminDash.editLanding")} hint={t("creatorPrograms.adminDash.editLandingHint")} onClick={() => onOpenSetup("landing")} />
          ) : landingLive ? (
            <Shortcut icon={<Globe size={16} />} title={t("creatorPrograms.adminDash.viewLanding")} hint={t("creatorPrograms.adminDash.viewLandingHint")} href={creatorProgramLandingPath(program.slug)} />
          ) : null}
          <Shortcut icon={<Users size={16} />} title={t("creatorPrograms.adminDash.editPeople")} hint={t("creatorPrograms.adminDash.editPeopleHint")} onClick={onOpenPeople} />
          <Shortcut icon={<BarChart3 size={16} />} title={t("creatorPrograms.adminDash.editMetrics")} hint={t("creatorPrograms.adminDash.editMetricsHint")} onClick={onOpenMetrics} />
          <Shortcut icon={<Trophy size={16} />} title={t("creatorPrograms.adminDash.openCreatorBoard")} hint={t("creatorPrograms.adminDash.openCreatorBoardHint")} href={creatorProgramPath(program.slug)} />
          {isAdmin && landingLive ? (
            <Shortcut icon={<Pencil size={16} />} title={t("creatorPrograms.openLanding")} hint={t("creatorPrograms.adminDash.viewLandingHint")} href={creatorProgramLandingPath(program.slug)} />
          ) : null}
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.adminDash.peopleTitle")}</h2>
              <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.adminDash.peopleHint")}</p>
            </div>
            <button type="button" onClick={onOpenPeople} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700">
              {t("creatorPrograms.adminDash.seeAllPeople")}
            </button>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {program.levels.map((level) => {
              const color = programLevelColor(level);
              const rows = program.members
                .filter((member) => member.level_id === level.id)
                .slice()
                .sort((a, b) => (a.rank ?? 9999) - (b.rank ?? 9999));
              return (
                <article key={level.id} className="overflow-hidden rounded-2xl border" style={{ borderColor: `${color}55` }}>
                  <div className="flex items-center justify-between gap-2 px-4 py-3 text-white" style={{ backgroundColor: color }}>
                    <p className="text-sm font-black">{level.name}</p>
                    <span className="rounded-full bg-white/20 px-2 py-1 text-[11px] font-black">{t("creatorPrograms.membersCount", { count: rows.length })}</span>
                  </div>
                  <div className="p-3">
                    {rows.length === 0 ? (
                      <p className="text-xs text-slate-500">{t("creatorPrograms.levelRosterEmpty")}</p>
                    ) : (
                      <ul className="flex flex-col gap-2">
                        {rows.slice(0, 4).map((member) => (
                          <li key={member.id} className="flex items-center gap-2">
                            <UserAvatar src={member.photo_url} name={member.artistic_name || "?"} size="custom" shape="rounded-lg" className="h-8 w-8" textClassName="text-[10px]" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-black text-slate-900">@{member.artistic_name}</p>
                              <p className="text-[11px] text-slate-500">
                                {member.rank ? `#${member.rank}` : "—"} · {member.score ?? "—"} · {member.consistent ? t("creatorPrograms.consistent") : t("creatorPrograms.notConsistent")}
                              </p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                    {rows.length > 4 ? <p className="mt-2 text-[11px] font-bold text-slate-500">{t("creatorPrograms.adminDash.morePeople", { count: rows.length - 4 })}</p> : null}
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.ranking")}</h2>
            {ranking.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">{t("creatorPrograms.adminDash.emptyRanking")}</p>
            ) : (
              <ol className="mt-3 divide-y divide-slate-100">
                {ranking.map((row) => {
                  const color = programLevelColor(programLevelById(program, row.level_id));
                  return (
                    <li key={row.creator_id} className="flex items-center gap-3 py-2">
                      <span className="w-7 text-xs font-black text-slate-400">#{row.rank}</span>
                      <UserAvatar src={row.photo_url} name={row.artistic_name || "?"} size="custom" shape="rounded-lg" className="h-8 w-8" textClassName="text-[10px]" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-black text-slate-900">@{row.artistic_name}</p>
                        <p className="text-[11px] font-bold" style={{ color }}>{row.level_name || t("creatorPrograms.noLevel")}</p>
                      </div>
                      <p className="text-xs font-black text-slate-900">{row.score}</p>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.adminDash.pendingTitle")}</h2>
              <button type="button" onClick={onOpenPeople} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700">
                {t("creatorPrograms.adminDash.seeAllPeople")}
              </button>
            </div>
            {pendingInvites.length === 0 && pendingApplications.length === 0 && readyCount === 0 ? (
              <p className="mt-3 text-sm text-slate-500">{t("creatorPrograms.adminDash.noPending")}</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {pendingInvites.map((invite) => (
                  <li key={`invite-${invite.id}`} className="rounded-xl bg-slate-50 px-3 py-2">
                    <p className="text-xs font-black text-slate-900">@{invite.artistic_name}</p>
                    <p className="text-[11px] text-slate-500">{t("creatorPrograms.adminDash.invitePending", { level: invite.level_name || t("creatorPrograms.noLevel") })} · {t(`creatorPrograms.inviteStatus.${invite.status}`)}</p>
                  </li>
                ))}
                {pendingApplications.map((application) => (
                  <li key={`application-${application.id}`} className="rounded-xl bg-slate-50 px-3 py-2">
                    <p className="text-xs font-black text-slate-900">@{application.artistic_name}</p>
                    <p className="text-[11px] text-slate-500">{t("creatorPrograms.adminDash.applicationPending")}</p>
                  </li>
                ))}
                {program.members.filter((member) => member.ready_for_invite && member.next_level_id).map((member) => (
                  <li key={`ready-${member.id}`} className="rounded-xl bg-emerald-50 px-3 py-2">
                    <p className="text-xs font-black text-slate-900">@{member.artistic_name}</p>
                    <p className="text-[11px] text-emerald-800">{t("creatorPrograms.inviteNext", { level: member.next_level_name })}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.adminDash.metricsTitle")}</h2>
            <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.adminDash.metricsHint")}</p>
          </div>
          <button type="button" onClick={onOpenMetrics} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700">
            {t("creatorPrograms.adminDash.seeAllMetrics")}
          </button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label={t("creatorPrograms.adminDash.views")} value={totals.views} />
          <Kpi label={t("creatorPrograms.adminDash.likes")} value={totals.likes} />
          <Kpi label={t("creatorPrograms.adminDash.comments")} value={totals.comments} />
          <Kpi label={t("creatorPrograms.adminDash.unlinked")} value={unlinkedCount} hint={t("creatorPrograms.adminDash.challengesCount", { count: challenges.length })} />
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {program.levels.map((level) => {
            const color = programLevelColor(level);
            const summary = metrics.find((row) => row.level_id === level.id);
            return (
              <article key={level.id} className="rounded-2xl border p-4" style={{ borderColor: `${color}55` }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-black text-slate-950">{level.name}</p>
                  <span className="rounded-full px-2 py-1 text-[11px] font-bold text-white" style={{ backgroundColor: color }}>
                    {level.delivery_mode === "recurring" ? t("creatorPrograms.deliveryModes.recurring") : t("creatorPrograms.deliveryModes.links")}
                  </span>
                </div>
                <p className="mt-2 text-xs font-bold text-slate-600">
                  {t("creatorPrograms.levelMetricsSummary", {
                    posts: summary?.posts ?? 0,
                    views: summary?.views ?? 0,
                    likes: summary?.likes ?? 0,
                    comments: summary?.comments ?? 0,
                  })}
                </p>
                {(level.hashtags ?? []).length > 0 ? (
                  <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                    <Hash size={12} /> {(level.hashtags ?? []).map((tag) => `#${tag}`).join(" ")}
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.adminDash.levelsTitle")}</h2>
            <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.adminDash.levelsHint")}</p>
          </div>
          <button type="button" onClick={() => onOpenSetup("levels")} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white">
            {t("creatorPrograms.adminDash.editLevels")}
          </button>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {program.levels.map((level) => {
            const color = programLevelColor(level);
            const categoryCount = (level.categories ?? []).length;
            const challengeCount = (level.challenges ?? []).length + (level.categories ?? []).reduce((total, category) => total + (category.challenges ?? []).length, 0);
            return (
              <article key={level.id} className="rounded-2xl border p-4" style={{ borderColor: `${color}55` }}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold tracking-wider uppercase" style={{ color }}>{t("creatorPrograms.level", { position: level.position })}</p>
                    <h3 className="mt-1 text-base font-black text-slate-950">{level.name}</h3>
                  </div>
                  <button type="button" onClick={() => onOpenSetup("levels")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700">
                    {t("creatorPrograms.adminDash.editLevel")}
                  </button>
                </div>
                <p className="mt-2 text-xs font-bold text-slate-600">
                  {t("creatorPrograms.membersCount", { count: level.members_count })}
                  {" · "}
                  {t("creatorPrograms.criteriaCount", { count: level.criteria?.length ?? 0 })}
                  {" · "}
                  {t("creatorPrograms.adminDash.categoriesCount", { count: categoryCount })}
                  {" · "}
                  {t("creatorPrograms.adminDash.challengesCount", { count: challengeCount })}
                </p>
                {level.delivery ? <p className="mt-2 text-xs text-slate-500">{t("creatorPrograms.delivery")}: {level.delivery}</p> : null}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
