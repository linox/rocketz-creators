import i18n from "@/i18n/config";
import type { BrowserAlert } from "@/lib/browser-alerts";
import type { PostalPlace } from "@/lib/shipping-address";
import type { AuthUser } from "@/lib/auth";
import { ApiError, laravelDownload, laravelFetch, laravelUpload, type UploadProgressHandler } from "@/lib/laravel";
import type {
  AppNotification,
  BarterShipmentRow,
  CreatorVideoList,
  CreatorVideo,
  Campaign,
  CampaignCreator,
  ShippingSender,
  Company,
  CreatorGroup,
  LevelProgram,
  CreatorCoupon,
  CreatorCouponCampaignOption,
  CreatorCouponCreator,
  CouponEarningSheet,
  FinancePayment,
  FinancePaymentList,
  CompanyLandingPage,
  CompanyProgram,
  CreatorProgram,
  CreatorProgramInvite,
  CreatorProgramInviteCandidate,
  CreatorProgramLanding,
  CompanyLandingSignup,
  CompanyLandingMetrics,
  CalendarEvent,
  ConversationDetail,
  ConversationRecipients,
  ConversationSummary,
  Creator,
  CreatorStorefront,
  StorefrontCategory,
  StorefrontItem,
  StorefrontOverviewRow,
  DashboardStats,
  MetricsJobStatus,
  PlanningItem,
  PostMetricsSyncProgress,
  PostMetricsSyncResult,
  RecurringContract,
  SocialSyncResult,
} from "@/lib/types";
import type { TrainingDetail, TrainingViewer } from "@/lib/training";

type List<T> = { data: T[] };
type Item<T> = { data: T };
type CreatorWrite = Item<Creator> & { social_sync?: "queued" };

type Queued<T> = T & { status?: MetricsJobStatus; message?: string; progress?: PostMetricsSyncProgress | null };

const QUEUE_POLL_MS = 2000;
const QUEUE_TIMEOUT_MS = 120_000;
const METRICS_SYNC_TIMEOUT_MS = 10 * 60 * 1000;

async function waitForQueuedJob<T extends Queued<object>>(
  started: T,
  poll: () => Promise<T>,
  onTick?: (state: T) => void,
  timeoutMs = QUEUE_TIMEOUT_MS,
): Promise<T> {
  let current = started;
  onTick?.(current);
  const began = Date.now();
  while (current.status === "queued" || current.status === "running") {
    if (Date.now() - began > timeoutMs) {
      throw new ApiError(i18n.t("app:campaignDetail.metricsQueueTimeout"), 408);
    }
    await new Promise((resolve) => setTimeout(resolve, QUEUE_POLL_MS));
    current = await poll();
    onTick?.(current);
  }
  return current;
}

export const api = {
  lookupPostalCode: (country: string, code: string) =>
    laravelFetch<Item<PostalPlace>>(`/postal-codes?${new URLSearchParams({ country, code })}`),
  dashboard: () => laravelFetch<DashboardStats>("/dashboard"),
  calendar: (query = "") => laravelFetch<List<CalendarEvent>>(`/calendar${query}`),
  nav: () => laravelFetch<{ unread: number; pending_applications: number; pending_agency?: number; has_recurring: boolean; message_unread: number }>("/nav"),
  creators: (query = "") => laravelFetch<List<Creator>>(`/creators${query}`),
  creator: (id: number | string) => laravelFetch<Item<Creator>>(`/creators/${id}`),
  createCreator: (body: unknown) => laravelFetch<CreatorWrite>("/creators", { method: "POST", body: JSON.stringify(body) }),
  updateCreator: (id: number, body: unknown) => laravelFetch<CreatorWrite>(`/creators/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  approveCreator: (id: number) => laravelFetch<Item<Creator>>(`/creators/${id}/approve`, { method: "POST" }),
  rejectCreator: (id: number, reason?: string) => laravelFetch<Item<Creator>>(`/creators/${id}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  restoreCreator: (id: number) => laravelFetch<Item<Creator>>(`/creators/${id}/restore`, { method: "POST" }),
  updateCreatorPassword: (id: number, password: string) => laravelFetch<{ message: string }>(`/creators/${id}/password`, { method: "POST", body: JSON.stringify({ password }) }),
  deleteCreator: (id: number) => laravelFetch<{ message: string }>(`/creators/${id}`, { method: "DELETE" }),
  addPortfolio: (id: number, body: unknown) => laravelFetch(`/creators/${id}/portfolio`, { method: "POST", body: JSON.stringify(body) }),
  removePortfolio: (id: number, video: number) => laravelFetch(`/creators/${id}/portfolio/${video}`, { method: "DELETE" }),
  acceptContract: (id: number, body: unknown) => laravelFetch(`/creators/${id}/contract`, { method: "POST", body: JSON.stringify(body) }),
  waitForCreatorSocialSync: async (id: number) => {
    const path = `/creators/${id}/social-sync`;
    const started = await laravelFetch<Item<Creator> & { sync?: Record<string, SocialSyncResult>; status?: MetricsJobStatus; message?: string }>(path);
    return waitForQueuedJob(started, () => laravelFetch(`${path}`));
  },
  refreshCreatorFollowers: async (id: number, force = false) => {
    const started = await laravelFetch<Item<Creator> & { status?: MetricsJobStatus; reason?: "fresh" | "none"; sync?: Record<string, SocialSyncResult>; message?: string }>("/creators/follower-sync", {
      method: "POST",
      body: JSON.stringify({ creator_id: id, force }),
    });
    if (started.status === "skipped" || started.status === "done" || started.status === "idle") return started;
    return waitForQueuedJob(started, () => laravelFetch(`/creators/follower-sync?creator_id=${id}`));
  },
  syncCreatorSocial: async (id: number, body: { network?: "instagram" | "tiktok" | "youtube"; handle?: string; handles?: Partial<Record<"instagram" | "tiktok" | "youtube", string>>; force?: boolean }) => {
    const path = `/creators/${id}/social-sync`;
    const started = await laravelFetch<Item<Creator> & { sync?: Record<string, SocialSyncResult>; status?: MetricsJobStatus }>(path, {
      method: "POST",
      body: JSON.stringify({ force: true, ...body }),
    });
    const query = body.network ? `?network=${encodeURIComponent(body.network)}` : "";
    return waitForQueuedJob(started, () => laravelFetch(`${path}${query}`));
  },

  companies: (query = "") => laravelFetch<List<Company>>(`/companies${query}`),
  company: (id: number | string) => laravelFetch<Item<Company>>(`/companies/${id}`),
  createCompany: (body: unknown) => laravelFetch<Item<Company>>("/companies", { method: "POST", body: JSON.stringify(body) }),
  updateCompany: (id: number, body: unknown) => laravelFetch<Item<Company>>(`/companies/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  approveCompany: (id: number) => laravelFetch<Item<Company>>(`/companies/${id}/approve`, { method: "POST" }),
  rejectCompany: (id: number) => laravelFetch<Item<Company>>(`/companies/${id}/reject`, { method: "POST" }),
  deleteCompany: (id: number) => laravelFetch<{ message: string }>(`/companies/${id}`, { method: "DELETE" }),
  rotateCompanyInviteCode: (id: number) => laravelFetch<Item<Company>>(`/companies/${id}/invite-code`, { method: "POST" }),
  toggleFavorite: (companyId: number, creatorId: number) => laravelFetch<Item<Company>>(`/companies/${companyId}/favorites/${creatorId}`, { method: "POST" }),
  creatorGroups: (query = "") => laravelFetch<List<CreatorGroup> & { program: LevelProgram | null }>(`/creator-groups${query}`),
  updateLevelProgram: (companyId: number, body: LevelProgram) =>
    laravelFetch<{ program: LevelProgram }>(`/companies/${companyId}/level-program`, { method: "PATCH", body: JSON.stringify(body) }),
  creatorPrograms: (query = "") => laravelFetch<List<CreatorProgram>>(`/creator-programs${query}`),
  creatorProgram: (id: number) => laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}`),
  creatorProgramTemplates: () => laravelFetch<List<{ key: string; name: string }>>("/creator-programs/templates"),
  createCreatorProgram: (body: unknown) => laravelFetch<Item<CreatorProgram>>("/creator-programs", { method: "POST", body: JSON.stringify(body) }),
  updateCreatorProgram: (id: number, body: unknown) => laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  publishCreatorProgram: (id: number) => laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/publish`, { method: "POST" }),
  disableCreatorProgram: (id: number) => laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/disable`, { method: "POST" }),
  deleteCreatorProgram: (id: number) => laravelFetch<{ message: string }>(`/creator-programs/${id}`, { method: "DELETE" }),
  createCreatorProgramLevel: (id: number, body: unknown) => laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/levels`, { method: "POST", body: JSON.stringify(body) }),
  updateCreatorProgramLevel: (id: number, levelId: number, body: unknown) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/levels/${levelId}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteCreatorProgramLevel: (id: number, levelId: number) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/levels/${levelId}`, { method: "DELETE" }),
  createCreatorProgramLevelCategory: (id: number, levelId: number, body: unknown) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/levels/${levelId}/categories`, { method: "POST", body: JSON.stringify(body) }),
  updateCreatorProgramLevelCategory: (id: number, levelId: number, categoryId: number, body: unknown) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/levels/${levelId}/categories/${categoryId}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteCreatorProgramLevelCategory: (id: number, levelId: number, categoryId: number) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/levels/${levelId}/categories/${categoryId}`, { method: "DELETE" }),
  createCreatorProgramCriterion: (id: number, body: unknown) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/criteria`, { method: "POST", body: JSON.stringify(body) }),
  updateCreatorProgramCriterion: (id: number, criterionId: number, body: unknown) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/criteria/${criterionId}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteCreatorProgramCriterion: (id: number, criterionId: number) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/criteria/${criterionId}`, { method: "DELETE" }),
  creatorProgramInviteCandidates: (id: number) =>
    laravelFetch<List<CreatorProgramInviteCandidate>>(`/creator-programs/${id}/invite-candidates`),
  addCreatorProgramMember: (id: number, body: unknown) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/members`, { method: "POST", body: JSON.stringify(body) }),
  updateCreatorProgramLanding: (id: number, body: unknown) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/landing`, { method: "PATCH", body: JSON.stringify(body) }),
  publishCreatorProgramLanding: (id: number) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/landing/publish`, { method: "POST" }),
  disableCreatorProgramLanding: (id: number) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/landing/disable`, { method: "POST" }),
  publicCreatorProgramLanding: (slug: string) =>
    laravelFetch<Item<CreatorProgramLanding>>(`/programs/${encodeURIComponent(slug)}/landing`),
  applyCreatorProgramLanding: (slug: string) =>
    laravelFetch<{ data: { id: number; status: string; program_id: number; program_name: string } }>(`/programs/${encodeURIComponent(slug)}/apply`, { method: "POST" }),
  creatorProgramInvites: () => laravelFetch<List<CreatorProgramInvite>>("/creator-program-invites"),
  acceptCreatorProgramInvite: (id: number) => laravelFetch<Item<CreatorProgramInvite>>(`/creator-program-invites/${id}/accept`, { method: "POST" }),
  declineCreatorProgramInvite: (id: number) => laravelFetch<Item<CreatorProgramInvite>>(`/creator-program-invites/${id}/decline`, { method: "POST" }),
  negotiateCreatorProgramInvite: (programId: number, inviteId: number, body: unknown) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${programId}/invites/${inviteId}`, { method: "PATCH", body: JSON.stringify(body) }),
  removeCreatorProgramMember: (id: number, creatorId: number) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/members/${creatorId}`, { method: "DELETE" }),
  saveCreatorProgramMetrics: (id: number, creatorId: number, body: unknown) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/members/${creatorId}/metrics`, { method: "PUT", body: JSON.stringify(body) }),
  publicCreatorProgram: (slug: string) => laravelFetch<Item<CreatorProgram>>(`/programs/${encodeURIComponent(slug)}`),
  submitCreatorProgramContent: (id: number, body: { url: string }) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/contents`, { method: "POST", body: JSON.stringify(body) }),
  syncCreatorProgramHashtags: async (id: number) => {
    const path = `/creator-programs/${id}/hashtag-sync`;
    const started = await laravelFetch<Item<CreatorProgram> & { sync?: { found?: number; scanned?: number; skipped?: number }; status?: MetricsJobStatus; message?: string }>(path, {
      method: "POST",
      body: JSON.stringify({ force: true }),
    });
    return waitForQueuedJob(started, () => laravelFetch(`${path}`), undefined, METRICS_SYNC_TIMEOUT_MS);
  },
  deleteCreatorProgramContent: (id: number, contentId: number) =>
    laravelFetch<Item<CreatorProgram>>(`/creator-programs/${id}/contents/${contentId}`, { method: "DELETE" }),
  applyLevelProgram: (companyId: number) =>
    laravelFetch<List<CreatorGroup> & { program: LevelProgram | null; moved: number }>(`/companies/${companyId}/level-program/apply`, { method: "POST" }),
  createCreatorGroup: (body: unknown) => laravelFetch<Item<CreatorGroup>>("/creator-groups", { method: "POST", body: JSON.stringify(body) }),
  updateCreatorGroup: (id: number, body: unknown) => laravelFetch<Item<CreatorGroup>>(`/creator-groups/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteCreatorGroup: (id: number) => laravelFetch<{ message: string }>(`/creator-groups/${id}`, { method: "DELETE" }),
  attachCreatorGroupMember: (groupId: number, creatorId: number) =>
    laravelFetch<Item<CreatorGroup>>(`/creator-groups/${groupId}/members`, { method: "POST", body: JSON.stringify({ creator_id: creatorId }) }),
  detachCreatorGroupMember: (groupId: number, creatorId: number) =>
    laravelFetch<Item<CreatorGroup>>(`/creator-groups/${groupId}/members/${creatorId}`, { method: "DELETE" }),
  evaluateCreatorGroupMember: (groupId: number, creatorId: number, body: { note?: string | null; scores: { criterion_id: number; score: number }[]; qualities?: { quality_id: number; score: number }[] }) =>
    laravelFetch<Item<CreatorGroup>>(`/creator-groups/${groupId}/members/${creatorId}/evaluation`, { method: "PUT", body: JSON.stringify(body) }),
  coupons: (query = "") => laravelFetch<List<CreatorCoupon>>(`/coupons${query}`),
  downloadCoupons: (query = "") => laravelDownload(`/coupons/export${query}`),
  couponOptions: (companyId: number) =>
    laravelFetch<{ data: { campaigns: CreatorCouponCampaignOption[]; creators: CreatorCouponCreator[] } }>(`/coupons/options?company_id=${companyId}`),
  createCoupon: (body: unknown) => laravelFetch<Item<CreatorCoupon>>("/coupons", { method: "POST", body: JSON.stringify(body) }),
  updateCoupon: (id: number, body: unknown) => laravelFetch<Item<CreatorCoupon>>(`/coupons/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteCoupon: (id: number) => laravelFetch<{ message: string }>(`/coupons/${id}`, { method: "DELETE" }),
  requestCouponChange: (id: number, body: { suggested_code: string; note?: string }) =>
    laravelFetch<Item<CreatorCoupon>>(`/coupons/${id}/change-request`, { method: "POST", body: JSON.stringify(body) }),
  cancelCouponChange: (id: number) => laravelFetch<Item<CreatorCoupon>>(`/coupons/${id}/change-request`, { method: "DELETE" }),
  approveCouponChange: (id: number) => laravelFetch<Item<CreatorCoupon>>(`/coupons/${id}/change-request/approve`, { method: "POST" }),
  rejectCouponChange: (id: number) => laravelFetch<Item<CreatorCoupon>>(`/coupons/${id}/change-request/reject`, { method: "POST" }),
  couponEarnings: (query = "") => laravelFetch<{ data: CouponEarningSheet }>(`/coupon-earnings${query}`),
  saveCouponEarnings: (body: { company_id?: number; month: string; entries: { creator_id: number; amount: number | null }[] }) =>
    laravelFetch<{ message: string; data: CouponEarningSheet }>("/coupon-earnings", { method: "POST", body: JSON.stringify(body) }),
  financePayments: (query = "") => laravelFetch<FinancePaymentList>(`/finance-payments${query}`),
  updateFinanceSettings: (body: {
    company_id?: number;
    invoice_due_day: number;
    payment_due_day: number;
    invoice_data_campaign?: string | null;
    invoice_data_recurring?: string | null;
    invoice_data_coupon?: string | null;
  }) =>
    laravelFetch<{
      message: string;
      data: {
        id: number;
        invoice_due_day: number;
        payment_due_day: number;
        invoice_data_campaign: string | null;
        invoice_data_recurring: string | null;
        invoice_data_coupon: string | null;
      };
    }>("/finance-payments/settings", { method: "PATCH", body: JSON.stringify(body) }),
  updateFinancePayment: (id: number, body: { invoice_due_date: string; payment_due_date: string }) =>
    laravelFetch<{ message: string; data: FinancePayment }>(`/finance-payments/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  submitFinanceInvoice: (id: number, mediaId: number) =>
    laravelFetch<{ message: string; data: FinancePayment }>(`/finance-payments/${id}/invoice`, { method: "POST", body: JSON.stringify({ media_id: mediaId }) }),
  approveFinancePayment: (id: number, paymentDueDate: string, withoutInvoice = false) =>
    laravelFetch<{ message: string; data: FinancePayment }>(`/finance-payments/${id}/approve`, { method: "POST", body: JSON.stringify({ payment_due_date: paymentDueDate, without_invoice: withoutInvoice }) }),
  rejectFinancePayment: (id: number, reason: string) =>
    laravelFetch<{ message: string; data: FinancePayment }>(`/finance-payments/${id}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  payFinancePayment: (id: number) =>
    laravelFetch<{ message: string; data: FinancePayment }>(`/finance-payments/${id}/pay`, { method: "POST" }),
  publicLanding: (slug: string) => laravelFetch<Item<CompanyLandingPage>>(`/landings/${encodeURIComponent(slug)}`),
  publicLandingProgram: (slug: string) => laravelFetch<Item<CompanyProgram>>(`/landings/${encodeURIComponent(slug)}/program`),
  trackLandingEvent: (slug: string, event: "view" | "cta_click" | "signup_started") =>
    laravelFetch<{ ok: boolean }>(`/landings/${encodeURIComponent(slug)}/events`, { method: "POST", body: JSON.stringify({ event }) }),
  claimLanding: (slug: string) => laravelFetch<Item<CompanyLandingSignup>>(`/landings/${encodeURIComponent(slug)}/claim`, { method: "POST" }),
  publicStorefront: (creatorKey: number | string) =>
    laravelFetch<Item<CreatorStorefront>>(`/storefronts/${encodeURIComponent(String(creatorKey))}`),
  likeStorefrontItem: (creatorKey: number | string, itemId: number) =>
    laravelFetch<{ liked: boolean; likes_count: number }>(`/storefronts/${encodeURIComponent(String(creatorKey))}/items/${itemId}/like`, { method: "POST" }),
  shareStorefrontItem: (creatorKey: number | string, itemId: number) =>
    laravelFetch<{ shares_count: number }>(`/storefronts/${encodeURIComponent(String(creatorKey))}/items/${itemId}/share`, { method: "POST" }),
  trackStorefrontEvent: (creatorKey: number | string, body: { event: "view" | "click"; item_id?: number }) =>
    laravelFetch<{ ok: boolean; counted: boolean }>(`/storefronts/${encodeURIComponent(String(creatorKey))}/events`, { method: "POST", body: JSON.stringify(body) }),
  creatorStorefront: (creatorId: number) => laravelFetch<Item<CreatorStorefront>>(`/creators/${creatorId}/storefront`),
  updateCreatorStorefront: (creatorId: number, body: unknown) =>
    laravelFetch<Item<CreatorStorefront>>(`/creators/${creatorId}/storefront`, { method: "PATCH", body: JSON.stringify(body) }),
  createStorefrontCategory: (creatorId: number, name: string) =>
    laravelFetch<Item<StorefrontCategory>>(`/creators/${creatorId}/storefront/categories`, { method: "POST", body: JSON.stringify({ name }) }),
  updateStorefrontCategory: (creatorId: number, categoryId: number, body: unknown) =>
    laravelFetch<Item<StorefrontCategory>>(`/creators/${creatorId}/storefront/categories/${categoryId}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteStorefrontCategory: (creatorId: number, categoryId: number) =>
    laravelFetch<{ ok: boolean }>(`/creators/${creatorId}/storefront/categories/${categoryId}`, { method: "DELETE" }),
  createStorefrontItem: (creatorId: number, body: unknown) =>
    laravelFetch<Item<StorefrontItem>>(`/creators/${creatorId}/storefront/items`, { method: "POST", body: JSON.stringify(body) }),
  updateStorefrontItem: (creatorId: number, itemId: number, body: unknown) =>
    laravelFetch<Item<StorefrontItem>>(`/creators/${creatorId}/storefront/items/${itemId}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteStorefrontItem: (creatorId: number, itemId: number) =>
    laravelFetch<{ ok: boolean }>(`/creators/${creatorId}/storefront/items/${itemId}`, { method: "DELETE" }),
  attachCreatorLanding: (creatorId: number, companyLandingPageId: number) =>
    laravelFetch<Item<Creator>>(`/creators/${creatorId}/landing-origins`, {
      method: "POST",
      body: JSON.stringify({ company_landing_page_id: companyLandingPageId }),
    }),
  detachCreatorLanding: (creatorId: number, signupId: number) =>
    laravelFetch<Item<Creator>>(`/creators/${creatorId}/landing-origins/${signupId}`, { method: "DELETE" }),
  companyLandings: (companyId: number) => laravelFetch<List<CompanyLandingPage>>(`/companies/${companyId}/landings`),
  createCompanyLanding: (companyId: number, body: { display_name: string; slug?: string }) =>
    laravelFetch<Item<CompanyLandingPage>>(`/companies/${companyId}/landings`, { method: "POST", body: JSON.stringify(body) }),
  companyLandingPage: (companyId: number, landingId: number) =>
    laravelFetch<Item<CompanyLandingPage>>(`/companies/${companyId}/landings/${landingId}`),
  updateCompanyLandingPage: (companyId: number, landingId: number, body: unknown) =>
    laravelFetch<Item<CompanyLandingPage>>(`/companies/${companyId}/landings/${landingId}`, { method: "PATCH", body: JSON.stringify(body) }),
  publishCompanyLandingPage: (companyId: number, landingId: number) =>
    laravelFetch<Item<CompanyLandingPage>>(`/companies/${companyId}/landings/${landingId}/publish`, { method: "POST" }),
  disableCompanyLandingPage: (companyId: number, landingId: number) =>
    laravelFetch<Item<CompanyLandingPage>>(`/companies/${companyId}/landings/${landingId}/disable`, { method: "POST" }),
  companyLanding: (companyId: number) => laravelFetch<Item<CompanyLandingPage>>(`/companies/${companyId}/landing`),
  updateCompanyLanding: (companyId: number, body: unknown) =>
    laravelFetch<Item<CompanyLandingPage>>(`/companies/${companyId}/landing`, { method: "PATCH", body: JSON.stringify(body) }),
  publishCompanyLanding: (companyId: number) =>
    laravelFetch<Item<CompanyLandingPage>>(`/companies/${companyId}/landing/publish`, { method: "POST" }),
  disableCompanyLanding: (companyId: number) =>
    laravelFetch<Item<CompanyLandingPage>>(`/companies/${companyId}/landing/disable`, { method: "POST" }),
  companyLandingSignups: (companyId: number, query = "") =>
    laravelFetch<List<CompanyLandingSignup> & { metrics?: CompanyLandingMetrics }>(`/companies/${companyId}/landing/signups${query}`),
  updateLandingSignup: (companyId: number, signupId: number, status: string) =>
    laravelFetch<Item<CompanyLandingSignup>>(`/companies/${companyId}/landing/signups/${signupId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  createCompanyUser: (companyId: number, body: unknown) => laravelFetch(`/companies/${companyId}/users`, { method: "POST", body: JSON.stringify(body) }),
  updateCompanyUser: (companyId: number, userId: number, body: unknown) => laravelFetch(`/companies/${companyId}/users/${userId}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteCompanyUser: (companyId: number, userId: number) => laravelFetch(`/companies/${companyId}/users/${userId}`, { method: "DELETE" }),

  campaigns: (query = "") => laravelFetch<List<Campaign>>(`/campaigns${query}`),
  availableCampaigns: () => laravelFetch<List<Campaign>>("/campaigns/available"),
  campaign: (id: number | string) => laravelFetch<Item<Campaign>>(`/campaigns/${id}`),
  createCampaign: (body: unknown) => laravelFetch<Item<Campaign>>("/campaigns", { method: "POST", body: JSON.stringify(body) }),
  updateCampaign: (id: number, body: unknown) => laravelFetch<Item<Campaign>>(`/campaigns/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  shippingSenders: () => laravelFetch<List<ShippingSender>>("/shipping-senders"),
  saveCampaignSender: (id: number, body: unknown) => laravelFetch<Item<Campaign>>(`/campaigns/${id}/shipping-sender`, { method: "PUT", body: JSON.stringify(body) }),
  downloadShippingLabels: (id: number, format: "pdf" | "csv") => laravelDownload(`/campaigns/${id}/shipping-labels?format=${format}`),
  barterShipments: () => laravelFetch<List<BarterShipmentRow>>("/barter-shipments"),
  creatorVideos: () => laravelFetch<CreatorVideoList>("/creator-videos"),
  updateCreatorVideoTags: (id: number, tags: string[]) =>
    laravelFetch<Item<CreatorVideo>>(`/creator-videos/${id}/tags`, { method: "PUT", body: JSON.stringify({ tags }) }),
  addCreatorVideoUsage: (id: number, body: { kind: "posted" | "ad"; url?: string | null; note?: string | null; occurred_at?: string | null }) =>
    laravelFetch<Item<CreatorVideo>>(`/creator-videos/${id}/usages`, { method: "POST", body: JSON.stringify(body) }),
  removeCreatorVideoUsage: (id: number, usageId: number) =>
    laravelFetch<Item<CreatorVideo>>(`/creator-videos/${id}/usages/${usageId}`, { method: "DELETE" }),
  saveBarterShipment: (id: number, body: { method: string; tracking_code?: string; carrier_label?: string; notes?: string }) =>
    laravelFetch<Item<BarterShipmentRow>>(`/campaign-creators/${id}/barter-shipment`, { method: "PUT", body: JSON.stringify(body) }),
  refreshBarterShipment: (id: number) =>
    laravelFetch<Item<BarterShipmentRow>>(`/campaign-creators/${id}/barter-shipment/refresh`, { method: "POST" }),
  createStandaloneBarterShipment: (body: { creator_id: number; description: string; method: string; tracking_code?: string; carrier_label?: string; notes?: string }) =>
    laravelFetch<Item<BarterShipmentRow>>("/barter-shipments", { method: "POST", body: JSON.stringify(body) }),
  saveStandaloneBarterShipment: (id: number, body: { creator_id: number; description: string; method: string; tracking_code?: string; carrier_label?: string; notes?: string }) =>
    laravelFetch<Item<BarterShipmentRow>>(`/barter-shipments/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  refreshStandaloneBarterShipment: (id: number) =>
    laravelFetch<Item<BarterShipmentRow>>(`/barter-shipments/${id}/refresh`, { method: "POST" }),
  approveCampaignAgency: (id: number, body?: { agency_fee_percent?: number }) =>
    laravelFetch<Item<Campaign>>(`/campaigns/${id}/approve-agency`, { method: "POST", body: JSON.stringify(body ?? {}) }),
  deleteCampaign: (id: number) => laravelFetch<{ message: string }>(`/campaigns/${id}`, { method: "DELETE" }),
  applyCampaign: (id: number, body: unknown) => laravelFetch<Item<CampaignCreator>>(`/campaigns/${id}/apply`, { method: "POST", body: JSON.stringify(body) }),
  respondCampaignInvitation: (id: number, body: { decision: "accept" | "decline"; custom_contract_accepted?: boolean }) =>
    laravelFetch<Item<CampaignCreator>>(`/campaigns/${id}/invitation`, { method: "POST", body: JSON.stringify(body) }),
  assignCreator: (id: number, body: unknown) => laravelFetch<Item<CampaignCreator>>(`/campaigns/${id}/assign`, { method: "POST", body: JSON.stringify(body) }),
  updateParticipation: (id: number, body: unknown) => laravelFetch<Item<CampaignCreator>>(`/campaign-creators/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteParticipation: (id: number) => laravelFetch<{ message: string }>(`/campaign-creators/${id}`, { method: "DELETE" }),
  syncCampaignPostMetrics: async (id: number, body?: { campaign_creator_id?: number }) => {
    const path = `/campaigns/${id}/post-metrics-sync`;
    const started = await laravelFetch<Item<Campaign> & { sync?: Record<string, PostMetricsSyncResult>; status?: MetricsJobStatus }>(path, {
      method: "POST",
      body: JSON.stringify({ force: true, ...body }),
    });
    const query = body?.campaign_creator_id ? `?campaign_creator_id=${body.campaign_creator_id}` : "";
    return waitForQueuedJob(started, () => laravelFetch(`${path}${query}`));
  },
  syncRecurringPostMetrics: async (
    id: number,
    body?: { month?: string; content_planning_item_id?: number },
    onTick?: (state: Item<RecurringContract> & { sync?: Record<string, PostMetricsSyncResult>; status?: MetricsJobStatus; progress?: PostMetricsSyncProgress | null; message?: string }) => void,
  ) => {
    const path = `/recurring-contracts/${id}/post-metrics-sync`;
    const started = await laravelFetch<Item<RecurringContract> & { sync?: Record<string, PostMetricsSyncResult>; status?: MetricsJobStatus; progress?: PostMetricsSyncProgress | null; message?: string }>(path, {
      method: "POST",
      body: JSON.stringify({ force: true, ...body }),
    });
    const params = new URLSearchParams();
    if (body?.month) params.set("month", body.month);
    if (body?.content_planning_item_id) params.set("content_planning_item_id", String(body.content_planning_item_id));
    const query = params.toString() ? `?${params.toString()}` : "";
    return waitForQueuedJob(started, () => laravelFetch(`${path}${query}`), onTick, METRICS_SYNC_TIMEOUT_MS);
  },

  recurring: (query = "") => laravelFetch<List<RecurringContract>>(`/recurring-contracts${query}`),
  recurringOne: (id: number | string) => laravelFetch<Item<RecurringContract>>(`/recurring-contracts/${id}`),
  createRecurring: (body: unknown) => laravelFetch<Item<RecurringContract>>("/recurring-contracts", { method: "POST", body: JSON.stringify(body) }),
  updateRecurring: (id: number, body: unknown) => laravelFetch<Item<RecurringContract>>(`/recurring-contracts/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  approveRecurringAgency: (id: number) => laravelFetch<Item<RecurringContract>>(`/recurring-contracts/${id}/approve-agency`, { method: "POST" }),
  addRecurringCreator: (id: number, body: unknown) => laravelFetch(`/recurring-contracts/${id}/creators`, { method: "POST", body: JSON.stringify(body) }),
  generateRecurringMonthDemands: (id: number, body: { creator_id: number; month: string }) =>
    laravelFetch<{ message: string; created: number; data: RecurringContract }>(`/recurring-contracts/${id}/generate-month-demands`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteRecurringCreator: (contractId: number, rowId: number) => laravelFetch<{ message: string }>(`/recurring-contracts/${contractId}/creators/${rowId}`, { method: "DELETE" }),
  addPlanningItem: (id: number, body: unknown) => laravelFetch<Item<PlanningItem>>(`/recurring-contracts/${id}/items`, { method: "POST", body: JSON.stringify(body) }),
  updatePlanningItem: (id: number, body: unknown) => laravelFetch<Item<PlanningItem>>(`/content-planning-items/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deletePlanningItem: (id: number) => laravelFetch<{ message: string }>(`/content-planning-items/${id}`, { method: "DELETE" }),
  deleteRecurring: (id: number) => laravelFetch<{ message: string }>(`/recurring-contracts/${id}`, { method: "DELETE" }),

  browserAlerts: () => laravelFetch<{ data: BrowserAlert[] }>("/browser-alerts"),
  markBrowserAlertSeen: (body: { key?: string; inbox_id?: string }) =>
    laravelFetch<{ ok: boolean }>("/browser-alerts/seen", { method: "POST", body: JSON.stringify(body) }),
  conversations: () => laravelFetch<{ data: ConversationSummary[]; meta: { unread: number } }>("/conversations"),
  conversation: (id: number) => laravelFetch<{ data: ConversationDetail }>(`/conversations/${id}`),
  createConversation: (body: {
    subject: string;
    body: string;
    campaign_id?: number | null;
    recurring_contract_id?: number | null;
    creator_id?: number | null;
  }) =>
    laravelFetch<{ data: ConversationDetail }>("/conversations", { method: "POST", body: JSON.stringify(body) }),
  closeConversation: (id: number, reason: string) =>
    laravelFetch<{ data: ConversationDetail }>(`/conversations/${id}/close`, { method: "POST", body: JSON.stringify({ reason }) }),
  replyConversation: (id: number, body: string) =>
    laravelFetch<{ data: ConversationDetail }>(`/conversations/${id}/messages`, { method: "POST", body: JSON.stringify({ body }) }),
  conversationRecipients: (query = "") => laravelFetch<{ data: ConversationRecipients }>(`/conversations/recipients${query}`),
  notifications: (query = "") => laravelFetch<List<AppNotification>>(`/notifications${query}`),
  markRead: (id: number) => laravelFetch(`/notifications/${id}/read`, { method: "PATCH" }),
  markAllRead: () => laravelFetch("/notifications/read-all", { method: "POST" }),
  deleteNotification: (id: number) => laravelFetch(`/notifications/${id}`, { method: "DELETE" }),

  adminUsers: () => laravelFetch<List<AuthUser>>("/admin-users"),
  createAdmin: (body: unknown) => laravelFetch<Item<AuthUser>>("/admin-users", { method: "POST", body: JSON.stringify(body) }),
  deleteAdmin: (id: number) => laravelFetch(`/admin-users/${id}`, { method: "DELETE" }),
  users: (query = "") => laravelFetch<List<AuthUser>>(`/users${query}`),
  createUser: (body: unknown) => laravelFetch<Item<AuthUser>>("/users", { method: "POST", body: JSON.stringify(body) }),
  updateUser: (id: number, body: unknown) => laravelFetch<Item<AuthUser>>(`/users/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteUser: (id: number) => laravelFetch(`/users/${id}`, { method: "DELETE" }),
  attachUserCompany: (user: { name: string; email: string }, companyId: number, extra?: { can_publish_without_approval?: boolean }) =>
    laravelFetch(`/companies/${companyId}/users`, {
      method: "POST",
      body: JSON.stringify({
        name: user.name,
        email: user.email,
        can_publish_without_approval: extra?.can_publish_without_approval ?? false,
      }),
    }),
  detachUserCompany: (companyId: number, companyUserId: number) =>
    laravelFetch(`/companies/${companyId}/users/${companyUserId}`, { method: "DELETE" }),
  notificationPreferences: () => laravelFetch<{ data: { opportunities: boolean; campaign_updates: boolean; new_demands: boolean; deadline_reminders: boolean; delivery_updates: boolean; promotional: boolean } }>("/notification-preferences"),
  updateNotificationPreferences: (body: unknown) => laravelFetch<{ data: { opportunities: boolean; campaign_updates: boolean; new_demands: boolean; deadline_reminders: boolean; delivery_updates: boolean; promotional: boolean } }>("/notification-preferences", { method: "PATCH", body: JSON.stringify(body) }),
  mailTemplates: () => laravelFetch<{ data: Array<{ id: number; key: string; audience: string; category: string; enabled: boolean; reminder_offsets: number[] | null; required_variables: string[]; variables: string[] }>; sending: { sending_enabled: boolean; env_enabled: boolean; stored_enabled: boolean } }>("/mail/templates"),
  mailTemplate: (id: number) => laravelFetch<{ data: { id: number; key: string; audience: string; category: string; enabled: boolean; reminder_offsets: number[] | null; required_variables: string[]; variables: string[]; current: Record<string, { subject: string; greeting: string; body: string; cta_label: string }> } }>(`/mail/templates/${id}`),
  updateMailTemplate: (id: number, body: unknown) => laravelFetch(`/mail/templates/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  restoreMailTemplate: (id: number, locale: string) => laravelFetch(`/mail/templates/${id}/restore`, { method: "POST", body: JSON.stringify({ locale }) }),
  previewMailTemplate: (id: number) => laravelFetch<{ html: string }>(`/mail/templates/${id}/preview`, { method: "POST" }),
  testMailTemplate: (id: number) => laravelFetch<{ message: string }>(`/mail/templates/${id}/test`, { method: "POST" }),
  mailSettings: () => laravelFetch<{ data: { sending_enabled: boolean; env_enabled: boolean; stored_enabled: boolean } }>("/mail/settings"),
  updateMailSettings: (body: { sending_enabled: boolean }) => laravelFetch<{ data: { sending_enabled: boolean; env_enabled: boolean; stored_enabled: boolean }; message: string }>("/mail/settings", { method: "PATCH", body: JSON.stringify(body) }),
  storefrontSettings: () => laravelFetch<{ data: { min_completed_campaigns: number } }>("/storefront/settings"),
  updateStorefrontSettings: (body: { min_completed_campaigns: number }) =>
    laravelFetch<{ data: { min_completed_campaigns: number }; message: string }>("/storefront/settings", { method: "PATCH", body: JSON.stringify(body) }),
  storefrontOverview: () =>
    laravelFetch<{
      data: StorefrontOverviewRow[];
      meta: { total: number; views: number; clicks: number; likes: number };
    }>("/storefront/overview"),
  mailMessages: (query = "") => laravelFetch<{ data: Array<{ id: number; email: string; template_key: string; subject: string; status: string; attempts: number; failure_reason: string | null; provider_id: string | null; created_at: string; user?: { role?: string } }> }>(`/mail/messages${query}`),
  activityLogs: (query = "") =>
    laravelFetch<{
      data: Array<{
        id: number;
        user_id: number | null;
        actor_email: string | null;
        actor_name: string | null;
        actor_role: string | null;
        category: string;
        action: string;
        method: string | null;
        path: string | null;
        status_code: number | null;
        ip: string | null;
        user_agent: string | null;
        subject_type: string | null;
        subject_id: number | null;
        properties: Record<string, unknown> | null;
        created_at: string;
      }>;
      meta: { today_logins: number; today_failed: number; today_actions: number };
    }>(`/activity-logs${query}`),
  trainings: (query = "") => laravelFetch<List<TrainingDetail>>(`/trainings${query}`),
  training: (id: number | string) => laravelFetch<Item<TrainingDetail>>(`/trainings/${id}`),
  createTraining: (body: unknown) => laravelFetch<Item<TrainingDetail>>("/trainings", { method: "POST", body: JSON.stringify(body) }),
  updateTraining: (id: number, body: unknown) => laravelFetch<Item<TrainingDetail>>(`/trainings/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteTraining: (id: number) => laravelFetch<{ message: string }>(`/trainings/${id}`, { method: "DELETE" }),
  createTrainingModule: (id: number, body: unknown) => laravelFetch<Item<TrainingDetail>>(`/trainings/${id}/modules`, { method: "POST", body: JSON.stringify(body) }),
  deleteTrainingModule: (id: number) => laravelFetch<Item<TrainingDetail>>(`/training-modules/${id}`, { method: "DELETE" }),
  createTrainingLesson: (moduleId: number, body: unknown) => laravelFetch<Item<TrainingDetail>>(`/training-modules/${moduleId}/lessons`, { method: "POST", body: JSON.stringify(body) }),
  updateTrainingLesson: (id: number, body: unknown) => laravelFetch<Item<TrainingDetail>>(`/training-lessons/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteTrainingLesson: (id: number) => laravelFetch<Item<TrainingDetail>>(`/training-lessons/${id}`, { method: "DELETE" }),
  saveTrainingQuestions: (id: number, body: unknown) => laravelFetch<Item<TrainingDetail>>(`/trainings/${id}/questions`, { method: "PUT", body: JSON.stringify(body) }),
  assignTrainingCreators: (id: number, body: unknown) => laravelFetch<Item<TrainingDetail>>(`/trainings/${id}/assignments`, { method: "POST", body: JSON.stringify(body) }),
  removeTrainingAssignment: (id: number, creatorId: number) => laravelFetch<Item<TrainingDetail>>(`/trainings/${id}/assignments/${creatorId}`, { method: "DELETE" }),
  trainingLessonViewers: (id: number) => laravelFetch<List<TrainingViewer>>(`/training-lessons/${id}/viewers`),
  trainingLessonProgress: (id: number, body: { percent?: number; mark_complete?: boolean }) => laravelFetch<Item<TrainingDetail>>(`/training-lessons/${id}/progress`, { method: "POST", body: JSON.stringify(body) }),
  submitTrainingQuiz: (id: number, body: unknown) => laravelFetch<Item<TrainingDetail>>(`/trainings/${id}/quiz`, { method: "POST", body: JSON.stringify(body) }),
  uploadMedia: (file: Blob, filename = "file.bin", onProgress?: UploadProgressHandler, signal?: AbortSignal) => {
    const body = new FormData();
    body.append("file", file, filename);
    return laravelUpload<{ data: { id: number; url: string; filename: string; path: string; size?: number } }>("/media", body, onProgress, signal);
  },
  updateMe: (body: { name?: string; avatar_url?: string | null }) => laravelFetch<{ user: AuthUser }>("/auth/me", { method: "PATCH", body: JSON.stringify(body) }),
  updateChatIdentity: (body: { chat_name: string | null; chat_avatar_url: string | null }) => laravelFetch<{ user: AuthUser }>("/auth/me/chat-identity", { method: "PATCH", body: JSON.stringify(body) }),
  switchActiveCompany: (companyId: number) =>
    laravelFetch<{ user: AuthUser; message: string }>("/auth/company", { method: "PATCH", body: JSON.stringify({ company_id: companyId }) }),
};

export function money(value?: number | null, currency?: string | null) {
  if (value == null) return "—";
  const code = (currency || "BRL").toUpperCase();
  try {
    return value.toLocaleString("pt-BR", { style: "currency", currency: code });
  } catch {
    return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }
}
