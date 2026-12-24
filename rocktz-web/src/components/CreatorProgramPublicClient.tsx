"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import { CreatorProgramBoard } from "@/components/CreatorProgramBoard";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/laravel";
import { pathSegment } from "@/lib/route-id";
import type { CreatorProgram } from "@/lib/types";

export function CreatorProgramPublicClient() {
  const pathname = usePathname();
  const slug = pathSegment(pathname, "p") ?? (typeof window === "undefined" ? null : pathSegment(window.location.pathname, "p"));
  const { t } = useTranslation("app");
  const [program, setProgram] = useState<CreatorProgram | null>(null);
  const [error, setError] = useState("");

  function loadProgram() {
    if (!slug) return;
    api.publicCreatorProgram(slug)
      .then((res) => setProgram(res.data))
      .catch((err) => {
        setError(err instanceof ApiError && err.status === 404 ? t("creatorPrograms.unavailable") : t("creatorPrograms.loadError"));
      });
  }

  useEffect(() => {
    loadProgram();
  }, [slug, t]);

  useEffect(() => {
    if (!program) return;
    document.title = `${program.name} · Creatorz`;
  }, [program]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F5FF] px-6 text-center">
        <p className="text-lg font-black text-slate-950">{error}</p>
      </div>
    );
  }

  if (!program) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F5FF] text-sm text-slate-500">
        {t("creatorPrograms.loading")}
      </div>
    );
  }

  const primary = program.primary_color || "#8A3FFC";
  const button = program.button_color || primary;

  return (
    <div className="min-h-screen font-sans" style={{ backgroundColor: program.background_color || "#F8F5FF" }}>
      {program.preview ? (
        <div className="bg-amber-100 px-4 py-2 text-center text-xs font-bold text-amber-950">{t("creatorPrograms.previewBanner")}</div>
      ) : null}
      <header className="sticky top-0 z-20 border-b border-black/5 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {program.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={program.logo_url} alt={program.name} className="h-10 w-10 rounded-xl object-cover" />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-black text-white" style={{ backgroundColor: primary }}>
                {program.name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <span className="truncate text-sm font-black text-slate-950">{program.name}</span>
          </div>
          <LanguageSwitcher theme="light" />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
        <section className="overflow-hidden rounded-3xl text-white shadow-lg" style={{ background: `linear-gradient(135deg, ${primary} 0%, ${button} 100%)` }}>
          {program.banner_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={program.banner_url} alt="" className="h-36 w-full object-cover opacity-80 sm:h-48" />
          ) : null}
          <div className="px-6 py-8 sm:px-10">
            <p className="text-xs font-bold tracking-[0.2em] uppercase text-white/80">{program.company?.name}</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-5xl">{program.name}</h1>
            {program.subtitle ? <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/90 sm:text-base">{program.subtitle}</p> : null}
            {program.description ? <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/80">{program.description}</p> : null}
          </div>
        </section>
        <CreatorProgramBoard
          program={program}
          highlightCreatorId={program.viewer?.creator_id}
          canSubmitContent={Boolean(program.viewer?.creator_id)}
          onRefresh={loadProgram}
        />
        <Link href="/creator-programs" className="text-sm font-bold text-slate-500">{t("creatorPrograms.back")}</Link>
      </main>
    </div>
  );
}
