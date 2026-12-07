"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Archive,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Filter,
  Calendar,
  History,
  Inbox,
  LayoutGrid,
  LayoutList,
  Link2,
  Maximize2,
  Undo2,
  Heart,
  MessageSquare,
  Play,
  Search,
  Send,
  Table2,
  X,
} from "lucide-react";
import { AuthenticatedShell } from "@/components/AuthenticatedShell";
import { ScriptDocumentLink } from "@/components/ScriptDocumentLink";
import { Select2Field } from "@/components/Select2Field";
import { isGoogleDriveUrl } from "@/lib/google-drive";
import { safeHttpUrl } from "@/lib/safe-http-url";
import { UserAvatar } from "@/components/UserAvatar";
import { VideoLightbox } from "@/components/VideoLightbox";
import { VideoPoster } from "@/components/VideoPoster";
import { ContentReactionNote } from "@/components/ContentReactionNote";
import { alertApiError, alertConfirm, alertSuccess, alertWarning, promptContentReaction, type ContentReactionChoice } from "@/lib/alerts";
import { reactionPayload } from "@/lib/content-reaction";
import { isLivePautaType } from "@/lib/pauta-briefing";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { mediaDownloadUrl } from "@/lib/media-playback";
import { useVideoCover } from "@/lib/use-video-cover";
import {
  buildDeliveryInboxFromApi,
  countByFolder,
  dateGroupKey,
  formatInboxTime,
  formatInboxPeriod,
  inboxHasMaterial,
  isOnSchedule,
  isPlaceholderSubmissionTime,
  isUnread,
  needsAction,
  matchesFolder,
  persistDeliveryArchived,
  persistDeliveryViewed,
  statusAfterView,
  type DeliveryInboxItem,
  type DeliveryStatus,
  type DeliveryMovement,
  type DeliveryVersion,
  type InboxFolder,
  type InboxQuickFilter,
  type InboxSourceFilter,
  type InboxViewMode,
} from "@/lib/delivery-inbox";
import { intlLocale, normalizeLocale } from "@/i18n/locales";
import { calendarDateKey, isoToday } from "@/lib/delivery-date";
import type { Company } from "@/lib/types";
import { useAuth } from "@/lib/use-auth";

const AGENCY_COMPANY_KEY = "rocktz.deliveries.agencyCompany";
const ALL_COMPANIES = "all";
const GALLERY_IMAGE_FILE = /\.(jpe?g|png|gif|webp|avif|heic|svg)(\?|#|$)/i;
const GALLERY_VIDEO_FILE = /\.(mp4|mov|webm|m4v|mkv|qt)(\?|#|$)/i;

function GalleryCardPreview({ src, still }: { src: string; still: string | null }) {
  const poster = useVideoCover(src).url;

  return (
    <div className="absolute inset-0 bg-slate-900">
      {still ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={still} alt="" decoding="async" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
      ) : null}
      {poster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={poster} alt="" decoding="async" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
      ) : null}
    </div>
  );
}

function galleryVersion(item: DeliveryInboxItem) {
  return item.versions.find((entry) => entry.versionNumber === item.currentVersion)
    ?? item.versions[0]
    ?? null;
}

function galleryVideoSrc(item: DeliveryInboxItem) {
  if (
    item.approvalStage === "script"
    || item.contentType === "script"
    || item.contentType === "caption"
    || item.contentType === "image"
    || item.contentType === "carousel"
    || item.contentType === "link"
  ) {
    return null;
  }
  const url = galleryVersion(item)?.fileUrl?.trim();
  if (!url || GALLERY_IMAGE_FILE.test(url)) return null;
  if (item.contentType === "video" || item.contentType === "story") return url;
  if (GALLERY_VIDEO_FILE.test(url)) return url;
  return null;
}

function galleryMedia(item: DeliveryInboxItem) {
  const src = galleryVideoSrc(item);
  if (!src) return null;
  const thumb = galleryVersion(item)?.thumbnailUrl?.trim() || "";
  const still = thumb && thumb !== src && !GALLERY_VIDEO_FILE.test(thumb) ? thumb : null;
  return { src, still };
}

function galleryDayKey(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(+date)) return "";
  return isoToday(date);
}

function galleryItemDay(item: DeliveryInboxItem) {
  if (!isPlaceholderSubmissionTime(item.createdAt)) return galleryDayKey(item.createdAt);
  return calendarDateKey(item.approvalDeadline)
    || calendarDateKey(item.publicationDate)
    || (item.period && /^\d{4}-\d{2}$/.test(item.period) ? `${item.period}-01` : "");
}

function shiftIsoDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return isoToday(date);
}

function agencyCompanyKey(userId: number) {
  return `${AGENCY_COMPANY_KEY}:${userId}`;
}

function readAgencyCompany(userId: number): string {
  if (typeof window === "undefined") return ALL_COMPANIES;
  try {
    const stored = window.localStorage.getItem(agencyCompanyKey(userId));
    if (stored) return stored;
    return window.localStorage.getItem(`rocktz.recurring.agencyCompany:${userId}`) || ALL_COMPANIES;
  } catch {
    return ALL_COMPANIES;
  }
}

function inboxStatusKey(item: DeliveryInboxItem) {
  return isOnSchedule(item) ? "on_track" : item.status;
}

function inboxStatusLabelKey(item: DeliveryInboxItem) {
  if (item.status === "overdue" && item.sourceType === "campaign" && item.approvalStage === "video" && !inboxHasMaterial(item)) {
    return "content_overdue";
  }
  return inboxStatusKey(item);
}

function approvalMovements(item: DeliveryInboxItem, at: string, withPublishedLink: boolean): DeliveryMovement[] {
  const stamp = Date.now();
  if (withPublishedLink) {
    const movements: DeliveryMovement[] = [{ id: `pub-${item.id}-${stamp}`, type: "published", at }];
    if (!item.movements.some((entry) => entry.type === "video_approved")) {
      movements.push({ id: `vap-${item.id}-${stamp}`, type: "video_approved", at });
    }
    if (!item.movements.some((entry) => entry.type === "script_approved")) {
      movements.push({ id: `sap-${item.id}-${stamp}`, type: "script_approved", at });
    }
    return movements;
  }
  if (item.approvalStage === "script") {
    return [{ id: `sap-${item.id}-${stamp}`, type: "script_approved", at }];
  }
  return [{ id: `vap-${item.id}-${stamp}`, type: "video_approved", at }];
}

function statusTone(status: DeliveryStatus | "on_track") {
  switch (status) {
    case "on_track":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "pending_approval":
    case "new_version":
    case "unread":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "revision_requested":
      return "border-purple-200 bg-purple-50 text-purple-800";
    case "approved":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "overdue":
      return "border-rose-200 bg-rose-50 text-rose-800";
    case "archived":
      return "border-slate-200 bg-slate-100 text-slate-600";
    default:
      return "border-slate-200 bg-slate-50 text-slate-700";
  }
}

function DeliveriesInboxInner() {
  const user = useAuth();
  const { t, i18n } = useTranslation("app");
  const locale = intlLocale(normalizeLocale(i18n.language));
  const isAdmin = user.role === "admin";

  const [items, setItems] = useState<DeliveryInboxItem[]>([]);
  const [agencyCompanies, setAgencyCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [companyReady, setCompanyReady] = useState(!isAdmin);
  const [folder, setFolder] = useState<InboxFolder>("all");
  const [sourceFilter, setSourceFilter] = useState<InboxSourceFilter>("all");
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [quick, setQuick] = useState<InboxQuickFilter>("all");
  const [viewMode, setViewMode] = useState<InboxViewMode>("inbox");
  const [galleryFrom, setGalleryFrom] = useState("");
  const [galleryTo, setGalleryTo] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [versionId, setVersionId] = useState<string | null>(null);
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [revisionText, setRevisionText] = useState("");
  const [commentText, setCommentText] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [companiesExpanded, setCompaniesExpanded] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const reactionLock = useRef(false);
  const [publishedLinkDraft, setPublishedLinkDraft] = useState("");
  const openedFromQuery = useRef<string | null>(null);

  async function loadInbox(silent = false) {
    if (!silent) setLoading(true);
    try {
      const [campaignsRes, recurringRes] = await Promise.all([api.campaigns("?include=content"), api.recurring("?include=items")]);
      setItems(buildDeliveryInboxFromApi(campaignsRes.data, recurringRes.data));
    } catch (err) {
      await alertApiError(err);
      if (!silent) setItems([]);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  function setCompanyFilter(next: string) {
    const id = !next || next === ALL_COMPANIES ? null : next;
    setCompanyId(id);
    setSourceId(null);
    if (!isAdmin) return;
    try {
      window.localStorage.setItem(agencyCompanyKey(user.id), id ?? ALL_COMPANIES);
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    void loadInbox();
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    const stored = readAgencyCompany(user.id);
    if (stored && stored !== ALL_COMPANIES) setCompanyId(stored);
    setCompanyReady(true);
  }, [isAdmin, user.id]);

  useEffect(() => {
    if (!isAdmin) return;
    api.companies("?status=active").then((res) => setAgencyCompanies(res.data)).catch(() => undefined);
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || !companyReady || !companyId || agencyCompanies.length === 0) return;
    if (!agencyCompanies.some((company) => String(company.id) === companyId)) {
      setCompanyId(null);
      setSourceId(null);
      try {
        window.localStorage.setItem(agencyCompanyKey(user.id), ALL_COMPANIES);
      } catch {
        /* ignore */
      }
    }
  }, [isAdmin, companyReady, companyId, agencyCompanies, user.id]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "recurring") setSourceFilter("recurring");
  }, []);

  const actorName = "Rocketz";

  function participationPayload(item: DeliveryInboxItem, body: Record<string, unknown>) {
    return item.demandId ? { demand_id: item.demandId, ...body } : body;
  }

  function reactionBody(item: DeliveryInboxItem, reaction?: ContentReactionChoice | null) {
    if (!reaction) return {};
    return reactionPayload(item.approvalStage === "script" ? "script" : "video", reaction);
  }

  async function approveOnApi(item: DeliveryInboxItem, publishedLink?: string, reaction?: ContentReactionChoice | null) {
    const link = publishedLink?.trim();
    const reactionFields = reactionBody(item, reaction);
    if (item.planningItemId) {
      if (link) {
        await api.updatePlanningItem(item.planningItemId, { published_url: link, ...reactionFields });
        return;
      }
      if (item.approvalStage === "script") {
        await api.updatePlanningItem(item.planningItemId, {
          script_status: "approved",
          script_feedback: "",
          status: "in_production",
          feedback_note: "",
          ...reactionFields,
        });
        return;
      }
      if (item.approvalStage === "video") {
        await api.updatePlanningItem(item.planningItemId, {
          video_status: "approved",
          video_feedback: "",
          status: "approved",
          feedback_note: "",
          ...reactionFields,
        });
        return;
      }
      await api.updatePlanningItem(item.planningItemId, { status: "approved", feedback_note: "", ...reactionFields });
      return;
    }
    if (!item.participationId) return;
    if (link) {
      await api.updateParticipation(item.participationId, participationPayload(item, {
        published_link: link,
        delivery_status: "published",
        video_status: "approved",
        script_status: "approved",
        revision_details: "",
        script_feedback: "",
        video_feedback: "",
        ...reactionFields,
      }));
      return;
    }
    if (item.approvalStage === "script") {
      await api.updateParticipation(item.participationId, participationPayload(item, { script_status: "approved", script_feedback: "", ...reactionFields }));
      return;
    }
    await api.updateParticipation(item.participationId, participationPayload(item, {
      delivery_status: "approved",
      video_status: "approved",
      script_status: "approved",
      revision_details: "",
      script_feedback: "",
      video_feedback: "",
      ...reactionFields,
    }));
  }

  async function reviseOnApi(item: DeliveryInboxItem, note: string) {
    if (item.planningItemId) {
      if (item.approvalStage === "script") {
        await api.updatePlanningItem(item.planningItemId, {
          script_status: "revision",
          script_feedback: note,
          status: "in_production",
          feedback_note: note,
        });
        return;
      }
      if (item.approvalStage === "video") {
        await api.updatePlanningItem(item.planningItemId, {
          video_status: "revision",
          video_feedback: note,
          status: "in_production",
          feedback_note: note,
        });
        return;
      }
      await api.updatePlanningItem(item.planningItemId, { status: "in_production", feedback_note: note });
      return;
    }
    if (!item.participationId) return;
    if (item.approvalStage === "script") {
      await api.updateParticipation(item.participationId, participationPayload(item, {
        script_status: "revision",
        script_feedback: note,
        revision_details: note,
      }));
      return;
    }
    await api.updateParticipation(item.participationId, participationPayload(item, {
      delivery_status: "revision",
      video_status: "revision",
      revision_details: note,
      video_feedback: note,
    }));
  }

  const companies = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();
    for (const item of items) {
      if (item.archived) continue;
      const row = map.get(item.companyId) ?? { id: item.companyId, name: item.companyName, count: 0 };
      row.count += 1;
      map.set(item.companyId, row);
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [items]);

  const companySources = useMemo(() => {
    if (!companyId) return [];
    const map = new Map<string, { id: string; name: string; type: string; count: number }>();
    for (const item of items) {
      if (item.companyId !== companyId || item.archived) continue;
      const row = map.get(item.sourceId) ?? {
        id: item.sourceId,
        name: item.sourceName,
        type: item.sourceType,
        count: 0,
      };
      row.count += 1;
      map.set(item.sourceId, row);
    }
    return [...map.values()];
  }, [items, companyId]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const now = new Date();
    const startToday = new Date(now);
    startToday.setHours(0, 0, 0, 0);
    const weekAgo = new Date(startToday);
    weekAgo.setDate(weekAgo.getDate() - 7);

    return items
      .filter((item) => matchesFolder(item, folder))
      .filter((item) => (sourceFilter === "all" ? true : item.sourceType === sourceFilter))
      .filter((item) => (companyId ? item.companyId === companyId : true))
      .filter((item) => (sourceId ? item.sourceId === sourceId : true))
      .filter((item) => {
        if (!term) return true;
        return [
          item.creatorName,
          item.companyName,
          item.sourceName,
          item.title,
          item.brief,
          item.formatLabel,
          item.formatKey,
        ].join(" ").toLowerCase().includes(term);
      })
      .filter((item) => {
        const created = new Date(item.createdAt);
        if (quick === "pending") {
          return !isOnSchedule(item) && ["pending_approval", "new_version", "unread", "revision_requested", "overdue"].includes(item.status);
        }
        if (quick === "on_track") return isOnSchedule(item);
        if (viewMode === "gallery") return true;
        if (quick === "today") return created >= startToday;
        if (quick === "week") return created >= weekAgo;
        return true;
      })
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }, [items, folder, sourceFilter, companyId, sourceId, search, quick, viewMode]);

  const selected = filtered.find((item) => item.id === selectedId) ?? filtered[0] ?? null;
  const activeVersion =
    selected?.versions.find((v) => v.id === versionId)
    ?? selected?.versions.find((v) => v.versionNumber === selected.currentVersion)
    ?? selected?.versions[0]
    ?? null;

  useEffect(() => {
    if (loading || items.length === 0) return;
    const delivery = new URLSearchParams(window.location.search).get("delivery");
    if (!delivery || openedFromQuery.current === delivery) return;
    const item = items.find((row) => row.id === delivery);
    if (!item) return;
    openedFromQuery.current = delivery;
    setFolder("all");
    setQuick("all");
    setSearch("");
    setSourceId(null);
    setCompanyId(item.companyId);
    setSourceFilter(item.sourceType === "recurring" ? "recurring" : "campaign");
    openDelivery(item);
  }, [loading, items]);

  useEffect(() => {
    const delivery = new URLSearchParams(window.location.search).get("delivery");
    if (delivery && filtered.some((item) => item.id === delivery)) {
      if (selectedId !== delivery) setSelectedId(delivery);
      return;
    }
    if (!selectedId) {
      if (filtered[0]) setSelectedId(filtered[0].id);
      return;
    }
    if (!filtered.some((item) => item.id === selectedId)) {
      setSelectedId(filtered[0]?.id ?? null);
    }
  }, [filtered, selectedId]);

  useEffect(() => {
    if (!selected) return;
    setVersionId(selected.versions.find((v) => v.versionNumber === selected.currentVersion)?.id ?? selected.versions[0]?.id ?? null);
    setCarouselIndex(0);
    setRevisionOpen(false);
    setPublishedLinkDraft(
      selected.versions.find((v) => v.versionNumber === selected.currentVersion)?.linkUrl
        ?? selected.versions[0]?.linkUrl
        ?? "",
    );
  }, [selected?.id]);

  function patchItem(id: string, updater: (item: DeliveryInboxItem) => DeliveryInboxItem) {
    setItems((prev) => prev.map((item) => (item.id === id ? updater(item) : item)));
  }

  function openDelivery(item: DeliveryInboxItem) {
    setSelectedId(item.id);
    setMobileShowDetail(true);
    void api.markBrowserAlertSeen({ inbox_id: item.id }).catch(() => undefined);
    if (!item.viewedAt) {
      const now = new Date().toISOString();
      persistDeliveryViewed(item.id, now);
      patchItem(item.id, (row) => ({
        ...row,
        viewedAt: now,
        status: statusAfterView(row),
        activity: [
          ...row.activity,
          {
            id: `view-${Date.now()}`,
            type: "viewed",
            userName: actorName,
            message: t("deliveries.inbox.activityViewed"),
            createdAt: now,
          },
        ],
      }));
    }
  }

  async function approveSelected(withPublishedLink = false) {
    if (!selected || busy) return;
    const published = publishedLinkDraft.trim();
    let approvalReaction: ContentReactionChoice | null = null;
    if (withPublishedLink) {
      if (!published) {
        await alertWarning(t("deliveries.inbox.publishedLinkRequiredTitle"), t("deliveries.inbox.publishedLinkRequiredText"));
        return;
      }
      if (!safeHttpUrl(published)) {
        await alertWarning(t("deliveries.inbox.publishedLinkRequiredTitle"), t("deliveries.inbox.publishedLinkInvalid"));
        return;
      }
      const reaction = await promptContentReaction({
        title: t("deliveries.inbox.concludeWithLinkTitle"),
        text: t("deliveries.inbox.concludeWithLinkText"),
        confirmText: t("deliveries.inbox.concludeWithLink"),
        liked: Boolean(selected.liked),
        message: selected.reactionMessage ?? "",
      });
      if (!reaction) return;
      approvalReaction = reaction;
    } else {
      const isScriptStage = selected.approvalStage === "script";
      const reaction = await promptContentReaction({
        title: isScriptStage ? t("deliveries.inbox.approveScriptTitle") : t("deliveries.inbox.approveConfirmTitle"),
        text: isScriptStage ? t("deliveries.inbox.approveScriptText") : t("deliveries.inbox.approveConfirmText"),
        confirmText: t("deliveries.inbox.approve"),
        liked: Boolean(selected.liked),
        message: selected.reactionMessage ?? "",
      });
      if (!reaction) return;
      approvalReaction = reaction;
    }
    setBusy(true);
    try {
      await approveOnApi(selected, withPublishedLink ? published : undefined, approvalReaction);
      const now = new Date().toISOString();
      const isScriptStage = !withPublishedLink && selected.approvalStage === "script";
      patchItem(selected.id, (row) => ({
        ...row,
        status: "approved",
        viewedAt: row.viewedAt ?? now,
        liked: approvalReaction?.liked ?? row.liked,
        reactionMessage: approvalReaction?.message ?? row.reactionMessage,
        movements: [...approvalMovements(row, now, withPublishedLink), ...row.movements],
      }));
      await alertSuccess(
        withPublishedLink
          ? t("deliveries.inbox.concludedWithLinkOk")
          : isScriptStage
            ? t("deliveries.inbox.scriptApprovedWaiting")
            : t("deliveries.inbox.approvedOk"),
      );
      setPublishedLinkDraft("");
      const idx = filtered.findIndex((item) => item.id === selected.id);
      const next = filtered[idx + 1] ?? filtered[idx - 1] ?? null;
      if (next) openDelivery(next);
      void loadInbox(true);
    } catch (err) {
      await alertApiError(err);
    } finally {
      setBusy(false);
    }
  }

  async function writeReaction(item: DeliveryInboxItem, reaction: ContentReactionChoice) {
    const body = reactionBody(item, reaction);
    if (item.planningItemId) {
      await api.updatePlanningItem(item.planningItemId, body);
      return;
    }
    if (item.participationId) {
      await api.updateParticipation(item.participationId, participationPayload(item, body));
    }
  }

  async function saveReaction(item: DeliveryInboxItem) {
    if (reactionLock.current) return;
    reactionLock.current = true;
    try {
    const existing = item.reactionMessage ?? "";
    if (item.liked) {
      patchItem(item.id, (row) => ({ ...row, liked: false }));
      setBusy(true);
      try {
        await writeReaction(item, { liked: false, message: existing });
        await alertSuccess(t("contentReaction.saved"));
      } catch (err) {
        patchItem(item.id, (row) => ({ ...row, liked: true, reactionMessage: existing }));
        await alertApiError(err);
      } finally {
        setBusy(false);
      }
      return;
    }

    patchItem(item.id, (row) => ({ ...row, liked: true }));
    setBusy(true);
    try {
      await writeReaction(item, { liked: true, message: existing });
    } catch (err) {
      patchItem(item.id, (row) => ({ ...row, liked: Boolean(item.liked), reactionMessage: existing }));
      await alertApiError(err);
      return;
    } finally {
      setBusy(false);
    }

    const reaction = await promptContentReaction({
      title: t("contentReaction.editTitle"),
      text: t("contentReaction.editText"),
      confirmText: t("contentReaction.save"),
      cancelText: t("contentReaction.dismiss"),
      liked: true,
      message: existing,
      keepOnDismiss: true,
    });
    if (!reaction || reaction.dismissed) {
      if (reaction?.dismissed && !reaction.liked) {
        patchItem(item.id, (row) => ({ ...row, liked: false }));
        setBusy(true);
        try {
          await writeReaction(item, { liked: false, message: existing });
        } catch (err) {
          patchItem(item.id, (row) => ({ ...row, liked: true, reactionMessage: existing }));
          await alertApiError(err);
        } finally {
          setBusy(false);
        }
      }
      return;
    }
    if (reaction.liked && reaction.message.trim() === existing.trim()) return;

    patchItem(item.id, (row) => ({
      ...row,
      liked: reaction.liked,
      reactionMessage: reaction.message,
    }));
    setBusy(true);
    try {
      await writeReaction(item, reaction);
      await alertSuccess(t("contentReaction.saved"));
    } catch (err) {
      patchItem(item.id, (row) => ({ ...row, liked: true, reactionMessage: existing }));
      await alertApiError(err);
    } finally {
      setBusy(false);
    }
    } finally {
      reactionLock.current = false;
    }
  }

  async function concludeWithoutLink() {
    if (!selected || busy) return;
    const recurringLive = isLivePautaType(selected.formatKey) && Boolean(selected.planningItemId);
    const campaignDelivery = selected.sourceType === "campaign" && Boolean(selected.participationId);
    if (!recurringLive && !campaignDelivery) return;
    if (!(await alertConfirm(
      t("deliveries.inbox.concludeWithoutLinkTitle"),
      t("deliveries.inbox.concludeWithoutLinkText"),
      t("deliveries.inbox.concludeWithoutLink"),
    ))) return;
    setBusy(true);
    try {
      if (recurringLive && selected.planningItemId) {
        await api.updatePlanningItem(selected.planningItemId, {
          status: "published",
          approval_flow: "live_link",
          script_status: "approved",
          video_status: "approved",
          script_feedback: "",
          video_feedback: "",
          feedback_note: "",
        });
      } else if (selected.participationId) {
        await api.updateParticipation(selected.participationId, participationPayload(selected, {
          delivery_status: "published",
          video_status: "approved",
          script_status: "approved",
          revision_details: "",
          script_feedback: "",
          video_feedback: "",
        }));
      }
      const now = new Date().toISOString();
      patchItem(selected.id, (row) => ({
        ...row,
        status: "approved",
        movements: [{ id: `pub-${row.id}-${Date.now()}`, type: "published", at: now }, ...row.movements],
      }));
      await alertSuccess(t("deliveries.inbox.concludedWithoutLinkOk"));
      void loadInbox(true);
    } catch (err) {
      await alertApiError(err);
    } finally {
      setBusy(false);
    }
  }

  async function revertConclusion() {
    if (!selected || busy) return;
    if (!(await alertConfirm(
      t("campaignDetail.revertConclusionTitle"),
      t("campaignDetail.revertConclusionText"),
      t("campaignDetail.revertConclusion"),
    ))) return;
    setBusy(true);
    try {
      if (selected.planningItemId) {
        await api.updatePlanningItem(selected.planningItemId, { revert_publication: true });
      } else if (selected.participationId) {
        await api.updateParticipation(selected.participationId, participationPayload(selected, { revert_publication: true }));
      } else {
        return;
      }
      await alertSuccess(t("campaignDetail.revertConclusionOk"));
      void loadInbox(true);
    } catch (err) {
      await alertApiError(err);
    } finally {
      setBusy(false);
    }
  }

  async function sendRevision() {
    if (!selected || !revisionText.trim()) {
      await alertWarning(t("deliveries.inbox.revisionRequiredTitle"), t("deliveries.inbox.revisionRequiredText"));
      return;
    }
    if (busy) return;
    setBusy(true);
    const note = revisionText.trim();
    try {
      await reviseOnApi(selected, note);
      const now = new Date().toISOString();
      patchItem(selected.id, (row) => ({
        ...row,
        status: "revision_requested",
        movements: [
          {
            id: `rev-${Date.now()}`,
            type: row.approvalStage === "script" ? "script_revision" : "video_revision",
            at: now,
            note,
          },
          ...row.movements,
        ],
        revisions: [
          ...(row.revisions ?? []),
          {
            id: `rev-${Date.now()}`,
            stage: row.approvalStage === "script" ? "script" : "video",
            note,
            requestedAt: now,
          },
        ],
      }));
      setRevisionText("");
      setRevisionOpen(false);
      await alertSuccess(t("deliveries.inbox.revisionSent"));
      void loadInbox(true);
    } catch (err) {
      await alertApiError(err);
    } finally {
      setBusy(false);
    }
  }

  async function addComment() {
    if (!selected || !commentText.trim()) return;
    const now = new Date().toISOString();
    patchItem(selected.id, (row) => ({
      ...row,
      activity: [
        ...row.activity,
        {
          id: `cm-${Date.now()}`,
          type: "comment",
          userName: actorName,
          message: commentText.trim(),
          createdAt: now,
        },
      ],
    }));
    setCommentText("");
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function bulkMarkRead() {
    const now = new Date().toISOString();
    setItems((prev) => prev.map((item) => {
      if (!selectedIds.includes(item.id)) return item;
      persistDeliveryViewed(item.id, item.viewedAt ?? now);
      void api.markBrowserAlertSeen({ inbox_id: item.id }).catch(() => undefined);
      return {
        ...item,
        viewedAt: item.viewedAt ?? now,
        status: statusAfterView(item),
      };
    }));
    setSelectedIds([]);
  }

  async function bulkArchive() {
    setItems((prev) => prev.map((item) => {
      if (!selectedIds.includes(item.id)) return item;
      persistDeliveryArchived(item.id, true);
      return { ...item, archived: true, status: "archived" };
    }));
    setSelectedIds([]);
  }

  async function bulkApprove() {
    const targets = items.filter((item) => selectedIds.includes(item.id) && inboxHasMaterial(item));
    if (!targets.length) {
      await alertWarning(t("deliveries.inbox.submissionEmptyTitle"), t("deliveries.inbox.awaitingVideoHint"));
      return;
    }
    if (!(await alertConfirm(t("deliveries.inbox.approveConfirmTitle"), t("deliveries.inbox.bulkApproveText"), t("deliveries.inbox.approve")))) return;
    if (busy) return;
    setBusy(true);
    const now = new Date().toISOString();
    const targetIds = new Set(targets.map((item) => item.id));
    try {
      for (const item of targets) {
        await approveOnApi(item);
      }
      setItems((prev) => prev.map((item) => (
        targetIds.has(item.id)
          ? {
              ...item,
              status: "approved",
              viewedAt: item.viewedAt ?? now,
              movements: [...approvalMovements(item, now, false), ...item.movements],
            }
          : item
      )));
      setSelectedIds([]);
      await alertSuccess(t("deliveries.inbox.approvedOk"));
      void loadInbox(true);
    } catch (err) {
      await alertApiError(err);
    } finally {
      setBusy(false);
    }
  }

  const grouped = useMemo(() => {
    const groups: Record<"waiting" | "today" | "yesterday" | "week" | "older", DeliveryInboxItem[]> = {
      waiting: [],
      today: [],
      yesterday: [],
      week: [],
      older: [],
    };
    for (const item of filtered) {
      const group = isPlaceholderSubmissionTime(item.createdAt) && !inboxHasMaterial(item)
        ? "waiting"
        : dateGroupKey(item.createdAt);
      groups[group].push(item);
    }
    return groups;
  }, [filtered]);

  const companyScoped = useMemo(
    () => (companyId ? items.filter((item) => item.companyId === companyId) : items),
    [items, companyId],
  );

  const summary = {
    all: countByFolder(companyScoped, "all"),
    pending: countByFolder(companyScoped, "pending_approval"),
    revision: countByFolder(companyScoped, "revision_requested"),
    unread: countByFolder(companyScoped, "unread"),
    overdue: countByFolder(companyScoped, "overdue"),
  };

  const pendingBySource = useMemo(() => {
    const waiting = companyScoped.filter((item) => matchesFolder(item, "pending_approval"));
    return {
      all: waiting.length,
      campaign: waiting.filter((item) => item.sourceType === "campaign").length,
      recurring: waiting.filter((item) => item.sourceType === "recurring").length,
    };
  }, [companyScoped]);

  const visibleCompanies = companiesExpanded ? companies : companies.slice(0, 4);
  const extraFiltersActive = sourceId !== null;
  const activeExtraCount = sourceId !== null ? 1 : 0;
  const companyOptions = [
    { value: ALL_COMPANIES, label: t("deliveries.inbox.allCompanies") },
    ...agencyCompanies.map((company) => ({ value: String(company.id), label: company.name })),
  ];

  if (loading || !companyReady) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3">
        <div className="h-10 w-10 animate-spin rounded-full border-t-2 border-b-2 border-brand-primary" />
        <p className="m-0 text-sm font-medium text-slate-500">{t("deliveries.inbox.loading")}</p>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100dvh-var(--app-header-h)-var(--app-bottom-nav-h)-1.5rem)] flex-col gap-3 overflow-hidden sm:h-[calc(100dvh-var(--app-header-h)-var(--app-bottom-nav-h)-2.5rem)] lg:h-[calc(100dvh-var(--app-header-h)-5rem)]">
      <header className="flex shrink-0 flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-2 text-xs font-bold tracking-wider text-brand-primary uppercase">
            <Inbox size={14} className="shrink-0" /> {t("deliveries.inbox.eyebrow")}
          </div>
          <h1 className="m-0 text-xl font-bold tracking-tight text-[#0F172A] sm:text-[28px]">{t("deliveries.inbox.title")}</h1>
          <p className="mt-1 max-w-2xl text-[14px] text-[#64748B]">{t("deliveries.inbox.subtitle")}</p>
        </div>
        <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row sm:items-end">
          {isAdmin ? (
            <label className="flex w-full flex-col gap-1 sm:w-56">
              <span className="text-[10px] font-extrabold tracking-wider text-slate-500 uppercase">{t("deliveries.inbox.selectCompany")}</span>
              <Select2Field
                theme="light"
                searchable
                placeholder={t("deliveries.inbox.companyPh")}
                value={companyId ?? ALL_COMPANIES}
                options={companyOptions}
                onChange={setCompanyFilter}
              />
            </label>
          ) : null}
        <button
          type="button"
          onClick={() => void alertWarning(t("deliveries.inbox.newDeliveryTitle"), t("deliveries.inbox.newDeliveryHint"))}
          className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-bold text-white shadow-lg shadow-indigo-200 transition-all hover:bg-indigo-600 active:scale-95"
        >
          + {t("deliveries.inbox.newDelivery")}
        </button>
        </div>
      </header>

      <div className="flex shrink-0 flex-col gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative min-w-[10rem] flex-1">
            <Search size={13} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("deliveries.inbox.searchPh")}
              className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pr-2 pl-8 text-xs outline-none focus:border-brand-primary focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-0.5">
            {([
              ["all", t("deliveries.inbox.quickAll")],
              ["pending", t("deliveries.inbox.quickPending")],
              ["on_track", t("deliveries.inbox.quickOnTrack")],
              ["today", t("deliveries.inbox.quickToday")],
              ["week", t("deliveries.inbox.quickWeek")],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setQuick(key)}
                className={cn("rounded-md px-2 py-1 text-[10px] font-bold whitespace-nowrap", quick === key ? "bg-indigo-100 text-indigo-700" : "text-slate-500 hover:bg-slate-100")}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[10px] font-bold",
              filtersOpen || extraFiltersActive ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-white",
            )}
          >
            <Filter size={12} />
            {t("deliveries.inbox.filters")}
            {extraFiltersActive ? <span className="rounded-full bg-indigo-600 px-1.5 text-[9px] text-white">{activeExtraCount}</span> : null}
            <ChevronDown size={12} className={cn("transition", filtersOpen && "rotate-180")} />
          </button>

          <div className="flex shrink-0 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            <button type="button" onClick={() => setViewMode("inbox")} className={cn("inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold", viewMode === "inbox" ? "bg-white text-brand-primary shadow-sm" : "text-slate-500")}>
              <Inbox size={12} /> {t("deliveries.inbox.modeInbox")}
            </button>
            <button type="button" onClick={() => setViewMode("table")} className={cn("inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold", viewMode === "table" ? "bg-white text-brand-primary shadow-sm" : "text-slate-500")}>
              <Table2 size={12} /> {t("deliveries.inbox.modeTable")}
            </button>
            <button type="button" onClick={() => setViewMode("gallery")} className={cn("inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold", viewMode === "gallery" ? "bg-white text-brand-primary shadow-sm" : "text-slate-500")}>
              <LayoutGrid size={12} /> {t("deliveries.inbox.modeGallery")}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-[9px] font-extrabold tracking-wider text-slate-400 uppercase">{t("deliveries.inbox.type")}</span>
          {([
            ["all", t("deliveries.inbox.typeAll")],
            ["campaign", t("deliveries.inbox.typeCampaign")],
            ["recurring", t("deliveries.inbox.typeRecurring")],
          ] as const).map(([key, label]) => (
            <Chip
              key={key}
              label={label}
              count={pendingBySource[key]}
              notify
              active={sourceFilter === key}
              onClick={() => { setSourceFilter(key); setSourceId(null); }}
            />
          ))}
        </div>

        <div className="flex gap-1 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {([
            ["all", summary.all, t("deliveries.inbox.statAll")],
            ["pending_approval", summary.pending, t("deliveries.inbox.statPending")],
            ["revision_requested", summary.revision, t("deliveries.inbox.statRevision")],
            ["unread", summary.unread, t("deliveries.inbox.statUnread")],
            ["overdue", summary.overdue, t("deliveries.inbox.statOverdue")],
            ["on_track", countByFolder(companyScoped, "on_track"), t("deliveries.inbox.quickOnTrack")],
            ["approved", countByFolder(companyScoped, "approved"), t("deliveries.inbox.folder.approved")],
            ["archived", countByFolder(companyScoped, "archived"), t("deliveries.inbox.folder.archived")],
          ] as const).map(([key, count, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFolder(key)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap transition",
                folder === key ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-white",
              )}
            >
              <span className="font-black text-slate-900">{count}</span>
              {label}
            </button>
          ))}
        </div>

        {filtersOpen ? (
          <div className="space-y-1.5 border-t border-slate-100 pt-1.5">
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-[9px] font-extrabold tracking-wider text-slate-400 uppercase">{t("deliveries.inbox.companies")}</span>
              <Chip
                label={t("deliveries.inbox.allCompanies")}
                active={!companyId}
                onClick={() => setCompanyFilter(ALL_COMPANIES)}
              />
              {visibleCompanies.map((company) => (
                <Chip
                  key={company.id}
                  label={company.name}
                  count={company.count}
                  active={companyId === company.id}
                  onClick={() => setCompanyFilter(company.id)}
                />
              ))}
              {companies.length > 4 ? (
                <button type="button" onClick={() => setCompaniesExpanded((v) => !v)} className="rounded-lg px-2 py-0.5 text-[10px] font-bold text-indigo-600 hover:underline">
                  {companiesExpanded ? t("deliveries.inbox.showLess") : t("deliveries.inbox.viewAll")}
                </button>
              ) : null}
            </div>

            {companyId ? (
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 text-[9px] font-extrabold tracking-wider text-slate-400 uppercase">{t("deliveries.inbox.campaignsWorks")}</span>
                <Chip
                  label={t("deliveries.inbox.allFromCompany")}
                  active={!sourceId}
                  onClick={() => setSourceId(null)}
                />
                {companySources.map((source) => (
                  <Chip
                    key={source.id}
                    label={source.name}
                    count={source.count}
                    active={sourceId === source.id}
                    onClick={() => setSourceId(source.id)}
                  />
                ))}
              </div>
            ) : null}

            {extraFiltersActive ? (
              <button
                type="button"
                onClick={() => {
                  setSourceFilter("all");
                  setSourceId(null);
                  setQuick("all");
                }}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 hover:text-indigo-600"
              >
                <X size={11} /> {t("deliveries.inbox.clearFilters")}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {selectedIds.length > 0 ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-800">
          <span>{t("deliveries.inbox.selectedCount", { count: selectedIds.length })}</span>
          <button type="button" onClick={() => void bulkMarkRead()} className="rounded-lg bg-white px-2.5 py-1 hover:bg-indigo-100">{t("deliveries.inbox.markRead")}</button>
          <button type="button" onClick={() => void bulkApprove()} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-white hover:bg-emerald-700">{t("deliveries.inbox.approve")}</button>
          <button type="button" onClick={() => void bulkArchive()} className="rounded-lg bg-white px-2.5 py-1 hover:bg-indigo-100">{t("deliveries.inbox.archive")}</button>
          <button type="button" onClick={() => setSelectedIds([])} className="ml-auto text-indigo-600">{t("deliveries.inbox.clearSelection")}</button>
        </div>
      ) : null}

      {viewMode === "table" ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <TableView
            items={filtered}
            selectedId={selected?.id ?? null}
            selectedIds={selectedIds}
            locale={locale}
            onOpen={openDelivery}
            onToggle={toggleSelect}
            t={t}
          />
        </div>
      ) : viewMode === "gallery" ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <GalleryView
            items={filtered}
            locale={locale}
            from={galleryFrom}
            to={galleryTo}
            onFrom={setGalleryFrom}
            onTo={setGalleryTo}
            onOpen={(item) => {
              setViewMode("inbox");
              openDelivery(item);
            }}
            t={t}
          />
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] xl:grid-cols-[minmax(340px,420px)_minmax(0,1fr)]">
          <section className={cn("flex min-h-0 flex-col overflow-hidden border-b border-slate-200 lg:border-r lg:border-b-0", mobileShowDetail && selected ? "hidden lg:flex" : "flex")}>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {filtered.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-16 text-center">
                  <Inbox size={28} className="text-slate-300" />
                  <p className="m-0 text-sm font-bold text-slate-700">{t("deliveries.inbox.emptyTitle")}</p>
                  <p className="m-0 text-xs text-slate-400">{t("deliveries.inbox.emptyHint")}</p>
                </div>
              ) : (
                (["waiting", "today", "yesterday", "week", "older"] as const).map((group) => (
                  grouped[group].length ? (
                    <div key={group}>
                      <div className="sticky top-0 z-10 border-b border-slate-100 bg-slate-50/95 px-3 py-1.5 text-[10px] font-extrabold tracking-wider text-slate-500 uppercase backdrop-blur">
                        {t(`deliveries.inbox.group.${group}`)}
                      </div>
                      {grouped[group].map((item) => (
                        <InboxRow
                          key={item.id}
                          item={item}
                          active={selected?.id === item.id}
                          checked={selectedIds.includes(item.id)}
                          locale={locale}
                          onOpen={() => openDelivery(item)}
                          onToggle={() => toggleSelect(item.id)}
                          t={t}
                        />
                      ))}
                    </div>
                  ) : null
                ))
              )}
            </div>
          </section>

          <section className={cn("min-h-0 w-full min-w-0 flex-col overflow-hidden", mobileShowDetail && selected ? "flex" : "hidden lg:flex")}>
            {selected && activeVersion ? (
              <ReadingPane
                item={selected}
                version={activeVersion}
                locale={locale}
                revisionOpen={revisionOpen}
                revisionText={revisionText}
                commentText={commentText}
                detailsOpen={detailsOpen}
                carouselIndex={carouselIndex}
                publishedLink={publishedLinkDraft}
                onPublishedLinkChange={setPublishedLinkDraft}
                onBack={() => setMobileShowDetail(false)}
                onVersion={(id) => setVersionId(id)}
                onApprove={() => void approveSelected(false)}
                onReact={() => { if (selected) void saveReaction(selected); }}
                onConcludeWithLink={() => void approveSelected(true)}
                onConcludeWithoutLink={() => void concludeWithoutLink()}
                onRevertConclusion={() => void revertConclusion()}
                onToggleRevision={() => setRevisionOpen((v) => !v)}
                onRevisionText={setRevisionText}
                onSendRevision={() => void sendRevision()}
                onCommentText={setCommentText}
                onSendComment={() => void addComment()}
                onToggleDetails={() => setDetailsOpen((v) => !v)}
                onCarouselIndex={setCarouselIndex}
                onNext={() => {
                  const idx = filtered.findIndex((item) => item.id === selected.id);
                  const next = filtered[idx + 1];
                  if (next) openDelivery(next);
                }}
                t={t}
              />
            ) : (
              <div className="flex h-full min-h-48 flex-col items-center justify-center gap-2 p-8 text-center text-slate-400">
                <LayoutList size={32} />
                <p className="m-0 text-sm font-bold text-slate-600">{t("deliveries.inbox.selectHint")}</p>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function Chip({
  label,
  count,
  notify = false,
  active,
  onClick,
}: {
  label: string;
  count?: number;
  notify?: boolean;
  active?: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation("app");
  const showCount = typeof count === "number" && (notify ? count > 0 : true);
  return (
    <button
      type="button"
      onClick={onClick}
      title={notify && count ? t("deliveries.inbox.pendingNotify", { count }) : undefined}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap transition",
        active ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-white",
      )}
    >
      <span className="truncate">{label}</span>
      {showCount ? (
        <span className={cn(
          "shrink-0 font-black",
          notify ? "rounded-full bg-amber-500 px-1.5 text-[9px] text-white" : "text-[10px] text-slate-400",
        )}
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}

function inboxFormatLabel(item: DeliveryInboxItem, t: (key: string, opts?: Record<string, unknown>) => string) {
  if (item.demandPosition && item.formatKey) {
    return t("campaignDetail.demandTitle", {
      format: t(`campaignDetail.${item.formatKey}`, { defaultValue: item.formatLabel }),
      n: item.demandPosition,
      total: item.demandTotal ?? item.demandPosition,
    });
  }
  if (item.formatKey) return String(t(`recurring.shortFormats.${item.formatKey}`, { defaultValue: item.formatLabel }));
  return item.formatLabel;
}

function campaignOrigin(item: DeliveryInboxItem, t: (key: string, opts?: Record<string, unknown>) => string) {
  if (item.sourceType !== "campaign" || !item.demandId || !item.sourceName) return null;
  return t("deliveries.inbox.fromCampaign", { name: item.sourceName });
}

function inboxHeading(item: DeliveryInboxItem, t: (key: string, opts?: Record<string, unknown>) => string) {
  if (item.demandPosition) return String(inboxFormatLabel(item, t));
  const named = item.title.trim();
  if (named) return named;
  const key = item.formatKey || item.formatLabel;
  const short = t(`recurring.shortFormats.${key}`, { defaultValue: "" });
  if (short) return String(short);
  return t(`deliveries.inbox.content.${item.contentType}`);
}

function inboxStageLabel(item: DeliveryInboxItem, t: (key: string, opts?: Record<string, unknown>) => string) {
  if (!item.stagePart || !item.stageTotal) return null;
  return t("deliveries.inbox.stageCompact", {
    part: item.stagePart,
    total: item.stageTotal,
    label: item.approvalStage === "script" ? t("deliveries.inbox.stageScript") : t("deliveries.inbox.stageVideo"),
  });
}

function InboxRow({
  item,
  active,
  checked,
  locale,
  onOpen,
  onToggle,
  t,
}: {
  item: DeliveryInboxItem;
  active: boolean;
  checked: boolean;
  locale: string;
  onOpen: () => void;
  onToggle: () => void;
  t: (key: string, opts?: Record<string, unknown>) => string;
}) {
  const unread = isUnread(item) && !isOnSchedule(item);
  const actionNeeded = needsAction(item);
  const heading = inboxHeading(item, t);
  const stage = inboxStageLabel(item, t);
  const period = formatInboxPeriod(item.period, locale);
  const origin = campaignOrigin(item, t);
  return (
    <div
      className={cn(
        "relative flex cursor-pointer gap-2 border-b border-slate-100 px-2 py-2.5 transition hover:bg-slate-50",
        active && "bg-indigo-50/70",
        unread && "bg-violet-50/70",
        actionNeeded && !active && "bg-amber-50/40",
        actionNeeded && "border-l-[3px] border-l-amber-500 pl-[5px]",
      )}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter") onOpen(); }}
      role="button"
      tabIndex={0}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => { e.stopPropagation(); onToggle(); }}
        onClick={(e) => e.stopPropagation()}
        className="mt-2 h-3.5 w-3.5 shrink-0 accent-indigo-600"
      />
      <div className="relative mt-0.5 shrink-0">
        <UserAvatar src={item.creatorPhoto} name={item.creatorName} size="custom" shape="circle" className="h-8 w-8" textClassName="text-[10px]" />
        {unread ? <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-violet-600 ring-2 ring-white" /> : null}
        {actionNeeded ? <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white" /> : null}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <span className={cn("truncate text-[12px] text-slate-800", unread || actionNeeded ? "font-black" : "font-bold")}>{item.creatorName}</span>
          {isPlaceholderSubmissionTime(item.createdAt) ? null : (
            <span className="shrink-0 text-[10px] font-semibold text-slate-400">
              {dateGroupKey(item.createdAt) === "today" || dateGroupKey(item.createdAt) === "yesterday"
                ? `${dateGroupKey(item.createdAt) === "today" ? t("deliveries.inbox.todayShort") : t("deliveries.inbox.yesterdayShort")} ${formatInboxTime(item.createdAt, locale)}`
                : formatInboxTime(item.createdAt, locale)}
            </span>
          )}
        </div>
        <p className="m-0 truncate text-[10px] text-slate-500">
          {item.companyName}{origin ? "" : ` · ${item.sourceName}`}
          {period ? ` · ${period}` : ""}
        </p>
        {origin ? <p className="m-0 truncate text-[10px] font-extrabold text-indigo-700">{origin}</p> : null}
        <p className={cn("m-0 truncate text-[13px] text-slate-900", unread || actionNeeded ? "font-extrabold" : "font-semibold")}>{heading}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px]">
          {stage ? <span className="font-bold text-indigo-700">{stage}</span> : null}
          {inboxHasMaterial(item) ? <span className="font-semibold text-slate-500">V{item.currentVersion}</span> : null}
          <span className={cn("rounded-full border px-1.5 py-0.5 text-[9px] font-extrabold uppercase", statusTone(inboxStatusKey(item)))}>
            {t(`deliveries.inbox.status.${inboxStatusLabelKey(item)}`)}
          </span>
          {item.liked ? <Heart size={12} className="fill-rose-500 text-rose-500" /> : null}
        </div>
      </div>
    </div>
  );
}

function ReadingPane({
  item,
  version,
  locale,
  revisionOpen,
  revisionText,
  commentText,
  detailsOpen,
  carouselIndex,
  publishedLink,
  onPublishedLinkChange,
  onBack,
  onVersion,
  onApprove,
  onReact,
  onConcludeWithLink,
  onConcludeWithoutLink,
  onRevertConclusion,
  onToggleRevision,
  onRevisionText,
  onSendRevision,
  onCommentText,
  onSendComment,
  onToggleDetails,
  onCarouselIndex,
  onNext,
  t,
}: {
  item: DeliveryInboxItem;
  version: DeliveryVersion;
  locale: string;
  revisionOpen: boolean;
  revisionText: string;
  commentText: string;
  detailsOpen: boolean;
  carouselIndex: number;
  publishedLink: string;
  onPublishedLinkChange: (value: string) => void;
  onBack: () => void;
  onVersion: (id: string) => void;
  onApprove: () => void;
  onReact: () => void;
  onConcludeWithLink: () => void;
  onConcludeWithoutLink: () => void;
  onRevertConclusion: () => void;
  onToggleRevision: () => void;
  onRevisionText: (value: string) => void;
  onSendRevision: () => void;
  onCommentText: (value: string) => void;
  onSendComment: () => void;
  onToggleDetails: () => void;
  onCarouselIndex: (value: number) => void;
  onNext: () => void;
  t: (key: string, opts?: Record<string, unknown>) => string;
}) {
  const [watching, setWatching] = useState(false);
  const images = version.imageUrls ?? (version.thumbnailUrl || version.fileUrl ? [version.thumbnailUrl || version.fileUrl!] : []);
  const isVertical = item.contentType === "video" || item.contentType === "story";
  const driveHref = isGoogleDriveUrl(version.fileUrl) ? safeHttpUrl(version.fileUrl) : undefined;
  const isScriptDoc = item.contentType === "script" || item.contentType === "caption";
  const canWatchVideo = Boolean(version.fileUrl) && !driveHref && !isScriptDoc && (item.contentType === "video" || item.contentType === "story");
  const hasMaterial = inboxHasMaterial(item);
  const awaitingVideoWithoutFile = !hasMaterial;
  const heading = inboxHeading(item, t);
  const stage = inboxStageLabel(item, t);
  const period = formatInboxPeriod(item.period, locale);
  const formatName = inboxFormatLabel(item, t);
  const origin = campaignOrigin(item, t);
  const concluded = item.movements.some((entry) => entry.type === "published");

  return (
    <>
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-y-auto overscroll-contain">
      <div className="shrink-0 border-b border-slate-100 px-4 py-3">
        <div className="flex items-start gap-3">
          <button type="button" onClick={onBack} className="mt-1 rounded-lg border border-slate-200 p-1.5 text-slate-500 lg:hidden">
            <ArrowLeft size={16} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="m-0 truncate text-[11px] font-semibold text-slate-400">
              {item.companyName}{origin ? "" : ` / ${item.sourceName}`}
              {period ? ` · ${period}` : ""}
            </p>
            {origin ? <p className="m-0 mt-1 truncate text-[11px] font-extrabold text-indigo-700">{origin}</p> : null}
            <h2 className="m-0 mt-0.5 text-lg font-black text-slate-900">{heading}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <UserAvatar src={item.creatorPhoto} name={item.creatorName} size="custom" shape="circle" className="h-7 w-7" textClassName="text-[10px]" />
              <span className="text-xs font-bold text-slate-800">{item.creatorName}</span>
              {isPlaceholderSubmissionTime(item.createdAt) ? null : (
                <span className="text-[11px] text-slate-400">
                  {t("deliveries.inbox.sentAt", { date: new Date(item.createdAt).toLocaleString(locale) })}
                </span>
              )}
              {stage ? (
                <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700">
                  {stage}
                </span>
              ) : null}
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                {hasMaterial ? `${formatName} · V${item.currentVersion}` : formatName}
              </span>
              <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase", statusTone(inboxStatusKey(item)))}>
                {t(`deliveries.inbox.status.${inboxStatusLabelKey(item)}`)}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {hasMaterial && item.status !== "approved" ? (
            <button type="button" onClick={onApprove} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-md hover:bg-emerald-700">
              <Check size={14} /> {item.approvalStage === "script" ? t("deliveries.inbox.approveScript") : t("deliveries.inbox.approve")}
            </button>
          ) : null}
          {hasMaterial ? (
            <button type="button" title={item.liked ? t("contentReaction.unlike") : t("contentReaction.like")} onClick={onReact} className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-extrabold text-rose-700 hover:bg-rose-100">
              <Heart size={14} className={item.liked ? "fill-current" : ""} /> {item.liked ? t("contentReaction.liked") : t("contentReaction.like")}
            </button>
          ) : null}
          {hasMaterial ? (
            <button type="button" onClick={onToggleRevision} className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-4 py-2.5 text-xs font-extrabold text-purple-700 hover:bg-purple-100">
              <MessageSquare size={14} /> {t("deliveries.inbox.requestRevision")}
            </button>
          ) : null}
          <button type="button" onClick={() => document.getElementById("delivery-comment")?.focus()} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-extrabold text-slate-700 hover:bg-slate-50">
            <MessageSquare size={14} /> {t("deliveries.inbox.comment")}
          </button>
          {concluded ? (
            <button type="button" onClick={onRevertConclusion} className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-extrabold text-amber-950 hover:bg-amber-100">
              <Undo2 size={14} /> {t("campaignDetail.revertConclusion")}
            </button>
          ) : null}
          {item.status === "approved" ? (
            <button type="button" onClick={onNext} className="ml-auto inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-xs font-extrabold text-indigo-700">
              {t("deliveries.inbox.nextDelivery")} <ChevronRight size={14} />
            </button>
          ) : null}
        </div>

        {item.liked || item.reactionMessage?.trim() ? (
          <div className="mt-3">
            <ContentReactionNote liked={item.liked} message={item.reactionMessage} />
          </div>
        ) : null}

        {awaitingVideoWithoutFile ? (
          <div className="mt-3 rounded-xl border border-dashed border-amber-200 bg-amber-50/80 px-4 py-3">
            <p className="m-0 text-[11px] font-extrabold tracking-wider text-amber-900 uppercase">{t("deliveries.inbox.submissionEmptyTitle")}</p>
            <p className="m-0 mt-1 text-[12px] font-medium leading-relaxed text-amber-900">{t("deliveries.inbox.awaitingVideoHint")}</p>
          </div>
        ) : null}

        {(item.sourceType === "campaign"
          ? !item.movements.some((entry) => entry.type === "published") && !version.linkUrl?.trim()
          : item.status !== "approved") ? (
          <div className="mt-3 flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
            <label className="flex items-center gap-1.5 text-[10px] font-extrabold tracking-wider text-emerald-800 uppercase">
              <Link2 size={12} /> {t("deliveries.inbox.publishedLinkLabel")}
            </label>
            <p className="m-0 text-[11px] font-medium text-emerald-900">{t("deliveries.inbox.concludeWithLinkHint")}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={publishedLink}
                onChange={(e) => onPublishedLinkChange(e.target.value)}
                placeholder={t("deliveries.inbox.publishedLinkPh")}
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand-primary"
              />
              <button
                type="button"
                onClick={onConcludeWithLink}
                disabled={!publishedLink.trim()}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold whitespace-nowrap text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
              >
                <Link2 size={14} /> {t("deliveries.inbox.concludeWithLink")}
              </button>
              {item.sourceType === "campaign" || isLivePautaType(item.formatKey) ? (
                <button
                  type="button"
                  onClick={onConcludeWithoutLink}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-xs font-extrabold whitespace-nowrap text-emerald-800 hover:bg-emerald-50"
                >
                  <Check size={14} /> {t("deliveries.inbox.concludeWithoutLink")}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {revisionOpen ? (
          <div className="mt-3 rounded-xl border border-purple-200 bg-purple-50/50 p-3">
            <h4 className="m-0 text-sm font-black text-purple-900">{t("deliveries.inbox.revisionTitle")}</h4>
            <textarea
              value={revisionText}
              onChange={(e) => onRevisionText(e.target.value)}
              rows={3}
              placeholder={t("deliveries.inbox.revisionPh")}
              className="mt-2 w-full rounded-lg border border-purple-200 bg-white p-3 text-sm outline-none focus:border-purple-400"
            />
            <button type="button" onClick={onSendRevision} className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-purple-700">
              <Send size={13} /> {t("deliveries.inbox.sendRevision")}
            </button>
          </div>
        ) : null}
      </div>

      <div className="space-y-5 p-4">
        {item.brief?.trim() ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
            <h3 className="m-0 text-[11px] font-extrabold tracking-wider text-amber-900 uppercase">{t("campaignDetail.demandPautaTitle")}</h3>
            <p className="m-0 mt-1.5 text-sm leading-relaxed font-medium whitespace-pre-wrap text-slate-800">{item.brief}</p>
          </div>
        ) : null}
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <h3 className="m-0 flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-slate-500 uppercase">
            <History size={13} /> {t("deliveries.inbox.movements")}
          </h3>
          {item.movements.length ? (
            <div className="mt-2 space-y-3 border-l border-slate-200 pl-3">
              {item.movements.map((entry) => (
                <div key={entry.id}>
                  <p className="m-0 text-xs font-bold text-slate-800">
                    {t(`deliveries.inbox.movement.${entry.type}`)}
                    {entry.version ? ` · V${entry.version}` : ""}
                  </p>
                  {entry.note ? <p className="m-0 mt-0.5 text-[11px] leading-relaxed font-medium whitespace-pre-wrap text-slate-600">{entry.note}</p> : null}
                  {entry.at && !isPlaceholderSubmissionTime(entry.at) ? (
                    <p className="m-0 text-[10px] text-slate-400">{new Date(entry.at).toLocaleString(locale)}</p>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="m-0 mt-2 text-[11px] font-medium text-slate-500">{t("deliveries.inbox.movementsEmpty")}</p>
          )}
        </div>
        {awaitingVideoWithoutFile ? null : (
        <>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          {canWatchVideo && version.fileUrl ? (
            <button
              type="button"
              onClick={() => setWatching(true)}
              className={cn("relative mx-auto block overflow-hidden rounded-lg bg-slate-900", isVertical ? "aspect-[9/16] w-full max-w-[260px]" : "aspect-video w-full max-w-xl")}
            >
              <VideoPoster src={version.fileUrl} className="h-full w-full" />
              <span className="absolute inset-0 flex items-center justify-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-full border border-white/50 bg-black/45 text-white shadow-lg backdrop-blur-md">
                  <Play size={24} fill="currentColor" className="translate-x-0.5" />
                </span>
              </span>
            </button>
          ) : null}

          {driveHref ? (
            <a
              href={driveHref}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-3 rounded-lg border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm font-bold text-indigo-800 hover:bg-white"
            >
              <ExternalLink size={16} className="shrink-0" />
              {t("deliveries.inbox.openDrive")}
            </a>
          ) : null}

          {item.contentType === "image" && (version.fileUrl || version.thumbnailUrl) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={version.fileUrl || version.thumbnailUrl || ""} alt={item.title} className="mx-auto max-h-[420px] rounded-lg object-contain" />
          ) : null}

          {item.contentType === "carousel" && images.length ? (
            <div className="space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={images[carouselIndex]} alt="" className="mx-auto max-h-[380px] rounded-lg object-contain" />
              <div className="flex items-center justify-center gap-2">
                <button type="button" disabled={carouselIndex <= 0} onClick={() => onCarouselIndex(carouselIndex - 1)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs disabled:opacity-40">‹</button>
                <span className="text-[11px] font-bold text-slate-500">{carouselIndex + 1}/{images.length}</span>
                <button type="button" disabled={carouselIndex >= images.length - 1} onClick={() => onCarouselIndex(carouselIndex + 1)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs disabled:opacity-40">›</button>
              </div>
            </div>
          ) : null}

          {isScriptDoc ? (
            <div className="space-y-3">
              {version.fileUrl && !driveHref ? (
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 px-4 py-3">
                  <p className="m-0 mb-1.5 text-[10px] font-extrabold tracking-wider text-indigo-800 uppercase">{t("deliveries.inbox.scriptFile")}</p>
                  <ScriptDocumentLink url={version.fileUrl} filename={version.fileName} />
                </div>
              ) : null}
              {version.scriptText || version.captionText ? (
                <pre className="m-0 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-700">
                  {version.scriptText || version.captionText}
                </pre>
              ) : !version.fileUrl && !driveHref ? (
                <pre className="m-0 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-700">—</pre>
              ) : null}
            </div>
          ) : null}

          {item.contentType === "link" && version.linkUrl ? (
            <a href={safeHttpUrl(version.linkUrl)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm font-bold text-indigo-600 hover:underline">
              <ExternalLink size={14} /> {version.linkUrl}
            </a>
          ) : null}

          {item.contentType === "file" || item.contentType === "other" ? (
            <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-4">
              <Archive size={20} className="text-slate-500" />
              <div>
                <p className="m-0 text-sm font-bold text-slate-800">{version.fileName || item.title}</p>
                <p className="m-0 text-xs text-slate-400">{t("deliveries.inbox.fileHint")}</p>
              </div>
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            {version.fileName ? <span className="font-semibold">{version.fileName}</span> : null}
            <span>{t("deliveries.inbox.versionLabel", { n: version.versionNumber })}</span>
            {version.durationLabel ? <span>{t("deliveries.inbox.duration", { value: version.durationLabel })}</span> : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {driveHref ? (
              <a href={driveHref} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-800 hover:bg-white">
                <ExternalLink size={12} /> {t("deliveries.inbox.openDrive")}
              </a>
            ) : null}
            {canWatchVideo ? (
              <>
                <button type="button" onClick={() => setWatching(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50">
                  <Play size={12} /> {t("deliveries.inbox.watch")}
                </button>
                <button type="button" onClick={() => setWatching(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50">
                  <Maximize2 size={12} /> {t("deliveries.inbox.fullscreen")}
                </button>
              </>
            ) : null}
            {version.fileUrl && !driveHref ? (
              <a href={mediaDownloadUrl(version.fileUrl)} download className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50">
                <Download size={12} /> {t("deliveries.inbox.download")}
              </a>
            ) : null}
          </div>
        </div>

        <div>
          <h3 className="m-0 text-xs font-extrabold tracking-wider text-slate-500 uppercase">{t("deliveries.inbox.versions")}</h3>
          <div className="mt-2 flex flex-col gap-1">
            {item.versions.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => onVersion(v.id)}
                className={cn(
                  "flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs",
                  version.id === v.id ? "border-indigo-300 bg-indigo-50" : "border-slate-200 bg-white hover:bg-slate-50",
                )}
              >
                <span className="font-bold text-slate-800">
                  V{v.versionNumber}
                  {v.versionNumber === item.currentVersion ? <span className="ml-2 text-[10px] font-extrabold text-indigo-600 uppercase">{t("deliveries.inbox.current")}</span> : null}
                </span>
                <span className="text-[10px] text-slate-400">{isPlaceholderSubmissionTime(v.createdAt) ? "—" : new Date(v.createdAt).toLocaleString(locale)}</span>
              </button>
            ))}
          </div>
        </div>
        </>
        )}

        <div>
          <h3 className="m-0 text-xs font-extrabold tracking-wider text-slate-500 uppercase">{t("deliveries.inbox.activity")}</h3>
          {item.activity.length ? (
            <div className="mt-2 space-y-3 border-l border-slate-200 pl-3">
              {[...item.activity].reverse().map((act) => (
                <div key={act.id}>
                  <p className="m-0 text-xs font-bold text-slate-800">{act.userName}</p>
                  <p className="m-0 text-[11px] text-slate-500">{act.message}</p>
                  {isPlaceholderSubmissionTime(act.createdAt) ? null : (
                    <p className="m-0 text-[10px] text-slate-400">{new Date(act.createdAt).toLocaleString(locale)}</p>
                  )}
                </div>
              ))}
            </div>
          ) : null}
          <div className="mt-3 flex gap-2">
            <input
              id="delivery-comment"
              value={commentText}
              onChange={(e) => onCommentText(e.target.value)}
              placeholder={t("deliveries.inbox.commentPh")}
              className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-brand-primary"
            />
            <button type="button" onClick={onSendComment} className="rounded-lg bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800">
              {t("deliveries.inbox.comment")}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200">
          <button type="button" onClick={onToggleDetails} className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-extrabold tracking-wider text-slate-500 uppercase">
            {t("deliveries.inbox.details")}
            <ChevronDown size={14} className={cn(detailsOpen && "rotate-180")} />
          </button>
          {detailsOpen ? (
            <div className="grid grid-cols-1 gap-2 border-t border-slate-100 px-3 py-3 text-xs sm:grid-cols-2">
              <Detail label={t("deliveries.inbox.detailCompany")} value={item.companyName} />
              <Detail label={t("deliveries.inbox.detailSource")} value={item.sourceName} />
              <Detail label={t("deliveries.inbox.detailCreator")} value={item.creatorName} />
              <Detail label={t("deliveries.inbox.detailType")} value={item.sourceType === "campaign" ? t("deliveries.inbox.typeCampaign") : t("deliveries.inbox.typeRecurring")} />
              <Detail label={t("deliveries.inbox.detailFormat")} value={String(inboxFormatLabel(item, t))} />
              <Detail label={t("deliveries.inbox.detailSent")} value={isPlaceholderSubmissionTime(item.createdAt) ? "—" : new Date(item.createdAt).toLocaleString(locale)} />
              <Detail label={t("deliveries.inbox.detailDeadline")} value={item.approvalDeadline ? new Date(item.approvalDeadline).toLocaleString(locale) : "—"} />
              <Detail label={t("deliveries.inbox.detailPublish")} value={item.publicationDate ? new Date(item.publicationDate).toLocaleDateString(locale) : "—"} />
              <Detail label={t("deliveries.inbox.detailOwner")} value={item.responsibleUserName} />
              <Detail label={t("deliveries.inbox.detailVersion")} value={String(item.currentVersion)} />
            </div>
          ) : null}
        </div>
      </div>
    </div>
    {watching && canWatchVideo && version.fileUrl ? (
      <VideoLightbox
        src={version.fileUrl}
        onClose={() => setWatching(false)}
        className={isVertical ? "w-full max-w-md" : "w-full max-w-4xl"}
      />
    ) : null}
    </>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="block text-[10px] font-bold tracking-wider text-slate-400 uppercase">{label}</span>
      <span className="font-semibold text-slate-800">{value}</span>
    </div>
  );
}

function GalleryView({
  items,
  locale,
  from,
  to,
  onFrom,
  onTo,
  onOpen,
  t,
}: {
  items: DeliveryInboxItem[];
  locale: string;
  from: string;
  to: string;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
  onOpen: (item: DeliveryInboxItem) => void;
  t: (key: string, opts?: Record<string, unknown>) => string;
}) {
  const [watching, setWatching] = useState<{ src: string; vertical: boolean } | null>(null);
  const today = isoToday();
  const weekFrom = shiftIsoDays(-6);
  const monthFrom = `${today.slice(0, 7)}-01`;
  const activePreset = !from && !to
    ? "all"
    : from === today && to === today
      ? "today"
      : from === weekFrom && to === today
        ? "week"
        : from === monthFrom && to === today
          ? "month"
          : null;

  const videos = useMemo(() => {
    return items.flatMap((item) => {
      const media = galleryMedia(item);
      const day = galleryItemDay(item);
      if (!media) return [];
      if (from || to) {
        if (!day) return [];
        if (from && day < from) return [];
        if (to && day > to) return [];
      }
      return [{ item, src: media.src, still: media.still, day, drive: isGoogleDriveUrl(media.src) }];
    });
  }, [items, from, to]);

  const groups = useMemo(() => {
    const map = new Map<string, typeof videos>();
    for (const row of videos) {
      const list = map.get(row.day) ?? [];
      list.push(row);
      map.set(row.day, list);
    }
    return [...map.entries()].sort((a, b) => {
      if (!a[0]) return 1;
      if (!b[0]) return -1;
      return a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0;
    });
  }, [videos]);

  function dayLabel(day: string) {
    if (!day) return t("deliveries.inbox.galleryNoDate");
    if (day === today) return t("deliveries.inbox.group.today");
    if (day === shiftIsoDays(-1)) return t("deliveries.inbox.group.yesterday");
    return new Date(`${day}T12:00:00`).toLocaleDateString(locale, {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  function watch(item: DeliveryInboxItem, src: string, drive: boolean) {
    if (drive) {
      const href = safeHttpUrl(src);
      if (href) window.open(href, "_blank", "noopener,noreferrer");
      return;
    }
    setWatching({
      src,
      vertical: item.contentType === "video" || item.contentType === "story",
    });
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex shrink-0 flex-wrap items-end gap-2 border-b border-slate-100 px-3 py-2">
        <div className="flex items-center gap-1 text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">
          <Calendar size={12} />
          {t("deliveries.inbox.colSent")}
        </div>
        {([
          ["all", t("deliveries.inbox.galleryAllDates"), "", ""],
          ["today", t("deliveries.inbox.galleryToday"), today, today],
          ["week", t("deliveries.inbox.galleryWeek"), weekFrom, today],
          ["month", t("deliveries.inbox.galleryMonth"), monthFrom, today],
        ] as const).map(([key, label, start, end]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              onFrom(start);
              onTo(end);
            }}
            className={cn(
              "rounded-md px-2 py-1 text-[10px] font-bold whitespace-nowrap",
              activePreset === key ? "bg-indigo-100 text-indigo-700" : "text-slate-500 hover:bg-slate-100",
            )}
          >
            {label}
          </button>
        ))}
        <label className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
          {t("deliveries.inbox.galleryFrom")}
          <input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => onFrom(event.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 outline-none focus:border-brand-primary"
          />
        </label>
        <label className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
          {t("deliveries.inbox.galleryTo")}
          <input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => onTo(event.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 outline-none focus:border-brand-primary"
          />
        </label>
        {from || to ? (
          <button
            type="button"
            onClick={() => {
              onFrom("");
              onTo("");
            }}
            className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 hover:text-indigo-600"
          >
            <X size={11} /> {t("deliveries.inbox.galleryClearDates")}
          </button>
        ) : null}
        <span className="ml-auto text-[10px] font-extrabold text-slate-400">
          {videos.length === 1
            ? t("deliveries.inbox.galleryVideosOne", { count: videos.length })
            : t("deliveries.inbox.galleryVideos", { count: videos.length })}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {videos.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-16 text-center">
            <Play size={28} className="text-slate-300" />
            <p className="m-0 text-sm font-bold text-slate-700">{t("deliveries.inbox.galleryEmptyTitle")}</p>
            <p className="m-0 max-w-sm text-xs text-slate-400">{t("deliveries.inbox.galleryEmptyHint")}</p>
          </div>
        ) : (
          groups.map(([day, rows]) => (
            <section key={day}>
              <div className="sticky top-0 z-10 border-b border-slate-100 bg-slate-50/95 px-3 py-1.5 text-[10px] font-extrabold tracking-wider text-slate-500 uppercase backdrop-blur">
                {dayLabel(day)}
                <span className="ml-2 font-black normal-case tracking-normal text-slate-400">· {rows.length}</span>
              </div>
              <div className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
                {rows.map(({ item, src, still, drive }) => {
                  const status = inboxStatusKey(item);
                  const heading = inboxHeading(item, t);
                  const sentAt = isPlaceholderSubmissionTime(item.createdAt)
                    ? (day
                      ? new Date(`${day}T12:00:00`).toLocaleDateString(locale, { day: "2-digit", month: "short" })
                      : "—")
                    : new Date(item.createdAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
                  return (
                    <article key={item.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                      <button
                        type="button"
                        onClick={() => watch(item, src, drive)}
                        aria-label={t("deliveries.inbox.watch")}
                        className="relative block aspect-[3/4] w-full cursor-pointer bg-slate-950"
                      >
                        {drive ? (
                          <span className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-800 text-white">
                            <ExternalLink size={22} />
                            <span className="text-[10px] font-bold uppercase">{t("deliveries.inbox.galleryDrive")}</span>
                          </span>
                        ) : (
                          <GalleryCardPreview src={src} still={still} />
                        )}
                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-slate-900 shadow">
                            <Play size={16} className="ml-0.5" />
                          </span>
                        </span>
                        <span
                          title={t(`deliveries.inbox.status.${status}`)}
                          className={cn(
                            "pointer-events-none absolute top-2 left-2 z-10 inline-flex max-w-[calc(100%-1rem)] items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-extrabold tracking-wide uppercase",
                            statusTone(status),
                          )}
                        >
                          {status === "approved" ? <Check size={10} /> : null}
                          <span className="truncate">{t(`deliveries.inbox.statusShort.${status}`)}</span>
                        </span>
                      </button>
                      <div className="space-y-1 p-2.5">
                        <p className="m-0 truncate text-xs font-bold text-slate-900">{item.creatorName}</p>
                        <p className="m-0 truncate text-[10px] font-semibold text-slate-500">{heading}</p>
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[10px] font-semibold text-slate-400">
                            {sentAt}
                            {item.currentVersion > 1 ? ` · V${item.currentVersion}` : ""}
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            {drive ? null : (
                              <a
                                href={mediaDownloadUrl(src)}
                                download
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
                              >
                                <Download size={10} />
                                {t("deliveries.inbox.galleryDownload")}
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpen(item)}
                              className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                            >
                              {t("deliveries.inbox.galleryOpen")}
                            </button>
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      {watching ? (
        <VideoLightbox
          key={watching.src}
          src={watching.src}
          onClose={() => setWatching(null)}
          className={watching.vertical ? "w-full max-w-md" : "w-full max-w-4xl"}
        />
      ) : null}
    </div>
  );
}

function TableView({
  items,
  selectedId,
  selectedIds,
  locale,
  onOpen,
  onToggle,
  t,
}: {
  items: DeliveryInboxItem[];
  selectedId: string | null;
  selectedIds: string[];
  locale: string;
  onOpen: (item: DeliveryInboxItem) => void;
  onToggle: (id: string) => void;
  t: (key: string, opts?: Record<string, unknown>) => string;
}) {
  return (
    <div className="h-full overflow-auto overscroll-contain rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="min-w-full text-left text-xs">
        <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-extrabold tracking-wider text-slate-500 uppercase">
          <tr>
            <th className="px-3 py-2" />
            <th className="px-3 py-2">{t("deliveries.inbox.colDelivery")}</th>
            <th className="px-3 py-2">{t("deliveries.inbox.colCreator")}</th>
            <th className="px-3 py-2">{t("deliveries.inbox.colCompany")}</th>
            <th className="px-3 py-2">{t("deliveries.inbox.colSource")}</th>
            <th className="px-3 py-2">{t("deliveries.inbox.colFormat")}</th>
            <th className="px-3 py-2">{t("deliveries.inbox.colSent")}</th>
            <th className="px-3 py-2">{t("deliveries.inbox.colDeadline")}</th>
            <th className="px-3 py-2">{t("deliveries.inbox.colStatus")}</th>
            <th className="px-3 py-2">{t("deliveries.inbox.colOwner")}</th>
            <th className="px-3 py-2">{t("deliveries.inbox.colActions")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className={cn("border-b border-slate-100 hover:bg-slate-50", selectedId === item.id && "bg-indigo-50/50")}>
              <td className="px-3 py-2">
                <input type="checkbox" checked={selectedIds.includes(item.id)} onChange={() => onToggle(item.id)} className="accent-indigo-600" />
              </td>
              <td className="px-3 py-2 font-bold text-slate-900">
                {inboxHeading(item, t)}
                {item.period ? <span className="ml-1 font-semibold text-slate-400">{formatInboxPeriod(item.period, locale)}</span> : null}
              </td>
              <td className="px-3 py-2">{item.creatorName}</td>
              <td className="px-3 py-2">{item.companyName}</td>
              <td className="px-3 py-2">{campaignOrigin(item, t) ?? item.sourceName}</td>
              <td className="px-3 py-2">{inboxFormatLabel(item, t)}</td>
              <td className="px-3 py-2 whitespace-nowrap">{isPlaceholderSubmissionTime(item.createdAt) ? "—" : new Date(item.createdAt).toLocaleString(locale)}</td>
              <td className="px-3 py-2 whitespace-nowrap">{item.approvalDeadline ? new Date(item.approvalDeadline).toLocaleString(locale) : "—"}</td>
              <td className="px-3 py-2">
                <span className={cn("rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase", statusTone(inboxStatusKey(item)))}>
                  {t(`deliveries.inbox.status.${inboxStatusLabelKey(item)}`)}
                </span>
              </td>
              <td className="px-3 py-2">{item.responsibleUserName}</td>
              <td className="px-3 py-2">
                <button type="button" onClick={() => onOpen(item)} className="font-bold text-indigo-600 hover:underline">{t("deliveries.inbox.open")}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CampaignDeliveriesScreen() {
  return (
    <AuthenticatedShell>
      <DeliveriesInboxInner />
    </AuthenticatedShell>
  );
}
