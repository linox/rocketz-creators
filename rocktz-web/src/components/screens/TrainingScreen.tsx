"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { AuthenticatedShell } from "@/components/AuthenticatedShell";
import { Select2Field } from "@/components/Select2Field";
import { api } from "@/lib/api";
import { alertApiError, alertSuccess, alertWarning } from "@/lib/alerts";
import type { Company } from "@/lib/types";
import type { TrainingDetail } from "@/lib/training";
import { useAuth } from "@/lib/use-auth";

const PASSING = ["50", "60", "70", "80", "90", "100"];

function progressLabel(status: string | undefined, t: (key: string) => string) {
  if (status === "approved") return t("approved");
  if (status === "in_progress") return t("inProgress");
  return t("notStarted");
}

function TrainingInner() {
  const user = useAuth();
  const router = useRouter();
  const { t } = useTranslation("training");
  const isCreator = user.role === "creator";
  const isAdmin = user.role === "admin";
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState(isAdmin ? "" : String(user.company?.id || ""));
  const [items, setItems] = useState<TrainingDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [hasQuiz, setHasQuiz] = useState(false);
  const [passing, setPassing] = useState("70");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    api.companies()
      .then((res) => {
        if (!cancelled) setCompanies(res.data);
      })
      .catch((err) => {
        if (!cancelled) void alertApiError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  useEffect(() => {
    if (!isCreator && isAdmin && !companyId) {
      setItems([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const query = !isCreator && isAdmin && companyId ? `?company_id=${companyId}` : "";
    api.trainings(query)
      .then((res) => {
        if (!cancelled) setItems(res.data);
      })
      .catch((err) => {
        if (!cancelled) void alertApiError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [companyId, isAdmin, isCreator]);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) {
      await alertWarning(t("titlePh"));
      return;
    }
    if (isAdmin && !companyId) {
      await alertWarning(t("pickCompany"));
      return;
    }
    setSaving(true);
    try {
      const created = await api.createTraining({
        company_id: isAdmin ? Number(companyId) : undefined,
        title: title.trim(),
        description: description.trim() || null,
        has_quiz: hasQuiz,
        quiz_passing_score: hasQuiz ? Number(passing) : null,
      });
      await alertSuccess(t("created"));
      router.push(`/training/${created.data.id}`);
    } catch (err) {
      await alertApiError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="m-0 text-xl font-bold text-[#0F172A] sm:text-[28px]">{t("title")}</h1>
        <p className="mt-1 text-[14px] text-[#64748B]">{isCreator ? t("creatorSubtitle") : t("subtitle")}</p>
      </header>

      {!isCreator && isAdmin ? (
        <div className="max-w-sm">
          <Select2Field
            theme="light"
            searchable
            placeholder={t("companyPh")}
            value={companyId}
            options={companies.map((company) => ({ value: String(company.id), label: company.name }))}
            onChange={setCompanyId}
          />
        </div>
      ) : null}

      {!isCreator && (!isAdmin || companyId) ? (
        <form onSubmit={create} noValidate className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="m-0 text-sm font-bold text-slate-900">{t("new")}</h2>
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("titlePh")} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-brand-primary" />
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder={t("descriptionPh")} rows={3} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-brand-primary" />
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={hasQuiz} onChange={(event) => setHasQuiz(event.target.checked)} />
            {t("hasQuiz")}
          </label>
          {hasQuiz ? (
            <div className="max-w-xs">
              <Select2Field
                theme="light"
                placeholder={t("passingScore")}
                value={passing}
                options={PASSING.map((value) => ({ value, label: `${value}%` }))}
                onChange={setPassing}
              />
            </div>
          ) : null}
          <button type="submit" disabled={saving} className="h-11 w-fit rounded-xl bg-brand-primary px-5 text-xs font-bold text-white hover:bg-indigo-600 disabled:opacity-60">
            {t("create")}
          </button>
        </form>
      ) : null}

      {loading ? null : items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-sm text-slate-500">
          {isCreator ? t("creatorEmpty") : isAdmin && !companyId ? t("pickCompany") : t("empty")}
        </p>
      ) : (
        <div className="grid gap-3">
          {items.map((item) => (
            <Link key={item.id} href={`/training/${item.id}`} className="rounded-2xl border border-slate-200 bg-white p-5 hover:border-indigo-200">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="m-0 text-base font-bold text-slate-900">{item.title}</h2>
                  <p className="mt-1 text-sm text-slate-500">{item.company?.name}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  {!isCreator ? (
                    <span className="rounded-lg bg-slate-100 px-2 py-1 text-slate-600">{item.status === "published" ? t("published") : t("draft")}</span>
                  ) : null}
                  <span className="rounded-lg bg-indigo-50 px-2 py-1 text-indigo-700">{t("lessonsCount", { count: item.lessons_count ?? 0 })}</span>
                  {isCreator ? (
                    <span className="rounded-lg bg-emerald-50 px-2 py-1 text-emerald-700">
                      {item.progress?.participation_percent ?? 0}% · {progressLabel(item.progress?.status, t)}
                    </span>
                  ) : null}
                  {isCreator && item.required ? <span className="rounded-lg bg-amber-50 px-2 py-1 text-amber-700">{t("requiredBadge")}</span> : null}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function TrainingScreen() {
  return (
    <AuthenticatedShell>
      <TrainingInner />
    </AuthenticatedShell>
  );
}
