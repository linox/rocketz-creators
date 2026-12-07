"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, ChevronUp, ExternalLink, FileText, Link2, RefreshCw, Send, Video, X } from "lucide-react";
import { CampaignSubmittedVideo } from "@/components/CampaignSubmittedVideo";
import { UploadProgressBar } from "@/components/UploadProgressBar";
import { VideoSubmissionFields } from "@/components/VideoSubmissionFields";
import { useOptionalUploadManager } from "@/contexts/UploadManagerContext";
import { api } from "@/lib/api";
import { alertApiError, alertSuccess, alertWarning } from "@/lib/alerts";
import { cn } from "@/lib/cn";
import { mergeUploadProgress } from "@/lib/content-delivery-status";
import { briefingScriptDocument, parseScriptDocument, uploadScriptDocument } from "@/lib/script-document";
import { presentDemand, resolvedVideoUrl } from "@/lib/campaign-demands";
import { isLivePautaType } from "@/lib/pauta-briefing";
import type { Campaign, CampaignCreator } from "@/lib/types";
import { CampaignAdditionalBriefing } from "@/components/CampaignAdditionalBriefing";
import { CampaignCreatorDates } from "@/components/CampaignCreatorDates";
import { PostingProfileNotice } from "@/components/PostingProfileCards";
import { isBrandPosting } from "@/lib/posting-profile";
import { safeHttpUrl } from "@/lib/safe-http-url";
import { ScriptDocumentField } from "@/components/ScriptDocumentField";
import { ScriptDocumentLink } from "@/components/ScriptDocumentLink";
import { ContentReactionNotes } from "@/components/ContentReactionNote";

function briefingText(campaign: Campaign, key: string) {
  const value = campaign.briefing?.[key];
  return typeof value === "string" && value.trim() ? value : "";
}

type Props = {
  campaign: Campaign;
  row: CampaignCreator;
  onClose: () => void;
  onSubmitted: () => void;
  showBriefingToggle?: boolean;
  demandId?: number;
  embedded?: boolean;
  stayOpen?: boolean;
  briefingOnly?: boolean;
  demandsOnly?: boolean;
};

export function CreatorCampaignSubmissionPanel(props: Props) {
  const demand = props.demandId != null
    ? (props.row.demands ?? []).find((item) => item.id === props.demandId)
    : undefined;

  if ((props.row.demands?.length ?? 0) > 0 && !demand && !props.briefingOnly) {
    return <CreatorCampaignDemandList {...props} />;
  }

  if (demand && isLivePautaType(demand.content_type)) {
    return (
      <div className={props.embedded ? "flex flex-col gap-3" : "p-5 sm:p-6"}>
        <CreatorLiveDemandForm
          row={presentDemand(props.row, demand)}
          demandId={demand.id}
          brandPosts={isBrandPosting(props.campaign.posting_profile)}
          onSubmitted={props.onSubmitted}
        />
      </div>
    );
  }

  if (demand) {
    return (
      <CreatorCampaignSubmissionForm
        {...props}
        row={presentDemand(props.row, demand)}
        demandId={demand.id}
      />
    );
  }

  return <CreatorCampaignSubmissionForm {...props} />;
}

function CreatorCampaignDemandList({ campaign, row, onClose, onSubmitted, showBriefingToggle = true, demandsOnly = false }: Props) {
  const { t } = useTranslation("app");
  const { t: tp } = useTranslation("profile");

  return (
    <div className="flex flex-col">
      {demandsOnly ? null : (
      <CreatorCampaignSubmissionForm
        campaign={campaign}
        row={row}
        onClose={onClose}
        onSubmitted={onSubmitted}
        showBriefingToggle={showBriefingToggle}
        briefingOnly
      />
      )}
      <div className={demandsOnly ? "flex flex-col gap-4" : "flex flex-col gap-4 px-5 pb-6 sm:px-6"}>
        <h5 className="m-0 text-xs font-black tracking-wider text-slate-900 uppercase">{tp("demandListTitle")}</h5>
        {(row.demands ?? []).map((demand) => {
          const format = t(`campaignDetail.${demand.content_type}`, { defaultValue: demand.content_type });
          return (
            <section key={demand.id} className="flex flex-col gap-3 rounded-2xl border border-indigo-100 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h6 className="m-0 text-xs font-black tracking-wide text-slate-900 uppercase">
                  {t("campaignDetail.demandTitle", { format, n: demand.position, total: demand.total })}
                </h6>
              </div>
              {demand.pauta?.trim() ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3">
                  <p className="m-0 text-[10px] font-black tracking-wider text-amber-800 uppercase">{tp("demandPautaTitle")}</p>
                  <p className="m-0 mt-1 whitespace-pre-wrap text-xs leading-relaxed font-medium text-slate-800">{demand.pauta}</p>
                </div>
              ) : (
                <p className="m-0 text-[11px] font-medium text-slate-400">{tp("demandPautaEmpty")}</p>
              )}
              {isLivePautaType(demand.content_type) ? (
                <CreatorLiveDemandForm
                  key={`${demand.id}-${demand.script_status}-${demand.delivery_status}-${demand.content?.published_link ?? ""}-${demand.content?.script ?? ""}`}
                  row={presentDemand(row, demand)}
                  demandId={demand.id}
                  brandPosts={isBrandPosting(campaign.posting_profile)}
                  onSubmitted={onSubmitted}
                />
              ) : (
              <CreatorCampaignSubmissionForm
                key={`${demand.id}-${demand.script_status}-${demand.video_status}-${demand.delivery_status}-${demand.content?.video_url ?? ""}-${demand.content?.script ?? ""}`}
                campaign={campaign}
                row={presentDemand(row, demand)}
                demandId={demand.id}
                embedded
                stayOpen
                onClose={onClose}
                onSubmitted={onSubmitted}
                showBriefingToggle={false}
              />
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function CreatorLiveDemandForm({
  row,
  demandId,
  brandPosts,
  onSubmitted,
}: {
  row: CampaignCreator;
  demandId: number;
  brandPosts: boolean;
  onSubmitted: () => void;
}) {
  const { t } = useTranslation("app");
  const { t: tp } = useTranslation("profile");
  const [script, setScript] = useState(row.content?.script || "");
  const [scriptFile, setScriptFile] = useState<File | null>(null);
  const [clearedScriptFile, setClearedScriptFile] = useState(false);
  const [publishedUrl, setPublishedUrl] = useState(row.content?.published_link || "");
  const [submitting, setSubmitting] = useState(false);

  const scriptApproved = row.script_status === "approved";
  const scriptSubmitted = row.script_status === "submitted";
  const scriptRevision = row.script_status === "revision";
  const isPublished = row.delivery_status === "published";
  const existingScriptFile = clearedScriptFile ? null : parseScriptDocument(row.content?.script_file_url, row.content?.script_file_name);
  const scriptChanged = script.trim() !== (row.content?.script || "").trim() || Boolean(scriptFile) || clearedScriptFile;
  const liveScriptReady = Boolean(script.trim() || scriptFile || existingScriptFile);
  const savedLink = (row.content?.published_link || "").trim();

  function stamp(body: Record<string, unknown>) {
    return { demand_id: demandId, ...body };
  }

  async function submitScript() {
    if (!liveScriptReady) {
      await alertWarning(tp("materialRequiredTitle"), tp("scriptRequired"));
      return;
    }
    if (scriptRevision && !scriptChanged) {
      await alertWarning(tp("materialRequiredTitle"), tp("scriptChangeRequired"));
      return;
    }
    setSubmitting(true);
    try {
      const body: Record<string, unknown> = {
        script: script.trim() || null,
        script_status: "submitted",
        delivery_status: "sent",
      };
      if (scriptFile) {
        const uploaded = await uploadScriptDocument(scriptFile);
        body.script_file_url = uploaded.url;
        body.script_file_name = uploaded.filename;
      } else if (existingScriptFile) {
        body.script_file_url = existingScriptFile.url;
        body.script_file_name = existingScriptFile.filename;
      }
      await api.updateParticipation(row.id, stamp(body));
      setScriptFile(null);
      onSubmitted();
      void alertSuccess(tp("liveScriptSentWaiting"), undefined, { timerMs: 2000 });
    } catch (err) {
      await alertApiError(err);
    } finally {
      setSubmitting(false);
    }
  }

  async function submitLink() {
    const link = publishedUrl.trim();
    if (!link || !safeHttpUrl(link)) {
      await alertWarning(tp("materialRequiredTitle"), t("recurringDetail.liveLinkRequired"));
      return;
    }
    setSubmitting(true);
    try {
      await api.updateParticipation(row.id, stamp({
        published_link: link,
        delivery_status: "published",
      }));
      onSubmitted();
      void alertSuccess(isPublished ? tp("publishedLinkUpdated") : t("recurringDetail.liveLinkSaved"), undefined, { timerMs: 2000 });
    } catch (err) {
      await alertApiError(err);
    } finally {
      setSubmitting(false);
    }
  }

  async function concludeWithoutLink() {
    setSubmitting(true);
    try {
      await api.updateParticipation(row.id, stamp({
        delivery_status: "published",
      }));
      onSubmitted();
      void alertSuccess(tp("concludedWithoutLink"), undefined, { timerMs: 2000 });
    } catch (err) {
      await alertApiError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <ContentReactionNotes
        scriptLiked={row.script_liked}
        scriptMessage={row.script_reaction}
        videoLiked={row.video_liked}
        videoMessage={row.video_reaction}
      />
      {scriptRevision ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2">
          <p className="m-0 text-xs font-black text-rose-900">{tp("revisionAlertTitle")}</p>
          {row.script_feedback ? <p className="m-0 mt-1 whitespace-pre-wrap text-xs font-semibold text-slate-800">{row.script_feedback}</p> : null}
        </div>
      ) : null}

      {scriptApproved ? (
        brandPosts ? (
          <PostingProfileNotice profile="brand" audience="creator" />
        ) : (
          <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <p className="m-0 text-[11px] font-medium text-emerald-800">{t("recurringDetail.liveLinkHint")}</p>
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">{t("recurringDetail.liveLinkLabel")}</label>
              <input
                type="url"
                placeholder={t("recurringDetail.liveLinkPh")}
                value={publishedUrl}
                onChange={(event) => setPublishedUrl(event.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-xs outline-none focus:border-brand-primary"
              />
            </div>
            <button
              type="button"
              disabled={submitting || !publishedUrl.trim() || publishedUrl.trim() === savedLink}
              onClick={() => void submitLink()}
              className={cn(
                "inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 text-[11px] font-bold tracking-wider uppercase transition-all disabled:cursor-not-allowed",
                submitting || !publishedUrl.trim() || publishedUrl.trim() === savedLink ? "bg-slate-100 text-slate-400" : "bg-emerald-600 text-white hover:bg-emerald-700",
              )}
            >
              <Link2 size={14} /> {t("recurringDetail.saveLiveLink")}
            </button>
            {!isPublished ? (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void concludeWithoutLink()}
                className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 text-[11px] font-bold tracking-wider text-emerald-800 uppercase hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Check size={14} /> {tp("concludeWithoutLink")}
              </button>
            ) : null}
          </div>
        )
      ) : scriptSubmitted ? (
        <p className="m-0 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] font-semibold text-amber-900">
          {tp("waitingLiveScriptApproval")}
        </p>
      ) : (
        <div className="flex flex-col gap-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
          <label className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">{tp("liveScriptLabel")}</label>
          <textarea
            rows={4}
            value={script}
            onChange={(event) => setScript(event.target.value)}
            placeholder={tp("liveScriptPh")}
            className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand-primary"
          />
          <ScriptDocumentField
            compact
            label={tp("scriptFileLabel")}
            hint={tp("scriptFileHint")}
            file={scriptFile}
            existing={existingScriptFile}
            onFileSelect={(next) => {
              setScriptFile(next);
              if (next) setClearedScriptFile(false);
            }}
            onClearExisting={() => setClearedScriptFile(true)}
          />
          <button
            type="button"
            disabled={submitting || !liveScriptReady || (scriptRevision && !scriptChanged)}
            onClick={() => void submitScript()}
            className={cn(
              "inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 text-[11px] font-bold tracking-wider uppercase transition-all disabled:cursor-not-allowed",
              submitting || !liveScriptReady || (scriptRevision && !scriptChanged) ? "bg-slate-100 text-slate-400" : "bg-brand-primary text-white hover:bg-indigo-600",
            )}
          >
            <Send size={14} /> {scriptRevision ? tp("sendNewVersionNumbered", { n: (row.content?.script_version ?? 0) + 1 }) : tp("sendScriptForReview")}
          </button>
        </div>
      )}
    </div>
  );
}

function CreatorCampaignSubmissionForm({ campaign, row, onClose, onSubmitted, showBriefingToggle = true, demandId, embedded = false, stayOpen = false, briefingOnly = false }: Props) {
  const { t: tp, i18n } = useTranslation("profile");
  const uploadManager = useOptionalUploadManager();

  const [briefingOpen, setBriefingOpen] = useState(true);
  const [briefingDetailsOpen, setBriefingDetailsOpen] = useState(false);
  const [script, setScript] = useState(row.content?.script || "");
  const [scriptFile, setScriptFile] = useState<File | null>(null);
  const [clearedScriptFile, setClearedScriptFile] = useState(false);
  const [publishedUrl, setPublishedUrl] = useState(row.content?.published_link || "");
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [downloadUrl, setDownloadUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const isApproved = row.delivery_status === "approved";
  const isPublished = row.delivery_status === "published";
  const brandPosts = isBrandPosting(campaign.posting_profile);
  const flow = campaign.approval_flow || "script_and_video";
  const stagedFlow = flow === "script_and_video";
  const scriptApproved = row.script_status === "approved";
  const scriptSubmitted = row.script_status === "submitted";
  const videoApproved = row.video_status === "approved";
  const videoSubmitted = row.video_status === "submitted";
  const scriptRevision = row.script_status === "revision";
  const videoRevision = row.video_status === "revision";
  const deliveryRevision = row.delivery_status === "revision";
  const stagesDone = isApproved || isPublished || videoApproved || (flow === "script_only" && scriptApproved);
  const linkStage = stagesDone && !scriptRevision && !videoRevision && !deliveryRevision;
  const hasRevision = scriptRevision || videoRevision || deliveryRevision;
  const revisionRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (briefingOnly || !hasRevision) return;
    const frame = requestAnimationFrame(() => {
      revisionRef.current?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [briefingOnly, hasRevision]);
  const awaitingScriptApproval = stagedFlow && scriptSubmitted && !scriptApproved;
  const awaitingVideoApproval = videoSubmitted && !videoApproved && !videoRevision && !deliveryRevision;
  const canSubmitScript = (stagedFlow || flow === "script_only")
    && !scriptApproved
    && row.script_status !== "submitted";
  const canSubmitVideoBase = flow === "video_only"
    || flow === "live_link"
    || (stagedFlow && scriptApproved && !videoApproved)
    || (!stagedFlow && flow !== "script_only" && !linkStage);
  const canSubmitVideo = canSubmitVideoBase && !awaitingVideoApproval && (videoRevision || deliveryRevision || !videoSubmitted);
  const showScriptField = !linkStage
    && flow !== "video_only"
    && (canSubmitScript || awaitingScriptApproval || Boolean(row.content?.script) || Boolean(row.content?.script_file_url) || scriptApproved || flow === "live_link");
  const currentVideoVersion = row.content?.video_version ?? 0;
  const currentScriptVersion = row.content?.script_version ?? 0;
  const nextVideoVersion = currentVideoVersion + 1;
  const nextScriptVersion = currentScriptVersion + 1;
  const scriptChanged = script.trim() !== (row.content?.script || "").trim() || Boolean(scriptFile);
  const existingScriptFile = clearedScriptFile ? null : parseScriptDocument(row.content?.script_file_url, row.content?.script_file_name);
  const brandScriptFile = briefingScriptDocument(campaign.briefing as Record<string, unknown> | null);
  const requiresNewVideoFile = (videoRevision || deliveryRevision) && canSubmitVideo;
  const requiresScriptChange = scriptRevision && canSubmitScript;
  const product = briefingText(campaign, "product") || tp("notSpecified");
  const keyMessage = briefingText(campaign, "key_message") || tp("notSpecified");
  const mustHave = briefingText(campaign, "must_have") || tp("noSpecs");
  const donts = briefingText(campaign, "donts") || tp("noSpecs");
  const cta = briefingText(campaign, "cta") || tp("noCta");
  const hashtags = briefingText(campaign, "hashtags") || tp("noHashtags");
  const coupon = briefingText(campaign, "coupon") || tp("noneItem");
  const supportLink = briefingText(campaign, "link");
  const uploadSubjectId = demandId ?? row.id;
  const remoteUploadProgress = mergeUploadProgress(
    row.upload_progress,
    uploadManager?.getSubjectProgress("campaign_creator", uploadSubjectId),
  );
  const isBackgroundUploading = Boolean(row.pending_upload_id) || Boolean(uploadManager?.isSubjectUploading("campaign_creator", uploadSubjectId));

  function stamp(body: Record<string, unknown>) {
    return demandId == null ? body : { demand_id: demandId, ...body };
  }

  function finish(title: string) {
    setVideoFile(null);
    onSubmitted();
    if (!stayOpen) onClose();
    void alertSuccess(title, undefined, { timerMs: 2000 });
  }

  function buildVideoSubmissionPayload(): Record<string, unknown> {
    const payload: Record<string, unknown> = {
      video_status: "submitted",
      delivery_status: "sent",
    };
    if (publishedUrl.trim()) {
      payload.published_link = publishedUrl.trim();
      payload.delivery_status = "published";
    }
    return stamp(payload);
  }

  async function submitMaterial() {
    if (linkStage) {
      if (brandPosts) {
        return;
      }
      if (!publishedUrl.trim()) {
        await alertWarning(tp("materialRequiredTitle"), tp("publishedLinkRequired"));
        return;
      }
    } else if (canSubmitScript) {
      if (!script.trim() && !scriptFile && !existingScriptFile) {
        await alertWarning(tp("materialRequiredTitle"), tp("scriptRequired"));
        return;
      }
      if (requiresScriptChange && !scriptChanged) {
        await alertWarning(tp("materialRequiredTitle"), tp("scriptChangeRequired"));
        return;
      }
    } else if (canSubmitVideo) {
      if (requiresNewVideoFile && !videoFile && !downloadUrl.trim()) {
        await alertWarning(tp("materialRequiredTitle"), tp("newVideoFileRequired"));
        return;
      }
      if (!videoFile && !downloadUrl.trim() && !resolvedVideoUrl(row.content) && !publishedUrl.trim()) {
        await alertWarning(tp("materialRequiredTitle"), tp("videoOrLinkRequired"));
        return;
      }
      if (downloadUrl.trim() && !safeHttpUrl(downloadUrl.trim())) {
        await alertWarning(tp("materialRequiredTitle"), tp("downloadLinkInvalid"));
        return;
      }
      if (publishedUrl.trim() && !safeHttpUrl(publishedUrl.trim())) {
        await alertWarning(tp("materialRequiredTitle"), tp("downloadLinkInvalid"));
        return;
      }
    } else if (!script.trim() && !videoFile && !publishedUrl.trim()) {
      await alertWarning(tp("materialRequiredTitle"), tp("materialRequired"));
      return;
    }
    setSubmitting(true);
    setUploadProgress(0);
    try {
      if (videoFile && (canSubmitVideo || (!canSubmitScript && !linkStage))) {
        if (uploadManager) {
          uploadManager.startSubmissionUpload(
            videoFile,
            videoFile.name,
            {
              type: "campaign_creator",
              id: row.id,
              clientSubjectId: uploadSubjectId,
              label: demandId == null ? campaign.name : `${campaign.name} #${demandId}`,
              payload: buildVideoSubmissionPayload(),
            },
            setUploadProgress,
          );
          setVideoFile(null);
          onSubmitted();
          if (!stayOpen) onClose();
          void alertSuccess(tp("uploadStarted"), tp("uploadStartedHint"), { timerMs: 2000 });
          return;
        }
      }

      const externalVideoUrl = safeHttpUrl(downloadUrl.trim());
      if (externalVideoUrl && !videoFile && (canSubmitVideo || (!canSubmitScript && !linkStage))) {
        const body: Record<string, unknown> = {
          ...buildVideoSubmissionPayload(),
          video_url: externalVideoUrl,
          video_file_size: 0,
        };
        await api.updateParticipation(row.id, stamp(body));
        setDownloadUrl("");
        finish(hasRevision ? tp("newVersionSent") : tp("materialSent"));
        return;
      }

      let videoUrl = resolvedVideoUrl(row.content) || null;
      let videoFileSize = row.content?.video_file_size ?? 0;
      if (videoFile && (canSubmitVideo || (!canSubmitScript && !linkStage))) {
        const uploaded = await api.uploadMedia(videoFile, videoFile.name, setUploadProgress);
        videoUrl = uploaded.data.url;
        videoFileSize = uploaded.data.size ?? videoFile.size;
      }

      const body: Record<string, unknown> = {};
      if (linkStage) {
        body.published_link = publishedUrl.trim();
        body.delivery_status = "published";
      } else if (canSubmitScript) {
        if (scriptFile) {
          const uploaded = await uploadScriptDocument(scriptFile);
          body.script_file_url = uploaded.url;
          body.script_file_name = uploaded.filename;
        } else if (existingScriptFile) {
          body.script_file_url = existingScriptFile.url;
          body.script_file_name = existingScriptFile.filename;
        }
        body.script = script.trim() || null;
        body.script_status = "submitted";
        body.delivery_status = "sent";
      } else if (canSubmitVideo) {
        if (videoUrl) {
          body.video_url = videoUrl;
          body.video_file_size = videoFileSize;
          body.video_status = "submitted";
          body.delivery_status = "sent";
        }
        if (publishedUrl.trim()) {
          body.published_link = publishedUrl.trim();
          body.delivery_status = "published";
        }
      } else {
        if (script.trim()) {
          body.script = script.trim();
          body.script_status = "submitted";
        }
        if (videoUrl) {
          body.video_url = videoUrl;
          body.video_file_size = videoFileSize;
          body.video_status = "submitted";
        }
        if (publishedUrl.trim()) {
          body.published_link = publishedUrl.trim();
          body.delivery_status = "published";
        } else if (script.trim() || videoUrl) {
          body.delivery_status = "sent";
        }
      }

      await api.updateParticipation(row.id, stamp(body));
      finish(
        linkStage
          ? (isPublished ? tp("publishedLinkUpdated") : tp("publishedLinkSent"))
          : hasRevision
            ? tp("newVersionSent")
            : canSubmitScript && stagedFlow
              ? tp("scriptSentWaiting")
              : tp("materialSent"),
      );
    } catch (err) {
      await alertApiError(err);
    } finally {
      setSubmitting(false);
      setUploadProgress(0);
    }
  }

  async function concludeWithoutLink() {
    setSubmitting(true);
    try {
      await api.updateParticipation(row.id, stamp({
        delivery_status: "published",
      }));
      finish(tp("concludedWithoutLink"));
    } catch (err) {
      await alertApiError(err);
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelVideoUpload() {
    await uploadManager?.cancelSubjectUpload("campaign_creator", uploadSubjectId, row.pending_upload_id);
    setSubmitting(false);
    setUploadProgress(0);
  }

  const scriptReady = canSubmitScript
    ? Boolean(script.trim() || scriptFile || existingScriptFile) && (!requiresScriptChange || scriptChanged)
    : false;
  const videoReady = canSubmitVideo
    ? (requiresNewVideoFile
      ? Boolean(videoFile || downloadUrl.trim())
      : Boolean(videoFile || downloadUrl.trim() || resolvedVideoUrl(row.content) || publishedUrl.trim()))
    : false;
  const submitDisabled = submitting
    || isBackgroundUploading
    || awaitingScriptApproval
    || awaitingVideoApproval
    || (linkStage
      ? brandPosts || !publishedUrl.trim() || publishedUrl.trim() === (row.content?.published_link || "").trim()
      : canSubmitScript
        ? !scriptReady
        : canSubmitVideo
          ? !videoReady
          : !script.trim() && !videoFile && !publishedUrl.trim());
  const uploadingVideo = (submitting && Boolean(videoFile) && canSubmitVideo) || isBackgroundUploading;
  const displayProgress = remoteUploadProgress ?? uploadProgress;

  return (
    <div className={embedded ? "flex flex-col gap-4" : "flex flex-col gap-5 border-l-4 border-l-brand-primary bg-indigo-50/20 p-5 sm:p-6"}>
      {embedded ? null : (
      <>
      <PostingProfileNotice profile={campaign.posting_profile} audience="creator" />
      <CampaignCreatorDates
        generalDate={campaign.delivery_date || null}
        deliveryDate={row.delivery_date}
        postDate={row.post_date || null}
        canEdit={false}
        locale={i18n.language}
      />
      <CampaignAdditionalBriefing value={row.additional_briefing || null} canEdit={false} companyName={campaign.company?.name} />
      {briefingOpen ? (
        <div className="flex flex-col gap-4 rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h5 className="flex items-center gap-2 text-xs font-black tracking-wider text-slate-900 uppercase">
              <FileText size={16} className="text-brand-primary" />
              {tp("creativeBriefing", { name: campaign.name })}
            </h5>
            {showBriefingToggle ? (
            <button
              type="button"
              onClick={() => setBriefingOpen(false)}
              className="flex cursor-pointer items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-800"
            >
              <ChevronUp size={13} /> {tp("closePanel")}
            </button>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-4 text-xs font-medium md:grid-cols-2">
            <div>
              <span className="mb-1 block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("briefingProduct")}</span>
              <p className="font-medium text-slate-800">{product}</p>
            </div>
            <div>
              <span className="mb-1 block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("briefingKeyMessage")}</span>
              <p className="font-medium text-slate-800">{keyMessage}</p>
            </div>
            <div className="md:col-span-2">
              <button
                type="button"
                onClick={() => setBriefingDetailsOpen((open) => !open)}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-indigo-100 bg-slate-50 px-3 py-2 text-[11px] font-bold text-brand-primary transition-colors hover:bg-indigo-50"
              >
                {briefingDetailsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                {briefingDetailsOpen ? tp("hideBriefingDetails") : tp("showBriefingDetails")}
              </button>
            </div>
            {briefingDetailsOpen ? (
              <>
            <div className="md:col-span-2">
              <span className="mb-1 block text-[9px] font-bold tracking-wide text-emerald-600 uppercase">{tp("briefingMustHave")}</span>
              <p className="rounded-xl border border-emerald-100/60 bg-emerald-50/40 p-3.5 leading-relaxed whitespace-pre-line text-slate-800">{mustHave}</p>
            </div>
            <div className="md:col-span-2">
              <span className="mb-1 block text-[9px] font-bold tracking-wide text-rose-500 uppercase">{tp("briefingDonts")}</span>
              <p className="rounded-xl border border-rose-100/60 bg-rose-50/40 p-3.5 leading-relaxed whitespace-pre-line text-slate-800">{donts}</p>
            </div>
            <div>
              <span className="mb-1 block text-[9px] font-bold tracking-wide text-brand-primary uppercase">{tp("briefingCta")}</span>
              <p className="font-medium text-slate-800">{cta}</p>
            </div>
            <div>
              <span className="mb-1 block text-[9px] font-bold tracking-wide text-indigo-600 uppercase">{tp("briefingHashtags")}</span>
              <p className="font-mono text-slate-800">{hashtags}</p>
            </div>
            <div>
              <span className="mb-1 block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("briefingCoupon")}</span>
              <p className="inline-block rounded border border-emerald-100 bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">{coupon}</p>
            </div>
            <div>
              <span className="mb-1 block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("briefingLink")}</span>
              {supportLink ? (
                <a href={supportLink} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-bold text-brand-primary hover:underline">
                  {tp("openSupportLink")} <ExternalLink size={11} />
                </a>
              ) : (
                <p className="text-slate-500">{tp("noneItem")}</p>
              )}
            </div>
            {brandScriptFile ? (
              <div className="md:col-span-2">
                <span className="mb-1 block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("pautaScriptFile")}</span>
                <ScriptDocumentLink url={brandScriptFile.url} filename={brandScriptFile.filename} />
              </div>
            ) : null}
              </>
            ) : null}
          </div>
        </div>
      ) : null}
      </>
      )}

      {briefingOnly ? null : (
      <div className="flex flex-col gap-4 rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm">
        <ContentReactionNotes
          scriptLiked={row.script_liked}
          scriptMessage={row.script_reaction}
          videoLiked={row.video_liked}
          videoMessage={row.video_reaction}
        />
        <h5 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-xs font-black tracking-wider text-slate-900 uppercase">
          {linkStage ? <Link2 size={15} className="text-emerald-600" /> : <Send size={15} className="text-brand-primary" />}
          {linkStage ? tp("publishLinkTitle") : tp("submissionTitle")}
        </h5>

        {hasRevision ? (
          <div ref={revisionRef} className="flex flex-col gap-2.5 rounded-2xl border-2 border-rose-300 bg-gradient-to-br from-rose-50 to-amber-50 p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-sm">
                <AlertTriangle size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="m-0 text-sm font-black text-rose-900">{tp("revisionAlertTitle")}</p>
                <p className="mt-0.5 mb-0 text-[11px] font-semibold text-rose-800/90">{tp("revisionAlertHint")}</p>
              </div>
            </div>
            {(row.script_feedback && scriptRevision) || (row.video_feedback && videoRevision) || (row.revision_details && deliveryRevision) ? (
              <div className="rounded-xl border border-rose-200 bg-white/90 px-3 py-2.5">
                <span className="mb-1 block text-[9px] font-extrabold tracking-wider text-rose-600 uppercase">{tp("revisionFeedbackLabel")}</span>
                <p className="m-0 text-xs leading-relaxed font-semibold whitespace-pre-wrap text-slate-800">
                  {scriptRevision ? row.script_feedback : videoRevision ? row.video_feedback : row.revision_details}
                </p>
              </div>
            ) : null}
            <p className="m-0 flex items-center gap-1.5 text-[11px] font-bold text-rose-900">
              <RefreshCw size={12} /> {tp("revisionSendNewVersionHint")}
            </p>
            {requiresNewVideoFile ? (
              <p className="m-0 text-[11px] font-semibold text-rose-800">
                {tp("newVideoFileRequiredHint", { n: nextVideoVersion })}
              </p>
            ) : null}
          </div>
        ) : null}

        {awaitingScriptApproval ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-900">
            {tp("waitingScriptApproval")}
          </div>
        ) : null}

        {awaitingVideoApproval ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-900">
            {tp("waitingVideoApproval")}
          </div>
        ) : null}

        {stagedFlow && scriptApproved && !videoApproved && !videoRevision && !awaitingVideoApproval && !linkStage ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-900">
            {tp("scriptApprovedSendVideoOrPublishedLink")}
          </div>
        ) : null}

        <div className="flex flex-col gap-4">
          {!linkStage ? (
            <>
          {showScriptField ? (
          <div className="flex flex-col gap-2">
            <label className="text-[10px] font-bold tracking-wider text-[#64748B] uppercase">{tp("scriptLabel")}</label>
            <textarea
              rows={4}
              placeholder={tp("scriptPh")}
              value={script}
              onChange={(event) => setScript(event.target.value)}
              disabled={scriptApproved || scriptSubmitted || awaitingScriptApproval}
              className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs font-medium transition-all outline-none focus:border-brand-primary focus:bg-white disabled:opacity-60"
            />
            <ScriptDocumentField
              compact
              label={tp("scriptFileLabel")}
              hint={tp("scriptFileHint")}
              file={scriptFile}
              existing={existingScriptFile}
              onFileSelect={(next) => {
                setScriptFile(next);
                if (next) setClearedScriptFile(false);
              }}
              onClearExisting={() => setClearedScriptFile(true)}
              disabled={scriptApproved || scriptSubmitted || awaitingScriptApproval}
            />
          </div>
          ) : null}

          {canSubmitVideo ? (
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold tracking-wider text-[#64748B] uppercase">{tp("videoLabel")}</label>
              {isBackgroundUploading ? (
                <p className="m-0 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-[11px] font-semibold text-indigo-900">
                  {tp("uploadInProgress")} ({Math.round(displayProgress ?? 0)}%)
                </p>
              ) : null}
              <VideoSubmissionFields
                file={videoFile}
                downloadUrl={downloadUrl}
                onFileSelect={setVideoFile}
                onDownloadUrlChange={setDownloadUrl}
                disabled={submitting || isBackgroundUploading}
                versionBadge={hasRevision ? tp("versionBadge", { n: nextVideoVersion }) : null}
                requiresNewFile={requiresNewVideoFile}
                showPreviousAttached={Boolean(requiresNewVideoFile && resolvedVideoUrl(row.content) && !videoFile && !downloadUrl.trim())}
                attachedHint={tp("previousVideoAttachedSelectNew")}
              />
              {!brandPosts && !requiresNewVideoFile ? (
                <div className="mt-1 flex flex-col gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                  <label className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-emerald-800 uppercase">
                    <Link2 size={12} />
                    {tp("publishedLinkInsteadLabel")}
                  </label>
                  <input
                    type="url"
                    placeholder={tp("publishedLinkPh")}
                    value={publishedUrl}
                    disabled={submitting || isBackgroundUploading || Boolean(videoFile)}
                    onChange={(event) => setPublishedUrl(event.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-xs outline-none focus:border-brand-primary disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-70"
                  />
                  <p className="m-0 text-[10px] leading-relaxed text-emerald-800/80">{tp("publishedLinkInsteadHint")}</p>
                </div>
              ) : null}
            </div>

            {resolvedVideoUrl(row.content) ? (
              <CampaignSubmittedVideo
                videoUrl={resolvedVideoUrl(row.content)}
                fileSize={row.content?.video_file_size}
                compact
              />
            ) : null}
          </div>
          ) : awaitingVideoApproval && resolvedVideoUrl(row.content) ? (
          <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold tracking-wider text-[#64748B] uppercase">{tp("videoLabel")}</label>
              <span className="text-xs font-semibold text-emerald-700">{tp("videoSentWaiting")}</span>
            </div>
            <CampaignSubmittedVideo
              videoUrl={resolvedVideoUrl(row.content)}
              fileSize={row.content?.video_file_size}
              compact
            />
          </div>
          ) : resolvedVideoUrl(row.content) ? (
            <CampaignSubmittedVideo
              videoUrl={resolvedVideoUrl(row.content)}
              fileSize={row.content?.video_file_size}
              compact
            />
          ) : null}
            </>
          ) : null}

          {linkStage ? (
            brandPosts ? (
            <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="m-0 text-[11px] font-medium text-amber-900">{tp("approvedPublishHintBrand")}</p>
              {resolvedVideoUrl(row.content) ? (
                <CampaignSubmittedVideo
                  videoUrl={resolvedVideoUrl(row.content)}
                  fileSize={row.content?.video_file_size}
                  compact
                />
              ) : null}
            </div>
            ) : (
            <div className="flex flex-col gap-3 rounded-xl border border-emerald-100 bg-emerald-50 p-4">
              <p className="m-0 text-[11px] font-medium text-emerald-800">{isPublished ? tp("editPublishedLinkHint") : tp("approvedPublishHint")}</p>
              {!isPublished ? <p className="m-0 text-[11px] font-medium text-emerald-800">{tp("concludeWithoutLinkHint")}</p> : null}
              {resolvedVideoUrl(row.content) ? (
                <CampaignSubmittedVideo
                  videoUrl={resolvedVideoUrl(row.content)}
                  fileSize={row.content?.video_file_size}
                  compact
                />
              ) : null}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold tracking-wider text-[#64748B] uppercase">{tp("publishedLinkLabel")}</label>
                <input
                  type="url"
                  placeholder={tp("publishedLinkPh")}
                  value={publishedUrl}
                  onChange={(event) => setPublishedUrl(event.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-xs outline-none focus:border-brand-primary"
                />
              </div>
            </div>
            )
          ) : null}

          {uploadingVideo ? (
            <div className="mt-2 flex flex-col gap-3 border-t border-slate-100 pt-3">
              <UploadProgressBar progress={displayProgress ?? 0} />
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  {tp("collapseBriefing")}
                </button>
                <button
                  type="button"
                  onClick={() => void cancelVideoUpload()}
                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border-none bg-rose-600 px-5 text-xs font-bold tracking-wider text-white uppercase shadow-md shadow-rose-600/20 transition-all hover:bg-rose-700"
                >
                  <X size={15} />
                  {tp("cancelUpload")}
                </button>
              </div>
            </div>
          ) : (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              {tp("collapseBriefing")}
            </button>
            <div className="flex flex-wrap items-center justify-end gap-2">
            {linkStage && !brandPosts && !isPublished ? (
            <button
              type="button"
              disabled={submitting || isBackgroundUploading}
              onClick={() => void concludeWithoutLink()}
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-white px-5 text-xs font-bold tracking-wider text-emerald-800 uppercase transition-all hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCircle2 size={15} />
              {tp("concludeWithoutLink")}
            </button>
            ) : null}
            {!(linkStage && brandPosts) ? (
            <button
              type="button"
              disabled={submitDisabled}
              onClick={() => void submitMaterial()}
              className={cn(
                "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border-none px-5 text-xs font-bold tracking-wider uppercase shadow-md transition-all disabled:cursor-not-allowed disabled:shadow-none",
                submitDisabled
                  ? "bg-slate-100 text-slate-400"
                  : linkStage
                    ? "bg-emerald-600 text-white shadow-emerald-600/20 hover:bg-emerald-700"
                    : hasRevision
                      ? "bg-rose-600 text-white shadow-rose-600/20 hover:bg-rose-700"
                      : "bg-brand-primary text-white shadow-indigo-600/20 hover:bg-indigo-600",
              )}
            >
              {linkStage ? <Link2 size={15} /> : hasRevision ? <RefreshCw size={15} /> : publishedUrl.trim() && !videoFile && !downloadUrl.trim() && canSubmitVideo ? <Link2 size={15} /> : <CheckCircle2 size={15} />}
              {linkStage
                ? (isPublished ? tp("savePublishedLink") : tp("sendPublishedLink"))
                : hasRevision
                  ? tp("sendNewVersionNumbered", {
                      n: canSubmitVideo ? nextVideoVersion : nextScriptVersion,
                    })
                  : canSubmitScript && stagedFlow
                    ? tp("sendScriptForReview")
                    : publishedUrl.trim() && !videoFile && !downloadUrl.trim() && canSubmitVideo
                      ? tp("sendPublishedLink")
                      : tp("sendForReview")}
            </button>
            ) : null}
            </div>
          </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
