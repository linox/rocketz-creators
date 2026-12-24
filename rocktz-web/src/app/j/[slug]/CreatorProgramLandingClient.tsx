"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslation } from "react-i18next";
import { CreatorProgramPublicLanding } from "@/components/CreatorProgramPublicLanding";
import { api } from "@/lib/api";
import { pathSegment } from "@/lib/route-id";
import type { CreatorProgramLanding } from "@/lib/types";
import { ApiError } from "@/lib/laravel";

export function CreatorProgramLandingClient() {
  const pathname = usePathname();
  const slug = pathSegment(pathname, "j") ?? (typeof window === "undefined" ? null : pathSegment(window.location.pathname, "j"));
  const { t } = useTranslation("app");
  const [page, setPage] = useState<CreatorProgramLanding | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!slug) return;
    api.publicCreatorProgramLanding(slug)
      .then((res) => setPage(res.data))
      .catch((err) => {
        setError(err instanceof ApiError && err.status === 404 ? t("creatorPrograms.landingUnavailable") : t("creatorPrograms.loadError"));
      });
  }, [slug, t]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F5FF] px-6 text-center">
        <p className="text-lg font-black text-slate-950">{error}</p>
      </div>
    );
  }

  if (!page) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F5FF] text-sm text-slate-500">
        {t("creatorPrograms.loading")}
      </div>
    );
  }

  return <CreatorProgramPublicLanding page={page} preview={Boolean(page.preview)} />;
}
