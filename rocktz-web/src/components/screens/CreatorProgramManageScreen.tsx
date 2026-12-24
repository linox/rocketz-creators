"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { UploadCloud } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AuthenticatedShell } from "@/components/AuthenticatedShell";
import { CreatorProgramAdminMetrics } from "@/components/CreatorProgramAdminMetrics";
import { CreatorProgramBoard } from "@/components/CreatorProgramBoard";
import { CreatorProgramLevelRoster } from "@/components/CreatorProgramLevelRoster";
import { CreatorProgramLevelsEditor } from "@/components/CreatorProgramLevelsEditor";
import { Select2Field } from "@/components/Select2Field";
import { api } from "@/lib/api";
import { alertApiError, alertConfirm, alertSuccess, alertWarning } from "@/lib/alerts";
import { creatorProgramLandingPath, creatorProgramPath } from "@/lib/landing-origin";
import { mediaPublicUrl } from "@/lib/media-playback";
import { numericIdFromBrowser } from "@/lib/route-id";
import { useAuth } from "@/lib/use-auth";
import type { CreatorProgram, CreatorProgramInviteCandidate, RecurringContract } from "@/lib/types";

type SetupStep = "visual" | "levels" | "delivery" | "landing" | "review";
type ManageTab = "overview" | "people" | "metrics" | "setup";

function ImageField({ label, value, onChange }: { label: string; value: string; onChange: (url: string) => void }) {
  const { t } = useTranslation("app");
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const preview = mediaPublicUrl(value) || value;

  async function handleFile(file: File) {
    const allowed = ["image/png", "image/jpeg", "image/jpg", "image/webp"];
    if (!allowed.includes(file.type)) {
      await alertWarning(t("companyLanding.imageInvalid"));
      return;
    }
    setUploading(true);
    try {
      const uploaded = await api.uploadMedia(file, file.name);
      onChange(uploaded.data.url);
    } catch (err) {
      await alertApiError(err);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-2">
      <label className="text-[11px] font-bold tracking-wider text-slate-700 uppercase">{label}</label>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="h-28 w-full object-cover" />
        ) : (
          <div className="flex h-28 items-center justify-center text-xs text-slate-400">{t("companyLanding.noImage")}</div>
        )}
      </div>
      <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700">
        <UploadCloud size={14} /> {uploading ? t("companyLanding.uploading") : t("companyLanding.upload")}
      </button>
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) void handleFile(file);
        event.target.value = "";
      }} />
    </div>
  );
}

function ManageInner() {
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuth();
  const { t } = useTranslation("app");
  const { t: tc } = useTranslation("common");
  const id = numericIdFromBrowser("creator-programs", pathname);
  const [program, setProgram] = useState<CreatorProgram | null>(null);
  const [pool, setPool] = useState<CreatorProgramInviteCandidate[]>([]);
  const [creatorId, setCreatorId] = useState("");
  const [levelId, setLevelId] = useState("");
  const [inviteNote, setInviteNote] = useState("");
  const [negotiateNote, setNegotiateNote] = useState<Record<number, string>>({});
  const [metricCreatorId, setMetricCreatorId] = useState("");
  const [metricMonth, setMetricMonth] = useState(new Date().toISOString().slice(0, 7));
  const [metricValues, setMetricValues] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [levelHashtags, setLevelHashtags] = useState<Record<number, string>>({});
  const [contracts, setContracts] = useState<RecurringContract[]>([]);
  const [setupStep, setSetupStep] = useState<SetupStep>("visual");
  const [manageTab, setManageTab] = useState<ManageTab>("overview");

  useEffect(() => {
    if (user.role === "creator") {
      router.replace("/creator-programs");
    }
  }, [router, user.role]);

  useEffect(() => {
    if (!id) return;
    api.creatorProgram(id).then((res) => {
      applyProgram(res.data);
    }).catch(alertApiError);
  }, [id]);

  useEffect(() => {
    if (!program) return;
    api.creatorProgramInviteCandidates(program.id).then((res) => setPool(res.data)).catch(() => setPool([]));
    api.recurring().then((res) => setContracts(res.data.filter((row) => row.company_id === program.company_id))).catch(() => setContracts([]));
  }, [program?.id, program?.members.length, program?.invites?.length]);

  const memberIds = useMemo(() => new Set((program?.members ?? []).map((row) => row.creator_id)), [program]);
  const metricMember = program?.members.find((member) => String(member.creator_id) === metricCreatorId);
  const metricCriteria = program?.levels.find((level) => level.id === metricMember?.level_id)?.criteria ?? [];
  const openInviteIds = useMemo(() => new Set((program?.invites ?? []).filter((invite) => invite.status === "pending" || invite.status === "negotiating").map((invite) => invite.creator_id)), [program]);
  const available = pool.filter((creator) => !memberIds.has(creator.id) && !openInviteIds.has(creator.id));

  function applyProgram(next: CreatorProgram) {
    setProgram(next);
    setLevelHashtags(Object.fromEntries((next.levels ?? []).map((level) => [level.id, (level.hashtags ?? []).map((tag) => `#${tag}`).join(" ")])));
  }

  async function persist(next: Partial<CreatorProgram>) {
    if (!program) return false;
    setSaving(true);
    try {
      const res = await api.updateCreatorProgram(program.id, next);
      applyProgram(res.data);
      return true;
    } catch (err) {
      await alertApiError(err);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function saveIdentity(showAlert: boolean) {
    if (!program) return false;
    if (!program.name.trim()) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.nameRequired"));
      return false;
    }
    const ok = await persist({
      name: program.name,
      slug: program.slug,
      subtitle: program.subtitle,
      description: program.description,
      logo_url: program.logo_url,
      banner_url: program.banner_url,
      primary_color: program.primary_color,
      button_color: program.button_color,
      background_color: program.background_color,
    });
    if (ok && showAlert) await alertSuccess(t("creatorPrograms.saved"));
    return ok;
  }

  async function onSaveIdentity(event: FormEvent) {
    event.preventDefault();
    await saveIdentity(true);
  }

  if (!program) {
    return <p className="text-sm text-slate-500">{t("creatorPrograms.loading")}</p>;
  }

  const isAdmin = user.role === "admin";
  const isDraft = program.status !== "published";
  const setupSteps: SetupStep[] = isDraft
    ? (isAdmin ? ["visual", "levels", "delivery", "landing", "review"] : ["visual", "levels", "delivery", "review"])
    : (isAdmin ? ["visual", "levels", "delivery", "landing"] : ["visual", "levels", "delivery"]);
  const setupIndex = Math.max(0, setupSteps.indexOf(setupStep));
  const showSetup = isDraft || manageTab === "setup";
  const showVisual = showSetup && setupStep === "visual";
  const showLevels = showSetup && setupStep === "levels";
  const showDelivery = showSetup && setupStep === "delivery";
  const showLanding = showSetup && setupStep === "landing" && isAdmin;
  const showReview = isDraft && setupStep === "review";
  const showOverview = !isDraft && manageTab === "overview";
  const showPeople = !isDraft && manageTab === "people";
  const showMetrics = !isDraft && manageTab === "metrics";
  const criteriaCount = program.levels.reduce((total, level) => total + (level.criteria?.length ?? 0), 0);

  async function publishProgram() {
    if (!program) return;
    if (program.levels.length === 0) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.levelsRequired"));
      setSetupStep("levels");
      return;
    }
    try {
      const res = await api.publishCreatorProgram(program.id);
      applyProgram(res.data);
      setManageTab("overview");
      await alertSuccess(t("creatorPrograms.published"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function goNext() {
    if (setupStep === "visual") {
      const ok = await saveIdentity(false);
      if (!ok) return;
    }
    if (setupStep === "levels" && (program?.levels.length ?? 0) === 0) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.levelsRequired"));
      return;
    }
    const next = setupSteps[setupIndex + 1];
    if (next) {
      setSetupStep(next);
      return;
    }
    if (!isDraft) setManageTab("overview");
  }

  function goBack() {
    const prev = setupSteps[setupIndex - 1];
    if (prev) {
      setSetupStep(prev);
      return;
    }
    if (!isDraft) {
      setManageTab("overview");
      return;
    }
    router.push("/creator-programs");
  }

  async function syncHashtags() {
    if (!program) return;
    const linksLevels = program.levels.filter((level) => level.delivery_mode !== "recurring");
    const hasTags = linksLevels.some((level) => (levelHashtags[level.id] ?? "").trim() || (level.hashtags ?? []).length > 0);
    if (!hasTags) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.hashtagsRequired"));
      return;
    }
    setSyncing(true);
    try {
      for (const level of linksLevels) {
        const value = (levelHashtags[level.id] ?? "").trim();
        const current = (level.hashtags ?? []).map((tag) => `#${tag}`).join(" ");
        if (value !== current) {
          const saved = await api.updateCreatorProgramLevel(program.id, level.id, {
            name: level.name,
            delivery_mode: "links",
            monthly_quota: level.monthly_quota,
            hashtags: value,
          });
          applyProgram(saved.data);
        }
      }
      const res = await api.syncCreatorProgramHashtags(program.id);
      if (res.data) applyProgram(res.data);
      await alertSuccess(t("creatorPrograms.syncHashtagsDone", { count: res.sync?.found ?? 0 }));
    } catch (err) {
      await alertApiError(err);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div>
          <Link href="/creator-programs" className="text-xs font-bold text-slate-500">{t("creatorPrograms.back")}</Link>
          <h1 className="mt-1 text-2xl font-black text-slate-950">{program.name}</h1>
          <p className="text-sm text-slate-500">{program.company?.name}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={creatorProgramPath(program.slug)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700">{t("creatorPrograms.openBoard")}</Link>
          {program.landing_status === "published" ? (
            <Link href={creatorProgramLandingPath(program.slug)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700">{t("creatorPrograms.openLanding")}</Link>
          ) : null}
          {isDraft ? null : (
            <button type="button" className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700" onClick={async () => {
              try {
                const res = await api.disableCreatorProgram(program.id);
                applyProgram(res.data);
                setSetupStep("visual");
              } catch (err) {
                await alertApiError(err);
              }
            }}>{t("creatorPrograms.disable")}</button>
          )}
        </div>
      </header>

      {isDraft ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-bold tracking-wider text-slate-400 uppercase">{t("creatorPrograms.setupProgress", { current: setupIndex + 1, total: setupSteps.length })}</p>
          <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.setupHint")}</p>
          <div className="mt-4 flex gap-2 overflow-x-auto">
            {setupSteps.map((step, index) => (
              <button
                key={step}
                type="button"
                onClick={() => setSetupStep(step)}
                className={`min-w-24 flex-1 rounded-xl px-3 py-2 text-left text-xs font-bold ${setupStep === step ? "bg-brand-primary text-white" : index < setupIndex ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}
              >
                {index + 1}. {t(`creatorPrograms.setupSteps.${step}`)}
              </button>
            ))}
          </div>
          <p className="mt-3 text-sm text-slate-600">{t(`creatorPrograms.setupStepHints.${setupStep}`)}</p>
        </section>
      ) : (
        <div className="flex gap-2 overflow-x-auto">
          {(["overview", "people", "metrics", "setup"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setManageTab(tab);
                if (tab === "setup") setSetupStep("visual");
              }}
              className={`rounded-xl px-4 py-2 text-xs font-bold ${manageTab === tab ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700"}`}
            >
              {t(`creatorPrograms.manageTabs.${tab}`)}
            </button>
          ))}
        </div>
      )}

      {!isDraft && manageTab === "setup" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-bold tracking-wider text-slate-400 uppercase">{t("creatorPrograms.setupProgress", { current: setupIndex + 1, total: setupSteps.length })}</p>
          <div className="mt-4 flex gap-2 overflow-x-auto">
            {setupSteps.map((step, index) => (
              <button
                key={step}
                type="button"
                onClick={() => setSetupStep(step)}
                className={`min-w-24 flex-1 rounded-xl px-3 py-2 text-left text-xs font-bold ${setupStep === step ? "bg-brand-primary text-white" : "bg-slate-100 text-slate-600"}`}
              >
                {index + 1}. {t(`creatorPrograms.setupSteps.${step}`)}
              </button>
            ))}
          </div>
          <p className="mt-3 text-sm text-slate-600">{t(`creatorPrograms.setupStepHints.${setupStep}`)}</p>
        </section>
      ) : null}

      {showVisual ? (
      <form noValidate onSubmit={(event) => void onSaveIdentity(event)} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-4 md:grid-cols-2">
          <ImageField label={t("companyLanding.fields.logo")} value={program.logo_url || ""} onChange={(url) => {
            setProgram({ ...program, logo_url: url });
            void persist({ logo_url: url });
          }} />
          <ImageField label={t("companyLanding.fields.banner")} value={program.banner_url || ""} onChange={(url) => {
            setProgram({ ...program, banner_url: url });
            void persist({ banner_url: url });
          }} />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <input value={program.name} onChange={(event) => setProgram({ ...program, name: event.target.value })} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
          <input value={program.slug} onChange={(event) => setProgram({ ...program, slug: event.target.value })} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
          <input value={program.subtitle || ""} onChange={(event) => setProgram({ ...program, subtitle: event.target.value })} placeholder={t("creatorPrograms.subtitlePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm md:col-span-2" />
          <textarea value={program.description || ""} onChange={(event) => setProgram({ ...program, description: event.target.value })} placeholder={t("creatorPrograms.descriptionPh")} className="min-h-24 rounded-xl border border-slate-200 px-4 py-3 text-sm md:col-span-2" />
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {(["primary_color", "button_color", "background_color"] as const).map((key) => (
            <label key={key} className="text-xs font-bold text-slate-600">
              {t(`creatorPrograms.colors.${key}`)}
              <input type="color" value={program[key] || "#8A3FFC"} onChange={(event) => setProgram({ ...program, [key]: event.target.value })} className="mt-1 h-11 w-full rounded-xl border border-slate-200" />
            </label>
          ))}
        </div>
        <button type="submit" disabled={saving} className="h-11 w-fit rounded-xl bg-brand-primary px-4 text-sm font-bold text-white disabled:opacity-60">{t("creatorPrograms.saveLook")}</button>
      </form>
      ) : null}

      {showLanding ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.landingTitle")}</h2>
          <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.landingHint")}</p>
          <p className="mt-2 text-xs font-bold text-slate-600">{t(`creatorPrograms.landingStatus.${program.landing_status || "draft"}`)}</p>
          <form noValidate className="mt-4 grid gap-3" onSubmit={async (event) => {
            event.preventDefault();
            try {
              const res = await api.updateCreatorProgramLanding(program.id, {
                landing_title: program.landing_title,
                landing_description: program.landing_description,
                landing_details: program.landing_details,
                landing_cta_text: program.landing_cta_text,
              });
              applyProgram(res.data);
              await alertSuccess(t("creatorPrograms.landingSaved"));
            } catch (err) {
              await alertApiError(err);
            }
          }}>
            <input value={program.landing_title || ""} onChange={(event) => setProgram({ ...program, landing_title: event.target.value })} placeholder={t("creatorPrograms.landingTitlePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
            <textarea value={program.landing_description || ""} onChange={(event) => setProgram({ ...program, landing_description: event.target.value })} placeholder={t("creatorPrograms.landingDescriptionPh")} className="min-h-24 rounded-xl border border-slate-200 px-4 py-3 text-sm" />
            <textarea value={program.landing_details || ""} onChange={(event) => setProgram({ ...program, landing_details: event.target.value })} placeholder={t("creatorPrograms.landingDetailsPh")} className="min-h-28 rounded-xl border border-slate-200 px-4 py-3 text-sm" />
            <input value={program.landing_cta_text || ""} onChange={(event) => setProgram({ ...program, landing_cta_text: event.target.value })} placeholder={t("creatorPrograms.landingCtaPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="h-11 rounded-xl bg-brand-primary px-4 text-sm font-bold text-white">{t("creatorPrograms.landingSave")}</button>
              {program.landing_status !== "published" ? (
                <button type="button" className="h-11 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white" onClick={async () => {
                  try {
                    const saved = await api.updateCreatorProgramLanding(program.id, {
                      landing_title: program.landing_title,
                      landing_description: program.landing_description,
                      landing_details: program.landing_details,
                      landing_cta_text: program.landing_cta_text,
                    });
                    applyProgram(saved.data);
                    const res = await api.publishCreatorProgramLanding(program.id);
                    applyProgram(res.data);
                    await alertSuccess(t("creatorPrograms.landingPublished"));
                  } catch (err) {
                    await alertApiError(err);
                  }
                }}>{t("creatorPrograms.landingPublish")}</button>
              ) : (
                <button type="button" className="h-11 rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-700" onClick={async () => {
                  try {
                    const res = await api.disableCreatorProgramLanding(program.id);
                    applyProgram(res.data);
                  } catch (err) {
                    await alertApiError(err);
                  }
                }}>{t("creatorPrograms.landingDisable")}</button>
              )}
              <Link href={creatorProgramLandingPath(program.slug)} className="inline-flex h-11 items-center rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-700">{t("creatorPrograms.landingPreview")}</Link>
            </div>
          </form>
        </section>
      ) : null}

      {showOverview && program.landing_status === "published" && user.role !== "admin" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.landingTitle")}</h2>
          <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.landingCompanyHint")}</p>
          <Link href={creatorProgramLandingPath(program.slug)} className="mt-3 inline-flex text-sm font-bold text-brand-primary">{creatorProgramLandingPath(program.slug)}</Link>
        </section>
      ) : null}

      {showLevels ? <CreatorProgramLevelsEditor program={program} onProgram={applyProgram} /> : null}

      {showPeople ? (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.participants")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.inviteHint")}</p>
        <form noValidate className="mt-4 grid gap-3" onSubmit={async (event) => {
          event.preventDefault();
          if (!creatorId) {
            await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.pickCreator"));
            return;
          }
          try {
            const res = await api.addCreatorProgramMember(program.id, { creator_id: Number(creatorId), level_id: levelId ? Number(levelId) : null, note: inviteNote || null });
            applyProgram(res.data);
            setCreatorId("");
            setInviteNote("");
            api.creatorProgramInviteCandidates(program.id).then((list) => setPool(list.data)).catch(() => undefined);
            await alertSuccess(t("creatorPrograms.inviteSent"));
          } catch (err) {
            await alertApiError(err);
          }
        }}>
          <div className="grid gap-3 md:grid-cols-2">
            <Select2Field theme="light" placeholder={t("creatorPrograms.creatorPh")} value={creatorId} options={available.map((creator) => ({ value: String(creator.id), label: creator.instagram ? `${creator.artistic_name} · @${creator.instagram}` : (creator.artistic_name || "") }))} onChange={setCreatorId} />
            <Select2Field theme="light" placeholder={t("creatorPrograms.levelPh")} value={levelId} options={program.levels.map((level) => ({ value: String(level.id), label: level.name }))} onChange={setLevelId} />
          </div>
          <textarea value={inviteNote} onChange={(event) => setInviteNote(event.target.value)} placeholder={t("creatorPrograms.inviteNotePh")} className="min-h-20 rounded-xl border border-slate-200 px-4 py-3 text-sm" />
          <button type="submit" className="h-11 w-fit rounded-xl bg-slate-900 px-4 text-sm font-bold text-white">{t("creatorPrograms.addMember")}</button>
        </form>
        {(program.invites ?? []).filter((invite) => invite.status === "pending" || invite.status === "negotiating").length > 0 ? (
          <div className="mt-5 rounded-2xl bg-slate-50 p-4">
            <p className="text-xs font-bold tracking-wider text-slate-400 uppercase">{t("creatorPrograms.openInvites")}</p>
            <ul className="mt-3 flex flex-col gap-3">
              {(program.invites ?? []).filter((invite) => invite.status === "pending" || invite.status === "negotiating").map((invite) => (
                <li key={invite.id} className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-sm font-black text-slate-900">@{invite.artistic_name} · {invite.level_name} · {t(`creatorPrograms.inviteStatus.${invite.status}`)}</p>
                  {invite.note ? <p className="mt-1 text-xs text-slate-500">{invite.note}</p> : null}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <input value={negotiateNote[invite.id] ?? invite.note ?? ""} onChange={(event) => setNegotiateNote((current) => ({ ...current, [invite.id]: event.target.value }))} placeholder={t("creatorPrograms.negotiatePh")} className="h-10 min-w-56 flex-1 rounded-lg border border-slate-200 px-3 text-sm" />
                    <button type="button" className="rounded-lg bg-brand-primary px-3 py-2 text-xs font-bold text-white" onClick={async () => {
                      try {
                        const res = await api.negotiateCreatorProgramInvite(program.id, invite.id, { note: negotiateNote[invite.id] ?? invite.note });
                        applyProgram(res.data);
                        await alertSuccess(t("creatorPrograms.negotiatingSaved"));
                      } catch (err) {
                        await alertApiError(err);
                      }
                    }}>{t("creatorPrograms.negotiate")}</button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {(program.applications ?? []).filter((row) => row.status === "pending").length > 0 ? (
          <div className="mt-5 rounded-2xl bg-slate-50 p-4">
            <p className="text-xs font-bold tracking-wider text-slate-400 uppercase">{t("creatorPrograms.applicationsTitle")}</p>
            <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.applicationsHint")}</p>
            <ul className="mt-3 flex flex-col gap-3">
              {(program.applications ?? []).filter((row) => row.status === "pending").map((application) => (
                <li key={application.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-black text-slate-900">@{application.artistic_name}</p>
                    {application.instagram ? <p className="text-xs text-slate-500">@{application.instagram}</p> : null}
                  </div>
                  <button type="button" className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white" onClick={async () => {
                    try {
                      const res = await api.addCreatorProgramMember(program.id, {
                        creator_id: application.creator_id,
                        level_id: levelId ? Number(levelId) : null,
                        note: inviteNote || t("creatorPrograms.applicationInviteNote"),
                      });
                      applyProgram(res.data);
                      api.creatorProgramInviteCandidates(program.id).then((list) => setPool(list.data)).catch(() => undefined);
                      await alertSuccess(t("creatorPrograms.inviteSent"));
                    } catch (err) {
                      await alertApiError(err);
                    }
                  }}>{t("creatorPrograms.addMember")}</button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="mt-5">
          <h3 className="text-base font-black text-slate-950">{t("creatorPrograms.levelRosterTitle")}</h3>
          <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.levelRosterHint")}</p>
          <div className="mt-4">
            <CreatorProgramLevelRoster program={program} members={program.members} />
          </div>
        </div>
        <ul className="mt-4 divide-y divide-slate-100">
          {program.members.map((member) => (
            <li key={member.id} className="flex flex-col gap-3 py-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black text-slate-900">@{member.artistic_name}</p>
                  <p className="text-xs text-slate-500">{member.level_name || t("creatorPrograms.noLevel")} · {member.rank ? `#${member.rank}` : "—"} · {member.score ?? "—"}</p>
                  <p className={`mt-1 text-xs font-bold ${member.consistent ? "text-emerald-700" : "text-amber-700"}`}>
                    {member.consistent ? t("creatorPrograms.consistent") : t("creatorPrograms.notConsistent")}
                    {" · "}
                    {t("creatorPrograms.monthsSummary", { consistent: member.months_consistent ?? 0, analyzed: member.months_analyzed ?? 0 })}
                  </p>
                </div>
                {member.next_level_id && !openInviteIds.has(member.creator_id) ? (
                  <button type="button" className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white" onClick={async () => {
                    if (!member.ready_for_invite) {
                      const ok = await alertConfirm(t("creatorPrograms.inviteAnywayTitle"), t("creatorPrograms.inviteAnywayText"));
                      if (!ok) return;
                    }
                    try {
                      const res = await api.addCreatorProgramMember(program.id, {
                        creator_id: member.creator_id,
                        level_id: member.next_level_id,
                        note: t("creatorPrograms.levelInviteNote", { level: member.next_level_name }),
                      });
                      applyProgram(res.data);
                      await alertSuccess(t("creatorPrograms.inviteSent"));
                    } catch (err) {
                      await alertApiError(err);
                    }
                  }}>{t("creatorPrograms.inviteNext", { level: member.next_level_name })}</button>
                ) : null}
                <button type="button" className="text-xs font-bold text-rose-700" onClick={async () => {
                  const ok = await alertConfirm(t("creatorPrograms.removeMemberTitle"), t("creatorPrograms.removeMemberText"));
                  if (!ok) return;
                  try {
                    const res = await api.removeCreatorProgramMember(program.id, member.creator_id);
                    applyProgram(res.data);
                  } catch (err) {
                    await alertApiError(err);
                  }
                }}>{t("creatorPrograms.removeMember")}</button>
              </div>
              <div className="flex flex-wrap gap-2">
                {(member.months ?? []).map((row) => (
                  <span key={row.month} className={`rounded-full px-2 py-1 text-[11px] font-bold ${row.consistent ? "bg-emerald-50 text-emerald-800" : row.has_data ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-500"}`}>
                    {row.month} · {row.has_data ? row.score : t("creatorPrograms.noMonthData")}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>
      ) : null}

      {showMetrics ? (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.metricsTitle")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.metricsHint")}</p>
        <form noValidate className="mt-4 grid gap-3" onSubmit={async (event) => {
          event.preventDefault();
          if (!metricCreatorId) {
            await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.pickCreator"));
            return;
          }
          const entries = metricCriteria
            .map((criterion) => ({ criterion_id: criterion.id, month: metricMonth, value: Number(metricValues[criterion.id] || "") }))
            .filter((entry) => Number.isFinite(entry.value) && metricValues[entry.criterion_id] !== "");
          if (entries.length === 0) {
            await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.metricsRequired"));
            return;
          }
          try {
            const res = await api.saveCreatorProgramMetrics(program.id, Number(metricCreatorId), { entries });
            applyProgram(res.data);
            await alertSuccess(t("creatorPrograms.metricsSaved"));
          } catch (err) {
            await alertApiError(err);
          }
        }}>
          <div className="grid gap-3 md:grid-cols-2">
            <Select2Field theme="light" placeholder={t("creatorPrograms.creatorPh")} value={metricCreatorId} options={program.members.map((member) => ({ value: String(member.creator_id), label: member.artistic_name || "" }))} onChange={setMetricCreatorId} />
            <input type="month" value={metricMonth} onChange={(event) => setMetricMonth(event.target.value)} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {metricCreatorId && metricCriteria.length === 0 ? (
              <p className="text-sm text-slate-500 md:col-span-2">{t("creatorPrograms.metricsNeedLevelCriteria")}</p>
            ) : metricCriteria.map((criterion) => (
              <label key={criterion.id} className="text-xs font-bold text-slate-600">
                {criterion.name}
                <input value={metricValues[criterion.id] || ""} onChange={(event) => setMetricValues((current) => ({ ...current, [criterion.id]: event.target.value }))} className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-4 text-sm" />
              </label>
            ))}
          </div>
          <button type="submit" className="h-11 w-fit rounded-xl bg-brand-primary px-4 text-sm font-bold text-white">{t("creatorPrograms.saveMetrics")}</button>
        </form>
      </section>
      ) : null}

      {showDelivery ? (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.levelDelivery")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.levelDeliveryHint")}</p>
        <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.hashtagsHint")}</p>
        <div className="mt-4 flex flex-col gap-4">
          {program.levels.map((level) => (
            <div key={level.id} className="rounded-2xl border border-slate-200 p-4">
              <p className="text-sm font-black text-slate-900">{level.name}</p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <Select2Field
                  theme="light"
                  placeholder={t("creatorPrograms.deliveryModePh")}
                  value={level.delivery_mode || "links"}
                  options={[
                    { value: "links", label: t("creatorPrograms.deliveryModes.links") },
                    { value: "recurring", label: t("creatorPrograms.deliveryModes.recurring") },
                  ]}
                  onChange={async (value) => {
                    try {
                      const res = await api.updateCreatorProgramLevel(program.id, level.id, {
                        name: level.name,
                        delivery_mode: value,
                        recurring_contract_id: value === "recurring" ? level.recurring_contract_id : null,
                        monthly_quota: value === "links" ? level.monthly_quota : 0,
                      });
                      applyProgram(res.data);
                    } catch (err) {
                      await alertApiError(err);
                    }
                  }}
                />
                {level.delivery_mode === "recurring" ? (
                  <Select2Field
                    theme="light"
                    placeholder={t("creatorPrograms.recurringPh")}
                    value={level.recurring_contract_id ? String(level.recurring_contract_id) : ""}
                    options={contracts.map((contract) => ({ value: String(contract.id), label: contract.title }))}
                    onChange={async (value) => {
                      try {
                        const res = await api.updateCreatorProgramLevel(program.id, level.id, {
                          name: level.name,
                          delivery_mode: "recurring",
                          recurring_contract_id: value ? Number(value) : null,
                        });
                        applyProgram(res.data);
                      } catch (err) {
                        await alertApiError(err);
                      }
                    }}
                  />
                ) : (
                  <input
                    type="number"
                    min={0}
                    value={level.monthly_quota}
                    onChange={(event) => {
                      const monthly_quota = Number(event.target.value);
                      setProgram({
                        ...program,
                        levels: program.levels.map((row) => (row.id === level.id ? { ...row, monthly_quota } : row)),
                      });
                    }}
                    onBlur={async (event) => {
                      try {
                        const res = await api.updateCreatorProgramLevel(program.id, level.id, {
                          name: level.name,
                          delivery_mode: "links",
                          monthly_quota: Number(event.target.value) || 0,
                          hashtags: levelHashtags[level.id] ?? "",
                        });
                        applyProgram(res.data);
                      } catch (err) {
                        await alertApiError(err);
                      }
                    }}
                    placeholder={t("creatorPrograms.quotaPh")}
                    className="h-11 rounded-xl border border-slate-200 px-4 text-sm"
                  />
                )}
              </div>
              {level.delivery_mode !== "recurring" ? (
                <label className="mt-3 block text-xs font-bold text-slate-600">
                  {t("creatorPrograms.hashtagsTitle")}
                  <input
                    value={levelHashtags[level.id] ?? ""}
                    onChange={(event) => setLevelHashtags((current) => ({ ...current, [level.id]: event.target.value }))}
                    onBlur={async (event) => {
                      try {
                        const res = await api.updateCreatorProgramLevel(program.id, level.id, {
                          name: level.name,
                          delivery_mode: "links",
                          monthly_quota: level.monthly_quota,
                          hashtags: event.target.value,
                        });
                        applyProgram(res.data);
                      } catch (err) {
                        await alertApiError(err);
                      }
                    }}
                    placeholder={t("creatorPrograms.hashtagsPh")}
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-800"
                  />
                </label>
              ) : null}
            </div>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={syncing}
            className="h-11 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white disabled:opacity-60"
            onClick={() => void syncHashtags()}
          >
            {t("creatorPrograms.syncHashtags")}
          </button>
        </div>
      </section>
      ) : null}

      {showMetrics ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={syncing}
              className="h-11 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white disabled:opacity-60"
              onClick={() => void syncHashtags()}
            >
              {t("creatorPrograms.syncHashtags")}
            </button>
          </div>
          <CreatorProgramAdminMetrics program={program} onProgram={applyProgram} />
        </>
      ) : null}

      {showDelivery ? (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.levelColors")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.levelColorsHint")}</p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {program.levels.map((level) => (
            <label key={level.id} className="text-xs font-bold text-slate-600">
              {level.name}
              <input
                type="color"
                value={level.color || "#8A3FFC"}
                onChange={(event) => {
                  const color = event.target.value;
                  setProgram({
                    ...program,
                    levels: program.levels.map((row) => (row.id === level.id ? { ...row, color } : row)),
                  });
                }}
                onBlur={async (event) => {
                  try {
                    const res = await api.updateCreatorProgramLevel(program.id, level.id, { name: level.name, color: event.target.value });
                    applyProgram(res.data);
                  } catch (err) {
                    await alertApiError(err);
                  }
                }}
                className="mt-1 h-11 w-full rounded-xl border border-slate-200"
              />
            </label>
          ))}
        </div>
      </section>
      ) : null}

      {showReview ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.reviewTitle")}</h2>
          <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.reviewHint")}</p>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <p className="rounded-xl bg-slate-50 p-4 text-sm font-bold text-slate-700">{t("creatorPrograms.reviewLevels", { count: program.levels.length })}</p>
            <p className="rounded-xl bg-slate-50 p-4 text-sm font-bold text-slate-700">{t("creatorPrograms.reviewCriteria", { count: criteriaCount })}</p>
          </div>
          <button type="button" className="mt-4 h-11 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white" onClick={() => void publishProgram()}>{t("creatorPrograms.publish")}</button>
        </section>
      ) : null}

      {showOverview || showReview ? <CreatorProgramBoard program={program} showLevelCounts showCriteria /> : null}

      {showSetup && setupStep !== "review" ? (
        <div className="flex flex-wrap justify-between gap-3">
          <button type="button" onClick={goBack} className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700">{tc("back")}</button>
          <button type="button" disabled={saving} onClick={() => void goNext()} className="h-11 rounded-xl bg-brand-primary px-4 text-sm font-bold text-white disabled:opacity-60">{tc("next")}</button>
        </div>
      ) : null}

      {showReview ? (
        <div className="flex flex-wrap justify-between gap-3">
          <button type="button" onClick={goBack} className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700">{tc("back")}</button>
        </div>
      ) : null}
    </div>
  );
}

export function CreatorProgramManageScreen() {
  return (
    <AuthenticatedShell>
      <ManageInner />
    </AuthenticatedShell>
  );
}
