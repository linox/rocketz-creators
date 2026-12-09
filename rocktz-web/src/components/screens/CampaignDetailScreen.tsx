"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useTranslation } from "react-i18next";
import { BarterDeliveryBadge } from "@/components/BarterDeliveryBadge";
import { formatBankLines } from "@/lib/bank-account";
import { isGoogleDriveUrl } from "@/lib/google-drive";
import { safeHttpUrl } from "@/lib/safe-http-url";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CalendarCheck,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Clock,
  Columns2,
  Copy,
  DollarSign,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Gift,
  Heart,
  Handshake,
  History,
  Image as ImageIcon,
  Instagram,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Lock,
  Cake,
  MapPin,
  Megaphone,
  MessageCircle,
  Package,
  Play,
  Plus,
  Scale,
  ScrollText,
  Search,
  Send,
  Sparkles,
  ThumbsUp,
  TicketPercent,
  Trash2,
  Undo2,
  TrendingUp,
  UserCheck,
  Users,
  UsersRound,
  Video,
  X,
  Youtube,
} from "lucide-react";
import { AuthenticatedShell } from "@/components/AuthenticatedShell";
import { AgencyFeePercentField } from "@/components/AgencyFeePercentField";
import { BenefitCouponFields } from "@/components/BenefitCouponFields";
import { MoneyInput } from "@/components/MoneyInput";
import { ApproveAgencyCampaignModal } from "@/components/ApproveAgencyCampaignModal";
import { CampaignAudienceFields } from "@/components/CampaignAudienceFields";
import { CampaignLandingFields } from "@/components/CampaignLandingFields";
import { CampaignAgeFields } from "@/components/CampaignAgeFields";
import { CampaignApprovedLimitFields, parseApprovedLimit } from "@/components/CampaignApprovedLimitFields";
import { CampaignShippingPanel } from "@/components/CampaignShippingPanel";
import { CampaignLocationFields } from "@/components/CampaignLocationFields";
import { RegionSelect } from "@/components/GeoSelectFields";
import { CampaignAdditionalBriefing } from "@/components/CampaignAdditionalBriefing";
import { CampaignDemandsPanel } from "@/components/CampaignDemandsPanel";
import { CreatorCampaignSubmissionPanel } from "@/components/CreatorCampaignSubmissionPanel";
import { CampaignCreatorDates } from "@/components/CampaignCreatorDates";
import { CampaignCreatorDeliverables } from "@/components/CampaignCreatorDeliverables";
import { PostingProfileCards, PostingProfileNotice } from "@/components/PostingProfileCards";
import { Select2Field } from "@/components/Select2Field";
import { UserAvatar } from "@/components/UserAvatar";
import { CampaignSubmittedVideo } from "@/components/CampaignSubmittedVideo";
import { VideoLightbox } from "@/components/VideoLightbox";
import { CampaignMetricsPanel } from "@/components/CampaignMetricsPanel";
import { ScriptDocumentField } from "@/components/ScriptDocumentField";
import { ScriptDocumentLink } from "@/components/ScriptDocumentLink";
import { api } from "@/lib/api";
import { peekLaravelGet } from "@/lib/laravel";
import { agencyFeeFromBudget, currentAgencyFeePercent, parseAgencyFeePercent } from "@/lib/agency-fee";
import { isPendingAgency } from "@/lib/agency-approval";
import { ContentReactionButton, ContentReactionNotes } from "@/components/ContentReactionNote";
import { alertApiError, alertConfirm, alertSuccess, alertWarning, promptContentReaction } from "@/lib/alerts";
import { reactionPayload } from "@/lib/content-reaction";
import { cn } from "@/lib/cn";
import { usePrivacy } from "@/lib/privacy";
import { campaignAgeLabel, parseAgeLimit } from "@/lib/campaign-age";
import { benefitCouponLine, parseBenefitPercent, parseBenefitSuffix } from "@/lib/benefit-coupon";
import { creatorDeliveryLabel, demandProgress, participationHasVideo, resolvedVideoUrl } from "@/lib/campaign-demands";
import { campaignLocationLabel, DEFAULT_COUNTRY, hasRegions, moneyCurrency, normalizeCountry, normalizeRegion } from "@/lib/geo";
import { formatShippingLines } from "@/lib/shipping-address";
import { maskShippingPreview } from "@/lib/mask-sensitive";
import { SensitiveText } from "@/components/SensitiveValue";
import { integerToMask, moneyToMask, parseMoneyMask } from "@/lib/masks";
import { matchesNetworkRange, NETWORK_TIER_BOUNDS, networkSize, networkTierI18nKey, rangeFromTier, tierFromRange } from "@/lib/network-size";
import { briefingScriptDocument, parseScriptDocument, uploadScriptDocument } from "@/lib/script-document";
import { campaignCreatorDeliveryState, displayedCampaignDeliveryState, isApprovedDelivery, type ContentDeliveryState } from "@/lib/content-delivery-status";
import { effectiveCampaignDeliveryDate, isDateBeforeToday } from "@/lib/delivery-date";
import { buildDeliveryMovements, isPlaceholderSubmissionTime } from "@/lib/delivery-inbox";
import { isBrandPosting, normalizePostingProfile, type PostingProfile } from "@/lib/posting-profile";
import type { Campaign, CampaignCreator, Company, Creator, CreatorGroup } from "@/lib/types";
import { HIDDEN_CREATOR_VALUE, userHidesCreatorValues } from "@/lib/auth";
import { useAuth } from "@/lib/use-auth";
import { numericIdFromBrowser } from "@/lib/route-id";
import { intlLocale, normalizeLocale } from "@/i18n/locales";
import { mediaPublicUrl } from "@/lib/media-playback";

const STATUSES = ["briefing", "selection", "approval", "production", "published", "finished"] as const;
type Tab = "entregas" | "candidaturas" | "briefing" | "financeiro" | "metricas";
type CreatorFilter = "all" | "attention" | "owing" | "on_track" | "delivered" | "no_demand";
type CreatorPace = "owing" | "on_track" | "delivered" | "no_demand";
type AppFilter = "all" | "pending" | "approved" | "rejected" | "invited";
type CreatorLayout = "split" | "grid";
const LAYOUT_STORAGE_KEY = "rocktz.creatorLayout";

const STATUS_STYLE: Record<string, { bg: string; text: string; border: string }> = {
  pending_agency: { bg: "bg-amber-50", text: "text-amber-800", border: "border-amber-200" },
  briefing: { bg: "bg-blue-50", text: "text-blue-700", border: "border-blue-200" },
  selection: { bg: "bg-purple-50", text: "text-purple-700", border: "border-purple-200" },
  approval: { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200" },
  production: { bg: "bg-indigo-50", text: "text-indigo-700", border: "border-indigo-200" },
  published: { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200" },
  finished: { bg: "bg-slate-100", text: "text-slate-700", border: "border-slate-300" },
};

const STATUS_LABEL: Record<(typeof STATUSES)[number], string> = {
  briefing: "deliveries.statusBriefing",
  selection: "deliveries.statusSelection",
  approval: "deliveries.statusApproval",
  production: "deliveries.statusProduction",
  published: "deliveries.statusPublished",
  finished: "deliveries.statusFinished",
};

function isApproved(row: CampaignCreator) {
  return !row.application_status || row.application_status === "approved";
}

function hasNoDemand(row: CampaignCreator) {
  const type = (row.delivery_type ?? "").trim().toLowerCase();
  return !type || type.includes("sem demanda") || type.includes("no demand");
}

function countValue(value?: string | number | null) {
  return Number(value ?? 0) || 0;
}

function formatDeliverablesSummary(deliverables?: Campaign["deliverables"]) {
  if (!deliverables) return "";
  if (typeof deliverables.summary === "string" && deliverables.summary.trim()) return deliverables.summary.trim();
  const parts: string[] = [];
  const reels = countValue(deliverables.reels);
  const stories = countValue(deliverables.stories);
  const tiktok = countValue(deliverables.tiktok);
  const ugc = countValue(deliverables.ugc);
  const posts = countValue(deliverables.posts);
  const youtube = countValue(deliverables.youtube);
  const liveInstagram = countValue(deliverables.live_instagram);
  const liveTiktok = countValue(deliverables.live_tiktok);
  const liveYoutube = countValue(deliverables.live_youtube);
  const liveMeli = countValue(deliverables.live_meli);
  if (reels) parts.push(`${reels}x Reel${reels > 1 ? "s" : ""}`);
  if (stories) parts.push(`${stories}x Stories`);
  if (tiktok) parts.push(`${tiktok}x TikTok`);
  if (ugc) parts.push(`${ugc}x UGC`);
  if (posts) parts.push(`${posts}x Post${posts > 1 ? "s" : ""}`);
  if (youtube) parts.push(`${youtube}x YouTube`);
  if (liveInstagram) parts.push(`${liveInstagram}x Live Instagram`);
  if (liveTiktok) parts.push(`${liveTiktok}x Live TikTok`);
  if (liveYoutube) parts.push(`${liveYoutube}x Live YouTube`);
  if (liveMeli) parts.push(`${liveMeli}x Live Mercado Livre`);
  return parts.join(" + ");
}

function formatRange(start: string | null | undefined, end: string | null | undefined, locale: string, t: (key: string, opts?: Record<string, string>) => string) {
  if (!start && !end) return t("campaigns.noDate");
  const fmt = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(locale);
  if (start && end) return t("campaigns.dateRange", { start: fmt(start), end: fmt(end) });
  return fmt(start || end || "");
}

function deliveryLabel(state: ContentDeliveryState, t: (key: string) => string, mode: "list" | "detail" = "list") {
  if (state === "published") return t("campaignDetail.published");
  if (state === "approved") return t("campaignDetail.approved");
  if (state === "scriptRevision") return t("campaignDetail.scriptRevisionStatus");
  if (state === "videoRevision") return t("campaignDetail.videoRevisionStatus");
  if (state === "revision") return t("campaignDetail.adjustments");
  if (state === "scriptReview") return t("campaignDetail.scriptReviewStatus");
  if (state === "videoReview") return t("campaignDetail.videoReviewStatus");
  if (state === "scriptApproved") return t("campaignDetail.scriptApprovedStatus");
  if (state === "contentOverdue") return t("campaignDetail.contentOverdue");
  if (state === "sent") return mode === "detail" ? t("campaignDetail.received") : t("campaignDetail.inReview");
  return t("campaignDetail.waiting");
}

function deliveryClass(state: ContentDeliveryState) {
  if (state === "published") return "text-emerald-700";
  if (state === "approved" || state === "scriptApproved") return "text-indigo-700";
  if (state === "scriptRevision" || state === "videoRevision" || state === "revision" || state === "contentOverdue") return "text-rose-700";
  if (state === "scriptReview" || state === "videoReview" || state === "sent") return "text-amber-700";
  return "text-slate-500";
}

function hasSubmittedMaterial(row: CampaignCreator) {
  const content = row.content;
  if (content?.script?.trim()) return true;
  if (content?.script_file_url?.trim()) return true;
  if (resolvedVideoUrl(content)) return true;
  if (content?.image_url?.trim()) return true;
  const status = row.delivery_status;
  if (status === "sent" || status === "revision" || status === "approved" || status === "published") return true;
  const scriptStatus = row.script_status;
  if (scriptStatus === "submitted" || scriptStatus === "revision" || scriptStatus === "approved") return true;
  const videoStatus = row.video_status;
  if (videoStatus === "submitted" || videoStatus === "revision" || videoStatus === "approved") return true;
  return false;
}

function campaignChangeHistory(row: CampaignCreator) {
  const details = row.revision_details?.trim() || "";
  const scriptFeedback = row.script_feedback?.trim() || "";
  return buildDeliveryMovements({
    scriptStatus: row.script_status,
    videoStatus: row.video_status,
    deliveryStatus: row.delivery_status,
    scriptSubmittedAt: row.script_submitted_at,
    videoSubmittedAt: row.video_submitted_at,
    versions: row.content?.submission_versions,
    revisions: row.content?.revision_history,
    scriptFeedback: row.script_feedback,
    videoFeedback: row.video_feedback?.trim() || (details && details !== scriptFeedback ? details : ""),
    movements: row.content?.movements,
  });
}

function campaignScriptVersions(row: CampaignCreator) {
  const current = row.content?.script?.trim() || "";
  const currentFileUrl = row.content?.script_file_url || "";
  const currentFileName = row.content?.script_file_name || "";
  const byVersion = new Map<number, { version: number; script: string; submittedAt?: string; script_file_url?: string | null; script_file_name?: string | null }>();
  for (const entry of row.content?.submission_versions ?? []) {
    if (entry.stage !== "script") continue;
    const script = (entry.script || "").trim();
    const fileUrl = entry.script_file_url || "";
    if (!script && !fileUrl) continue;
    byVersion.set(entry.version, {
      version: entry.version,
      script,
      submittedAt: entry.submitted_at,
      script_file_url: entry.script_file_url,
      script_file_name: entry.script_file_name,
    });
  }
  const currentVersion = row.content?.script_version
    || (byVersion.size ? Math.max(...byVersion.keys()) : (current || currentFileUrl) ? 1 : 0);
  if ((current || currentFileUrl) && ![...byVersion.values()].some((entry) => entry.script === current && (entry.script_file_url || "") === currentFileUrl)) {
    byVersion.set(currentVersion || 1, {
      version: currentVersion || 1,
      script: current,
      submittedAt: row.script_submitted_at ?? undefined,
      script_file_url: currentFileUrl || null,
      script_file_name: currentFileName || null,
    });
  }
  return [...byVersion.values()].sort((a, b) => b.version - a.version);
}

function campaignVideoVersions(row: CampaignCreator) {
  const currentUrl = row.content?.video_url?.trim() || "";
  const byVersion = new Map<number, { version: number; url: string; submittedAt?: string; fileSize?: number | null }>();
  for (const entry of row.content?.submission_versions ?? []) {
    if (entry.stage !== "video") continue;
    const url = (entry.video_url || entry.media_url || entry.submission_url || "").trim();
    if (!url) continue;
    byVersion.set(entry.version, {
      version: entry.version,
      url,
      submittedAt: entry.submitted_at,
      fileSize: entry.video_file_size,
    });
  }
  const currentVersion = row.content?.video_version
    || (byVersion.size ? Math.max(...byVersion.keys()) : currentUrl ? 1 : 0);
  if (currentUrl && ![...byVersion.values()].some((entry) => entry.url === currentUrl)) {
    byVersion.set(currentVersion || 1, {
      version: currentVersion || 1,
      url: currentUrl,
      submittedAt: row.video_submitted_at ?? undefined,
      fileSize: row.content?.video_file_size,
    });
  }
  return [...byVersion.values()].sort((a, b) => b.version - a.version);
}

function needsAgencyAttention(row: CampaignCreator) {
  if (hasNoDemand(row)) return false;
  if (!participationHasVideo(row)) return false;
  const status = row.delivery_status;
  if (status === "approved" || status === "published") return false;
  if (status === "sent") return true;
  if (row.video_status === "submitted") return true;
  return false;
}

function isDeliveredCreator(row: CampaignCreator) {
  return !hasNoDemand(row) && (row.delivery_status === "approved" || row.delivery_status === "published");
}

function visibleDeliveryState(row: CampaignCreator, campaign: Campaign) {
  return displayedCampaignDeliveryState(row, campaign.approval_flow, effectiveCampaignDeliveryDate(row, campaign).date);
}

function creatorPace(row: CampaignCreator, campaign: Campaign): CreatorPace {
  if (hasNoDemand(row)) return "no_demand";
  if (isDeliveredCreator(row)) return "delivered";
  const { date } = effectiveCampaignDeliveryDate(row, campaign);
  return isDateBeforeToday(date) ? "owing" : "on_track";
}

function creatorCardTag(row: CampaignCreator, filter: CreatorFilter, pace: CreatorPace): Exclude<CreatorFilter, "all"> | null {
  if (filter === "attention") return needsAgencyAttention(row) ? "attention" : null;
  if (filter === "owing" || filter === "on_track" || filter === "delivered" || filter === "no_demand") return pace === filter ? filter : null;
  if (needsAgencyAttention(row)) return "attention";
  if (pace === "owing") return "owing";
  return null;
}

const CREATOR_TAG_PILL: Record<Exclude<CreatorFilter, "all">, string> = {
  attention: "border-amber-200 bg-amber-100 text-amber-900",
  owing: "border-rose-200 bg-rose-100 text-rose-800",
  on_track: "border-emerald-200 bg-emerald-100 text-emerald-800",
  delivered: "border-emerald-200 bg-emerald-100 text-emerald-800",
  no_demand: "border-slate-200 bg-slate-100 text-slate-600",
};

const CREATOR_TAG_CARD: Record<Exclude<CreatorFilter, "all">, string> = {
  attention: "border-amber-300 bg-amber-50/40 ring-1 ring-amber-200/70",
  owing: "border-rose-200/80 bg-rose-50/15",
  on_track: "border-emerald-200/80 bg-emerald-50/20",
  delivered: "border-emerald-200/80 bg-emerald-50/15",
  no_demand: "border-slate-200 bg-slate-50/50",
};

const CREATOR_TAG_DOT: Record<Exclude<CreatorFilter, "all">, string> = {
  attention: "bg-amber-500",
  owing: "bg-rose-500",
  on_track: "bg-emerald-500",
  delivered: "bg-emerald-500",
  no_demand: "bg-slate-400",
};

function metricValue(metrics: Record<string, number> | undefined, keys: string[]) {
  if (!metrics) return 0;
  for (const key of keys) {
    const value = Number(metrics[key] ?? 0);
    if (value) return value;
  }
  return 0;
}

function suggestedFee(row: CampaignCreator, campaign: Campaign) {
  if (campaign.is_barter || campaign.is_benefit_coupon) return 0;
  return Number(campaign.creator_cache) || Number(row.amount) || 0;
}

function effectiveCreatorFee(row: CampaignCreator | null | undefined, campaign: Campaign) {
  if (campaign.is_barter || campaign.is_direct_contract || campaign.is_benefit_coupon) return 0;
  if (!row) return Number(campaign.creator_cache) || 0;
  return Number(row.amount) || Number(campaign.creator_cache) || 0;
}

function whatsappLink(phone: string | null | undefined, message: string) {
  const digits = (phone || "").replace(/\D/g, "");
  if (!digits) return null;
  const withCountry = digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`;
}

const CASTING_NETWORKS = [
  { key: "instagram" as const, labelKey: "creators.networkInstagram", icon: Instagram, chip: "border-pink-200 bg-pink-50 text-pink-700 hover:border-pink-300 hover:bg-pink-100" },
  { key: "tiktok" as const, labelKey: "creators.networkTiktok", icon: Clapperboard, chip: "border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-400 hover:bg-slate-100" },
  { key: "youtube" as const, labelKey: "creators.networkYoutube", icon: Youtube, chip: "border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100" },
  { key: "kwai" as const, labelKey: "creators.networkKwai", icon: Sparkles, chip: "border-orange-200 bg-orange-50 text-orange-700 hover:border-orange-300 hover:bg-orange-100" },
];

function socialProfileHref(network: (typeof CASTING_NETWORKS)[number]["key"], handle: string) {
  const raw = handle.trim();
  if (!raw) return undefined;
  if (/^https?:\/\//i.test(raw)) return safeHttpUrl(raw);
  const id = raw.replace(/^@+/, "").split(/[/?#]/)[0]?.trim() ?? "";
  if (!id) return undefined;
  if (network === "instagram") return safeHttpUrl(`https://www.instagram.com/${id}/`);
  if (network === "tiktok") return safeHttpUrl(`https://www.tiktok.com/@${id}`);
  if (network === "youtube") {
    const channel = /^UC[A-Za-z0-9_-]{20,}$/.test(id);
    return safeHttpUrl(channel ? `https://www.youtube.com/channel/${id}` : `https://www.youtube.com/@${id}`);
  }
  return safeHttpUrl(`https://www.kwai.com/@${id}`);
}

function displayHandle(handle: string) {
  const raw = handle.trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) {
    try {
      const path = new URL(raw).pathname.replace(/^\/+|\/+$/g, "");
      const id = (path.split("/").filter(Boolean).pop() ?? "").replace(/^@/, "");
      return id ? `@${id}` : raw;
    } catch {
      return raw;
    }
  }
  const id = raw.replace(/^@+/, "").split(/[/?#]/)[0] ?? "";
  return id ? `@${id}` : raw;
}

function CastingSocialLinks({ socials }: { socials?: Record<string, string> | null }) {
  const { t } = useTranslation("app");
  const items = CASTING_NETWORKS.flatMap((network) => {
    const handle = String(socials?.[network.key] ?? "").trim();
    if (!handle) return [];
    const href = socialProfileHref(network.key, handle);
    if (!href) return [];
    return [{ ...network, href, display: displayHandle(handle) }];
  });
  if (!items.length) return null;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {items.map((item) => {
        const Icon = item.icon;
        const network = t(item.labelKey);
        return (
          <a
            key={item.key}
            href={item.href}
            target="_blank"
            rel="noreferrer"
            title={t("creators.openNetwork", { network })}
            className={cn("inline-flex max-w-[220px] items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-bold transition", item.chip)}
          >
            <Icon size={12} className="shrink-0" />
            <span className="truncate">{item.display}</span>
            <ExternalLink size={10} className="shrink-0 opacity-60" />
          </a>
        );
      })}
    </div>
  );
}

function CoverPicker({ value, onChange, label }: { value: string; onChange: (url: string) => void; label: string }) {
  const { t } = useTranslation("app");
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function onFile(file: File) {
    if (!file.type.startsWith("image/")) {
      await alertWarning(t("campaignDetail.invalidImage"));
      return;
    }
    setUploading(true);
    try {
      const uploaded = await api.uploadMedia(file, file.name);
      onChange(uploaded.data.url);
    } catch (err) {
      await alertApiError(err);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{label}</label>
      {value ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="" className="h-32 w-full rounded-xl object-cover" />
      ) : null}
      <div className="flex items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void onFile(file);
            event.target.value = "";
          }}
        />
        <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          {uploading ? t("campaignDetail.uploading") : t("campaignDetail.uploadCover")}
        </button>
        {value ? (
          <button type="button" onClick={() => onChange("")} className="text-xs font-bold text-rose-600">
            {t("companies.removeLogo")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function DetailInner() {
  const user = useAuth();
  const hideCreatorValues = userHidesCreatorValues(user);
  const router = useRouter();
  const { t, i18n } = useTranslation("app");
  const { t: tc } = useTranslation("common");
  const { t: tp } = useTranslation("profile");
  const { formatCurrency, formatNumber } = usePrivacy();
  const locale = intlLocale(normalizeLocale(i18n.language));
  const pathname = usePathname();
  const id = String(numericIdFromBrowser("campaigns", pathname) ?? "");
  const isAdmin = user.role === "admin";
  const isCreator = user.role === "creator";
  const ownCreatorId = user.creator?.id ?? null;
  const canManage = user.role === "admin" || user.role === "company";
  const canPublishWithoutApproval = user.role === "admin" || Boolean(user.can_publish_without_approval);
  const canChangeStatus = canPublishWithoutApproval;

  const [campaign, setCampaign] = useState<Campaign | null>(() =>
    id && id !== "_" ? peekLaravelGet<{ data: Campaign }>(`/campaigns/${id}`)?.data ?? null : null,
  );
  const [loading, setLoading] = useState(() => campaign == null);
  const [campaignForId, setCampaignForId] = useState(id);
  const agendaCreatorApplied = useRef(false);
  const openedAgendaDemands = useRef(false);
  if (campaignForId !== id) {
    const next = id && id !== "_" ? peekLaravelGet<{ data: Campaign }>(`/campaigns/${id}`)?.data ?? null : null;
    agendaCreatorApplied.current = false;
    openedAgendaDemands.current = false;
    setCampaignForId(id);
    setCampaign(next);
    setLoading(next == null);
  }
  const [creators, setCreators] = useState<Creator[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [tab, setTab] = useState<Tab>("entregas");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [layoutReady, setLayoutReady] = useState(false);
  const [expandedIds, setExpandedIds] = useState<number[]>([]);
  const [creatorSearch, setCreatorSearch] = useState("");
  const [creatorFilter, setCreatorFilter] = useState<CreatorFilter>("all");
  const [creatorLayout, setCreatorLayout] = useState<CreatorLayout>("split");
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [appFilter, setAppFilter] = useState<AppFilter>("all");
  const [appSearch, setAppSearch] = useState("");
  const [appRegions, setAppRegions] = useState<string[]>([]);
  const [appFavoritesOnly, setAppFavoritesOnly] = useState(false);
  const [customAmounts, setCustomAmounts] = useState<Record<number, string>>({});
  const [rejectModal, setRejectModal] = useState<{ row: CampaignCreator | null; reason: string }>({ row: null, reason: "" });
  const [feedback, setFeedback] = useState<Record<number, string>>({});
  const [publishedLinkDraft, setPublishedLinkDraft] = useState("");
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [scriptPreviewOpen, setScriptPreviewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [watchingVideoUrl, setWatchingVideoUrl] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [respondingInvite, setRespondingInvite] = useState(false);
  const [inviteContractOk, setInviteContractOk] = useState(false);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerGroup, setPickerGroup] = useState("all");
  const [pickerNetwork, setPickerNetwork] = useState("all");
  const [audienceGroups, setAudienceGroups] = useState<CreatorGroup[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [savingFee, setSavingFee] = useState(false);
  const [agencyFeeDraft, setAgencyFeeDraft] = useState("");
  const [imageOpen, setImageOpen] = useState(false);
  const [editing, setEditing] = useState<CampaignCreator | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [briefingScriptFile, setBriefingScriptFile] = useState<File | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    company_id: "",
    status: "briefing",
    objective: "",
    approval_flow: "script_and_video" as "script_and_video" | "video_only" | "script_only",
    posting_profile: "creator" as PostingProfile,
    total_budget: "",
    creator_cache: "",
    agency_fee_percent: "",
    start_date: "",
    end_date: "",
    delivery_date: "",
    is_secret: false,
    is_direct_contract: false,
    is_barter: false,
    is_benefit_coupon: false,
    benefit_coupon_code: "",
    benefit_discount_percent: "",
    benefit_commission_percent: "",
    has_custom_contract: false,
    custom_contract_terms: "",
    application_question: "",
    limit_by_city: false,
    limit_by_age: false,
    min_age: "",
    max_age: "",
    limit_approved: false,
    max_approved_creators: "",
    restrict_to_landing: false,
    company_landing_page_id: "",
    creator_group_ids: [] as number[],
    network_tier: "",
    min_followers: "",
    max_followers: "",
    state: "",
    city: "",
    barter_details: "",
    product: "",
    key_message: "",
    must_have: "",
    donts: "",
    cta: "",
    coupon: "",
    hashtags: "",
    script_file_url: "",
    script_file_name: "",
    reels: "0",
    stories: "0",
    tiktok: "0",
    ugc: "0",
    posts: "0",
    youtube: "0",
    live_instagram: "0",
    live_tiktok: "0",
    live_youtube: "0",
    live_meli: "0",
    deadline_days: "5",
    summary: "",
    guidelines: "",
  });
  const [creatorEdit, setCreatorEdit] = useState({ amount: "", delivery_type: "", delivery_date: "", post_date: "", video_url: "", published_link: "" });
  const demandPautaDrafts = useRef<Record<number, string>>({});
  const rememberDemandPauta = useCallback((demandId: number, text: string) => {
    demandPautaDrafts.current[demandId] = text;
  }, []);

  async function load() {
    if (!id || id === "_") return null;
    try {
      const res = await api.campaign(id);
      setCampaign(res.data);
      setImageUrl(res.data.image_url || "");
      return res.data;
    } catch (err) {
      await alertApiError(err);
      setCampaign(null);
      return null;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const cached = id && id !== "_" ? peekLaravelGet<{ data: Campaign }>(`/campaigns/${id}`)?.data ?? null : null;
    if (cached) {
      setCampaign(cached);
      setImageUrl(cached.image_url || "");
      setLoading(false);
    } else if (id && id !== "_") {
      setLoading(true);
    }
    load();
    if (isAdmin) {
      api.companies("?status=active").then((res) => setCompanies(res.data)).catch(() => undefined);
    }
    const param = new URLSearchParams(window.location.search).get("tab");
    if (param === "selection" || param === "candidaturas") setTab("candidaturas");
    if (param === "briefing") setTab("briefing");
    if (param === "financeiro") setTab("financeiro");
    if (param === "metricas") setTab("metricas");
  }, [id, isAdmin]);

  useEffect(() => {
    if (!isAdmin || !campaign?.company_id) return;
    api.creators(`?status=active&company_id=${campaign.company_id}&include_global=1`)
      .then((res) => setCreators(res.data))
      .catch(() => undefined);
  }, [isAdmin, campaign?.company_id]);

  useEffect(() => {
    if (!campaign?.company_id || user.role === "creator") return;
    const query = isAdmin ? `?company_id=${campaign.company_id}` : "";
    api.creatorGroups(query)
      .then((res) => setAudienceGroups(res.data.filter((group) => group.company_id === campaign.company_id)))
      .catch(() => setAudienceGroups([]));
  }, [campaign?.company_id, isAdmin, user.role]);

  useEffect(() => {
    if (!campaign) return;
    setAgencyFeeDraft(String(currentAgencyFeePercent(campaign)));
  }, [campaign?.id, campaign?.agency_fee_percent]);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
      if (stored === "split" || stored === "grid") setCreatorLayout(stored);
    } catch {
      /* ignore */
    }
    setLayoutReady(true);
  }, []);

  function changeCreatorLayout(next: CreatorLayout) {
    setCreatorLayout(next);
    setDetailModalOpen(false);
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }

  const applications = campaign?.applications ?? [];
  const invitedPeople = useMemo(
    () => applications.filter((row) => row.application_status === "invited" || row.application_status === "declined"),
    [applications],
  );
  const approvedCreators = useMemo(() => applications.filter(isApproved), [applications]);
  const displayCreators = useMemo(() => {
    if (!isCreator || !ownCreatorId) return approvedCreators;
    return approvedCreators.filter((row) => row.creator_id === ownCreatorId);
  }, [approvedCreators, isCreator, ownCreatorId]);
  const ownParticipation = useMemo(
    () => (ownCreatorId ? applications.find((row) => row.creator_id === ownCreatorId) ?? null : null),
    [applications, ownCreatorId],
  );
  const myParticipation = useMemo(
    () => (ownCreatorId ? approvedCreators.find((row) => row.creator_id === ownCreatorId) ?? null : null),
    [approvedCreators, ownCreatorId],
  );
  const pendingApps = applications.filter((row) => row.application_status === "pending");
  const pendingAppCount = Math.max(pendingApps.length, campaign?.pending_applications ?? 0);
  const financeSummary = useMemo(() => {
    if (!campaign) return { total: 0, ready: 0, scheduled: 0, paid: 0, readyRows: [] as CampaignCreator[] };
    let total = 0;
    let ready = 0;
    let scheduled = 0;
    let paid = 0;
    const readyRows: CampaignCreator[] = [];
    for (const row of approvedCreators) {
      const amount = effectiveCreatorFee(row, campaign);
      total += amount;
      if (row.payment_status === "paid") {
        paid += amount;
        continue;
      }
      if (row.payment_status === "scheduled") {
        scheduled += amount;
        continue;
      }
      if (isApprovedDelivery(campaignCreatorDeliveryState(row, campaign.approval_flow))) {
        ready += amount;
        readyRows.push(row);
      }
    }
    return { total, ready, scheduled, paid, readyRows };
  }, [approvedCreators, campaign]);

  useEffect(() => {
    const creatorId = agendaCreatorApplied.current
      ? 0
      : Number(new URLSearchParams(window.location.search).get("creator") || 0);
    if (creatorId > 0) {
      const match = displayCreators.find((row) => row.creator_id === creatorId);
      if (match) {
        agendaCreatorApplied.current = true;
        if (selectedId !== match.id) setSelectedId(match.id);
        return;
      }
      if (displayCreators.length === 0) return;
      agendaCreatorApplied.current = true;
    }
    if (displayCreators.length > 0 && (selectedId == null || !displayCreators.some((row) => row.id === selectedId))) {
      setSelectedId(displayCreators[0].id);
    } else if (displayCreators.length === 0) {
      setSelectedId(null);
    }
  }, [displayCreators, selectedId]);

  useEffect(() => {
    if (!layoutReady || openedAgendaDemands.current || isCreator) return;
    const creatorId = Number(new URLSearchParams(window.location.search).get("creator") || 0);
    if (!creatorId || !displayCreators.some((row) => row.creator_id === creatorId)) return;
    openedAgendaDemands.current = true;
    setCreatorFilter("all");
    setCreatorSearch("");
    setTab("entregas");
    const mobile = window.matchMedia("(max-width: 1023px)").matches;
    if (mobile || creatorLayout === "grid") setDetailModalOpen(true);
  }, [layoutReady, displayCreators, isCreator, creatorLayout]);

  useEffect(() => {
    if (isCreator && (tab === "candidaturas" || tab === "financeiro" || tab === "metricas")) setTab("entregas");
  }, [isCreator, tab]);

  const selected = displayCreators.find((row) => row.id === selectedId) ?? null;
  const selectedCreator = selected?.creator;

  useEffect(() => {
    if (!agendaCreatorApplied.current || !selected) return;
    const creatorId = Number(new URLSearchParams(window.location.search).get("creator") || 0);
    if (selected.creator_id !== creatorId) return;
    const timer = window.setTimeout(() => {
      document.getElementById(`campaign-creator-${selected.id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [selected, creatorLayout, detailModalOpen]);

  const selectedDeliveryState = selected && campaign ? visibleDeliveryState(selected, campaign) : null;
  const selectedDeliveryWhen = selected && campaign ? effectiveCampaignDeliveryDate(selected, campaign) : { date: null, personalized: false };

  useEffect(() => {
    setPublishedLinkDraft(selected?.content?.published_link || "");
    setScriptPreviewOpen(false);
    setHistoryOpen(false);
    setWatchingVideoUrl(null);
  }, [selected?.id, selected?.content?.published_link]);

  const statusCounts = useMemo(() => {
    let attention = 0;
    let owing = 0;
    let onTrack = 0;
    let delivered = 0;
    let noDemand = 0;
    displayCreators.forEach((row) => {
      if (needsAgencyAttention(row)) attention += 1;
      if (!campaign) return;
      const pace = creatorPace(row, campaign);
      if (pace === "no_demand") noDemand += 1;
      else if (pace === "delivered") delivered += 1;
      else if (pace === "owing") owing += 1;
      else onTrack += 1;
    });
    return { all: displayCreators.length, attention, owing, on_track: onTrack, delivered, no_demand: noDemand };
  }, [displayCreators, campaign]);

  const filteredCreators = useMemo(() => {
    const term = creatorSearch.trim().toLowerCase();
    const rank = (row: CampaignCreator) => {
      if (needsAgencyAttention(row)) return 0;
      if (!campaign) return 4;
      const pace = creatorPace(row, campaign);
      if (pace === "owing") return 1;
      if (pace === "on_track") return 2;
      if (pace === "delivered") return 3;
      return 4;
    };
    return displayCreators
      .filter((row) => {
        const name = `${row.creator?.artistic_name ?? ""} ${row.creator?.full_name ?? ""} ${Object.values(row.creator?.socials ?? {}).join(" ")} ${creatorDeliveryLabel(row, campaign?.deliverables)}`.toLowerCase();
        if (term && !name.includes(term)) return false;
        if (!campaign) return creatorFilter === "all";
        const pace = creatorPace(row, campaign);
        if (creatorFilter === "attention") return needsAgencyAttention(row);
        if (creatorFilter === "no_demand") return pace === "no_demand";
        if (creatorFilter === "delivered") return pace === "delivered";
        if (creatorFilter === "owing") return pace === "owing";
        if (creatorFilter === "on_track") return pace === "on_track";
        return true;
      })
      .sort((a, b) => {
        const byTag = rank(a) - rank(b);
        if (byTag !== 0) return byTag;
        const nameA = a.creator?.artistic_name || a.creator?.full_name || "";
        const nameB = b.creator?.artistic_name || b.creator?.full_name || "";
        return nameA.localeCompare(nameB, locale, { sensitivity: "base" });
      });
  }, [displayCreators, creatorSearch, creatorFilter, locale, campaign]);

  const appRegionCountry = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of applications) {
      const country = normalizeCountry(row.creator?.country) || normalizeCountry(campaign?.company?.country) || DEFAULT_COUNTRY;
      if (!hasRegions(country)) continue;
      counts.set(country, (counts.get(country) ?? 0) + 1);
    }
    let best = normalizeCountry(campaign?.company?.country) || DEFAULT_COUNTRY;
    if (!hasRegions(best)) best = DEFAULT_COUNTRY;
    let bestCount = counts.get(best) ?? 0;
    for (const [country, count] of counts) {
      if (count > bestCount) {
        best = country;
        bestCount = count;
      }
    }
    return hasRegions(best) ? best : DEFAULT_COUNTRY;
  }, [applications, campaign]);

  const regionApps = useMemo(() => {
    if (appRegions.length === 0) return applications;
    return applications.filter((row) => {
      if (!appRegions.includes(normalizeRegion(row.creator?.state))) return false;
      const country = normalizeCountry(row.creator?.country);
      return !country || country === appRegionCountry;
    });
  }, [applications, appRegions, appRegionCountry]);

  const reviewApps = useMemo(
    () => (appFavoritesOnly ? regionApps.filter((row) => row.favorited) : regionApps),
    [regionApps, appFavoritesOnly],
  );

  const filteredApps = useMemo(() => {
    const term = appSearch.trim().toLowerCase();
    return reviewApps.filter((row) => {
      if (appFilter === "invited" && row.application_status !== "invited" && row.application_status !== "declined") return false;
      if (appFilter !== "all" && appFilter !== "invited" && row.application_status !== appFilter) return false;
      if (!term) return true;
      const niches = (row.creator?.categories ?? []).join(" ");
      const blob = `${row.creator?.artistic_name ?? ""} ${row.creator?.full_name ?? ""} ${Object.values(row.creator?.socials ?? {}).join(" ")} ${row.creator?.city ?? ""} ${row.creator?.state ?? ""} ${niches}`.toLowerCase();
      return blob.includes(term);
    });
  }, [reviewApps, appFilter, appSearch]);

  const totalBudget = Number(campaign?.total_budget) || 0;
  const castingCost = campaign
    ? approvedCreators.reduce((acc, row) => acc + effectiveCreatorFee(row, campaign), 0)
    : 0;
  const feePercent = campaign ? currentAgencyFeePercent(campaign) : 0;
  const agencyMargin = agencyFeeFromBudget(totalBudget, feePercent);
  const endDate = campaign?.end_date ? new Date(`${campaign.end_date}T00:00:00`) : null;
  const daysRemaining = endDate ? Math.ceil((endDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)) : 0;
  const specialMode = Boolean(campaign?.is_barter || campaign?.is_direct_contract || campaign?.is_benefit_coupon);
  const cashPayout = Boolean(campaign && !campaign.is_barter && !campaign.is_benefit_coupon);
  const statusCfg = STATUS_STYLE[campaign?.status ?? "briefing"] || STATUS_STYLE.briefing;

  function setActiveTab(next: Tab) {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState({}, "", url);
  }

  async function approveWithReaction(row: CampaignCreator, stage: "script" | "video", body: Record<string, unknown>) {
    const reaction = await promptContentReaction({
      title: t(stage === "script" ? "contentReaction.approveScriptTitle" : "contentReaction.approveVideoTitle"),
      text: t(stage === "script" ? "contentReaction.approveScriptText" : "contentReaction.approveVideoText"),
      confirmText: t(stage === "script" ? "campaignDetail.approveScript" : "campaignDetail.approveMaterial"),
      liked: stage === "script" ? Boolean(row.script_liked) : Boolean(row.video_liked),
      message: (stage === "script" ? row.script_reaction : row.video_reaction) ?? "",
    });
    if (!reaction) return null;
    return patch(row, { ...body, ...reactionPayload(stage, reaction) });
  }

  async function patch(row: CampaignCreator, body: Record<string, unknown>) {
    setUpdatingId(row.id);
    try {
      await api.updateParticipation(row.id, body);
      return await load();
    } catch (err) {
      await alertApiError(err);
      return null;
    } finally {
      setUpdatingId(null);
    }
  }

  async function notifyIfApprovedLimitClosed(previous: Campaign, next: Campaign | null) {
    if (!next || previous.status === "finished" || next.status !== "finished" || next.max_approved_creators == null) return;
    await alertSuccess(t("campaigns.approvedLimitClosedTitle"), t("campaigns.approvedLimitClosed", { count: next.max_approved_creators }));
  }

  async function approveApplication(row: CampaignCreator, amount: number) {
    if (!campaign) return;
    const deliveryType = creatorDeliveryLabel(row, campaign.deliverables) || "ugc";
    const next = await patch(row, {
      application_status: "approved",
      ...(hideCreatorValues ? {} : { amount }),
      ...((row.demands?.length ?? 0) > 0 ? {} : { delivery_status: row.delivery_status || "pending" }),
      delivery_type: deliveryType,
      rejection_reason: "",
    });
    await notifyIfApprovedLimitClosed(campaign, next);
  }

  async function rejectApplication(row: CampaignCreator, reason: string) {
    const ok = await patch(row, { application_status: "rejected", rejection_reason: reason.trim() || null });
    if (ok) setRejectModal({ row: null, reason: "" });
  }

  async function revertToPending(row: CampaignCreator) {
    await patch(row, { application_status: "pending", rejection_reason: "" });
  }

  async function changeStatus(status: string) {
    if (!campaign) return;
    try {
      await api.updateCampaign(campaign.id, { status });
      await load();
      await alertSuccess(t("campaignDetail.statusUpdated"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function saveAgencyFee() {
    if (!campaign) return;
    const feePercent = parseAgencyFeePercent(agencyFeeDraft);
    if (feePercent == null) {
      await alertWarning(tc("alerts.incompleteTitle"), t("campaigns.agencyFeeInvalid"));
      return;
    }
    setSavingFee(true);
    try {
      await api.updateCampaign(campaign.id, { agency_fee_percent: feePercent });
      await load();
      await alertSuccess(t("campaigns.agencyFeeSaved"));
    } catch (err) {
      await alertApiError(err);
    } finally {
      setSavingFee(false);
    }
  }

  function formatPayDate(value?: string | null) {
    if (!value) return "";
    return new Date(`${value}T00:00:00`).toLocaleDateString(locale);
  }

  function paymentBadge(status?: string | null) {
    if (status === "paid") return { className: "border-emerald-200 bg-emerald-50 text-emerald-700", label: t("campaignDetail.paid") };
    if (status === "scheduled") return { className: "border-indigo-200 bg-indigo-50 text-indigo-700", label: t("campaignDetail.scheduled") };
    return { className: "border-rose-200 bg-rose-50 text-rose-700", label: t("campaignDetail.pending") };
  }

  async function removeCampaign() {
    if (!campaign) return;
    if (!(await alertConfirm(t("campaignDetail.deleteTitle"), t("campaignDetail.deleteText")))) return;
    try {
      await api.deleteCampaign(campaign.id);
      await alertSuccess(t("campaignDetail.deleted"));
      router.push("/campaign-deliveries");
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function removeCreator(row: CampaignCreator) {
    if (!(await alertConfirm(t("campaignDetail.removeCreatorTitle"), t("campaignDetail.removeCreatorText")))) return;
    try {
      await api.deleteParticipation(row.id);
      await alertSuccess(t("campaignDetail.removed"));
      await load();
    } catch (err) {
      await alertApiError(err);
    }
  }

  function openEdit() {
    if (!campaign) return;
    setImageUrl(campaign.image_url || "");
    const flow = campaign.approval_flow;
    setEditForm({
      name: campaign.name,
      company_id: String(campaign.company_id),
      status: campaign.status,
      objective: campaign.objective || "",
      approval_flow:
        flow === "video_only" || flow === "script_only" || flow === "script_and_video"
          ? flow
          : "script_and_video",
      posting_profile: normalizePostingProfile(campaign.posting_profile),
      total_budget: campaign.total_budget != null ? moneyToMask(campaign.total_budget, moneyCurrency(campaign)) : "",
      creator_cache: campaign.creator_cache != null ? moneyToMask(campaign.creator_cache, moneyCurrency(campaign)) : "",
      agency_fee_percent: String(currentAgencyFeePercent(campaign)),
      start_date: campaign.start_date || "",
      end_date: campaign.end_date || "",
      delivery_date: campaign.delivery_date || "",
      is_secret: campaign.is_secret,
      is_direct_contract: campaign.is_direct_contract,
      is_barter: campaign.is_barter,
      is_benefit_coupon: Boolean(campaign.is_benefit_coupon),
      benefit_coupon_code: campaign.benefit_coupon_code || "",
      benefit_discount_percent: campaign.benefit_discount_percent != null ? String(campaign.benefit_discount_percent) : "",
      benefit_commission_percent: campaign.benefit_commission_percent != null ? String(campaign.benefit_commission_percent) : "",
      has_custom_contract: Boolean(campaign.has_custom_contract),
      custom_contract_terms: campaign.custom_contract_terms || "",
      application_question: campaign.application_question || "",
      limit_by_city: Boolean(campaign.limit_by_city),
      limit_by_age: Boolean(campaign.limit_by_age),
      min_age: campaign.min_age != null ? String(campaign.min_age) : "",
      max_age: campaign.max_age != null ? String(campaign.max_age) : "",
      limit_approved: campaign.max_approved_creators != null,
      max_approved_creators: campaign.max_approved_creators != null ? String(campaign.max_approved_creators) : "",
      restrict_to_landing: Boolean(campaign.restrict_to_landing || campaign.company_landing_page_id),
      company_landing_page_id: campaign.company_landing_page_id ? String(campaign.company_landing_page_id) : "",
      creator_group_ids: (campaign.creator_groups ?? []).map((group) => group.id),
      network_tier: tierFromRange(campaign.min_followers, campaign.max_followers),
      min_followers: tierFromRange(campaign.min_followers, campaign.max_followers) === "custom" && campaign.min_followers ? integerToMask(campaign.min_followers) : "",
      max_followers: tierFromRange(campaign.min_followers, campaign.max_followers) === "custom" && campaign.max_followers ? integerToMask(campaign.max_followers) : "",
      state: campaign.state || "",
      city: campaign.city || "",
      barter_details: campaign.barter_details || "",
      product: String(campaign.briefing?.product ?? ""),
      key_message: String(campaign.briefing?.key_message ?? ""),
      must_have: String(campaign.briefing?.must_have ?? ""),
      donts: String(campaign.briefing?.donts ?? ""),
      cta: String(campaign.briefing?.cta ?? ""),
      coupon: String(campaign.briefing?.coupon ?? ""),
      hashtags: String(campaign.briefing?.hashtags ?? ""),
      script_file_url: String(campaign.briefing?.script_file_url ?? ""),
      script_file_name: String(campaign.briefing?.script_file_name ?? ""),
      reels: String(campaign.deliverables?.reels ?? 0),
      stories: String(campaign.deliverables?.stories ?? 0),
      tiktok: String(campaign.deliverables?.tiktok ?? 0),
      ugc: String(campaign.deliverables?.ugc ?? 0),
      posts: String(campaign.deliverables?.posts ?? 0),
      youtube: String(campaign.deliverables?.youtube ?? 0),
      live_instagram: String(campaign.deliverables?.live_instagram ?? 0),
      live_tiktok: String(campaign.deliverables?.live_tiktok ?? 0),
      live_youtube: String(campaign.deliverables?.live_youtube ?? 0),
      live_meli: String(campaign.deliverables?.live_meli ?? 0),
      deadline_days: String(campaign.deliverables?.deadline_days ?? 5),
      summary: String(campaign.deliverables?.summary ?? ""),
      guidelines: String(campaign.deliverables?.guidelines ?? ""),
    });
    setBriefingScriptFile(null);
    setEditOpen(true);
  }

  async function saveCampaign(event: FormEvent) {
    event.preventDefault();
    if (!campaign) return;
    const feePercent = parseAgencyFeePercent(editForm.agency_fee_percent);
    const editNonCash = editForm.is_barter || editForm.is_benefit_coupon;
    if (editForm.is_benefit_coupon && editForm.is_barter) {
      await alertWarning(tc("alerts.incompleteTitle"), t("campaigns.benefitCouponExclusive"));
      return;
    }
    const benefitDiscountValue = parseBenefitPercent(editForm.benefit_discount_percent);
    const benefitCommissionValue = parseBenefitPercent(editForm.benefit_commission_percent);
    const benefitSuffix = parseBenefitSuffix(editForm.benefit_coupon_code);
    if (editForm.is_benefit_coupon && !benefitSuffix.ok) {
      await alertWarning(tc("alerts.incompleteTitle"), t("campaigns.benefitCouponSuffix"));
      return;
    }
    if (editForm.is_benefit_coupon && (benefitDiscountValue == null || benefitCommissionValue == null)) {
      await alertWarning(tc("alerts.incompleteTitle"), t("campaigns.benefitCouponRequired"));
      return;
    }
    if (!hideCreatorValues && !editNonCash && (!editForm.creator_cache.trim() || parseMoneyMask(editForm.creator_cache, moneyCurrency(campaign)) <= 0)) {
      await alertWarning(tc("alerts.incompleteTitle"), t("campaigns.creatorCacheRequired"));
      return;
    }
    if (isAdmin && !editNonCash && feePercent == null) {
      await alertWarning(tc("alerts.incompleteTitle"), t("campaigns.agencyFeeInvalid"));
      return;
    }
    if (editForm.limit_by_city) {
      const country = companies.find((company) => String(company.id) === editForm.company_id)?.country || campaign.company?.country || DEFAULT_COUNTRY;
      if (hasRegions(country) && !editForm.state) {
        await alertWarning(tc("alerts.regionRequiredTitle"), tc("alerts.regionRequired"));
        return;
      }
      if (!editForm.city.trim()) {
        await alertWarning(tc("alerts.cityRequiredTitle"), t("campaigns.cityRequired"));
        return;
      }
    }
    const ageLimit = parseAgeLimit(editForm.limit_by_age, editForm.min_age, editForm.max_age);
    if (!ageLimit.ok) {
      const message = ageLimit.error === "range" ? t("campaigns.ageRangeInvalid") : ageLimit.error === "required" ? t("campaigns.ageRequired") : t("campaigns.ageInvalid");
      await alertWarning(tc("alerts.incompleteTitle"), message);
      return;
    }
    const approvedLimit = parseApprovedLimit(editForm.limit_approved, editForm.max_approved_creators);
    if (!approvedLimit.ok) {
      await alertWarning(tc("alerts.incompleteTitle"), t("campaigns.maxApprovedRequired"));
      return;
    }
    if (editForm.has_custom_contract && !editForm.custom_contract_terms.trim()) {
      await alertWarning(tc("alerts.incompleteTitle"), t("campaigns.customContractRequired"));
      return;
    }
    const audience = rangeFromTier(editForm.network_tier, editForm.min_followers, editForm.max_followers);
    if (audience.min != null && audience.max != null && audience.max < audience.min) {
      await alertWarning(tc("alerts.incompleteTitle"), t("campaigns.networkRangeInvalid"));
      return;
    }
    try {
      let scriptFileUrl = editForm.script_file_url.trim() || null;
      let scriptFileName = editForm.script_file_name.trim() || null;
      if (briefingScriptFile) {
        const uploaded = await uploadScriptDocument(briefingScriptFile);
        scriptFileUrl = uploaded.url;
        scriptFileName = uploaded.filename;
      }
      await api.updateCampaign(campaign.id, {
        name: editForm.name,
        company_id: isAdmin ? Number(editForm.company_id) : undefined,
        status: canChangeStatus ? editForm.status : undefined,
        objective: editForm.objective,
        approval_flow: editForm.approval_flow,
        posting_profile: editForm.posting_profile,
        total_budget: editNonCash || !editForm.total_budget ? 0 : parseMoneyMask(editForm.total_budget, moneyCurrency(campaign)),
        ...(hideCreatorValues ? {} : { creator_cache: editNonCash ? 0 : editForm.creator_cache ? parseMoneyMask(editForm.creator_cache, moneyCurrency(campaign)) : null }),
        agency_fee_percent: isAdmin ? feePercent ?? undefined : undefined,
        start_date: editForm.start_date || null,
        end_date: editForm.end_date || null,
        delivery_date: editForm.delivery_date || null,
        image_url: imageUrl || null,
        is_secret: editForm.is_secret,
        is_direct_contract: editForm.is_direct_contract,
        is_barter: editForm.is_barter,
        is_benefit_coupon: editForm.is_benefit_coupon,
        benefit_coupon_code: editForm.is_benefit_coupon && benefitSuffix.ok ? benefitSuffix.suffix : null,
        benefit_discount_percent: editForm.is_benefit_coupon ? benefitDiscountValue : null,
        benefit_commission_percent: editForm.is_benefit_coupon ? benefitCommissionValue : null,
        has_custom_contract: editForm.has_custom_contract,
        custom_contract_terms: editForm.has_custom_contract ? editForm.custom_contract_terms.trim() : null,
        application_question: editForm.application_question.trim() || null,
        limit_by_city: editForm.limit_by_city,
        limit_by_age: ageLimit.limit_by_age,
        min_age: ageLimit.min_age,
        max_age: ageLimit.max_age,
        max_approved_creators: approvedLimit.max_approved_creators,
        restrict_to_landing: editForm.restrict_to_landing,
        company_landing_page_id: editForm.restrict_to_landing && editForm.company_landing_page_id ? Number(editForm.company_landing_page_id) : null,
        creator_group_ids: editForm.creator_group_ids,
        min_followers: audience.min,
        max_followers: audience.max,
        state: editForm.limit_by_city ? editForm.state || null : null,
        city: editForm.limit_by_city ? editForm.city.trim() : null,
        barter_details: editForm.is_barter ? editForm.barter_details : null,
        briefing: {
          product: editForm.product,
          key_message: editForm.key_message,
          must_have: editForm.must_have,
          donts: editForm.donts,
          cta: editForm.cta,
          coupon: editForm.coupon,
          hashtags: editForm.hashtags,
          script_file_url: scriptFileUrl,
          script_file_name: scriptFileName,
        },
        deliverables: {
          reels: Number(editForm.reels) || 0,
          stories: Number(editForm.stories) || 0,
          tiktok: Number(editForm.tiktok) || 0,
          ugc: Number(editForm.ugc) || 0,
          posts: Number(editForm.posts) || 0,
          youtube: Number(editForm.youtube) || 0,
          live_instagram: Number(editForm.live_instagram) || 0,
          live_tiktok: Number(editForm.live_tiktok) || 0,
          live_youtube: Number(editForm.live_youtube) || 0,
          live_meli: Number(editForm.live_meli) || 0,
          deadline_days: Number(editForm.deadline_days) || 5,
          summary: editForm.summary,
          guidelines: editForm.guidelines,
        },
      });
      setEditOpen(false);
      await load();
      await alertSuccess(t("campaignDetail.campaignSaved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function saveImage() {
    if (!campaign) return;
    try {
      await api.updateCampaign(campaign.id, { image_url: imageUrl || null });
      setImageOpen(false);
      await load();
      await alertSuccess(t("campaignDetail.imageSaved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function assign(creator: { id: number }, invite = false) {
    if (!campaign) return;
    const previous = campaign;
    try {
      await api.assignCreator(campaign.id, {
        creator_id: creator.id,
        delivery_type: formatDeliverablesSummary(campaign.deliverables) || "Reel",
        invite,
        ...(hideCreatorValues ? {} : { amount: effectiveCreatorFee(null, campaign) }),
      });
      if (!invite) setAddOpen(false);
      const next = await load();
      if (!invite && previous.status !== "finished" && next?.status === "finished" && next.max_approved_creators != null) {
        await alertSuccess(t("campaigns.approvedLimitClosedTitle"), t("campaigns.approvedLimitClosed", { count: next.max_approved_creators }));
        return;
      }
      await alertSuccess(invite ? t("campaignDetail.invited") : t("campaignDetail.added"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function respondInvite(decision: "accept" | "decline") {
    if (!campaign) return;
    if (decision === "accept" && campaign.has_custom_contract && !inviteContractOk) {
      await alertWarning(t("available.customContractRequired"), t("available.customContractRequiredText"));
      return;
    }
    if (decision === "decline") {
      const ok = await alertConfirm(t("campaignDetail.declineInviteTitle"), t("campaignDetail.declineInviteText"), t("campaignDetail.declineInvite"));
      if (!ok) return;
    }
    setRespondingInvite(true);
    try {
      await api.respondCampaignInvitation(campaign.id, {
        decision,
        custom_contract_accepted: decision === "accept" && campaign.has_custom_contract ? true : undefined,
      });
      await load();
      await alertSuccess(decision === "accept" ? t("campaignDetail.acceptedInvite") : t("campaignDetail.declinedInvite"));
    } catch (err) {
      await alertApiError(err);
    } finally {
      setRespondingInvite(false);
    }
  }

  async function saveCreatorEdit(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    try {
      await api.updateParticipation(editing.id, {
        ...(hideCreatorValues ? {} : { amount: creatorEdit.amount ? parseMoneyMask(creatorEdit.amount, moneyCurrency(campaign)) : 0 }),
        delivery_type: creatorEdit.delivery_type,
        delivery_date: creatorEdit.delivery_date || null,
        post_date: creatorEdit.post_date || null,
        ...(editing.demands?.length
          ? {}
          : {
              video_url: creatorEdit.video_url || null,
              published_link: creatorEdit.published_link || null,
            }),
      });
      setEditing(null);
      await load();
      await alertSuccess(t("campaignDetail.detailsSaved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function saveCreatorDates(rowId: number, dates: { delivery_date: string | null; post_date: string | null }) {
    try {
      await api.updateParticipation(rowId, dates);
      await load();
      await alertSuccess(t("campaignDetail.detailsSaved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function saveAdditionalBriefing(rowId: number, text: string | null) {
    try {
      await api.updateParticipation(rowId, { additional_briefing: text });
      await load();
      await alertSuccess(t("campaignDetail.additionalBriefingSaved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function saveCreatorDeliverables(rowId: number, deliverables: Record<string, number> | null) {
    const row = applications.find((item) => item.id === rowId);
    const demandPautas = (row?.demands ?? []).flatMap((demand) => {
      const draft = demandPautaDrafts.current[demand.id];
      if (draft === undefined) return [];
      const next = draft.trim() || null;
      const current = demand.pauta?.trim() || null;
      if (next === current) return [];
      return [{ id: demand.id, pauta: next }];
    });
    try {
      await api.updateParticipation(rowId, {
        deliverables,
        ...(demandPautas.length ? { demand_pautas: demandPautas } : {}),
      });
      await load();
      await alertSuccess(t("campaignDetail.creatorDeliverablesSaved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function saveDemandPauta(rowId: number, demandId: number, text: string | null) {
    try {
      await api.updateParticipation(rowId, { demand_id: demandId, pauta: text });
      await load();
      await alertSuccess(t("campaignDetail.demandPautaSaved"));
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function requestRevision(row: CampaignCreator) {
    const note = (feedback[row.id] ?? "").trim();
    if (!note) {
      await alertWarning(tc("alerts.incompleteTitle"), t("campaignDetail.revisionRequired"));
      return;
    }
    const needsScriptRevision = row.script_status === "submitted"
      || (Boolean(row.content?.script || row.content?.script_file_url) && row.script_status !== "approved" && !row.content?.video_url);
    await patch(row, needsScriptRevision
      ? { delivery_status: "revision", revision_details: note, script_status: "revision", script_feedback: note }
      : { delivery_status: "revision", revision_details: note, video_status: "revision", video_feedback: note });
  }

  async function markPublished(row: CampaignCreator) {
    const link = publishedLinkDraft.trim();
    if (!link) {
      await alertWarning(tc("alerts.incompleteTitle"), t("campaignDetail.publishedLinkRequired"));
      return;
    }
    const updating = row.delivery_status === "published";
    if (await patch(row, { delivery_status: "published", published_link: link }) && updating) {
      await alertSuccess(t("campaignDetail.publishedLinkUpdated"));
    }
  }

  async function revertPublication(row: CampaignCreator) {
    if (!(await alertConfirm(
      t("campaignDetail.revertConclusionTitle"),
      t("campaignDetail.revertConclusionText"),
      t("campaignDetail.revertConclusion"),
    ))) return;
    if (await patch(row, { revert_publication: true })) {
      await alertSuccess(t("campaignDetail.revertConclusionOk"));
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-primary border-t-transparent" />
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="mx-auto my-12 max-w-lg rounded-3xl border border-slate-200 bg-white p-12 text-center shadow-sm">
        <Megaphone size={40} className="mx-auto mb-3 text-slate-300" />
        <h2 className="text-xl font-bold text-slate-800">{t("campaignDetail.notFoundTitle")}</h2>
        <p className="mt-1 mb-6 text-xs text-slate-500">{t("campaignDetail.notFoundHint")}</p>
        <Link href="/campaign-deliveries" className="rounded-xl bg-brand-primary px-5 py-2.5 text-xs font-bold text-white shadow-md">
          {t("campaignDetail.backProjects")}
        </Link>
      </div>
    );
  }

  const companyName = campaign.company?.name || t("campaigns.client");
  const moneyOrMode = (value: number) => (campaign.is_benefit_coupon ? benefitCouponLine(t, campaign) : campaign.is_barter ? t("deliveries.barter") : campaign.is_direct_contract ? t("deliveries.direct") : formatCurrency(value, moneyCurrency(campaign)));
  const creatorPay = (value: number) => (hideCreatorValues && !campaign.is_benefit_coupon ? HIDDEN_CREATOR_VALUE : moneyOrMode(value));
  const myFeeDisplay = (() => {
    if (campaign.is_benefit_coupon) return benefitCouponLine(t, campaign);
    if (campaign.is_barter) return t("deliveries.barter");
    if (campaign.is_direct_contract) return t("deliveries.direct");
    const amount = effectiveCreatorFee(myParticipation, campaign);
    return amount > 0 ? formatCurrency(amount, moneyCurrency(campaign)) : t("available.toDefine");
  })();
  const detailTabs = (
    isCreator
      ? [
          ["entregas", Video, t("campaignDetail.tabMyDeliveries"), "", ""] as const,
          ["briefing", FileText, t("campaignDetail.tabBriefing"), "", ""] as const,
        ]
      : [
          ["entregas", Video, t("campaignDetail.tabDeliveries"), String(approvedCreators.length), "bg-indigo-600 text-white"] as const,
          ["candidaturas", Users, t("campaignDetail.tabCasting"), pendingAppCount > 0 ? (pendingAppCount > 1 ? t("campaignDetail.pendingBadgeMany", { count: pendingAppCount }) : t("campaignDetail.pendingBadge", { count: pendingAppCount })) : String(applications.length), pendingAppCount > 0 ? "bg-rose-500 text-white" : "bg-slate-100 text-slate-600"] as const,
          ["briefing", FileText, t("campaignDetail.tabBriefing"), "", ""] as const,
          ["metricas", BarChart3, t("campaignDetail.tabMetrics"), "", ""] as const,
          ["financeiro", DollarSign, t("campaignDetail.tabFinance"), "", ""] as const,
        ]
  );

  return (
    <div className="flex w-full min-w-0 flex-col gap-6 pb-24">
      <div className="flex w-full min-w-0 flex-col gap-4 border-b border-slate-200 pb-4">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex items-start gap-3.5">
            <Link href="/campaign-deliveries" title={t("campaignDetail.backTitle")} className="mt-0.5 shrink-0 rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 shadow-xs transition-all hover:bg-slate-50">
              <ArrowLeft size={18} />
            </Link>
            <div className="flex items-center gap-3">
              <UserAvatar src={campaign.company?.logo_url} name={companyName} size="custom" shape="rounded-2xl" className="h-12 w-12 border border-indigo-100 shadow-xs" textClassName="text-sm font-black" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-extrabold tracking-wider text-brand-primary uppercase">{companyName}</span>
                  <span className="text-slate-300">•</span>
                  <span className="flex items-center gap-1 text-xs font-semibold text-slate-400">
                    <Calendar size={12} /> {formatRange(campaign.start_date, campaign.end_date, locale, t)}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
                  <h1 className="text-xl font-black tracking-tight text-slate-900 lg:text-2xl">{campaign.name}</h1>
                  {campaign.is_secret ? (
                    <span className="flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[9px] font-bold text-rose-700">
                      <Lock size={9} /> {t("campaigns.secret")}
                    </span>
                  ) : null}
                  {campaign.is_direct_contract ? (
                    <span className="flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-700">
                      <Handshake size={9} /> {t("campaigns.directContract")}
                    </span>
                  ) : null}
                  {campaign.is_barter ? (
                    <span className="flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9px] font-bold text-amber-700">
                      <Gift size={9} /> {t("campaigns.barter")}
                    </span>
                  ) : null}
                  {campaign.is_benefit_coupon ? (
                    <span className="flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[9px] font-bold text-violet-700">
                      <TicketPercent size={9} /> {t("campaigns.benefitCoupon")}
                    </span>
                  ) : null}
                  {campaign.has_custom_contract ? (
                    <span className="flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[9px] font-bold text-indigo-700">
                      <Scale size={9} /> {t("campaigns.customContract")}
                    </span>
                  ) : null}
                  {campaign.restrict_to_landing || campaign.landing_page ? (
                    <span className="flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[9px] font-bold text-violet-700">
                      <LayoutTemplate size={9} /> {campaign.landing_page?.display_name ? t("campaigns.landingLimitedNamed", { name: campaign.landing_page.display_name }) : t("campaigns.landingLimited")}
                    </span>
                  ) : null}
                  {campaign.limit_by_city ? (
                    <span className="flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[9px] font-bold text-sky-700">
                      <MapPin size={9} /> {campaignLocationLabel(locale, campaign) || t("campaigns.cityLimited")}
                    </span>
                  ) : null}
                  {campaign.limit_by_age ? (
                    <span className="flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[9px] font-bold text-violet-700">
                      <Cake size={9} /> {campaignAgeLabel(t, campaign)}
                    </span>
                  ) : null}
                  {campaign.max_approved_creators != null ? (
                    <span className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[9px] font-bold text-slate-700">
                      <Users size={9} /> {campaign.approved_creators_count != null ? t("campaigns.approvedLimitProgress", { count: campaign.approved_creators_count, max: campaign.max_approved_creators }) : t("campaigns.approvedLimitBadge", { count: campaign.max_approved_creators })}
                    </span>
                  ) : null}
                  {(campaign.creator_groups?.length ?? 0) > 0 ? (
                    <span className="flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[9px] font-bold text-indigo-700">
                      <UsersRound size={9} /> {campaign.creator_group_id ? t("campaigns.challengeBadge", { name: campaign.level?.name || campaign.creator_groups?.[0]?.name }) : campaign.creator_groups?.length === 1 ? t("campaigns.groupLimited", { name: campaign.creator_groups[0]?.name }) : t("campaigns.groupsLimited", { count: campaign.creator_groups?.length ?? 0 })}
                    </span>
                  ) : null}
                  {networkTierI18nKey(tierFromRange(campaign.min_followers, campaign.max_followers)) ? (
                    <span className="flex items-center gap-1 rounded-md border border-fuchsia-200 bg-fuchsia-50 px-2 py-0.5 text-[9px] font-bold text-fuchsia-700">
                      {t(networkTierI18nKey(tierFromRange(campaign.min_followers, campaign.max_followers)) || "creators.networkCustom")}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
            {canChangeStatus && !isPendingAgency(campaign.status) ? (
              <Select2Field
                theme="light"
                searchable={false}
                className="w-44"
                value={campaign.status}
                options={STATUSES.map((status) => ({ value: status, label: t(STATUS_LABEL[status]) }))}
                onChange={(value) => void changeStatus(value)}
                triggerClassName={cn("h-auto min-h-0 py-2 text-xs font-extrabold shadow-xs", statusCfg.bg, statusCfg.text, statusCfg.border)}
              />
            ) : (
              <span className={cn("rounded-xl border px-3 py-2 text-xs font-extrabold", statusCfg.bg, statusCfg.text, statusCfg.border)}>
                {isPendingAgency(campaign.status) ? t("status.pending_agency") : t(STATUS_LABEL[campaign.status as (typeof STATUSES)[number]] ?? "deliveries.statusBriefing")}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2 text-[11px] font-extrabold text-indigo-700">
              <FileText size={13} />
              {campaign.approval_flow === "video_only"
                ? t("campaigns.flowVideo")
                : campaign.approval_flow === "script_only"
                  ? t("campaigns.flowScript")
                  : t("campaigns.flowScriptVideo")}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-extrabold text-slate-700">
              {isBrandPosting(campaign.posting_profile) ? t("postingProfile.badgeBrand") : t("postingProfile.badgeCreator")}
            </span>
            {canManage ? (
              <button type="button" onClick={openEdit} className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 shadow-xs hover:bg-slate-50">
                <Edit3 size={14} /> {t("campaignDetail.edit")}
              </button>
            ) : null}
            {isAdmin && isPendingAgency(campaign.status) ? (
              <button type="button" onClick={() => setApproveOpen(true)} className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700">
                <CheckCircle2 size={14} /> {t("campaignDetail.approveAgency")}
              </button>
            ) : null}
            {canPublishWithoutApproval ? (
              <button type="button" onClick={() => void removeCampaign()} title={t("campaignDetail.deleteTitle")} className="rounded-xl border border-transparent p-2 text-slate-400 transition-all hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600">
                <Trash2 size={16} />
              </button>
            ) : null}
          </div>
        </div>

        {isCreator && ownParticipation?.application_status === "invited" ? (
          <div className="flex flex-col gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 text-indigo-950">
              <Lock size={16} className="mt-0.5 shrink-0" />
              <div>
                <p className="m-0 text-xs font-black tracking-wider uppercase">{t("campaignDetail.inviteBannerTitle")}</p>
                <p className="m-0 mt-1 text-[11px] font-medium leading-snug">{t("campaignDetail.inviteBannerText")}</p>
              </div>
            </div>
            <div className="flex flex-col items-stretch gap-2 sm:items-end">
              {campaign.has_custom_contract ? (
                <label className="flex max-w-sm items-start gap-2 text-[11px] font-semibold text-indigo-950">
                  <input type="checkbox" checked={inviteContractOk} onChange={(event) => setInviteContractOk(event.target.checked)} className="mt-0.5" />
                  <span>{t("available.customContractAccept")}</span>
                </label>
              ) : null}
              <div className="flex items-center gap-2">
                <button type="button" disabled={respondingInvite} onClick={() => void respondInvite("decline")} className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  <X size={14} /> {t("campaignDetail.declineInvite")}
                </button>
                <button type="button" disabled={respondingInvite} onClick={() => void respondInvite("accept")} className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50">
                  <Check size={14} /> {t("campaignDetail.acceptInvite")}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {isCreator && ownParticipation?.application_status === "declined" ? (
          <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-slate-700">
            <X size={16} className="mt-0.5 shrink-0" />
            <div>
              <p className="m-0 text-xs font-black tracking-wider uppercase">{t("campaignDetail.inviteDeclinedTitle")}</p>
              <p className="m-0 mt-1 text-[11px] font-medium leading-snug">{t("campaignDetail.inviteDeclinedText")}</p>
            </div>
          </div>
        ) : null}

        {isPendingAgency(campaign.status) ? (
          <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 text-amber-900">
              <Clock size={16} className="mt-0.5 shrink-0" />
              <div>
                <p className="m-0 text-xs font-black tracking-wider uppercase">{t("campaignDetail.awaitingAgency")}</p>
                <p className="m-0 mt-1 text-[11px] font-medium leading-snug">{t("campaignDetail.awaitingAgencyHint")}</p>
              </div>
            </div>
          </div>
        ) : null}

        {campaign.objective ? (
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 text-xs leading-relaxed font-medium text-slate-600">
            <strong className="mr-1.5 font-bold text-slate-800">{t("campaignDetail.objective")}</strong>
            {campaign.objective}
          </div>
        ) : null}

        <div className="group relative aspect-[21/9] max-h-56 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 shadow-sm sm:aspect-[24/9] md:aspect-[3/1]">
          {campaign.image_url ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaPublicUrl(campaign.image_url) || campaign.image_url} alt={campaign.name} referrerPolicy="no-referrer" decoding="async" fetchPriority="high" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
              <div className="absolute inset-0 flex items-end justify-between bg-gradient-to-t from-slate-950/80 via-transparent to-transparent p-4">
                <span className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-slate-900/80 px-2.5 py-1 text-[10px] font-black tracking-wider text-white uppercase backdrop-blur-md">
                  <ImageIcon size={11} className="text-brand-primary" /> {t("campaignDetail.coverFormat")}
                </span>
                {canManage ? (
                  <button
                    type="button"
                    onClick={() => {
                      setImageUrl(campaign.image_url || "");
                      setImageOpen(true);
                    }}
                    className="flex items-center gap-1.5 rounded-xl bg-white/90 px-3.5 py-1.5 text-xs font-black text-slate-900 shadow-lg backdrop-blur-md hover:bg-white"
                  >
                    <Edit3 size={13} className="text-brand-primary" /> {t("campaignDetail.changeCover")}
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            <div className="flex h-full w-full items-center justify-between bg-gradient-to-r from-indigo-950 via-slate-900 to-slate-950 p-6">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/10 text-white/80 backdrop-blur-md">
                  <ImageIcon size={24} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">{t("campaignDetail.noCoverTitle")}</h3>
                  <p className="text-xs text-slate-400">{t("campaignDetail.noCoverHint")}</p>
                </div>
              </div>
              {canManage ? (
                <button type="button" onClick={() => setImageOpen(true)} className="flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-black text-slate-900 shadow-lg hover:bg-slate-100">
                  <ImageIcon size={14} className="text-brand-primary" /> {t("campaignDetail.addCover")}
                </button>
              ) : null}
            </div>
          )}
        </div>

        <div className={cn("grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2", isCreator ? "lg:grid-cols-2" : "lg:grid-cols-4")}>
          {isCreator ? (
            <>
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-brand-primary">
                      <DollarSign size={15} />
                    </div>
                    <span className="text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.kpiMyFee")}</span>
                  </div>
                  {myParticipation && !campaign.is_barter && Number(myParticipation.amount) > 0 ? (
                    <span className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                      myParticipation.payment_status === "paid" ? "bg-emerald-50 text-emerald-700" : myParticipation.payment_status === "scheduled" ? "bg-indigo-50 text-indigo-700" : "bg-rose-50 text-rose-700",
                    )}>
                      {myParticipation.payment_status === "paid" ? t("campaignDetail.paid") : myParticipation.payment_status === "scheduled" ? t("campaignDetail.scheduled") : t("campaignDetail.pending")}
                    </span>
                  ) : null}
                </div>
                <span className={cn("pt-3 font-black tracking-tight text-slate-900", campaign.is_benefit_coupon ? "text-sm leading-snug sm:text-base" : "text-xl sm:text-2xl")}>{myFeeDisplay}</span>
              </div>
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                      <CalendarCheck size={15} />
                    </div>
                    <span className="text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.kpiSchedule")}</span>
                  </div>
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", daysRemaining > 5 ? "bg-emerald-50 text-emerald-700" : daysRemaining >= 0 ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700")}>
                    {daysRemaining >= 0 ? t("campaignDetail.daysLeft", { count: daysRemaining }) : t("campaignDetail.ended")}
                  </span>
                </div>
                <span className="pt-3 text-xs font-black text-slate-800 sm:text-sm">{t("campaignDetail.endsOn", { date: endDate ? endDate.toLocaleDateString(locale) : "—" })}</span>
              </div>
            </>
          ) : (
            <>
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <DollarSign size={15} />
                </div>
                <span className="text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.kpiInvestment")}</span>
              </div>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">{t("campaignDetail.kpiInvestmentBadge")}</span>
            </div>
            <span className={cn("pt-3 font-black tracking-tight text-slate-900", campaign.is_benefit_coupon ? "text-sm leading-snug sm:text-base" : "text-xl sm:text-2xl")}>{campaign.is_benefit_coupon ? benefitCouponLine(t, campaign) : campaign.is_barter ? t("deliveries.barter") : campaign.is_direct_contract ? t("campaigns.directContract") : formatCurrency(totalBudget, moneyCurrency(campaign))}</span>
          </div>
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-brand-primary">
                  <Users size={15} />
                </div>
                <span className="text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.kpiCasting")}</span>
              </div>
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-brand-primary">
                {approvedCreators.length === 1 ? t("campaignDetail.kpiCastingOne", { count: approvedCreators.length }) : t("campaignDetail.kpiCastingMany", { count: approvedCreators.length })}
              </span>
            </div>
            <span className={cn("pt-3 font-black tracking-tight text-slate-900", campaign.is_benefit_coupon ? "text-sm leading-snug sm:text-base" : "text-xl sm:text-2xl")}>{creatorPay(castingCost)}</span>
          </div>
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-purple-50 text-purple-600">
                  <TrendingUp size={15} />
                </div>
                <span className="text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.kpiMargin")}</span>
              </div>
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", agencyMargin >= 0 ? "bg-purple-50 text-purple-700" : "bg-rose-50 text-rose-700")}>
                {specialMode ? t("campaignDetail.kpiPartnership") : t("campaignDetail.kpiFee", { percent: feePercent })}
              </span>
            </div>
            <span className={cn("pt-3 font-black tracking-tight text-slate-900", campaign.is_benefit_coupon ? "text-sm leading-snug sm:text-base" : "text-xl sm:text-2xl")}>{moneyOrMode(agencyMargin)}</span>
          </div>
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                  <CalendarCheck size={15} />
                </div>
                <span className="text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.kpiSchedule")}</span>
              </div>
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", daysRemaining > 5 ? "bg-emerald-50 text-emerald-700" : daysRemaining >= 0 ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700")}>
                {daysRemaining >= 0 ? t("campaignDetail.daysLeft", { count: daysRemaining }) : t("campaignDetail.ended")}
              </span>
            </div>
            <span className="pt-3 text-xs font-black text-slate-800 sm:text-sm">{t("campaignDetail.endsOn", { date: endDate ? endDate.toLocaleDateString(locale) : "—" })}</span>
          </div>
            </>
          )}
        </div>

        {!isCreator && pendingAppCount > 0 && tab !== "candidaturas" ? (
          <div className="mt-1 flex flex-col justify-between gap-3 rounded-2xl border border-amber-200/80 bg-[#FFF9E6] p-4 shadow-xs sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
                <Users size={20} />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    {pendingAppCount === 1
                      ? t("campaignDetail.pendingBannerOne", { count: pendingAppCount })
                      : t("campaignDetail.pendingBannerMany", { count: pendingAppCount })}
                  </h4>
                  <span className="rounded-full bg-brand-primary px-2 py-0.5 text-[10px] font-black tracking-wide text-white uppercase">
                    {t("campaignDetail.actionNeeded")}
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{t("campaignDetail.pendingHint")}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("candidaturas")}
              className="flex shrink-0 items-center gap-1.5 self-end rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-slate-800 sm:self-center"
            >
              <UserCheck size={14} className="text-amber-400" /> {t("campaignDetail.reviewApps")}
            </button>
          </div>
        ) : null}

        {canManage && campaign.is_barter ? (
          <CampaignShippingPanel campaign={campaign} isAgency={isAdmin} onSaved={setCampaign} />
        ) : null}

        <div className="flex w-full min-w-0 flex-wrap items-end border-b border-slate-200 pt-3">
          {detailTabs.map(([key, Icon, label, badge, badgeClass]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={cn(
                "-mb-px flex cursor-pointer items-center gap-1.5 border-b-2 px-3 pb-3 text-xs font-extrabold whitespace-nowrap transition-all",
                tab === key ? "rounded-t-xl border-brand-primary bg-indigo-50/70 text-brand-primary" : "rounded-t-xl border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800",
              )}
            >
              <Icon size={16} className="shrink-0" />
              {label}
              {badge ? <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-black", badgeClass)}>{badge}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {tab === "entregas" ? (
        <div className={cn("grid grid-cols-1 items-start gap-6", !isCreator && creatorLayout === "split" && "lg:grid-cols-12")}>
          {!isCreator ? (
          <div className={cn("flex flex-col gap-4", creatorLayout === "split" ? "lg:col-span-4" : "col-span-full")}>
            <div className="flex flex-col gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-black tracking-wider text-slate-800 uppercase">
                    <Users size={14} className="text-brand-primary" /> {t("campaignDetail.allocated")}
                  </h3>
                  <span className="text-[10px] font-semibold text-slate-400">{t("campaignDetail.inCasting", { count: approvedCreators.length })}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                    <button type="button" onClick={() => changeCreatorLayout("split")} title={t("campaignDetail.layoutSplitHint")} aria-label={t("campaignDetail.layoutSplitHint")} className={cn("inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-[10px] font-bold whitespace-nowrap", creatorLayout === "split" ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-white")}>
                      <Columns2 size={13} className="shrink-0" /> <span className="hidden sm:inline">{t("campaignDetail.layoutSplit")}</span>
                    </button>
                    <button type="button" onClick={() => changeCreatorLayout("grid")} title={t("campaignDetail.layoutGridHint")} aria-label={t("campaignDetail.layoutGridHint")} className={cn("inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-[10px] font-bold whitespace-nowrap", creatorLayout === "grid" ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-white")}>
                      <LayoutGrid size={13} className="shrink-0" /> <span className="hidden sm:inline">{t("campaignDetail.layoutGrid")}</span>
                    </button>
                  </div>
                  {isAdmin ? (
                    <button type="button" onClick={() => setAddOpen(true)} className="flex items-center gap-1 rounded-xl bg-brand-primary px-3 py-1.5 text-[11px] font-extrabold text-white shadow-xs hover:bg-indigo-600">
                      <Plus size={13} /> {t("campaignDetail.addCreator")}
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="relative">
                <Search className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" size={14} />
                <input value={creatorSearch} onChange={(event) => setCreatorSearch(event.target.value)} placeholder={t("campaignDetail.searchCreator")} className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-8 text-xs font-medium outline-none focus:border-brand-primary focus:bg-white" />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
                {(
                  [
                    ["all", t("campaignDetail.filterAll"), statusCounts.all, "bg-slate-900 text-white border-slate-900", "bg-white text-slate-600 border-slate-200", false],
                    ["attention", t("campaignDetail.filterAttention"), statusCounts.attention, "bg-amber-500 text-white border-amber-500", "bg-white text-amber-800 border-amber-200", true],
                    ["owing", t("campaignDetail.filterOwing"), statusCounts.owing, "bg-rose-600 text-white border-rose-600", "bg-white text-rose-700 border-rose-200", true],
                    ["on_track", t("campaignDetail.filterOnTrack"), statusCounts.on_track, "bg-emerald-600 text-white border-emerald-600", "bg-white text-emerald-700 border-emerald-200", true],
                    ["delivered", t("campaignDetail.filterDelivered"), statusCounts.delivered, "bg-emerald-600 text-white border-emerald-600", "bg-white text-emerald-700 border-emerald-200", true],
                    ["no_demand", t("campaignDetail.filterNoDemand"), statusCounts.no_demand, "bg-slate-700 text-white border-slate-700", "bg-white text-slate-500 border-slate-200", false],
                  ] as const
                ).map(([key, label, count, active, idle, dot]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCreatorFilter(key)}
                    className={cn("flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap", creatorFilter === key ? active : idle)}
                  >
                    {dot ? (
                      <span
                        className={cn(
                          "inline-block h-1.5 w-1.5 rounded-full",
                          key === "attention" ? "bg-amber-500" : key === "owing" ? "bg-rose-500" : "bg-emerald-500",
                        )}
                      />
                    ) : null}
                    <span>{label}</span>
                    <span className={cn("rounded-md px-1.5 py-0.5 text-[10px] font-black", creatorFilter === key ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600")}>{count}</span>
                  </button>
                ))}
              </div>
              <div className={cn(creatorLayout === "grid" ? "grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6" : "flex max-h-[580px] flex-col gap-2.5 overflow-y-auto", "pt-1")}>
                {filteredCreators.length === 0 ? (
                  <div className="col-span-full rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                    <Users size={24} className="mx-auto mb-2 text-slate-300" />
                    <p className="text-xs font-bold text-slate-600">{t("campaignDetail.noCreatorFound")}</p>
                    <p className="mt-0.5 text-[10px] text-slate-400">{t("campaignDetail.noCreatorHint")}</p>
                  </div>
                ) : (
                  filteredCreators.map((row) => {
                    const expanded = expandedIds.includes(row.id);
                    const followers = networkSize(row.creator?.metrics);
                    const name = row.creator?.artistic_name || row.creator?.full_name || t("campaignDetail.delivery");
                    const handle = row.creator?.artistic_name ? `@${row.creator.artistic_name.replace(/^@/, "")}` : null;
                    const pace = creatorPace(row, campaign);
                    const cardTag = creatorCardTag(row, creatorFilter, pace);
                    const deliveryState = visibleDeliveryState(row, campaign);
                    const deliveryWhen = effectiveCampaignDeliveryDate(row, campaign);
                    const tagLabel = cardTag === "attention"
                      ? t("campaignDetail.attentionBadge")
                      : cardTag === "owing"
                        ? t("campaignDetail.filterOwing")
                        : cardTag === "on_track"
                          ? t("campaignDetail.filterOnTrack")
                          : cardTag === "delivered"
                            ? t("campaignDetail.filterDelivered")
                            : cardTag === "no_demand"
                              ? t("campaignDetail.filterNoDemand")
                              : null;

                    if (creatorLayout === "grid") {
                      return (
                        <div
                          key={row.id}
                          id={`campaign-creator-${row.id}`}
                          className={cn(
                            "group flex flex-col items-center rounded-xl border bg-white p-2.5 text-center shadow-sm transition-all hover:border-indigo-200 hover:shadow-md",
                            cardTag
                              ? CREATOR_TAG_CARD[cardTag]
                              : pace === "on_track" || deliveryState === "published" || deliveryState === "approved"
                                ? "border-emerald-200/80"
                                : pace === "owing" || deliveryState === "scriptRevision" || deliveryState === "videoRevision" || deliveryState === "revision"
                                  ? "border-rose-200/80"
                                  : "border-slate-200",
                          )}
                        >
                          {cardTag && tagLabel ? (
                            <span className={cn("mb-1.5 inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[8px] font-extrabold tracking-wide uppercase", CREATOR_TAG_PILL[cardTag])}>
                              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", CREATOR_TAG_DOT[cardTag], cardTag === "attention" && "animate-pulse")} />
                              <span className="truncate">{tagLabel}</span>
                            </span>
                          ) : null}
                          <Link
                            href={`/creators/${row.creator_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={t("campaignDetail.openProfile", { name })}
                            className="flex w-full flex-col items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                          >
                            <UserAvatar src={row.creator?.photo_url} name={name} size="custom" shape="circle" className="mb-2 h-12 w-12 shrink-0 border border-slate-200" textClassName="text-xs font-bold" />
                            <h4 className="flex w-full min-w-0 items-center justify-center gap-1 px-0.5 text-[11px] font-bold text-brand-primary underline-offset-2 hover:underline" title={name}>
                              <span className="truncate">{name}</span>
                              <ExternalLink size={10} className="shrink-0" aria-hidden="true" />
                            </h4>
                          </Link>
                          {handle ? <p className="mt-0.5 w-full truncate px-0.5 text-[9px] text-slate-400">{handle}</p> : null}
                          {followers > 0 ? (
                            <p className="mt-0.5 text-[9px] font-semibold text-slate-500">{t("campaignDetail.followersCount", { count: formatNumber(followers) })}</p>
                          ) : null}
                          <span className="mt-1 max-w-full truncate rounded-md border border-indigo-100 bg-indigo-50 px-1.5 py-0.5 text-[8px] font-extrabold text-brand-primary">{creatorDeliveryLabel(row, campaign.deliverables) || t("campaignDetail.delivery")}</span>
                          {row.additional_briefing?.trim() ? (
                            <span className="mt-1 max-w-full truncate rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[8px] font-extrabold text-amber-800">{t("campaignDetail.additionalBriefingBadge")}</span>
                          ) : null}
                          {demandProgress(row) ? (
                            <span className="mt-1 max-w-full truncate rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[8px] font-extrabold text-slate-600">{t("campaignDetail.demandProgress", demandProgress(row)!)}</span>
                          ) : null}
                          {deliveryWhen.date ? (
                            <span className="mt-1 max-w-full truncate text-[9px] font-bold text-slate-500">
                              {new Date(`${deliveryWhen.date}T00:00:00`).toLocaleDateString(locale)}
                            </span>
                          ) : null}
                          <span className={cn("mt-1.5 max-w-full truncate rounded-full border px-2 py-0.5 text-[9px] font-extrabold", deliveryClass(deliveryState), "border-slate-200 bg-slate-50")}>
                            {deliveryLabel(deliveryState, t)}
                          </span>
                          {campaign.is_barter ? (
                            <BarterDeliveryBadge status={row.barter_shipment?.status} className="mt-1 px-2 py-0.5 text-[8px]" />
                          ) : null}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(row.id);
                              setDetailModalOpen(true);
                            }}
                            className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-brand-primary px-2 py-1.5 text-[10px] font-bold text-white hover:bg-indigo-600"
                          >
                            <FileText size={11} className="shrink-0" /> {t("campaignDetail.viewDemands")}
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={row.id}
                        id={`campaign-creator-${row.id}`}
                        onClick={() => {
                          setSelectedId(row.id);
                          const mobile = typeof window !== "undefined" && !window.matchMedia("(min-width: 1024px)").matches;
                          if (mobile) setDetailModalOpen(true);
                        }}
                        className={cn(
                          "flex min-w-0 cursor-pointer flex-col gap-2.5 rounded-xl border p-3 transition-all",
                          selectedId === row.id
                            ? "border-brand-primary/60 bg-indigo-50/50 ring-1 ring-brand-primary/20 shadow-xs"
                            : cardTag
                              ? cn(CREATOR_TAG_CARD[cardTag], "hover:brightness-[0.99]")
                              : "border-slate-200 bg-white hover:bg-slate-50",
                        )}
                      >
                        {cardTag && tagLabel ? (
                          <span className={cn("inline-flex w-fit max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[8px] font-extrabold tracking-wide uppercase", CREATOR_TAG_PILL[cardTag])}>
                            <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", CREATOR_TAG_DOT[cardTag], cardTag === "attention" && "animate-pulse")} />
                            <span className="truncate">{tagLabel}</span>
                          </span>
                        ) : null}
                        <div className="flex items-start gap-2.5">
                          <Link
                            href={`/creators/${row.creator_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(event) => event.stopPropagation()}
                            aria-label={t("campaignDetail.openProfile", { name: row.creator?.artistic_name || row.creator?.full_name || t("campaignDetail.creatorFallback") })}
                            className="shrink-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                          >
                            <UserAvatar src={row.creator?.photo_url} name={row.creator?.artistic_name || row.creator?.full_name} size="custom" shape="rounded-xl" className="h-10 w-10 border border-slate-200" textClassName="text-xs" />
                          </Link>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start gap-1">
                              <Link
                                href={`/creators/${row.creator_id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(event) => event.stopPropagation()}
                                className="min-w-0 flex-1 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                              >
                                <span className="block text-sm leading-tight font-black break-words text-slate-900">{row.creator?.full_name || row.creator?.artistic_name || t("campaignDetail.creatorFallback")}</span>
                                <span className="mt-0.5 block text-xs leading-tight font-bold break-all text-brand-primary underline-offset-2 hover:underline">
                                  @{row.creator?.artistic_name || t("campaignDetail.creatorFallback")}
                                  <ExternalLink size={11} className="ml-1 inline align-[-2px]" aria-hidden="true" />
                                </span>
                              </Link>
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setExpandedIds((prev) => (prev.includes(row.id) ? prev.filter((item) => item !== row.id) : [...prev, row.id]));
                                }}
                                className="shrink-0 rounded-md p-1 text-slate-400 hover:text-slate-700"
                              >
                                {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                              </button>
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="max-w-full rounded-full border border-indigo-100 bg-indigo-50 px-2 py-0.5 text-[9px] font-extrabold break-words text-brand-primary">{creatorDeliveryLabel(row, campaign.deliverables) || t("campaignDetail.delivery")}</span>
                          {row.additional_briefing?.trim() ? (
                            <span className="max-w-full truncate rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9px] font-extrabold text-amber-800">{t("campaignDetail.additionalBriefingBadge")}</span>
                          ) : null}
                          {demandProgress(row) ? (
                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[9px] font-extrabold whitespace-nowrap text-slate-600">{t("campaignDetail.demandProgress", demandProgress(row)!)}</span>
                          ) : null}
                        </div>
                        {deliveryWhen.date ? (
                          <p className="m-0 text-[10px] font-bold text-slate-500">
                            {new Date(`${deliveryWhen.date}T00:00:00`).toLocaleDateString(locale)}
                            {" · "}
                            {deliveryWhen.personalized ? t("campaignDetail.personalizedBadge") : t("campaignDetail.generalBadge")}
                          </p>
                        ) : null}
                        <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2 text-[10px]">
                          <div className="flex flex-col justify-between rounded-lg border border-slate-200/60 bg-white/80 p-1.5">
                            <span className="text-[8px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.agreedFee")}</span>
                            <span className="mt-0.5 truncate font-black text-slate-800">{creatorPay(effectiveCreatorFee(row, campaign))}</span>
                          </div>
                          <div className="flex flex-col justify-between rounded-lg border border-slate-200/60 bg-white/80 p-1.5">
                            <span className="text-[8px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.deliveryStatus")}</span>
                            <span className={cn("mt-0.5 truncate font-black", deliveryClass(deliveryState))}>{deliveryLabel(deliveryState, t)}</span>
                          </div>
                          {campaign.is_barter ? (
                            <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-100 bg-amber-50/80 px-2 py-1.5">
                              <span className="text-[8px] font-extrabold tracking-wider text-amber-700 uppercase">{t("campaignDetail.barterShipment")}</span>
                              <BarterDeliveryBadge status={row.barter_shipment?.status} />
                            </div>
                          ) : null}
                        </div>
                        {expanded ? (
                          <div className="space-y-2 border-t border-slate-100 pt-2 text-[10px]">
                            <div className="flex items-center justify-between text-slate-500">
                              <span>{t("campaignDetail.contract")}:</span>
                              <span className={cn("font-bold uppercase", row.signature_status === "signed" ? "text-emerald-600" : "text-amber-600")}>{row.signature_status === "signed" ? t("campaignDetail.signed") : t("campaignDetail.pending")}</span>
                            </div>
                            <div className="flex items-center justify-between text-slate-500">
                              <span>{t("campaignDetail.payment")}:</span>
                              <span className={cn("font-bold uppercase", row.payment_status === "paid" ? "text-emerald-600" : row.payment_status === "scheduled" ? "text-indigo-600" : "text-rose-600")}>{row.payment_status === "paid" ? t("campaignDetail.paid") : row.payment_status === "scheduled" ? t("campaignDetail.scheduled") : t("campaignDetail.pending")}</span>
                            </div>
                            {isAdmin ? (
                              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5">
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setCreatorEdit({ amount: moneyToMask(row.amount, moneyCurrency(campaign)), delivery_type: creatorDeliveryLabel(row, campaign.deliverables), delivery_date: row.delivery_date || "", post_date: row.post_date || "", video_url: row.content?.video_url || "", published_link: row.content?.published_link || "" });
                                    setEditing(row);
                                  }}
                                  className="text-[10px] font-extrabold text-brand-primary hover:underline"
                                >
                                  {t("campaignDetail.editDelivery")}
                                </button>
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void removeCreator(row);
                                  }}
                                  className="text-[10px] font-bold text-rose-600 hover:underline"
                                >
                                  {t("campaignDetail.removeCreator")}
                                </button>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
            {campaign.is_secret && invitedPeople.length > 0 ? (
              <div className="flex flex-col gap-2.5 rounded-2xl border border-indigo-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-black tracking-wider text-indigo-800 uppercase">
                    <Send size={14} /> {t("campaignDetail.invitedListTitle")}
                  </h3>
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-black text-indigo-700">{invitedPeople.length}</span>
                </div>
                <p className="text-[11px] font-medium text-slate-500">{t("campaignDetail.invitedListHint")}</p>
                <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
                  {invitedPeople.map((row) => {
                    const declined = row.application_status === "declined";
                    const name = row.creator?.artistic_name || row.creator?.full_name || t("campaignDetail.creatorFallback");
                    return (
                      <div key={row.id} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2">
                        <Link href={`/creators/${row.creator_id}`} className="flex min-w-0 items-center gap-2">
                          <UserAvatar src={row.creator?.photo_url} name={name} size="custom" shape="rounded-xl" className="h-8 w-8 shrink-0 border border-slate-200" textClassName="text-[10px]" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-black text-slate-900">@{row.creator?.artistic_name || name}</p>
                            <p className={cn("text-[10px] font-bold", declined ? "text-slate-500" : "text-indigo-700")}>
                              {declined ? t("campaignDetail.declinedInviteStatus") : t("campaignDetail.awaitingInvite")}
                            </p>
                          </div>
                        </Link>
                        {isAdmin ? (
                          <div className="flex flex-wrap items-center gap-1">
                            <button type="button" onClick={() => void assign({ id: row.creator_id }, false)} className="rounded-lg bg-brand-primary px-2 py-1 text-[10px] font-bold text-white">
                              {t("campaignDetail.add")}
                            </button>
                            <button type="button" onClick={() => void assign({ id: row.creator_id }, true)} className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] font-bold text-brand-primary">
                              {declined ? t("campaignDetail.inviteAgain") : t("campaignDetail.resendInvite")}
                            </button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
          ) : null}

          <div className={cn(
            isCreator && "flex flex-col gap-5",
            !isCreator && creatorLayout === "split" && !detailModalOpen && "hidden lg:flex lg:col-span-8 lg:flex-col lg:gap-5",
            !isCreator && detailModalOpen && "app-modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-4",
            !isCreator && creatorLayout === "grid" && !detailModalOpen && "hidden",
          )}>
            {selected && selectedCreator ? (
              <div className={cn(
                "flex flex-col gap-5",
                !isCreator && detailModalOpen && "app-modal-panel relative z-10 max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-3 shadow-2xl sm:p-4",
              )}>
                {!isCreator && detailModalOpen ? (
                  <button type="button" onClick={() => setDetailModalOpen(false)} className="sticky top-0 z-10 inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-100">
                    <ArrowLeft size={14} /> {tc("back")}
                  </button>
                ) : null}
                <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <UserAvatar src={selectedCreator.photo_url} name={selectedCreator.artistic_name || selectedCreator.full_name} size="custom" shape="rounded-2xl" className="h-12 w-12 shrink-0 border border-indigo-100 shadow-xs" textClassName="text-base" />
                    <div className="min-w-0">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <h2 className="min-w-0 truncate text-base font-black text-slate-900">@{selectedCreator.artistic_name}</h2>
                        <span className="max-w-full truncate rounded-full border border-indigo-100 bg-indigo-50 px-2 py-0.5 text-[10px] font-extrabold text-brand-primary">{creatorDeliveryLabel(selected, campaign.deliverables) || t("campaignDetail.delivery")}</span>
                        {campaign.is_barter && selected.application_status === "approved" ? (
                          <BarterDeliveryBadge status={selected.barter_shipment?.status} />
                        ) : null}
                      </div>
                      <span className="text-xs font-semibold text-slate-400">
                        {[
                          selectedCreator.full_name,
                          selectedCreator.city || t("campaignDetail.brazil"),
                          campaign.limit_by_age ? (selectedCreator.age != null ? t("campaignDetail.creatorAge", { age: selectedCreator.age }) : t("campaignDetail.ageMissing")) : null,
                        ].filter(Boolean).join(" • ")}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/creators/${selected.creator_id}`} target="_blank" rel="noopener noreferrer" aria-label={t("campaignDetail.openProfile", { name: selectedCreator.artistic_name || selectedCreator.full_name })} className="flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200">
                      {t("campaignDetail.portfolio")} <ExternalLink size={12} aria-hidden="true" />
                    </Link>
                    {canManage ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCreatorEdit({ amount: moneyToMask(selected.amount, moneyCurrency(campaign)), delivery_type: creatorDeliveryLabel(selected, campaign.deliverables), delivery_date: selected.delivery_date || "", post_date: selected.post_date || "", video_url: selected.content?.video_url || "", published_link: selected.content?.published_link || "" });
                          setEditing(selected);
                        }}
                        className="flex items-center gap-1 rounded-xl bg-brand-primary px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-600"
                      >
                        <Edit3 size={12} /> {t("campaignDetail.editDetails")}
                      </button>
                    ) : null}
                  </div>
                </div>

                {!isCreator && campaign.is_barter ? (
                  <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4">
                    <p className="text-[10px] font-bold tracking-wider text-amber-700 uppercase">{t("campaignDetail.shippingAddress")}</p>
                    <SensitiveText
                      multiline
                      value={formatShippingLines(selectedCreator.shipping_address, selectedCreator.country, locale).join("\n")}
                      preview={maskShippingPreview(selectedCreator.shipping_address)}
                      empty={t("campaignDetail.shippingMissing")}
                      className="mt-1 text-sm font-semibold text-slate-800"
                    />
                  </div>
                ) : null}

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                    <span className="text-[9px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.agreedFee")}</span>
                    <span className="mt-1 truncate text-sm font-black text-slate-900">{creatorPay(effectiveCreatorFee(selected, campaign))}</span>
                  </div>
                  <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                    <span className="text-[9px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.deliveryFormat")}</span>
                    <span className="mt-1 text-sm font-black text-slate-800">{creatorDeliveryLabel(selected, campaign.deliverables) || t("campaignDetail.delivery")}</span>
                  </div>
                  <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                    <span className="text-[9px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.deliveryDate")}</span>
                    <span className="mt-1 truncate text-sm font-black text-slate-800">
                      {selectedDeliveryWhen.date
                        ? new Date(`${selectedDeliveryWhen.date}T00:00:00`).toLocaleDateString(locale)
                        : "—"}
                    </span>
                    {selectedDeliveryWhen.date ? (
                      <span className="mt-0.5 text-[9px] font-bold tracking-wider text-slate-400 uppercase">
                        {selectedDeliveryWhen.personalized ? t("campaignDetail.personalizedBadge") : t("campaignDetail.generalBadge")}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                    <span className="text-[9px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.postDate")}</span>
                    <span className="mt-1 truncate text-sm font-black text-slate-800">{selected.post_date ? new Date(`${selected.post_date}T00:00:00`).toLocaleDateString(locale) : "—"}</span>
                  </div>
                  <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                    <span className="text-[9px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.contract")}</span>
                    <span className={cn("mt-1 truncate text-xs font-black uppercase", selected.signature_status === "signed" ? "text-emerald-600" : "text-amber-600")}>{selected.signature_status === "signed" ? t("campaignDetail.signed") : t("campaignDetail.pending")}</span>
                  </div>
                  <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                    <span className="text-[9px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.contentStatus")}</span>
                    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5">
                      {selectedDeliveryState ? (
                        <span className={cn("truncate text-xs font-black uppercase", deliveryClass(selectedDeliveryState))}>{deliveryLabel(selectedDeliveryState, t, "detail")}</span>
                      ) : null}
                      {selectedDeliveryState === "approved" ? (
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[8px] font-extrabold tracking-wide text-emerald-800 uppercase">
                          {t("campaignDetail.contentApprovedTag")}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                {canManage ? (
                  <CampaignCreatorDates
                    key={`dates-${selected.id}`}
                    generalDate={campaign.delivery_date || null}
                    deliveryDate={selected.delivery_date}
                    postDate={selected.post_date || null}
                    canEdit
                    locale={locale}
                    onSave={(dates) => saveCreatorDates(selected.id, dates)}
                  />
                ) : null}

                <CampaignAdditionalBriefing
                  key={`pauta-${selected.id}`}
                  value={selected.additional_briefing || null}
                  canEdit={canManage}
                  companyName={campaign.company?.name}
                  onSave={(text) => saveAdditionalBriefing(selected.id, text)}
                />

                {canManage && selected.application_status === "approved" ? (
                  <CampaignCreatorDeliverables
                    key={`deliverables-${selected.id}`}
                    campaignDefaults={campaign.deliverables}
                    value={selected.deliverables}
                    onSave={(deliverables) => saveCreatorDeliverables(selected.id, deliverables)}
                  />
                ) : null}

                {selected.demands?.length ? (
                  <CampaignDemandsPanel
                    row={selected}
                    flow={campaign.approval_flow}
                    dueDate={effectiveCampaignDeliveryDate(selected, campaign).date}
                    canManage={canManage}
                    updating={updatingId === selected.id}
                    onSavePauta={(demandId, text) => saveDemandPauta(selected.id, demandId, text)}
                    onPautaChange={rememberDemandPauta}
                    onUpdate={async (demandId, body) => {
                      return patch(selected, { demand_id: demandId, ...body });
                    }}
                  />
                ) : null}

                {!selected.demands?.length && hasSubmittedMaterial(selected) ? (
                  <div className="flex flex-col gap-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                    {(selected.content?.script?.trim() || selected.content?.script_file_url?.trim() || selected.content?.video_url?.trim() || selected.content?.image_url?.trim() || selected.content?.published_link?.trim()) ? (
                      <div className="flex flex-col gap-3">
                        <span className="text-[10px] font-black tracking-wider text-slate-700 uppercase">{t("campaignDetail.submittedMaterialTitle")}</span>
                        <div className="flex flex-wrap items-center gap-2">
                          {selected.content?.script?.trim() || selected.content?.script_file_url ? (
                            <button
                              type="button"
                              onClick={() => setScriptPreviewOpen(true)}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2 text-[11px] font-bold whitespace-nowrap text-brand-primary transition-colors hover:border-indigo-200 hover:bg-white"
                            >
                              <ScrollText size={13} />
                              {selected.script_status === "submitted" || ((selected.content?.script || selected.content?.script_file_url) && selected.script_status !== "approved" && !selected.content?.video_url)
                                ? t("campaignDetail.viewScriptForApproval")
                                : t("campaignDetail.viewScript")}
                              {selected.content?.script_version ? (
                                <span className="rounded-full bg-white/80 px-1.5 py-0.5 text-[9px] font-extrabold text-indigo-700">
                                  {t("campaignDetail.scriptVersion", { n: selected.content.script_version })}
                                </span>
                              ) : null}
                            </button>
                          ) : null}
                          {resolvedVideoUrl(selected.content) ? (
                            <CampaignSubmittedVideo
                              compact
                              className="w-auto"
                              videoUrl={resolvedVideoUrl(selected.content)}
                              fileSize={selected.content.video_file_size}
                            />
                          ) : selected.script_status === "approved" ? (
                            <span className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-500">
                              <Video size={13} /> {t("campaignDetail.waitingVideo")}
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setHistoryOpen(true)}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold whitespace-nowrap text-slate-700 transition-colors hover:border-indigo-200 hover:bg-indigo-50 hover:text-brand-primary"
                          >
                            <History size={13} /> {t("campaignDetail.revisionHistory")}
                          </button>
                        </div>
                        {campaignVideoVersions(selected).length > 1 ? (
                          <div className="flex flex-col gap-1.5">
                            <p className="m-0 text-[10px] font-extrabold tracking-wider text-slate-500 uppercase">{t("campaignDetail.videoVersionsTitle")}</p>
                            {campaignVideoVersions(selected).map((version) => {
                              const driveHref = isGoogleDriveUrl(version.url) ? safeHttpUrl(version.url) : undefined;
                              const className = "inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-indigo-200 hover:bg-white";
                              const label = (
                                <>
                                  {driveHref ? <ExternalLink size={11} /> : <Play size={11} fill="currentColor" />}
                                  {driveHref ? t("campaignDetail.openDriveVersion", { n: version.version }) : t("campaignDetail.scriptVersion", { n: version.version })}
                                  {version.submittedAt ? (
                                    <span className="font-semibold text-slate-400">{new Date(version.submittedAt).toLocaleString(locale)}</span>
                                  ) : null}
                                </>
                              );
                              return driveHref ? (
                                <a key={`campaign-v${version.version}`} href={driveHref} target="_blank" rel="noreferrer" className={className}>
                                  {label}
                                </a>
                              ) : (
                                <button
                                  key={`campaign-v${version.version}`}
                                  type="button"
                                  onClick={() => setWatchingVideoUrl(version.url)}
                                  className={className}
                                >
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                        {selected.content?.image_url ? (
                          <a href={safeHttpUrl(mediaPublicUrl(selected.content.image_url) || selected.content.image_url)} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-xs font-bold text-slate-800">
                            <span className="truncate">{selected.content.image_url}</span>
                            <ExternalLink size={12} />
                          </a>
                        ) : null}
                        {selected.content?.published_link ? (
                          <div className="flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50 p-3">
                            <div className="flex items-center gap-2 truncate">
                              <Sparkles size={16} className="shrink-0 text-emerald-600" />
                              <span className="truncate text-xs font-bold text-emerald-900">{t("campaignDetail.publishedPost")}</span>
                            </div>
                            <a href={safeHttpUrl(selected.content.published_link)} target="_blank" rel="noreferrer" className="text-xs font-bold text-emerald-700 hover:underline">
                              {t("campaignDetail.viewPost")} ↗
                            </a>
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setHistoryOpen(true)}
                        className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold whitespace-nowrap text-slate-700 transition-colors hover:border-indigo-200 hover:bg-indigo-50 hover:text-brand-primary"
                      >
                        <History size={13} /> {t("campaignDetail.revisionHistory")}
                      </button>
                    )}
                    {selected.notes ? (
                      <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-3 text-xs text-amber-900">
                        <strong className={cn("mb-0.5 block", campaign.application_question?.trim() ? "text-[11px] leading-snug font-bold normal-case" : "")}>{campaign.application_question?.trim() || t("campaignDetail.creatorNotes")}</strong>
                        <span className="whitespace-pre-wrap">{selected.notes}</span>
                      </div>
                    ) : null}

                    {canManage ? (
                      <div className="mt-2 flex flex-col gap-4 rounded-2xl border border-slate-200 bg-slate-50/80 p-5">
                        {selected.delivery_status === "approved" ? (
                          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-800">
                            <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
                            {t(isBrandPosting(campaign.posting_profile) ? "campaignDetail.approvedBannerBrand" : "campaignDetail.approvedBanner", { name: selectedCreator.artistic_name })}
                          </div>
                        ) : null}
                        <ContentReactionNotes
                          scriptLiked={selected.script_liked}
                          scriptMessage={selected.script_reaction}
                          videoLiked={selected.video_liked}
                          videoMessage={selected.video_reaction}
                        />
                        {(selected.script_status === "approved" || selected.video_status === "approved" || selected.delivery_status === "approved" || selected.delivery_status === "published") ? (
                        <div className="flex flex-wrap gap-2">
                          {selected.script_status === "approved" ? (
                            <ContentReactionButton
                              label={t("contentReaction.likeScript")}
                              liked={selected.script_liked}
                              message={selected.script_reaction}
                              disabled={updatingId !== null}
                              onSave={(reaction) => patch(selected, reactionPayload("script", reaction))}
                            />
                          ) : null}
                          {selected.video_status === "approved" || selected.delivery_status === "approved" || selected.delivery_status === "published" ? (
                            <ContentReactionButton
                              label={t("contentReaction.likeVideo")}
                              liked={selected.video_liked}
                              message={selected.video_reaction}
                              disabled={updatingId !== null}
                              onSave={(reaction) => patch(selected, reactionPayload("video", reaction))}
                            />
                          ) : null}
                        </div>
                        ) : null}
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-[10px] font-black tracking-wider text-slate-700 uppercase">
                            <Edit3 size={13} className="text-brand-primary" /> {t("campaignDetail.decisionTitle")}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-400">{t("campaignDetail.decisionHint")}</span>
                        </div>
                        {selected.delivery_status === "approved" || selected.delivery_status === "published" ? (
                          <div className="flex flex-col gap-1.5">
                            <label className="text-[9px] font-bold tracking-wider text-slate-500 uppercase">{t("campaignDetail.publishedLinkLabel")}</label>
                            <input
                              type="url"
                              placeholder={t("campaignDetail.publishedLinkPh")}
                              value={publishedLinkDraft}
                              onChange={(event) => setPublishedLinkDraft(event.target.value)}
                              className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2.5 text-xs font-medium outline-none focus:border-emerald-500"
                            />
                            <p className="text-[10px] font-medium text-slate-500">
                              {t(selected.delivery_status === "published"
                                ? "campaignDetail.publishedLinkEditHint"
                                : "campaignDetail.concludeDemandHint")}
                            </p>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-3">
                            <div className="flex flex-col gap-1.5">
                              <label className="text-[9px] font-bold tracking-wider text-slate-500 uppercase">{t("campaignDetail.feedbackLabel")}</label>
                              <textarea
                                rows={3}
                                placeholder={t("campaignDetail.feedbackPh")}
                                value={feedback[selected.id] ?? selected.revision_details ?? ""}
                                onChange={(event) => setFeedback((prev) => ({ ...prev, [selected.id]: event.target.value }))}
                                className="w-full resize-y rounded-xl border border-slate-200 bg-white p-3 text-xs font-medium outline-none focus:border-brand-primary"
                              />
                            </div>
                            <div className="flex flex-col gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                              <label className="text-[9px] font-bold tracking-wider text-emerald-800 uppercase">{t("campaignDetail.publishedLinkLabel")}</label>
                              <p className="m-0 text-[11px] font-medium text-emerald-900">{t("campaignDetail.concludeWithPublishedLinkHint")}</p>
                              <input
                                type="url"
                                placeholder={t("campaignDetail.publishedLinkPh")}
                                value={publishedLinkDraft}
                                onChange={(event) => setPublishedLinkDraft(event.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium outline-none focus:border-brand-primary"
                              />
                            </div>
                          </div>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          {selected.delivery_status !== "approved" && selected.delivery_status !== "published" ? (
                            <button
                              type="button"
                              disabled={updatingId !== null || !(feedback[selected.id] || "").trim()}
                              onClick={async () => {
                                if (await patch(selected, { revision_details: feedback[selected.id] })) {
                                  await alertSuccess(t("campaignDetail.feedbackSaved"));
                                }
                              }}
                              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              {t("campaignDetail.saveFeedback")}
                            </button>
                          ) : (
                            <span />
                          )}
                          <div className="flex flex-wrap items-center gap-2">
                            {selected.delivery_status !== "approved" && selected.delivery_status !== "published" ? (
                              <>
                                <button type="button" disabled={updatingId !== null} onClick={() => void requestRevision(selected)} className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-[11px] font-black tracking-wider whitespace-nowrap text-rose-800 uppercase hover:bg-rose-100 disabled:opacity-50">
                                  {t("campaignDetail.requestRevision")}
                                </button>
                                {selected.script_status === "submitted" || (selected.content?.script && selected.script_status !== "approved" && !selected.content?.video_url && !publishedLinkDraft.trim()) ? (
                                  <button type="button" disabled={updatingId !== null} onClick={() => void approveWithReaction(selected, "script", { script_status: "approved", script_feedback: "" })} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-[11px] font-black tracking-wider whitespace-nowrap text-white uppercase shadow-xs hover:bg-emerald-700 disabled:opacity-50">
                                    <ThumbsUp size={12} fill="currentColor" /> {t("campaignDetail.approveScript")}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={updatingId !== null}
                                    onClick={() => {
                                      const published = publishedLinkDraft.trim();
                                      const body: Record<string, unknown> = {
                                        delivery_status: published ? "published" : "approved",
                                        script_status: "approved",
                                        video_status: "approved",
                                        revision_details: "",
                                      };
                                      if (published) body.published_link = published;
                                      void approveWithReaction(selected, "video", body);
                                    }}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-[11px] font-black tracking-wider whitespace-nowrap text-white uppercase shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <ThumbsUp size={12} fill="currentColor" />
                                    {publishedLinkDraft.trim() ? t("campaignDetail.approveWithPublishedLink") : t("campaignDetail.approveMaterial")}
                                  </button>
                                )}
                              </>
                            ) : null}
                            {selected.delivery_status === "approved" ? (
                              <>
                                <button
                                  type="button"
                                  disabled={updatingId !== null}
                                  onClick={() => void patch(selected, {
                                    delivery_status: "published",
                                    script_status: "approved",
                                    video_status: "approved",
                                    revision_details: "",
                                    script_feedback: "",
                                    video_feedback: "",
                                  })}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-[11px] font-black tracking-wider whitespace-nowrap text-emerald-800 uppercase hover:bg-emerald-50 disabled:opacity-50"
                                >
                                  <CheckCircle2 size={12} /> {t("campaignDetail.concludeWithoutLink")}
                                </button>
                                <button type="button" disabled={updatingId !== null || !publishedLinkDraft.trim()} onClick={() => void markPublished(selected)} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-[11px] font-black tracking-wider whitespace-nowrap text-white uppercase shadow-xs hover:bg-indigo-700 disabled:opacity-50">
                                  <Sparkles size={12} /> {t("campaignDetail.markPublished")}
                                </button>
                              </>
                            ) : null}
                            {selected.delivery_status === "published" ? (
                              <>
                                <button
                                  type="button"
                                  disabled={updatingId !== null || !publishedLinkDraft.trim() || publishedLinkDraft.trim() === (selected.content?.published_link || "").trim()}
                                  onClick={() => void markPublished(selected)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-[11px] font-black tracking-wider whitespace-nowrap text-white uppercase shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                                >
                                  <Sparkles size={12} /> {t("campaignDetail.updatePublishedLink")}
                                </button>
                                <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[11px] font-black tracking-wider text-emerald-800 uppercase">
                                  <CheckCircle2 size={12} /> {t("campaignDetail.publishedDone")}
                                </span>
                                <button
                                  type="button"
                                  disabled={updatingId !== null}
                                  onClick={() => void revertPublication(selected)}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-[11px] font-black tracking-wider whitespace-nowrap text-amber-950 uppercase hover:bg-amber-100 disabled:opacity-50"
                                >
                                  <Undo2 size={12} /> {t("campaignDetail.revertConclusion")}
                                </button>
                              </>
                            ) : null}
                          </div>
                        </div>
                        {selected.delivery_status === "revision" ? (
                          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-800">
                            <AlertCircle size={16} className="shrink-0 text-rose-600" />
                            {t("campaignDetail.revisionBanner")}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : !selected.demands?.length ? (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-slate-400 shadow-xs">
                    <Video size={28} className="text-slate-300" />
                    <span>{t("campaignDetail.waitingVideo")}</span>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-16 text-center text-slate-400 shadow-xs">
                <Users size={36} className="text-slate-300" />
                <h3 className="text-base font-bold text-slate-800">{t("campaignDetail.selectCreator")}</h3>
                <p className="max-w-sm text-xs text-slate-500">{t("campaignDetail.selectCreatorHint")}</p>
                {approvedCreators.length === 0 && isAdmin ? (
                  <button type="button" onClick={() => setAddOpen(true)} className="mt-2 flex items-center gap-1.5 rounded-xl bg-brand-primary px-4 py-2 text-xs font-bold text-white hover:bg-indigo-600">
                    <Plus size={14} /> {t("campaignDetail.addFirst")}
                  </button>
                ) : null}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {!isCreator && tab === "candidaturas" ? (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs md:flex-row md:items-center">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="flex items-center gap-2 text-base font-black tracking-tight text-slate-900">
                  <Users size={18} className="text-brand-primary" /> {t("campaignDetail.appsTitle")}
                </h3>
                <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-black text-brand-primary">
                  {reviewApps.length === 1 ? t("campaignDetail.appsCount", { count: reviewApps.length }) : t("campaignDetail.appsCountMany", { count: reviewApps.length })}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">{t("campaignDetail.appsHint")}</p>
            </div>
            <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={() => setAppFavoritesOnly((current) => !current)}
                className={cn(
                  "flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition",
                  appFavoritesOnly ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 bg-slate-50 text-slate-600 hover:border-rose-200 hover:text-rose-700",
                )}
              >
                <Heart size={13} className={appFavoritesOnly ? "fill-current" : ""} />
                {t("campaignDetail.favoritesFilter", { count: regionApps.filter((row) => row.favorited).length })}
              </button>
              <RegionSelect
                multiple
                theme="light"
                country={appRegionCountry}
                value={appRegions}
                onChange={setAppRegions}
                emptyLabel={t("campaignDetail.allRegions")}
                placeholder={t("campaignDetail.regionPh")}
                className="w-full sm:w-64"
                triggerClassName="h-9 rounded-xl border-slate-200 bg-slate-50 px-3 text-xs font-medium"
              />
              <div className="relative">
                <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
                <input value={appSearch} onChange={(event) => setAppSearch(event.target.value)} placeholder={t("campaignDetail.searchApps")} className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3.5 pl-9 text-xs font-medium focus:border-brand-primary focus:bg-white focus:outline-none sm:w-60" />
                {appSearch ? (
                  <button type="button" onClick={() => setAppSearch("")} className="absolute top-1/2 right-2.5 -translate-y-1/2 p-0.5 text-slate-400">
                    <X size={12} />
                  </button>
                ) : null}
              </div>
              {isAdmin ? (
                <button type="button" onClick={() => setAddOpen(true)} className="flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-slate-800">
                  <Plus size={14} /> {campaign.is_secret ? t("campaignDetail.addOrInvite") : t("campaignDetail.addManual")}
                </button>
              ) : null}
            </div>
          </div>
          <div className={cn("grid grid-cols-2 gap-3", campaign.is_secret ? "sm:grid-cols-5" : "sm:grid-cols-4")}>
            <button type="button" onClick={() => setAppFilter("all")} className={cn("cursor-pointer rounded-2xl border p-4 text-left shadow-xs", appFilter === "all" ? "border-brand-primary bg-indigo-50/80 ring-2 ring-brand-primary/20" : "border-slate-200 bg-white hover:border-slate-300")}>
              <div className="text-[10px] font-black tracking-wider text-slate-400 uppercase">{t("campaignDetail.appsTotal")}</div>
              <div className="mt-1 text-xl font-black text-slate-900 sm:text-2xl">{reviewApps.length}</div>
            </button>
            <button type="button" onClick={() => setAppFilter("pending")} className={cn("cursor-pointer rounded-2xl border p-4 text-left shadow-xs", appFilter === "pending" ? "border-amber-400 bg-amber-50/80 ring-2 ring-amber-400/20" : "border-slate-200 bg-white hover:border-slate-300")}>
              <div className="flex items-center justify-between text-[10px] font-black tracking-wider text-amber-600 uppercase">
                <span>{t("campaignDetail.appsPending")}</span>
                {reviewApps.some((row) => row.application_status === "pending") ? <span className="h-2 w-2 animate-ping rounded-full bg-amber-500" /> : null}
              </div>
              <div className="mt-1 text-xl font-black text-amber-700 sm:text-2xl">{reviewApps.filter((row) => row.application_status === "pending").length}</div>
            </button>
            <button type="button" onClick={() => setAppFilter("approved")} className={cn("cursor-pointer rounded-2xl border p-4 text-left shadow-xs", appFilter === "approved" ? "border-emerald-400 bg-emerald-50/80 ring-2 ring-emerald-400/20" : "border-slate-200 bg-white hover:border-slate-300")}>
              <div className="text-[10px] font-black tracking-wider text-emerald-600 uppercase">{t("campaignDetail.appsApproved")}</div>
              <div className="mt-1 text-xl font-black text-emerald-700 sm:text-2xl">{reviewApps.filter((row) => row.application_status === "approved").length}</div>
            </button>
            <button type="button" onClick={() => setAppFilter("rejected")} className={cn("cursor-pointer rounded-2xl border p-4 text-left shadow-xs", appFilter === "rejected" ? "border-rose-400 bg-rose-50/80 ring-2 ring-rose-400/20" : "border-slate-200 bg-white hover:border-slate-300")}>
              <div className="text-[10px] font-black tracking-wider text-rose-600 uppercase">{t("campaignDetail.appsRejected")}</div>
              <div className="mt-1 text-xl font-black text-rose-700 sm:text-2xl">{reviewApps.filter((row) => row.application_status === "rejected").length}</div>
            </button>
            {campaign.is_secret ? (
              <button type="button" onClick={() => setAppFilter("invited")} className={cn("cursor-pointer rounded-2xl border p-4 text-left shadow-xs", appFilter === "invited" ? "border-indigo-400 bg-indigo-50/80 ring-2 ring-indigo-400/20" : "border-slate-200 bg-white hover:border-slate-300")}>
                <div className="text-[10px] font-black tracking-wider text-indigo-600 uppercase">{t("campaignDetail.appsInvited")}</div>
                <div className="mt-1 text-xl font-black text-indigo-700 sm:text-2xl">{reviewApps.filter((row) => row.application_status === "invited" || row.application_status === "declined").length}</div>
              </button>
            ) : null}
          </div>
          {filteredApps.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-50 text-slate-400">
                <Users size={28} />
              </div>
              <h4 className="text-base font-bold text-slate-800">
                {appFilter === "pending" ? t("campaignDetail.emptyPending")
                  : appFilter === "approved" ? t("campaignDetail.emptyApproved")
                    : appFilter === "rejected" ? t("campaignDetail.emptyRejected")
                      : appFilter === "invited" ? t("campaignDetail.emptyInvited")
                      : t("campaignDetail.emptyAll")}
              </h4>
              <p className="max-w-md text-xs text-slate-500">
                {appSearch.trim() || appRegions.length > 0 || appFavoritesOnly ? t("campaignDetail.emptyFilters") : t("campaignDetail.emptyHint")}
              </p>
              {appSearch.trim() || appRegions.length > 0 || appFavoritesOnly ? (
                <button type="button" onClick={() => { setAppSearch(""); setAppRegions([]); setAppFavoritesOnly(false); }} className="cursor-pointer rounded-xl bg-slate-100 px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200">
                  {t("campaignDetail.clearFilters")}
                </button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {filteredApps.map((row) => {
                const isPending = row.application_status === "pending";
                const isInvited = row.application_status === "invited";
                const isDeclined = row.application_status === "declined";
                const isAppApproved = row.application_status === "approved";
                const isRejected = row.application_status === "rejected";
                const isUpdating = updatingId === row.id;
                const amountMasked = customAmounts[row.id] ?? moneyToMask(suggestedFee(row, campaign), moneyCurrency(campaign));
                const location = [row.creator?.city, row.creator?.state].filter(Boolean).join(", ");
                const followers = networkSize(row.creator?.metrics);
                const engagement = metricValue(row.creator?.metrics, ["engagementRate", "engagement_rate"]);
                const waUrl = whatsappLink(row.creator?.whatsapp, t("campaignDetail.whatsappText", { handle: row.creator?.artistic_name || "", campaign: campaign.name }));
                const niches = row.creator?.categories ?? [];

                return (
                  <div
                    key={row.id}
                    className={cn(
                      "flex flex-col justify-between gap-5 rounded-2xl border bg-white p-5 shadow-xs transition-all lg:flex-row lg:items-center",
                      isPending || isInvited ? "border-amber-200/90 ring-1 ring-amber-100 hover:border-amber-400" : isAppApproved ? "border-emerald-200/90 bg-emerald-50/20 hover:border-emerald-400" : "border-slate-200 opacity-80",
                    )}
                  >
                    <div className="flex min-w-0 items-start gap-4 sm:items-center">
                      <Link href={`/creators/${row.creator_id}`} className="group shrink-0">
                        <UserAvatar
                          src={row.creator?.photo_url}
                          name={row.creator?.artistic_name || row.creator?.full_name}
                          size="custom"
                          shape="rounded-2xl"
                          className="h-14 w-14 border-2 border-white shadow-sm transition-transform group-hover:scale-105"
                          textClassName="text-base font-black"
                        />
                      </Link>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={`/creators/${row.creator_id}`} className="flex items-center gap-1 text-sm font-black text-slate-900 transition hover:text-brand-primary">
                            @{row.creator?.artistic_name || t("campaignDetail.creatorFallback")}
                            <ArrowUpRight size={13} className="text-slate-400" />
                          </Link>
                          <span className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black tracking-wider uppercase",
                            isPending || isInvited ? "border border-amber-300 bg-amber-100 text-amber-800" : isAppApproved ? "border border-emerald-300 bg-emerald-100 text-emerald-800" : isDeclined ? "border border-slate-300 bg-slate-100 text-slate-700" : "border border-rose-300 bg-rose-100 text-rose-800",
                          )}>
                            {isPending || isInvited ? <Clock size={11} /> : isAppApproved ? <CheckCircle2 size={11} /> : <AlertCircle size={11} />}
                            {isInvited ? t("campaignDetail.awaitingInvite") : isDeclined ? t("campaignDetail.declinedInviteStatus") : isPending ? t("campaignDetail.pendingApproval") : isAppApproved ? t("campaignDetail.approvedCasting") : t("campaignDetail.rejectedApp")}
                          </span>
                          {campaign.is_barter && isAppApproved ? (
                            <BarterDeliveryBadge status={row.barter_shipment?.status} />
                          ) : null}
                          {row.favorited ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-black tracking-wider text-rose-700 uppercase">
                              <Heart size={11} className="fill-current" /> {t("campaignDetail.favorited")}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                          {row.creator?.full_name ? <span>{row.creator.full_name}</span> : null}
                          {row.creator?.full_name && location ? <span className="text-slate-300">•</span> : null}
                          {location ? <span>{location}</span> : null}
                        </div>
                        <CastingSocialLinks socials={row.creator?.socials} />
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {niches.slice(0, 3).map((niche) => (
                            <span key={niche} className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              {t(`available.niches.${niche}`, { defaultValue: niche })}
                            </span>
                          ))}
                          {followers ? (
                            <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">{t("campaignDetail.followersCount", { count: formatNumber(followers) })}</span>
                          ) : null}
                          {engagement ? (
                            <span className="rounded-md bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700">{t("campaignDetail.engagementRate", { rate: engagement })}</span>
                          ) : null}
                        </div>
                        {row.notes ? (
                          <div className="mt-2 max-w-xl rounded-xl border border-slate-200/80 bg-slate-50 p-2.5 text-xs text-slate-700">
                            <strong className={cn("mb-0.5 block text-slate-500", campaign.application_question?.trim() ? "text-[11px] leading-snug font-bold normal-case text-slate-700" : "text-[10px] font-bold tracking-wider uppercase")}>{campaign.application_question?.trim() || t("campaignDetail.creatorMessage")}</strong>
                            <span className="whitespace-pre-wrap">&ldquo;{row.notes}&rdquo;</span>
                          </div>
                        ) : null}
                        {isRejected && row.rejection_reason ? (
                          <div className="mt-2 max-w-xl rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                            <strong className="mb-0.5 block text-[10px] font-bold tracking-wider text-rose-600 uppercase">{t("campaignDetail.rejectionReason")}</strong>
                            &ldquo;{row.rejection_reason}&rdquo;
                          </div>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-stretch gap-4 border-t border-slate-100 pt-3 sm:flex-row sm:items-center lg:flex-col lg:items-end lg:border-t-0 lg:pt-0 xl:flex-row xl:items-center">
                      {hideCreatorValues ? (
                        <div className="flex min-w-[140px] flex-col gap-1">
                          <span className="text-[10px] font-black tracking-wider text-slate-500 uppercase">{t("campaignDetail.agreedFee")}</span>
                          <span className="text-xs font-black text-slate-900">{HIDDEN_CREATOR_VALUE}</span>
                        </div>
                      ) : (
                      <div className="flex min-w-[140px] flex-col gap-1">
                        <label className="text-[10px] font-black tracking-wider text-slate-500 uppercase">{t("campaignDetail.agreedFee")}</label>
                        <MoneyInput
                          currency={moneyCurrency(campaign)}
                          value={amountMasked}
                          disabled={!canManage || isAppApproved || campaign.is_barter || Boolean(campaign.is_benefit_coupon)}
                          onChange={(value) => setCustomAmounts((prev) => ({ ...prev, [row.id]: value }))}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-2.5 text-xs font-black text-slate-900 focus:border-brand-primary focus:bg-white focus:ring-2 focus:ring-brand-primary/20 focus:outline-none disabled:bg-slate-100 disabled:opacity-75"
                        />
                        <span className="text-[9px] font-medium text-slate-400">{campaign.is_benefit_coupon ? benefitCouponLine(t, campaign) : campaign.is_barter ? t("campaignDetail.barterFeeHint") : t("campaignDetail.feeAdjustable", { default: formatCurrency(Number(campaign.creator_cache) || 0, moneyCurrency(campaign)) })}</span>
                      </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        {canManage ? (
                          <button
                            type="button"
                            disabled={isUpdating}
                            title={row.favorited ? t("campaignDetail.unfavorite") : t("campaignDetail.favorite")}
                            onClick={() => void patch(row, { favorited: !row.favorited })}
                            className={cn(
                              "flex cursor-pointer items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold transition disabled:opacity-50",
                              row.favorited ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100" : "border-slate-200 bg-white text-slate-600 hover:border-rose-200 hover:text-rose-700",
                            )}
                          >
                            <Heart size={13} className={row.favorited ? "fill-current" : ""} />
                            <span className="hidden sm:inline">{row.favorited ? t("campaignDetail.favorited") : t("campaignDetail.favorite")}</span>
                          </button>
                        ) : null}
                        {isAdmin && waUrl ? (
                          <a href={waUrl} target="_blank" rel="noreferrer" title={t("campaignDetail.whatsappTitle")} className="flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 p-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100">
                            <MessageCircle size={15} />
                          </a>
                        ) : null}
                        <Link href={`/creators/${row.creator_id}`} title={t("campaignDetail.viewProfile")} className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-slate-50">
                          <Eye size={13} />
                          <span className="hidden sm:inline">{t("campaignDetail.profile")}</span>
                        </Link>
                        {canManage && isPending ? (
                          <>
                            <button type="button" disabled={isUpdating} onClick={() => setRejectModal({ row, reason: "" })} className="flex cursor-pointer items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50">
                              <X size={13} /> {t("campaignDetail.reject")}
                            </button>
                            <button type="button" disabled={isUpdating} onClick={() => void approveApplication(row, parseMoneyMask(amountMasked, moneyCurrency(campaign)))} className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-700 active:scale-95 disabled:opacity-50">
                              {isUpdating ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <Check size={14} />}
                              {t("campaignDetail.approveCasting")}
                            </button>
                          </>
                        ) : null}
                        {canManage && isAppApproved ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedId(row.id);
                                setActiveTab("entregas");
                              }}
                              className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-600"
                            >
                              <Video size={13} /> {t("campaignDetail.seeDeliveries")}
                            </button>
                            <button type="button" disabled={isUpdating} title={t("campaignDetail.revertPending")} onClick={() => void revertToPending(row)} className="cursor-pointer rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50">
                              <Edit3 size={14} />
                            </button>
                          </>
                        ) : null}
                        {isAdmin && (isInvited || isDeclined) ? (
                          <>
                            <button type="button" onClick={() => void assign({ id: row.creator_id }, false)} className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-bold text-white transition hover:bg-indigo-600">
                              <Plus size={13} /> {t("campaignDetail.add")}
                            </button>
                            <button type="button" onClick={() => void assign({ id: row.creator_id }, true)} className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-brand-primary transition hover:bg-indigo-100">
                              <Send size={13} /> {isDeclined ? t("campaignDetail.inviteAgain") : t("campaignDetail.resendInvite")}
                            </button>
                          </>
                        ) : null}
                        {canManage && isRejected ? (
                          <button type="button" disabled={isUpdating} onClick={() => void approveApplication(row, parseMoneyMask(amountMasked, moneyCurrency(campaign)))} className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-brand-primary transition hover:bg-indigo-100 disabled:opacity-50">
                            <CheckCircle2 size={13} /> {t("campaignDetail.reevaluate")}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {tab === "briefing" ? (
        <div className="flex flex-col gap-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-black text-slate-900">{t("campaignDetail.briefingTitle")}</h2>
              <p className="text-xs text-slate-500">{t("campaignDetail.briefingHint")}</p>
            </div>
            {canManage ? (
              <button type="button" onClick={openEdit} className="flex items-center gap-1.5 rounded-xl bg-brand-primary px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-600">
                <Edit3 size={14} /> {t("campaignDetail.editBriefing")}
              </button>
            ) : null}
          </div>
          <PostingProfileNotice profile={campaign.posting_profile} audience={isCreator ? "creator" : "team"} />
          {isCreator && applications[0] ? (
            <>
              <CampaignCreatorDates
                key={`briefing-${applications[0].id}`}
                generalDate={campaign.delivery_date || null}
                deliveryDate={applications[0].delivery_date}
                postDate={applications[0].post_date || null}
                canEdit={false}
                locale={locale}
              />
              <CampaignAdditionalBriefing
                key={`briefing-pauta-${applications[0].id}`}
                value={applications[0].additional_briefing || null}
                canEdit={false}
                companyName={campaign.company?.name}
              />
              {applications[0].application_status === "approved" && applications[0].demands?.length ? (
                <CreatorCampaignSubmissionPanel
                  campaign={campaign}
                  row={applications[0]}
                  onClose={() => undefined}
                  onSubmitted={() => void load()}
                  showBriefingToggle={false}
                  demandsOnly
                />
              ) : null}
            </>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
              <div>
                <p className="m-0 text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaigns.generalDeliveryDate")}</p>
                <p className="m-0 mt-0.5 text-sm font-black text-slate-900">
                  {campaign.delivery_date ? new Date(`${campaign.delivery_date}T00:00:00`).toLocaleDateString(locale) : t("campaignDetail.noGeneralDate")}
                </p>
              </div>
              <p className="m-0 max-w-xs text-right text-[11px] leading-relaxed text-slate-500">{t("campaigns.generalDeliveryDateHint")}</p>
            </div>
          )}
          <div className="flex flex-col gap-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="rounded-xl bg-indigo-600 p-2 text-white shadow-xs">
                  <Package size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">{t("campaignDetail.perCreator")}</h3>
                  <p className="text-xs text-slate-500">{t("campaignDetail.perCreatorHint")}</p>
                </div>
              </div>
              {countValue(campaign.deliverables?.deadline_days) ? (
                <div className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1 text-xs font-bold text-indigo-900 shadow-xs">
                  {t("campaignDetail.deadline", { count: countValue(campaign.deliverables?.deadline_days) })}
                </div>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
              {(
                [
                  [t("campaignDetail.reels"), campaign.deliverables?.reels, Clapperboard, "text-indigo-600", "bg-indigo-50"],
                  [t("campaignDetail.stories"), campaign.deliverables?.stories, Instagram, "text-amber-600", "bg-amber-50"],
                  [t("campaignDetail.tiktok"), campaign.deliverables?.tiktok, Clapperboard, "text-rose-600", "bg-rose-50"],
                  [t("campaignDetail.ugc"), campaign.deliverables?.ugc, Camera, "text-teal-600", "bg-teal-50"],
                  [t("campaignDetail.posts"), campaign.deliverables?.posts, Layers, "text-emerald-600", "bg-emerald-50"],
                  [t("campaignDetail.youtube"), campaign.deliverables?.youtube, Video, "text-red-600", "bg-red-50"],
                ] as const
              ).map(([label, value, Icon, color, badge]) => (
                <div key={label} className="flex items-center justify-between rounded-xl border border-indigo-100 bg-white p-3 shadow-xs">
                  <div className="flex items-center gap-2">
                    <Icon size={16} className={color} />
                    <span className="text-xs font-bold text-slate-700">{label}</span>
                  </div>
                  <span className={cn("rounded-md px-2 py-0.5 text-sm font-black text-slate-900", badge)}>{countValue(value)}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2 rounded-xl border border-indigo-100 bg-white p-3.5">
              <div className="text-xs text-slate-800">
                <span className="font-bold text-slate-500">{t("campaignDetail.summary")} </span>
                <span className="font-black text-brand-primary">{formatDeliverablesSummary(campaign.deliverables) || t("campaignDetail.summaryFallback")}</span>
              </div>
              {campaign.deliverables?.guidelines ? (
                <div className="border-t border-slate-100 pt-2 text-xs text-slate-600">
                  <span className="mb-0.5 block font-bold text-slate-500">{t("campaignDetail.guidelines")}</span>
                  <p className="whitespace-pre-wrap">{String(campaign.deliverables.guidelines)}</p>
                </div>
              ) : null}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {(
              [
                [t("campaignDetail.product"), campaign.briefing?.product, "bg-slate-50 border-slate-200"],
                [t("campaignDetail.message"), campaign.briefing?.key_message, "bg-slate-50 border-slate-200"],
                [t("campaignDetail.mustHave"), campaign.briefing?.must_have, "bg-emerald-50/50 border-emerald-200"],
                [t("campaignDetail.donts"), campaign.briefing?.donts, "bg-rose-50/50 border-rose-200"],
                [t("campaignDetail.cta"), campaign.briefing?.cta, "bg-indigo-50/50 border-indigo-200"],
              ] as const
            ).map(([label, value, box]) => (
              <div key={label} className={cn("space-y-1.5 rounded-xl border p-4", box)}>
                <span className="block text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">{label}</span>
                <p className="text-xs font-medium whitespace-pre-wrap text-slate-800">{String(value || t("campaignDetail.notInformed"))}</p>
              </div>
            ))}
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div>
                <span className="block text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.coupon")}</span>
                <span className="text-xs font-bold text-slate-800">{campaign.is_benefit_coupon ? benefitCouponLine(t, campaign) : String(campaign.briefing?.coupon || t("campaignDetail.noneItem"))}</span>
              </div>
              <div>
                <span className="block text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaignDetail.hashtags")}</span>
                <span className="text-xs font-bold text-brand-primary">{String(campaign.briefing?.hashtags || t("campaignDetail.noneItem"))}</span>
              </div>
              {briefingScriptDocument(campaign.briefing as Record<string, unknown> | null) ? (
                <div>
                  <span className="block text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">{t("campaigns.briefingScriptFile")}</span>
                  <ScriptDocumentLink
                    url={String(campaign.briefing?.script_file_url)}
                    filename={String(campaign.briefing?.script_file_name || "")}
                  />
                </div>
              ) : null}
            </div>
          </div>
          {campaign.has_custom_contract && campaign.custom_contract_terms ? (
            <div className="flex flex-col gap-2 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-5">
              <span className="flex items-center gap-1.5 text-[10px] font-extrabold tracking-wider text-indigo-800 uppercase">
                <Scale size={14} /> {t("campaignDetail.customContract")}
              </span>
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-800">{campaign.custom_contract_terms}</p>
            </div>
          ) : null}
        </div>
      ) : null}

      {!isCreator && tab === "metricas" ? (
        <CampaignMetricsPanel
          campaign={campaign}
          rows={approvedCreators}
          locale={locale}
          formatNumber={formatNumber}
          onCampaign={setCampaign}
        />
      ) : null}

      {!isCreator && tab === "financeiro" ? (
        <div className="flex flex-col gap-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-lg font-black text-slate-900">{t("campaignDetail.financeTitle")}</h2>
            <p className="text-xs text-slate-500">{t("campaignDetail.financeHint")}</p>
          </div>
          {campaign.is_benefit_coupon ? (
            <div className="rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3">
              <p className="text-sm font-black text-violet-950">{benefitCouponLine(t, campaign)}</p>
              <p className="mt-1 text-xs font-medium text-violet-800">{t("campaigns.benefitCouponFinanceHint")}</p>
            </div>
          ) : null}
          {isAdmin && cashPayout ? (
            <div className="flex flex-col gap-3 rounded-2xl border border-purple-100 bg-purple-50/50 p-4 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <AgencyFeePercentField
                  value={agencyFeeDraft}
                  onChange={setAgencyFeeDraft}
                  totalBudget={totalBudget}
                  formatCurrency={(amount) => formatCurrency(amount, moneyCurrency(campaign))}
                  disabled={savingFee}
                />
              </div>
              <button
                type="button"
                disabled={savingFee}
                onClick={() => void saveAgencyFee()}
                className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-purple-600 px-4 text-xs font-extrabold text-white hover:bg-purple-700 disabled:opacity-50"
              >
                {savingFee ? tc("saving") : t("campaignDetail.saveAgencyFee")}
              </button>
            </div>
          ) : null}
          {cashPayout ? (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                <p className="text-[10px] font-black tracking-wider text-slate-400 uppercase">{t("campaignDetail.paySummaryTotal")}</p>
                <p className="mt-1 text-lg font-black text-slate-900">{creatorPay(financeSummary.total)}</p>
              </div>
              <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 px-4 py-3">
                <p className="text-[10px] font-black tracking-wider text-emerald-700 uppercase">{t("campaignDetail.paySummaryReady")}</p>
                <p className="mt-1 text-lg font-black text-emerald-800">{creatorPay(financeSummary.ready)}</p>
              </div>
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 px-4 py-3">
                <p className="text-[10px] font-black tracking-wider text-indigo-700 uppercase">{t("campaignDetail.paySummaryScheduled")}</p>
                <p className="mt-1 text-lg font-black text-indigo-800">{creatorPay(financeSummary.scheduled)}</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                <p className="text-[10px] font-black tracking-wider text-slate-400 uppercase">{t("campaignDetail.paySummaryPaid")}</p>
                <p className="mt-1 text-lg font-black text-slate-900">{creatorPay(financeSummary.paid)}</p>
              </div>
            </div>
          ) : null}
          {canManage && cashPayout ? (
            <div className="flex flex-col gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs font-semibold text-violet-900">{t("campaignDetail.financeInvoiceHint")}</p>
              <Link href="/finance" className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-violet-700 px-4 text-xs font-extrabold text-white hover:bg-violet-800">
                {t("campaignDetail.openFinance")}
              </Link>
            </div>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-black tracking-wider text-slate-500 uppercase">
                  <th className="px-4 py-3">{t("campaignDetail.colCreator")}</th>
                  <th className="px-4 py-3">{t("campaignDetail.colFormat")}</th>
                  <th className="px-4 py-3">{t("campaignDetail.colContent")}</th>
                  <th className="px-4 py-3">{t("campaignDetail.colFee")}</th>
                  <th className="px-4 py-3">{t("campaignDetail.colContract")}</th>
                  <th className="px-4 py-3">{t("campaignDetail.colPayment")}</th>
                  <th className="px-4 py-3 text-right">{t("campaignDetail.colActions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {approvedCreators.map((row) => {
                  const deliveryState = visibleDeliveryState(row, campaign);
                  const contentOk = isApprovedDelivery(deliveryState);
                  const amount = effectiveCreatorFee(row, campaign);
                  const pay = paymentBadge(row.payment_status);
                  const unpaid = row.payment_status !== "paid";
                  const showFinanceLink = canManage && unpaid && cashPayout;
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5 font-bold text-slate-900">
                        <div className="flex items-center gap-2">
                          <UserAvatar src={row.creator?.photo_url} name={row.creator?.artistic_name || row.creator?.full_name} size="custom" shape="rounded-lg" className="h-7 w-7 border border-slate-200" textClassName="text-[10px]" />
                          <div className="min-w-0">
                            <p>@{row.creator?.artistic_name}</p>
                            {row.creator?.pix_key ? (
                              <p className="truncate text-[10px] font-semibold text-slate-500">{t("campaignDetail.pixKey")}: {row.creator.pix_key}</p>
                            ) : null}
                            {row.creator?.bank_account?.bank_name ? (
                              <p className="truncate text-[10px] font-semibold text-slate-500">{formatBankLines(row.creator.bank_account, { checking: tp("bankChecking"), savings: tp("bankSavings"), agency: tp("bankAgency"), account: tp("bankAccount") }).filter((line) => line !== row.creator?.pix_key).join(" · ")}</p>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-600">{creatorDeliveryLabel(row, campaign.deliverables) || t("campaignDetail.delivery")}</td>
                      <td className="px-4 py-3.5">
                        <span className={cn("rounded-full border px-2 py-0.5 text-[9px] font-black uppercase", contentOk ? "border-emerald-200 bg-emerald-50 text-emerald-700" : deliveryState === "contentOverdue" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-amber-200 bg-amber-50 text-amber-700")}>
                          {deliveryLabel(deliveryState, t)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-black text-slate-900">{creatorPay(amount)}</p>
                        {row.payment_status === "scheduled" && row.payment_date ? (
                          <p className="text-[10px] font-semibold text-indigo-600">{t("campaignDetail.scheduledFor", { date: formatPayDate(row.payment_date) })}</p>
                        ) : null}
                        {row.payment_status === "paid" && row.payment_date ? (
                          <p className="text-[10px] font-semibold text-emerald-600">{t("campaignDetail.paidOn", { date: formatPayDate(row.payment_date) })}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={cn("rounded-full border px-2 py-0.5 text-[9px] font-black uppercase", row.signature_status === "signed" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700")}>
                          {row.signature_status === "signed" ? t("campaignDetail.signed") : t("campaignDetail.pending")}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={cn("rounded-full border px-2 py-0.5 text-[9px] font-black uppercase", pay.className)}>{pay.label}</span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col items-end gap-1.5">
                          {showFinanceLink ? (
                            <Link href="/finance" className="inline-flex h-8 items-center rounded-lg bg-violet-700 px-2.5 text-[10px] font-extrabold text-white hover:bg-violet-800">
                              {t("campaignDetail.openFinance")}
                            </Link>
                          ) : null}
                          {!contentOk && unpaid && cashPayout ? (
                            <p className="max-w-[180px] text-right text-[10px] font-medium text-amber-700">{t("campaignDetail.waitingContentHint")}</p>
                          ) : null}
                          {canManage ? (
                            <button
                              type="button"
                              onClick={() => {
                                setCreatorEdit({ amount: moneyToMask(row.amount, moneyCurrency(campaign)), delivery_type: creatorDeliveryLabel(row, campaign.deliverables), delivery_date: row.delivery_date || "", post_date: row.post_date || "", video_url: row.content?.video_url || "", published_link: row.content?.published_link || "" });
                                setEditing(row);
                              }}
                              className="font-bold text-brand-primary hover:underline"
                            >
                              {t("campaignDetail.editDelivery")}
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {approveOpen ? (
        <ApproveAgencyCampaignModal
          campaign={campaign}
          onClose={() => setApproveOpen(false)}
          onApproved={() => {
            setApproveOpen(false);
            void load();
          }}
        />
      ) : null}

      <AnimatePresence>
        {addOpen ? (
          <div className="app-modal-overlay fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-3 sm:p-4">
            <motion.button type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setAddOpen(false)} aria-label={tc("close")} />
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} className="app-modal-panel relative z-10 my-auto flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
              <div className="flex shrink-0 items-center justify-between border-b border-[#E2E8F0] p-5 sm:p-6">
                <div>
                  <h2 className="text-xl font-bold text-[#0F172A]">{campaign.is_secret ? t("campaignDetail.addOrInviteTitle") : t("campaignDetail.addCreatorTitle")}</h2>
                  <p className="text-xs text-slate-500">{campaign.is_secret ? t("campaignDetail.addOrInviteHint") : t("campaignDetail.addCreatorHint")}</p>
                </div>
                <button type="button" onClick={() => setAddOpen(false)} className="p-1 font-bold text-slate-400">✕</button>
              </div>
              <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-5 sm:p-6">
                {campaign.is_secret ? (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[11px] font-black tracking-wider text-indigo-700 uppercase">{t("campaignDetail.invitedListTitle")}</h3>
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-black text-indigo-700">{invitedPeople.length}</span>
                    </div>
                    <p className="text-[11px] text-slate-500">{t("campaignDetail.invitedListHint")}</p>
                    {(() => {
                      const term = pickerSearch.trim().toLowerCase();
                      const visibleInvited = invitedPeople.filter((row) => {
                        if (!term) return true;
                        return (row.creator?.artistic_name || "").toLowerCase().includes(term) || (row.creator?.full_name || "").toLowerCase().includes(term);
                      });
                      if (invitedPeople.length === 0) {
                        return <p className="rounded-xl border border-dashed border-indigo-200 bg-indigo-50/50 px-3 py-4 text-center text-xs font-semibold text-slate-500">{t("campaignDetail.invitedListEmpty")}</p>;
                      }
                      if (visibleInvited.length === 0) {
                        return <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs font-semibold text-slate-500">{t("campaignDetail.noCreatorFound")}</p>;
                      }
                      return visibleInvited.map((row) => {
                          const declined = row.application_status === "declined";
                          const name = row.creator?.artistic_name || row.creator?.full_name || t("campaignDetail.creatorFallback");
                          return (
                            <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5">
                              <div className="flex min-w-0 items-center gap-3">
                                <UserAvatar src={row.creator?.photo_url} name={name} size="custom" shape="rounded-xl" className="h-10 w-10 shrink-0 border border-slate-200" textClassName="text-xs" />
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-black text-slate-900">@{row.creator?.artistic_name || name}</p>
                                  {row.creator?.full_name ? <p className="truncate text-xs text-slate-500">{row.creator.full_name}</p> : null}
                                  <span className={cn("mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-black uppercase", declined ? "border-slate-200 bg-white text-slate-600" : "border-indigo-200 bg-white text-indigo-700")}>
                                    {declined ? t("campaignDetail.declinedInviteStatus") : t("campaignDetail.awaitingInvite")}
                                  </span>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <button type="button" onClick={() => void assign({ id: row.creator_id }, false)} className="rounded-xl bg-brand-primary px-3 py-1.5 text-xs font-bold text-white">
                                  {t("campaignDetail.add")}
                                </button>
                                <button type="button" onClick={() => void assign({ id: row.creator_id }, true)} className="rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-brand-primary">
                                  {declined ? t("campaignDetail.inviteAgain") : t("campaignDetail.resendInvite")}
                                </button>
                              </div>
                            </div>
                          );
                      });
                    })()}
                  </div>
                ) : null}
                {campaign.is_secret ? (
                  <h3 className="pt-1 text-[11px] font-black tracking-wider text-slate-500 uppercase">{t("campaignDetail.inviteOthersTitle")}</h3>
                ) : null}
                <div className="grid gap-2 sm:grid-cols-[1fr_180px_180px]">
                  <input
                    value={pickerSearch}
                    onChange={(event) => setPickerSearch(event.target.value)}
                    placeholder={t("creatorGroups.search")}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                  <Select2Field
                    theme="light"
                    searchable={false}
                    value={pickerNetwork}
                    options={[
                      { value: "all", label: t("creators.allNetworkSizes") },
                      { value: "nano", label: t("creators.networkNano") },
                      { value: "micro", label: t("creators.networkMicro") },
                      { value: "mid", label: t("creators.networkMid") },
                      { value: "macro", label: t("creators.networkMacro") },
                      { value: "mega", label: t("creators.networkMega") },
                    ]}
                    onChange={setPickerNetwork}
                  />
                  <Select2Field
                    theme="light"
                    value={pickerGroup}
                    options={[
                      { value: "all", label: t("creators.allGroups") },
                      ...audienceGroups.map((group) => ({ value: String(group.id), label: group.name })),
                    ]}
                    onChange={setPickerGroup}
                  />
                </div>
                {creators.filter((creator) => {
                  const term = pickerSearch.trim().toLowerCase();
                  const bounds = pickerNetwork !== "all" ? NETWORK_TIER_BOUNDS[pickerNetwork as keyof typeof NETWORK_TIER_BOUNDS] : null;
                  const group = audienceGroups.find((item) => String(item.id) === pickerGroup);
                  const matchesSearch = !term || (creator.artistic_name || "").toLowerCase().includes(term) || (creator.full_name || "").toLowerCase().includes(term);
                  const matchesNetwork = !bounds || matchesNetworkRange(networkSize(creator.metrics), bounds.min, bounds.max);
                  const matchesGroup = !group || (group.creators ?? []).some((member) => member.id === creator.id);
                  const listedAsInvited = campaign.is_secret && invitedPeople.some((row) => row.creator_id === creator.id);
                  return matchesSearch && matchesNetwork && matchesGroup && !listedAsInvited;
                }).map((creator) => {
                  const participation = applications.find((row) => row.creator_id === creator.id);
                  const already = participation?.application_status === "approved";
                  const pendingInvite = campaign.is_secret && participation?.application_status === "invited";
                  const declinedInvite = campaign.is_secret && participation?.application_status === "declined";
                  return (
                    <div key={creator.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <div className="flex items-center gap-3">
                        <UserAvatar src={creator.photo_url} name={creator.artistic_name || creator.full_name} size="custom" shape="rounded-xl" className="h-10 w-10 border border-slate-200" textClassName="text-xs" />
                        <div>
                          <p className="text-sm font-black text-slate-900">@{creator.artistic_name}</p>
                          {creator.full_name ? <p className="text-xs text-slate-500">{creator.full_name}</p> : null}
                          <p className="text-[11px] font-semibold text-slate-500">{formatNumber(networkSize(creator.metrics))}</p>
                        </div>
                      </div>
                      {already ? (
                        <span className="text-[11px] font-bold text-slate-400">{t("campaignDetail.alreadyIn")}</span>
                      ) : campaign.is_secret ? (
                        <div className="flex shrink-0 items-center gap-2">
                          <button type="button" onClick={() => void assign(creator, false)} className="rounded-xl bg-brand-primary px-3 py-1.5 text-xs font-bold text-white">
                            {t("campaignDetail.add")}
                          </button>
                          <button type="button" onClick={() => void assign(creator, true)} className="rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-brand-primary">
                            {pendingInvite ? t("campaignDetail.resendInvite") : declinedInvite ? t("campaignDetail.inviteAgain") : t("campaignDetail.invite")}
                          </button>
                        </div>
                      ) : (
                        <button type="button" onClick={() => void assign(creator, false)} className="rounded-xl bg-brand-primary px-3 py-1.5 text-xs font-bold text-white">
                          {t("campaignDetail.add")}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {imageOpen ? (
          <div className="app-modal-overlay fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-3 sm:p-4">
            <motion.button type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setImageOpen(false)} aria-label={tc("close")} />
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} className="app-modal-panel relative z-10 my-auto flex w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] p-5 sm:p-6">
                <div>
                  <h2 className="text-xl font-bold text-[#0F172A]">{t("campaignDetail.changeCover")}</h2>
                  <p className="text-xs text-slate-500">{t("campaignDetail.changeCoverHint")}</p>
                </div>
                <button type="button" onClick={() => setImageOpen(false)} className="p-1 font-bold text-slate-400">✕</button>
              </div>
              <div className="flex flex-col gap-4 p-5 sm:p-6">
                <CoverPicker value={imageUrl} onChange={setImageUrl} label={t("campaignDetail.coverLabel")} />
                <div className="flex justify-end gap-3 border-t border-slate-100 pt-3">
                  <button type="button" onClick={() => setImageOpen(false)} className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">{tc("cancel")}</button>
                  <button type="button" onClick={() => void saveImage()} className="flex items-center gap-1.5 rounded-xl bg-brand-primary px-5 py-2 text-xs font-extrabold text-white shadow-md hover:bg-indigo-600">
                    <CheckCircle2 size={14} /> {t("campaignDetail.saveImage")}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {editOpen ? (
          <div className="app-modal-overlay fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-3 sm:p-4">
            <motion.button type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setEditOpen(false)} aria-label={tc("close")} />
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} className="app-modal-panel relative z-10 my-auto flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
              <div className="flex shrink-0 items-center justify-between border-b border-[#E2E8F0] p-5 sm:p-6">
                <h2 className="text-xl font-bold text-[#0F172A]">{t("campaignDetail.editCampaignTitle")}</h2>
                <button type="button" onClick={() => setEditOpen(false)} className="p-1 font-bold text-slate-400">✕</button>
              </div>
              <form noValidate onSubmit={saveCampaign} className="flex flex-1 flex-col gap-4 overflow-y-auto p-5 sm:p-6">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{t("campaigns.name")}</label>
                  <input className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" value={editForm.name} onChange={(event) => setEditForm({ ...editForm, name: event.target.value })} />
                </div>
                <CoverPicker value={imageUrl} onChange={setImageUrl} label={t("campaignDetail.coverLabel")} />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {isAdmin ? (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{t("campaigns.company")}</label>
                      <Select2Field theme="light" searchable={false} value={editForm.company_id} options={companies.map((company) => ({ value: String(company.id), label: company.name }))} onChange={(value) => setEditForm({ ...editForm, company_id: value, state: "", company_landing_page_id: "", creator_group_ids: [] })} />
                    </div>
                  ) : null}
                  {canChangeStatus ? (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{t("campaigns.colStatus")}</label>
                      <Select2Field
                        theme="light"
                        searchable={false}
                        value={editForm.status}
                        options={(isPendingAgency(editForm.status) ? ["pending_agency", ...STATUSES] : [...STATUSES]).map((status) => ({
                          value: status,
                          label: status === "pending_agency" ? t("status.pending_agency") : t(STATUS_LABEL[status as (typeof STATUSES)[number]]),
                        }))}
                        onChange={(value) => setEditForm({ ...editForm, status: value })}
                      />
                    </div>
                  ) : null}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{t("campaigns.budget", { currency: moneyCurrency(campaign) })}</label>
                    <MoneyInput currency={moneyCurrency(campaign)} disabled={editForm.is_barter || editForm.is_benefit_coupon} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-brand-primary disabled:bg-slate-100" value={editForm.total_budget} onChange={(value) => setEditForm({ ...editForm, total_budget: value })} />
                  </div>
                  {hideCreatorValues ? null : (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{t("campaigns.creatorCache", { currency: moneyCurrency(campaign) })}</label>
                    <MoneyInput currency={moneyCurrency(campaign)} disabled={editForm.is_barter || editForm.is_benefit_coupon} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-brand-primary disabled:bg-slate-100" value={editForm.creator_cache} onChange={(value) => setEditForm({ ...editForm, creator_cache: value })} />
                  </div>
                  )}
                  {isAdmin ? (
                    <AgencyFeePercentField
                      value={editForm.agency_fee_percent}
                      onChange={(value) => setEditForm({ ...editForm, agency_fee_percent: value })}
                      totalBudget={editForm.is_barter || editForm.is_benefit_coupon ? 0 : editForm.total_budget ? parseMoneyMask(editForm.total_budget, moneyCurrency(campaign)) : 0}
                      formatCurrency={(amount) => formatCurrency(amount, moneyCurrency(campaign))}
                      disabled={editForm.is_barter || editForm.is_benefit_coupon}
                    />
                  ) : null}
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{t("campaigns.startDate")}</label>
                    <input type="date" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" value={editForm.start_date} onChange={(event) => setEditForm({ ...editForm, start_date: event.target.value })} />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{t("campaigns.endDate")}</label>
                    <input type="date" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" value={editForm.end_date} onChange={(event) => setEditForm({ ...editForm, end_date: event.target.value })} />
                  </div>
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{t("campaigns.generalDeliveryDate")}</label>
                    <input type="date" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs sm:w-56" value={editForm.delivery_date} onChange={(event) => setEditForm({ ...editForm, delivery_date: event.target.value })} />
                    <span className="text-[10px] font-medium normal-case tracking-normal text-slate-500">{t("campaigns.generalDeliveryDateHint")}</span>
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{t("campaigns.approvalLabel")}</label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {(
                      [
                        {
                          id: "script_and_video" as const,
                          icon: FileText,
                          title: t("campaigns.flowScriptVideo"),
                          hint: t("campaigns.flowScriptVideoHint"),
                          badge: t("campaigns.flowScriptVideoBadge"),
                          recommended: true,
                        },
                        {
                          id: "video_only" as const,
                          icon: Video,
                          title: t("campaigns.flowVideo"),
                          hint: t("campaigns.flowVideoHint"),
                          badge: t("campaigns.flowVideoBadge"),
                          recommended: false,
                        },
                        {
                          id: "script_only" as const,
                          icon: FileText,
                          title: t("campaigns.flowScript"),
                          hint: t("campaigns.flowScriptHint"),
                          badge: t("campaigns.flowScriptBadge"),
                          recommended: false,
                        },
                      ] as const
                    ).map((option) => {
                      const Icon = option.icon;
                      const selected = editForm.approval_flow === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => setEditForm({ ...editForm, approval_flow: option.id })}
                          className={cn(
                            "flex cursor-pointer flex-col justify-between gap-2 rounded-2xl border p-3 text-left transition-all",
                            selected
                              ? "border-indigo-600 bg-indigo-50/70 text-indigo-950 ring-2 ring-indigo-500/20"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                          )}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="flex items-center gap-1.5 text-[11px] font-black">
                              <Icon size={13} className={selected ? "text-indigo-600" : "text-slate-400"} />
                              {option.title}
                            </span>
                            <span
                              className={cn(
                                "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px]",
                                selected ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300",
                              )}
                            >
                              {selected ? "✓" : ""}
                            </span>
                          </div>
                          <p className="text-[10px] leading-snug text-slate-500">{option.hint}</p>
                          <span
                            className={cn(
                              "self-start rounded-md border px-2 py-0.5 text-[9px] font-bold",
                              option.recommended
                                ? "border-indigo-100 bg-white/80 text-indigo-600"
                                : "border-slate-200 bg-white/80 text-slate-600",
                            )}
                          >
                            {option.badge}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{t("campaigns.objective")}</label>
                  <textarea
                    rows={2}
                    placeholder={t("deliveries.objectivePh")}
                    className="w-full resize-none rounded-xl border border-slate-200 p-2.5 text-xs font-medium"
                    value={editForm.objective}
                    onChange={(event) => setEditForm({ ...editForm, objective: event.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{t("campaigns.applicationQuestionLabel")}</label>
                  <p className="text-[10px] leading-relaxed font-medium text-slate-500">{t("campaigns.applicationQuestionHint")}</p>
                  <textarea
                    rows={3}
                    maxLength={2000}
                    placeholder={t("campaigns.applicationQuestionPh")}
                    className="w-full resize-y rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-medium"
                    value={editForm.application_question}
                    onChange={(event) => setEditForm({ ...editForm, application_question: event.target.value })}
                  />
                </div>
                <div className="flex flex-wrap gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={editForm.is_secret} onChange={(event) => setEditForm({ ...editForm, is_secret: event.target.checked })} /> {t("deliveries.secretNda")}</label>
                  <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={editForm.is_direct_contract} onChange={(event) => setEditForm({ ...editForm, is_direct_contract: event.target.checked })} /> {t("deliveries.directCompany")}</label>
                  <label className="flex items-center gap-2 text-xs font-bold text-amber-700"><input type="checkbox" checked={editForm.is_barter} onChange={(event) => setEditForm({ ...editForm, is_barter: event.target.checked, is_benefit_coupon: event.target.checked ? false : editForm.is_benefit_coupon })} /> {t("deliveries.barterProducts")}</label>
                </div>
                <BenefitCouponFields
                  enabled={editForm.is_benefit_coupon}
                  onEnabledChange={(value) => setEditForm({ ...editForm, is_benefit_coupon: value, is_barter: value ? false : editForm.is_barter })}
                  code={editForm.benefit_coupon_code}
                  onCodeChange={(value) => setEditForm({ ...editForm, benefit_coupon_code: value })}
                  discount={editForm.benefit_discount_percent}
                  onDiscountChange={(value) => setEditForm({ ...editForm, benefit_discount_percent: value })}
                  commission={editForm.benefit_commission_percent}
                  onCommissionChange={(value) => setEditForm({ ...editForm, benefit_commission_percent: value })}
                />
                <div className="flex flex-col gap-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
                  <label className="flex items-start gap-2 text-xs font-bold">
                    <input type="checkbox" checked={editForm.has_custom_contract} onChange={(event) => setEditForm({ ...editForm, has_custom_contract: event.target.checked })} className="mt-0.5" />
                    <span>
                      {t("campaigns.customContractTitle")}
                      <span className="mt-1 block text-[10px] font-medium text-slate-500">{t("campaigns.customContractHint")}</span>
                    </span>
                  </label>
                  {editForm.has_custom_contract ? (
                    <textarea
                      rows={8}
                      placeholder={t("campaigns.customContractTermsPh")}
                      className="w-full resize-y rounded-xl border border-slate-200 p-2.5 text-xs font-medium"
                      value={editForm.custom_contract_terms}
                      onChange={(event) => setEditForm({ ...editForm, custom_contract_terms: event.target.value })}
                    />
                  ) : null}
                </div>
                <CampaignAudienceFields
                  companyId={Number(editForm.company_id) || campaign.company_id}
                  groupIds={campaign.creator_group_id ? [campaign.creator_group_id] : editForm.creator_group_ids}
                  onGroupIdsChange={(ids) => setEditForm({ ...editForm, creator_group_ids: ids })}
                  lockedLevel={campaign.creator_group_id ? { id: campaign.creator_group_id, name: campaign.level?.name || campaign.creator_groups?.find((group) => group.id === campaign.creator_group_id)?.name || "" } : null}
                  tier={editForm.network_tier}
                  onTierChange={(value) => setEditForm({ ...editForm, network_tier: value, min_followers: value === "custom" ? editForm.min_followers : "", max_followers: value === "custom" ? editForm.max_followers : "" })}
                  minFollowers={editForm.min_followers}
                  maxFollowers={editForm.max_followers}
                  onMinFollowersChange={(value) => setEditForm({ ...editForm, min_followers: value })}
                  onMaxFollowersChange={(value) => setEditForm({ ...editForm, max_followers: value })}
                />
                <CampaignLandingFields
                  enabled={editForm.restrict_to_landing}
                  onEnabledChange={(value) => setEditForm({ ...editForm, restrict_to_landing: value, company_landing_page_id: value ? editForm.company_landing_page_id : "" })}
                  companyId={Number(editForm.company_id) || campaign.company_id}
                  landingPageId={editForm.company_landing_page_id}
                  onLandingPageIdChange={(value) => setEditForm({ ...editForm, company_landing_page_id: value })}
                />
                <CampaignAgeFields
                  enabled={editForm.limit_by_age}
                  onEnabledChange={(value) => setEditForm({ ...editForm, limit_by_age: value, min_age: value ? editForm.min_age : "", max_age: value ? editForm.max_age : "" })}
                  minAge={editForm.min_age}
                  onMinAgeChange={(value) => setEditForm({ ...editForm, min_age: value })}
                  maxAge={editForm.max_age}
                  onMaxAgeChange={(value) => setEditForm({ ...editForm, max_age: value })}
                />
                <CampaignLocationFields
                  country={companies.find((company) => String(company.id) === editForm.company_id)?.country || campaign.company?.country}
                  enabled={editForm.limit_by_city}
                  onEnabledChange={(value) => setEditForm({ ...editForm, limit_by_city: value, state: value ? editForm.state : "", city: value ? editForm.city : "" })}
                  state={editForm.state}
                  onStateChange={(value) => setEditForm({ ...editForm, state: value })}
                  city={editForm.city}
                  onCityChange={(value) => setEditForm({ ...editForm, city: value })}
                />
                <CampaignApprovedLimitFields
                  enabled={editForm.limit_approved}
                  onEnabledChange={(value) => setEditForm({ ...editForm, limit_approved: value, max_approved_creators: value ? editForm.max_approved_creators : "" })}
                  maxApproved={editForm.max_approved_creators}
                  onMaxApprovedChange={(value) => setEditForm({ ...editForm, max_approved_creators: value })}
                />
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {(["reels", "stories", "live_instagram", "tiktok", "live_tiktok", "ugc", "posts", "youtube", "live_youtube", "live_meli"] as const).map((key) => (
                    <div key={key} className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">{t(`campaignDetail.${key}`)}</label>
                      <input type="number" min="0" className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold" value={editForm[key]} onChange={(event) => setEditForm({ ...editForm, [key]: event.target.value })} />
                    </div>
                  ))}
                </div>
                <PostingProfileCards
                  value={editForm.posting_profile}
                  onChange={(value) => setEditForm({ ...editForm, posting_profile: value })}
                />
                {(
                  [
                    ["product", t("campaignDetail.product")],
                    ["key_message", t("campaignDetail.message")],
                    ["must_have", t("campaignDetail.mustHave")],
                    ["donts", t("campaignDetail.donts")],
                    ["cta", t("campaignDetail.cta")],
                    ["hashtags", t("campaignDetail.hashtags")],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{label}</label>
                    <input className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" value={editForm[key]} onChange={(event) => setEditForm({ ...editForm, [key]: event.target.value })} />
                  </div>
                ))}
                <ScriptDocumentField
                  label={t("campaigns.briefingScriptFile")}
                  hint={t("campaigns.briefingScriptFileHint")}
                  file={briefingScriptFile}
                  existing={parseScriptDocument(editForm.script_file_url, editForm.script_file_name)}
                  onFileSelect={setBriefingScriptFile}
                  onClearExisting={() => setEditForm({ ...editForm, script_file_url: "", script_file_name: "" })}
                />
                <div className="flex justify-end gap-3 border-t border-slate-100 pt-3">
                  <button type="button" onClick={() => setEditOpen(false)} className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">{tc("cancel")}</button>
                  <button className="rounded-xl bg-brand-primary px-5 py-2 text-xs font-extrabold text-white shadow-md hover:bg-indigo-600">{t("campaignDetail.saveChanges")}</button>
                </div>
              </form>
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {editing ? (
          <div className="app-modal-overlay fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-3 sm:p-4">
            <motion.button type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setEditing(null)} aria-label={tc("close")} />
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} className="app-modal-panel relative z-10 my-auto flex w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] p-5">
                <h2 className="text-xl font-bold text-[#0F172A]">{t("campaignDetail.editCreatorTitle")}</h2>
                <button type="button" onClick={() => setEditing(null)} className="p-1 font-bold text-slate-400">✕</button>
              </div>
              <form noValidate onSubmit={saveCreatorEdit} className="flex flex-col gap-3 p-5">
                {hideCreatorValues ? null : (
                <MoneyInput currency={moneyCurrency(campaign)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-brand-primary" placeholder={t("campaignDetail.agreedFee")} value={creatorEdit.amount} onChange={(value) => setCreatorEdit({ ...creatorEdit, amount: value })} />
                )}
                <input className="rounded-xl border border-slate-200 px-3 py-2 text-xs" placeholder={t("campaignDetail.deliveryFormat")} value={creatorEdit.delivery_type} onChange={(event) => setCreatorEdit({ ...creatorEdit, delivery_type: event.target.value })} />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">
                    {t("campaignDetail.personalizedDeliveryDate")}
                    <input type="date" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold normal-case tracking-normal text-slate-800" value={creatorEdit.delivery_date} onChange={(event) => setCreatorEdit({ ...creatorEdit, delivery_date: event.target.value })} />
                    <span className="mt-1 block text-[10px] font-medium normal-case tracking-normal text-slate-500">{t("campaignDetail.personalizedDeliveryHint")}</span>
                  </label>
                  <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">
                    {t("campaignDetail.personalizedPostDate")}
                    <input type="date" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold normal-case tracking-normal text-slate-800" value={creatorEdit.post_date} onChange={(event) => setCreatorEdit({ ...creatorEdit, post_date: event.target.value })} />
                  </label>
                </div>
                {editing.demands?.length ? null : (
                  <>
                    <input className="rounded-xl border border-slate-200 px-3 py-2 text-xs" placeholder={t("campaignDetail.mediaTitle")} value={creatorEdit.video_url} onChange={(event) => setCreatorEdit({ ...creatorEdit, video_url: event.target.value })} />
                    <input className="rounded-xl border border-slate-200 px-3 py-2 text-xs" placeholder={t("campaignDetail.publishedPost")} value={creatorEdit.published_link} onChange={(event) => setCreatorEdit({ ...creatorEdit, published_link: event.target.value })} />
                  </>
                )}
                <div className="flex justify-end gap-3 pt-2">
                  <button type="button" onClick={() => setEditing(null)} className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600">{tc("cancel")}</button>
                  <button className="rounded-xl bg-brand-primary px-5 py-2 text-xs font-extrabold text-white">{t("campaignDetail.saveChanges")}</button>
                </div>
              </form>
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {rejectModal.row ? (
          <div className="app-modal-overlay fixed inset-0 z-[110] flex items-center justify-center overflow-y-auto p-3 sm:p-4">
            <motion.button type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setRejectModal({ row: null, reason: "" })} aria-label={tc("close")} />
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="app-modal-panel relative z-10 my-auto flex w-full max-w-md flex-col gap-4 overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                    <AlertCircle size={18} />
                  </div>
                  <h3 className="text-base font-black text-slate-900">{t("campaignDetail.rejectModalTitle")}</h3>
                </div>
                <button type="button" onClick={() => setRejectModal({ row: null, reason: "" })} className="cursor-pointer p-1 text-slate-400 hover:text-slate-700">✕</button>
              </div>
              <p className="text-xs text-slate-600">{t("campaignDetail.rejectModalText", { name: campaign.name })}</p>
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">{t("campaignDetail.rejectReasonLabel")}</label>
                <textarea
                  rows={3}
                  value={rejectModal.reason}
                  onChange={(event) => setRejectModal((prev) => ({ ...prev, reason: event.target.value }))}
                  placeholder={t("campaignDetail.rejectReasonPh")}
                  className="w-full resize-none rounded-xl border border-slate-200 p-3 text-xs font-medium focus:border-rose-400 focus:ring-2 focus:ring-rose-200 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-2">
                <button type="button" onClick={() => setRejectModal({ row: null, reason: "" })} className="cursor-pointer rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">{tc("cancel")}</button>
                <button
                  type="button"
                  disabled={updatingId === rejectModal.row.id}
                  onClick={() => void rejectApplication(rejectModal.row as CampaignCreator, rejectModal.reason)}
                  className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-rose-700 active:scale-95 disabled:opacity-50"
                >
                  <X size={14} /> {t("campaignDetail.confirmReject")}
                </button>
              </div>
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>

      {scriptPreviewOpen && (selected?.content?.script?.trim() || selected?.content?.script_file_url) ? (
        <div className="app-modal-overlay fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-0 backdrop-blur-sm sm:p-4">
          <div className="app-modal-panel flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
              <div className="min-w-0">
                <h3 className="text-base font-black text-slate-900">{t("campaignDetail.scriptPreviewTitle")}</h3>
                {selectedCreator ? (
                  <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">@{selectedCreator.artistic_name}</p>
                ) : null}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(selected.content?.script || "");
                    await alertSuccess(t("campaignDetail.copied"));
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-bold text-brand-primary hover:bg-indigo-50"
                >
                  <Copy size={12} /> {t("campaignDetail.copy")}
                </button>
                <button type="button" onClick={() => setScriptPreviewOpen(false)} className="cursor-pointer rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {campaignScriptVersions(selected).map((version, index) => (
                <div key={`script-v${version.version}`} className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[9px] font-extrabold text-indigo-700 uppercase">
                      {t("campaignDetail.scriptVersion", { n: version.version })}
                    </span>
                    {index === 0 ? (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-extrabold text-emerald-800 uppercase">
                        {t("campaignDetail.currentVersion")}
                      </span>
                    ) : null}
                    {version.submittedAt ? (
                      <span className="text-[10px] font-semibold text-slate-400">{new Date(version.submittedAt).toLocaleString(locale)}</span>
                    ) : null}
                  </div>
                  <p className="m-0 rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap text-slate-700">{version.script || t("campaignDetail.noScript")}</p>
                  {version.script_file_url ? (
                    <ScriptDocumentLink url={version.script_file_url} filename={version.script_file_name} />
                  ) : index === 0 && selected.content?.script_file_url ? (
                    <ScriptDocumentLink url={selected.content.script_file_url} filename={selected.content.script_file_name} />
                  ) : null}
                </div>
              ))}
            </div>
            {canManage && selected.delivery_status !== "approved" && selected.delivery_status !== "published" && (selected.script_status === "submitted" || (selected.content?.script && selected.script_status !== "approved" && !selected.content?.video_url)) ? (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 p-4">
                <button type="button" onClick={() => setScriptPreviewOpen(false)} className="cursor-pointer rounded-xl px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100">{tc("close")}</button>
                <button
                  type="button"
                  disabled={updatingId !== null}
                  onClick={() => {
                    setScriptPreviewOpen(false);
                    void approveWithReaction(selected, "script", { script_status: "approved", script_feedback: "" });
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-[11px] font-black tracking-wider whitespace-nowrap text-white uppercase shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                >
                  <ThumbsUp size={12} fill="currentColor" /> {t("campaignDetail.approveScript")}
                </button>
              </div>
            ) : (
              <div className="flex justify-end border-t border-slate-100 p-4">
                <button type="button" onClick={() => setScriptPreviewOpen(false)} className="cursor-pointer rounded-xl bg-brand-primary px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-600">{tc("close")}</button>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {watchingVideoUrl ? <VideoLightbox src={watchingVideoUrl} onClose={() => setWatchingVideoUrl(null)} /> : null}

      {historyOpen && selected ? (
        <div className="app-modal-overlay fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="app-modal-panel relative z-10 flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 p-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-brand-primary">
                  <History size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-black text-slate-900">{t("deliveries.inbox.movements")}</h3>
                  {selectedCreator ? (
                    <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">@{selectedCreator.artistic_name}</p>
                  ) : null}
                </div>
              </div>
              <button type="button" onClick={() => setHistoryOpen(false)} className="cursor-pointer rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-5">
              {campaignChangeHistory(selected).length ? (
                campaignChangeHistory(selected).map((entry) => (
                  <div key={entry.id} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[9px] font-extrabold text-slate-700 uppercase">
                        {t(`deliveries.inbox.movement.${entry.type}`)}
                      </span>
                      {entry.version ? (
                        <span className="text-[10px] font-extrabold text-slate-500">{t("campaignDetail.scriptVersion", { n: entry.version })}</span>
                      ) : null}
                      {entry.at && !isPlaceholderSubmissionTime(entry.at) ? (
                        <span className="text-[10px] font-semibold text-slate-400">{new Date(entry.at).toLocaleString(locale)}</span>
                      ) : null}
                    </div>
                    {entry.note ? (
                      <p className="m-0 text-xs leading-relaxed font-medium whitespace-pre-wrap text-slate-800">{entry.note}</p>
                    ) : null}
                  </div>
                ))
              ) : (
                <p className="m-0 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs font-medium text-slate-500">
                  {t("deliveries.inbox.movementsEmpty")}
                </p>
              )}
            </div>
            <div className="flex justify-end border-t border-slate-100 p-4">
              <button type="button" onClick={() => setHistoryOpen(false)} className="cursor-pointer rounded-xl bg-brand-primary px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-600">{tc("close")}</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function CampaignDetailScreen() {
  return (
    <AuthenticatedShell>
      <DetailInner />
    </AuthenticatedShell>
  );
}
