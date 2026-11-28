"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { api } from "@/lib/api";
import type { TrainingDetail } from "@/lib/training";
import { useAuth } from "@/lib/use-auth";

export function TrainingRequirementBanner() {
  const user = useAuth();
  const { t } = useTranslation("training");
  const [items, setItems] = useState<TrainingDetail[]>([]);

  useEffect(() => {
    if (user.role !== "creator") return;
    let cancelled = false;
    api.trainings()
      .then((res) => {
        if (cancelled) return;
        setItems(res.data.filter((item) => item.required && !item.progress?.approved));
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user.role]);

  if (user.role !== "creator" || items.length === 0) return null;
  const name = items.map((item) => item.title).join(", ");

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="m-0 text-sm font-medium text-amber-950">{t("blockedBanner", { name })}</p>
      <Link href={`/training/${items[0].id}`} className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 px-4 text-xs font-bold text-white hover:bg-amber-700">
        {t("goToTraining")}
      </Link>
    </div>
  );
}
