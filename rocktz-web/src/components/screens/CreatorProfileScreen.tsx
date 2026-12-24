"use client";

import { FormEvent, Fragment, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { BarterDeliveryBadge } from "@/components/BarterDeliveryBadge";
import { TrainingRequirementBanner } from "@/components/TrainingRequirementBanner";
import { benefitCouponLine } from "@/lib/benefit-coupon";
import { safeHttpUrl } from "@/lib/safe-http-url";
import { intlLocale, normalizeLocale } from "@/i18n/locales";
import {
  Archive,
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clapperboard,
  Clock,
  Copy,
  DollarSign,
  Eye,
  ExternalLink,
  FileText,
  Link2,
  Filter,
  FolderPlus,
  Globe,
  Home,
  Hourglass,
  Info,
  Instagram,
  Key,
  KeyRound,
  Megaphone,
  AlertTriangle,
  ChevronDown,
  Pencil,
  Repeat,
  Scale,
  Send,
  Smartphone,
  Sparkles,
  Store,
  BarChart3,
  Landmark,
  Package,
  Trash2,
  User,
  UserCheck,
  Video,
  X,
  XCircle,
  Youtube,
  RefreshCw,
  Loader2,
  Wallet,
} from "lucide-react";
import { presentDemand } from "@/lib/campaign-demands";
import { creatorPautaHeading, itemHasPautaBriefing, itemIsAwaitingPauta } from "@/lib/pauta-briefing";
import { AppModal } from "@/components/AppModal";
import { formatMonthLabel, futureMonthCounts, monthQueryValue, MonthScopeBar, pastMonthCounts, planningDemandMonth } from "@/components/MonthScopeBar";
import { OpenBacklogPanel } from "@/components/OpenBacklogPanel";
import { campaignLeftBehindMonth, campaignScheduleMonth, campaignVisibleMonth, planningLeftBehindMonth, planningStillOpen, planningVisibleMonth, type OpenBacklogEntry } from "@/lib/open-demands";
import { effectiveCampaignDeliveryDate, effectivePlanningDueDate, isDateBeforeToday } from "@/lib/delivery-date";
import { PautaBriefingView } from "@/components/PautaBriefingView";
import { ScriptDocumentLink } from "@/components/ScriptDocumentLink";
import { useOptionalUploadManager } from "@/contexts/UploadManagerContext";
import { AuthenticatedShell } from "@/components/AuthenticatedShell";
import { ChangeCreatorPasswordModal } from "@/components/ChangeCreatorPasswordModal";
import { CreatorCampaignSubmissionPanel } from "@/components/CreatorCampaignSubmissionPanel";
import { CreatorContractModal } from "@/components/CreatorContractModal";
import { CreatorPautaSubmissionPanel } from "@/components/CreatorPautaSubmissionPanel";
import { CategoryTagsField } from "@/components/CategoryTagsField";
import { CreatorLandingOriginCard } from "@/components/CreatorLandingOriginCard";
import { CreatorPortfolioPanel } from "@/components/CreatorPortfolioPanel";
import { CreatorStorefrontPanel } from "@/components/CreatorStorefrontPanel";
import { CreatorProgramMembershipCards } from "@/components/CreatorProgramMembershipCards";
import { StorefrontMetricsPanel } from "@/components/screens/StorefrontMetricsScreen";
import { DeliveryUploadProgress } from "@/components/DeliveryUploadProgress";
import { ProfilePhotoPicker } from "@/components/ProfilePhotoPicker";
import { CreatorSwitcher } from "@/components/CreatorSwitcher";
import { Select2Field } from "@/components/Select2Field";
import { SensitiveInput, SensitiveText } from "@/components/SensitiveValue";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { UserAvatar } from "@/components/UserAvatar";
import { CONTRACT_METADATA } from "@/data/creatorContractTerms";
import { creatorTermAudit } from "@/lib/creator-contract-document";
import { api } from "@/lib/api";
import { alertApiError, alertConfirm, alertLoading, alertSuccess, alertWarning, closeAlert } from "@/lib/alerts";
import { ApiError, peekLaravelGet } from "@/lib/laravel";
import { cn } from "@/lib/cn";
import {
  campaignCreatorDeliveryState,
  displayedCampaignDeliveryState,
  creatorNextDeliveryAction,
  deliveryStatusRank,
  isApprovedDelivery,
  isRevisionDelivery,
  planningItemDeliveryState,
  type ContentDeliveryState,
  type CreatorDeliveryActionKind,
} from "@/lib/content-delivery-status";
import { formatWhatsApp, formatInstagram, formatTikTok, formatYouTube, formatKwai, instagramHandle, parseMoneyMask, moneyToMask, remaskMoney, formatIntegerMask, parseIntegerMask, integerToMask } from "@/lib/masks";
import { DEFAULT_COUNTRY, DEFAULT_CURRENCY, currencyForProfile, defaultCurrencyForCountry, formatLocation, hasRegions, isValidCurrency, isValidRegion } from "@/lib/geo";
import { EMPTY_SHIPPING, formatPostalCode, formatShippingLines, postalCodeReady, shippingCountryCode, shippingFormFromAddress, shippingIssue, shippingPayload, type ShippingForm } from "@/lib/shipping-address";
import { BANK_ACCOUNT_TYPES, EMPTY_BANK, PIX_TYPES, bankFormFromAccount, bankIssue, bankPayload, formatBankLines, formatPixKey, type BankForm } from "@/lib/bank-account";
import { maskBankPreview, maskShippingPreview, pixMaskKind } from "@/lib/mask-sensitive";
import { normalizeCreatorCategories } from "@/lib/creatorCategories";
import { formatTaxDocument, isValidTaxDocument, taxDocumentMaxLength, taxDocumentsLabel } from "@/lib/taxDocuments";
import { MoneyInput } from "@/components/MoneyInput";
import { CountrySelect, CurrencySelect, RegionSelect } from "@/components/GeoSelectFields";
import { usePrivacy } from "@/lib/privacy";
import { numericIdFromBrowser } from "@/lib/route-id";
import type { Campaign, CampaignCreator, CampaignDemand, Creator, CreatorProgram, PlanningItem, RecurringContract } from "@/lib/types";
import { useAuth } from "@/lib/use-auth";
import { HIDDEN_CREATOR_VALUE, userCanModerateCreator, userCanRestoreCreator, userHasPermission, userHidesCreatorValues } from "@/lib/auth";

type RecurringWorkRow = {
  key: string;
  contract: RecurringContract;
  item: PlanningItem | null;
  fee: number | null;
  deliverables: Record<string, number>;
  deliveryStatus: ContentDeliveryState;
};

const QUOTA_PILLS: { keys: string[]; labelKey: string }[] = [
  { keys: ["reels", "reel"], labelKey: "quotaReel" },
  { keys: ["stories", "story"], labelKey: "quotaStory" },
  { keys: ["posts", "post"], labelKey: "quotaPost" },
  { keys: ["tiktok", "tiktoks"], labelKey: "quotaTiktok" },
  { keys: ["youtube"], labelKey: "quotaYoutube" },
  { keys: ["live", "lives"], labelKey: "quotaLive" },
  { keys: ["live_instagram"], labelKey: "quotaLiveInstagram" },
  { keys: ["live_tiktok"], labelKey: "quotaLiveTiktok" },
  { keys: ["live_youtube"], labelKey: "quotaLiveYoutube" },
  { keys: ["live_meli"], labelKey: "quotaLiveMeli" },
  { keys: ["pinterest", "pins"], labelKey: "quotaPinterest" },
  { keys: ["blog", "artigos", "articles"], labelKey: "quotaBlog" },
  { keys: ["podcast", "podcasts"], labelKey: "quotaPodcast" },
  { keys: ["unboxing", "unboxings"], labelKey: "quotaUnboxing" },
  { keys: ["ugc", "ugcs"], labelKey: "quotaUgc" },
  { keys: ["event", "events"], labelKey: "quotaEvent" },
  { keys: ["other", "outro"], labelKey: "quotaOther" },
];

function currentYearMonth() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

type WorkPace = "on_track" | "owing" | "review" | "revision" | "done" | "awaiting";

function deliveryPace(state: ContentDeliveryState, due?: string | null, month?: string | null): Exclude<WorkPace, "awaiting"> {
  if (state === "published" || state === "approved") return "done";
  if (isRevisionDelivery(state)) return "revision";
  if (state === "scriptReview" || state === "videoReview" || state === "sent") return "review";
  if (isDateBeforeToday(due) || (!due && Boolean(month) && month! < currentYearMonth())) return "owing";
  return "on_track";
}

function recurringRowPace(work: RecurringWorkRow): WorkPace {
  if (!work.item || itemIsAwaitingPauta(work.item)) return "awaiting";
  return deliveryPace(work.deliveryStatus, effectivePlanningDueDate(work.item), work.item.month);
}

function campaignDueDate(campaign: Campaign, row: { delivery_date?: string | null; post_date?: string | null }) {
  return effectiveCampaignDeliveryDate(row, campaign).date || row.post_date || campaign.end_date;
}

function campaignRowPace(campaign: Campaign, row: Parameters<typeof displayedCampaignDeliveryState>[0], state: ContentDeliveryState) {
  const due = campaignDueDate(campaign, row);
  if (displayedCampaignDeliveryState(row, campaign.approval_flow, due) === "contentOverdue") return "owing";
  return deliveryPace(state, due);
}

function demandHeading(demand: CampaignDemand, t: (key: string, options?: Record<string, unknown>) => string) {
  const line = demand.pauta?.split("\n").map((part) => part.trim()).find(Boolean);
  if (line) return line.length > 90 ? `${line.slice(0, 87)}…` : line;
  const format = String(t(`campaignDetail.${demand.content_type}`, { defaultValue: demand.content_type }));
  return String(t("campaignDetail.demandTitle", { format, n: demand.position, total: demand.total }));
}

type CampaignDeliveryUnit = {
  demandId: number | null;
  title: string;
  pace: WorkPace;
  state: ContentDeliveryState;
};

function campaignDeliveryUnits(campaign: Campaign, row: CampaignCreator, demandTitle: (demand: CampaignDemand) => string): CampaignDeliveryUnit[] {
  const due = campaignDueDate(campaign, row);
  const parentState = displayedCampaignDeliveryState(row, campaign.approval_flow, due);
  const parent: CampaignDeliveryUnit = {
    demandId: null,
    title: campaign.name,
    pace: campaignRowPace(campaign, row, campaignCreatorDeliveryState(row, campaign.approval_flow)),
    state: parentState,
  };
  const demands = row.demands ?? [];
  if (demands.length === 0) return [parent];
  const units = demands.map((demand) => {
    const projected = presentDemand(row, demand);
    return {
      demandId: demand.id,
      title: demandTitle(demand),
      pace: campaignRowPace(campaign, projected, campaignCreatorDeliveryState(projected, campaign.approval_flow)),
      state: displayedCampaignDeliveryState(projected, campaign.approval_flow, due),
    };
  });
  if (parent.pace === "owing" && units.every((unit) => unit.pace !== "owing")) return [parent];
  return units;
}

function CreatorOwePanel({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-[24px] border-2 border-rose-500 bg-rose-50 shadow-md">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full cursor-pointer items-center gap-3 p-4 text-left sm:p-5"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-600 text-white shadow-sm">
          <AlertTriangle size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-black text-rose-950">{title}</span>
          <span className="mt-0.5 block text-sm leading-relaxed text-rose-900">{hint}</span>
        </span>
        <ChevronDown size={18} className={cn("shrink-0 text-rose-700 transition-transform", open && "rotate-180")} />
      </button>
      {open ? <div className="px-4 pb-4 sm:px-5 sm:pb-5">{children}</div> : null}
    </section>
  );
}

type PendingDeliveryItem = {
  key: string;
  title: string;
  meta: string;
  owing: boolean;
  status: string;
  onOpen: () => void;
};

function PendingDeliveriesList({ items }: { items: PendingDeliveryItem[] }) {
  const { t: tp } = useTranslation("profile");
  if (items.length === 0) return null;
  return (
    <section className="overflow-hidden rounded-[20px] border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-4 py-3 sm:px-5">
        <h4 className="m-0 text-sm font-black text-slate-900">{tp("pendingDeliveriesTitle", { count: items.length })}</h4>
        <p className="m-0 mt-0.5 text-xs text-slate-500">{tp("pendingDeliveriesHint")}</p>
      </div>
      <ul className="m-0 flex max-h-96 list-none flex-col gap-2 overflow-y-auto p-3 sm:p-4">
        {items.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              onClick={item.onOpen}
              className={cn(
                "flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border bg-white px-4 py-3 text-left shadow-sm",
                item.owing ? "border-rose-200 hover:border-rose-400" : "border-slate-200 hover:border-indigo-300",
              )}
            >
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-black text-slate-900">{item.title}</span>
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-extrabold tracking-wide uppercase", item.owing ? "bg-rose-600 text-white" : "border border-slate-200 bg-slate-50 text-slate-600")}>
                    {item.status}
                  </span>
                </span>
                {item.meta ? <span className="mt-0.5 block truncate text-xs font-medium text-slate-500">{item.meta}</span> : null}
              </span>
              <span className={cn("shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-white", item.owing ? "bg-rose-600" : "bg-slate-900")}>
                {item.owing ? tp("youOweAction") : tp("viewDemand")}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function paceFilterOptions(tp: (key: string) => string, includeAwaiting: boolean) {
  return [
    { value: "all", label: tp("filterAllStatuses") },
    { value: "on_track", label: tp("filterOnTrack") },
    { value: "owing", label: tp("filterOwing") },
    { value: "review", label: tp("filterInReview") },
    { value: "revision", label: tp("filterNeedsRevision") },
    { value: "done", label: tp("filterDone") },
    ...(includeAwaiting ? [{ value: "awaiting", label: tp("filterAwaitingPauta") }] : []),
  ];
}

function campaignDemandMonth(
  campaign: Campaign,
  row: { delivery_date?: string | null; post_date?: string | null; delivery_status?: string | null; application_status?: string | null; demands?: { delivery_status?: string | null }[] | null },
  current: string,
) {
  return campaignVisibleMonth(campaign, row, current);
}

function campaignShownInMonth(
  campaign: Campaign,
  row: { delivery_date?: string | null; post_date?: string | null; delivery_status?: string | null; application_status?: string | null; demands?: { delivery_status?: string | null }[] | null },
  month: string,
  current: string,
) {
  if (month < current) return campaignScheduleMonth(campaign, row) === month;
  return campaignDemandMonth(campaign, row, current) === month;
}

function recurringDemandMonth(work: RecurringWorkRow, current: string) {
  if (!work.item) return current;
  return planningVisibleMonth(work.item, current);
}

function CarriedMonthBadge({ month, late = false }: { month: string | null; late?: boolean }) {
  const { t, i18n } = useTranslation("profile");
  if (!month) return null;
  const locale = intlLocale(normalizeLocale(i18n.language));
  return (
    <span className={cn("mt-1 inline-flex w-fit rounded-full border px-2 py-0.5 text-[10px] font-extrabold", late ? "border-rose-300 bg-rose-600 text-white" : "border-amber-200 bg-amber-50 text-amber-800")}>
      {t(late ? "carriedLateSince" : "carriedFromMonth", { month: formatMonthLabel(month, locale) })}
    </span>
  );
}

function recurringWorkInMonth(work: RecurringWorkRow, month: string, current: string) {
  if (!work.item) return month === current;
  if (month === current) return recurringDemandMonth(work, current) === current;
  return planningDemandMonth(work.item) === month;
}

function selectedMonthStays(selected: string, current: string, hasDemand: boolean) {
  if (!/^\d{4}-\d{2}$/.test(selected)) return current;
  if (selected <= current) return selected;
  return hasDemand ? selected : current;
}

function scrollDemandIntoView(itemId: number) {
  const nodes = document.querySelectorAll(`[data-demand-id="${itemId}"]`);
  const visible = [...nodes].find((node) => {
    const box = node.getBoundingClientRect();
    return box.width > 0 && box.height > 0;
  });
  (visible ?? nodes[0])?.scrollIntoView({ behavior: "smooth", block: "center" });
}

function tallyMonths(months: Array<string | null>, current: string) {
  const counts = new Map<string, number>();
  for (const month of months) {
    if (!month || month < current) continue;
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  return counts;
}

function tallyAllMonths(months: Array<string | null>) {
  const counts = new Map<string, number>();
  for (const month of months) {
    if (!month) continue;
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  return counts;
}

function quotaEntries(deliverables?: Record<string, number>) {
  return QUOTA_PILLS
    .map((pill) => ({
      labelKey: pill.labelKey,
      count: pill.keys.reduce((sum, key) => sum + Number(deliverables?.[key] || 0), 0),
    }))
    .filter((entry) => entry.count > 0);
}

function quotaTotal(deliverables?: Record<string, number>) {
  return quotaEntries(deliverables).reduce((sum, entry) => sum + entry.count, 0);
}

function contentFormatLabel(type: string | null | undefined, t: (key: string, options?: Record<string, unknown>) => string) {
  if (!type) return "";
  return String(t(`recurring.shortFormats.${type}`, { defaultValue: type }));
}

function RecurringDeliveryName({
  title,
  formatLabel,
}: {
  title: string;
  formatLabel?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-sm font-bold break-words text-slate-900">{title}</span>
      {formatLabel ? (
        <span className="w-fit rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-slate-600 uppercase">
          {formatLabel}
        </span>
      ) : null}
    </div>
  );
}

function WorkDatePair({
  delivery,
  post,
  deliveryEmpty,
  fmtDate,
  tp,
}: {
  delivery?: string | null;
  post?: string | null;
  deliveryEmpty?: string;
  fmtDate: (value?: string | null) => string;
  tp: (key: string) => string;
}) {
  return (
    <div className="grid min-w-0 grid-cols-2 gap-3">
      <div className="min-w-0">
        <span className="block text-[9px] font-extrabold tracking-wider text-slate-400 uppercase">{tp("colDeliveryDate")}</span>
        <span className="mt-0.5 inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-slate-700">
          <Calendar size={13} className="shrink-0 text-slate-400" />
          <span className="truncate">{delivery ? fmtDate(delivery) : (deliveryEmpty ?? "—")}</span>
        </span>
      </div>
      <div className="min-w-0">
        <span className="block text-[9px] font-extrabold tracking-wider text-slate-400 uppercase">{tp("colPostDate")}</span>
        <span className="mt-0.5 block truncate text-[11px] font-semibold text-slate-700">{post ? fmtDate(post) : "—"}</span>
      </div>
    </div>
  );
}

function WorkDateCell({
  value,
  empty,
  fmtDate,
  showIcon,
}: {
  value?: string | null;
  empty?: string;
  fmtDate: (value?: string | null) => string;
  showIcon?: boolean;
}) {
  return (
    <div className="flex items-center gap-1 font-semibold text-slate-700">
      {showIcon ? <Calendar size={13} className="shrink-0 text-slate-400" /> : null}
      <span>{value ? fmtDate(value) : (empty ?? "—")}</span>
    </div>
  );
}

type CompanyGroup<T> = {
  key: string;
  id: string;
  name: string;
  logoUrl: string | null;
  rows: T[];
};

function contractIncludesCreator(contract: RecurringContract, creatorId: number | null) {
  if (!creatorId) return false;
  return Boolean(
    contract.creators?.some((row) => row.creator_id === creatorId)
    || contract.items?.some((item) => item.creator_id === creatorId),
  );
}

function buildRecurringWorkRows(contracts: RecurringContract[], creatorId: number): RecurringWorkRow[] {
  const rows: RecurringWorkRow[] = [];

  for (const contract of contracts) {
    const creatorRow = contract.creators?.find((row) => row.creator_id === creatorId);
    const fee = creatorRow?.monthly_cache ?? creatorRow?.monthly_fee ?? null;
    const items = (contract.items ?? [])
      .filter((item) => item.creator_id === creatorId && !itemIsAwaitingPauta(item))
      .sort((a, b) => deliveryStatusRank(planningItemDeliveryState(a)) - deliveryStatusRank(planningItemDeliveryState(b)));

    if (items.length === 0) continue;

    for (const item of items) {
      rows.push({
        key: `item-${item.id}`,
        contract,
        item,
        fee,
        deliverables: creatorRow?.monthly_deliverables ?? {},
        deliveryStatus: planningItemDeliveryState(item),
      });
    }
  }

  return rows.sort((a, b) => deliveryStatusRank(a.deliveryStatus) - deliveryStatusRank(b.deliveryStatus));
}

function companyFilterId(id?: number | null, name?: string | null) {
  if (id) return String(id);
  return name?.trim() ? `name:${name.trim().toLowerCase()}` : "none";
}

function groupRowsByCompany<T>(
  rows: T[],
  getCompany: (row: T) => { id?: number | null; name: string; logoUrl?: string | null },
): CompanyGroup<T>[] {
  const map = new Map<string, CompanyGroup<T>>();
  for (const row of rows) {
    const company = getCompany(row);
    const id = companyFilterId(company.id, company.name);
    const existing = map.get(id);
    if (existing) {
      existing.rows.push(row);
      continue;
    }
    map.set(id, {
      key: id,
      id,
      name: company.name,
      logoUrl: company.logoUrl ?? null,
      rows: [row],
    });
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

function WorkTableFilters({
  company,
  status,
  companyOptions,
  statusOptions,
  onCompany,
  onStatus,
  tp,
}: {
  company: string;
  status: string;
  companyOptions: { value: string; label: string }[];
  statusOptions: { value: string; label: string }[];
  onCompany: (value: string) => void;
  onStatus: (value: string) => void;
  tp: (key: string, options?: Record<string, unknown>) => string;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold tracking-wider text-slate-500 uppercase">
          <Building2 size={11} /> {tp("filterCompany")}
        </span>
        <Select2Field theme="light" value={company} options={companyOptions} onChange={onCompany} placeholder={tp("filterCompany")} />
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold tracking-wider text-slate-500 uppercase">
          <Filter size={11} /> {tp("filterStatus")}
        </span>
        <Select2Field theme="light" value={status} options={statusOptions} onChange={onStatus} placeholder={tp("filterStatus")} />
      </div>
    </div>
  );
}

function CompanyGroupHeader({
  name,
  count,
  logoUrl,
  countLabel,
  tone,
}: {
  name: string;
  count: number;
  logoUrl?: string | null;
  countLabel: string;
  tone: "purple" | "indigo";
}) {
  return (
    <div className={cn(
      "flex items-center gap-2.5 border-y px-4 py-2.5 sm:px-5",
      tone === "purple" ? "border-purple-100 bg-purple-50/80" : "border-indigo-100 bg-indigo-50/80",
    )}>
      <UserAvatar
        src={logoUrl}
        name={name}
        size="custom"
        shape="rounded-lg"
        className={cn(
          "h-7 w-7 border bg-white shadow-sm",
          tone === "purple" ? "border-purple-100" : "border-indigo-100",
        )}
        textClassName="text-[9px]"
      />
      <span className="min-w-0 truncate text-sm font-black text-slate-900">{name}</span>
      <span className={cn(
        "ml-auto shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-extrabold",
        tone === "purple" ? "border-purple-200 bg-white text-purple-700" : "border-indigo-200 bg-white text-indigo-700",
      )}>
        {countLabel}
      </span>
    </div>
  );
}

function RecurringCompanyHeader({
  name,
  projectTitle,
  logoUrl,
  feeLabel,
  quotaItems,
  pendingCount,
  overdueCount,
  quotaCount,
  tp,
  ta,
}: {
  name: string;
  projectTitle: string;
  logoUrl?: string | null;
  feeLabel: string;
  quotaItems: { labelKey: string; count: number }[];
  pendingCount: number;
  overdueCount: number;
  quotaCount: number;
  tp: (key: string, options?: Record<string, unknown>) => string;
  ta: (key: string, options?: Record<string, unknown>) => string;
}) {
  return (
    <div className="border-b border-purple-100 bg-purple-50/80 px-4 py-4 sm:px-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <UserAvatar
            src={logoUrl}
            name={name}
            size="custom"
            shape="rounded-xl"
            className="h-11 w-11 shrink-0 border border-white shadow-sm"
            textClassName="text-sm"
          />
          <div className="min-w-0">
            <h4 className="m-0 truncate text-base font-black text-slate-900">{name}</h4>
            <p className="mt-0.5 mb-0 truncate text-[11px] font-semibold text-slate-500">{projectTitle}</p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-start gap-0.5 sm:items-end">
          <span className="text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">{tp("monthlyCacheLabel")}</span>
          <span className="text-lg font-black text-brand-primary">{feeLabel}</span>
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        <span className="text-[10px] font-extrabold tracking-wider text-slate-400 uppercase">{tp("monthlyDeliveriesLabel")}</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {quotaItems.length ? quotaItems.map((entry) => (
            <span key={entry.labelKey} className="rounded-full border border-purple-200 bg-white px-2.5 py-1 text-[10px] font-extrabold text-purple-700">
              {ta(`recurring.${entry.labelKey}`, { count: entry.count })}
            </span>
          )) : (
            <span className="text-[11px] font-semibold text-slate-400">{tp("noMonthlyQuota")}</span>
          )}
          {overdueCount > 0 ? (
            <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[10px] font-extrabold text-rose-700">
              {tp("monthOverdue", { count: overdueCount })}
            </span>
          ) : pendingCount > 0 ? (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-extrabold text-emerald-700">
              {tp("monthOnTrack")}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function DeliveryStatusIcon({ state }: { state: ContentDeliveryState }) {
  if (state === "contentOverdue" || isRevisionDelivery(state)) return <AlertTriangle size={11} />;
  if (isApprovedDelivery(state) || state === "scriptApproved") return <CheckCircle2 size={11} />;
  if (state === "scriptReview" || state === "videoReview" || state === "sent") return <Clock size={11} />;
  return <Hourglass size={11} />;
}

const STATUS_OPTION_VALUES = ["active", "review", "paused", "rejected"] as const;
const ROLE_OPTION_VALUES = [
  { value: "creator", labelKey: "roleInfluencer" as const },
  { value: "admin", labelKey: "roleAdministrator" as const },
];

type ProfileTab = "dashboard" | "recurring" | "campaigns" | "earnings" | "portfolio" | "about" | "storefront" | "storefront-metrics" | "shipping" | "bank";

type EarningsKind = "paid" | "receivable" | "progress" | "recurring";

const creatorTabClass = "flex min-w-max flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border-none px-2 py-1.5 text-[10px] font-bold tracking-wide whitespace-nowrap uppercase sm:gap-1.5 sm:px-2.5 sm:py-2 sm:text-[11px]";

function pathLooksLikeStorefrontMetrics(pathname: string): boolean {
  if (pathname.includes("storefront-metrics")) return true;
  if (typeof window !== "undefined" && window.location.pathname.includes("storefront-metrics")) return true;
  return false;
}

function resolveProfileTab(value: string | null, creatorSelf: boolean, pathLooksLikeMetrics: boolean, companyViewer = false): ProfileTab {
  if (pathLooksLikeMetrics) return "storefront-metrics";
  if ((value === "shipping" || value === "bank") && companyViewer) return "about";
  if (value === "dashboard" || value === "recurring" || value === "campaigns" || value === "earnings" || value === "portfolio" || value === "about" || value === "storefront" || value === "storefront-metrics" || value === "shipping" || value === "bank") {
    return value;
  }
  if (creatorSelf) return "dashboard";
  if (companyViewer) return "about";
  return "portfolio";
}

function metricValue(metrics: Record<string, number> | undefined, keys: string[]) {
  if (!metrics) return 0;
  for (const key of keys) {
    const value = Number(metrics[key] ?? 0);
    if (value) return value;
  }
  return 0;
}

function formatPercentInput(value: string) {
  const cleaned = value.replace(/[^\d,.]/g, "").replace(".", ",");
  const [intPart, decPart] = cleaned.split(",");
  const ints = (intPart || "").slice(0, 3);
  if (cleaned.includes(",")) return `${ints},${(decPart || "").slice(0, 2)}`;
  return ints;
}

function parsePercentInput(value: string) {
  return Number(value.replace(",", ".")) || 0;
}

function percentToMask(value: number | string | null | undefined) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return "";
  return String(n).replace(".", ",");
}

type NetworkKey = "instagram" | "tiktok" | "youtube" | "kwai";

type NetworkForm = {
  handle: string;
  followers: string;
  views: string;
  engagement: string;
};

const EMPTY_NETWORK: NetworkForm = { handle: "", followers: "", views: "", engagement: "" };

const EMPTY_NETWORKS: Record<NetworkKey, NetworkForm> = {
  instagram: { ...EMPTY_NETWORK },
  tiktok: { ...EMPTY_NETWORK },
  youtube: { ...EMPTY_NETWORK },
  kwai: { ...EMPTY_NETWORK },
};

type PriceForm = {
  story: string;
  reel: string;
  post: string;
  combo: string;
  tiktok: string;
  youtube: string;
  kwai: string;
};

const EMPTY_PRICES: PriceForm = {
  story: "",
  reel: "",
  post: "",
  combo: "",
  tiktok: "",
  youtube: "",
  kwai: "",
};

function remaskAllPrices(current: PriceForm, from?: string | null, to?: string | null): PriceForm {
  return {
    story: remaskMoney(current.story, from, to),
    reel: remaskMoney(current.reel, from, to),
    post: remaskMoney(current.post, from, to),
    combo: remaskMoney(current.combo, from, to),
    tiktok: remaskMoney(current.tiktok, from, to),
    youtube: remaskMoney(current.youtube, from, to),
    kwai: remaskMoney(current.kwai, from, to),
  };
}

function pricesFromCreator(data: Creator, currency: string): PriceForm {
  return {
    story: moneyToMask(data.pricing?.story, currency),
    reel: moneyToMask(data.pricing?.reel, currency),
    post: moneyToMask(data.pricing?.post, currency),
    combo: moneyToMask(data.pricing?.combo, currency),
    tiktok: moneyToMask(data.pricing?.tiktok, currency),
    youtube: moneyToMask(data.pricing?.youtube, currency),
    kwai: moneyToMask(data.pricing?.kwai, currency),
  };
}

function followersAwaitingSync(creator: Creator) {
  const metrics = creator.metrics ?? {};
  const socials = creator.socials ?? {};
  return (["instagram", "tiktok", "youtube"] as const).some((network) => {
    const handle = String(socials[network] ?? "").trim();
    return handle !== "" && !metrics[`${network}_synced_at`];
  });
}

function statusChip(status: string, labels: { active: string; review: string; paused: string; rejected: string }) {
  if (status === "active") return { label: labels.active, className: "bg-emerald-100 text-emerald-800 border-emerald-200" };
  if (status === "review") return { label: labels.review, className: "bg-amber-100 text-amber-800 border-amber-200" };
  if (status === "paused") return { label: labels.paused, className: "bg-slate-100 text-slate-800 border-slate-200" };
  return { label: labels.rejected, className: "bg-red-100 text-red-800 border-red-200" };
}

function ProfileInner() {
  const user = useAuth();
  const hideCreatorValues = userHidesCreatorValues(user);
  const { t: tp } = useTranslation("profile");
  const { t: ta } = useTranslation("app");
  const { t: tc } = useTranslation("common");
  const { t, i18n } = useTranslation();
  const { formatCurrency, formatNumber, hideValues } = usePrivacy();
  const pathname = usePathname();
  const router = useRouter();
  const pathId = numericIdFromBrowser("creators", pathname);
  const id = pathId ?? (user.role === "creator" ? user.creator?.id ?? null : null);

  const [creator, setCreator] = useState<Creator | null>(() =>
    id ? peekLaravelGet<{ data: Creator }>(`/creators/${id}`)?.data ?? null : null,
  );
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(() => creator == null);
  const [creatorForId, setCreatorForId] = useState(id);
  if (creatorForId !== id) {
    const next = id ? peekLaravelGet<{ data: Creator }>(`/creators/${id}`)?.data ?? null : null;
    setCreatorForId(id);
    setCreator(next);
    setLoading(next == null);
  }
  const [viewMode, setViewMode] = useState<"agency" | "creator">("agency");
  const [editing, setEditing] = useState(false);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [campaignId, setCampaignId] = useState("");
  const [adding, setAdding] = useState(false);
  const [recurring, setRecurring] = useState<RecurringContract[]>([]);
  const [recurringReady, setRecurringReady] = useState(false);
  const [myCampaignItems, setMyCampaignItems] = useState<Campaign[]>([]);
  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  const [memberPrograms, setMemberPrograms] = useState<CreatorProgram[]>([]);
  const [campaignSubTab, setCampaignSubTab] = useState<"active" | "finished" | "applications">("active");
  const [earningsFilter, setEarningsFilter] = useState<"all" | EarningsKind>("all");
  const [expandedSubmissionId, setExpandedSubmissionId] = useState<number | null>(null);
  const [submissionDemandId, setSubmissionDemandId] = useState<number | null>(null);
  const [expandedRecurringKey, setExpandedRecurringKey] = useState<string | null>(null);
  const searchParams = useSearchParams();
  const requestedMonth = monthQueryValue(searchParams.get("month"));
  const [demandMonth, setDemandMonth] = useState(requestedMonth ?? currentYearMonth);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [contractOpen, setContractOpen] = useState(false);
  const appliedDemandFocus = useRef<string | null>(null);
  const fromLandingReview = searchParams.get("from") === "landing";
  const landingSignupId = Number(searchParams.get("signup") || 0);
  const landingReviews = creator?.landing_reviews?.length
    ? creator.landing_reviews
    : creator?.landing_review
      ? [creator.landing_review]
      : [];
  const activeLandingReview = landingReviews.find((review) => review.id === landingSignupId) ?? landingReviews[0] ?? null;
  const isCreatorSelf = user.role === "creator" && user.creator?.id === id;
  const isCompanyViewer = user.role === "company";
  const tab = resolveProfileTab(searchParams.get("tab"), isCreatorSelf, pathLooksLikeStorefrontMetrics(pathname), isCompanyViewer);
  const locale = intlLocale(normalizeLocale(i18n.language));
  const shouldOpenContract = searchParams.get("contract") === "1";

  const [fullName, setFullName] = useState("");
  const [artisticName, setArtisticName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);
  const [state, setState] = useState("");
  const [cpf, setCpf] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [shipping, setShipping] = useState<ShippingForm>(EMPTY_SHIPPING);
  const [bank, setBank] = useState<BankForm>(EMPTY_BANK);
  const [savingProfile, setSavingProfile] = useState(false);
  const [lookingUpZip, setLookingUpZip] = useState(false);
  const zipLookupTimer = useRef<number | null>(null);
  const zipLookupSeq = useRef(0);
  const zipLookupKey = useRef("");
  const zipLookupFlight = useRef("");
  const latestShippingZip = useRef(shipping.zip);
  const [bio, setBio] = useState("");
  const [networks, setNetworks] = useState<Record<NetworkKey, NetworkForm>>(EMPTY_NETWORKS);
  const [prices, setPrices] = useState<PriceForm>(EMPTY_PRICES);
  const [acceptsExchange, setAcceptsExchange] = useState(false);
  const [acceptsPaidTraffic, setAcceptsPaidTraffic] = useState(false);
  const [acceptsExclusivity, setAcceptsExclusivity] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [photoUrl, setPhotoUrl] = useState("");
  const [syncingNetwork, setSyncingNetwork] = useState<NetworkKey | "all" | null>(null);
  const priceCurrency = currencyForProfile(currency, country);
  const shippingCountry = shippingCountryCode(country, shipping);
  const documentsLabel = taxDocumentsLabel(country, tc("orConjunction"), tc("taxIdFallback"));

  const isAdmin = user.role === "admin";
  const agencyView = isAdmin && viewMode === "agency";
  const canModerateCreator = creator ? userCanModerateCreator(user, creator) : false;
  const canRestoreCreator = creator ? userCanRestoreCreator(user, creator) : false;
  const canRemove = userHasPermission(user, "users.manage");

  async function updateLandingReview(status: string) {
    const companyId = user.company?.id;
    const signupId = activeLandingReview?.id;
    if (!companyId || !signupId) return;
    try {
      await api.updateLandingSignup(companyId, signupId, status);
      await alertSuccess(ta("companyLanding.signups.updated"));
      await load();
    } catch (err) {
      await alertApiError(err);
    }
  }

  function hydrate(data: Creator) {
    setFullName(data.full_name ?? "");
    setArtisticName(data.artistic_name);
    setWhatsapp(data.whatsapp ?? "");
    setCity(data.city ?? "");
    const nextCountry = data.country || DEFAULT_COUNTRY;
    const nextCurrency = currencyForProfile(data.currency, nextCountry);
    setCountry(nextCountry);
    setCurrency(nextCurrency);
    setState(data.state ?? "");
    setCpf(data.cpf || data.document || "");
    setBirthDate(data.birth_date || "");
    setShipping(shippingFormFromAddress(nextCountry, data.shipping_address));
    setBank(bankFormFromAccount(data.bank_account, data.pix_key));
    setBio(data.bio ?? "");
    setNetworks({
      instagram: {
        handle: formatInstagram(data.socials?.instagram || ""),
        followers: integerToMask(metricValue(data.metrics, ["instagram_followers", "followers"])),
        views: integerToMask(metricValue(data.metrics, ["instagram_views", "avgViews", "avg_views"])),
        engagement: percentToMask(data.metrics?.instagram_engagement || data.metrics?.avgEngagement || data.metrics?.engagement_rate),
      },
      tiktok: {
        handle: formatTikTok(data.socials?.tiktok || ""),
        followers: integerToMask(metricValue(data.metrics, ["tiktok_followers"])),
        views: integerToMask(metricValue(data.metrics, ["tiktok_views"])),
        engagement: percentToMask(data.metrics?.tiktok_engagement),
      },
      youtube: {
        handle: formatYouTube(data.socials?.youtube || ""),
        followers: integerToMask(metricValue(data.metrics, ["youtube_followers", "youtube_subscribers"])),
        views: integerToMask(metricValue(data.metrics, ["youtube_views"])),
        engagement: percentToMask(data.metrics?.youtube_engagement),
      },
      kwai: {
        handle: formatKwai(data.socials?.kwai || ""),
        followers: integerToMask(metricValue(data.metrics, ["kwai_followers"])),
        views: integerToMask(metricValue(data.metrics, ["kwai_views"])),
        engagement: percentToMask(data.metrics?.kwai_engagement),
      },
    });
    setPrices(pricesFromCreator(data, nextCurrency));
    setAcceptsExchange(data.accepts_exchange);
    setAcceptsPaidTraffic(data.accepts_paid_traffic);
    setAcceptsExclusivity(data.accepts_exclusivity);
    setCategories(normalizeCreatorCategories(data.categories ?? []));
    setPhotoUrl(data.photo_url ?? "");
  }

  function patchNetwork(key: NetworkKey, patch: Partial<NetworkForm>) {
    setNetworks((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  }

  function patchPrice(key: keyof PriceForm, value: string) {
    setPrices((current) => ({ ...current, [key]: value }));
  }

  function networkHandlePayload(key: Exclude<NetworkKey, "kwai">) {
    if (key === "instagram") return instagramHandle(networks.instagram.handle);
    if (key === "tiktok") return formatTikTok(networks.tiktok.handle).replace(/^@+/, "");
    return formatYouTube(networks.youtube.handle).replace(/^@+/, "");
  }

  async function syncNetwork(key: Exclude<NetworkKey, "kwai">) {
    if (!creator) return;
    const handle = networkHandlePayload(key);
    if (!handle) {
      await alertWarning(tp("fetchNetworkNeedHandleTitle"), tp("fetchNetworkNeedHandle"));
      return;
    }

    setSyncingNetwork(key);
    try {
      const response = await api.syncCreatorSocial(creator.id, { network: key, handle });
      if (!response.data) return;
      setCreator(response.data);
      hydrate(response.data);
      const result = response.sync?.[key];
      if (!result?.ok) {
        await alertWarning(tc("alerts.couldNotFinish"), result?.message || tp("fetchNetworkFail"));
        return;
      }
      await alertSuccess(tp("fetchNetworkSuccessTitle"), result.cached ? tp("fetchNetworkCached") : tp("fetchNetworkSuccess"));
    } catch (err) {
      await alertApiError(err);
    } finally {
      setSyncingNetwork(null);
    }
  }

  async function syncAllNetworks() {
    if (!creator) return;
    const handles = {
      instagram: networkHandlePayload("instagram"),
      tiktok: networkHandlePayload("tiktok"),
      youtube: networkHandlePayload("youtube"),
    };
    if (!handles.instagram && !handles.tiktok && !handles.youtube) {
      await alertWarning(tp("fetchNetworkNeedHandleTitle"), tp("fetchNetworkNeedHandle"));
      return;
    }

    setSyncingNetwork("all");
    try {
      const response = await api.syncCreatorSocial(creator.id, { handles });
      if (!response.data) return;
      setCreator(response.data);
      hydrate(response.data);
      const failed = Object.values(response.sync ?? {}).filter((item) => !item.ok);
      const cached = Object.values(response.sync ?? {}).every((item) => !item.ok || item.cached);
      if (failed.length > 0) {
        await alertWarning(
          tp("fetchNetworkPartialTitle"),
          failed.map((item) => item.message).filter(Boolean).join(" ") || tp("fetchNetworkPartial"),
        );
      } else {
        await alertSuccess(tp("fetchNetworkSuccessTitle"), cached ? tp("fetchNetworkCached") : tp("fetchNetworkSuccess"));
      }
    } catch (err) {
      await alertApiError(err);
    } finally {
      setSyncingNetwork(null);
    }
  }

  async function load() {
    if (!id) {
      setError(tp("notFound"));
      setLoading(false);
      return;
    }
    try {
      const res = await api.creator(id);
      if (!res.data) {
        setCreator(null);
        setError(tp("notFound"));
        return;
      }
      let next = res.data;
      if (followersAwaitingSync(next) && (user.role === "admin" || user.creator?.id === next.id)) {
        try {
          const sync = await api.waitForCreatorSocialSync(next.id);
          if (sync.data) next = sync.data;
        } catch {
          // Show the saved profile even when the network lookup fails.
        }
      }
      setCreator(next);
      hydrate(next);
      setError("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message || tp("loadError") : tp("loadError"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const cached = id ? peekLaravelGet<{ data: Creator }>(`/creators/${id}`)?.data ?? null : null;
    if (cached) {
      setCreator(cached);
      hydrate(cached);
      setLoading(false);
    } else if (id) {
      setLoading(true);
    }
    load();
  }, [id]);

  useEffect(() => {
    if (isAdmin) {
      api.campaigns("?include=content").then((res) => setCampaigns(res.data)).catch(() => undefined);
    }
    if (isAdmin || isCreatorSelf) {
      let cancelled = false;
      setRecurringReady(false);
      api.recurring("?include=items")
        .then((res) => {
          if (!cancelled) setRecurring(res.data);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setRecurringReady(true);
        });
      return () => {
        cancelled = true;
      };
    }
    setRecurringReady(true);
  }, [isAdmin, isCreatorSelf]);

  useEffect(() => {
    if (!isCreatorSelf) {
      setMemberPrograms([]);
      return;
    }
    let cancelled = false;
    api.creatorPrograms()
      .then((res) => {
        if (!cancelled) setMemberPrograms(res.data);
      })
      .catch(() => {
        if (!cancelled) setMemberPrograms([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isCreatorSelf]);

  useEffect(() => {
    if (!recurringReady || !creator || agencyView) return;
    if (!(isAdmin || user.creator?.id === creator.id)) return;
    if (tab !== "recurring") return;
    const hasWork = recurring.some((contract) => contract.status !== "pending_agency" && contractIncludesCreator(contract, creator.id));
    if (hasWork) return;
    const params = new URLSearchParams();
    params.set("tab", "dashboard");
    if (fromLandingReview) params.set("from", "landing");
    if (landingSignupId) params.set("signup", String(landingSignupId));
    router.replace(`/creators/${creator.id}?${params.toString()}`, { scroll: false });
  }, [recurringReady, creator, agencyView, isAdmin, user.creator?.id, tab, recurring, fromLandingReview, landingSignupId, router]);

  useEffect(() => {
    if (!isCreatorSelf || !id) return;
    if (tab !== "campaigns" && tab !== "dashboard" && tab !== "earnings") return;
    setLoadingCampaigns(true);
    api.campaigns("?include=content")
      .then((res) => setMyCampaignItems(res.data))
      .catch(() => undefined)
      .finally(() => setLoadingCampaigns(false));
  }, [isCreatorSelf, tab, id]);

  useEffect(() => {
    if (!shouldOpenContract || !creator || creator.contract_acceptance) return;
    if (!(isAdmin || user.creator?.id === creator.id)) return;
    setContractOpen(true);
  }, [shouldOpenContract, creator, isAdmin, user.creator?.id]);

  useEffect(() => {
    if (searchParams.get("shipping") !== "1" || !id) return;
    const params = new URLSearchParams();
    params.set("tab", "shipping");
    if (fromLandingReview) params.set("from", "landing");
    if (landingSignupId) params.set("signup", String(landingSignupId));
    router.replace(`/creators/${id}?${params.toString()}`);
  }, [searchParams, id, fromLandingReview, landingSignupId, router]);

  async function reloadMyCampaigns(options?: { silent?: boolean }) {
    if (!options?.silent) setLoadingCampaigns(true);
    try {
      setMyCampaignItems((await api.campaigns("?include=content")).data);
    } catch {
      /* ignore */
    } finally {
      if (!options?.silent) setLoadingCampaigns(false);
    }
  }

  async function reloadRecurring() {
    try {
      setRecurring((await api.recurring("?include=items")).data);
    } catch {
      /* ignore */
    }
  }

  const myCampaignItemsRef = useRef(myCampaignItems);
  const recurringRef = useRef(recurring);
  myCampaignItemsRef.current = myCampaignItems;
  recurringRef.current = recurring;

  useEffect(() => {
    function refreshUploadTargets() {
      void reloadMyCampaigns({ silent: true });
      void reloadRecurring();
    }
    window.addEventListener("rocketz:upload-started", refreshUploadTargets);
    window.addEventListener("rocketz:upload-complete", refreshUploadTargets);
    return () => {
      window.removeEventListener("rocketz:upload-started", refreshUploadTargets);
      window.removeEventListener("rocketz:upload-complete", refreshUploadTargets);
    };
  }, []);

  useEffect(() => {
    if (tab !== "dashboard" || !id) return;

    const timer = window.setInterval(() => {
      const hasPendingUpload = myCampaignItemsRef.current.some((campaign) => {
        const row = campaign.applications?.find((app) => app.creator_id === id);
        return row?.application_status === "approved" && Boolean(row.pending_upload_id);
      }) || recurringRef.current.some((contract) => {
        if (contract.status !== "active") return false;
        if (!contractIncludesCreator(contract, id)) return false;
        return contract.items?.some((planItem) => Boolean(planItem.pending_upload_id)) ?? false;
      });

      if (!hasPendingUpload) return;

      void reloadMyCampaigns({ silent: true });
      void reloadRecurring();
    }, 5000);

    return () => window.clearInterval(timer);
  }, [tab, id]);

  useEffect(() => {
    latestShippingZip.current = shipping.zip;
  }, [shipping.zip]);

  useEffect(() => () => {
    if (zipLookupTimer.current) window.clearTimeout(zipLookupTimer.current);
  }, []);

  useEffect(() => {
    const month = monthQueryValue(searchParams.get("month"));
    const itemId = Number(searchParams.get("item") || 0);
    const key = `${month ?? ""}:${itemId || ""}`;
    if (appliedDemandFocus.current === key) return;
    if (month) setDemandMonth(month);
    if (!itemId) {
      appliedDemandFocus.current = key;
      return;
    }
    if (!recurringReady || !id) return;
    const row = buildRecurringWorkRows(
      recurring.filter((contract) => contract.status !== "pending_agency" && contractIncludesCreator(contract, id)),
      id,
    ).find((work) => work.item?.id === itemId);
    if (!row?.item) {
      appliedDemandFocus.current = key;
      return;
    }
    appliedDemandFocus.current = key;
    const originMonth = planningDemandMonth(row.item);
    const carriedMonth = originMonth && planningStillOpen(row.item) && originMonth < currentYearMonth() ? currentYearMonth() : originMonth;
    if (carriedMonth) setDemandMonth(carriedMonth);
    setExpandedRecurringKey(row.key);
    window.setTimeout(() => scrollDemandIntoView(itemId), 150);
  }, [searchParams, recurringReady, recurring, id]);

  function openSubmission(rowId: number, demandId: number | null = null, destination?: "campaigns") {
    setExpandedSubmissionId(rowId);
    setSubmissionDemandId(demandId);
    setExpandedRecurringKey(null);
    if (destination === "campaigns" && tab !== "campaigns") goTab("campaigns");
  }

  function openRecurringWork(rowKey: string, destination?: "recurring") {
    setExpandedRecurringKey(rowKey);
    setExpandedSubmissionId(null);
    setSubmissionDemandId(null);
    if (destination === "recurring" && tab !== "recurring") goTab("recurring");
  }

  function closeSubmission() {
    setExpandedSubmissionId(null);
    setSubmissionDemandId(null);
  }

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="h-12 w-12 animate-spin rounded-full border-t-2 border-b-2 border-brand-primary" />
      </div>
    );
  }

  if (user.role === "creator" && user.creator?.id && id !== user.creator.id) {
    return (
      <div className="mx-auto mt-12 flex max-w-md flex-col items-center gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
        <h2 className="text-xl font-bold text-slate-900">{tp("restrictedTitle")}</h2>
        <p className="text-sm leading-relaxed text-slate-600">{tp("restrictedBody")}</p>
        <Link href={`/creators/${user.creator.id}?tab=dashboard`} className="w-full rounded-xl bg-brand-primary py-3 text-center text-xs font-bold tracking-wider text-white uppercase">{tp("goToMyProfile")}</Link>
      </div>
    );
  }

  if (error || !creator) {
    return (
      <div className="mx-auto mt-12 flex max-w-lg flex-col items-center rounded-xl border border-[#E2E8F0] bg-white p-12 text-center">
        <div className="mb-4 rounded-full bg-red-50 p-3 text-red-500"><Info size={28} /></div>
        <p className="mb-2 font-bold text-[#0F172A]">{tp("loadError")}</p>
        <p className="mb-6 text-sm text-[#64748B]">{error || tp("notFound")}</p>
        <Link
          href={user.role === "creator" && user.creator?.id ? `/creators/${user.creator.id}?tab=dashboard` : "/creators"}
          className="flex h-10 items-center gap-2 rounded-lg bg-brand-primary px-6 text-sm font-bold text-white shadow-lg hover:bg-indigo-600"
        >
          <ArrowLeft size={16} /> {user.role === "creator" ? tp("goToMyProfile") : tp("backToCasting")}
        </Link>
      </div>
    );
  }

  const profile = creator;
  const payCurrency = currencyForProfile(profile.currency, profile.country);
  const formatPay = (value?: number | null) => formatCurrency(value, payCurrency);
  const payCreator = (value?: number | null) => (hideCreatorValues ? HIDDEN_CREATOR_VALUE : formatPay(value));
  const storefrontUrl = profile.storefront?.unlocked ? profile.storefront.public_url : null;
  const chip = statusChip(profile.status, {
    active: tp("statusChipActive"),
    review: tp("statusChipReview"),
    paused: tp("statusChipPaused"),
    rejected: tp("statusChipRejected"),
  });
  const myWorkContracts = recurring.filter((contract) => contract.status !== "pending_agency" && contractIncludesCreator(contract, profile.id));
  const hasRecurringWorks = myWorkContracts.length > 0;
  const myContracts = myWorkContracts.filter((contract) => contract.status === "active");
  const recurringWorkRows = buildRecurringWorkRows(myWorkContracts, profile.id);
  const canEdit = isAdmin || user.creator?.id === profile.id;
  const canUpload = canEdit && (!isAdmin || viewMode === "creator");
  const showCreatorTabs = canEdit && !agencyView;
  const showCompanyTabs = isCompanyViewer && !showCreatorTabs && !agencyView;
  const statusOptions = STATUS_OPTION_VALUES.map((value) => ({
    value,
    label: tp(
      value === "active" ? "statusActive"
        : value === "review" ? "statusReview"
          : value === "paused" ? "statusPaused"
            : "statusRejected",
    ),
  }));
  const roleOptions = ROLE_OPTION_VALUES.map((option) => ({ value: option.value, label: tp(option.labelKey) }));

  function creatorProfileHref(nextTab?: string) {
    const params = new URLSearchParams();
    if (nextTab) params.set("tab", nextTab);
    if (fromLandingReview) params.set("from", "landing");
    if (landingSignupId) params.set("signup", String(landingSignupId));
    const query = params.toString();
    return `/creators/${id ?? ""}` + (query ? `?${query}` : "");
  }

  function goTab(next: ProfileTab) {
    setEditing(canEdit && next === "about" && !showCompanyTabs);
    if (!id) return;
    router.replace(creatorProfileHref(next), { scroll: false });
  }

  const myParticipations = myCampaignItems
    .map((campaign) => {
      const row = campaign.applications?.find((app) => app.creator_id === profile.id);
      return row ? { campaign, row } : null;
    })
    .filter((item): item is { campaign: Campaign; row: NonNullable<Campaign["applications"]>[number] } => Boolean(item));

  const approvedCampaigns = myParticipations.filter((item) => item.row.application_status === "approved");
  const activeCampaignRows = approvedCampaigns.filter(({ campaign }) => campaign.status !== "finished");
  const finishedCampaignRows = approvedCampaigns.filter(({ campaign }) => campaign.status === "finished");
  const demandCurrentMonth = currentYearMonth();
  const demandHasSelection = recurringWorkRows.some((work) => recurringWorkInMonth(work, demandMonth, demandCurrentMonth))
    || approvedCampaigns.some((item) => campaignDemandMonth(item.campaign, item.row, demandCurrentMonth) === demandMonth);
  const demandMonthActive = selectedMonthStays(demandMonth, demandCurrentMonth, demandHasSelection);
  const campaignsForDemandMonth = approvedCampaigns.filter((item) => campaignShownInMonth(item.campaign, item.row, demandMonthActive, demandCurrentMonth));
  const recurringForDemandMonth = recurringWorkRows.filter((work) => recurringWorkInMonth(work, demandMonthActive, demandCurrentMonth));
  const browsingPastMonth = demandMonthActive < demandCurrentMonth;
  const showRecurringOnDashboard = hasRecurringWorks && (demandMonthActive === demandCurrentMonth || recurringForDemandMonth.length > 0 || browsingPastMonth);
  const campaignMonthCounts = tallyMonths(approvedCampaigns.map((item) => campaignDemandMonth(item.campaign, item.row, demandCurrentMonth)), demandCurrentMonth);
  const recurringMonthCounts = tallyMonths(recurringWorkRows.map((work) => (work.item ? recurringDemandMonth(work, demandCurrentMonth) : null)), demandCurrentMonth);
  const demandMix = (month: string) => {
    const parts = [
      campaignMonthCounts.get(month) ? tp((campaignMonthCounts.get(month) ?? 0) === 1 ? "monthCampaignsOne" : "monthCampaigns", { count: campaignMonthCounts.get(month) ?? 0 }) : "",
      recurringMonthCounts.get(month) ? tp((recurringMonthCounts.get(month) ?? 0) === 1 ? "monthRecurringOne" : "monthRecurring", { count: recurringMonthCounts.get(month) ?? 0 }) : "",
    ].filter(Boolean);
    const total = (campaignMonthCounts.get(month) ?? 0) + (recurringMonthCounts.get(month) ?? 0);
    return parts.join(" · ") || tp(total === 1 ? "monthDemandsOne" : "monthDemands", { count: total });
  };
  const upcomingDemandMonths = [...new Set([...campaignMonthCounts.keys(), ...recurringMonthCounts.keys()])]
    .filter((month) => month > demandCurrentMonth)
    .sort()
    .map((month) => ({
      value: month,
      count: (campaignMonthCounts.get(month) ?? 0) + (recurringMonthCounts.get(month) ?? 0),
      detail: demandMix(month),
    }));
  const campaignOriginCounts = tallyAllMonths(approvedCampaigns.map((item) => campaignScheduleMonth(item.campaign, item.row)));
  const recurringOriginCounts = tallyAllMonths(recurringWorkRows.map((work) => (work.item ? planningDemandMonth(work.item) : null)));
  const originMix = (month: string) => {
    const parts = [
      campaignOriginCounts.get(month) ? tp((campaignOriginCounts.get(month) ?? 0) === 1 ? "monthCampaignsOne" : "monthCampaigns", { count: campaignOriginCounts.get(month) ?? 0 }) : "",
      recurringOriginCounts.get(month) ? tp((recurringOriginCounts.get(month) ?? 0) === 1 ? "monthRecurringOne" : "monthRecurring", { count: recurringOriginCounts.get(month) ?? 0 }) : "",
    ].filter(Boolean);
    const total = (campaignOriginCounts.get(month) ?? 0) + (recurringOriginCounts.get(month) ?? 0);
    return parts.join(" · ") || tp(total === 1 ? "monthDemandsOne" : "monthDemands", { count: total });
  };
  const pastDemandMonths = [...new Set([...campaignOriginCounts.keys(), ...recurringOriginCounts.keys()])]
    .filter((month) => month < demandCurrentMonth)
    .sort()
    .map((month) => ({
      value: month,
      count: (campaignOriginCounts.get(month) ?? 0) + (recurringOriginCounts.get(month) ?? 0),
      detail: originMix(month),
    }));
  const currentCampaignCount = campaignMonthCounts.get(demandCurrentMonth) ?? 0;
  const currentRecurringOnHome = recurringMonthCounts.get(demandCurrentMonth) ?? 0;
  const currentDemandCount = currentCampaignCount + currentRecurringOnHome;
  const currentDemandDetail = demandMix(demandCurrentMonth);
  const recurringMonthActive = selectedMonthStays(
    demandMonth,
    demandCurrentMonth,
    recurringWorkRows.some((work) => recurringWorkInMonth(work, demandMonth, demandCurrentMonth)),
  );
  const recurringRowsForTab = recurringWorkRows.filter((work) => recurringWorkInMonth(work, recurringMonthActive, demandCurrentMonth));
  const upcomingRecurringMonths = futureMonthCounts(
    recurringWorkRows.map((work) => (work.item ? recurringDemandMonth(work, demandCurrentMonth) : null)),
    demandCurrentMonth,
  );
  const pastRecurringMonths = pastMonthCounts(
    recurringWorkRows.map((work) => (work.item ? planningDemandMonth(work.item) : null)),
    demandCurrentMonth,
  );
  const currentRecurringCount = recurringWorkRows.filter((work) => work.item && recurringDemandMonth(work, demandCurrentMonth) === demandCurrentMonth).length;
  const recurringMonthLabel = formatMonthLabel(recurringMonthActive, locale);
  const demandMonthLabel = formatMonthLabel(demandMonthActive, locale);
  const carriedCampaignEntries: OpenBacklogEntry[] = approvedCampaigns.flatMap(({ campaign, row }) => {
    const month = campaignLeftBehindMonth(campaign, row, demandCurrentMonth);
    if (!month) return [];
    return [{
      id: `campaign-${row.id}`,
      title: campaign.name,
      meta: campaign.company?.name,
      month,
      late: true,
      onOpen: () => {
        setDemandMonth(demandCurrentMonth);
        openSubmission(row.id);
      },
    }];
  });
  const carriedRecurringEntries: OpenBacklogEntry[] = recurringWorkRows.flatMap((work) => {
    const month = work.item ? planningLeftBehindMonth(work.item, demandCurrentMonth) : null;
    if (!month) return [];
    return [{
      id: work.key,
      title: creatorPautaHeading(work.item?.title, tp("awaitingDemand")),
      meta: [work.contract.company?.name, work.contract.title].filter(Boolean).join(" · "),
      month,
      onOpen: () => {
        setDemandMonth(demandCurrentMonth);
        openRecurringWork(work.key);
      },
    }];
  });
  const campaignDeliveryRows = approvedCampaigns.flatMap(({ campaign, row }) =>
    campaignDeliveryUnits(campaign, row, (demand) => demandHeading(demand, ta)).map((unit) => ({
      key: `campaign-${row.id}-${unit.demandId ?? "base"}`,
      campaign,
      row,
      ...unit,
    })),
  );
  const owingCampaignDeliveries = campaignDeliveryRows.filter((item) => item.pace === "owing");
  const pendingCampaignDeliveries = campaignDeliveryRows
    .filter((item) => item.pace !== "done")
    .sort((a, b) => Number(b.pace === "owing") - Number(a.pace === "owing") || a.title.localeCompare(b.title));
  const owedRecurring = recurringWorkRows.filter((work) => recurringRowPace(work) === "owing");
  const pendingRecurringWorks = [...recurringWorkRows]
    .filter((work) => recurringRowPace(work) !== "done")
    .sort((a, b) => Number(recurringRowPace(b) === "owing") - Number(recurringRowPace(a) === "owing") || creatorPautaHeading(a.item?.title, a.contract.title).localeCompare(creatorPautaHeading(b.item?.title, b.contract.title)));
  const owedCount = owingCampaignDeliveries.length + owedRecurring.length;
  const openCampaignEntry = approvedCampaigns.find((item) => item.row.id === expandedSubmissionId) ?? null;
  const openRecurringEntry = recurringWorkRows.find((work) => work.key === expandedRecurringKey) ?? null;
  const pendingApplications = myParticipations.filter((item) => item.row.application_status === "pending");
  const invitedApplications = myParticipations.filter((item) => item.row.application_status === "invited");
  const declinedApplications = myParticipations.filter((item) => item.row.application_status === "declined");
  const rejectedApplications = myParticipations.filter((item) => item.row.application_status === "rejected");
  const listedApplications = [...invitedApplications, ...pendingApplications, ...declinedApplications, ...rejectedApplications];

  function paymentAmount(campaign: Campaign, row: { amount: number | null }) {
    if (campaign.is_benefit_coupon || campaign.is_barter) return 0;
    return Number(row.amount) || Number(campaign.creator_cache) || 0;
  }

  const totalReceived = approvedCampaigns
    .filter((item) => item.row.payment_status === "paid")
    .reduce((sum, item) => sum + paymentAmount(item.campaign, item.row), 0);

  const totalToReceive = approvedCampaigns
    .filter((item) => item.row.payment_status !== "paid" && item.row.delivery_status === "approved")
    .reduce((sum, item) => sum + paymentAmount(item.campaign, item.row), 0);

  const monthlyEarnings = myContracts.reduce((sum, contract) => {
    const row = contract.creators?.find((item) => item.creator_id === profile.id);
    return sum + Number(row?.monthly_cache ?? row?.monthly_fee ?? 0);
  }, 0);

  function applicationLabel(status: string | null | undefined) {
    if (status === "approved") return tp("applicationApproved");
    if (status === "rejected") return tp("applicationRejected");
    if (status === "invited") return tp("applicationInvited");
    if (status === "declined") return tp("applicationDeclined");
    return tp("applicationPending");
  }

  function deliveryLabel(status: string | null | undefined) {
    if (status === "published") return ta("campaignDetail.published");
    if (status === "approved") return ta("campaignDetail.approved");
    if (status === "scriptApproved") return ta("campaignDetail.scriptApprovedStatus");
    if (status === "scriptRevision") return ta("campaignDetail.scriptRevisionStatus");
    if (status === "videoRevision") return ta("campaignDetail.videoRevisionStatus");
    if (status === "contentOverdue") return ta("campaignDetail.contentOverdue");
    if (status === "scriptReview") return ta("campaignDetail.scriptReviewStatus");
    if (status === "videoReview") return ta("campaignDetail.videoReviewStatus");
    if (status === "revision") return ta("campaignDetail.adjustments");
    if (status === "sent") return ta("campaignDetail.inReview");
    return tp("deliveryPending");
  }

  function deliveryBadgeClass(status: string | null | undefined) {
    if (status === "scriptRevision" || status === "videoRevision" || status === "revision") {
      return "border-amber-200 bg-amber-100 text-amber-800";
    }
    if (status === "approved" || status === "published" || status === "scriptApproved") {
      return "border-emerald-200 bg-emerald-100 text-emerald-800";
    }
    if (status === "scriptReview" || status === "videoReview" || status === "sent") {
      return "border-indigo-200 bg-indigo-100 text-indigo-800";
    }
    return "border-slate-200 bg-slate-100 text-slate-700";
  }

  function applicationBadgeClass(status: string | null | undefined) {
    if (status === "approved") return "border-emerald-200 bg-emerald-50 text-emerald-700";
    if (status === "rejected") return "border-rose-200 bg-rose-50 text-rose-700";
    if (status === "invited") return "border-indigo-200 bg-indigo-50 text-indigo-700";
    if (status === "declined") return "border-slate-200 bg-slate-100 text-slate-600";
    return "border-amber-200 bg-amber-50 text-amber-700";
  }

  function fmtDate(value?: string | null) {
    return value ? new Date(`${value}T00:00:00`).toLocaleDateString(locale) : ta("available.toDefine");
  }

  function creatorFeeText(campaign: Campaign, row: { amount: number | null; payment_status?: string | null }) {
    if (hideCreatorValues) return HIDDEN_CREATOR_VALUE;
    if (campaign.is_benefit_coupon) return benefitCouponLine(ta, campaign);
    if (campaign.is_barter) return ta("available.barterPay");
    const amount = Number(row.amount) || Number(campaign.creator_cache) || 0;
    if (amount > 0) return formatPay(amount);
    return ta("available.toDefine");
  }

  const pendingCampaignList: PendingDeliveryItem[] = pendingCampaignDeliveries.map((item) => ({
    key: item.key,
    title: item.title,
    meta: [
      item.title === item.campaign.name ? "" : item.campaign.name,
      item.campaign.company?.name,
      fmtDate(item.row.delivery_date || item.campaign.delivery_date || item.row.post_date),
    ].filter(Boolean).join(" · "),
    owing: item.pace === "owing",
    status: item.pace === "owing" ? (item.state === "contentOverdue" ? tp("contentOverdue") : tp("owingBadge")) : deliveryLabel(item.state),
    onOpen: () => openSubmission(item.row.id, item.demandId, "campaigns"),
  }));
  const pendingRecurringList: PendingDeliveryItem[] = pendingRecurringWorks.map((work) => {
    const pace = recurringRowPace(work);
    return {
      key: work.key,
      title: creatorPautaHeading(work.item?.title, work.contract.title),
      meta: [work.contract.company?.name, work.contract.title, fmtDate(work.item?.planned_date || work.item?.post_date)].filter(Boolean).join(" · "),
      owing: pace === "owing",
      status: pace === "owing" ? tp("owingBadge") : pace === "awaiting" ? tp("awaitingDemand") : deliveryLabel(work.deliveryStatus),
      onOpen: () => openRecurringWork(work.key, "recurring"),
    };
  });

  const earningsLines = [
    ...approvedCampaigns.flatMap((item) => {
      const amount = paymentAmount(item.campaign, item.row);
      if (amount <= 0) return [];
      const kind: EarningsKind = item.row.payment_status === "paid"
        ? "paid"
        : item.row.delivery_status === "approved"
          ? "receivable"
          : "progress";
      return [{
        id: `campaign-${item.row.id}`,
        kind,
        title: item.campaign.name,
        company: item.campaign.company?.name || "",
        date: item.row.payment_date || item.row.delivery_date || item.campaign.end_date || item.campaign.start_date || null,
        amountLabel: hideCreatorValues ? HIDDEN_CREATOR_VALUE : formatPay(amount),
      }];
    }),
    ...myContracts.flatMap((contract) => {
      const row = contract.creators?.find((item) => item.creator_id === profile.id);
      const amount = Number(row?.monthly_cache ?? row?.monthly_fee ?? 0);
      if (amount <= 0) return [];
      return [{
        id: `recurring-${contract.id}`,
        kind: "recurring" as const,
        title: contract.title,
        company: contract.company?.name || "",
        date: contract.start_date,
        amountLabel: hideCreatorValues ? HIDDEN_CREATOR_VALUE : formatPay(amount),
      }];
    }),
  ].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const visibleEarnings = earningsFilter === "all" ? earningsLines : earningsLines.filter((line) => line.kind === earningsFilter);

  function scheduleZipLookup(nextCountry: string, zip: string) {
    if (zipLookupTimer.current) window.clearTimeout(zipLookupTimer.current);
    if (!postalCodeReady(nextCountry, zip, "auto")) return;
    zipLookupTimer.current = window.setTimeout(() => {
      void runZipLookup(nextCountry, zip);
    }, nextCountry === "BR" ? 450 : 700);
  }

  async function runZipLookup(nextCountry: string, zip: string) {
    if (!postalCodeReady(nextCountry, zip)) return;
    const key = `${nextCountry}|${zip.trim()}`;
    if (zipLookupKey.current === key || zipLookupFlight.current === key) return;
    zipLookupFlight.current = key;
    const seq = ++zipLookupSeq.current;
    setLookingUpZip(true);
    try {
      const found = (await api.lookupPostalCode(nextCountry, zip.trim())).data;
      if (seq !== zipLookupSeq.current) return;
      zipLookupKey.current = key;
      const placeCountry = found.country || nextCountry;
      setShipping((current) => {
        const countryChanged = placeCountry !== current.country;
        return {
          ...current,
          country: placeCountry,
          zip: formatPostalCode(placeCountry, found.zip || current.zip),
          street: found.street || (countryChanged ? "" : current.street),
          neighborhood: found.neighborhood || (countryChanged ? "" : current.neighborhood),
          city: found.city || (countryChanged ? "" : current.city),
          state: found.state || (countryChanged ? "" : current.state),
        };
      });
    } catch (err) {
      if (seq !== zipLookupSeq.current) return;
      if (err instanceof ApiError && err.status === 404) {
        await alertWarning(tp("shippingZipNotFoundTitle"), tp("shippingZipNotFound"));
        return;
      }
      await alertApiError(err);
    } finally {
      if (zipLookupFlight.current === key) zipLookupFlight.current = "";
      if (seq === zipLookupSeq.current) setLookingUpZip(false);
    }
  }

  function patchBank(next: Partial<BankForm>) {
    setBank((current) => ({ ...current, ...next }));
  }

  async function saveShipping(event: FormEvent) {
    event.preventDefault();
    if (savingProfile) return;
    const addressIssue = shippingIssue(country, shipping);
    if (addressIssue === "zip") {
      await alertWarning(tp("incompleteTitle"), tp("shippingZipInvalid"));
      return;
    }
    if (addressIssue === "incomplete") {
      await alertWarning(tp("incompleteTitle"), tp("shippingIncomplete"));
      return;
    }
    setSavingProfile(true);
    alertLoading(tp("savingProfileTitle"), tp("savingProfileBody"));
    try {
      await api.updateCreator(profile.id, { shipping_address: shippingPayload(country, shipping) });
      closeAlert();
      await alertSuccess(tp("shippingSaved"));
      load();
    } catch (err) {
      closeAlert();
      await alertApiError(err);
    } finally {
      setSavingProfile(false);
    }
  }

  async function saveBank(event: FormEvent) {
    event.preventDefault();
    if (savingProfile) return;
    const paymentIssue = bankIssue(bank);
    if (paymentIssue === "bank") {
      await alertWarning(tp("incompleteTitle"), tp("bankIncomplete"));
      return;
    }
    if (paymentIssue === "pix") {
      await alertWarning(tp("incompleteTitle"), tp("bankPixInvalid"));
      return;
    }
    setSavingProfile(true);
    alertLoading(tp("savingProfileTitle"), tp("savingProfileBody"));
    try {
      await api.updateCreator(profile.id, { bank_account: bankPayload(bank) });
      closeAlert();
      await alertSuccess(tp("bankSaved"));
      load();
    } catch (err) {
      closeAlert();
      await alertApiError(err);
    } finally {
      setSavingProfile(false);
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (savingProfile) return;
    if (!fullName.trim() || !artisticName.trim()) {
      await alertWarning(tp("incompleteTitle"), tp("incompleteProfile"));
      return;
    }
    if (cpf && !isValidTaxDocument(country, cpf)) {
      await alertWarning(tp("invalidCpfTitle", { documents: documentsLabel }), tp("invalidCpf", { documents: documentsLabel }));
      return;
    }
    if (hasRegions(country) && !isValidRegion(country, state)) {
      await alertWarning(tc("alerts.regionRequiredTitle"), tc("alerts.regionRequired"));
      return;
    }
    if (!isValidCurrency(currency)) {
      await alertWarning(tc("alerts.currencyRequiredTitle"), tc("alerts.currencyRequired"));
      return;
    }
    if (birthDate && Number.isNaN(new Date(`${birthDate}T00:00:00`).getTime())) {
      await alertWarning(tp("incompleteTitle"), tp("birthDateInvalid"));
      return;
    }
    setSavingProfile(true);
    alertLoading(tp("savingProfileTitle"), tp("savingProfileBody"));
    try {
      const saved = await api.updateCreator(profile.id, {
        full_name: fullName.trim(),
        artistic_name: artisticName.replace(/^@/, "").trim(),
        whatsapp: whatsapp || null,
        city: city || null,
        country,
        currency,
        state: state || null,
        cpf: cpf || null,
        document: cpf || null,
        birth_date: birthDate || null,
        bio,
        socials: {
          ...(profile.socials ?? {}),
          instagram: instagramHandle(networks.instagram.handle),
          tiktok: formatTikTok(networks.tiktok.handle).replace(/^@/, ""),
          youtube: formatYouTube(networks.youtube.handle).replace(/^@/, ""),
          kwai: formatKwai(networks.kwai.handle).replace(/^@/, ""),
        },
        metrics: {
          ...profile.metrics,
          instagram_followers: parseIntegerMask(networks.instagram.followers),
          instagram_views: parseIntegerMask(networks.instagram.views),
          instagram_engagement: parsePercentInput(networks.instagram.engagement),
          tiktok_followers: parseIntegerMask(networks.tiktok.followers),
          tiktok_views: parseIntegerMask(networks.tiktok.views),
          tiktok_engagement: parsePercentInput(networks.tiktok.engagement),
          youtube_followers: parseIntegerMask(networks.youtube.followers),
          youtube_views: parseIntegerMask(networks.youtube.views),
          youtube_engagement: parsePercentInput(networks.youtube.engagement),
          kwai_followers: parseIntegerMask(networks.kwai.followers),
          kwai_views: parseIntegerMask(networks.kwai.views),
          kwai_engagement: parsePercentInput(networks.kwai.engagement),
          followers: parseIntegerMask(networks.instagram.followers),
          avgViews: parseIntegerMask(networks.instagram.views),
          avgEngagement: parsePercentInput(networks.instagram.engagement),
        },
        ...(hideCreatorValues ? {} : {
          pricing: {
            ...profile.pricing,
            story: parseMoneyMask(prices.story, priceCurrency),
            reel: parseMoneyMask(prices.reel, priceCurrency),
            post: parseMoneyMask(prices.post, priceCurrency),
            combo: parseMoneyMask(prices.combo, priceCurrency),
            tiktok: parseMoneyMask(prices.tiktok, priceCurrency),
            youtube: parseMoneyMask(prices.youtube, priceCurrency),
            kwai: parseMoneyMask(prices.kwai, priceCurrency),
          },
        }),
        accepts_exchange: acceptsExchange,
        accepts_paid_traffic: acceptsPaidTraffic,
        accepts_exclusivity: acceptsExclusivity,
        categories: normalizeCreatorCategories(categories),
        photo_url: photoUrl.trim() || null,
      });
      if (saved.social_sync === "queued") {
        try {
          await api.waitForCreatorSocialSync(profile.id);
        } catch {
          // The profile is already saved. Follower refresh can fail on its own.
        }
      }
      if (user.creator?.id === profile.id) {
        await api.updateMe({
          name: fullName.trim(),
          avatar_url: photoUrl.trim() || null,
        });
      }
      closeAlert();
      await alertSuccess(tp("updated"));
      if (showCreatorTabs) goTab("about");
      else setEditing(false);
      load();
    } catch (err) {
      closeAlert();
      await alertApiError(err);
    } finally {
      setSavingProfile(false);
    }
  }

  async function addToCampaign() {
    if (!campaignId) return;
    setAdding(true);
    try {
      await api.assignCreator(Number(campaignId), { creator_id: profile.id });
      await alertSuccess(tp("addedToCampaign"));
      setCampaignId("");
    } catch (err) {
      await alertApiError(err);
    } finally {
      setAdding(false);
    }
  }

  async function removeCreatorAccount() {
    if (!creator) return;
    if (!(await alertConfirm(ta("creators.deleteTitle"), ta("creators.deleteText", { name: creator.artistic_name }), ta("creators.delete")))) return;
    try {
      await api.deleteCreator(creator.id);
      await alertSuccess(ta("creators.deleted"));
      router.push("/creators");
    } catch (err) {
      await alertApiError(err);
    }
  }

  async function copyStorefrontUrl() {
    if (!storefrontUrl) return;
    await navigator.clipboard.writeText(storefrontUrl);
    await alertSuccess(tp("storefrontUrlCopied"));
  }

  return (
    <div className="flex flex-col gap-8 pb-24">
      {isAdmin ? (
        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-indigo-900/60 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-4 text-white shadow-lg sm:p-5 md:flex-row md:items-center">
          <div className="flex items-center gap-3">
            <div className="shrink-0 rounded-xl border border-indigo-400/30 bg-indigo-500/20 p-2.5 text-indigo-300">
              <Key size={20} className="animate-pulse text-indigo-200" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="m-0 text-sm font-bold text-white">{tp("adminSwitchTitle")}</h4>
                <span className="rounded-full border border-indigo-400/30 bg-indigo-500/30 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider text-indigo-200 uppercase">
                  {tp("viewingAs", { handle: creator.artistic_name })}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-300">{tp("adminSwitchHint")}</p>
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center justify-end gap-2.5 md:w-auto">
            <CreatorSwitcher currentCreatorId={creator.id} handle={creator.artistic_name} variant="banner" />
            <div className="flex rounded-xl border border-slate-700 bg-slate-800/80 p-1">
              <button type="button" onClick={() => setViewMode("agency")} className={cn("rounded-lg px-3 py-1.5 text-xs font-bold uppercase transition-all", viewMode === "agency" ? "bg-purple-600 font-extrabold text-white shadow-md" : "text-slate-300 hover:text-white")}>
                {tp("agencyPanelView")}
              </button>
              <button type="button" onClick={() => { setViewMode("creator"); setEditing(false); }} className={cn("rounded-lg px-3 py-1.5 text-xs font-bold uppercase transition-all", viewMode === "creator" ? "bg-purple-600 font-extrabold text-white shadow-md" : "text-slate-300 hover:text-white")}>
                {tp("creatorViewMode")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {creator.status === "review" ? (
        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border-2 border-amber-400/60 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-amber-500/10 p-4 shadow-sm sm:flex-row sm:items-center sm:p-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-sm"><Clock size={22} /></div>
            <div>
              <h4 className="m-0 text-sm font-bold text-amber-950">{agencyView || canModerateCreator ? tp("awaitingAdminTitle") : tp("awaitingCreatorTitle")}</h4>
              <p className="mt-0.5 max-w-xl text-xs text-amber-800">
                {canModerateCreator && !agencyView
                  ? tp("awaitingCompanyBody")
                  : agencyView && creator.invited_by_company?.name
                    ? tp("awaitingAdminInvitedBody", { company: creator.invited_by_company.name })
                    : agencyView
                      ? tp("awaitingAdminBody")
                      : tp("awaitingCreatorBody")}
              </p>
            </div>
          </div>
          {canModerateCreator ? (
            <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
              <button type="button" onClick={async () => { try { await api.approveCreator(creator.id); await alertSuccess(tp("approved")); load(); } catch (err) { await alertApiError(err); } }} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-md hover:bg-emerald-700 sm:flex-none">
                <Check size={16} /> {tp("approveCreator")}
              </button>
              <button type="button" onClick={async () => { if (!(await alertConfirm(tp("rejectTitle"), tp("rejectText"), tp("reject")))) return; await api.rejectCreator(creator.id).catch(alertApiError); load(); }} className="rounded-xl border border-rose-200 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-800 hover:bg-rose-200">{tp("reject")}</button>
            </div>
          ) : null}
        </div>
      ) : null}

      {creator.status === "rejected" ? (
        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 shadow-sm sm:flex-row sm:items-center sm:p-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-sm"><XCircle size={22} /></div>
            <div>
              <h4 className="m-0 text-sm font-bold text-rose-950">{tp("rejectedTitle")}</h4>
              <p className="mt-0.5 max-w-xl text-xs text-rose-800">
                {canRestoreCreator ? tp("rejectedAdminBody") : tp("rejectedCreatorBody")}
              </p>
            </div>
          </div>
          {canRestoreCreator ? (
            <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
              <button
                type="button"
                onClick={async () => {
                  if (!(await alertConfirm(tp("restoreTitle"), tp("restoreText")))) return;
                  try {
                    await api.restoreCreator(creator.id);
                    await alertSuccess(tp("restored"));
                    load();
                  } catch (err) {
                    await alertApiError(err);
                  }
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 sm:flex-none"
              >
                {tp("restoreRegistration")}
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.approveCreator(creator.id);
                    await alertSuccess(tp("approved"));
                    load();
                  } catch (err) {
                    await alertApiError(err);
                  }
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-md hover:bg-emerald-700 sm:flex-none"
              >
                <Check size={16} /> {tp("approveCreator")}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {user.role === "company" && fromLandingReview && activeLandingReview && activeLandingReview.status !== "approved" && activeLandingReview.status !== "rejected" ? (
        <div className="flex flex-col gap-4 rounded-2xl border-2 border-indigo-200 bg-indigo-50 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm"><Globe size={20} /></div>
            <div>
              <h4 className="m-0 text-sm font-bold text-indigo-950">{ta("companyLanding.signups.bannerTitle")}</h4>
              <p className="mt-0.5 max-w-xl text-xs text-indigo-800">{ta("companyLanding.signups.bannerBody")}</p>
              {activeLandingReview.landing?.display_name ? (
                <p className="mt-1 text-xs font-bold text-indigo-950">{ta("companyLanding.signups.bannerLanding", { name: activeLandingReview.landing.display_name })}</p>
              ) : null}
              <div className="mt-2">
                <StatusBadge status={activeLandingReview.status} />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void updateLandingReview("approved")} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700">{ta("companyLanding.signups.approve")}</button>
            <button type="button" onClick={() => void updateLandingReview("reviewing")} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800">{ta("companyLanding.signups.reviewing")}</button>
            <button type="button" onClick={() => void updateLandingReview("rejected")} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-800">{ta("companyLanding.signups.reject")}</button>
          </div>
        </div>
      ) : null}

      {user.role === "admin" || user.role === "company" ? (
        <CreatorLandingOriginCard creator={creator} onChanged={load} />
      ) : null}

      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center md:gap-4">
        <div className="flex flex-col gap-4">
          {isAdmin || user.role === "company" ? (
            <Link href="/creators" className="flex items-center gap-2 text-[12px] font-bold tracking-wider text-[#64748B] uppercase transition-colors hover:text-brand-primary">
              <ArrowLeft size={14} /> {tp("backToCasting")}
            </Link>
          ) : null}
          <div className="flex items-center gap-4">
            <UserAvatar priority src={creator.photo_url} name={creator.artistic_name || creator.full_name} size="custom" shape="rounded-2xl" className="h-16 w-16 border border-[#E2E8F0] shadow-sm" textClassName="text-xl" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="m-0 text-[26px] font-bold text-[#0F172A]">@{creator.artistic_name}</h1>
                <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider", chip.className)}>{chip.label}</span>
                <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider", creator.role === "admin" ? "border-purple-200 bg-purple-100 text-purple-800" : "border-blue-200 bg-blue-100 text-blue-800")}>
                  {creator.role === "admin" ? tp("roleChipAdmin") : tp("roleChipInfluencer")}
                </span>
              </div>
              <p className="mt-0.5 text-[14px] font-medium text-[#64748B]">
                {[creator.full_name, formatLocation(locale, creator)].filter(Boolean).join(" • ")}
              </p>
              {storefrontUrl ? (
                <div className="mt-1.5 flex max-w-full min-w-0 items-center gap-1.5">
                  <Store size={13} className="shrink-0 text-violet-600" />
                  <a
                    href={storefrontUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 truncate text-[12px] font-semibold text-violet-700 hover:underline"
                  >
                    {storefrontUrl}
                  </a>
                  <button
                    type="button"
                    onClick={() => void copyStorefrontUrl()}
                    title={tp("copyStorefrontUrl")}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-violet-50 hover:text-violet-700"
                  >
                    <Copy size={13} />
                    <span className="sr-only">{tp("copyStorefrontUrl")}</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {agencyView ? (
          <div className="flex flex-col items-stretch gap-4 md:flex-row">
            <div className="flex min-w-[260px] flex-col justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
              <span className="flex items-center gap-1 text-[10px] font-bold tracking-wider text-[#64748B] uppercase">
                <FolderPlus size={11} className="text-brand-primary" /> {tp("addToCampaign")}
              </span>
              <div className="flex gap-2">
                <Select2Field theme="light" searchable={false} value={campaignId} placeholder={tp("selectCampaign")} options={campaigns.map((campaign) => ({ value: String(campaign.id), label: campaign.name }))} onChange={setCampaignId} className="min-w-0 flex-1" triggerClassName="h-9 rounded-lg px-2 text-xs font-bold" />
                <button type="button" disabled={!campaignId || adding} onClick={addToCampaign} className="h-9 shrink-0 rounded-lg bg-brand-primary px-3 text-xs font-bold text-white hover:bg-indigo-600 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400">{tp("add")}</button>
              </div>
            </div>
            <div className="flex min-w-[320px] flex-col justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
              <span className="flex items-center gap-1 text-[10px] font-bold tracking-wider text-[#64748B] uppercase">
                <UserCheck size={11} className="text-purple-600" /> {tp("accessControlAdmin")}
              </span>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("rolePermission")}</label>
                  <Select2Field theme="light" searchable={false} value={creator.role === "admin" ? "admin" : "creator"} options={roleOptions} onChange={() => undefined} triggerClassName="h-9 rounded-lg px-2 py-1.5 text-xs font-semibold" />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("castingStatus")}</label>
                  <Select2Field theme="light" searchable={false} value={creator.status} options={statusOptions} onChange={async (status) => { try { await api.updateCreator(creator.id, { status }); load(); } catch (err) { await alertApiError(err); } }} triggerClassName="h-9 rounded-lg px-2 py-1.5 text-xs font-semibold" />
                </div>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setPasswordOpen(true)} className="flex items-center justify-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-bold text-brand-primary hover:bg-purple-100">
                  <KeyRound size={13} /> {tp("changePassword")}
                </button>
                <button type="button" onClick={() => setEditing((value) => !value)} className={cn("flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold", editing ? "bg-slate-900 text-white shadow-xs" : "border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200")}>
                  <UserCheck size={13} /> {editing ? tp("viewPortfolioShort") : tp("editProfileBtn")}
                </button>
              </div>
              {canRemove ? (
                <button type="button" onClick={() => void removeCreatorAccount()} className="mt-2 flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100">
                  <Trash2 size={13} /> {ta("creators.delete")}
                </button>
              ) : null}
              <label className="mt-2 flex cursor-pointer items-start gap-2 rounded-lg border border-indigo-100 bg-indigo-50/60 p-2.5">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
                  checked={Boolean(creator.can_access_all_countries)}
                  onChange={async (event) => {
                    try {
                      await api.updateCreator(creator.id, { can_access_all_countries: event.target.checked });
                      load();
                    } catch (err) {
                      await alertApiError(err);
                    }
                  }}
                />
                <span>
                  <span className="block text-[11px] font-bold text-slate-800">{tp("accessAllCountries")}</span>
                  <span className="mt-0.5 block text-[10px] leading-relaxed text-slate-500">{tp("accessAllCountriesHint")}</span>
                </span>
              </label>
              <label className="mt-2 flex cursor-pointer items-start gap-2 rounded-lg border border-violet-100 bg-violet-50/60 p-2.5">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
                  checked={Boolean(creator.storefront_enabled)}
                  onChange={async (event) => {
                    try {
                      await api.updateCreator(creator.id, { storefront_enabled: event.target.checked });
                      load();
                    } catch (err) {
                      await alertApiError(err);
                    }
                  }}
                />
                <span>
                  <span className="block text-[11px] font-bold text-slate-800">{tp("enableStorefront")}</span>
                  <span className="mt-0.5 block text-[10px] leading-relaxed text-slate-500">{tp("enableStorefrontHint")}</span>
                </span>
              </label>
              {storefrontUrl ? (
                <div className="mt-2 rounded-lg border border-violet-100 bg-violet-50/60 p-2.5">
                  <span className="block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("storefrontUrl")}</span>
                  <div className="mt-1 flex min-w-0 items-center gap-1.5">
                    <a
                      href={storefrontUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 truncate text-[11px] font-semibold text-violet-700 hover:underline"
                    >
                      {storefrontUrl}
                    </a>
                    <button
                      type="button"
                      onClick={() => void copyStorefrontUrl()}
                      title={tp("copyStorefrontUrl")}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-white hover:text-violet-700"
                    >
                      <Copy size={13} />
                      <span className="sr-only">{tp("copyStorefrontUrl")}</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : canEdit ? (
          <div className="flex w-full flex-col gap-2 md:w-auto md:items-end">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 md:rounded-lg md:border md:border-brand-primary/10 md:bg-brand-primary/5 md:px-3 md:py-1.5 md:text-[10px] md:font-bold md:tracking-wider md:text-brand-primary md:uppercase">
              <Smartphone size={13} className="shrink-0 text-brand-primary" />
              <span className="truncate">{tp("loggedInAs", { handle: creator.artistic_name })}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 md:flex">
              <button
                type="button"
                onClick={() => setPasswordOpen(true)}
                className="flex min-w-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 md:py-1.5"
              >
                <KeyRound size={13} className="shrink-0 text-slate-400" />
                <span className="truncate">{tp("changePassword")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (tab === "about") goTab("portfolio");
                  else goTab("about");
                }}
                className="flex min-w-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 md:py-1.5"
              >
                <UserCheck size={13} className="shrink-0 text-slate-400" />
                <span className="truncate">{tab === "about" ? tp("viewPortfolioShort") : tp("editProfileBtn")}</span>
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-3">
        {agencyView ? (
          <div className="flex flex-col gap-6 lg:col-span-1">
            <div className="flex flex-col gap-6 rounded-[16px] border border-[#E2E8F0] bg-white p-6 shadow-sm">
              <h3 className="border-b border-[#F1F5F9] pb-3 text-[14px] font-bold tracking-wider text-[#0F172A] uppercase">{tp("networksSection")}</h3>
              <NetworkMetricsSummary
                metrics={creator.metrics}
                socials={creator.socials}
                pricing={hideCreatorValues ? null : creator.pricing}
                formatNumber={formatNumber}
                formatCurrency={(value) => formatCurrency(value, currencyForProfile(creator.currency, creator.country))}
              />

              <h3 className="border-b border-[#F1F5F9] pt-3 pb-3 text-[14px] font-bold tracking-wider text-[#0F172A] uppercase">{tp("contactInfo")}</h3>
              <div className="flex flex-col gap-3 text-xs leading-relaxed text-[#475569]">
                <div>
                  <span className="block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("emailLabel")}</span>
                  <SensitiveText value={creator.email} kind="email" empty={tp("notInformed")} forceHidden={hideValues} />
                </div>
                <div>
                  <span className="block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("whatsappLabel")}</span>
                  <SensitiveText value={creator.whatsapp} kind="phone" empty={tp("notInformed")} forceHidden={hideValues} />
                </div>
                <div>
                  <span className="block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("cpfCreator", { documents: documentsLabel })}</span>
                  <SensitiveText value={creator.cpf || creator.document} kind="cpf" empty={tp("notInformed")} forceHidden={hideValues} />
                </div>
                <div>
                  <span className="block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("birthDate")}</span>
                  <SensitiveText value={creator.birth_date ? new Date(`${creator.birth_date}T00:00:00`).toLocaleDateString(locale) : null} kind="date" empty={tp("notInformed")} forceHidden={hideValues} />
                </div>
                <div>
                  <span className="block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("shippingTitle")}</span>
                  <SensitiveText
                    multiline
                    value={formatShippingLines(creator.shipping_address, creator.country, locale).join("\n")}
                    preview={maskShippingPreview(creator.shipping_address)}
                    empty={tp("notInformed")}
                    forceHidden={hideValues}
                  />
                  <button type="button" onClick={() => goTab("shipping")} className="mt-2 text-[11px] font-bold text-amber-700 hover:underline">{tp("openShippingPage")}</button>
                </div>
                <div>
                  <span className="block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("bankTitle")}</span>
                  <SensitiveText
                    multiline
                    value={formatBankLines(creator.bank_account, { checking: tp("bankChecking"), savings: tp("bankSavings"), agency: tp("bankAgency"), account: tp("bankAccount") }).join("\n") || creator.pix_key || ""}
                    preview={maskBankPreview(creator.bank_account, creator.pix_key)}
                    empty={tp("notInformed")}
                    forceHidden={hideValues}
                  />
                  <button type="button" onClick={() => goTab("bank")} className="mt-2 text-[11px] font-bold text-emerald-700 hover:underline">{tp("openBankPage")}</button>
                </div>
                <SocialLinks socials={creator.socials} emptyLabel={tp("notInformed")} />
                {(creator.categories ?? []).length > 0 ? (
                  <div>
                    <span className="block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("nicheCategories")}</span>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {creator.categories.map((cat) => (
                        <span key={cat} className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-[#0F172A] uppercase">{(t("auth:categories", { returnObjects: true }) as Record<string, string>)[cat] ?? cat}</span>
                      ))}
                    </div>
                  </div>
                ) : null}
                <div className="mt-1.5 border-t border-[#F1F5F9] pt-2.5">
                  <span className="mb-1.5 block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("affinitiesPrefs")}</span>
                  <div className="flex flex-wrap gap-1">
                    {creator.accepts_exchange ? <span className="rounded-full border border-emerald-100 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">✓ {tp("prefBarter")}</span> : null}
                    {creator.accepts_paid_traffic ? <span className="rounded-full border border-blue-100 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">✓ {tp("prefPaidTraffic")}</span> : null}
                    {creator.accepts_exclusivity ? <span className="rounded-full border border-purple-100 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700">✓ {tp("prefExclusivity")}</span> : null}
                    {(creator.work_affinities ?? []).map((aff) => (
                      <span key={aff} className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700">✓ {aff}</span>
                    ))}
                    {!creator.accepts_exchange && !creator.accepts_paid_traffic && !creator.accepts_exclusivity && !(creator.work_affinities ?? []).length ? (
                      <span className="text-[11px] text-slate-400 italic">{tp("noCommercialPrefs")}</span>
                    ) : null}
                  </div>
                </div>
                <div className="mt-2 border-t border-[#F1F5F9] pt-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex items-center gap-1 text-[9px] font-bold tracking-wide text-[#64748B] uppercase">
                      <Scale size={12} className="text-purple-600" /> {tp("officialTermTitle")}
                    </span>
                    {creator.contract_acceptance ? (
                      <span className="flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-700"><CheckCircle2 size={10} /> {tp("signed")}</span>
                    ) : (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9px] font-bold text-amber-700">{tp("deliveryPending")}</span>
                    )}
                  </div>
                  <div className="flex flex-col gap-2 rounded-xl border border-slate-200/80 bg-slate-50 p-3">
                    <div className="flex items-start justify-between text-xs">
                      <span className="font-medium text-slate-500">{tp("digitalContractLabel")}</span>
                      <span className="font-bold text-slate-800">{tp("contractVersion", { version: CONTRACT_METADATA.version })}</span>
                    </div>
                    {creator.contract_acceptance ? (
                      <div className="flex flex-col gap-1 border-t border-slate-200/60 pt-2 text-[11px] text-slate-500">
                        <div className="flex justify-between"><span>{tp("acceptanceDate")}</span><span className="font-semibold text-slate-700">{creator.contract_acceptance.accepted_at ? new Date(creator.contract_acceptance.accepted_at).toLocaleDateString(locale) : "—"}</span></div>
                        <div className="flex justify-between gap-2"><span>{tp("signedBy")}</span><SensitiveText value={creator.contract_acceptance.full_name} kind="name" className="font-semibold text-slate-700" /></div>
                      </div>
                    ) : null}
                    <button type="button" onClick={() => setContractOpen(true)} className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-purple-700 shadow-xs hover:bg-slate-100">
                      <FileText size={13} /> {creator.contract_acceptance ? tp("viewFullTermAudit") : tp("signOfficialTerm")}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        <div className={cn("flex flex-col gap-8", agencyView ? "lg:col-span-2" : "lg:col-span-3")}>
          {agencyView ? (
            <div className="mb-2 flex max-w-xl overflow-x-auto rounded-xl border border-slate-200/60 bg-slate-100 p-1">
              <button type="button" onClick={() => goTab("portfolio")} className={cn("flex min-w-[110px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border-none px-3 py-2 text-[11px] font-bold tracking-wider whitespace-nowrap uppercase", tab !== "storefront" && tab !== "storefront-metrics" ? "bg-white text-indigo-600 shadow-sm" : "text-[#64748B] hover:text-[#0F172A]")}>
                <User size={14} /> {tp("tabAbout")}
              </button>
              <button type="button" onClick={() => goTab("storefront")} className={cn("flex min-w-[110px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border-none px-3 py-2 text-[11px] font-bold tracking-wider whitespace-nowrap uppercase", tab === "storefront" ? "bg-white text-violet-600 shadow-sm" : "text-[#64748B] hover:text-[#0F172A]")}>
                <Store size={14} /> {tp("tabStorefront")}
              </button>
              <button type="button" onClick={() => goTab("storefront-metrics")} className={cn("flex min-w-[110px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border-none px-3 py-2 text-[11px] font-bold tracking-wider whitespace-nowrap uppercase", tab === "storefront-metrics" ? "bg-white text-violet-600 shadow-sm" : "text-[#64748B] hover:text-[#0F172A]")}>
                <BarChart3 size={14} /> {tp("tabStorefrontMetrics")}
              </button>
            </div>
          ) : null}
          {showCompanyTabs ? (
            <div className="mb-2 flex max-w-xl overflow-x-auto rounded-xl border border-slate-200/60 bg-slate-100 p-1">
              <button type="button" onClick={() => goTab("about")} className={cn("flex min-w-[110px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border-none px-3 py-2 text-[11px] font-bold tracking-wider whitespace-nowrap uppercase", tab === "about" ? "bg-white text-indigo-600 shadow-sm" : "text-[#64748B] hover:text-[#0F172A]")}>
                <Sparkles size={14} /> {tp("mediaKit")}
              </button>
              <button type="button" onClick={() => goTab("portfolio")} className={cn("flex min-w-[110px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border-none px-3 py-2 text-[11px] font-bold tracking-wider whitespace-nowrap uppercase", tab === "portfolio" ? "bg-white text-indigo-600 shadow-sm" : "text-[#64748B] hover:text-[#0F172A]")}>
                <Video size={14} /> {tp("tabPortfolio")}
              </button>
            </div>
          ) : null}
          {showCreatorTabs ? (
            <div className="mb-2 flex w-full overflow-x-auto rounded-xl border border-slate-200/60 bg-slate-100 p-1">
              <button type="button" onClick={() => goTab("dashboard")} className={cn(creatorTabClass, tab === "dashboard" ? "bg-white text-indigo-600 shadow-sm" : "text-[#64748B] hover:text-[#0F172A]")}>
                <Home size={13} className="shrink-0" /> {tp("tabDashboard")}
              </button>
              {hasRecurringWorks ? (
                <button type="button" onClick={() => goTab("recurring")} className={cn(creatorTabClass, tab === "recurring" ? "bg-white text-purple-600 shadow-sm" : "text-[#64748B] hover:text-[#0F172A]")}>
                  <Repeat size={13} className="shrink-0" /> {tp("tabRecurring")}
                </button>
              ) : null}
              <button type="button" onClick={() => goTab("campaigns")} className={cn(creatorTabClass, tab === "campaigns" ? "bg-white text-indigo-600 shadow-sm" : "text-[#64748B] hover:text-[#0F172A]")}>
                <Megaphone size={13} className="shrink-0" /> {tp("tabCampaigns")}
              </button>
              <button type="button" onClick={() => goTab("earnings")} className={cn(creatorTabClass, tab === "earnings" ? "bg-white text-emerald-600 shadow-sm" : "text-[#64748B] hover:text-[#0F172A]")}>
                <Wallet size={13} className="shrink-0" /> {tp("tabEarnings")}
              </button>
              <button type="button" onClick={() => goTab("portfolio")} className={cn(creatorTabClass, tab === "portfolio" ? "bg-white text-indigo-600 shadow-sm" : "text-[#64748B] hover:text-[#0F172A]")}>
                <Video size={13} className="shrink-0" /> {tp("tabPortfolio")}
              </button>
              <button type="button" onClick={() => goTab("storefront")} className={cn(creatorTabClass, tab === "storefront" ? "bg-white text-violet-600 shadow-sm" : "text-[#64748B] hover:text-[#0F172A]")}>
                <Store size={13} className="shrink-0" /> {tp("tabStorefront")}
              </button>
              <button type="button" onClick={() => goTab("storefront-metrics")} className={cn(creatorTabClass, tab === "storefront-metrics" ? "bg-white text-violet-600 shadow-sm" : "text-[#64748B] hover:text-[#0F172A]")}>
                <BarChart3 size={13} className="shrink-0" /> {tp("tabStorefrontMetrics")}
              </button>
              <button type="button" onClick={() => goTab("about")} className={cn(creatorTabClass, tab === "about" ? "bg-white text-indigo-600 shadow-sm" : "text-[#64748B] hover:text-[#0F172A]")}>
                <User size={13} className="shrink-0" /> {tp("tabAbout")}
              </button>
            </div>
          ) : null}
          {canEdit && tab === "shipping" ? (
            <form noValidate onSubmit={saveShipping} className="flex flex-col gap-5">
              <button type="button" onClick={() => goTab(showCreatorTabs ? "about" : "portfolio")} className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-slate-600 hover:text-brand-primary">
                <ArrowLeft size={16} /> {tp("backToProfile")}
              </button>
              <div id="creator-shipping" className="scroll-mt-24 rounded-[16px] border border-[#E2E8F0] bg-white p-5 shadow-sm sm:p-6">
                <div className="mb-5">
                  <h3 className="flex items-center gap-2 text-lg font-bold text-[#0F172A]"><Package size={20} className="text-amber-600" /> {tp("shippingTitle")}</h3>
                  <p className="mt-1 text-[12px] text-[#64748B]">{tp("shippingHint")}</p>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Field label={tp("shippingCountry")}>
                    <CountrySelect
                      theme="light"
                      value={shippingCountry}
                      onChange={(value) => {
                        const zip = formatPostalCode(value, shipping.zip);
                        zipLookupKey.current = "";
                        latestShippingZip.current = zip;
                        setShipping((current) => ({
                          ...current,
                          country: value,
                          state: "",
                          street: "",
                          neighborhood: "",
                          city: "",
                          zip,
                        }));
                      }}
                    />
                  </Field>
                  <Field label={tp("shippingZip")}>
                    <SensitiveInput
                      kind="zip"
                      className={inputClass}
                      value={shipping.zip}
                      inputMode={shippingCountry === "BR" ? "numeric" : "text"}
                      autoComplete="postal-code"
                      onChange={(value) => {
                        const zip = formatPostalCode(shippingCountry, value);
                        latestShippingZip.current = zip;
                        zipLookupKey.current = "";
                        setShipping({ ...shipping, zip });
                        scheduleZipLookup(shippingCountry, zip);
                      }}
                      onBlur={() => {
                        if (zipLookupTimer.current) window.clearTimeout(zipLookupTimer.current);
                        void runZipLookup(shippingCountry, latestShippingZip.current);
                      }}
                    />
                    {lookingUpZip ? <p className="text-[10px] text-slate-500">{tp("shippingLookingUp")}</p> : null}
                  </Field>
                  <Field label={tp("shippingStreet")}>
                    <SensitiveInput kind="line" className={inputClass} value={shipping.street} autoComplete="address-line1" onChange={(value) => setShipping({ ...shipping, street: value })} />
                  </Field>
                  <Field label={tp("shippingNumber")}>
                    <SensitiveInput kind="text" className={inputClass} value={shipping.number} onChange={(value) => setShipping({ ...shipping, number: value })} />
                  </Field>
                  <Field label={tp("shippingComplement")}>
                    <SensitiveInput kind="line" className={inputClass} value={shipping.complement} placeholder={tp("shippingComplementPh")} onChange={(value) => setShipping({ ...shipping, complement: value })} />
                  </Field>
                  <Field label={tp("shippingNeighborhood")}>
                    <SensitiveInput kind="line" className={inputClass} value={shipping.neighborhood} onChange={(value) => setShipping({ ...shipping, neighborhood: value })} />
                  </Field>
                  <Field label={tp("shippingCity")}>
                    <input className={inputClass} value={shipping.city} autoComplete="address-level2" onChange={(e) => setShipping({ ...shipping, city: e.target.value })} />
                  </Field>
                  {hasRegions(shippingCountry) ? (
                    <Field label={tp("shippingState")}>
                      <RegionSelect theme="light" country={shippingCountry} value={shipping.state} onChange={(value) => setShipping({ ...shipping, state: value })} />
                    </Field>
                  ) : null}
                </div>
              </div>

              <div className="flex justify-end">
                <button disabled={savingProfile} className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-primary px-6 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-70">
                  {savingProfile ? <Loader2 size={16} className="animate-spin" /> : null}
                  {savingProfile ? tp("savingProfile") : tp("saveShipping")}
                </button>
              </div>
            </form>
          ) : canEdit && tab === "bank" ? (
            <form noValidate onSubmit={saveBank} className="flex flex-col gap-5">
              <button type="button" onClick={() => goTab(showCreatorTabs ? "about" : "portfolio")} className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-slate-600 hover:text-brand-primary">
                <ArrowLeft size={16} /> {tp("backToProfile")}
              </button>
              <div className="rounded-[16px] border border-[#E2E8F0] bg-white p-5 shadow-sm sm:p-6">
                <div className="mb-5">
                  <h3 className="flex items-center gap-2 text-lg font-bold text-[#0F172A]"><Landmark size={20} className="text-emerald-600" /> {tp("bankTitle")}</h3>
                  <p className="mt-1 text-[12px] text-[#64748B]">{tp("bankHint")}</p>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Field label={tp("bankHolder")}>
                    <SensitiveInput kind="name" className={inputClass} value={bank.holderName} autoComplete="name" onChange={(value) => patchBank({ holderName: value })} />
                  </Field>
                  <Field label={tp("bankName")}>
                    <input className={inputClass} value={bank.bankName} onChange={(e) => patchBank({ bankName: e.target.value })} />
                  </Field>
                  <Field label={tp("bankAgency")}>
                    <SensitiveInput kind="text" className={inputClass} inputMode="numeric" value={bank.agency} onChange={(value) => patchBank({ agency: value.replace(/\D/g, "").slice(0, 6) })} />
                  </Field>
                  <Field label={tp("bankAccount")}>
                    <SensitiveInput kind="text" className={inputClass} value={bank.account} placeholder={tp("bankAccountPh")} onChange={(value) => patchBank({ account: value.replace(/[^\d-]/g, "").slice(0, 20) })} />
                  </Field>
                  <Field label={tp("bankType")}>
                    <Select2Field
                      theme="light"
                      searchable={false}
                      value={bank.accountType}
                      placeholder={tp("bankOptional")}
                      options={[
                        { value: "", label: tp("bankOptional") },
                        ...BANK_ACCOUNT_TYPES.map((value) => ({ value, label: tp(value === "checking" ? "bankChecking" : "bankSavings") })),
                      ]}
                      onChange={(value) => patchBank({ accountType: value })}
                    />
                  </Field>
                  <Field label={tp("pixType")}>
                    <Select2Field
                      theme="light"
                      searchable={false}
                      value={bank.pixType}
                      placeholder={tp("bankOptional")}
                      options={[
                        { value: "", label: tp("bankOptional") },
                        ...PIX_TYPES.map((value) => ({
                          value,
                          label: tp(value === "cpf" ? "pixCpf" : value === "cnpj" ? "pixCnpj" : value === "email" ? "pixEmail" : value === "phone" ? "pixPhone" : "pixRandom"),
                        })),
                      ]}
                      onChange={(value) => patchBank({ pixType: value, pixKey: formatPixKey(value, bank.pixKey) })}
                    />
                  </Field>
                  <Field label={tp("pixKey")} className="md:col-span-2">
                    <SensitiveInput
                      kind={pixMaskKind(bank.pixType)}
                      className={inputClass}
                      value={bank.pixKey}
                      inputMode={bank.pixType === "email" ? "email" : bank.pixType === "random" ? "text" : "numeric"}
                      autoComplete={bank.pixType === "email" ? "email" : "off"}
                      onChange={(value) => patchBank({ pixKey: formatPixKey(bank.pixType, value) })}
                    />
                  </Field>
                </div>
              </div>

              <div className="flex justify-end">
                <button disabled={savingProfile} className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-primary px-6 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-70">
                  {savingProfile ? <Loader2 size={16} className="animate-spin" /> : null}
                  {savingProfile ? tp("savingProfile") : tp("saveBank")}
                </button>
              </div>
            </form>
          ) : (agencyView && editing) || (showCreatorTabs && tab === "about") ? (
            <form noValidate onSubmit={saveProfile} className="flex flex-col gap-5">
              <div className="rounded-[16px] border border-[#E2E8F0] bg-white p-5 shadow-sm sm:p-6">
                <div className="mb-5">
                  <h3 className="flex items-center gap-2 text-lg font-bold text-[#0F172A]"><UserCheck size={20} className="text-brand-primary" /> {tp("professionalDataTitle")}</h3>
                  <p className="mt-1 text-[12px] text-[#64748B]">{tp("professionalDataHint")}</p>
                </div>
                <div className="mb-5">
                  <ProfilePhotoPicker photoUrl={photoUrl} name={artisticName || fullName} onPhotoUrlChange={setPhotoUrl} />
                </div>
                <div className="mb-5">
                  <Field label={tp("nicheCategories")}>
                    <CategoryTagsField values={categories} onChange={setCategories} />
                  </Field>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Field label={tp("fullName")}><input className={inputClass} value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
                  <Field label={tp("artisticName")}>
                    <div className="relative">
                      <span className="absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-bold text-slate-400">@</span>
                      <input className={cn(inputClass, "pl-8 font-semibold")} value={artisticName} onChange={(e) => setArtisticName(e.target.value.replace(/^@+/, ""))} />
                    </div>
                  </Field>
                  <Field label={tp("whatsappContact")}><SensitiveInput kind="phone" className={inputClass} value={whatsapp} onChange={(value) => setWhatsapp(formatWhatsApp(value))} /></Field>
                  <Field label={tp("country")}>
                    <CountrySelect theme="light" value={country} onChange={(value) => {
                      const nextCurrency = defaultCurrencyForCountry(value);
                      setPrices((current) => remaskAllPrices(current, priceCurrency, nextCurrency));
                      setCountry(value);
                      setCurrency(nextCurrency);
                      setState("");
                      setCpf((current) => formatTaxDocument(value, current));
                    }} />
                  </Field>
                  <Field label={tp("currency")}>
                    <CurrencySelect theme="light" value={currency} onChange={(value) => {
                      setPrices((current) => remaskAllPrices(current, priceCurrency, value));
                      setCurrency(value);
                    }} />
                    <p className="text-[10px] text-slate-500">{tp("currencyHint")}</p>
                  </Field>
                  <Field label={tp("stateUf")}>
                    <RegionSelect theme="light" country={country} value={state} onChange={setState} />
                  </Field>
                  <Field label={tp("city")}><input className={inputClass} value={city} onChange={(e) => setCity(e.target.value)} /></Field>
                  <Field label={tp("cpfCreator", { documents: documentsLabel })}><SensitiveInput kind="cpf" className={inputClass} value={cpf} maxLength={taxDocumentMaxLength(country)} onChange={(value) => setCpf(formatTaxDocument(country, value))} /></Field>
                  <Field label={tp("birthDate")}>
                    <SensitiveInput type="date" kind="date" className={inputClass} value={birthDate} max={new Date().toISOString().slice(0, 10)} onChange={setBirthDate} />
                    <p className="text-[10px] text-slate-500">{tp("birthDateHint")}</p>
                  </Field>
                </div>
                <div className="mt-4">
                  <Field label={tp("bioLabel")}>
                    <textarea className="min-h-28 w-full rounded-lg border border-[#E2E8F0] p-3 text-sm outline-none focus:border-brand-primary" value={bio} onChange={(e) => setBio(e.target.value)} />
                  </Field>
                </div>
              </div>

              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h3 className="text-lg font-bold text-[#0F172A]">{tp("networksSection")}</h3>
                    <p className="mt-1 text-[12px] text-[#64748B]">{tp("networksSectionHint")}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void syncAllNetworks()}
                    disabled={syncingNetwork !== null}
                    className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-brand-primary/20 bg-brand-primary/5 px-3 text-xs font-bold text-brand-primary hover:bg-brand-primary/10 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    {syncingNetwork === "all" ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                    {syncingNetwork === "all" ? tp("fetchingNetworkData") : tp("fetchAllNetworkData")}
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  <NetworkCard
                  title={tp("socialInstagram")}
                  icon={Instagram}
                  iconClass="text-pink-500"
                  handle={networks.instagram.handle}
                  onHandle={(value) => patchNetwork("instagram", { handle: formatInstagram(value) })}
                  handleLabel={tp("networkHandle")}
                  handlePlaceholder={tp("socialInstagramPh")}
                  followers={networks.instagram.followers}
                  onFollowers={(value) => patchNetwork("instagram", { followers: formatIntegerMask(value) })}
                  views={networks.instagram.views}
                  onViews={(value) => patchNetwork("instagram", { views: formatIntegerMask(value) })}
                  engagement={networks.instagram.engagement}
                  onEngagement={(value) => patchNetwork("instagram", { engagement: formatPercentInput(value) })}
                  followersLabel={tp("followers")}
                  onFetch={() => void syncNetwork("instagram")}
                  fetching={syncingNetwork === "instagram" || syncingNetwork === "all"}
                  prices={[
                    { label: tp("priceStory"), value: prices.story, onChange: (value) => patchPrice("story", value) },
                    { label: tp("priceReels"), value: prices.reel, onChange: (value) => patchPrice("reel", value) },
                    { label: tp("priceFeedPost"), value: prices.post, onChange: (value) => patchPrice("post", value) },
                  ]}
                  currency={priceCurrency}
                />
                <NetworkCard
                  title={tp("socialTiktok")}
                  icon={Clapperboard}
                  iconClass="text-rose-500"
                  handle={networks.tiktok.handle}
                  onHandle={(value) => patchNetwork("tiktok", { handle: formatTikTok(value) })}
                  handleLabel={tp("networkHandle")}
                  handlePlaceholder={tp("socialTiktokPh")}
                  followers={networks.tiktok.followers}
                  onFollowers={(value) => patchNetwork("tiktok", { followers: formatIntegerMask(value) })}
                  views={networks.tiktok.views}
                  onViews={(value) => patchNetwork("tiktok", { views: formatIntegerMask(value) })}
                  engagement={networks.tiktok.engagement}
                  onEngagement={(value) => patchNetwork("tiktok", { engagement: formatPercentInput(value) })}
                  followersLabel={tp("followers")}
                  onFetch={() => void syncNetwork("tiktok")}
                  fetching={syncingNetwork === "tiktok" || syncingNetwork === "all"}
                  prices={[{ label: tp("priceTiktok"), value: prices.tiktok, onChange: (value) => patchPrice("tiktok", value) }]}
                  currency={priceCurrency}
                />
                <NetworkCard
                  title={tp("socialYoutube")}
                  icon={Youtube}
                  iconClass="text-red-500"
                  handle={networks.youtube.handle}
                  onHandle={(value) => patchNetwork("youtube", { handle: formatYouTube(value) })}
                  handleLabel={tp("networkHandleYoutube")}
                  handlePlaceholder={tp("socialYoutubePh")}
                  followers={networks.youtube.followers}
                  onFollowers={(value) => patchNetwork("youtube", { followers: formatIntegerMask(value) })}
                  views={networks.youtube.views}
                  onViews={(value) => patchNetwork("youtube", { views: formatIntegerMask(value) })}
                  engagement={networks.youtube.engagement}
                  onEngagement={(value) => patchNetwork("youtube", { engagement: formatPercentInput(value) })}
                  followersLabel={tp("subscribers")}
                  onFetch={() => void syncNetwork("youtube")}
                  fetching={syncingNetwork === "youtube" || syncingNetwork === "all"}
                  prices={[{ label: tp("priceYoutube"), value: prices.youtube, onChange: (value) => patchPrice("youtube", value) }]}
                  currency={priceCurrency}
                />
                <NetworkCard
                  title={tp("socialKwai")}
                  icon={Sparkles}
                  iconClass="text-orange-500"
                  handle={networks.kwai.handle}
                  onHandle={(value) => patchNetwork("kwai", { handle: formatKwai(value) })}
                  handleLabel={tp("networkHandle")}
                  handlePlaceholder={tp("socialKwaiPh")}
                  followers={networks.kwai.followers}
                  onFollowers={(value) => patchNetwork("kwai", { followers: formatIntegerMask(value) })}
                  views={networks.kwai.views}
                  onViews={(value) => patchNetwork("kwai", { views: formatIntegerMask(value) })}
                  engagement={networks.kwai.engagement}
                  onEngagement={(value) => patchNetwork("kwai", { engagement: formatPercentInput(value) })}
                  followersLabel={tp("followers")}
                  prices={[{ label: tp("priceKwai"), value: prices.kwai, onChange: (value) => patchPrice("kwai", value) }]}
                  currency={priceCurrency}
                />
                </div>
                <div className={cn("grid grid-cols-1 gap-4 rounded-[16px] border border-[#E2E8F0] bg-white p-5 shadow-sm sm:p-6", hideCreatorValues && "sm:grid-cols-1")}>
                  {hideCreatorValues ? null : <MoneyField label={tp("comboCommercial")} value={prices.combo} onChange={(value) => patchPrice("combo", value)} currency={priceCurrency} />}
                  <div className="flex flex-col justify-end gap-2">
                    <span className="text-[11px] font-bold tracking-wider text-[#64748B] uppercase">{tp("affinitiesPrefs")}</span>
                    <div className="flex flex-wrap gap-2">
                      <Toggle checked={acceptsExchange} onChange={setAcceptsExchange} label={tp("prefBarter")} />
                      <Toggle checked={acceptsPaidTraffic} onChange={setAcceptsPaidTraffic} label={tp("prefPaidTraffic")} />
                      <Toggle checked={acceptsExclusivity} onChange={setAcceptsExclusivity} label={tp("prefExclusivity")} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button type="button" onClick={() => goTab("shipping")} className="flex items-center gap-3 rounded-[16px] border border-amber-200 bg-white p-4 text-left shadow-sm hover:border-amber-300">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600"><Package size={20} /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-[#0F172A]">{tp("shippingTitle")}</span>
                    <span className="mt-0.5 block text-xs text-[#64748B]">{tp("shippingOpenHint")}</span>
                  </span>
                </button>
                <button type="button" onClick={() => goTab("bank")} className="flex items-center gap-3 rounded-[16px] border border-emerald-200 bg-white p-4 text-left shadow-sm hover:border-emerald-300">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><Landmark size={20} /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-[#0F172A]">{tp("bankTitle")}</span>
                    <span className="mt-0.5 block text-xs text-[#64748B]">{tp("bankOpenHint")}</span>
                  </span>
                </button>
              </div>

              <div className="rounded-[16px] border border-[#E2E8F0] bg-white p-5 shadow-sm sm:p-6">
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (agencyView) setEditing(false);
                      else goTab("dashboard");
                    }}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600"
                  >
                    {tc("cancel")}
                  </button>
                  <button disabled={savingProfile} className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-primary px-6 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-70">
                    {savingProfile ? <Loader2 size={16} className="animate-spin" /> : null}
                    {savingProfile ? tp("savingProfile") : tp("saveProfile")}
                  </button>
                </div>
              </div>
            </form>
          ) : showCreatorTabs && tab === "dashboard" ? (
            <div className="flex flex-col gap-8">
              {owedCount > 0 ? (
                <CreatorOwePanel title={tp("youOweTitle", { count: owedCount })} hint={tp("youOweHint")}>
                  <ul className="flex list-none flex-col gap-2 p-0">
                    {owingCampaignDeliveries.map((item) => (
                      <li key={`owe-${item.key}`}>
                        <button
                          type="button"
                          onClick={() => openSubmission(item.row.id, item.demandId, "campaigns")}
                          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-white px-4 py-3 text-left shadow-sm hover:border-rose-400"
                        >
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-black text-slate-900">{item.title}</span>
                              <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-white uppercase">{item.state === "contentOverdue" ? tp("contentOverdue") : tp("owingBadge")}</span>
                            </span>
                            <span className="mt-0.5 block truncate text-xs font-medium text-slate-500">
                              {[item.title === item.campaign.name ? "" : item.campaign.name, item.campaign.company?.name, fmtDate(item.row.delivery_date || item.campaign.delivery_date || item.row.post_date)].filter(Boolean).join(" · ")}
                            </span>
                          </span>
                          <span className="shrink-0 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white">{tp("youOweAction")}</span>
                        </button>
                      </li>
                    ))}
                    {owedRecurring.map((work) => (
                      <li key={`owe-recurring-${work.key}`}>
                        <button
                          type="button"
                          onClick={() => openRecurringWork(work.key, "recurring")}
                          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-white px-4 py-3 text-left shadow-sm hover:border-rose-400"
                        >
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-black text-slate-900">{creatorPautaHeading(work.item?.title, work.contract.title)}</span>
                              <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-white uppercase">{tp("owingBadge")}</span>
                            </span>
                            <span className="mt-0.5 block truncate text-xs font-medium text-slate-500">
                              {[work.contract.company?.name, work.contract.title, fmtDate(work.item?.planned_date || work.item?.post_date)].filter(Boolean).join(" · ")}
                            </span>
                          </span>
                          <span className="shrink-0 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white">{tp("youOweAction")}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </CreatorOwePanel>
              ) : null}
              <div className="rounded-[24px] border border-white/5 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 p-8 text-white shadow-xl">
                <span className="w-fit rounded-md bg-white/10 px-2.5 py-1 text-[11px] font-extrabold tracking-widest text-indigo-300 uppercase">{tp("panelTitle")}</span>
                <h2 className="mt-3 text-2xl font-bold">{tp("helloCreator", { name: creator.artistic_name || creator.full_name })}</h2>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-300">{tp("panelHint")}</p>
              </div>

              {isCreatorSelf && creator ? <CreatorProgramMembershipCards programs={memberPrograms} creatorId={creator.id} /> : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <button type="button" onClick={() => goTab("shipping")} className="flex items-center gap-3 rounded-[16px] border border-amber-200 bg-white p-4 text-left shadow-sm hover:border-amber-300">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600"><Package size={20} /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-[#0F172A]">{tp("shippingTitle")}</span>
                    <span className="mt-0.5 block text-xs text-[#64748B]">{tp("shippingOpenHint")}</span>
                  </span>
                </button>
                <button type="button" onClick={() => goTab("bank")} className="flex items-center gap-3 rounded-[16px] border border-emerald-200 bg-white p-4 text-left shadow-sm hover:border-emerald-300">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><Landmark size={20} /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-[#0F172A]">{tp("bankTitle")}</span>
                    <span className="mt-0.5 block text-xs text-[#64748B]">{tp("bankOpenHint")}</span>
                  </span>
                </button>
                <button type="button" onClick={() => goTab("earnings")} className="flex items-center gap-3 rounded-[16px] border border-violet-200 bg-white p-4 text-left shadow-sm hover:border-violet-300">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600"><Wallet size={20} /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-[#0F172A]">{tp("earningsTitle")}</span>
                    <span className="mt-0.5 block text-xs text-[#64748B]">{tp("earningsOpenHint")}</span>
                  </span>
                </button>
              </div>

              <div className="flex flex-col gap-3">
                <h3 className="m-0 text-xs font-extrabold tracking-widest text-[#0F172A] uppercase">{tp("agendaTitle")}</h3>
                <MonthScopeBar
                  variant="creator"
                  selected={demandMonthActive}
                  onChange={setDemandMonth}
                  history={pastDemandMonths}
                  upcoming={upcomingDemandMonths}
                  locale={locale}
                  thisMonthLabel={tp("thisMonthChip")}
                  upcomingLabel={tp("upcomingMonthsLabel")}
                  emptyUpcomingLabel={tp("noUpcomingDemands")}
                  prevLabel={tp("prevMonth")}
                  nextLabel={tp("nextMonth")}
                  currentCount={currentDemandCount}
                  selectedCount={demandMonthActive === demandCurrentMonth ? currentDemandCount : campaignsForDemandMonth.length + recurringForDemandMonth.length}
                  currentDetail={currentDemandDetail}
                  demandsLabel={(count) => tp(count === 1 ? "monthDemandsOne" : "monthDemands", { count })}
                />
              </div>

              <PendingDeliveriesList items={pendingCampaignList} />

              {loadingCampaigns ? (
                <div className="flex items-center justify-center rounded-[16px] border border-[#E2E8F0] bg-white p-12">
                  <div className="h-8 w-8 animate-spin rounded-full border-t-2 border-b-2 border-brand-primary" />
                </div>
              ) : campaignsForDemandMonth.length === 0 && demandMonthActive > demandCurrentMonth ? null : (
                <div className="flex flex-col gap-4">
                  <h3 className="flex items-center gap-1.5 border-b border-slate-100 pb-2 text-xs font-extrabold tracking-widest text-[#0F172A] uppercase">
                    <Briefcase size={16} className="text-brand-primary" /> {tp("campaignsInMonth", { month: demandMonthLabel, count: campaignsForDemandMonth.length })}
                  </h3>
                  {campaignsForDemandMonth.length === 0 ? (
                    approvedCampaigns.length === 0 && demandMonthActive === demandCurrentMonth ? (
                    <div className="flex flex-col items-center justify-center gap-3 rounded-[16px] border border-dashed border-[#E2E8F0] bg-white p-12 text-center">
                      <div className="rounded-full bg-slate-50 p-3 text-slate-400"><Briefcase size={24} /></div>
                      <h4 className="text-sm font-bold text-slate-800">{tp("noActiveCampaigns")}</h4>
                      <p className="max-w-sm text-xs leading-relaxed text-[#64748B]">{tp("noActiveCampaignsHint")}</p>
                      <Link href="/available-campaigns" className="mt-1 inline-flex items-center gap-2 rounded-xl bg-brand-primary px-4 py-2 text-xs font-bold text-white hover:bg-indigo-600">
                        <Sparkles size={14} /> {tp("browseAvailable")}
                      </Link>
                    </div>
                    ) : (
                      <p className="m-0 rounded-[16px] border border-dashed border-[#E2E8F0] bg-white px-5 py-8 text-center text-sm font-medium text-slate-500">{tp("noCampaignsThisMonth", { month: demandMonthLabel })}</p>
                    )
                  ) : (
                    <ActiveCampaignsTable
                      approvedCampaigns={campaignsForDemandMonth}
                      expandedSubmissionId={expandedSubmissionId}
                      openSubmission={openSubmission}
                      reloadMyCampaigns={reloadMyCampaigns}
                      applicationLabel={applicationLabel}
                      deliveryLabel={deliveryLabel}
                      deliveryBadgeClass={deliveryBadgeClass}
                      applicationBadgeClass={applicationBadgeClass}
                      creatorFeeText={creatorFeeText}
                      fmtDate={fmtDate}
                      tp={tp as (key: string, options?: Record<string, unknown>) => string}
                    />
                  )}
                </div>
              )}

              {showRecurringOnDashboard ? (
              <div className="flex flex-col gap-4 border-t border-slate-100 pt-6">
                <h3 className="flex items-center gap-1.5 border-b border-slate-100 pb-2 text-xs font-extrabold tracking-widest text-[#0F172A] uppercase">
                  <Repeat size={16} className="text-purple-600" /> {tp("recurringInMonth", { month: demandMonthLabel, count: recurringForDemandMonth.length })}
                </h3>
                <PendingDeliveriesList items={pendingRecurringList} />
                <ActiveRecurringWorksTable
                  month={demandMonthActive}
                  creatorId={profile.id}
                  rows={recurringWorkRows}
                  expandedKey={expandedRecurringKey}
                  openRow={openRecurringWork}
                  reloadRecurring={reloadRecurring}
                  deliveryLabel={deliveryLabel}
                  deliveryBadgeClass={deliveryBadgeClass}
                  fmtDate={fmtDate}
                  formatCurrency={formatPay}
                  tp={tp as (key: string, options?: Record<string, unknown>) => string}
                />
              </div>
              ) : null}
            </div>
          ) : showCreatorTabs && tab === "earnings" ? (
            <div className="flex flex-col gap-6">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-600"><Wallet size={20} /></div>
                <div>
                  <h3 className="m-0 text-lg font-bold text-slate-900">{tp("earningsTitle")}</h3>
                  <p className="m-0 text-xs text-slate-500">{tp("earningsHint")}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 font-medium sm:grid-cols-3">
                <div className="flex items-center justify-between rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
                  <div>
                    <span className="text-[10px] font-bold tracking-wider text-[#64748B] uppercase">{tp("monthlyEarnings")}</span>
                    <h3 className="mt-1 text-xl font-bold text-purple-700">{payCreator(monthlyEarnings)}</h3>
                    <p className="mt-1 mb-0 text-[11px] font-medium text-slate-500">{tp("monthlyEarningsHint")}</p>
                  </div>
                  <div className="rounded-xl bg-purple-50 p-3 text-purple-600"><Repeat size={18} /></div>
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
                  <div>
                    <span className="text-[10px] font-bold tracking-wider text-[#64748B] uppercase">{tp("receivedPaid")}</span>
                    <h3 className="mt-1 text-xl font-bold text-emerald-600">{payCreator(totalReceived)}</h3>
                  </div>
                  <div className="rounded-xl bg-emerald-50 p-3 text-emerald-600"><CheckCircle2 size={18} /></div>
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
                  <div>
                    <span className="text-[10px] font-bold tracking-wider text-[#64748B] uppercase">{tp("toReceiveApproved")}</span>
                    <h3 className="mt-1 text-xl font-bold text-brand-primary">{payCreator(totalToReceive)}</h3>
                  </div>
                  <div className="rounded-xl bg-indigo-50 p-3 text-brand-primary"><DollarSign size={18} /></div>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <h3 className="m-0 text-xs font-extrabold tracking-widest text-[#0F172A] uppercase">{tp("earningsStatement")}</h3>
                <div className="flex flex-wrap gap-2">
                  {([
                    ["all", "earningsFilterAll"],
                    ["paid", "earningsFilterPaid"],
                    ["receivable", "earningsFilterReceivable"],
                    ["progress", "earningsFilterProgress"],
                    ["recurring", "earningsFilterRecurring"],
                  ] as const).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setEarningsFilter(value)}
                      className={cn("cursor-pointer rounded-xl px-3 py-1.5 text-xs font-bold", earningsFilter === value ? "bg-slate-900 text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}
                    >
                      {tp(label)}
                    </button>
                  ))}
                </div>
              </div>

              {loadingCampaigns ? (
                <div className="flex items-center justify-center rounded-[16px] border border-[#E2E8F0] bg-white p-12">
                  <div className="h-8 w-8 animate-spin rounded-full border-t-2 border-b-2 border-brand-primary" />
                </div>
              ) : visibleEarnings.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-[16px] border border-dashed border-[#E2E8F0] bg-white p-12 text-center">
                  <div className="rounded-full bg-slate-50 p-3 text-slate-400"><Wallet size={24} /></div>
                  <h4 className="text-sm font-bold text-slate-800">{tp("earningsEmpty")}</h4>
                  {earningsFilter === "all" ? <p className="max-w-sm text-xs leading-relaxed text-[#64748B]">{tp("earningsEmptyAll")}</p> : null}
                </div>
              ) : (
                <div className="overflow-hidden rounded-[16px] border border-[#E2E8F0] bg-white shadow-sm">
                  {visibleEarnings.map((line) => {
                    const meta = [line.company, line.date ? fmtDate(line.date) : ""].filter(Boolean).join(" · ");
                    const statusLabel = line.kind === "paid"
                      ? tp("earningsStatusPaid")
                      : line.kind === "receivable"
                        ? tp("earningsStatusReceivable")
                        : line.kind === "progress"
                          ? tp("earningsStatusProgress")
                          : tp("earningsStatusMonthly");
                    const statusClass = line.kind === "paid"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : line.kind === "receivable"
                        ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                        : line.kind === "progress"
                          ? "border-amber-200 bg-amber-50 text-amber-700"
                          : "border-purple-200 bg-purple-50 text-purple-700";
                    return (
                      <div key={line.id} className="flex items-center justify-between gap-4 border-b border-slate-100 px-4 py-4 last:border-b-0 sm:px-5">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-bold text-slate-900">{line.title}</span>
                            <span className={cn("inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase", statusClass)}>{statusLabel}</span>
                          </div>
                          <p className="mt-1 mb-0 truncate text-xs text-slate-500">
                            {line.kind === "recurring" ? tp("earningsKindRecurring") : tp("earningsKindCampaign")}
                            {meta ? ` · ${meta}` : ""}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-black text-slate-900">{line.amountLabel}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : showCreatorTabs && tab === "recurring" && hasRecurringWorks ? (
            <div className="flex flex-col gap-6">
              <TrainingRequirementBanner />
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-xl bg-purple-50 p-2.5 text-purple-600"><Repeat size={20} /></div>
                  <div>
                    <h3 className="m-0 text-lg font-bold text-slate-900">{tp("recurringInMonth", { month: recurringMonthLabel, count: recurringRowsForTab.length })}</h3>
                    <p className="m-0 text-xs text-slate-500">{tp("recurringWorksHint")}</p>
                  </div>
                </div>
              </div>
              <MonthScopeBar
                variant="creator"
                selected={recurringMonthActive}
                onChange={setDemandMonth}
                history={pastRecurringMonths}
                upcoming={upcomingRecurringMonths}
                locale={locale}
                thisMonthLabel={tp("thisMonthChip")}
                upcomingLabel={tp("upcomingMonthsLabel")}
                emptyUpcomingLabel={tp("noUpcomingDemands")}
                prevLabel={tp("prevMonth")}
                nextLabel={tp("nextMonth")}
                currentCount={currentRecurringCount}
                selectedCount={recurringRowsForTab.length}
                demandsLabel={(count) => tp(count === 1 ? "monthDemandsOne" : "monthDemands", { count })}
              />
              {owedRecurring.length > 0 ? (
                <CreatorOwePanel title={tp("youOweTitle", { count: owedRecurring.length })} hint={tp("youOweHint")}>
                  <ul className="flex list-none flex-col gap-2 p-0">
                    {owedRecurring.map((work) => (
                      <li key={`owe-recurring-tab-${work.key}`}>
                        <button
                          type="button"
                          onClick={() => openRecurringWork(work.key, "recurring")}
                          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-white px-4 py-3 text-left shadow-sm hover:border-rose-400"
                        >
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-black text-slate-900">{creatorPautaHeading(work.item?.title, work.contract.title)}</span>
                              <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-white uppercase">{tp("owingBadge")}</span>
                            </span>
                            <span className="mt-0.5 block truncate text-xs font-medium text-slate-500">
                              {[work.contract.company?.name, work.contract.title, fmtDate(work.item?.planned_date || work.item?.post_date)].filter(Boolean).join(" · ")}
                            </span>
                          </span>
                          <span className="shrink-0 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white">{tp("youOweAction")}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </CreatorOwePanel>
              ) : recurringMonthActive === demandCurrentMonth ? null : (
                <OpenBacklogPanel items={carriedRecurringEntries} />
              )}
              <PendingDeliveriesList items={pendingRecurringList} />
              <ActiveRecurringWorksTable
                month={recurringMonthActive}
                creatorId={profile.id}
                rows={recurringWorkRows}
                expandedKey={expandedRecurringKey}
                openRow={openRecurringWork}
                reloadRecurring={reloadRecurring}
                deliveryLabel={deliveryLabel}
                deliveryBadgeClass={deliveryBadgeClass}
                fmtDate={fmtDate}
                formatCurrency={formatPay}
                tp={tp as (key: string, options?: Record<string, unknown>) => string}
              />
            </div>
          ) : showCreatorTabs && tab === "campaigns" ? (
            <div className="flex flex-col gap-6">
              <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
                <div className="flex items-center gap-3">
                  <div className="rounded-2xl bg-indigo-50 p-2.5 text-brand-primary"><Megaphone size={22} /></div>
                  <div>
                    <h3 className="m-0 text-lg font-bold text-slate-900">{tp("myCampaignsTitle", { count: approvedCampaigns.length })}</h3>
                    <p className="m-0 text-xs text-slate-500">{tp("myCampaignsHint")}</p>
                  </div>
                </div>
                <Link href="/available-campaigns" className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 text-xs font-bold tracking-wider text-white uppercase shadow-sm hover:bg-indigo-600">
                  <Sparkles size={14} /> {tp("browseAvailable")}
                </Link>
              </div>

              {owingCampaignDeliveries.length > 0 ? (
                <CreatorOwePanel title={tp("youOweTitle", { count: owingCampaignDeliveries.length })} hint={tp("youOweHint")}>
                  <ul className="flex list-none flex-col gap-2 p-0">
                    {owingCampaignDeliveries.map((item) => (
                      <li key={`owe-campaign-tab-${item.key}`}>
                        <button
                          type="button"
                          onClick={() => openSubmission(item.row.id, item.demandId, "campaigns")}
                          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-white px-4 py-3 text-left shadow-sm hover:border-rose-400"
                        >
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-black text-slate-900">{item.title}</span>
                              <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-white uppercase">{item.state === "contentOverdue" ? tp("contentOverdue") : tp("owingBadge")}</span>
                            </span>
                            <span className="mt-0.5 block truncate text-xs font-medium text-slate-500">
                              {[item.title === item.campaign.name ? "" : item.campaign.name, item.campaign.company?.name, fmtDate(item.row.delivery_date || item.campaign.delivery_date || item.row.post_date)].filter(Boolean).join(" · ")}
                            </span>
                          </span>
                          <span className="shrink-0 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white">{tp("youOweAction")}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </CreatorOwePanel>
              ) : (
                <OpenBacklogPanel items={carriedCampaignEntries} />
              )}
              <PendingDeliveriesList items={pendingCampaignList} />

              <div className="flex items-center gap-2 overflow-x-auto border-b border-slate-200/80 pb-2">
                <button type="button" onClick={() => setCampaignSubTab("active")} className={cn("inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold", campaignSubTab === "active" ? "bg-slate-900 text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
                  <Briefcase size={14} /> {tp("activeCampaigns", { count: activeCampaignRows.length })}
                </button>
                <button type="button" onClick={() => setCampaignSubTab("finished")} className={cn("inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold", campaignSubTab === "finished" ? "bg-slate-900 text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
                  <Archive size={14} /> {tp("finishedCampaigns", { count: finishedCampaignRows.length })}
                </button>
                <button type="button" onClick={() => setCampaignSubTab("applications")} className={cn("inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold", campaignSubTab === "applications" ? "bg-slate-900 text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
                  <Send size={14} /> {tp("myApplications", { count: listedApplications.length })}
                </button>
              </div>

              {loadingCampaigns ? (
                <div className="flex items-center justify-center rounded-[16px] border border-[#E2E8F0] bg-white p-12">
                  <div className="h-8 w-8 animate-spin rounded-full border-t-2 border-b-2 border-brand-primary" />
                </div>
              ) : campaignSubTab === "active" ? (
                activeCampaignRows.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-3 rounded-[16px] border border-dashed border-[#E2E8F0] bg-white p-12 text-center">
                    <div className="rounded-full bg-slate-50 p-3 text-slate-400"><Briefcase size={24} /></div>
                    <h4 className="text-sm font-bold text-slate-800">{tp("noActiveCampaigns")}</h4>
                    <p className="max-w-sm text-xs leading-relaxed text-[#64748B]">{tp("noActiveCampaignsHint")}</p>
                    <Link href="/available-campaigns" className="mt-1 inline-flex items-center gap-2 rounded-xl bg-brand-primary px-4 py-2 text-xs font-bold text-white hover:bg-indigo-600">
                      <Sparkles size={14} /> {tp("browseAvailable")}
                    </Link>
                  </div>
                ) : (
                  <ActiveCampaignsTable
                    approvedCampaigns={activeCampaignRows}
                    expandedSubmissionId={expandedSubmissionId}
                    openSubmission={openSubmission}
                    reloadMyCampaigns={reloadMyCampaigns}
                    applicationLabel={applicationLabel}
                    deliveryLabel={deliveryLabel}
                    deliveryBadgeClass={deliveryBadgeClass}
                    applicationBadgeClass={applicationBadgeClass}
                    creatorFeeText={creatorFeeText}
                    fmtDate={fmtDate}
                    tp={tp as (key: string, options?: Record<string, unknown>) => string}
                  />
                )
              ) : campaignSubTab === "finished" ? (
                finishedCampaignRows.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-3 rounded-[16px] border border-dashed border-[#E2E8F0] bg-white p-12 text-center">
                    <div className="rounded-full bg-slate-50 p-3 text-slate-400"><Archive size={24} /></div>
                    <h4 className="text-sm font-bold text-slate-800">{tp("noFinishedCampaigns")}</h4>
                    <p className="max-w-sm text-xs leading-relaxed text-[#64748B]">{tp("noFinishedCampaignsHint")}</p>
                  </div>
                ) : (
                  <ActiveCampaignsTable
                    approvedCampaigns={finishedCampaignRows}
                    expandedSubmissionId={expandedSubmissionId}
                    openSubmission={openSubmission}
                    reloadMyCampaigns={reloadMyCampaigns}
                    applicationLabel={applicationLabel}
                    deliveryLabel={deliveryLabel}
                    deliveryBadgeClass={deliveryBadgeClass}
                    applicationBadgeClass={applicationBadgeClass}
                    creatorFeeText={creatorFeeText}
                    fmtDate={fmtDate}
                    tp={tp as (key: string, options?: Record<string, unknown>) => string}
                  />
                )
              ) : listedApplications.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-[16px] border border-dashed border-[#E2E8F0] bg-white p-12 text-center">
                  <div className="rounded-full bg-slate-50 p-3 text-slate-400"><Send size={24} /></div>
                  <h4 className="text-sm font-bold text-slate-800">{tp("noApplications")}</h4>
                  <p className="max-w-sm text-xs leading-relaxed text-[#64748B]">{tp("noApplicationsHint")}</p>
                </div>
              ) : (
                <div className="overflow-hidden rounded-[20px] border border-slate-200 bg-white shadow-sm">
                  <div className="flex flex-col divide-y divide-slate-100 lg:hidden">
                    {listedApplications.map(({ campaign, row }) => (
                      <div key={row.id} className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="m-0 text-sm font-bold break-words text-slate-900">{campaign.name}</p>
                            <p className="mt-0.5 mb-0 text-[11px] text-slate-400">{campaign.company?.name || tp("partnerCompany")}</p>
                          </div>
                          <span className="shrink-0 text-sm font-extrabold text-brand-primary">{creatorFeeText(campaign, row)}</span>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                            <Calendar size={13} className="text-slate-400" />
                            {fmtDate(campaign.end_date)}
                          </span>
                          <span className={cn("inline-flex max-w-full items-center rounded-full border px-2.5 py-1 text-[10px] font-extrabold tracking-wider uppercase", applicationBadgeClass(row.application_status))}>
                            {applicationLabel(row.application_status)}
                          </span>
                        </div>
                        <Link
                          href={`/campaigns/${campaign.id}?tab=briefing`}
                          className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-200 sm:w-auto"
                        >
                          <Eye size={13} className="text-brand-primary" /> {row.application_status === "invited" ? tp("respondInvite") : tp("viewBriefing")}
                        </Link>
                      </div>
                    ))}
                  </div>
                  <div className="hidden lg:block">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[10px] font-extrabold tracking-wider text-slate-500 uppercase">
                          <th className="p-3.5 pl-5">{tp("colCampaignCompany")}</th>
                          <th className="p-3.5">{tp("colCache")}</th>
                          <th className="p-3.5">{tp("colDeadline")}</th>
                          <th className="p-3.5">{tp("colApplicationStatus")}</th>
                          <th className="p-3.5 pr-5 text-right">{tp("colActions")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {listedApplications.map(({ campaign, row }) => (
                          <tr key={row.id} className="transition-colors hover:bg-slate-50/80">
                            <td className="p-3.5 pl-5">
                              <div className="flex flex-col">
                                <span className="text-sm font-bold text-slate-900">{campaign.name}</span>
                                <span className="text-[10px] text-slate-400">{campaign.company?.name || tp("partnerCompany")}</span>
                              </div>
                            </td>
                            <td className="p-3.5">
                              <span className="text-sm font-extrabold text-brand-primary">{creatorFeeText(campaign, row)}</span>
                            </td>
                            <td className="p-3.5 text-slate-700">
                              <div className="flex items-center gap-1 font-semibold">
                                <Calendar size={13} className="text-slate-400" />
                                <span>{fmtDate(campaign.end_date)}</span>
                              </div>
                            </td>
                            <td className="p-3.5">
                              <span className={cn("rounded-full border px-2.5 py-1 text-[10px] font-extrabold tracking-wider uppercase", applicationBadgeClass(row.application_status))}>
                                {applicationLabel(row.application_status)}
                              </span>
                            </td>
                            <td className="p-3.5 pr-5 text-right">
                              <Link
                                href={`/campaigns/${campaign.id}?tab=briefing`}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-200"
                              >
                                <Eye size={13} className="text-brand-primary" /> {row.application_status === "invited" ? tp("respondInvite") : tp("viewBriefing")}
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : showCreatorTabs && tab === "portfolio" ? (
            <CreatorPortfolioPanel creator={creator} canUpload={canUpload} onChanged={load} />
          ) : showCompanyTabs && tab === "about" ? (
            <CreatorMediaKitPanel creator={creator} />
          ) : showCompanyTabs && tab === "portfolio" ? (
            <CreatorPortfolioPanel creator={creator} canUpload={false} onChanged={load} />
          ) : (showCreatorTabs || agencyView) && tab === "storefront" ? (
            <CreatorStorefrontPanel creatorId={creator.id} />
          ) : (showCreatorTabs || agencyView) && tab === "storefront-metrics" ? (
            <StorefrontMetricsPanel creatorId={creator.id} />
          ) : (
            <>
              {!showCreatorTabs && !showCompanyTabs ? <CreatorPortfolioPanel creator={creator} canUpload={canUpload} onChanged={load} /> : null}
            </>
          )}
        </div>
      </div>

      {openCampaignEntry ? (
        <CampaignBriefingModal
          campaign={openCampaignEntry.campaign}
          row={openCampaignEntry.row}
          demandId={submissionDemandId}
          onClose={closeSubmission}
          onSubmitted={() => {
            void reloadMyCampaigns({ silent: true });
          }}
          tp={tp as (key: string, options?: Record<string, unknown>) => string}
        />
      ) : null}
      {openRecurringEntry?.item ? (
        <RecurringBriefingModal
          work={openRecurringEntry}
          onClose={() => setExpandedRecurringKey(null)}
          onSubmitted={() => {
            setExpandedRecurringKey(null);
            void reloadRecurring();
          }}
          tp={tp as (key: string, options?: Record<string, unknown>) => string}
        />
      ) : null}
      {passwordOpen ? <ChangeCreatorPasswordModal creator={creator} onClose={() => setPasswordOpen(false)} /> : null}
      {contractOpen ? (
        <CreatorContractModal
          isOpen
          onClose={() => setContractOpen(false)}
          readOnly={Boolean(creator.contract_acceptance) && !canEdit}
          creatorName={creator.full_name ?? undefined}
          creatorEmail={creator.email ?? user.email ?? undefined}
          creatorDocument={creator.document || creator.cpf || ""}
          creatorCountry={creator.country}
          creator={creator}
          existingAudit={creatorTermAudit(creator, i18n.language)}
          onAccept={async (audit) => {
            try {
              await api.acceptContract(creator.id, { full_name: audit.fullName, email: audit.email, document: audit.document });
              await alertSuccess(tp("termAccepted"));
              setContractOpen(false);
              load();
              window.dispatchEvent(new Event("rocketz:auth-refresh"));
              if (shouldOpenContract) {
                router.replace(creatorProfileHref(tab));
              }
            } catch (err) {
              await alertApiError(err);
            }
          }}
        />
      ) : null}
    </div>
  );
}

const inputClass = "h-11 w-full rounded-lg border border-[#E2E8F0] px-4 text-sm outline-none focus:border-brand-primary";

function deliveryActionLabel(kind: CreatorDeliveryActionKind, revision: boolean, tp: (key: string) => string) {
  if (revision) return tp("viewRequestedAdjustment");
  if (kind === "send_script") return tp("sendScriptForReview");
  if (kind === "send_video") return tp("sendVideoForReview");
  if (kind === "view_published") return tp("viewPublishedPost");
  return tp("sendPublishedLink");
}

function CreatorWorkActions({
  deliveryStatus,
  flow,
  publishedUrl,
  postingProfile,
  awaitingPauta,
  onOpen,
  layout,
  tp,
}: {
  deliveryStatus: ContentDeliveryState;
  flow?: string | null;
  publishedUrl?: string | null;
  postingProfile?: string | null;
  awaitingPauta?: boolean;
  onOpen: () => void;
  layout: "stack" | "inline";
  tp: (key: string) => string;
}) {
  const compact = layout === "inline";
  const rowClass = cn(
    "flex flex-nowrap items-center gap-1.5",
    compact ? "justify-end" : "overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
  );
  const btnBase = cn(
    "inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl text-xs font-bold shadow-sm transition-all",
    compact ? "h-8 px-2.5" : "h-10 px-3",
  );
  if (awaitingPauta) {
    return (
      <div className={rowClass}>
        <span className={cn(btnBase, "border border-orange-200 bg-orange-50 text-orange-800")}>
          <Clock size={13} /> {tp("awaitingDemand")}
        </span>
      </div>
    );
  }
  const action = creatorNextDeliveryAction(deliveryStatus, flow, publishedUrl, postingProfile);
  const brandPosts = postingProfile === "brand";
  const briefingClass = cn(btnBase, "cursor-pointer border border-brand-primary/25 bg-white text-brand-primary hover:bg-indigo-50");
  const actionClass = cn(
    btnBase,
    "cursor-pointer border-none text-white",
    action?.revision
      ? "bg-rose-600 hover:bg-rose-700"
      : action?.kind === "send_link" || action?.kind === "view_published"
        ? "bg-emerald-600 hover:bg-emerald-700"
        : "bg-brand-primary hover:bg-indigo-600",
  );
  const ActionIcon = action?.revision
    ? AlertTriangle
    : action?.kind === "send_script"
      ? FileText
      : action?.kind === "send_video"
        ? Video
        : action?.kind === "view_published"
          ? ExternalLink
          : Link2;

  return (
    <div className={rowClass}>
      <button type="button" onClick={onOpen} className={briefingClass}>
        <Eye size={13} /> {tp("viewBriefing")}
      </button>
      {action?.kind === "view_published" && publishedUrl ? (
        <>
          <a href={safeHttpUrl(publishedUrl)} target="_blank" rel="noreferrer" className={actionClass}>
            <ActionIcon size={13} /> {deliveryActionLabel(action.kind, action.revision, tp)}
          </a>
          {!brandPosts ? (
            <button type="button" onClick={onOpen} className={briefingClass}>
              <Pencil size={13} /> {tp("editPublishedLink")}
            </button>
          ) : null}
        </>
      ) : action ? (
        <button type="button" onClick={onOpen} className={actionClass}>
          <ActionIcon size={13} /> {deliveryActionLabel(action.kind, action.revision, tp)}
        </button>
      ) : null}
    </div>
  );
}

function RecurringBriefingModal({
  work,
  onClose,
  onSubmitted,
  tp,
}: {
  work: RecurringWorkRow;
  onClose: () => void;
  onSubmitted: () => void;
  tp: (key: string, options?: Record<string, unknown>) => string;
}) {
  const { t: tc, i18n } = useTranslation("common");
  const { t: ta } = useTranslation("app");
  const uploadManager = useOptionalUploadManager();
  const item = work.item;
  if (!item) return null;

  const hasBriefing = itemHasPautaBriefing(item);
  const awaitingPauta = itemIsAwaitingPauta(item);
  const lockBackdrop = Boolean(item.pending_upload_id) || uploadManager?.isSubjectUploading("content_planning_item", item.id);
  const formatLabel = contentFormatLabel(item.content_type, ta);

  return (
    <AppModal onClose={onClose} lockBackdrop={lockBackdrop} zIndexClassName="z-[110]" panelClassName="max-w-2xl">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <p className="m-0 text-[10px] font-bold tracking-wider text-slate-400 uppercase">{tp("briefingModalTitle")}</p>
          <h3 className="m-0 mt-1 truncate text-sm font-black text-slate-900">{creatorPautaHeading(item.title, tp("awaitingDemand"))}</h3>
          <p className="m-0 mt-0.5 truncate text-xs font-semibold text-slate-500">
            {[work.contract.company?.name, work.contract.title].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-2">
            <WorkDatePair
              delivery={item.planned_date}
              post={item.post_date}
              fmtDate={(value) => (value ? new Date(`${value}T00:00:00`).toLocaleDateString(i18n.language) : "—")}
              tp={tp}
            />
          </div>
          {formatLabel ? (
            <span className="mt-1.5 inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-slate-600 uppercase">
              {formatLabel}
            </span>
          ) : null}
        </div>
        <button type="button" onClick={onClose} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={tc("close")}>
          <X size={16} />
        </button>
      </div>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-5">
        {hasBriefing ? (
          <PautaBriefingView collapsible item={item} title={tp("creativeBriefing", { name: creatorPautaHeading(item.title, tp("awaitingDemand")) })} />
        ) : (
          <p className="m-0 rounded-2xl border border-dashed border-orange-200 bg-orange-50 px-4 py-3 text-sm font-medium text-orange-800">
            {awaitingPauta ? tp("awaitingDemandHint") : tp("noBriefingYet")}
          </p>
        )}
        {item.pauta_script_file_url ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
            <span className="mb-1 block text-[10px] font-bold tracking-wider text-slate-500 uppercase">{tp("pautaScriptFile")}</span>
            <ScriptDocumentLink url={item.pauta_script_file_url} filename={item.pauta_script_file_name} />
          </div>
        ) : null}
        {awaitingPauta ? null : <CreatorPautaSubmissionPanel key={item.id} item={item} onSubmitted={onSubmitted} />}
      </div>
    </AppModal>
  );
}

function ActiveRecurringWorksTable({
  month,
  rows,
  expandedKey,
  openRow,
  reloadRecurring,
  deliveryLabel,
  deliveryBadgeClass,
  fmtDate,
  formatCurrency,
  tp,
}: {
  month: string;
  creatorId: number;
  rows: RecurringWorkRow[];
  expandedKey: string | null;
  openRow: (key: string) => void;
  reloadRecurring: () => Promise<void>;
  deliveryLabel: (status: string | null | undefined) => string;
  deliveryBadgeClass: (status: string | null | undefined) => string;
  fmtDate: (value?: string | null) => string;
  formatCurrency: (value: number) => string;
  tp: (key: string, options?: Record<string, unknown>) => string;
}) {
  const { t: ta } = useTranslation("app");
  const { i18n } = useTranslation();
  const hideCreatorValues = userHidesCreatorValues(useAuth());
  const locale = intlLocale(normalizeLocale(i18n.language));
  const monthLabel = formatMonthLabel(month, locale);
  const [companyFilter, setCompanyFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const companyOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const work of rows) {
      const name = work.contract.company?.name || tp("partnerCompany");
      const id = companyFilterId(work.contract.company_id ?? work.contract.company?.id, name);
      if (!seen.has(id)) seen.set(id, name);
    }
    return [
      { value: "all", label: tp("filterAllCompanies") },
      ...[...seen.entries()].sort((a, b) => a[1].localeCompare(b[1], undefined, { sensitivity: "base" })).map(([value, label]) => ({ value, label })),
    ];
  }, [rows, tp]);

  const statusOptions = useMemo(() => paceFilterOptions(tp, false), [tp]);

  const sections = useMemo(() => {
    const byContract = new Map<number, RecurringWorkRow[]>();
    for (const work of rows) {
      const list = byContract.get(work.contract.id) ?? [];
      list.push(work);
      byContract.set(work.contract.id, list);
    }

    return [...byContract.values()]
      .map((list) => {
        const sample = list[0];
        const companyName = sample.contract.company?.name || tp("partnerCompany");
        const companyId = companyFilterId(sample.contract.company_id ?? sample.contract.company?.id, companyName);
        if (companyFilter !== "all" && companyId !== companyFilter) return null;
        const monthItems = list.filter((work) => recurringWorkInMonth(work, month, currentYearMonth()));
        if (monthItems.length === 0) return null;
        const monthRows = monthItems
          .filter((work) => statusFilter === "all" || recurringRowPace(work) === statusFilter)
          .sort((a, b) => {
            const rank = (work: RecurringWorkRow) => recurringRowPace(work) === "owing" ? 0 : work.item && planningLeftBehindMonth(work.item) ? 1 : 2;
            return rank(a) - rank(b);
          });
        const pendingRows = monthItems.filter((work) => recurringRowPace(work) !== "done");
        const overdueRows = monthItems.filter((work) => recurringRowPace(work) === "owing");
        return {
          key: `contract-${sample.contract.id}`,
          contract: sample.contract,
          companyName,
          logoUrl: sample.contract.company?.logo_url ?? null,
          fee: sample.fee,
          deliverables: sample.deliverables,
          monthRows,
          pendingRows,
          overdueCount: overdueRows.length,
          monthTotal: monthItems.length,
        };
      })
      .filter((section): section is NonNullable<typeof section> => Boolean(section))
      .sort((a, b) => a.companyName.localeCompare(b.companyName, undefined, { sensitivity: "base" }));
  }, [rows, companyFilter, statusFilter, month, tp]);

  const monthCount = sections.reduce((sum, section) => sum + section.monthRows.length, 0);

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-[20px] border border-dashed border-[#E2E8F0] bg-white p-12 text-center">
        <div className="rounded-full bg-purple-50 p-3 text-purple-600"><Repeat size={24} /></div>
        <h4 className="text-sm font-bold text-slate-800">{tp("noRecurringTitle")}</h4>
        <p className="max-w-sm text-xs leading-relaxed text-[#64748B]">{tp("noRecurringHint")}</p>
      </div>
    );
  }

  return (
    <>
    <div className="flex flex-col gap-4">
      <div className="rounded-[20px] border border-purple-200/90 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2">
            <Repeat size={16} className="shrink-0 text-purple-600" />
            <span className="truncate text-xs font-bold tracking-wider text-slate-900 uppercase">{tp("recurringWorkTableTitle")}</span>
          </div>
          <span className="w-fit rounded-full border border-purple-200 bg-purple-100 px-3 py-1 text-xs font-extrabold text-purple-700">
            {tp("recurringInProgressBadge", { count: monthCount })}
          </span>
        </div>
        <WorkTableFilters
          company={companyFilter}
          status={statusFilter}
          companyOptions={companyOptions}
          statusOptions={statusOptions}
          onCompany={setCompanyFilter}
          onStatus={setStatusFilter}
          tp={tp}
        />
      </div>
      {sections.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-[#E2E8F0] bg-white p-10 text-center text-sm font-medium text-slate-500">
          {companyFilter !== "all" || statusFilter !== "all" ? tp("noFilterResults") : tp("noPendingThisMonth")}
        </div>
      ) : (
        sections.map((section) => (
          <article key={section.key} className="overflow-hidden rounded-[20px] border border-purple-200/90 bg-white shadow-sm">
            <RecurringCompanyHeader
              name={section.companyName}
              projectTitle={section.contract.title}
              logoUrl={section.logoUrl}
              feeLabel={hideCreatorValues ? HIDDEN_CREATOR_VALUE : section.fee != null ? formatCurrency(Number(section.fee) || 0) : "—"}
              quotaItems={quotaEntries(section.deliverables)}
              pendingCount={section.pendingRows.length}
              overdueCount={section.overdueCount}
              quotaCount={section.monthTotal}
              tp={tp}
              ta={ta}
            />
            <div className="border-t border-purple-100 bg-slate-50 px-4 py-2 sm:px-5">
              <p className="m-0 text-[11px] font-extrabold tracking-wider text-slate-600 uppercase">{tp("pendingThisMonth", { month: monthLabel })}</p>
            </div>
            {section.monthRows.length === 0 ? (
              <p className="m-0 px-5 py-8 text-center text-sm font-medium text-slate-500">{tp("noPendingThisMonth")}</p>
            ) : (
              <>
      <div className="flex flex-col lg:hidden">
            <div className="divide-y divide-slate-100">
        {section.monthRows.map((work) => {
          const { contract, item, deliveryStatus, key } = work;
          const isOpen = expandedKey === key;
          const awaitingPauta = !item || itemIsAwaitingPauta(item);
          const deliveryTitle = creatorPautaHeading(item?.title, tp("awaitingDemand"));
          const formatLabel = contentFormatLabel(item?.content_type, ta);
          const owing = recurringRowPace(work) === "owing";

          return (
            <div key={key} data-demand-id={item?.id ?? undefined} className={cn("p-4", owing ? "bg-rose-50" : isOpen && "bg-purple-50/40")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <RecurringDeliveryName title={deliveryTitle} formatLabel={formatLabel} />
                  {owing ? <span className="mt-1 inline-flex rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-white uppercase">{tp("owingBadge")}</span> : <CarriedMonthBadge month={item ? planningLeftBehindMonth(item) : null} />}
                </div>
              </div>
              <div className="mt-3 flex flex-col gap-2">
                <WorkDatePair
                  delivery={item?.planned_date}
                  post={item?.post_date}
                  deliveryEmpty={item ? "—" : tp("awaitingDemand")}
                  fmtDate={fmtDate}
                  tp={tp}
                />
                <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-extrabold tracking-wider text-emerald-700 uppercase">
                  <CheckCircle2 size={11} />
                  {tp("contractLinked")}
                </span>
                <span className={cn("inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-extrabold tracking-wider uppercase", owing ? "border-rose-600 bg-rose-600 text-white" : awaitingPauta ? "border-orange-200 bg-orange-50 text-orange-800" : deliveryBadgeClass(item ? deliveryStatus : "waiting"))}>
                  <DeliveryStatusIcon state={item && !awaitingPauta ? deliveryStatus : "waiting"} />
                  {owing ? tp("owingBadge") : awaitingPauta ? tp("awaitingDemand") : deliveryLabel(deliveryStatus)}
                </span>
                </div>
              </div>
              {item ? (
                <DeliveryUploadProgress
                  subjectType="content_planning_item"
                  subjectId={item.id}
                  pendingUploadId={item.pending_upload_id}
                  uploadProgress={item.upload_progress}
                  onCancelled={() => void reloadRecurring()}
                />
              ) : null}
              <div className="mt-3">
                {item ? (
                  <CreatorWorkActions
                    layout="stack"
                    deliveryStatus={deliveryStatus}
                    flow={item.approval_flow}
                    publishedUrl={item.published_url}
                    postingProfile={item.posting_profile}
                    awaitingPauta={awaitingPauta}
                    onOpen={() => openRow(key)}
                    tp={tp}
                  />
                ) : (
                  <Link
                    href={`/recurring/${contract.id}`}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-brand-primary/25 bg-white px-3 py-2 text-xs font-bold text-brand-primary shadow-sm transition-all hover:bg-indigo-50 sm:w-auto"
                  >
                    <Eye size={13} /> {tp("openProject")}
                  </Link>
                )}
              </div>
            </div>
          );
        })}
            </div>
      </div>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[720px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-purple-100 bg-purple-50/40 text-[10px] font-extrabold tracking-wider text-slate-500 uppercase">
              <th className="p-3.5 pl-5">{tp("colDemandProject")}</th>
              <th className="p-3.5">{tp("colDeliveryDate")}</th>
              <th className="p-3.5">{tp("colPostDate")}</th>
              <th className="p-3.5">{tp("colDeliveryStatus")}</th>
              <th className="p-3.5 pr-5 text-right whitespace-nowrap">{tp("colActions")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-medium">
            {section.monthRows.map((work) => {
              const { contract, item, deliveryStatus, key } = work;
              const isOpen = expandedKey === key;
              const awaitingPauta = !item || itemIsAwaitingPauta(item);
              const deliveryTitle = creatorPautaHeading(item?.title, tp("awaitingDemand"));
              const formatLabel = contentFormatLabel(item?.content_type, ta);
              const owing = recurringRowPace(work) === "owing";

              return (
                <tr key={key} data-demand-id={item?.id ?? undefined} className={cn("transition-colors", owing ? "bg-rose-50 hover:bg-rose-100/70" : "hover:bg-purple-50/30", isOpen && !owing && "bg-purple-50/50")}>
                  <td className="p-3.5 pl-5">
                    <RecurringDeliveryName title={deliveryTitle} formatLabel={formatLabel} />
                    {owing ? <span className="mt-1 inline-flex rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-white uppercase">{tp("owingBadge")}</span> : <CarriedMonthBadge month={item ? planningLeftBehindMonth(item) : null} />}
                  </td>
                  <td className="p-3.5">
                    <WorkDateCell
                      value={item?.planned_date}
                      empty={item ? "—" : tp("awaitingDemand")}
                      fmtDate={fmtDate}
                      showIcon
                    />
                  </td>
                  <td className="p-3.5">
                    <WorkDateCell value={item?.post_date} fmtDate={fmtDate} />
                  </td>
                  <td className="p-3.5">
                    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-extrabold tracking-wider uppercase", owing ? "border-rose-600 bg-rose-600 text-white" : awaitingPauta ? "border-orange-200 bg-orange-50 text-orange-800" : deliveryBadgeClass(item ? deliveryStatus : "waiting"))}>
                      <DeliveryStatusIcon state={item && !awaitingPauta ? deliveryStatus : "waiting"} />
                      {owing ? tp("owingBadge") : awaitingPauta ? tp("awaitingDemand") : deliveryLabel(deliveryStatus)}
                    </span>
                    {item ? (
                      <DeliveryUploadProgress
                        subjectType="content_planning_item"
                        subjectId={item.id}
                        pendingUploadId={item.pending_upload_id}
                        uploadProgress={item.upload_progress}
                        onCancelled={() => void reloadRecurring()}
                      />
                    ) : null}
                  </td>
                  <td className="p-3.5 pr-5 text-right whitespace-nowrap">
                    {item ? (
                      <CreatorWorkActions
                        layout="inline"
                        deliveryStatus={deliveryStatus}
                        flow={item.approval_flow}
                        publishedUrl={item.published_url}
                        postingProfile={item.posting_profile}
                        awaitingPauta={awaitingPauta}
                        onOpen={() => openRow(key)}
                        tp={tp}
                      />
                    ) : (
                      <Link
                        href={`/recurring/${contract.id}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-brand-primary/25 bg-white px-3 py-1.5 text-xs font-bold text-brand-primary shadow-sm transition-all hover:bg-indigo-50"
                      >
                        <Eye size={13} /> {tp("openProject")}
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
              </>
            )}
          </article>
        ))
      )}
    </div>
    </>
  );
}

type ApprovedCampaignRow = {
  campaign: Campaign;
  row: NonNullable<Campaign["applications"]>[number];
};

function CampaignBriefingModal({
  campaign,
  row,
  demandId = null,
  onClose,
  onSubmitted,
  tp,
}: {
  campaign: Campaign;
  row: NonNullable<Campaign["applications"]>[number];
  demandId?: number | null;
  onClose: () => void;
  onSubmitted: () => void;
  tp: (key: string, options?: Record<string, unknown>) => string;
}) {
  const { t: tc, i18n } = useTranslation("common");
  const { t: ta } = useTranslation("app");
  const uploadManager = useOptionalUploadManager();
  const demand = demandId != null ? row.demands?.find((item) => item.id === demandId) : undefined;
  const heading = demand ? demandHeading(demand, ta) : campaign.name;
  const subtitle = demand ? [campaign.name, campaign.company?.name].filter(Boolean).join(" · ") : campaign.company?.name;
  const lockBackdrop = Boolean(row.pending_upload_id)
    || Boolean(demand?.pending_upload_id)
    || Boolean(row.demands?.some((item) => item.pending_upload_id || uploadManager?.isSubjectUploading("campaign_creator", item.id)))
    || uploadManager?.isSubjectUploading("campaign_creator", demand?.id ?? row.id);

  return (
    <AppModal onClose={onClose} lockBackdrop={lockBackdrop} zIndexClassName="z-[110]" panelClassName="max-w-3xl">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <p className="m-0 text-[10px] font-bold tracking-wider text-slate-400 uppercase">{tp("briefingModalTitle")}</p>
          <h3 className="m-0 mt-1 truncate text-sm font-black text-slate-900">{heading}</h3>
          <p className="m-0 mt-0.5 truncate text-xs font-semibold text-slate-500">{subtitle}</p>
          <div className="mt-2">
            <WorkDatePair
              delivery={row.delivery_date || campaign.delivery_date || campaign.end_date}
              post={row.post_date}
              fmtDate={(value) => (value ? new Date(`${value}T00:00:00`).toLocaleDateString(i18n.language) : "—")}
              tp={tp}
            />
          </div>
        </div>
        <button type="button" onClick={onClose} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={tc("close")}>
          <X size={16} />
        </button>
      </div>
      <div className="min-h-0 overflow-y-auto">
        <CreatorCampaignSubmissionPanel
          key={demand ? `${row.id}-${demand.id}` : row.id}
          campaign={campaign}
          row={row}
          demandId={demand?.id}
          onClose={onClose}
          onSubmitted={onSubmitted}
          showBriefingToggle={false}
        />
      </div>
    </AppModal>
  );
}

function ActiveCampaignsTable({
  approvedCampaigns,
  expandedSubmissionId,
  openSubmission,
  reloadMyCampaigns,
  applicationLabel,
  deliveryLabel,
  deliveryBadgeClass,
  applicationBadgeClass,
  creatorFeeText,
  fmtDate,
  tp,
}: {
  approvedCampaigns: ApprovedCampaignRow[];
  expandedSubmissionId: number | null;
  openSubmission: (rowId: number) => void;
  reloadMyCampaigns: (options?: { silent?: boolean }) => Promise<void>;
  applicationLabel: (status: string | null | undefined) => string;
  deliveryLabel: (status: string | null | undefined) => string;
  deliveryBadgeClass: (status: string | null | undefined) => string;
  applicationBadgeClass: (status: string | null | undefined) => string;
  creatorFeeText: (campaign: Campaign, row: { amount: number | null; payment_status?: string | null }) => string;
  fmtDate: (value?: string | null) => string;
  tp: (key: string, options?: Record<string, unknown>) => string;
}) {
  const [companyFilter, setCompanyFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const rows = useMemo(() => approvedCampaigns.map((item) => ({
    ...item,
    deliveryStatus: campaignCreatorDeliveryState(item.row, item.campaign.approval_flow),
    contentLate: displayedCampaignDeliveryState(item.row, item.campaign.approval_flow, campaignDueDate(item.campaign, item.row)) === "contentOverdue",
    companyId: companyFilterId(item.campaign.company_id ?? item.campaign.company?.id, item.campaign.company?.name),
    companyName: item.campaign.company?.name || tp("partnerCompany"),
    logoUrl: item.campaign.company?.logo_url ?? null,
  })), [approvedCampaigns, tp]);

  const companyOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const item of rows) {
      if (!seen.has(item.companyId)) seen.set(item.companyId, item.companyName);
    }
    return [
      { value: "all", label: tp("filterAllCompanies") },
      ...[...seen.entries()].sort((a, b) => a[1].localeCompare(b[1], undefined, { sensitivity: "base" })).map(([value, label]) => ({ value, label })),
    ];
  }, [rows, tp]);

  const statusOptions = useMemo(() => paceFilterOptions(tp, false), [tp]);

  const filteredRows = useMemo(() => rows.filter((item) => {
    if (companyFilter !== "all" && item.companyId !== companyFilter) return false;
    if (statusFilter !== "all" && campaignRowPace(item.campaign, item.row, item.deliveryStatus) !== statusFilter) return false;
    return true;
  }).sort((a, b) => {
    const rank = (item: (typeof rows)[number]) => campaignRowPace(item.campaign, item.row, item.deliveryStatus) === "owing" ? 0 : campaignLeftBehindMonth(item.campaign, item.row) ? 1 : 2;
    return rank(a) - rank(b);
  }), [rows, companyFilter, statusFilter]);

  const groups = useMemo(() => groupRowsByCompany(filteredRows, (item) => ({
    id: item.campaign.company_id ?? item.campaign.company?.id,
    name: item.companyName,
    logoUrl: item.logoUrl,
  })), [filteredRows]);

  return (
    <>
    <div className="overflow-hidden rounded-[20px] border border-indigo-200/90 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-indigo-100 bg-indigo-50/70 p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2">
            <Briefcase size={16} className="shrink-0 text-brand-primary" />
            <span className="truncate text-xs font-bold tracking-wider text-slate-900 uppercase">{tp("workTableTitle")}</span>
          </div>
          <span className="w-fit rounded-full border border-indigo-200 bg-indigo-100 px-3 py-1 text-xs font-extrabold text-brand-primary">
            {tp("inProgressBadge", { count: filteredRows.length })}
          </span>
        </div>
        <WorkTableFilters
          company={companyFilter}
          status={statusFilter}
          companyOptions={companyOptions}
          statusOptions={statusOptions}
          onCompany={setCompanyFilter}
          onStatus={setStatusFilter}
          tp={tp}
        />
      </div>
      {filteredRows.length === 0 ? (
        <div className="p-10 text-center text-sm font-medium text-slate-500">{tp("noFilterResults")}</div>
      ) : (
        <>
      <div className="flex flex-col lg:hidden">
        {groups.map((group) => (
          <div key={`cm-${group.key}`}>
            <CompanyGroupHeader
              name={group.name}
              count={group.rows.length}
              logoUrl={group.logoUrl}
              countLabel={tp(group.rows.length === 1 ? "companyCampaignCountOne" : "companyCampaignCount", { count: group.rows.length })}
              tone="indigo"
            />
            <div className="divide-y divide-slate-100">
        {group.rows.map(({ campaign, row, deliveryStatus, contentLate }) => {
          const isOpen = expandedSubmissionId === row.id;
          const actions = (
            <CreatorWorkActions
              layout="stack"
              deliveryStatus={deliveryStatus}
              flow={campaign.approval_flow}
              publishedUrl={row.content?.published_link}
              postingProfile={campaign.posting_profile}
              onOpen={() => openSubmission(row.id)}
              tp={tp}
            />
          );
          const owing = campaignRowPace(campaign, row, deliveryStatus) === "owing";
          return (
            <div key={row.id} className={cn("p-4", owing ? "bg-rose-50" : isOpen && "bg-indigo-50/40")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="m-0 text-sm font-bold break-words text-slate-900">{campaign.name}</p>
                  {owing ? <span className="mt-1 inline-flex rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-white uppercase">{contentLate ? tp("contentOverdue") : tp("owingBadge")}</span> : <CarriedMonthBadge month={campaignLeftBehindMonth(campaign, row)} late />}
                </div>
                <span className="shrink-0 text-sm font-extrabold text-brand-primary">{creatorFeeText(campaign, row)}</span>
              </div>
              <div className="mt-3 flex flex-col gap-2">
                <WorkDatePair
                  delivery={row.delivery_date || campaign.delivery_date || campaign.end_date}
                  post={row.post_date}
                  fmtDate={fmtDate}
                  tp={tp}
                />
                <div className="flex flex-wrap items-center gap-2">
                <span className={cn("inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-extrabold tracking-wider uppercase", applicationBadgeClass(row.application_status))}>
                  {row.application_status === "approved" ? <CheckCircle2 size={11} /> : null}
                  {applicationLabel(row.application_status)}
                </span>
                <span className={cn("inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-extrabold tracking-wider uppercase", owing ? "border-rose-600 bg-rose-600 text-white" : deliveryBadgeClass(deliveryStatus))}>
                  <DeliveryStatusIcon state={contentLate ? "contentOverdue" : deliveryStatus} />
                  {contentLate ? tp("contentOverdue") : owing ? tp("owingBadge") : deliveryLabel(deliveryStatus)}
                </span>
                {campaign.is_barter && row.application_status === "approved" ? (
                  <BarterDeliveryBadge status={row.barter_shipment?.status} />
                ) : null}
                </div>
              </div>
              <DeliveryUploadProgress
                subjectType="campaign_creator"
                subjectId={row.id}
                pendingUploadId={row.pending_upload_id}
                uploadProgress={row.upload_progress}
                onCancelled={() => void reloadMyCampaigns({ silent: true })}
              />
              <div className="mt-3">{actions}</div>
            </div>
          );
        })}
            </div>
          </div>
        ))}
      </div>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[860px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-indigo-100 bg-indigo-50/40 text-[10px] font-extrabold tracking-wider text-slate-500 uppercase">
              <th className="p-3.5 pl-5">{tp("colCampaign")}</th>
              <th className="p-3.5">{tp("colCache")}</th>
              <th className="p-3.5">{tp("colDeliveryDate")}</th>
              <th className="p-3.5">{tp("colPostDate")}</th>
              <th className="p-3.5">{tp("colApplicationStatus")}</th>
              <th className="p-3.5">{tp("colDeliveryStatus")}</th>
              <th className="p-3.5 pr-5 text-right">{tp("colActions")}</th>
            </tr>
          </thead>
          <tbody className="font-medium">
            {groups.map((group) => (
              <Fragment key={`cd-${group.key}`}>
                <tr>
                  <td colSpan={7} className="p-0">
                    <CompanyGroupHeader
                      name={group.name}
                      count={group.rows.length}
                      logoUrl={group.logoUrl}
                      countLabel={tp(group.rows.length === 1 ? "companyCampaignCountOne" : "companyCampaignCount", { count: group.rows.length })}
                      tone="indigo"
                    />
                  </td>
                </tr>
            {group.rows.map(({ campaign, row, deliveryStatus, contentLate }) => {
              const isOpen = expandedSubmissionId === row.id;
              const owing = campaignRowPace(campaign, row, deliveryStatus) === "owing";

              return (
                <tr key={row.id} className={cn("transition-colors", owing ? "bg-rose-50 hover:bg-rose-100/70" : "hover:bg-indigo-50/30", isOpen && !owing && "bg-indigo-50/50")}>
                    <td className="p-3.5 pl-5">
                      <span className="text-sm font-bold text-slate-900">{campaign.name}</span>
                      {owing ? <span className="mt-1 inline-flex rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-white uppercase">{contentLate ? tp("contentOverdue") : tp("owingBadge")}</span> : <CarriedMonthBadge month={campaignLeftBehindMonth(campaign, row)} late />}
                    </td>
                    <td className="p-3.5">
                      <span className="text-sm font-extrabold text-brand-primary">{creatorFeeText(campaign, row)}</span>
                    </td>
                    <td className="p-3.5">
                      <WorkDateCell value={row.delivery_date || campaign.delivery_date || campaign.end_date} fmtDate={fmtDate} showIcon />
                    </td>
                    <td className="p-3.5">
                      <WorkDateCell value={row.post_date} fmtDate={fmtDate} />
                    </td>
                    <td className="p-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-extrabold tracking-wider uppercase", applicationBadgeClass(row.application_status))}>
                          {row.application_status === "approved" ? <CheckCircle2 size={11} /> : null}
                          {applicationLabel(row.application_status)}
                        </span>
                        {campaign.is_barter && row.application_status === "approved" ? (
                          <BarterDeliveryBadge status={row.barter_shipment?.status} />
                        ) : null}
                      </div>
                    </td>
                    <td className="p-3.5">
                      <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-extrabold tracking-wider uppercase", owing ? "border-rose-600 bg-rose-600 text-white" : deliveryBadgeClass(deliveryStatus))}>
                        <DeliveryStatusIcon state={contentLate ? "contentOverdue" : deliveryStatus} />
                        {contentLate ? tp("contentOverdue") : owing ? tp("owingBadge") : deliveryLabel(deliveryStatus)}
                      </span>
                      <DeliveryUploadProgress
                        subjectType="campaign_creator"
                        subjectId={row.id}
                        pendingUploadId={row.pending_upload_id}
                        uploadProgress={row.upload_progress}
                        onCancelled={() => void reloadMyCampaigns({ silent: true })}
                      />
                    </td>
                    <td className="p-3.5 pr-5 text-right whitespace-nowrap">
                      <CreatorWorkActions
                        layout="inline"
                        deliveryStatus={deliveryStatus}
                        flow={campaign.approval_flow}
                        publishedUrl={row.content?.published_link}
                        postingProfile={campaign.posting_profile}
                        onOpen={() => openSubmission(row.id)}
                        tp={tp}
                      />
                    </td>
                </tr>
              );
            })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
        </>
      )}
    </div>
    </>
  );
}

function MoneyField({ label, value, onChange, currency }: { label: string; value: string; onChange: (value: string) => void; currency?: string | null }) {
  return (
    <Field label={label}>
      <MoneyInput value={value} onChange={onChange} currency={currency} className={cn(inputClass, "font-semibold")} />
    </Field>
  );
}

function NetworkCard({
  title,
  icon: Icon,
  iconClass,
  handle,
  onHandle,
  handleLabel,
  handlePlaceholder,
  followers,
  onFollowers,
  views,
  onViews,
  engagement,
  onEngagement,
  followersLabel,
  prices,
  currency,
  onFetch,
  fetching,
}: {
  title: string;
  icon: typeof Instagram;
  iconClass: string;
  handle: string;
  onHandle: (value: string) => void;
  handleLabel: string;
  handlePlaceholder: string;
  followers: string;
  onFollowers: (value: string) => void;
  views: string;
  onViews: (value: string) => void;
  engagement: string;
  onEngagement: (value: string) => void;
  followersLabel: string;
  prices: { label: string; value: string; onChange: (value: string) => void }[];
  currency?: string | null;
  onFetch?: () => void;
  fetching?: boolean;
}) {
  const { t: tp } = useTranslation("profile");
  const hideCreatorValues = userHidesCreatorValues(useAuth());
  return (
    <section className="rounded-[16px] border border-[#E2E8F0] bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex items-center gap-2">
        <span className={cn("flex h-8 w-8 items-center justify-center rounded-xl bg-slate-50", iconClass)}>
          <Icon size={16} />
        </span>
        <h4 className="text-sm font-bold text-slate-900">{title}</h4>
      </div>
      <div className="flex flex-col gap-4">
        <div className={cn("flex flex-col gap-2", onFetch ? "sm:flex-row sm:items-end" : "")}>
          <Field label={handleLabel} className="min-w-0 flex-1">
            <input className={inputClass} value={handle} onChange={(event) => onHandle(event.target.value)} placeholder={handlePlaceholder} />
          </Field>
          {onFetch ? (
            <button
              type="button"
              onClick={onFetch}
              disabled={fetching || !handle.trim()}
              className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-4 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {fetching ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              {fetching ? tp("fetchingNetworkData") : tp("fetchNetworkData")}
            </button>
          ) : null}
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">{tp("metricsTitle")}</p>
          {onFetch ? <p className="text-[11px] text-slate-500">{tp("metricsLockedHint")}</p> : null}
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
            <Field label={followersLabel} labelClassName="min-h-[2.5rem] leading-tight">
              <input readOnly={Boolean(onFetch)} tabIndex={onFetch ? -1 : undefined} inputMode="numeric" className={cn(inputClass, onFetch && "cursor-default bg-slate-50 text-slate-700")} value={followers} onChange={(event) => onFollowers(event.target.value)} />
            </Field>
            <Field label={tp("avgViews")} labelClassName="min-h-[2.5rem] leading-tight">
              <input readOnly={Boolean(onFetch)} tabIndex={onFetch ? -1 : undefined} inputMode="numeric" className={cn(inputClass, onFetch && "cursor-default bg-slate-50 text-slate-700")} value={views} onChange={(event) => onViews(event.target.value)} />
            </Field>
            <Field label={tp("engagementPct")} labelClassName="min-h-[2.5rem] leading-tight">
              <input readOnly={Boolean(onFetch)} tabIndex={onFetch ? -1 : undefined} inputMode="decimal" className={cn(inputClass, onFetch && "cursor-default bg-slate-50 text-slate-700")} value={engagement} onChange={(event) => onEngagement(event.target.value)} />
            </Field>
          </div>
        </div>
        {!hideCreatorValues && prices.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">{tp("pricingTitle")}</p>
          <div className={cn("grid gap-3", prices.length > 1 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-2")}>
            {prices.map((price) => (
              <MoneyField key={price.label} label={price.label} value={price.value} onChange={price.onChange} currency={currency} />
            ))}
          </div>
        </div>
        ) : null}
      </div>
    </section>
  );
}

function CreatorMediaKitPanel({ creator }: { creator: Creator }) {
  const { t, i18n } = useTranslation();
  const { t: tp } = useTranslation("profile");
  const { formatCurrency, formatNumber } = usePrivacy();
  const hideCreatorValues = userHidesCreatorValues(useAuth());
  const categoryLabels = t("auth:categories", { returnObjects: true }) as Record<string, string>;
  const categories = creator.categories ?? [];
  const affinities = creator.work_affinities ?? [];
  const hasPrefs = creator.accepts_exchange || creator.accepts_paid_traffic || creator.accepts_exclusivity || affinities.length > 0;
  const location = formatLocation(intlLocale(normalizeLocale(i18n.language)), creator);

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-[16px] border border-[#E2E8F0] bg-white p-5 shadow-sm sm:p-6">
        <h3 className="flex items-center gap-2 text-lg font-bold text-[#0F172A]">
          <Sparkles size={20} className="text-brand-primary" /> {tp("mediaKit")}
        </h3>
        <p className="mt-1 text-[12px] text-[#64748B]">{tp("mediaKitHint")}</p>
        {location ? <p className="mt-3 text-sm font-medium text-slate-600">{location}</p> : null}
        <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{creator.bio?.trim() || tp("emptyBio")}</p>
        {categories.length > 0 ? (
          <div className="mt-4">
            <span className="block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("nicheCategories")}</span>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {categories.map((cat) => (
                <span key={cat} className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-[#0F172A] uppercase">{categoryLabels[cat] ?? cat}</span>
              ))}
            </div>
          </div>
        ) : null}
        <div className="mt-4 border-t border-[#F1F5F9] pt-3">
          <span className="mb-1.5 block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("affinitiesPrefs")}</span>
          <div className="flex flex-wrap gap-1">
            {creator.accepts_exchange ? <span className="rounded-full border border-emerald-100 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">✓ {tp("prefBarter")}</span> : null}
            {creator.accepts_paid_traffic ? <span className="rounded-full border border-blue-100 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">✓ {tp("prefPaidTraffic")}</span> : null}
            {creator.accepts_exclusivity ? <span className="rounded-full border border-purple-100 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700">✓ {tp("prefExclusivity")}</span> : null}
            {affinities.map((aff) => (
              <span key={aff} className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700">✓ {aff}</span>
            ))}
            {!hasPrefs ? <span className="text-[11px] text-slate-400 italic">{tp("noCommercialPrefs")}</span> : null}
          </div>
        </div>
      </div>

      <div className="rounded-[16px] border border-[#E2E8F0] bg-white p-5 shadow-sm sm:p-6">
        <h3 className="border-b border-[#F1F5F9] pb-3 text-[14px] font-bold tracking-wider text-[#0F172A] uppercase">{tp("networksSection")}</h3>
        <div className="mt-4">
          <NetworkMetricsSummary
            metrics={creator.metrics}
            socials={creator.socials}
            pricing={hideCreatorValues ? null : creator.pricing}
            formatNumber={formatNumber}
            formatCurrency={(value) => formatCurrency(value, currencyForProfile(creator.currency, creator.country))}
          />
        </div>
        <div className="mt-4">
          <SocialLinks socials={creator.socials} emptyLabel={tp("notInformed")} />
        </div>
      </div>
    </div>
  );
}

function NetworkMetricsSummary({
  metrics,
  socials,
  pricing,
  formatNumber,
  formatCurrency,
}: {
  metrics?: Record<string, number>;
  socials?: Record<string, string> | null;
  pricing?: Record<string, number> | null;
  formatNumber: (value?: number | null) => string;
  formatCurrency: (value: number) => string;
}) {
  const { t: tp } = useTranslation("profile");
  const rows = [
    {
      key: "instagram" as const,
      label: tp("socialInstagram"),
      icon: Instagram,
      className: "text-pink-600",
      followers: metricValue(metrics, ["instagram_followers", "followers"]),
      views: metricValue(metrics, ["instagram_views", "avgViews", "avg_views"]),
      engagement: metrics?.instagram_engagement || metrics?.avgEngagement || metrics?.engagement_rate,
      rates: [
        { label: tp("priceStory"), value: Number(pricing?.story) || 0 },
        { label: tp("priceReels"), value: Number(pricing?.reel) || 0 },
        { label: tp("priceFeedPost"), value: Number(pricing?.post) || 0 },
      ].filter((rate) => rate.value > 0),
    },
    {
      key: "tiktok" as const,
      label: tp("socialTiktok"),
      icon: Clapperboard,
      className: "text-rose-600",
      followers: metricValue(metrics, ["tiktok_followers"]),
      views: metricValue(metrics, ["tiktok_views"]),
      engagement: metrics?.tiktok_engagement,
      rates: [{ label: tp("priceTiktok"), value: Number(pricing?.tiktok) || 0 }].filter((rate) => rate.value > 0),
    },
    {
      key: "youtube" as const,
      label: tp("socialYoutube"),
      icon: Youtube,
      className: "text-red-600",
      followers: metricValue(metrics, ["youtube_followers", "youtube_subscribers"]),
      views: metricValue(metrics, ["youtube_views"]),
      engagement: metrics?.youtube_engagement,
      rates: [{ label: tp("priceYoutube"), value: Number(pricing?.youtube) || 0 }].filter((rate) => rate.value > 0),
    },
    {
      key: "kwai" as const,
      label: tp("socialKwai"),
      icon: Sparkles,
      className: "text-orange-500",
      followers: metricValue(metrics, ["kwai_followers"]),
      views: metricValue(metrics, ["kwai_views"]),
      engagement: metrics?.kwai_engagement,
      rates: [{ label: tp("priceKwai"), value: Number(pricing?.kwai) || 0 }].filter((rate) => rate.value > 0),
    },
  ].filter((row) => row.followers || row.views || row.engagement || row.rates.length || socials?.[row.key]);

  const combo = Number(pricing?.combo) || 0;

  if (!rows.length && !combo) {
    return <p className="text-xs text-slate-400 italic">{tp("noNetworkMetrics")}</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {rows.map((row) => {
        const Icon = row.icon;
        const handle = socials?.[row.key]?.trim() || "";
        const hasMetrics = Boolean(row.followers || row.views || row.engagement);
        return (
          <div key={row.key} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5 text-[12px] font-bold text-slate-800">
                <Icon size={14} className={cn("shrink-0", row.className)} />
                <span>{row.label}</span>
              </div>
              {handle ? <span className="truncate text-[11px] font-semibold text-slate-500">{handle.startsWith("@") ? handle : `@${handle}`}</span> : null}
            </div>
            {hasMetrics ? (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-[9px] font-bold tracking-wider text-slate-400 uppercase">{row.key === "youtube" ? tp("subscribers") : tp("followers")}</p>
                  <p className="text-[12px] font-extrabold text-slate-800">{formatNumber(row.followers)}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold tracking-wider text-slate-400 uppercase">{tp("avgViews")}</p>
                  <p className="text-[12px] font-extrabold text-slate-800">{formatNumber(row.views)}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold tracking-wider text-slate-400 uppercase">{tp("engagement")}</p>
                  <p className="text-[12px] font-extrabold text-brand-primary">{row.engagement ? `${row.engagement}%` : "—"}</p>
                </div>
              </div>
            ) : null}
            {row.rates.length ? (
              <div className={cn("flex flex-col gap-1.5", hasMetrics ? "mt-2.5 border-t border-slate-200/80 pt-2.5" : "")}>
                {row.rates.map((rate) => (
                  <div key={rate.label} className="flex items-center justify-between gap-2">
                    <span className="text-[12px] text-slate-500">{rate.label}</span>
                    <span className="text-[13px] font-semibold text-slate-800">{formatCurrency(rate.value)}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
      {combo > 0 ? (
        <div className="flex items-center justify-between border-t border-[#F1F5F9] pt-3">
          <span className="text-[13px] font-bold text-brand-primary">{tp("comboCommercial")}</span>
          <span className="text-[18px] font-bold text-brand-primary">{formatCurrency(combo)}</span>
        </div>
      ) : null}
    </div>
  );
}

function socialHref(network: "instagram" | "tiktok" | "youtube" | "kwai", handle: string) {
  const raw = handle.trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  const id = raw.replace(/^@+/, "");
  if (!id) return "";
  if (network === "instagram") return `https://instagram.com/${id}`;
  if (network === "tiktok") return `https://www.tiktok.com/@${id}`;
  if (network === "youtube") return `https://youtube.com/@${id}`;
  return `https://www.kwai.com/@${id}`;
}

function SocialLinks({ socials, emptyLabel }: { socials?: Record<string, string> | null; emptyLabel: string }) {
  const { t: tp } = useTranslation("profile");
  const items = [
    { key: "instagram" as const, label: tp("socialInstagram"), icon: Instagram, className: "text-pink-500" },
    { key: "tiktok" as const, label: tp("socialTiktok"), icon: Clapperboard, className: "text-rose-500" },
    { key: "youtube" as const, label: tp("socialYoutube"), icon: Youtube, className: "text-red-500" },
    { key: "kwai" as const, label: tp("socialKwai"), icon: Sparkles, className: "text-orange-500" },
  ].map((item) => ({ ...item, handle: socials?.[item.key]?.trim() || "" })).filter((item) => item.handle);

  if (!items.length) return null;

  return (
    <div>
      <span className="block text-[9px] font-bold tracking-wide text-[#64748B] uppercase">{tp("socialsTitle")}</span>
      <div className="mt-1.5 flex flex-col gap-1.5">
        {items.map((item) => {
          const Icon = item.icon;
          const href = socialHref(item.key, item.handle);
          const text = item.handle.startsWith("@") || /^https?:\/\//i.test(item.handle) ? item.handle : `@${item.handle}`;
          return (
            <a key={item.key} href={safeHttpUrl(href)} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-600 hover:text-brand-primary">
              <Icon size={13} className={item.className} />
              <span className="truncate">{text || emptyLabel}</span>
            </a>
          );
        })}
      </div>
    </div>
  );
}

function Field({ label, children, className, labelClassName }: { label: string; children: ReactNode; className?: string; labelClassName?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label className={cn("text-[11px] font-bold tracking-wider text-[#64748B] uppercase", labelClassName)}>{label}</label>
      {children}
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className={cn("rounded-full border px-3 py-1.5 text-xs font-bold", checked ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-500")}>
      {checked ? "✓ " : ""}{label}
    </button>
  );
}

export function CreatorProfileScreen() {
  return (
    <AuthenticatedShell>
      <Suspense fallback={
        <div className="flex h-96 items-center justify-center">
          <div className="h-12 w-12 animate-spin rounded-full border-t-2 border-b-2 border-brand-primary" />
        </div>
      }>
        <ProfileInner />
      </Suspense>
    </AuthenticatedShell>
  );
}
