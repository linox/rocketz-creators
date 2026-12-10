"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, Plus, Search, Trash2, Trophy, UsersRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CreateCampaignModal } from "@/components/CreateCampaignModal";
import { Select2Field } from "@/components/Select2Field";
import { UserAvatar } from "@/components/UserAvatar";
import { api } from "@/lib/api";
import { companyProgramPath } from "@/lib/landing-origin";
import { alertApiError, alertConfirm, alertSuccess, alertWarning } from "@/lib/alerts";
import { matchesNetworkRange, NETWORK_TIER_BOUNDS, networkSize } from "@/lib/network-size";
import { usePrivacy } from "@/lib/privacy";
import { useAuth } from "@/lib/use-auth";
import type { Company, Creator, CreatorGroup, CreatorGroupMember, LevelProgram } from "@/lib/types";

const FILTER_TRIGGER =
  "h-[42px] rounded-lg border-[#E2E8F0] bg-white px-4 text-xs font-bold tracking-wide text-[#64748B] uppercase";

type BenefitDraft = { id?: number; title: string; description: string };
type CriterionDraft = { id?: number; name: string; maxScore: string };
type QualityDraft = { id?: number; key: string | null; name: string; maxScore: string; points: string };

const QUALITY_KEYS = new Set(["video_quality", "creativity", "camera", "equipment"]);

export function CompanyCreatorGroupsPanel({
  companyId,
  onCountChange,
}: {
  companyId: number;
  onCountChange?: (count: number) => void;
}) {
  const { t } = useTranslation("app");
  const { t: tc } = useTranslation("common");
  const { formatNumber } = usePrivacy();
  const user = useAuth();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [groups, setGroups] = useState<CreatorGroup[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [pool, setPool] = useState<Creator[]>([]);
  const [search, setSearch] = useState("");
  const [networkFilter, setNetworkFilter] = useState("all");
  const [creating, setCreating] = useState(false);
  const [programPath, setProgramPath] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [draftName, setDraftName] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [draftBenefits, setDraftBenefits] = useState<BenefitDraft[]>([]);
  const [draftCriteria, setDraftCriteria] = useState<CriterionDraft[]>([]);
  const [draftPoints, setDraftPoints] = useState("0");
  const [pointsPerLike, setPointsPerLike] = useState("1");
  const [pointsPerComment, setPointsPerComment] = useState("2");
  const [pointsPerShare, setPointsPerShare] = useState("1");
  const [pointsPerView, setPointsPerView] = useState("0");
  const [pointsPerEngagement, setPointsPerEngagement] = useState("1");
  const [qualities, setQualities] = useState<QualityDraft[]>([]);
  const [qualitiesReady, setQualitiesReady] = useState(false);
  const [evalQualities, setEvalQualities] = useState<Record<number, string>>({});
  const [programBusy, setProgramBusy] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [openEvalId, setOpenEvalId] = useState<number | null>(null);
  const [evalNote, setEvalNote] = useState("");
  const [evalScores, setEvalScores] = useState<Record<number, string>>({});
  const [challengeOpen, setChallengeOpen] = useState(false);

  const levels = useMemo(
    () => [...groups].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)),
    [groups],
  );
  const selected = levels.find((group) => group.id === selectedId) ?? null;
  const selectedIndex = levels.findIndex((group) => group.id === selected?.id);
  const memberIds = useMemo(() => new Set((selected?.creators ?? []).map((creator) => creator.id)), [selected]);

  const networkOptions = useMemo(() => [
    { value: "all", label: t("creators.allNetworkSizes") },
    { value: "nano", label: t("creators.networkNano") },
    { value: "micro", label: t("creators.networkMicro") },
    { value: "mid", label: t("creators.networkMid") },
    { value: "macro", label: t("creators.networkMacro") },
    { value: "mega", label: t("creators.networkMega") },
  ], [t]);

  function applyDrafts(group: CreatorGroup) {
    setDraftName(group.name);
    setDraftDescription(group.description || "");
    setDraftBenefits((group.benefits ?? []).map((benefit) => ({
      id: benefit.id,
      title: benefit.title,
      description: benefit.description || "",
    })));
    setDraftCriteria((group.criteria ?? []).map((criterion) => ({
      id: criterion.id,
      name: criterion.name,
      maxScore: String(criterion.max_score),
    })));
    setDraftPoints(String(group.points_required ?? 0));
  }

  function applyProgram(program: LevelProgram | null | undefined) {
    if (!program) return;
    setPointsPerLike(String(program.points_per_like));
    setPointsPerComment(String(program.points_per_comment));
    setPointsPerShare(String(program.points_per_share));
    setPointsPerView(String(program.points_per_view));
    setPointsPerEngagement(String(program.points_per_engagement));
    setQualities((program.qualities ?? []).map((quality) => ({
      id: quality.id,
      key: quality.key,
      name: quality.name,
      maxScore: String(quality.max_score),
      points: String(quality.points),
    })));
    setQualitiesReady(true);
  }

  function qualityLabel(row: { key: string | null; name: string }) {
    if (row.key && QUALITY_KEYS.has(row.key)) return t(`creatorGroups.qualities.${row.key}`);
    return row.name;
  }

  function rememberGroups(rows: CreatorGroup[], program?: LevelProgram | null) {
    const scoped = rows.filter((group) => group.company_id === companyId);
    setGroups(scoped);
    applyProgram(program);
    onCountChange?.(scoped.length);
    setSelectedId((current) => (current && scoped.some((group) => group.id === current) ? current : scoped[0]?.id ?? null));
    return scoped;
  }

  async function loadGroups() {
    const res = await api.creatorGroups(`?company_id=${companyId}`);
    return rememberGroups(res.data, res.program);
  }

  useEffect(() => {
    let cancelled = false;
    api.creatorGroups(`?company_id=${companyId}`)
      .then((res) => {
        if (cancelled) return;
        const rows = res.data.filter((group) => group.company_id === companyId);
        setGroups(rows);
        applyProgram(res.program);
        onCountChange?.(rows.length);
        setSelectedId((current) => (current && rows.some((group) => group.id === current) ? current : rows[0]?.id ?? null));
      })
      .catch((err) => {
        if (!cancelled) void alertApiError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  useEffect(() => {
    let cancelled = false;
    api.companyLandings(companyId)
      .then((res) => {
        if (cancelled) return;
        const page = res.data.find((row) => row.status === "published" && row.slug) ?? res.data.find((row) => row.slug);
        setProgramPath(page?.slug ? companyProgramPath(page.slug) : null);
      })
      .catch(() => {
        if (!cancelled) setProgramPath(null);
      });
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  useEffect(() => {
    if (!selected || selected.company_id !== companyId) {
      setPool([]);
      setDraftName("");
      setDraftDescription("");
      setDraftBenefits([]);
      setDraftCriteria([]);
      setDraftPoints("0");
      setOpenEvalId(null);
      return;
    }
    applyDrafts(selected);
    setOpenEvalId(null);
    let cancelled = false;
    api.creators(`?company_id=${companyId}`)
      .then((res) => {
        if (!cancelled) setPool(res.data);
      })
      .catch(() => {
        if (!cancelled) setPool([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selected?.id, selected?.company_id, companyId]);

  const visiblePool = useMemo(() => {
    const term = search.trim().toLowerCase();
    const bounds = networkFilter !== "all" ? NETWORK_TIER_BOUNDS[networkFilter as keyof typeof NETWORK_TIER_BOUNDS] : null;
    return pool.filter((creator) => {
      const size = networkSize(creator.metrics);
      const matchesNetwork = !bounds || matchesNetworkRange(size, bounds.min, bounds.max);
      const matchesSearch = !term || (creator.artistic_name || "").toLowerCase().includes(term) || (creator.full_name || "").toLowerCase().includes(term);
      return matchesNetwork && matchesSearch;
    });
  }, [pool, search, networkFilter]);

  function levelNameOf(creatorId: number): string | null {
    for (const group of levels) {
      if (group.id === selected?.id) continue;
      if ((group.creators ?? []).some((creator) => creator.id === creatorId)) return group.name;
    }
    return null;
  }

  async function createGroup(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorGroups.nameRequired"));
      return;
    }
    try {
      const res = await api.createCreatorGroup({
        name: name.trim(),
        description: description.trim() || null,
        company_id: companyId,
      });
      setCreating(false);
      setName("");
      setDescription("");
      await loadGroups();
      setSelectedId(res.data.id);
      await alertSuccess(t("creatorGroups.created"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function saveGroup(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    if (!draftName.trim()) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorGroups.nameRequired"));
      return;
    }
    if (draftBenefits.some((row) => !row.title.trim())) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorGroups.benefitRequired"));
      return;
    }
    if (draftCriteria.some((row) => !row.name.trim())) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorGroups.criterionRequired"));
      return;
    }
    const pointsRequired = wholeNumber(draftPoints, 100000000);
    if (pointsRequired === null) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorGroups.pointsRequiredInvalid"));
      return;
    }
    try {
      const res = await api.updateCreatorGroup(selected.id, {
        name: draftName.trim(),
        description: draftDescription.trim() || null,
        points_required: pointsRequired,
        benefits: draftBenefits.map((row) => ({
          id: row.id,
          title: row.title.trim(),
          description: row.description.trim() || null,
        })),
        criteria: draftCriteria.map((row) => ({
          id: row.id,
          name: row.name.trim(),
          max_score: Math.min(10, Math.max(1, Number(row.maxScore) || 5)),
        })),
      });
      applyDrafts(res.data);
      await loadGroups();
      await alertSuccess(t("creatorGroups.saved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  function programPayload(): LevelProgram | null {
    const pointsPerLikeValue = wholeNumber(pointsPerLike, 1000);
    const pointsPerCommentValue = wholeNumber(pointsPerComment, 1000);
    const pointsPerShareValue = wholeNumber(pointsPerShare, 1000);
    const pointsPerViewValue = wholeNumber(pointsPerView, 1000);
    const pointsPerEngagementValue = wholeNumber(pointsPerEngagement, 1000);
    if (
      pointsPerLikeValue === null
      || pointsPerCommentValue === null
      || pointsPerShareValue === null
      || pointsPerViewValue === null
      || pointsPerEngagementValue === null
    ) {
      return null;
    }
    const weights: LevelProgram = {
      points_per_like: pointsPerLikeValue,
      points_per_comment: pointsPerCommentValue,
      points_per_share: pointsPerShareValue,
      points_per_view: pointsPerViewValue,
      points_per_engagement: pointsPerEngagementValue,
    };
    if (!qualitiesReady) return weights;
    const qualityRows = qualities.map((row, index) => {
      const maxScore = wholeNumber(row.maxScore, 10);
      const points = wholeNumber(row.points, 1000);
      if (!row.key && !row.name.trim()) return null;
      if (maxScore === null || maxScore < 1 || points === null) return null;
      return {
        id: row.id,
        key: row.key,
        name: row.name.trim(),
        max_score: maxScore,
        points,
        position: index + 1,
      };
    });
    if (qualityRows.some((row) => row === null)) return null;
    return { ...weights, qualities: qualityRows.flatMap((row) => (row ? [row] : [])) };
  }

  async function saveProgram(event: FormEvent) {
    event.preventDefault();
    const payload = programPayload();
    if (!payload) {
      const missingName = qualitiesReady && qualities.some((row) => !row.key && !row.name.trim());
      const weightsOk = [pointsPerLike, pointsPerComment, pointsPerShare, pointsPerView, pointsPerEngagement]
        .every((value) => wholeNumber(value, 1000) !== null);
      await alertWarning(
        tc("alerts.incompleteTitle"),
        t(missingName ? "creatorGroups.qualityNameRequired" : weightsOk ? "creatorGroups.qualityInvalid" : "creatorGroups.programInvalid"),
      );
      return;
    }
    setProgramBusy(true);
    try {
      await api.updateLevelProgram(companyId, payload);
      const applied = await api.applyLevelProgram(companyId);
      rememberGroups(applied.data, applied.program);
      await alertSuccess(t("creatorGroups.programSaved"));
    } catch (err) {
      await alertApiError(err);
    } finally {
      setProgramBusy(false);
    }
  }

  async function refreshLevels() {
    setProgramBusy(true);
    try {
      const applied = await api.applyLevelProgram(companyId);
      rememberGroups(applied.data, applied.program);
      await alertSuccess(t("creatorGroups.programSaved"));
    } catch (err) {
      await alertApiError(err);
    } finally {
      setProgramBusy(false);
    }
  }

  function pointsLabel(member: CreatorGroupMember): string {
    const points = member.points ?? 0;
    const next = selectedIndex >= 0 ? levels[selectedIndex + 1] : undefined;
    if (!next) return t("creatorGroups.points", { count: points });
    const remaining = Math.max(0, (next.points_required ?? 0) - points);
    if (remaining === 0) return t("creatorGroups.pointsReady", { count: points, name: next.name });
    return t("creatorGroups.pointsToNext", { count: points, remaining, name: next.name });
  }

  async function moveLevel(direction: -1 | 1) {
    if (!selected) return;
    const neighbor = levels[selectedIndex + direction];
    if (!neighbor) return;
    try {
      await api.updateCreatorGroup(selected.id, { position: neighbor.position });
      await loadGroups();
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function removeGroup(group: CreatorGroup) {
    if (!(await alertConfirm(t("creatorGroups.deleteTitle"), t("creatorGroups.deleteText", { name: group.name }), t("creatorGroups.delete")))) return;
    try {
      await api.deleteCreatorGroup(group.id);
      await loadGroups();
      await alertSuccess(t("creatorGroups.deleted"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function toggleMember(creator: Creator) {
    if (!selected) return;
    setBusyId(creator.id);
    try {
      if (memberIds.has(creator.id)) {
        await api.detachCreatorGroupMember(selected.id, creator.id);
      } else {
        await api.attachCreatorGroupMember(selected.id, creator.id);
      }
      await loadGroups();
      setOpenEvalId(null);
    } catch (err) {
      await alertApiError(err);
    } finally {
      setBusyId(null);
    }
  }

  function openEvaluation(member: CreatorGroupMember) {
    if (openEvalId === member.id) {
      setOpenEvalId(null);
      return;
    }
    const scores: Record<number, string> = {};
    for (const criterion of selected?.criteria ?? []) {
      const current = member.evaluation?.scores.find((score) => score.criterion_id === criterion.id);
      scores[criterion.id] = current ? String(current.score) : "";
    }
    const qualityValues: Record<number, string> = {};
    for (const quality of qualities) {
      if (!quality.id) continue;
      const current = member.quality_scores?.find((score) => score.quality_id === quality.id);
      qualityValues[quality.id] = current ? String(current.score) : "";
    }
    setEvalScores(scores);
    setEvalQualities(qualityValues);
    setEvalNote(member.evaluation?.note || "");
    setOpenEvalId(member.id);
  }

  async function saveEvaluation(creatorId: number) {
    if (!selected) return;
    const scores = (selected.criteria ?? []).flatMap((criterion) => {
      const raw = evalScores[criterion.id]?.trim() ?? "";
      if (!raw) return [];
      const score = Number(raw);
      if (!Number.isInteger(score) || score < 1 || score > criterion.max_score) {
        return [{ invalid: true, name: criterion.name, max: criterion.max_score, criterion_id: criterion.id, score: 0 }];
      }
      return [{ invalid: false, name: criterion.name, max: criterion.max_score, criterion_id: criterion.id, score }];
    });
    const invalid = scores.find((row) => row.invalid);
    if (invalid) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorGroups.scoreRange", { name: invalid.name, max: invalid.max }));
      return;
    }
    const qualityScores = qualities.flatMap((quality) => {
      if (!quality.id) return [];
      const raw = evalQualities[quality.id]?.trim() ?? "";
      if (!raw) return [];
      const maxScore = Number(quality.maxScore) || 5;
      const score = Number(raw);
      if (!Number.isInteger(score) || score < 1 || score > maxScore) {
        return [{ invalid: true, name: qualityLabel(quality), max: maxScore, quality_id: quality.id, score: 0 }];
      }
      return [{ invalid: false, name: qualityLabel(quality), max: maxScore, quality_id: quality.id, score }];
    });
    const invalidQuality = qualityScores.find((row) => row.invalid);
    if (invalidQuality) {
      await alertWarning(tc("alerts.incompleteTitle"), t("creatorGroups.scoreRange", { name: invalidQuality.name, max: invalidQuality.max }));
      return;
    }
    setBusyId(creatorId);
    try {
      await api.evaluateCreatorGroupMember(selected.id, creatorId, {
        note: evalNote.trim() || null,
        scores: scores.map((row) => ({ criterion_id: row.criterion_id, score: row.score })),
        qualities: qualityScores.map((row) => ({ quality_id: row.quality_id, score: row.score })),
      });
      await loadGroups();
      setOpenEvalId(null);
      await alertSuccess(t("creatorGroups.evaluationSaved"));
    } catch (err) {
      await alertApiError(err);
    } finally {
      setBusyId(null);
    }
  }

  function evaluationLabel(member: CreatorGroupMember) {
    const scores = member.evaluation?.scores ?? [];
    if (!member.evaluation || (scores.length === 0 && !member.evaluation.note)) return t("creatorGroups.noEvaluation");
    if (scores.length === 0) return t("creatorGroups.noteOnly");
    const average = scores.reduce((sum, row) => sum + row.score, 0) / scores.length;
    return t("creatorGroups.scoreSummary", {
      score: average.toLocaleString(undefined, { maximumFractionDigits: 1 }),
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 max-w-xl text-sm text-slate-500">{t("creatorGroups.companyHint")}</p>
        <div className="flex flex-wrap gap-2">
          {programPath ? (
            <Link href={programPath} target="_blank" className="flex h-11 items-center gap-2 rounded-lg border border-brand-primary bg-white px-5 text-sm font-bold text-brand-primary hover:bg-indigo-50">
              <Trophy size={18} /> {t("creatorGroups.openHotsite")}
            </Link>
          ) : null}
          <button type="button" onClick={() => setCreating(true)} className="flex h-11 items-center gap-2 rounded-lg bg-brand-primary px-5 text-sm font-bold text-white shadow-lg shadow-indigo-200 hover:bg-indigo-600">
            <Plus size={18} /> {t("creatorGroups.new")}
          </button>
        </div>
      </div>

      <form noValidate onSubmit={(event) => void saveProgram(event)} className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <p className="text-[11px] font-bold tracking-wider text-[#64748B] uppercase">{t("creatorGroups.programTitle")}</p>
        <p className="mt-1 max-w-3xl text-xs text-slate-500">{t("creatorGroups.programHint")}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <ProgramWeight label={t("creatorGroups.pointsPerLike")} value={pointsPerLike} onChange={setPointsPerLike} />
          <ProgramWeight label={t("creatorGroups.pointsPerComment")} value={pointsPerComment} onChange={setPointsPerComment} />
          <ProgramWeight label={t("creatorGroups.pointsPerShare")} value={pointsPerShare} onChange={setPointsPerShare} />
          <ProgramWeight label={t("creatorGroups.pointsPerView")} value={pointsPerView} onChange={setPointsPerView} />
          <ProgramWeight label={t("creatorGroups.pointsPerEngagement")} value={pointsPerEngagement} onChange={setPointsPerEngagement} />
        </div>
        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="text-[11px] font-bold tracking-wider text-[#64748B] uppercase">{t("creatorGroups.qualityTitle")}</p>
          <p className="mt-1 max-w-3xl text-xs text-slate-500">{t("creatorGroups.qualityHint")}</p>
          <div className="mt-3 hidden grid-cols-[minmax(0,1fr)_88px_120px_auto] gap-2 px-2 text-[11px] font-bold tracking-wider text-[#64748B] uppercase sm:grid">
            <span />
            <span>{t("creatorGroups.maxScore")}</span>
            <span>{t("creatorGroups.qualityPoints")}</span>
            <span />
          </div>
          <div className="mt-3 flex flex-col gap-2">
            {qualities.map((quality, index) => (
              <div key={quality.id ?? `quality-${index}`} className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 sm:grid-cols-[minmax(0,1fr)_88px_120px_auto] sm:items-center">
                {quality.key ? (
                  <p className="m-0 px-1 text-sm font-semibold text-slate-800">{qualityLabel(quality)}</p>
                ) : (
                  <input
                    value={quality.name}
                    onChange={(event) => setQualities((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, name: event.target.value } : row))}
                    placeholder={t("creatorGroups.qualityNamePh")}
                    className="min-w-0 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                )}
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={quality.maxScore}
                  onChange={(event) => setQualities((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, maxScore: event.target.value } : row))}
                  aria-label={t("creatorGroups.maxScore")}
                  className="rounded-lg border border-[#E2E8F0] bg-white px-2 py-2 text-sm outline-none focus:border-brand-primary"
                />
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={quality.points}
                  onChange={(event) => setQualities((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, points: event.target.value } : row))}
                  aria-label={t("creatorGroups.qualityPoints")}
                  className="rounded-lg border border-[#E2E8F0] bg-white px-2 py-2 text-sm outline-none focus:border-brand-primary"
                />
                <button type="button" onClick={() => setQualities((rows) => rows.filter((_, rowIndex) => rowIndex !== index))} className="rounded-lg border border-rose-200 bg-white px-2 py-2 text-rose-600" aria-label={t("creatorGroups.removeQuality")}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => setQualities((rows) => [...rows, { key: null, name: "", maxScore: "5", points: "2" }])} className="mt-3 text-xs font-bold text-brand-primary">
            {t("creatorGroups.addQuality")}
          </button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="submit" disabled={programBusy} className="rounded-lg bg-brand-primary px-4 py-2 text-xs font-bold text-white disabled:opacity-60">{t("creatorGroups.saveProgram")}</button>
          <button type="button" disabled={programBusy} onClick={() => void refreshLevels()} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 disabled:opacity-60">{t("creatorGroups.applyProgram")}</button>
        </div>
      </form>

      {creating ? (
        <form noValidate onSubmit={(event) => void createGroup(event)} className="grid gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold tracking-wider text-[#64748B] uppercase">{t("creatorGroups.name")}</label>
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder={t("creatorGroups.namePh")} className="rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-brand-primary" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold tracking-wider text-[#64748B] uppercase">{t("creatorGroups.description")}</label>
            <input value={description} onChange={(event) => setDescription(event.target.value)} placeholder={t("creatorGroups.descriptionPh")} className="rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-brand-primary" />
          </div>
          <div className="flex justify-end gap-2 md:col-span-2">
            <button type="button" onClick={() => setCreating(false)} className="rounded-lg px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">{tc("cancel")}</button>
            <button type="submit" className="rounded-lg bg-brand-primary px-4 py-2 text-xs font-bold text-white">{t("creatorGroups.save")}</button>
          </div>
        </form>
      ) : null}

      {levels.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <UsersRound className="mx-auto text-slate-300" size={28} />
          <p className="mt-3 text-sm font-semibold text-slate-500">{t("creatorGroups.empty")}</p>
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <div className="flex flex-col gap-2">
            {levels.map((group) => (
              <button
                key={group.id}
                type="button"
                onClick={() => setSelectedId(group.id)}
                className={`rounded-2xl border px-4 py-3 text-left shadow-sm ${selectedId === group.id ? "border-indigo-300 bg-indigo-50" : "border-[#E2E8F0] bg-white hover:border-slate-300"}`}
              >
                <p className="text-[11px] font-bold tracking-wider text-indigo-500 uppercase">{t("creatorGroups.level", { position: group.position })}</p>
                <p className="text-sm font-black text-slate-900">{group.name}</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {t("creatorGroups.membersCount", { count: group.members_count })}
                  {" · "}
                  {t("creatorGroups.benefitCount", { count: group.benefits?.length ?? 0 })}
                </p>
              </button>
            ))}
          </div>

          {selected ? (
            <section className="flex flex-col gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
              <form noValidate onSubmit={(event) => void saveGroup(event)} className="flex flex-col gap-4">
                <div className="flex flex-col gap-3">
                  <div className="grid gap-3 md:grid-cols-2">
                    <input value={draftName} onChange={(event) => setDraftName(event.target.value)} className="rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm font-bold outline-none focus:border-brand-primary" />
                    <input value={draftDescription} onChange={(event) => setDraftDescription(event.target.value)} placeholder={t("creatorGroups.descriptionPh")} className="rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-brand-primary" />
                  </div>
                  <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                    <div className="flex w-full max-w-xs flex-col gap-1">
                      <label className="text-[11px] font-bold tracking-wider text-[#64748B] uppercase">{t("creatorGroups.pointsRequired")}</label>
                      <input type="number" min={0} step={1} value={draftPoints} onChange={(event) => setDraftPoints(event.target.value)} className="rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-brand-primary" />
                      <p className="m-0 text-xs text-slate-500">{t("creatorGroups.pointsRequiredHint")}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={selectedIndex <= 0} onClick={() => void moveLevel(-1)} className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 disabled:opacity-40">
                        <ChevronUp size={13} /> {t("creatorGroups.moveUp")}
                      </button>
                      <button type="button" disabled={selectedIndex < 0 || selectedIndex >= levels.length - 1} onClick={() => void moveLevel(1)} className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 disabled:opacity-40">
                        <ChevronDown size={13} /> {t("creatorGroups.moveDown")}
                      </button>
                      <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">{tc("save")}</button>
                      <button type="button" onClick={() => void removeGroup(selected)} className="flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                        <Trash2 size={13} /> {t("creatorGroups.delete")}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div>
                      <p className="text-[11px] font-bold tracking-wider text-[#64748B] uppercase">{t("creatorGroups.benefits")}</p>
                      <p className="mt-1 text-xs text-slate-500">{t("creatorGroups.benefitsHint")}</p>
                    </div>
                    {draftBenefits.map((benefit, index) => (
                      <div key={benefit.id ?? `new-benefit-${index}`} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-2">
                        <input
                          value={benefit.title}
                          onChange={(event) => setDraftBenefits((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, title: event.target.value } : row))}
                          placeholder={t("creatorGroups.benefitPh")}
                          className="rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-brand-primary"
                        />
                        <div className="flex gap-2">
                          <input
                            value={benefit.description}
                            onChange={(event) => setDraftBenefits((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, description: event.target.value } : row))}
                            placeholder={t("creatorGroups.benefitDescriptionPh")}
                            className="min-w-0 flex-1 rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-brand-primary"
                          />
                          <button type="button" onClick={() => setDraftBenefits((rows) => rows.filter((_, rowIndex) => rowIndex !== index))} className="rounded-lg border border-rose-200 px-2 text-rose-600" aria-label={t("creatorGroups.removeBenefit")}>
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                    <button type="button" onClick={() => setDraftBenefits((rows) => [...rows, { title: "", description: "" }])} className="self-start text-xs font-bold text-brand-primary">
                      {t("creatorGroups.addBenefit")}
                    </button>
                  </div>

                  <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div>
                      <p className="text-[11px] font-bold tracking-wider text-[#64748B] uppercase">{t("creatorGroups.criteria")}</p>
                      <p className="mt-1 text-xs text-slate-500">{t("creatorGroups.criteriaHint")}</p>
                    </div>
                    {draftCriteria.map((criterion, index) => (
                      <div key={criterion.id ?? `new-criterion-${index}`} className="flex gap-2 rounded-lg border border-slate-200 bg-white p-2">
                        <input
                          value={criterion.name}
                          onChange={(event) => setDraftCriteria((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, name: event.target.value } : row))}
                          placeholder={t("creatorGroups.criterionPh")}
                          className="min-w-0 flex-1 rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-brand-primary"
                        />
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={criterion.maxScore}
                          onChange={(event) => setDraftCriteria((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, maxScore: event.target.value } : row))}
                          aria-label={t("creatorGroups.maxScore")}
                          className="w-16 rounded-lg border border-[#E2E8F0] px-2 py-2 text-sm outline-none focus:border-brand-primary"
                        />
                        <button type="button" onClick={() => setDraftCriteria((rows) => rows.filter((_, rowIndex) => rowIndex !== index))} className="rounded-lg border border-rose-200 px-2 text-rose-600" aria-label={t("creatorGroups.removeCriterion")}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                    <button type="button" onClick={() => setDraftCriteria((rows) => [...rows, { name: "", maxScore: "5" }])} className="self-start text-xs font-bold text-brand-primary">
                      {t("creatorGroups.addCriterion")}
                    </button>
                  </div>
                </div>
              </form>

              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold tracking-wider text-[#64748B] uppercase">{t("creatorGroups.challenges")}</p>
                    <p className="mt-1 text-xs text-slate-500">{t("creatorGroups.challengesHint")}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (user.role === "admin" && companies.length === 0) {
                        void api.companies().then((res) => setCompanies(res.data)).catch((err) => void alertApiError(err));
                      }
                      setChallengeOpen(true);
                    }}
                    className="flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-bold text-white"
                  >
                    <Trophy size={14} /> {t("creatorGroups.newChallenge")}
                  </button>
                </div>
                {(selected.challenges ?? []).length === 0 ? (
                  <p className="text-sm text-slate-500">{t("creatorGroups.challengesEmpty")}</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {(selected.challenges ?? []).map((challenge) => (
                      <Link key={challenge.id} href={`/campaigns/${challenge.id}`} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 hover:border-indigo-200">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-black text-slate-900">{challenge.name}</p>
                          <p className="text-[11px] font-semibold text-slate-500">{t(`status.${challenge.status}`, { defaultValue: challenge.status })}</p>
                        </div>
                        <span className="shrink-0 text-xs font-bold text-brand-primary">{t("creatorGroups.openChallenge")}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-3 md:flex-row">
                <div className="relative flex-1">
                  <Search className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" size={16} />
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("creatorGroups.search")} className="w-full rounded-lg border border-[#E2E8F0] py-2.5 pr-3 pl-9 text-sm outline-none focus:border-brand-primary" />
                </div>
                <Select2Field theme="light" searchable={false} value={networkFilter} options={networkOptions} onChange={setNetworkFilter} className="md:w-64" triggerClassName={FILTER_TRIGGER} />
              </div>

              <div className="flex flex-col gap-2">
                {visiblePool.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">{t("creatorGroups.poolEmpty")}</p> : null}
                {visiblePool.map((creator) => {
                  const inside = memberIds.has(creator.id);
                  const member = (selected.creators ?? []).find((row) => row.id === creator.id);
                  const elsewhere = levelNameOf(creator.id);
                  return (
                    <div key={creator.id} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <UserAvatar src={creator.photo_url} name={creator.artistic_name} size="custom" shape="rounded-xl" className="h-9 w-9 border border-slate-200" textClassName="text-[10px]" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-black text-slate-900">@{creator.artistic_name}</p>
                            <p className="text-[11px] font-semibold text-slate-500">
                              {formatNumber(networkSize(creator.metrics))}
                              {inside && member ? ` · ${pointsLabel(member)}` : ""}
                              {inside && member ? ` · ${evaluationLabel(member)}` : ""}
                              {!inside && elsewhere ? ` · ${t("creatorGroups.inLevel", { name: elsewhere })}` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          {inside && member ? (
                            <button type="button" onClick={() => openEvaluation(member)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700">
                              {openEvalId === creator.id ? t("creatorGroups.closeEvaluation") : t("creatorGroups.evaluate")}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={busyId === creator.id}
                            onClick={() => void toggleMember(creator)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${inside ? "border border-slate-200 bg-white text-slate-600" : "bg-brand-primary text-white"}`}
                          >
                            {inside ? t("creatorGroups.remove") : elsewhere ? t("creatorGroups.moveHere") : t("creatorGroups.add")}
                          </button>
                        </div>
                      </div>
                      {inside && openEvalId === creator.id ? (
                        <div className="mt-3 flex flex-col gap-2 border-t border-slate-200 pt-3">
                          {qualities.filter((quality) => quality.id).map((quality) => (
                            <label key={quality.id} className="flex items-center justify-between gap-3 text-sm text-slate-700">
                              <span className="font-semibold">{qualityLabel(quality)}</span>
                              <input
                                type="number"
                                min={1}
                                max={Number(quality.maxScore) || 5}
                                value={quality.id ? evalQualities[quality.id] ?? "" : ""}
                                onChange={(event) => {
                                  if (!quality.id) return;
                                  setEvalQualities((current) => ({ ...current, [quality.id as number]: event.target.value }));
                                }}
                                placeholder={`1–${quality.maxScore}`}
                                className="w-20 rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-sm outline-none focus:border-brand-primary"
                              />
                            </label>
                          ))}
                          {(selected.criteria ?? []).length === 0 && qualities.every((quality) => !quality.id) ? (
                            <p className="text-xs text-slate-500">{t("creatorGroups.criteriaEmpty")}</p>
                          ) : null}
                          {(selected.criteria ?? []).map((criterion) => (
                            <label key={criterion.id} className="flex items-center justify-between gap-3 text-sm text-slate-700">
                              <span className="font-semibold">{criterion.name}</span>
                              <input
                                type="number"
                                min={1}
                                max={criterion.max_score}
                                value={evalScores[criterion.id] ?? ""}
                                onChange={(event) => setEvalScores((current) => ({ ...current, [criterion.id]: event.target.value }))}
                                placeholder={`1–${criterion.max_score}`}
                                className="w-20 rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-sm outline-none focus:border-brand-primary"
                              />
                            </label>
                          ))}
                          <textarea
                            value={evalNote}
                            onChange={(event) => setEvalNote(event.target.value)}
                            placeholder={t("creatorGroups.evaluationNotePh")}
                            rows={2}
                            className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                          />
                          <button type="button" disabled={busyId === creator.id} onClick={() => void saveEvaluation(creator.id)} className="self-end rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                            {t("creatorGroups.saveEvaluation")}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          ) : (
            <p className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-sm text-slate-500">{t("creatorGroups.pickGroup")}</p>
          )}
        </div>
      )}
      <CreateCampaignModal
        open={challengeOpen && !!selected}
        onClose={() => setChallengeOpen(false)}
        isAdmin={user.role === "admin"}
        companies={companies}
        defaultCompanyId={companyId}
        challengeLevel={selected ? { id: selected.id, name: selected.name, companyId } : null}
        onCreated={() => {
          setChallengeOpen(false);
          void loadGroups().catch((err) => void alertApiError(err));
        }}
      />
    </div>
  );
}

function wholeNumber(value: string, max: number): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (parsed > max) return null;
  return parsed;
}

function ProgramWeight({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[11px] font-bold tracking-wider text-[#64748B] uppercase">{label}</span>
      <input type="number" min={0} max={1000} step={1} value={value} onChange={(event) => onChange(event.target.value)} className="rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-brand-primary" />
    </label>
  );
}
