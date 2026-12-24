"use client";

import Link from "next/link";
import { Trophy, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { programLevelById, programLevelColor } from "@/lib/creator-program-level";
import { creatorProgramPath } from "@/lib/landing-origin";
import { mediaPublicUrl } from "@/lib/media-playback";
import type { CreatorProgram } from "@/lib/types";

export function CreatorProgramMembershipCards({
  programs,
  creatorId,
}: {
  programs: CreatorProgram[];
  creatorId: number;
}) {
  const { t } = useTranslation("profile");
  const mine = programs.filter((program) => program.members.some((member) => member.creator_id === creatorId));

  return (
    <section className="flex flex-col gap-3">
      <h3 className="m-0 text-xs font-extrabold tracking-widest text-[#0F172A] uppercase">{t("programsTitle")}</h3>
      {mine.length === 0 ? (
        <p className="m-0 rounded-[16px] border border-dashed border-[#E2E8F0] bg-white px-5 py-8 text-center text-sm font-medium text-slate-500">{t("programsEmpty")}</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {mine.map((program) => {
            const member = program.members.find((row) => row.creator_id === creatorId);
            const levelColor = programLevelColor(programLevelById(program, member?.level_id));
            const banner = mediaPublicUrl(program.banner_url) || program.banner_url;
            const logo = mediaPublicUrl(program.logo_url) || program.logo_url;
            return (
              <Link key={program.id} href={creatorProgramPath(program.slug)} className="overflow-hidden rounded-[20px] border border-slate-200 bg-white shadow-sm hover:border-slate-300">
                <div className="relative h-36" style={{ background: `linear-gradient(135deg, ${program.primary_color} 0%, ${program.button_color} 100%)` }}>
                  {banner ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={banner} alt="" className="h-36 w-full object-cover" />
                  ) : null}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-slate-950/10 to-transparent" />
                  <div className="absolute right-4 bottom-4 left-4 flex items-end gap-3">
                    {logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={logo} alt="" className="h-12 w-12 rounded-xl border border-white/40 bg-white object-cover" />
                    ) : null}
                    <div className="min-w-0">
                      <p className="m-0 text-[11px] font-bold tracking-wider text-white/80 uppercase">{program.company?.name}</p>
                      <h4 className="m-0 truncate text-lg font-black text-white">{program.name}</h4>
                    </div>
                  </div>
                </div>
                <div className="flex flex-col gap-3 p-4">
                  {program.subtitle ? <p className="m-0 text-sm text-slate-500">{program.subtitle}</p> : null}
                  <div className="flex flex-wrap gap-2 text-xs font-bold text-slate-600">
                    <span className="rounded-full px-2.5 py-1 text-white" style={{ backgroundColor: levelColor }}>{member?.level_name || t("programsNoLevel")}</span>
                    {member?.rank ? <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-amber-800"><Trophy size={12} /> {t("programsRank", { rank: member.rank })}</span> : null}
                    {member?.score != null ? <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-indigo-700">{t("programsScore", { score: member.score })}</span> : null}
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1"><Users size={12} /> {t("programsMembers", { count: program.members_count })}</span>
                  </div>
                  <span className="text-xs font-bold text-brand-primary">{t("programsOpen")}</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
