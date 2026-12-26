"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { api } from "@/lib/api";
import { alertApiError, alertSuccess, alertWarning } from "@/lib/alerts";
import { programLevelById, programLevelColor } from "@/lib/creator-program-level";
import type { CreatorProgram } from "@/lib/types";

export function CreatorProgramDeliveryPanel({
  program,
  creatorId,
  canSubmit,
  onRefresh,
}: {
  program: CreatorProgram;
  creatorId?: number | null;
  canSubmit?: boolean;
  onRefresh?: () => void;
}) {
  const { t } = useTranslation("app");
  const { t: tc } = useTranslation("common");
  const [url, setUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const member = program.members.find((row) => row.creator_id === creatorId) ?? null;
  const level = programLevelById(program, member?.level_id ?? program.viewer?.level_id);
  const color = programLevelColor(level);
  const month = new Date().toISOString().slice(0, 7);
  const contents = useMemo(
    () => (program.contents ?? []).filter((row) => (!creatorId || row.creator_id === creatorId) && (!row.month || row.month === month)),
    [program.contents, creatorId, month],
  );

  if (!level || !creatorId) return null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!url.trim()) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.contentUrlRequired"));
      return;
    }
    setSaving(true);
    try {
      await api.submitCreatorProgramContent(program.id, { url: url.trim() });
      onRefresh?.();
      setUrl("");
      await alertSuccess(t("creatorPrograms.contentSent"));
    } catch (err) {
      await alertApiError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-3xl border bg-white p-5 shadow-sm" style={{ borderColor: `${color}55` }}>
      <p className="text-[11px] font-bold tracking-wider uppercase" style={{ color }}>{t("creatorPrograms.deliveryTitle")}</p>
      {level.delivery_mode === "recurring" ? (
        <div className="mt-3">
          <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.recurringTitle")}</h2>
          <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.recurringHint")}</p>
          {level.recurring_contract_id ? (
            <Link href={`/recurring/${level.recurring_contract_id}`} className="mt-4 inline-flex rounded-xl bg-brand-primary px-4 py-2 text-sm font-bold text-white shadow-lg shadow-indigo-200 hover:bg-indigo-600">
              {level.recurring_contract_title || t("creatorPrograms.openRecurring")}
            </Link>
          ) : (
            <p className="mt-3 text-sm font-semibold text-amber-700">{t("creatorPrograms.recurringPending")}</p>
          )}
        </div>
      ) : (
        <div className="mt-3">
          <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.linksTitle")}</h2>
          <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.linksHint")}</p>
          {(level.hashtags ?? []).length > 0 ? (
            <p className="mt-2 text-sm font-bold text-slate-800">
              {t("creatorPrograms.programHashtags", { tags: (level.hashtags ?? []).map((tag) => `#${tag}`).join(" ") })}
            </p>
          ) : null}
          <p className="mt-3 text-sm font-bold text-slate-700">
            {level.monthly_quota > 0
              ? t("creatorPrograms.quotaProgress", { sent: contents.length, quota: level.monthly_quota })
              : t("creatorPrograms.quotaOpen", { sent: contents.length })}
          </p>
          {canSubmit ? (
            <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-4 flex flex-col gap-3 sm:flex-row">
              <input
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder={t("creatorPrograms.contentUrlPh")}
                className="h-11 flex-1 rounded-xl border border-slate-200 px-4 text-sm"
              />
              <button type="submit" disabled={saving} className="h-11 rounded-xl bg-brand-primary px-4 text-sm font-bold text-white shadow-lg shadow-indigo-200 hover:bg-indigo-600 disabled:opacity-60">
                {t("creatorPrograms.sendContent")}
              </button>
            </form>
          ) : null}
          {contents.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">{t("creatorPrograms.contentsEmpty")}</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-2">
              {contents.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                  <div className="min-w-0">
                    <a href={row.url} target="_blank" rel="noreferrer" className="truncate text-sm font-semibold text-brand-primary">{row.url}</a>
                    <p className="mt-1 text-xs text-slate-500">
                      {t("creatorPrograms.contentMetrics", {
                        views: row.views ?? 0,
                        likes: row.likes ?? 0,
                        comments: row.comments ?? 0,
                      })}
                    </p>
                  </div>
                  {canSubmit ? (
                    <button
                      type="button"
                      className="text-xs font-bold text-rose-700"
                      onClick={async () => {
                        try {
                          await api.deleteCreatorProgramContent(program.id, row.id);
                          onRefresh?.();
                        } catch (err) {
                          await alertApiError(err);
                        }
                      }}
                    >
                      {t("creatorPrograms.removeContent")}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {(level.categories ?? []).length > 0 ? (
        <div className="mt-5">
          <h3 className="text-sm font-black text-slate-950">{t("creatorPrograms.levelCategoriesCreatorTitle")}</h3>
          <div className="mt-3 flex flex-col gap-3">
            {(level.categories ?? []).map((category) => (
              <div key={category.id} className="rounded-2xl bg-slate-50 p-4">
                <p className="text-sm font-black text-slate-900">{category.name}</p>
                {category.description ? <p className="mt-1 text-xs text-slate-500">{category.description}</p> : null}
                {category.briefing ? (
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{category.briefing}</p>
                ) : null}
                {(category.challenges ?? []).length > 0 ? (
                  <ul className="mt-3 flex flex-col gap-1">
                    {(category.challenges ?? []).map((challenge) => (
                      <li key={challenge.id}>
                        <Link href={`/campaigns/${challenge.id}`} className="text-xs font-bold text-brand-primary">{challenge.name}</Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {(level.challenges ?? []).length > 0 ? (
        <div className="mt-5">
          <h3 className="text-sm font-black text-slate-950">{t("creatorPrograms.levelChallengesCreatorTitle")}</h3>
          <ul className="mt-3 flex flex-col gap-1">
            {(level.challenges ?? []).map((challenge) => (
              <li key={challenge.id}>
                <Link href={`/campaigns/${challenge.id}`} className="text-xs font-bold text-brand-primary">{challenge.name}</Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
