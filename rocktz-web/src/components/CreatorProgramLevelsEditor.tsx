"use client";

import { FormEvent, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Select2Field } from "@/components/Select2Field";
import { api } from "@/lib/api";
import { alertApiError, alertConfirm, alertSuccess, alertWarning } from "@/lib/alerts";
import type { CreatorProgram, CreatorProgramCriterion, CreatorProgramLevel } from "@/lib/types";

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

  function criterionValue(criterion: CreatorProgramCriterion) {
    return criterionDrafts[criterion.id] ?? draftFromCriterion(criterion);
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

  function CriterionFields({
    draft,
    onChange,
  }: {
    draft: CriterionDraft;
    onChange: (next: CriterionDraft) => void;
  }) {
    return (
      <div className="grid gap-3 md:grid-cols-2">
        <input value={draft.name} onChange={(event) => onChange({ ...draft, name: event.target.value })} placeholder={t("creatorPrograms.criterionNamePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
        <input value={draft.unit} onChange={(event) => onChange({ ...draft, unit: event.target.value })} placeholder={t("creatorPrograms.criterionUnitPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
        <textarea value={draft.description} onChange={(event) => onChange({ ...draft, description: event.target.value })} placeholder={t("creatorPrograms.criterionDescriptionPh")} className="min-h-20 rounded-xl border border-slate-200 px-4 py-3 text-sm md:col-span-2" />
        <Select2Field theme="light" placeholder={t("creatorPrograms.criterionSourcePh")} value={draft.source} options={sourceOptions} onChange={(source) => onChange({ ...draft, source })} />
        <Select2Field theme="light" placeholder={t("creatorPrograms.criterionDirectionPh")} value={draft.direction} options={directionOptions} onChange={(direction) => onChange({ ...draft, direction })} />
        <input type="number" min={0} value={draft.target} onChange={(event) => onChange({ ...draft, target: event.target.value })} placeholder={t("creatorPrograms.criterionTargetPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
        <input type="number" min={0} max={100} value={draft.weight} onChange={(event) => onChange({ ...draft, weight: event.target.value })} placeholder={t("creatorPrograms.criterionWeightPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-black text-slate-950">{t("creatorPrograms.levelsTitle")}</h2>
      <p className="mt-1 text-sm text-slate-500">{t("creatorPrograms.levelsHint")}</p>

      {program.levels.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-slate-200 p-5 text-sm text-slate-500">{t("creatorPrograms.emptyLevels")}</p>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          {program.levels.map((level) => {
            const criteria = level.criteria ?? [];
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
                  <input value={String(levelValue(level, "name") ?? "")} onChange={(event) => setLevelDrafts((current) => ({ ...current, [level.id]: { ...current[level.id], name: event.target.value } }))} placeholder={t("creatorPrograms.levelNamePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
                  <input type="number" min={0} max={120} value={String(levelValue(level, "min_score") ?? 0)} onChange={(event) => setLevelDrafts((current) => ({ ...current, [level.id]: { ...current[level.id], min_score: Number(event.target.value) } }))} placeholder={t("creatorPrograms.minScorePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
                  <textarea value={String(levelValue(level, "description") ?? "")} onChange={(event) => setLevelDrafts((current) => ({ ...current, [level.id]: { ...current[level.id], description: event.target.value } }))} placeholder={t("creatorPrograms.levelDescriptionPh")} className="min-h-20 rounded-xl border border-slate-200 px-4 py-3 text-sm md:col-span-2" />
                  <input value={String(levelValue(level, "entry_criterion") ?? "")} onChange={(event) => setLevelDrafts((current) => ({ ...current, [level.id]: { ...current[level.id], entry_criterion: event.target.value } }))} placeholder={t("creatorPrograms.entryPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
                  <input value={String(levelValue(level, "delivery") ?? "")} onChange={(event) => setLevelDrafts((current) => ({ ...current, [level.id]: { ...current[level.id], delivery: event.target.value } }))} placeholder={t("creatorPrograms.deliveryPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
                  <input value={String(levelValue(level, "perk") ?? "")} onChange={(event) => setLevelDrafts((current) => ({ ...current, [level.id]: { ...current[level.id], perk: event.target.value } }))} placeholder={t("creatorPrograms.perkPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm md:col-span-2" />
                </div>
                <button type="button" className="mt-3 h-10 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white" onClick={() => void saveLevel(level)}>{t("creatorPrograms.saveLevel")}</button>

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
                            <button type="button" className="rounded-lg bg-brand-primary px-3 py-2 text-xs font-bold text-white" onClick={() => void saveCriterion(level, criterion)}>{t("creatorPrograms.saveCriterion")}</button>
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
                    <button type="button" className="mt-3 inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white" onClick={() => void addCriterion(level)}>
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
          <input value={levelName} onChange={(event) => setLevelName(event.target.value)} placeholder={t("creatorPrograms.levelNamePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
          <input type="number" min={0} max={120} value={levelScore} onChange={(event) => setLevelScore(event.target.value)} placeholder={t("creatorPrograms.minScorePh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
          <textarea value={levelDescription} onChange={(event) => setLevelDescription(event.target.value)} placeholder={t("creatorPrograms.levelDescriptionPh")} className="min-h-20 rounded-xl border border-slate-200 px-4 py-3 text-sm md:col-span-2" />
          <input value={levelEntry} onChange={(event) => setLevelEntry(event.target.value)} placeholder={t("creatorPrograms.entryPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
          <input value={levelDelivery} onChange={(event) => setLevelDelivery(event.target.value)} placeholder={t("creatorPrograms.deliveryPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm" />
          <input value={levelPerk} onChange={(event) => setLevelPerk(event.target.value)} placeholder={t("creatorPrograms.perkPh")} className="h-11 rounded-xl border border-slate-200 px-4 text-sm md:col-span-2" />
        </div>
        <button type="submit" disabled={savingLevel} className="inline-flex h-11 w-fit items-center gap-2 rounded-xl bg-brand-primary px-4 text-sm font-bold text-white disabled:opacity-60">
          <Plus size={16} /> {t("creatorPrograms.addLevel")}
        </button>
      </form>
    </section>
  );
}
