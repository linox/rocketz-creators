"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { CreatorSignupForm, creatorModalInput } from "@/components/CreatorSignupForm";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { PasswordField } from "@/components/PasswordField";
import { RocketzLogo } from "@/components/RocketzLogo";
import { TwoFactorForm } from "@/components/TwoFactorForm";
import { alertApiError, alertSuccess, alertWarning } from "@/lib/alerts";
import { promptAndSendPasswordReset } from "@/lib/forgot-password";
import type { AuthPayload, AuthUser, TwoFactorChallenge } from "@/lib/auth";
import { homePathForUser, isTwoFactorChallenge } from "@/lib/auth";
import { getAppLocale } from "@/i18n/config";
import { api } from "@/lib/api";
import { attachProgramOrigin, clearProgramOrigin, creatorProgramPath, setProgramOrigin } from "@/lib/landing-origin";
import { clearToken, fetchMe, getToken, laravelFetch, persistAuth } from "@/lib/laravel";
import { mediaPublicUrl } from "@/lib/media-playback";
import { isValidEmail } from "@/lib/masks";
import type { CreatorProgramLanding } from "@/lib/types";

type Modal = "none" | "creator" | "login";

export function CreatorProgramPublicLanding({
  page,
  preview = false,
}: {
  page: CreatorProgramLanding;
  preview?: boolean;
}) {
  const router = useRouter();
  const { t } = useTranslation("app");
  const { t: ta } = useTranslation("auth");
  const { t: tc } = useTranslation("common");
  const [modal, setModal] = useState<Modal>("none");
  const [loading, setLoading] = useState(false);
  const [login, setLogin] = useState({ email: "", password: "" });
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [sessionUser, setSessionUser] = useState<AuthUser | null>(null);

  const name = page.company?.name || page.name;
  const title = page.landing_title?.trim() || page.name;
  const description = page.landing_description?.trim() || page.subtitle || "";
  const cta = page.landing_cta_text?.trim() || t("creatorPrograms.landingDefaultCta");
  const primary = page.primary_color || "#8A3FFC";
  const button = page.button_color || primary;
  const background = page.background_color || "#F8F5FF";
  const logoSrc = mediaPublicUrl(page.logo_url);
  const bannerSrc = mediaPublicUrl(page.banner_url);

  useEffect(() => {
    if (!preview && page.slug) setProgramOrigin(page.slug);
  }, [page.slug, preview]);

  useEffect(() => {
    document.body.style.overflow = modal !== "none" ? "hidden" : "unset";
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [modal]);

  useEffect(() => {
    if (!getToken()) return;
    fetchMe()
      .then(setSessionUser)
      .catch(() => clearToken());
  }, []);

  async function applyIfCreator(user: AuthUser | null) {
    if (preview || user?.role !== "creator") return;
    try {
      await api.applyCreatorProgramLanding(page.slug);
      clearProgramOrigin();
      await alertSuccess(t("creatorPrograms.landingAppliedTitle"), t("creatorPrograms.landingAppliedBody", { name: page.name }));
    } catch (err) {
      await attachProgramOrigin(user);
      throw err;
    }
  }

  async function openSignup() {
    if (sessionUser?.role === "creator") {
      if (preview) return;
      try {
        await applyIfCreator(sessionUser);
        router.push(homePathForUser(sessionUser));
      } catch (err) {
        await alertApiError(err);
      }
      return;
    }
    setModal("creator");
  }

  async function afterAuth(payload: AuthPayload) {
    const path = persistAuth(payload, payload.user.role === "creator");
    if (payload.user.role === "creator") {
      try {
        await api.applyCreatorProgramLanding(page.slug);
        clearProgramOrigin();
        await alertSuccess(t("creatorPrograms.landingAppliedTitle"), t("creatorPrograms.landingAppliedBody", { name: page.name }));
      } catch {
        await attachProgramOrigin(payload.user);
      }
    }
    router.push(path);
  }

  async function onLoginSubmit(event: FormEvent) {
    event.preventDefault();
    if (!isValidEmail(login.email) || !login.password) {
      await alertWarning(tc("alerts.incompleteTitle"), ta("loginIncomplete"));
      return;
    }
    setLoading(true);
    try {
      const payload = await laravelFetch<AuthPayload>("/auth/login", {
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

  return (
    <div className="relative flex min-h-screen w-full flex-col font-sans antialiased" style={{ backgroundColor: background }}>
      {preview ? (
        <div className="bg-amber-500 px-4 py-2 text-center text-xs font-bold text-white">{t("creatorPrograms.landingPreviewBanner")}</div>
      ) : null}
      <header className="sticky top-0 z-30 border-b border-black/5 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:h-20 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {logoSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoSrc} alt={name} className="h-10 w-10 rounded-xl object-cover sm:h-12 sm:w-12" />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-black text-white sm:h-12 sm:w-12" style={{ backgroundColor: primary }}>
                {name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <p className="truncate text-base font-black text-slate-950 sm:text-lg">{page.name}</p>
          </div>
          <LanguageSwitcher theme="light" />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 pb-16 pt-10 sm:px-6 sm:pt-14">
        {bannerSrc ? (
          <div className="mb-8 overflow-hidden rounded-3xl border border-black/5 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={bannerSrc} alt={page.name} className="h-48 w-full object-cover sm:h-72" />
          </div>
        ) : (
          <div className="mb-8 h-40 rounded-3xl sm:h-56" style={{ background: `linear-gradient(135deg, ${primary} 0%, ${button} 100%)` }} />
        )}

        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-bold tracking-[0.2em] text-slate-500 uppercase">{name}</p>
          <h1 className="mt-2 text-balance text-3xl font-black tracking-tight text-slate-950 sm:text-5xl">{title}</h1>
          {description ? <p className="mt-5 text-pretty text-base leading-relaxed text-slate-600 sm:text-lg">{description}</p> : null}
          {page.landing_details ? <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-600">{page.landing_details}</p> : null}
          <button
            type="button"
            onClick={() => void openSignup()}
            className="mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-8 py-3 text-sm font-bold text-white shadow-md"
            style={{ backgroundColor: button }}
          >
            {cta} <ArrowRight size={16} />
          </button>
          <p className="mt-4 text-sm text-slate-500">
            {t("creatorPrograms.landingAlreadyAccount")}{" "}
            <button type="button" className="font-bold" style={{ color: primary }} onClick={() => setModal("login")}>
              {ta("login")}
            </button>
          </p>
          <Link href={creatorProgramPath(page.slug)} className="mt-3 inline-flex text-sm font-bold" style={{ color: primary }}>
            {t("creatorPrograms.openBoard")}
          </Link>
        </div>

        <section className="mt-12 grid gap-3 md:grid-cols-2">
          {page.levels.map((level) => (
            <article key={level.id} className="overflow-hidden rounded-2xl border bg-white shadow-sm" style={{ borderColor: `${level.color}55` }}>
              <div className="px-4 py-3 text-white" style={{ backgroundColor: level.color }}>
                <p className="text-[11px] font-bold tracking-wider text-white/80 uppercase">{t("creatorPrograms.level", { position: level.position })}</p>
                <h2 className="mt-1 text-lg font-black">{level.name}</h2>
              </div>
              <div className="p-4 text-sm text-slate-700">
                {level.description ? <p>{level.description}</p> : null}
                {level.entry_criterion ? <p className="mt-2 text-xs font-semibold">{t("creatorPrograms.entry")}: {level.entry_criterion}</p> : null}
                {level.delivery ? <p className="text-xs font-semibold">{t("creatorPrograms.delivery")}: {level.delivery}</p> : null}
                {level.perk ? <p className="text-xs font-semibold">{t("creatorPrograms.perk")}: {level.perk}</p> : null}
              </div>
            </article>
          ))}
        </section>
      </main>

      <footer className="border-t border-black/5 py-6">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-4 text-xs text-slate-400 sm:flex-row sm:px-6">
          <p>{t("creatorPrograms.landingPoweredBy")}</p>
          <RocketzLogo variant="light" size="sm" href="/" showSubtitle={false} />
        </div>
      </footer>

      <AnimatePresence>
        {modal !== "none" ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="app-modal-overlay fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/70 p-0 backdrop-blur-sm sm:p-4">
            <motion.div initial={{ y: 24, opacity: 0, scale: 0.95 }} animate={{ y: 0, opacity: 1, scale: 1 }} className="app-modal-panel relative my-0 max-h-[100dvh] w-full max-w-lg overflow-y-auto rounded-none border-0 bg-white p-5 shadow-2xl sm:my-8 sm:max-h-[90vh] sm:rounded-3xl sm:border sm:border-slate-200 sm:p-8">
              <button type="button" onClick={() => { setModal("none"); setChallenge(null); }} className="absolute top-5 right-5 rounded-full p-2 text-slate-400 hover:bg-slate-100">
                <X size={20} />
              </button>
              {modal === "creator" ? (
                <>
                  <CreatorSignupForm programSlug={page.slug} accentColor={button} onSuccess={(payload) => void afterAuth(payload)} />
                  <p className="mt-4 text-center text-sm text-slate-500">
                    {t("creatorPrograms.landingAlreadyAccount")}{" "}
                    <button type="button" className="font-bold" style={{ color: primary }} onClick={() => setModal("login")}>
                      {ta("login")}
                    </button>
                  </p>
                </>
              ) : challenge ? (
                <TwoFactorForm theme="light" challenge={challenge} onCancel={() => setChallenge(null)} onVerified={(payload) => void afterAuth(payload)} />
              ) : (
                <>
                  <h3 className="mb-4 text-2xl font-black text-slate-950">{ta("login")}</h3>
                  <form className="space-y-3" noValidate onSubmit={onLoginSubmit}>
                    <input type="email" placeholder={ta("email")} autoComplete="email" className={creatorModalInput} value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} />
                    <PasswordField placeholder={ta("password")} autoComplete="current-password" inputClassName={creatorModalInput} value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} />
                    <button type="button" onClick={() => void promptAndSendPasswordReset(login.email)} className="block text-left text-sm font-semibold" style={{ color: primary }}>
                      {ta("forgotPassword")}
                    </button>
                    <button disabled={loading} type="submit" style={{ backgroundColor: button }} className="w-full rounded-xl py-3 font-bold text-white disabled:opacity-50">
                      {loading ? ta("loggingIn") : ta("login")}
                    </button>
                  </form>
                </>
              )}
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
