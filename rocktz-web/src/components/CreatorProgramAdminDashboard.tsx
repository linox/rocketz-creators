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
import { programDashboard } from "@/lib/creator-program-dashboard";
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
  const className = "flex h-full flex-col rounded-2xl border border-[#E2E8F0] bg-white p-4 text-left shadow-sm transition hover:border-brand-primary hover:shadow-md";
  const body = (
    <>
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand-primary text-white shadow-sm shadow-indigo-200">{icon}</span>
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

function Progress({ value, total }: { value: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return (
    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
      <div className="h-full rounded-full bg-brand-primary" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function CreatorProgramAdminDashboard({
  program,
  isAdmin,
  syncing,
  onOpenPeople,
  onOpenMetrics,
  onOpenSetup,
  onSyncHashtags,
}: {
  program: CreatorProgram;
  isAdmin: boolean;
  syncing?: boolean;
  onOpenPeople: () => void;
  onOpenMetrics: () => void;
  onOpenSetup: (step: SetupStep) => void;
  onSyncHashtags?: () => void;
}) {
  const { t } = useTranslation("app");
  const dash = programDashboard(program);
  const pendingInvites = (program.invites ?? []).filter((invite) => invite.status === "pending" || invite.status === "negotiating");
  const pendingApplications = (program.applications ?? []).filter((row) => row.status === "pending");
  const consistentCount = program.members.filter((member) => member.consistent).length;
  const readyCount = program.members.filter((member) => member.ready_for_invite && member.next_level_id).length;
  const ranking = [...program.ranking].sort((a, b) => a.rank - b.rank).slice(0, 8);
  const landingLive = program.landing_status === "published";
  const monthLabel = dash.month;

  return (
    <div className="flex flex-col gap-6">
      <section>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.adminDash.title")}</h2>
            <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.adminDash.hint")}</p>
          </div>
          {onSyncHashtags ? (
            <button
              type="button"
              disabled={syncing}
              onClick={onSyncHashtags}
              className="h-11 rounded-xl bg-brand-primary px-4 text-sm font-bold text-white shadow-lg shadow-indigo-200 hover:bg-indigo-600 disabled:opacity-60"
            >
              {t("creatorPrograms.syncHashtags")}
            </button>
          ) : null}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label={t("creatorPrograms.adminDash.posts")} value={dash.totals.posts} hint={t("creatorPrograms.adminDash.hashtagPostsHint", { count: dash.hashtag.posts })} />
          <Kpi label={t("creatorPrograms.adminDash.views")} value={dash.totals.views} hint={t("creatorPrograms.levelMetricsSummary", dash.totals)} />
          <Kpi label={t("creatorPrograms.adminDash.likes")} value={dash.totals.likes} />
          <Kpi label={t("creatorPrograms.adminDash.comments")} value={dash.totals.comments} hint={dash.totals.engagement != null ? t("creatorPrograms.adminDash.engagementValue", { value: dash.totals.engagement }) : undefined} />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label={t("creatorPrograms.adminDash.participants")} value={program.members.length} hint={t("creatorPrograms.levelsCount", { count: program.levels.length })} />
          <Kpi
            label={t("creatorPrograms.adminDash.deliveryMonth")}
            value={`${dash.delivery.quota_delivered}/${dash.delivery.quota_expected || 0}`}
            hint={t("creatorPrograms.adminDash.deliveryMonthHint", { month: monthLabel, missing: dash.delivery.quota_missing })}
          />
          <Kpi
            label={t("creatorPrograms.adminDash.recurringMonth")}
            value={`${dash.delivery.recurring_published}/${dash.delivery.recurring_planned || 0}`}
            hint={t("creatorPrograms.adminDash.recurringMonthHint", { views: dash.delivery.recurring_views, likes: dash.delivery.recurring_likes })}
          />
          <Kpi label={t("creatorPrograms.adminDash.unlinked")} value={dash.totals.analysis_posts} hint={t("creatorPrograms.adminDash.analysisHint", { count: dash.hashtag.analysis_posts })} />
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.adminDash.deliveryTitle")}</h2>
            <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.adminDash.deliveryHint", { month: monthLabel })}</p>
          </div>
          <button type="button" onClick={() => onOpenSetup("delivery")} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-brand-primary hover:text-brand-primary">
            {t("creatorPrograms.adminDash.editDelivery")}
          </button>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {dash.delivery.levels.map((level) => {
            const color = programLevelColor(program.levels.find((row) => row.id === level.level_id));
            const recurring = level.recurring;
            return (
              <article key={level.level_id} className="rounded-2xl border p-4" style={{ borderColor: `${color}55` }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-black text-slate-950">{level.name}</p>
                  <span className="rounded-full px-2 py-1 text-[11px] font-bold text-white" style={{ backgroundColor: color }}>
                    {level.delivery_mode === "recurring" ? t("creatorPrograms.deliveryModes.recurring") : t("creatorPrograms.deliveryModes.links")}
                  </span>
                </div>
                {level.delivery_mode === "recurring" ? (
                  <>
                    <p className="mt-2 text-xs font-bold text-slate-600">
                      {t("creatorPrograms.adminDash.recurringProgress", { published: recurring?.published ?? 0, planned: recurring?.planned ?? 0 })}
                    </p>
                    <Progress value={recurring?.published ?? 0} total={recurring?.planned ?? 0} />
                    <p className="mt-2 text-xs text-slate-500">
                      {t("creatorPrograms.adminDash.recurringStatus", {
                        production: recurring?.in_production ?? 0,
                        review: recurring?.review ?? 0,
                        approved: recurring?.approved ?? 0,
                      })}
                    </p>
                    <p className="mt-1 text-xs font-bold text-slate-600">
                      {t("creatorPrograms.levelMetricsSummary", {
                        posts: recurring?.posts ?? 0,
                        views: recurring?.views ?? 0,
                        likes: recurring?.likes ?? 0,
                        comments: recurring?.comments ?? 0,
                      })}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-2 text-xs font-bold text-slate-600">
                      {level.expected > 0
                        ? t("creatorPrograms.adminDash.quotaProgress", { delivered: level.delivered, expected: level.expected })
                        : t("creatorPrograms.quotaOpen", { sent: level.delivered })}
                    </p>
                    {level.expected > 0 ? <Progress value={level.delivered} total={level.expected} /> : null}
                    <p className="mt-2 text-xs font-bold text-slate-600">{t("creatorPrograms.levelMetricsSummary", level)}</p>
                  </>
                )}
                {level.members.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">{t("creatorPrograms.levelRosterEmpty")}</p>
                ) : (
                  <ul className="mt-3 flex flex-col gap-2">
                    {level.members.map((member) => (
                      <li key={member.creator_id} className="rounded-xl bg-slate-50 px-3 py-2">
                        <p className="text-xs font-black text-slate-900">@{member.artistic_name}</p>
                        <p className="text-[11px] text-slate-500">
                          {member.quota > 0
                            ? t("creatorPrograms.quotaProgress", { sent: member.delivered, quota: member.quota })
                            : t("creatorPrograms.quotaOpen", { sent: member.delivered })}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.adminDash.hashtagTitle")}</h2>
            <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.adminDash.hashtagHint")}</p>
          </div>
          <button type="button" onClick={onOpenMetrics} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-brand-primary hover:text-brand-primary">
            {t("creatorPrograms.adminDash.seeAllMetrics")}
          </button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi label={t("creatorPrograms.adminDash.hashtagPosts")} value={dash.hashtag.posts} hint={t("creatorPrograms.adminDash.linkedPosts", { count: dash.hashtag.linked_posts })} />
          <Kpi label={t("creatorPrograms.adminDash.views")} value={dash.hashtag.views} />
          <Kpi label={t("creatorPrograms.adminDash.likes")} value={dash.hashtag.likes} />
          <Kpi label={t("creatorPrograms.adminDash.comments")} value={dash.hashtag.comments} />
        </div>
        {dash.hashtag.by_hashtag.length > 0 ? (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {dash.hashtag.by_hashtag.map((row) => (
              <article key={row.tag} className="rounded-2xl border border-slate-200 p-4">
                <p className="inline-flex items-center gap-1 text-sm font-black text-slate-950">
                  <Hash size={14} /> #{row.tag}
                </p>
                <p className="mt-2 text-xs font-bold text-slate-600">{t("creatorPrograms.levelMetricsSummary", row)}</p>
              </article>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-500">{t("creatorPrograms.adminDash.noHashtags")}</p>
        )}
        <div className="mt-5">
          <h3 className="text-sm font-black text-slate-950">{t("creatorPrograms.adminDash.topPosts")}</h3>
          {dash.hashtag.top_posts.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">{t("creatorPrograms.adminDash.noHashtagPosts")}</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {dash.hashtag.top_posts.map((post) => {
                const level = program.levels.find((row) => row.id === post.level_id);
                const handle = post.artistic_name || post.instagram_handle || t("creatorPrograms.adminDash.unknownCreator");
                return (
                  <li key={post.id} className="rounded-xl bg-slate-50 px-3 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-black text-slate-900">@{handle}</p>
                      <p className="text-[11px] font-bold text-slate-500">
                        {level?.name || t("creatorPrograms.noLevel")}
                        {" · "}
                        {post.in_program ? t("creatorPrograms.adminDash.inProgram") : t("creatorPrograms.adminDash.forAnalysis")}
                      </p>
                    </div>
                    <p className="mt-1 text-xs font-bold text-slate-600">
                      {t("creatorPrograms.contentMetrics", { views: post.views, likes: post.likes, comments: post.comments })}
                    </p>
                    <a href={post.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex text-xs font-semibold text-brand-primary">
                      {post.url}
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.adminDash.peopleTitle")}</h2>
              <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.adminDash.peopleHint")}</p>
            </div>
            <button type="button" onClick={onOpenPeople} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-brand-primary hover:text-brand-primary">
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
              <button type="button" onClick={onOpenPeople} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-brand-primary hover:text-brand-primary">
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
            <p className="mt-3 text-xs font-bold text-slate-500">{t("creatorPrograms.adminDash.consistentHint", { count: consistentCount })}</p>
          </section>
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
    </div>
  );
}
