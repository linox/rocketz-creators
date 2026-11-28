"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { AuthenticatedShell } from "@/components/AuthenticatedShell";
import { Select2Field } from "@/components/Select2Field";
import { api } from "@/lib/api";
import { alertApiError, alertConfirm, alertSuccess, alertWarning } from "@/lib/alerts";
import { numericIdFromBrowser } from "@/lib/route-id";
import type { Creator, CreatorGroup } from "@/lib/types";
import { creatorLabel, type TrainingDetail, type TrainingViewer } from "@/lib/training";
import { useAuth } from "@/lib/use-auth";

const PASSING = ["50", "60", "70", "80", "90", "100"];
const field = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-brand-primary";

type DraftQuestion = { prompt: string; options: { label: string; is_correct: boolean }[] };

function statusText(status: string | undefined, t: (key: string) => string) {
  if (status === "approved") return t("approved");
  if (status === "in_progress") return t("inProgress");
  return t("notStarted");
}

function TrainingPlayer({ training, onChange }: { training: TrainingDetail; onChange: (next: TrainingDetail) => void }) {
  const { t } = useTranslation("training");
  const lessons = (training.modules ?? []).flatMap((module) => module.lessons.map((lesson) => ({ ...lesson, module: module.title })));
  const [lessonId, setLessonId] = useState(lessons[0]?.id ?? 0);
  const lesson = lessons.find((item) => item.id === lessonId) ?? lessons[0];
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const lastSent = useRef(0);
  const lessonsDone = (training.progress?.total_lessons ?? 0) > 0 && training.progress?.completed_lessons === training.progress?.total_lessons;

  useEffect(() => {
    if (!lesson || lesson.completed_at || (lesson.progress_percent ?? 0) > 0) return;
    let cancelled = false;
    api.trainingLessonProgress(lesson.id, { percent: 0 })
      .then((res) => {
        if (!cancelled) onChange(res.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [lesson?.id]);

  async function send(percent: number, markComplete = false) {
    if (!lesson) return;
    if (!markComplete && percent < lastSent.current + 5 && percent < 90) return;
    lastSent.current = Math.max(lastSent.current, percent);
    try {
      const res = await api.trainingLessonProgress(lesson.id, { percent, mark_complete: markComplete });
      onChange(res.data);
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function submitQuiz(event: FormEvent) {
    event.preventDefault();
    const questions = training.questions ?? [];
    if (questions.some((question) => !answers[question.id])) {
      await alertWarning(t("answerAll"));
      return;
    }
    setBusy(true);
    try {
      const res = await api.submitTrainingQuiz(training.id, {
        answers: questions.map((question) => ({ question_id: question.id, option_id: answers[question.id] })),
      });
      onChange(res.data);
      if (res.data.latest_attempt?.passed) await alertSuccess(t("quizPassed"));
      else await alertWarning(t("quizFailed", { score: res.data.quiz_passing_score ?? 0 }));
    } catch (err) {
      await alertApiError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="m-0 text-xs font-bold tracking-wider text-slate-400 uppercase">{training.company?.name}</p>
            <h1 className="m-0 mt-1 text-xl font-bold text-slate-900">{training.title}</h1>
          </div>
          <div className="text-right">
            <p className="m-0 text-2xl font-black text-indigo-700">{training.progress?.participation_percent ?? 0}%</p>
            <p className="m-0 text-xs font-bold text-slate-500">{statusText(training.progress?.status, t)}</p>
          </div>
        </div>
        {training.description ? <p className="mt-3 text-sm text-slate-600">{training.description}</p> : null}
        {training.required ? <p className="mt-3 text-sm font-medium text-amber-800">{t("requiredBadge")}</p> : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className="flex flex-col gap-2">
          {lessons.map((item) => (
            <button key={item.id} type="button" onClick={() => { setLessonId(item.id); lastSent.current = item.progress_percent ?? 0; }} className={`rounded-xl border px-3 py-3 text-left ${item.id === lesson?.id ? "border-indigo-300 bg-indigo-50" : "border-slate-200 bg-white"}`}>
              <span className="block text-[10px] font-bold tracking-wider text-slate-400 uppercase">{item.module}</span>
              <span className="mt-1 block text-sm font-bold text-slate-900">{item.title}</span>
              <span className="mt-1 block text-xs text-slate-500">{item.completed_at ? t("approved") : `${item.progress_percent ?? 0}%`}</span>
            </button>
          ))}
        </div>
        {lesson ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="m-0 text-lg font-bold text-slate-900">{lesson.title}</h2>
            {lesson.body ? <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{lesson.body}</p> : null}
            {lesson.video_url ? (
              <div className="mt-4">
                <video
                  key={lesson.id}
                  src={lesson.video_url}
                  controls
                  className="w-full rounded-xl bg-slate-900"
                  onTimeUpdate={(event) => {
                    const node = event.currentTarget;
                    if (!node.duration) return;
                    const percent = Math.min(100, Math.round((node.currentTime / node.duration) * 100));
                    void send(percent);
                  }}
                  onEnded={() => void send(100)}
                />
                <p className="mt-2 text-xs text-slate-500">{t("watchHint")}</p>
              </div>
            ) : (
              <button type="button" disabled={Boolean(lesson.completed_at)} onClick={() => void send(100, true)} className="mt-4 h-11 rounded-xl bg-brand-primary px-5 text-xs font-bold text-white hover:bg-indigo-600 disabled:opacity-60">
                {lesson.completed_at ? t("approved") : t("markComplete")}
              </button>
            )}
          </div>
        ) : null}
      </div>

      {training.has_quiz ? (
        <form onSubmit={submitQuiz} noValidate className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="m-0 text-lg font-bold text-slate-900">{t("quiz")}</h2>
          {training.latest_attempt ? <p className="m-0 text-sm text-slate-600">{t("scoreLine", { score: training.latest_attempt.score_percent })}</p> : null}
          {!lessonsDone ? <p className="m-0 text-sm text-amber-800">{t("quizLocked")}</p> : null}
          {(training.questions ?? []).map((question, index) => (
            <fieldset key={question.id} className="flex flex-col gap-2" disabled={!lessonsDone}>
              <legend className="text-sm font-bold text-slate-900">{index + 1}. {question.prompt}</legend>
              {question.options.map((option) => (
                <label key={option.id} className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="radio" name={`question-${question.id}`} checked={answers[question.id] === option.id} onChange={() => setAnswers((current) => ({ ...current, [question.id]: option.id }))} />
                  {option.label}
                </label>
              ))}
            </fieldset>
          ))}
          <button type="submit" disabled={!lessonsDone || busy} className="h-11 w-fit rounded-xl bg-brand-primary px-5 text-xs font-bold text-white hover:bg-indigo-600 disabled:opacity-60">
            {t("submitQuiz")}
          </button>
        </form>
      ) : null}
    </div>
  );
}

function LessonComposer({ moduleId, onCreated }: { moduleId: number; onCreated: (next: TrainingDetail) => void }) {
  const { t } = useTranslation("training");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) {
      await alertWarning(t("lessonPh"));
      return;
    }
    try {
      const res = await api.createTrainingLesson(moduleId, { title: title.trim(), body: body.trim() || null });
      setTitle("");
      setBody("");
      onCreated(res.data);
      await alertSuccess(t("saved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-3 grid gap-2">
      <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("lessonPh")} className={field} />
      <textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder={t("lessonBodyPh")} rows={2} className={field} />
      <button type="submit" className="h-10 w-fit rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50">{t("addLesson")}</button>
    </form>
  );
}

function TrainingEditor({ training, onChange }: { training: TrainingDetail; onChange: (next: TrainingDetail) => void }) {
  const { t } = useTranslation("training");
  const router = useRouter();
  const [title, setTitle] = useState(training.title);
  const [description, setDescription] = useState(training.description ?? "");
  const [hasQuiz, setHasQuiz] = useState(training.has_quiz);
  const [passing, setPassing] = useState(String(training.quiz_passing_score ?? 70));
  const [status, setStatus] = useState(training.status);
  const [moduleTitle, setModuleTitle] = useState("");
  const [questions, setQuestions] = useState<DraftQuestion[]>([]);
  const [creators, setCreators] = useState<Creator[]>([]);
  const [groups, setGroups] = useState<CreatorGroup[]>([]);
  const [creatorIds, setCreatorIds] = useState<string[]>([]);
  const [groupId, setGroupId] = useState("");
  const [required, setRequired] = useState(true);
  const [viewers, setViewers] = useState<Record<number, TrainingViewer[]>>({});
  const [openViewers, setOpenViewers] = useState<number | null>(null);
  const questionKey = (training.questions ?? []).map((question) => question.id).join(",");

  useEffect(() => {
    setTitle(training.title);
    setDescription(training.description ?? "");
    setHasQuiz(training.has_quiz);
    setPassing(String(training.quiz_passing_score ?? 70));
    setStatus(training.status);
  }, [training.id]);

  useEffect(() => {
    setQuestions((training.questions ?? []).map((question) => ({
      prompt: question.prompt,
      options: question.options.map((option) => ({ label: option.label, is_correct: Boolean(option.is_correct) })),
    })));
  }, [training.id, questionKey]);

  useEffect(() => {
    let cancelled = false;
    const query = `?company_id=${training.company_id}`;
    Promise.all([api.creators(query), api.creatorGroups(query)])
      .then(([creatorRows, groupRows]) => {
        if (cancelled) return;
        setCreators(creatorRows.data);
        setGroups(groupRows.data);
      })
      .catch((err) => {
        if (!cancelled) void alertApiError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [training.company_id]);

  async function saveMeta(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) {
      await alertWarning(t("titlePh"));
      return;
    }
    try {
      const res = await api.updateTraining(training.id, {
        title: title.trim(),
        description: description.trim() || null,
        has_quiz: hasQuiz,
        quiz_passing_score: hasQuiz ? Number(passing) : null,
        status,
      });
      onChange(res.data);
      await alertSuccess(t("saved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function addModule(event: FormEvent) {
    event.preventDefault();
    if (!moduleTitle.trim()) {
      await alertWarning(t("modulePh"));
      return;
    }
    try {
      const res = await api.createTrainingModule(training.id, { title: moduleTitle.trim() });
      setModuleTitle("");
      onChange(res.data);
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function removeItem(action: () => Promise<{ data: TrainingDetail }>) {
    if (!await alertConfirm(t("confirmRemove"), t("confirmRemoveText"), t("remove"))) return;
    try {
      onChange((await action()).data);
      await alertSuccess(t("removed"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function uploadVideo(lessonId: number, file: File) {
    if (!file.type.startsWith("video/")) {
      await alertWarning(t("videoOnly"));
      return;
    }
    try {
      const uploaded = await api.uploadMedia(file, file.name);
      const res = await api.updateTrainingLesson(lessonId, { video_path: uploaded.data.path || uploaded.data.url });
      onChange(res.data);
      await alertSuccess(t("saved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function saveQuiz() {
    if (questions.some((question) => !question.prompt.trim() || question.options.some((option) => !option.label.trim()))) {
      await alertWarning(t("questionPh"));
      return;
    }
    try {
      const res = await api.saveTrainingQuestions(training.id, { questions });
      onChange(res.data);
      await alertSuccess(t("saved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function assign(event: FormEvent) {
    event.preventDefault();
    if (creatorIds.length === 0 && !groupId) {
      await alertWarning(t("creatorPh"));
      return;
    }
    try {
      const res = await api.assignTrainingCreators(training.id, {
        creator_ids: creatorIds.map(Number),
        creator_group_id: groupId ? Number(groupId) : null,
        required,
      });
      setCreatorIds([]);
      setGroupId("");
      onChange(res.data);
      await alertSuccess(t("saved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function toggleViewers(lessonId: number) {
    if (openViewers === lessonId) {
      setOpenViewers(null);
      return;
    }
    setOpenViewers(lessonId);
    if (viewers[lessonId]) return;
    try {
      const res = await api.trainingLessonViewers(lessonId);
      setViewers((current) => ({ ...current, [lessonId]: res.data }));
    } catch (err) {
      await alertApiError(err);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => router.push("/training")} className="text-xs font-bold text-slate-500 hover:text-slate-800">{t("back")}</button>
        <button type="button" onClick={() => void removeItem(async () => { await api.deleteTraining(training.id); router.push("/training"); return { data: training }; })} className="text-xs font-bold text-rose-600">{t("remove")}</button>
      </div>

      <form onSubmit={saveMeta} noValidate className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5">
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("titlePh")} className={field} />
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder={t("descriptionPh")} rows={3} className={field} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select2Field
            theme="light"
            placeholder={t("status")}
            value={status}
            options={[{ value: "draft", label: t("draft") }, { value: "published", label: t("published") }]}
            onChange={(value) => setStatus(value as "draft" | "published")}
          />
          {hasQuiz ? (
            <Select2Field
              theme="light"
              placeholder={t("passingScore")}
              value={passing}
              options={PASSING.map((value) => ({ value, label: `${value}%` }))}
              onChange={setPassing}
            />
          ) : <span />}
        </div>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={hasQuiz} onChange={(event) => setHasQuiz(event.target.checked)} />
          {t("hasQuiz")}
        </label>
        <button type="submit" className="h-11 w-fit rounded-xl bg-brand-primary px-5 text-xs font-bold text-white hover:bg-indigo-600">{t("save")}</button>
      </form>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="m-0 text-lg font-bold text-slate-900">{t("modules")}</h2>
        <form onSubmit={addModule} noValidate className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input value={moduleTitle} onChange={(event) => setModuleTitle(event.target.value)} placeholder={t("modulePh")} className={field} />
          <button type="submit" className="h-11 shrink-0 rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-700">{t("addModule")}</button>
        </form>
        <div className="mt-4 flex flex-col gap-4">
          {(training.modules ?? []).map((module) => (
            <div key={module.id} className="rounded-xl border border-slate-100 p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="m-0 text-sm font-bold text-slate-900">{module.title}</h3>
                <button type="button" onClick={() => void removeItem(() => api.deleteTrainingModule(module.id))} className="text-xs font-bold text-rose-600">{t("remove")}</button>
              </div>
              {module.lessons.length === 0 ? <p className="mt-2 text-xs text-slate-500">{t("noLessons")}</p> : null}
              <div className="mt-3 flex flex-col gap-3">
                {module.lessons.map((lesson) => (
                  <div key={lesson.id} className="rounded-xl bg-slate-50 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="m-0 text-sm font-bold text-slate-900">{lesson.title}</p>
                        {lesson.body ? <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600">{lesson.body}</p> : null}
                      </div>
                      <button type="button" onClick={() => void removeItem(() => api.deleteTrainingLesson(lesson.id))} className="text-xs font-bold text-rose-600">{t("remove")}</button>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <label className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700">
                        {t("uploadVideo")}
                        <input type="file" accept="video/*" className="hidden" onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) void uploadVideo(lesson.id, file);
                        }} />
                      </label>
                      {lesson.video_url ? (
                        <button type="button" onClick={() => void api.updateTrainingLesson(lesson.id, { video_path: null }).then((res) => onChange(res.data)).catch((err) => alertApiError(err))} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700">
                          {t("removeVideo")}
                        </button>
                      ) : null}
                      <button type="button" onClick={() => void toggleViewers(lesson.id)} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700">{t("viewers")}</button>
                    </div>
                    {openViewers === lesson.id ? (
                      <div className="mt-3">
                        {(viewers[lesson.id] ?? []).length === 0 ? <p className="m-0 text-xs text-slate-500">{t("viewersEmpty")}</p> : (
                          <ul className="m-0 flex list-none flex-col gap-2 p-0">
                            {(viewers[lesson.id] ?? []).map((viewer) => (
                              <li key={viewer.creator_id} className="flex items-center justify-between text-xs text-slate-700">
                                <span>{creatorLabel(viewer.creator)}</span>
                                <span>{viewer.progress_percent}%{viewer.completed_at ? ` · ${t("approved")}` : ""}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
              <LessonComposer moduleId={module.id} onCreated={onChange} />
            </div>
          ))}
        </div>
      </section>

      {hasQuiz ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="m-0 text-lg font-bold text-slate-900">{t("quiz")}</h2>
            <button type="button" onClick={() => setQuestions((current) => [...current, { prompt: "", options: [{ label: "", is_correct: true }, { label: "", is_correct: false }] }])} className="text-xs font-bold text-indigo-700">{t("addQuestion")}</button>
          </div>
          <div className="mt-4 flex flex-col gap-4">
            {questions.map((question, questionIndex) => (
              <div key={questionIndex} className="rounded-xl border border-slate-100 p-3">
                <input value={question.prompt} onChange={(event) => setQuestions((current) => current.map((item, index) => index === questionIndex ? { ...item, prompt: event.target.value } : item))} placeholder={t("questionPh")} className={field} />
                <div className="mt-2 flex flex-col gap-2">
                  {question.options.map((option, optionIndex) => (
                    <div key={optionIndex} className="flex items-center gap-2">
                      <input type="radio" name={`correct-${questionIndex}`} checked={option.is_correct} onChange={() => setQuestions((current) => current.map((item, index) => index === questionIndex ? { ...item, options: item.options.map((choice, choiceIndex) => ({ ...choice, is_correct: choiceIndex === optionIndex })) } : item))} />
                      <input value={option.label} onChange={(event) => setQuestions((current) => current.map((item, index) => index === questionIndex ? { ...item, options: item.options.map((choice, choiceIndex) => choiceIndex === optionIndex ? { ...choice, label: event.target.value } : choice) } : item))} placeholder={t("optionPh")} className={field} />
                    </div>
                  ))}
                </div>
                <button type="button" onClick={() => setQuestions((current) => current.map((item, index) => index === questionIndex ? { ...item, options: [...item.options, { label: "", is_correct: false }] } : item))} className="mt-2 text-xs font-bold text-slate-600">{t("addOption")}</button>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => void saveQuiz()} className="mt-4 h-11 rounded-xl bg-brand-primary px-5 text-xs font-bold text-white hover:bg-indigo-600">{t("saveQuiz")}</button>
        </section>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="m-0 text-lg font-bold text-slate-900">{t("assignments")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("assignmentsHint")}</p>
        <form onSubmit={assign} noValidate className="mt-4 grid gap-3">
          <Select2Field
            multiple
            theme="light"
            searchable
            placeholder={t("creatorPh")}
            value={creatorIds}
            options={creators.map((creator) => ({ value: String(creator.id), label: creatorLabel(creator) }))}
            onChange={setCreatorIds}
          />
          <Select2Field
            theme="light"
            searchable
            allowClear
            placeholder={t("groupPh")}
            value={groupId}
            options={[{ value: "", label: t("noGroup") }, ...groups.map((group) => ({ value: String(group.id), label: group.name }))]}
            onChange={setGroupId}
          />
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={required} onChange={(event) => setRequired(event.target.checked)} />
            {t("required")}
          </label>
          <button type="submit" className="h-11 w-fit rounded-xl bg-brand-primary px-5 text-xs font-bold text-white hover:bg-indigo-600">{t("addCreators")}</button>
        </form>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs tracking-wider text-slate-400 uppercase">
              <tr>
                <th className="py-2 pr-3">{t("creatorPh")}</th>
                <th className="py-2 pr-3">{t("required")}</th>
                <th className="py-2 pr-3">{t("participation")}</th>
                <th className="py-2 pr-3">{t("quizScore")}</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {(training.assignments ?? []).map((assignment) => (
                <tr key={assignment.id} className="border-t border-slate-100">
                  <td className="py-2 pr-3 font-medium text-slate-900">{creatorLabel(assignment.creator)}</td>
                  <td className="py-2 pr-3">{assignment.required ? t("requiredBadge") : t("optionalBadge")}</td>
                  <td className="py-2 pr-3">{assignment.progress?.participation_percent ?? 0}% · {statusText(assignment.progress?.status, t)}</td>
                  <td className="py-2 pr-3">{assignment.progress?.quiz_score ?? "—"}</td>
                  <td className="py-2 text-right">
                    <button type="button" onClick={() => void removeItem(() => api.removeTrainingAssignment(training.id, assignment.creator_id))} className="text-xs font-bold text-rose-600">{t("remove")}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function TrainingDetailInner() {
  const user = useAuth();
  const { t } = useTranslation("training");
  const pathname = usePathname();
  const id = numericIdFromBrowser("training", pathname);
  const [training, setTraining] = useState<TrainingDetail | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    api.training(id)
      .then((res) => {
        if (!cancelled) setTraining(res.data);
      })
      .catch((err) => {
        if (!cancelled) void alertApiError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!training) return null;
  const player = user.role === "creator";

  return (
    <div className="flex flex-col gap-4">
      {player ? <Link href="/training" className="text-xs font-bold text-slate-500 hover:text-slate-800">{t("back")}</Link> : null}
      {player ? <TrainingPlayer training={training} onChange={setTraining} /> : <TrainingEditor training={training} onChange={setTraining} />}
    </div>
  );
}

export function TrainingDetailScreen() {
  return (
    <AuthenticatedShell>
      <TrainingDetailInner />
    </AuthenticatedShell>
  );
}
