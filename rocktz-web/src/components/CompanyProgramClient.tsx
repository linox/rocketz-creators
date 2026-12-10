"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, Lock, Sparkles, Star, Trophy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { PasswordField } from "@/components/PasswordField";
import { TwoFactorForm } from "@/components/TwoFactorForm";
import { alertApiError, alertWarning } from "@/lib/alerts";
import type { AuthPayload, TwoFactorChallenge } from "@/lib/auth";
import { isTwoFactorChallenge } from "@/lib/auth";
import { api } from "@/lib/api";
import { getAppLocale } from "@/i18n/config";
import { companyLandingPath } from "@/lib/landing-origin";
import { ApiError, laravelFetch, persistAuth } from "@/lib/laravel";
import { isValidEmail } from "@/lib/masks";
import { pathSegment } from "@/lib/route-id";
import type { CompanyProgram } from "@/lib/types";

const QUALITY_KEYS = new Set(["video_quality", "creativity", "camera", "equipment"]);

export function CompanyProgramClient() {
  const pathname = usePathname();
  const slug = pathSegment(pathname, "l") ?? (typeof window === "undefined" ? null : pathSegment(window.location.pathname, "l"));
  const { t } = useTranslation("landing");
  const { t: ta } = useTranslation("auth");
  const { t: tc } = useTranslation("common");
  const { t: tapp } = useTranslation("app");
  const [board, setBoard] = useState<CompanyProgram | null>(null);
  const [error, setError] = useState("");
  const [login, setLogin] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);

  useEffect(() => {
    if (!slug) return;
    api.publicLandingProgram(slug)
      .then((res) => setBoard(res.data))
      .catch((err) => {
        setError(err instanceof ApiError && err.status === 404 ? t("companyLanding.unavailable") : t("companyLanding.loadError"));
      });
  }, [slug, t]);

  useEffect(() => {
    if (!board) return;
    document.title = `${t("companyProgram.title")} · ${board.brand.display_name || board.brand.company_name}`;
  }, [board, t]);

  async function reload() {
    if (!slug) return;
    const res = await api.publicLandingProgram(slug);
    setBoard(res.data);
  }

  async function afterAuth(payload: AuthPayload) {
    persistAuth(payload, payload.user.role === "creator");
    if (payload.user.role === "creator" && slug) {
      await api.claimLanding(slug).catch(() => undefined);
    }
    setChallenge(null);
    await reload();
  }

  async function onLogin(event: FormEvent) {
    event.preventDefault();
    if (!isValidEmail(login.email) || !login.password) {
      await alertWarning(tc("alerts.incompleteTitle"), ta("loginIncomplete"));
      return;
    }
    setLoading(true);
    try {
      const payload = await laravelFetch<AuthPayload | TwoFactorChallenge>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: login.email, password: login.password, locale: getAppLocale() }),
      });
      if (isTwoFactorChallenge(payload)) {
        setChallenge(payload);
        return;
      }
      await afterAuth(payload);
    } catch (err) {
      await alertApiError(err);
    } finally {
      setLoading(false);
    }
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F5FF] px-6 text-center">
        <p className="text-lg font-black text-slate-950">{error}</p>
      </div>
    );
  }

  if (!board || !slug) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F5FF] text-sm text-slate-500">
        {t("companyLanding.loading")}
      </div>
    );
  }

  const brand = board.brand;
  const name = brand.display_name || brand.company_name;
  const primary = brand.primary_color || "#8A3FFC";
  const button = brand.button_color || primary;
  const viewer = board.viewer;
  const isCreator = viewer?.role === "creator";
  const points = viewer?.points ?? 0;
  const current = board.levels.find((level) => level.id === viewer?.level_id) ?? null;
  const next = current
    ? board.levels.find((level) => level.position > current.position)
    : board.levels.find((level) => level.points_required > points);
  const span = next ? Math.max(1, next.points_required - (current?.points_required ?? 0)) : 1;
  const gained = Math.max(0, points - (current?.points_required ?? 0));
  const progress = next ? Math.min(100, Math.round((gained / span) * 100)) : 100;

  function qualityName(key: string | null, fallback: string) {
    if (key && QUALITY_KEYS.has(key)) return tapp(`creatorGroups.qualities.${key}`);
    return fallback;
  }

  return (
    <div className="min-h-screen font-sans" style={{ backgroundColor: brand.background_color || "#F8F5FF" }}>
      {board.preview ? (
        <div className="bg-amber-100 px-4 py-2 text-center text-xs font-bold text-amber-950">
          {t("companyLanding.previewBanner")}
        </div>
      ) : null}
      <header className="sticky top-0 z-20 border-b border-black/5 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href={companyLandingPath(slug)} className="flex min-w-0 items-center gap-3">
            {brand.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={brand.logo_url} alt={name} className="h-10 w-10 rounded-xl object-cover" />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-black text-white" style={{ backgroundColor: primary }}>
                {name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <span className="truncate text-sm font-black text-slate-950">{name}</span>
          </Link>
          <div className="flex items-center gap-3">
            {isCreator ? (
              <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-black text-white" style={{ backgroundColor: primary }}>
                <Star size={13} /> {t("companyProgram.points", { count: points })}
              </span>
            ) : null}
            <LanguageSwitcher theme="light" />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
        <section className="overflow-hidden rounded-3xl text-white shadow-lg" style={{ background: `linear-gradient(135deg, ${primary} 0%, ${button} 100%)` }}>
          {brand.banner_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brand.banner_url} alt="" className="h-36 w-full object-cover opacity-80 sm:h-48" />
          ) : null}
          <div className="px-6 py-8 sm:px-10">
            <p className="text-xs font-bold tracking-[0.2em] uppercase text-white/80">{name}</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-5xl">{t("companyProgram.title")}</h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/90 sm:text-base">{t("companyProgram.subtitle", { name })}</p>
            {isCreator ? (
              <div className="mt-6 max-w-xl">
                <div className="mb-2 flex items-end justify-between gap-3 text-sm font-bold">
                  <span>{current ? current.name : t("companyProgram.noLevel")}</span>
                  <span>
                    {next ? t("companyProgram.toNext", { count: Math.max(0, next.points_required - points), name: next.name }) : t("companyProgram.maxLevel")}
                  </span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-white/25">
                  <div className="h-full rounded-full bg-white" style={{ width: `${progress}%` }} />
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {viewer && !isCreator ? (
          <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">{t("companyProgram.notCreator")}</p>
        ) : null}

        {board.levels.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-sm text-slate-500">{t("companyProgram.emptyLevels")}</p>
        ) : (
          <ol className="flex flex-col gap-4">
            {board.levels.map((level) => {
              const here = isCreator && current?.id === level.id;
              const reached = isCreator && current != null && level.position < current.position;
              const missing = Math.max(0, level.points_required - points);
              return (
                <li key={level.id} className={`rounded-3xl border bg-white p-5 shadow-sm ${here ? "border-transparent ring-2" : "border-slate-200"}`} style={here ? { boxShadow: `0 0 0 2px ${primary}` } : undefined}>
                  <div className="flex items-start gap-4">
                    <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-black ${reached || here ? "text-white" : "bg-slate-100 text-slate-400"}`} style={reached || here ? { backgroundColor: primary } : undefined}>
                      {reached ? <Check size={18} /> : here ? <Sparkles size={18} /> : <Lock size={16} />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">{t("companyProgram.level", { position: level.position })}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-black text-slate-950">{level.name}</h2>
                        {here ? <span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ backgroundColor: primary }}>{t("companyProgram.youAreHere")}</span> : null}
                        {reached ? <span className="text-xs font-bold text-emerald-600">{t("companyProgram.reached")}</span> : null}
                        {!here && !reached && isCreator ? <span className="text-xs font-bold text-slate-500">{t("companyProgram.locked", { count: missing })}</span> : null}
                      </div>
                      {level.description ? <p className="mt-2 text-sm text-slate-600">{level.description}</p> : null}
                      <p className="mt-2 text-xs font-bold text-slate-400">{t("companyProgram.points", { count: level.points_required })}</p>
                      {level.benefits.length > 0 ? (
                        <div className="mt-4">
                          <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">{t("companyProgram.rewards")}</p>
                          <ul className="mt-2 flex flex-wrap gap-2">
                            {level.benefits.map((benefit) => (
                              <li key={benefit.title} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-bold text-slate-700">{benefit.title}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      {level.challenges.length > 0 ? (
                        <div className="mt-4">
                          <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">{t("companyProgram.challenges")}</p>
                          <ul className="mt-2 flex flex-col gap-2">
                            {level.challenges.map((challenge) => (
                              <li key={challenge.id} className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                                <Trophy size={14} style={{ color: primary }} /> {challenge.name}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {board.qualities.length > 0 ? (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-lg font-black text-slate-950">{t("companyProgram.skills")}</h2>
            <p className="mt-1 text-sm text-slate-500">{t("companyProgram.skillsHint")}</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {board.qualities.map((quality) => {
                const score = viewer?.quality_scores?.find((row) => row.quality_id === quality.id)?.score ?? 0;
                const width = quality.max_score > 0 ? Math.min(100, Math.round((score / quality.max_score) * 100)) : 0;
                return (
                  <div key={quality.id}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                      <span className="font-bold text-slate-800">{qualityName(quality.key, quality.name)}</span>
                      <span className="text-xs font-bold text-slate-400">{isCreator && score > 0 ? `${score}/${quality.max_score}` : t("companyProgram.skillEmpty")}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full" style={{ width: `${isCreator ? width : 0}%`, backgroundColor: primary }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {!isCreator ? (
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-black text-slate-950">{t("companyProgram.guestTitle")}</h2>
            <p className="mt-2 max-w-xl text-sm text-slate-500">{t("companyProgram.guestHint")}</p>
            <p className="mt-2 text-sm text-slate-500">{t("companyProgram.joinHint")}</p>
            {challenge ? (
              <div className="mt-5 max-w-md">
                <TwoFactorForm challenge={challenge} theme="light" onVerified={afterAuth} onCancel={() => setChallenge(null)} />
              </div>
            ) : (
              <form noValidate onSubmit={(event) => void onLogin(event)} className="mt-5 grid max-w-md gap-3">
                <label className="text-xs font-bold text-slate-600">
                  {ta("email")}
                  <input type="email" autoComplete="username" value={login.email} onChange={(event) => setLogin((current) => ({ ...current, email: event.target.value }))} className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-4 text-sm outline-none focus:border-brand-primary" />
                </label>
                <label className="text-xs font-bold text-slate-600">
                  {ta("password")}
                  <PasswordField autoComplete="current-password" value={login.password} onChange={(event) => setLogin((current) => ({ ...current, password: event.target.value }))} inputClassName="mt-1 border border-slate-200 px-4 text-sm outline-none focus:border-brand-primary" />
                </label>
                <button type="submit" disabled={loading} className="h-11 rounded-xl text-sm font-bold text-white disabled:opacity-60" style={{ backgroundColor: button }}>
                  {ta("login")}
                </button>
              </form>
            )}
          </section>
        ) : (
          <Link href="/creator-dashboard" className="self-start text-sm font-bold" style={{ color: primary }}>
            {t("companyProgram.openPanel")}
          </Link>
        )}

        <Link href={companyLandingPath(slug)} className="text-sm font-bold text-slate-500">
          {t("companyProgram.backToLanding")}
        </Link>
      </main>
    </div>
  );
}
