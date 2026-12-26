"use client";

import { FormEvent, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CreateCampaignModal } from "@/components/CreateCampaignModal";
import { Select2Field } from "@/components/Select2Field";
import { api } from "@/lib/api";
import { alertApiError, alertConfirm, alertSuccess, alertWarning } from "@/lib/alerts";
import { useAuth } from "@/lib/use-auth";
import type { Company, CreatorProgram, CreatorProgramChallenge, CreatorProgramCriterion, CreatorProgramLevel, CreatorProgramLevelCategory } from "@/lib/types";

const SOURCES = ["coupon_orders", "coupon_amount", "engagement", "views", "cpm", "manual"] as const;
const DIRECTIONS = ["higher", "lower"] as const;

type CriterionDraft = {
  name: string;
  description: string;
  source: string;
  direction: string;
  target: string;
  weight: string;
  unit: string;
};

function emptyCriterion(): CriterionDraft {
  return {
    name: "",
    description: "",
    source: "manual",
    direction: "higher",
    target: "0",
    weight: "0",
    unit: "",
  };
}

type CategoryDraft = {
  name: string;
  description: string;
  briefing: string;
};

function emptyCategory(): CategoryDraft {
  return { name: "", description: "", briefing: "" };
}

function draftFromCategory(category: CreatorProgramLevelCategory): CategoryDraft {
  return {
    name: category.name,
    description: category.description || "",
    briefing: category.briefing || "",
  };
}

function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`flex flex-col gap-1 ${className ?? ""}`}>
      <span className="text-xs font-bold text-slate-700">{label}</span>
      {children}
      <span className="text-[11px] leading-relaxed font-medium text-slate-500">{hint}</span>
    </div>
  );
}

function draftFromCriterion(criterion: CreatorProgramCriterion): CriterionDraft {
  return {
    name: criterion.name,
    description: criterion.description || "",
    source: criterion.source || "manual",
    direction: criterion.direction || "higher",
    target: String(criterion.target ?? 0),
    weight: String(criterion.weight ?? 0),
    unit: criterion.unit || "",
  };
}

export function CreatorProgramLevelsEditor({
  program,
  onProgram,
}: {
  program: CreatorProgram;
  onProgram: (program: CreatorProgram) => void;
}) {
  const { t } = useTranslation("app");
  const { t: tc } = useTranslation("common");
  const user = useAuth();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [challengeTarget, setChallengeTarget] = useState<{
    level: CreatorProgramLevel;
    category?: CreatorProgramLevelCategory | null;
  } | null>(null);
  const [levelName, setLevelName] = useState("");
  const [levelDescription, setLevelDescription] = useState("");
  const [levelEntry, setLevelEntry] = useState("");
  const [levelDelivery, setLevelDelivery] = useState("");
  const [levelPerk, setLevelPerk] = useState("");
  const [levelScore, setLevelScore] = useState("0");
  const [savingLevel, setSavingLevel] = useState(false);
  const [levelDrafts, setLevelDrafts] = useState<Record<number, Partial<CreatorProgramLevel>>>({});
  const [criterionDrafts, setCriterionDrafts] = useState<Record<number, CriterionDraft>>({});
  const [newCriteria, setNewCriteria] = useState<Record<number, CriterionDraft>>({});
  const [categoryDrafts, setCategoryDrafts] = useState<Record<number, CategoryDraft>>({});
  const [newCategories, setNewCategories] = useState<Record<number, CategoryDraft>>({});
  const [categoryLevelId, setCategoryLevelId] = useState<number | null>(null);
  const categoryLevel = program.levels.find((level) => level.id === categoryLevelId) ?? null;

  const sourceOptions = useMemo(
    () => SOURCES.map((value) => ({ value, label: t(`creatorPrograms.criterionSources.${value}`) })),
    [t],
  );
  const directionOptions = useMemo(
    () => DIRECTIONS.map((value) => ({ value, label: t(`creatorPrograms.criterionDirections.${value}`) })),
    [t],
  );

  function levelValue(level: CreatorProgramLevel, key: keyof CreatorProgramLevel) {
    return levelDrafts[level.id]?.[key] ?? level[key];
  }

  useEffect(() => {
    api.companies().then((res) => setCompanies(res.data)).catch(() => setCompanies([]));
  }, []);

  function criterionValue(criterion: CreatorProgramCriterion) {
    return criterionDrafts[criterion.id] ?? draftFromCriterion(criterion);
  }

  function categoryValue(category: CreatorProgramLevelCategory) {
    return categoryDrafts[category.id] ?? draftFromCategory(category);
  }

  function openChallenge(level: CreatorProgramLevel, category?: CreatorProgramLevelCategory | null) {
    if (program.status !== "published") {
      void alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.challengeNeedsPublish"));
      return;
    }
    setChallengeTarget({ level, category: category ?? null });
  }

  async function onAddLevel(event: FormEvent) {
    event.preventDefault();
    if (!levelName.trim()) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.levelNameRequired"));
      return;
    }
    setSavingLevel(true);
    try {
      const res = await api.createCreatorProgramLevel(program.id, {
        name: levelName.trim(),
        description: levelDescription.trim() || null,
        entry_criterion: levelEntry.trim() || null,
        delivery: levelDelivery.trim() || null,
        perk: levelPerk.trim() || null,
        min_score: Number(levelScore) || 0,
        delivery_mode: "links",
      });
      onProgram(res.data);
      setLevelName("");
      setLevelDescription("");
      setLevelEntry("");
      setLevelDelivery("");
      setLevelPerk("");
      setLevelScore("0");
      await alertSuccess(t("creatorPrograms.levelAdded"));
    } catch (err) {
      await alertApiError(err);
    } finally {
      setSavingLevel(false);
    }
  }

  async function saveLevel(level: CreatorProgramLevel) {
    const draft = levelDrafts[level.id] ?? {};
    const name = String(draft.name ?? level.name).trim();
    if (!name) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.levelNameRequired"));
      return;
    }
    try {
      const res = await api.updateCreatorProgramLevel(program.id, level.id, {
        name,
        description: draft.description ?? level.description,
        entry_criterion: draft.entry_criterion ?? level.entry_criterion,
        delivery: draft.delivery ?? level.delivery,
        perk: draft.perk ?? level.perk,
        min_score: Number(draft.min_score ?? level.min_score) || 0,
      });
      onProgram(res.data);
      setLevelDrafts((current) => {
        const next = { ...current };
        delete next[level.id];
        return next;
      });
      await alertSuccess(t("creatorPrograms.levelSaved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function removeLevel(level: CreatorProgramLevel) {
    const ok = await alertConfirm(t("creatorPrograms.removeLevelTitle"), t("creatorPrograms.removeLevelText"));
    if (!ok) return;
    try {
      const res = await api.deleteCreatorProgramLevel(program.id, level.id);
      onProgram(res.data);
      if (categoryLevelId === level.id) setCategoryLevelId(null);
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function saveCriterion(level: CreatorProgramLevel, criterion: CreatorProgramCriterion) {
    const draft = criterionValue(criterion);
    if (!draft.name.trim()) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.criterionNameRequired"));
      return;
    }
    try {
      const res = await api.updateCreatorProgramCriterion(program.id, criterion.id, {
        level_id: level.id,
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        source: draft.source,
        direction: draft.direction,
        target: Number(draft.target) || 0,
        weight: Number(draft.weight) || 0,
        unit: draft.unit.trim() || null,
      });
      onProgram(res.data);
      setCriterionDrafts((current) => {
        const next = { ...current };
        delete next[criterion.id];
        return next;
      });
      await alertSuccess(t("creatorPrograms.criterionSaved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function addCriterion(level: CreatorProgramLevel) {
    const draft = newCriteria[level.id] ?? emptyCriterion();
    if (!draft.name.trim()) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.criterionNameRequired"));
      return;
    }
    try {
      const res = await api.createCreatorProgramCriterion(program.id, {
        level_id: level.id,
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        source: draft.source,
        direction: draft.direction,
        target: Number(draft.target) || 0,
        weight: Number(draft.weight) || 0,
        unit: draft.unit.trim() || null,
      });
      onProgram(res.data);
      setNewCriteria((current) => ({ ...current, [level.id]: emptyCriterion() }));
      await alertSuccess(t("creatorPrograms.criterionAdded"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function removeCriterion(criterion: CreatorProgramCriterion) {
    const ok = await alertConfirm(t("creatorPrograms.removeCriterionTitle"), t("creatorPrograms.removeCriterionText"));
    if (!ok) return;
    try {
      const res = await api.deleteCreatorProgramCriterion(program.id, criterion.id);
      onProgram(res.data);
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function addCategory(level: CreatorProgramLevel) {
    const draft = newCategories[level.id] ?? emptyCategory();
    if (!draft.name.trim()) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.categoryNameRequired"));
      return;
    }
    try {
      const res = await api.createCreatorProgramLevelCategory(program.id, level.id, {
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        briefing: draft.briefing.trim() || null,
      });
      onProgram(res.data);
      setNewCategories((current) => ({ ...current, [level.id]: emptyCategory() }));
      await alertSuccess(t("creatorPrograms.categoryAdded"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function saveCategory(level: CreatorProgramLevel, category: CreatorProgramLevelCategory) {
    const draft = categoryValue(category);
    if (!draft.name.trim()) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorPrograms.categoryNameRequired"));
      return;
    }
    try {
      const res = await api.updateCreatorProgramLevelCategory(program.id, level.id, category.id, {
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        briefing: draft.briefing.trim() || null,
      });
      onProgram(res.data);
      setCategoryDrafts((current) => {
        const next = { ...current };
        delete next[category.id];
        return next;
      });
      await alertSuccess(t("creatorPrograms.categorySaved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function removeCategory(level: CreatorProgramLevel, category: CreatorProgramLevelCategory) {
    const ok = await alertConfirm(t("creatorPrograms.removeCategoryTitle"), t("creatorPrograms.removeCategoryText"));
    if (!ok) return;
    try {
      const res = await api.deleteCreatorProgramLevelCategory(program.id, level.id, category.id);
      onProgram(res.data);
    } catch (err) {
      await alertApiError(err);
    }
  }

  function ChallengeList({ items }: { items: CreatorProgramChallenge[] }) {
    if (items.length === 0) return null;
    return (
      <ul className="mt-3 flex flex-col gap-2">
        {items.map((challenge) => (
          <li key={challenge.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
            <span className="text-xs font-bold text-slate-800">{challenge.name}</span>
            <Link href={`/campaigns/${challenge.id}`} className="text-xs font-bold text-brand-primary">{t("creatorPrograms.openChallenge")}</Link>
          </li>
        ))}
      </ul>
    );
  }

  function CriterionFields({
    draft,
    onChange,
  }: {
    draft: CriterionDraft;
    onChange: (next: CriterionDraft) => void;
  }) {
    return (
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t("creatorPrograms.criterionNamePh")} hint={t("creatorPrograms.criterionNameHint")}>
          <input value={draft.name} onChange={(event) => onChange({ ...draft, name: event.target.value })} placeholder={t("creatorPrograms.criterionNamePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
        </Field>
        <Field label={t("creatorPrograms.criterionUnitPh")} hint={t("creatorPrograms.criterionUnitHint")}>
          <input value={draft.unit} onChange={(event) => onChange({ ...draft, unit: event.target.value })} placeholder={t("creatorPrograms.criterionUnitPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
        </Field>
        <Field label={t("creatorPrograms.criterionDescriptionPh")} hint={t("creatorPrograms.criterionDescriptionHint")} className="md:col-span-2">
          <textarea value={draft.description} onChange={(event) => onChange({ ...draft, description: event.target.value })} placeholder={t("creatorPrograms.criterionDescriptionPh")} className="min-h-20 rounded-xl border border-slate-200 px-4 py-3 text-sm" />
        </Field>
        <Field label={t("creatorPrograms.criterionSourcePh")} hint={t("creatorPrograms.criterionSourceHint")}>
          <Select2Field theme="light" placeholder={t("creatorPrograms.criterionSourcePh")} value={draft.source} options={sourceOptions} onChange={(source) => onChange({ ...draft, source })} />
        </Field>
        <Field label={t("creatorPrograms.criterionDirectionPh")} hint={t("creatorPrograms.criterionDirectionHint")}>
          <Select2Field theme="light" placeholder={t("creatorPrograms.criterionDirectionPh")} value={draft.direction} options={directionOptions} onChange={(direction) => onChange({ ...draft, direction })} />
        </Field>
        <Field label={t("creatorPrograms.criterionTargetPh")} hint={t("creatorPrograms.criterionTargetHint")}>
          <input type="number" min={0} value={draft.target} onChange={(event) => onChange({ ...draft, target: event.target.value })} placeholder={t("creatorPrograms.criterionTargetPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
        </Field>
        <Field label={t("creatorPrograms.criterionWeightPh")} hint={t("creatorPrograms.criterionWeightHint")}>
          <input type="number" min={0} max={100} value={draft.weight} onChange={(event) => onChange({ ...draft, weight: event.target.value })} placeholder={t("creatorPrograms.criterionWeightPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
        </Field>
      </div>
    );
  }

  const categoryLevelCategories = categoryLevel?.categories ?? [];
  const newCategoryDraft = categoryLevel ? (newCategories[categoryLevel.id] ?? emptyCategory()) : emptyCategory();

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      {categoryLevel ? (
        <div>
          <button type="button" className="text-xs font-bold text-slate-500 hover:text-brand-primary" onClick={() => setCategoryLevelId(null)}>
            {t("creatorPrograms.backToLevels")}
          </button>
          <h2 className="mt-2 text-lg font-black text-slate-950">{t("creatorPrograms.levelCategoriesConfigTitle", { level: categoryLevel.name })}</h2>
          <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.levelCategoriesHint")}</p>
          <div className="mt-4 rounded-2xl bg-slate-50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-slate-950">{t("creatorPrograms.levelChallengesTitle")}</h3>
                <p className="mt-1 text-xs text-slate-500">{t("creatorPrograms.levelCategoriesChallengeHint")}</p>
              </div>
              <button type="button" className="rounded-xl bg-brand-primary px-3 py-2 text-xs font-bold text-white hover:bg-indigo-600" onClick={() => openChallenge(categoryLevel)}>{t("creatorPrograms.launchLevelChallenge")}</button>
            </div>
            <ChallengeList items={categoryLevel.challenges ?? []} />
          </div>
          {categoryLevelCategories.length === 0 ? <p className="mt-4 text-sm text-slate-500">{t("creatorPrograms.emptyLevelCategories")}</p> : null}
          <div className="mt-4 flex flex-col gap-3">
            {categoryLevelCategories.map((category) => {
              const draft = categoryValue(category);
              return (
                <div key={category.id} className="rounded-2xl border border-slate-200 p-4">
                  <div className="grid gap-3">
                    <Field label={t("creatorPrograms.categoryNamePh")} hint={t("creatorPrograms.categoryNameHint")}>
                      <input value={draft.name} onChange={(event) => setCategoryDrafts((current) => ({ ...current, [category.id]: { ...draft, name: event.target.value } }))} placeholder={t("creatorPrograms.categoryNamePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
                    </Field>
                    <Field label={t("creatorPrograms.categoryDescriptionPh")} hint={t("creatorPrograms.categoryDescriptionHint")}>
                      <input value={draft.description} onChange={(event) => setCategoryDrafts((current) => ({ ...current, [category.id]: { ...draft, description: event.target.value } }))} placeholder={t("creatorPrograms.categoryDescriptionPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
                    </Field>
                    <Field label={t("creatorPrograms.categoryBriefingPh")} hint={t("creatorPrograms.categoryBriefingHint")}>
                      <textarea value={draft.briefing} onChange={(event) => setCategoryDrafts((current) => ({ ...current, [category.id]: { ...draft, briefing: event.target.value } }))} placeholder={t("creatorPrograms.categoryBriefingPh")} className="min-h-24 rounded-xl border border-slate-200 px-4 py-3 text-sm" />
                    </Field>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className="rounded-xl bg-brand-primary px-3 py-2 text-xs font-bold text-white hover:bg-indigo-600" onClick={() => void saveCategory(categoryLevel, category)}>{t("creatorPrograms.saveCategory")}</button>
                    <button type="button" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-brand-primary hover:text-brand-primary" onClick={() => openChallenge(categoryLevel, category)}>{t("creatorPrograms.launchCategoryChallenge")}</button>
                    <button type="button" className="text-xs font-bold text-rose-700" onClick={() => void removeCategory(categoryLevel, category)}>{t("creatorPrograms.removeCategory")}</button>
                  </div>
                  {(category.challenges ?? []).length > 0 ? (
                    <div className="mt-3">
                      <p className="text-xs font-bold text-slate-600">{t("creatorPrograms.categoryChallengesTitle")}</p>
                      <ChallengeList items={category.challenges ?? []} />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
          <div className="mt-4 rounded-2xl border border-dashed border-slate-200 p-4">
            <p className="text-sm font-black text-slate-950">{t("creatorPrograms.addCategory")}</p>
            <div className="mt-3 grid gap-3">
              <Field label={t("creatorPrograms.categoryNamePh")} hint={t("creatorPrograms.categoryNameHint")}>
                <input value={newCategoryDraft.name} onChange={(event) => setNewCategories((current) => ({ ...current, [categoryLevel.id]: { ...newCategoryDraft, name: event.target.value } }))} placeholder={t("creatorPrograms.categoryNamePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
              </Field>
              <Field label={t("creatorPrograms.categoryDescriptionPh")} hint={t("creatorPrograms.categoryDescriptionHint")}>
                <input value={newCategoryDraft.description} onChange={(event) => setNewCategories((current) => ({ ...current, [categoryLevel.id]: { ...newCategoryDraft, description: event.target.value } }))} placeholder={t("creatorPrograms.categoryDescriptionPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
              </Field>
              <Field label={t("creatorPrograms.categoryBriefingPh")} hint={t("creatorPrograms.categoryBriefingHint")}>
                <textarea value={newCategoryDraft.briefing} onChange={(event) => setNewCategories((current) => ({ ...current, [categoryLevel.id]: { ...newCategoryDraft, briefing: event.target.value } }))} placeholder={t("creatorPrograms.categoryBriefingPh")} className="min-h-24 rounded-xl border border-slate-200 px-4 py-3 text-sm" />
              </Field>
            </div>
            <button type="button" className="mt-3 inline-flex items-center gap-1 rounded-xl bg-brand-primary px-3 py-2 text-xs font-bold text-white hover:bg-indigo-600" onClick={() => void addCategory(categoryLevel)}>
              <Plus size={14} /> {t("creatorPrograms.addCategory")}
            </button>
          </div>
        </div>
      ) : (
        <>
      <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.levelsTitle")}</h2>
      <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.levelsHint")}</p>

      {program.levels.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-slate-200 p-5 text-sm text-slate-500">{t("creatorPrograms.emptyLevels")}</p>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          {program.levels.map((level) => {
            const criteria = level.criteria ?? [];
            const categories = level.categories ?? [];
            const newDraft = newCriteria[level.id] ?? emptyCriterion();
            return (
              <article key={level.id} className="rounded-2xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">{t("creatorPrograms.level", { position: level.position })}</p>
                    <h3 className="text-base font-black text-slate-950">{level.name}</h3>
                  </div>
                  <button type="button" className="text-xs font-bold text-rose-700" onClick={() => void removeLevel(level)}>{t("creatorPrograms.removeLevel")}</button>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <Field label={t("creatorPrograms.levelNamePh")} hint={t("creatorPrograms.levelNameHint")}>
                    <input value={String(levelValue(level, "name") ?? "")} onChange={(event) => setLevelDrafts((current) => ({ ...current, [level.id]: { ...current[level.id], name: event.target.value } }))} placeholder={t("creatorPrograms.levelNamePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
                  </Field>
                  <Field label={t("creatorPrograms.minScorePh")} hint={t("creatorPrograms.minScoreHint")}>
                    <input type="number" min={0} max={120} value={String(levelValue(level, "min_score") ?? 0)} onChange={(event) => setLevelDrafts((current) => ({ ...current, [level.id]: { ...current[level.id], min_score: Number(event.target.value) } }))} placeholder={t("creatorPrograms.minScorePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
                  </Field>
                  <Field label={t("creatorPrograms.levelDescriptionPh")} hint={t("creatorPrograms.levelDescriptionHint")} className="md:col-span-2">
                    <textarea value={String(levelValue(level, "description") ?? "")} onChange={(event) => setLevelDrafts((current) => ({ ...current, [level.id]: { ...current[level.id], description: event.target.value } }))} placeholder={t("creatorPrograms.levelDescriptionPh")} className="min-h-20 rounded-xl border border-slate-200 px-4 py-3 text-sm" />
                  </Field>
                  <Field label={t("creatorPrograms.entryPh")} hint={t("creatorPrograms.entryHint")}>
                    <input value={String(levelValue(level, "entry_criterion") ?? "")} onChange={(event) => setLevelDrafts((current) => ({ ...current, [level.id]: { ...current[level.id], entry_criterion: event.target.value } }))} placeholder={t("creatorPrograms.entryPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
                  </Field>
                  <Field label={t("creatorPrograms.deliveryPh")} hint={t("creatorPrograms.deliveryHint")}>
                    <input value={String(levelValue(level, "delivery") ?? "")} onChange={(event) => setLevelDrafts((current) => ({ ...current, [level.id]: { ...current[level.id], delivery: event.target.value } }))} placeholder={t("creatorPrograms.deliveryPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
                  </Field>
                  <Field label={t("creatorPrograms.perkPh")} hint={t("creatorPrograms.perkHint")} className="md:col-span-2">
                    <input value={String(levelValue(level, "perk") ?? "")} onChange={(event) => setLevelDrafts((current) => ({ ...current, [level.id]: { ...current[level.id], perk: event.target.value } }))} placeholder={t("creatorPrograms.perkPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
                  </Field>
                </div>
                <button type="button" className="mt-3 h-10 rounded-xl bg-brand-primary px-4 text-xs font-bold text-white hover:bg-indigo-600" onClick={() => void saveLevel(level)}>{t("creatorPrograms.saveLevel")}</button>

                <div className="mt-5 rounded-2xl bg-slate-50 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-black text-slate-950">{t("creatorPrograms.levelCategoriesTitle")}</h4>
                      <p className="mt-1 text-xs text-slate-500">{t("creatorPrograms.levelCategoriesSummaryHint")}</p>
                    </div>
                    <button type="button" className="rounded-xl bg-brand-primary px-3 py-2 text-xs font-bold text-white hover:bg-indigo-600" onClick={() => setCategoryLevelId(level.id)}>
                      {t("creatorPrograms.configureCategories")}
                    </button>
                  </div>
                  <p className="mt-3 text-xs font-bold text-slate-600">{t("creatorPrograms.adminDash.categoriesCount", { count: categories.length })}</p>
                  {categories.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-500">{t("creatorPrograms.emptyLevelCategories")}</p>
                  ) : (
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {categories.map((category) => (
                        <li key={category.id} className="rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-700">{category.name}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="mt-5 rounded-2xl bg-slate-50 p-4">
                  <h4 className="text-sm font-black text-slate-950">{t("creatorPrograms.levelCriteriaTitle")}</h4>
                  <p className="mt-1 text-xs text-slate-500">{t("creatorPrograms.levelCriteriaHint")}</p>
                  {criteria.length === 0 ? <p className="mt-3 text-xs text-slate-500">{t("creatorPrograms.emptyLevelCriteria")}</p> : null}
                  <div className="mt-3 flex flex-col gap-3">
                    {criteria.map((criterion) => {
                      const draft = criterionValue(criterion);
                      return (
                        <div key={criterion.id} className="rounded-xl border border-slate-200 bg-white p-3">
                          <CriterionFields draft={draft} onChange={(next) => setCriterionDrafts((current) => ({ ...current, [criterion.id]: next }))} />
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button type="button" className="rounded-xl bg-brand-primary px-3 py-2 text-xs font-bold text-white hover:bg-indigo-600" onClick={() => void saveCriterion(level, criterion)}>{t("creatorPrograms.saveCriterion")}</button>
                            <button type="button" className="text-xs font-bold text-rose-700" onClick={() => void removeCriterion(criterion)}>{t("creatorPrograms.removeCriterion")}</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-white p-3">
                    <p className="text-xs font-bold text-slate-600">{t("creatorPrograms.addCriterion")}</p>
                    <div className="mt-3">
                      <CriterionFields draft={newDraft} onChange={(next) => setNewCriteria((current) => ({ ...current, [level.id]: next }))} />
                    </div>
                    <button type="button" className="mt-3 inline-flex items-center gap-1 rounded-xl bg-brand-primary px-3 py-2 text-xs font-bold text-white hover:bg-indigo-600" onClick={() => void addCriterion(level)}>
                      <Plus size={14} /> {t("creatorPrograms.addCriterion")}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <form noValidate onSubmit={(event) => void onAddLevel(event)} className="mt-5 grid gap-3 rounded-2xl border border-dashed border-slate-200 p-4">
        <p className="text-sm font-black text-slate-950">{t("creatorPrograms.addLevel")}</p>
        <p className="text-xs text-slate-500">{t("creatorPrograms.addLevelHint")}</p>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label={t("creatorPrograms.levelNamePh")} hint={t("creatorPrograms.levelNameHint")}>
            <input value={levelName} onChange={(event) => setLevelName(event.target.value)} placeholder={t("creatorPrograms.levelNamePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
          </Field>
          <Field label={t("creatorPrograms.minScorePh")} hint={t("creatorPrograms.minScoreHint")}>
            <input type="number" min={0} max={120} value={levelScore} onChange={(event) => setLevelScore(event.target.value)} placeholder={t("creatorPrograms.minScorePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
          </Field>
          <Field label={t("creatorPrograms.levelDescriptionPh")} hint={t("creatorPrograms.levelDescriptionHint")} className="md:col-span-2">
            <textarea value={levelDescription} onChange={(event) => setLevelDescription(event.target.value)} placeholder={t("creatorPrograms.levelDescriptionPh")} className="min-h-20 rounded-xl border border-slate-200 px-4 py-3 text-sm" />
          </Field>
          <Field label={t("creatorPrograms.entryPh")} hint={t("creatorPrograms.entryHint")}>
            <input value={levelEntry} onChange={(event) => setLevelEntry(event.target.value)} placeholder={t("creatorPrograms.entryPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
          </Field>
          <Field label={t("creatorPrograms.deliveryPh")} hint={t("creatorPrograms.deliveryHint")}>
            <input value={levelDelivery} onChange={(event) => setLevelDelivery(event.target.value)} placeholder={t("creatorPrograms.deliveryPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
          </Field>
          <Field label={t("creatorPrograms.perkPh")} hint={t("creatorPrograms.perkHint")} className="md:col-span-2">
            <input value={levelPerk} onChange={(event) => setLevelPerk(event.target.value)} placeholder={t("creatorPrograms.perkPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
          </Field>
        </div>
        <button type="submit" disabled={savingLevel} className="inline-flex h-11 w-fit items-center gap-2 rounded-xl bg-brand-primary px-4 text-sm font-bold text-white disabled:opacity-60">
          <Plus size={16} /> {t("creatorPrograms.addLevel")}
        </button>
      </form>
        </>
      )}

      <CreateCampaignModal
        open={Boolean(challengeTarget)}
        onClose={() => setChallengeTarget(null)}
        isAdmin={user.role === "admin"}
        companies={companies}
        defaultCompanyId={program.company_id}
        programChallenge={challengeTarget ? {
          programId: program.id,
          levelId: challengeTarget.level.id,
          levelName: challengeTarget.level.name,
          companyId: program.company_id,
          categoryId: challengeTarget.category?.id ?? null,
          categoryName: challengeTarget.category?.name ?? null,
          briefing: challengeTarget.category?.briefing ?? null,
        } : null}
        onCreated={() => {
          setChallengeTarget(null);
          api.creatorProgram(program.id).then((res) => onProgram(res.data)).catch((err) => void alertApiError(err));
        }}
      />
    </section>
  );
}
