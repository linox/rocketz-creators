"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Sparkles, Trophy, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AuthenticatedShell } from "@/components/AuthenticatedShell";
import { Select2Field } from "@/components/Select2Field";
import { api } from "@/lib/api";
import { alertApiError, alertSuccess, alertWarning } from "@/lib/alerts";
import { creatorProgramPath } from "@/lib/landing-origin";
import { useAuth } from "@/lib/use-auth";
import type { Company, CreatorProgram, CreatorProgramInvite } from "@/lib/types";

function CreatorProgramsInner() {
  const user = useAuth();
  const router = useRouter();
  const { t } = useTranslation("app");
  const { t: tc } = useTranslation("common");
  const isAdmin = user.role === "admin";
  const isCreator = user.role === "creator";
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState(isAdmin ? "" : String(user.company?.id || ""));
  const [programs, setPrograms] = useState<CreatorProgram[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [template, setTemplate] = useState("cricut_2027");
  const [invites, setInvites] = useState<CreatorProgramInvite[]>([]);

  const selectedCompanyId = Number(companyId) || 0;

  useEffect(() => {
    if (!isAdmin) return;
    api.companies().then((res) => setCompanies(res.data)).catch(alertApiError);
  }, [isAdmin]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const query = isAdmin && selectedCompanyId ? `?company_id=${selectedCompanyId}` : "";
    api.creatorPrograms(query)
      .then((res) => {
        if (!cancelled) setPrograms(res.data);
      })
      .catch((err) => {
        if (!cancelled) void alertApiError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    if (isCreator) {
      api.creatorProgramInvites()
        .then((res) => {
          if (!cancelled) setInvites(res.data);
        })
        .catch(() => {
          if (!cancelled) setInvites([]);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [isAdmin, isCreator, selectedCompanyId]);

  const visible = useMemo(() => {
    if (isAdmin && selectedCompanyId) return programs.filter((row) => row.company_id === selectedCompanyId);
    return programs;
  }, [isAdmin, programs, selectedCompanyId]);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    if (template === "custom" && !name.trim()) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.nameRequired"));
      return;
    }
    if (isAdmin && !selectedCompanyId) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.pickCompany"));
      return;
    }
    setCreating(true);
    try {
      const res = await api.createCreatorProgram({
        company_id: isAdmin ? selectedCompanyId : undefined,
        template,
        name: name.trim() || undefined,
      });
      await alertSuccess(t("creatorPrograms.created"));
      router.push(`/creator-programs/${res.data.id}`);
    } catch (err) {
      await alertApiError(err);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="m-0 text-xl font-bold text-[#0F172A] sm:text-[28px]">{t("creatorPrograms.title")}</h1>
        <p className="mt-1 text-[14px] text-[#64748B]">{isCreator ? t("creatorPrograms.creatorSubtitle") : t("creatorPrograms.subtitle")}</p>
      </header>

      {isAdmin ? (
        <div className="max-w-sm">
          <Select2Field
            theme="light"
            placeholder={t("creatorPrograms.companyPh")}
            value={companyId}
            options={companies.map((company) => ({ value: String(company.id), label: company.name }))}
            onChange={setCompanyId}
          />
        </div>
      ) : null}

      {isCreator && invites.length > 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.myInvites")}</h2>
          <ul className="mt-4 flex flex-col gap-3">
            {invites.map((invite) => (
              <li key={invite.id} className="rounded-xl border border-slate-200 p-4">
                <p className="text-sm font-black text-slate-900">{invite.program_name} · {invite.level_name}</p>
                <p className="mt-1 text-xs font-bold text-slate-500">{invite.company_name} · {t(`creatorPrograms.inviteStatus.${invite.status}`)}</p>
                {invite.note ? <p className="mt-2 text-sm text-slate-600">{invite.note}</p> : null}
                <div className="mt-3 flex gap-2">
                  <button type="button" className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white" onClick={async () => {
                    try {
                      await api.acceptCreatorProgramInvite(invite.id);
                      setInvites((current) => current.filter((row) => row.id !== invite.id));
                      const res = await api.creatorPrograms();
                      setPrograms(res.data);
                      await alertSuccess(t("creatorPrograms.inviteAccepted"));
                    } catch (err) {
                      await alertApiError(err);
                    }
                  }}>{t("creatorPrograms.acceptInvite")}</button>
                  <button type="button" className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700" onClick={async () => {
                    try {
                      await api.declineCreatorProgramInvite(invite.id);
                      setInvites((current) => current.filter((row) => row.id !== invite.id));
                    } catch (err) {
                      await alertApiError(err);
                    }
                  }}>{t("creatorPrograms.declineInvite")}</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!isCreator ? (
        <form noValidate onSubmit={(event) => void onCreate(event)} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">{t("creatorPrograms.createSetupHint")}</p>
          <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
            <Select2Field
              theme="light"
              placeholder={t("creatorPrograms.templatePh")}
              value={template}
              options={[
                { value: "cricut_2027", label: t("creatorPrograms.templates.cricut_2027") },
                { value: "custom", label: t("creatorPrograms.templates.custom") },
              ]}
              onChange={setTemplate}
            />
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={template === "cricut_2027" ? t("creatorPrograms.nameOptional") : t("creatorPrograms.namePh")}
              className="h-11 rounded-xl border border-slate-200 px-4 text-sm outline-none focus:border-brand-primary"
            />
            <button type="submit" disabled={creating} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-primary px-6 text-sm font-bold text-white shadow-lg shadow-indigo-200 hover:bg-indigo-600 disabled:opacity-60">
              <Plus size={16} /> {t("creatorPrograms.create")}
            </button>
          </div>
        </form>
      ) : null}

      {loading ? (
        <p className="text-sm text-slate-500">{t("creatorPrograms.loading")}</p>
      ) : visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-sm text-slate-500">{t("creatorPrograms.empty")}</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((program) => (
            <article key={program.id} className="group flex h-full flex-col overflow-hidden rounded-[20px] border border-[#E2E8F0] bg-white shadow-sm transition-all hover:border-brand-primary hover:shadow-md">
              <div className="relative aspect-video w-full overflow-hidden" style={{ background: `linear-gradient(135deg, ${program.primary_color} 0%, ${program.button_color} 100%)` }}>
                {program.banner_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={program.banner_url} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                ) : null}
                <span className="absolute top-3 left-3 rounded-full border border-white/20 bg-white/90 px-2.5 py-1 text-[10px] font-bold tracking-wider text-slate-700 uppercase">
                  {t(`creatorPrograms.status.${program.status}`)}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-3 p-5">
                <div>
                  <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">{program.company?.name}</p>
                  <h2 className="mt-1 text-[17px] font-bold text-[#0F172A] transition-colors group-hover:text-brand-primary">{program.name}</h2>
                  {program.subtitle ? <p className="mt-1 text-sm text-slate-500">{program.subtitle}</p> : null}
                </div>
                <div className="flex flex-wrap gap-3 text-xs font-bold text-slate-500">
                  <span className="inline-flex items-center gap-1"><Users size={13} className="text-brand-primary" /> {t("creatorPrograms.membersCount", { count: program.members_count })}</span>
                  <span className="inline-flex items-center gap-1"><Trophy size={13} className="text-brand-primary" /> {t("creatorPrograms.levelsCount", { count: program.levels.length })}</span>
                  {isCreator ? null : <span className="inline-flex items-center gap-1"><Sparkles size={13} className="text-brand-primary" /> {t("creatorPrograms.criteriaCount", { count: program.levels.reduce<number>((total, level) => total + (level.criteria?.length ?? 0), 0) || program.criteria.length })}</span>}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-[#F1F5F9] bg-[#F8FAFC] px-5 py-3.5">
                {program.status === "published" && !isCreator ? (
                  <Link href={creatorProgramPath(program.slug)} className="text-[11px] font-bold text-slate-500 hover:text-slate-800">
                    {t("creatorPrograms.openCreatorBoard")}
                  </Link>
                ) : (
                  <span />
                )}
                <Link href={isCreator ? creatorProgramPath(program.slug) : `/creator-programs/${program.id}`} className="text-[11px] font-bold tracking-wider text-brand-primary uppercase hover:underline">
                  {isCreator ? t("creatorPrograms.openBoard") : t("creatorPrograms.openAdminDash")} →
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function CreatorProgramsScreen() {
  return (
    <AuthenticatedShell>
      <CreatorProgramsInner />
    </AuthenticatedShell>
  );
}
