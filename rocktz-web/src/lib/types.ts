export type Creator = {
  id: number;
  user_id?: number | null;
  role?: string | null;
  full_name?: string | null;
  artistic_name: string;
  photo_url: string | null;
  whatsapp?: string | null;
  email?: string | null;
  city: string | null;
  country?: string | null;
  currency?: string | null;
  state: string | null;
  birth_date?: string | null;
  shipping_address?: {
    country?: string | null;
    zip?: string | null;
    street?: string | null;
    number?: string | null;
    complement?: string | null;
    neighborhood?: string | null;
    city?: string | null;
    state?: string | null;
  } | null;
  bio: string | null;
  document?: string | null;
  cpf?: string | null;
  pix_key?: string | null;
  bank_account?: {
    holder_name?: string | null;
    bank_name?: string | null;
    agency?: string | null;
    account?: string | null;
    account_type?: string | null;
    pix_type?: string | null;
    pix_key?: string | null;
  } | null;
  bank_details?: string | null;
  socials: Record<string, string>;
  metrics: Record<string, number>;
  categories: string[];
  pricing: Record<string, number>;
  work_affinities: string[];
  accepts_exchange: boolean;
  accepts_paid_traffic: boolean;
  accepts_exclusivity: boolean;
  internal_notes?: string | null;
  status: string;
  can_access_all_countries?: boolean;
  storefront_enabled?: boolean;
  storefront?: StorefrontEligibility;
  can_moderate?: boolean;
  can_restore?: boolean;
  invited_by_company_id?: number | null;
  invited_by_company?: { id: number; name: string } | null;
  active_campaigns?: {
    id: number;
    name: string;
    status: string;
  }[];
  landing_origins?: {
    id: number;
    landing?: { id: number; display_name: string; slug: string } | null;
    company?: { id: number; name: string } | null;
  }[];
  landing_review?: LandingReview | null;
  landing_reviews?: LandingReview[];
  portfolio?: {
    id: number;
    title: string;
    url: string;
    description: string | null;
    orientation?: "horizontal" | "vertical" | null;
    file_size?: number;
    download_url?: string;
    uploaded_at?: string | null;
  }[];
  contract_acceptance?: {
    id: number;
    status: string;
    accepted_at: string | null;
    full_name: string;
    term_id?: string | null;
    version?: string | null;
    document?: string | null;
    email?: string | null;
    ip?: string | null;
    user_agent?: string | null;
    declarations?: Record<string, boolean> | null;
    all_accepted?: boolean;
  } | null;
};

export type SocialSyncResult = {
  ok: boolean;
  cached?: boolean;
  handle?: string;
  followers?: number | null;
  views?: number | null;
  engagement?: number | null;
  message?: string;
};

export type MetricsJobStatus = "queued" | "running" | "done" | "failed" | "idle" | "skipped";

export type Company = {
  id: number;
  name: string;
  cnpj: string | null;
  segment: string | null;
  responsible_name: string | null;
  whatsapp: string | null;
  email: string | null;
  city: string | null;
  country?: string | null;
  currency?: string | null;
  observations: string | null;
  logo_url: string | null;
  objective: string | null;
  status: string;
  contacts?: { id: number; name: string; role: string | null; email: string | null; whatsapp: string | null }[];
  favorite_creator_ids?: number[];
  users?: { id: number; email: string | null; name: string | null; status: string | null; can_publish_without_approval?: boolean }[];
  creator_invite_code?: string | null;
};

export type LandingReview = {
  id: number;
  status: string;
  source?: string;
  reviewed_at?: string | null;
  created_at?: string | null;
  landing?: { id: number; display_name: string; slug: string } | null;
};

export type CompanyLandingPage = {
  id: number;
  company_id: number;
  company?: { id: number; name: string; logo_url: string | null; status: string } | null;
  slug: string;
  display_name: string;
  logo_url: string | null;
  banner_url: string | null;
  title: string | null;
  description: string | null;
  cta_text: string | null;
  primary_color: string;
  button_color: string;
  background_color: string;
  website_url: string | null;
  socials: Record<string, string>;
  status: "draft" | "published" | "disabled" | string;
  published_at?: string | null;
  seo?: {
    title: string;
    description: string;
    image: string | null;
    url: string;
  } | null;
  metrics?: CompanyLandingMetrics | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export type CompanyLandingMetrics = {
  views: number;
  cta_clicks: number;
  signups_started: number;
  signups_completed: number;
  pending: number;
  reviewing: number;
  analyzed: number;
  approved: number;
  rejected: number;
  conversion_rate: number;
};

export type CompanyLandingSignup = {
  id: number;
  company_id: number;
  company_landing_page_id: number;
  landing?: { id: number; display_name: string; slug: string } | null;
  creator_id: number;
  source: string;
  status: "pending" | "reviewing" | "approved" | "rejected" | string;
  reviewed_at?: string | null;
  reviewed_by?: { id: number; name: string } | null;
  creator?: Creator;
  created_at?: string | null;
};

export type CreatorGroupBenefit = {
  id: number;
  title: string;
  description: string | null;
  position: number;
};

export type CreatorGroupCriterion = {
  id: number;
  name: string;
  max_score: number;
  position: number;
};

export type CreatorGroupEvaluation = {
  note: string | null;
  evaluated_at: string | null;
  scores: { criterion_id: number; score: number }[];
};

export type CreatorGroupMember = {
  id: number;
  artistic_name: string;
  photo_url: string | null;
  metrics?: Record<string, number>;
  status?: string | null;
  city?: string | null;
  points?: number;
  quality_scores?: { quality_id: number; score: number }[];
  evaluation?: CreatorGroupEvaluation | null;
};

export type CreatorGroup = {
  id: number;
  company_id: number;
  company?: { id: number; name: string } | null;
  position: number;
  points_required?: number;
  name: string;
  description: string | null;
  members_count: number;
  benefits?: CreatorGroupBenefit[];
  criteria?: CreatorGroupCriterion[];
  creators?: CreatorGroupMember[];
  challenges?: LevelChallenge[];
};

export type LevelQuality = {
  id?: number;
  key: string | null;
  name: string;
  max_score: number;
  points: number;
  position: number;
};

export type LevelProgram = {
  points_per_like: number;
  points_per_comment: number;
  points_per_share: number;
  points_per_view: number;
  points_per_engagement: number;
  qualities?: LevelQuality[];
};

export type CompanyProgram = {
  brand: {
    slug: string;
    display_name: string;
    logo_url: string | null;
    banner_url: string | null;
    primary_color: string;
    button_color: string;
    background_color: string;
    company_name: string;
  };
  levels: {
    id: number;
    position: number;
    name: string;
    description: string | null;
    points_required: number;
    benefits: { title: string; description: string | null }[];
    challenges: { id: number; name: string }[];
  }[];
  qualities: { id: number; key: string | null; name: string; max_score: number; points: number }[];
  viewer: {
    role: string;
    name: string;
    artistic_name?: string | null;
    photo_url?: string | null;
    points?: number;
    level_id?: number | null;
    in_company?: boolean;
    quality_scores?: { quality_id: number; score: number }[];
  } | null;
  preview: boolean;
};

export type LevelChallenge = {
  id: number;
  name: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
};

export type CreatorProgramCriterion = {
  id: number;
  level_id?: number | null;
  key: string;
  name: string;
  description: string | null;
  source: string;
  direction: string;
  target: number;
  weight: number;
  unit: string | null;
  position: number;
};

export type CreatorProgramLevel = {
  id: number;
  position: number;
  name: string;
  description: string | null;
  entry_criterion: string | null;
  delivery: string | null;
  perk: string | null;
  min_score: number;
  color: string;
  delivery_mode: "links" | "recurring";
  recurring_contract_id: number | null;
  recurring_contract_title?: string | null;
  monthly_quota: number;
  hashtags?: string[];
  members_count: number;
  criteria?: CreatorProgramCriterion[];
  categories?: CreatorProgramLevelCategory[];
  challenges?: CreatorProgramChallenge[];
};

export type CreatorProgramLevelCategory = {
  id: number;
  position?: number;
  name: string;
  description: string | null;
  briefing?: string | null;
  challenges?: CreatorProgramChallenge[];
};

export type CreatorProgramChallenge = {
  id: number;
  name: string;
  status: string;
  category_id: number | null;
  category_name: string | null;
  start_date: string | null;
  end_date: string | null;
};

export type CreatorProgramContent = {
  id: number;
  creator_id: number | null;
  artistic_name: string | null;
  instagram_handle?: string | null;
  linked?: boolean;
  in_program?: boolean;
  can_invite?: boolean;
  level_id: number | null;
  url: string;
  shortcode?: string | null;
  caption?: string | null;
  content_type?: string | null;
  source?: "manual" | "hashtag" | string | null;
  likes?: number | null;
  comments?: number | null;
  views?: number | null;
  engagement?: number | null;
  posted_at?: string | null;
  metrics_synced_at?: string | null;
  month: string | null;
  created_at: string | null;
};

export type CreatorProgramScoreCriterion = CreatorProgramCriterion & {
  value: number | null;
  points: number | null;
  missing: boolean;
};

export type CreatorProgramRankingRow = {
  creator_id: number;
  artistic_name: string | null;
  photo_url: string | null;
  level_id: number | null;
  level_name: string | null;
  joined_at: string | null;
  score: number;
  bonus: number;
  rank: number;
  criteria: CreatorProgramScoreCriterion[];
  months?: CreatorProgramMonth[];
  consistent?: boolean;
  ready_for_invite?: boolean;
  months_analyzed?: number;
  months_consistent?: number;
};

export type CreatorProgramMonth = {
  month: string;
  score: number | null;
  has_data: boolean;
  consistent: boolean;
};

export type CreatorProgramInvite = {
  id: number;
  program_id: number;
  program_name?: string | null;
  program_slug?: string | null;
  company_name?: string | null;
  creator_id: number;
  artistic_name: string | null;
  level_id: number | null;
  level_name: string | null;
  kind: string;
  status: string;
  note: string | null;
  created_at: string | null;
};

export type CreatorProgramLevelMetrics = {
  level_id: number;
  name: string;
  delivery_mode: "links" | "recurring";
  members_count: number;
  posts: number;
  views: number;
  likes: number;
  comments: number;
  engagement: number | null;
};

export type CreatorProgramMetricTotals = {
  posts: number;
  views: number;
  likes: number;
  comments: number;
  engagement: number | null;
};

export type CreatorProgramDashboardHashtag = CreatorProgramMetricTotals & {
  tag: string;
};

export type CreatorProgramDashboardPost = {
  id: number;
  url: string;
  caption: string | null;
  instagram_handle: string | null;
  artistic_name: string | null;
  level_id: number | null;
  in_program: boolean;
  views: number;
  likes: number;
  comments: number;
  month: string | null;
};

export type CreatorProgramDashboardMemberDelivery = {
  creator_id: number;
  artistic_name: string | null;
  delivered: number;
  quota: number;
  posts: number;
};

export type CreatorProgramDashboardRecurring = {
  planned: number;
  in_production: number;
  review: number;
  approved: number;
  published: number;
  rejected: number;
  posts: number;
  views: number;
  likes: number;
  comments: number;
};

export type CreatorProgramDashboardLevelDelivery = CreatorProgramMetricTotals & {
  level_id: number;
  name: string;
  delivery_mode: "links" | "recurring";
  quota: number;
  members_count: number;
  delivered: number;
  expected: number;
  missing: number;
  recurring: CreatorProgramDashboardRecurring | null;
  members: CreatorProgramDashboardMemberDelivery[];
  hashtags: string[];
};

export type CreatorProgramDashboard = {
  month: string;
  hashtag: CreatorProgramMetricTotals & {
    linked_posts: number;
    analysis_posts: number;
    by_hashtag: CreatorProgramDashboardHashtag[];
    top_posts: CreatorProgramDashboardPost[];
  };
  delivery: {
    month: string;
    quota_expected: number;
    quota_delivered: number;
    quota_missing: number;
    recurring_planned: number;
    recurring_published: number;
    recurring_views: number;
    recurring_likes: number;
    recurring_comments: number;
    levels: CreatorProgramDashboardLevelDelivery[];
  };
  totals: CreatorProgramMetricTotals & {
    analysis_posts: number;
  };
};

export type CreatorProgramMember = {
  id: number;
  creator_id: number;
  artistic_name: string | null;
  photo_url: string | null;
  level_id: number | null;
  level_name: string | null;
  joined_at: string | null;
  score: number | null;
  rank: number | null;
  bonus: number | null;
  criteria: CreatorProgramScoreCriterion[];
  months?: CreatorProgramMonth[];
  consistent?: boolean;
  ready_for_invite?: boolean;
  months_analyzed?: number;
  months_consistent?: number;
  next_level_id?: number | null;
  next_level_name?: string | null;
};

export type CreatorProgram = {
  id: number;
  company_id: number;
  company?: { id: number; name: string } | null;
  slug: string;
  name: string;
  subtitle: string | null;
  description: string | null;
  template: string;
  status: string;
  logo_url: string | null;
  banner_url: string | null;
  primary_color: string;
  button_color: string;
  background_color: string;
  ignore_missing_metrics: boolean;
  count_only_active_months: boolean;
  bonus_enabled: boolean;
  hashtags?: string[];
  published_at: string | null;
  landing_status?: "draft" | "published" | "disabled" | string;
  landing_title?: string | null;
  landing_description?: string | null;
  landing_details?: string | null;
  landing_cta_text?: string | null;
  landing_published_at?: string | null;
  members_count: number;
  levels: CreatorProgramLevel[];
  criteria: CreatorProgramCriterion[];
  members: CreatorProgramMember[];
  ranking: CreatorProgramRankingRow[];
  contents?: CreatorProgramContent[];
  level_metrics?: CreatorProgramLevelMetrics[];
  dashboard?: CreatorProgramDashboard;
  invites?: CreatorProgramInvite[];
  applications?: CreatorProgramApplication[];
  preview?: boolean;
  viewer?: CreatorProgramRankingRow | null;
};

export type CreatorProgramApplication = {
  id: number;
  creator_id: number;
  artistic_name: string | null;
  instagram?: string | null;
  status: string;
  created_at: string | null;
};

export type CreatorProgramInviteCandidate = {
  id: number;
  artistic_name: string | null;
  instagram?: string | null;
};

export type CreatorProgramLanding = {
  id: number;
  slug: string;
  name: string;
  subtitle: string | null;
  company?: { id: number; name: string } | null;
  logo_url: string | null;
  banner_url: string | null;
  primary_color: string;
  button_color: string;
  background_color: string;
  landing_status: string;
  landing_title: string | null;
  landing_description: string | null;
  landing_details: string | null;
  landing_cta_text: string | null;
  preview?: boolean;
  levels: Array<{
    id: number;
    position: number;
    name: string;
    description: string | null;
    entry_criterion: string | null;
    delivery: string | null;
    perk: string | null;
    color: string;
  }>;
};

export type CreatorCouponCreator = {
  id: number;
  artistic_name: string | null;
  full_name: string | null;
  instagram?: string | null;
  photo_url?: string | null;
  coupon_id?: number | null;
};

export type CreatorCouponChangeRequest = {
  status: "pending" | "rejected";
  suggested_code: string;
  note: string | null;
  requested_at: string | null;
};

export type CreatorCoupon = {
  id: number;
  company_id: number;
  campaign_id: number | null;
  creator_id: number;
  code: string;
  change_request?: CreatorCouponChangeRequest | null;
  discount_percent: number | null;
  commission_percent: number | null;
  is_active: boolean;
  inactive_reason?: string | null;
  name_complete?: boolean;
  company?: { id: number; name: string } | null;
  campaign?: { id: number; name: string } | null;
  creator?: CreatorCouponCreator | null;
};

export type CreatorCouponCampaignOption = {
  id: number;
  name: string;
  benefit_coupon_code: string | null;
  benefit_discount_percent: number | null;
  benefit_commission_percent: number | null;
  creators: CreatorCouponCreator[];
};

export type CouponEarningRow = {
  creator_id: number;
  artistic_name: string | null;
  full_name: string | null;
  codes: string[];
  amount: number | null;
  payment_status: FinancePaymentStatus | null;
  locked: boolean;
};

export type CouponEarningSheet = {
  company_id: number;
  month: string;
  currency: string;
  rows: CouponEarningRow[];
};

export type FinancePaymentStatus = "awaiting_invoice" | "submitted" | "rejected" | "released" | "paid";

export type FinancePayment = {
  id: number;
  company_id: number;
  creator_id: number;
  source: "campaign" | "recurring" | "coupon";
  campaign_id: number | null;
  campaign_creator_id: number | null;
  recurring_contract_id: number | null;
  reference_month: string;
  amount: number;
  currency: string;
  invoice_due_date: string;
  payment_due_date: string | null;
  status: FinancePaymentStatus;
  invoice_overdue: boolean;
  invoice_url: string | null;
  invoice_preview_url?: string | null;
  invoice_mime?: string | null;
  invoice_filename: string | null;
  invoice_submitted_at: string | null;
  rejection_reason: string | null;
  paid_at: string | null;
  title: string | null;
  invoice_data?: string | null;
  company?: { id: number; name: string } | null;
  creator?: {
    id: number;
    artistic_name: string | null;
    full_name: string | null;
    photo_url?: string | null;
    pix_key?: string | null;
    bank_account?: {
      holder_name?: string | null;
      bank_name?: string | null;
      agency?: string | null;
      account?: string | null;
      account_type?: string | null;
      pix_type?: string | null;
      pix_key?: string | null;
    } | null;
  } | null;
};

export type FinancePaymentList = {
  data: FinancePayment[];
  meta: {
    company: {
      id: number;
      invoice_due_day: number;
      payment_due_day: number;
      invoice_data_campaign: string | null;
      invoice_data_recurring: string | null;
      invoice_data_coupon: string | null;
    } | null;
    counts: Record<string, number>;
    amounts: Record<string, number>;
    months: string[];
  };
};

export type Campaign = {
  id: number;
  company_id: number;
  company_landing_page_id?: number | null;
  min_followers?: number | null;
  max_followers?: number | null;
  creator_groups?: { id: number; name: string }[];
  creator_group_id?: number | null;
  creator_program_id?: number | null;
  creator_program_level_id?: number | null;
  creator_program_level_category_id?: number | null;
  level?: { id: number; name: string | null } | null;
  program_level?: { id: number; name: string | null; category_id: number | null; category_name: string | null } | null;
  landing_page?: { id: number; display_name: string; slug: string } | null;
  company?: { id: number; name: string; logo_url: string | null; status: string; segment?: string | null; country?: string | null; currency?: string | null };
  name: string;
  objective: string | null;
  start_date: string | null;
  end_date: string | null;
  delivery_date?: string | null;
  total_budget: number | null;
  agency_fee: number | null;
  agency_fee_percent?: number | null;
  creators_budget: number | null;
  creator_cache?: number | null;
  currency?: string | null;
  status: string;
  image_url: string | null;
  is_secret: boolean;
  is_direct_contract: boolean;
  is_barter: boolean;
  is_benefit_coupon?: boolean;
  benefit_coupon_code?: string | null;
  benefit_discount_percent?: number | null;
  benefit_commission_percent?: number | null;
  limit_by_city?: boolean;
  limit_by_age?: boolean;
  min_age?: number | null;
  max_age?: number | null;
  max_approved_creators?: number | null;
  approved_creators_count?: number | null;
  barter_delivered_count?: number | null;
  restrict_to_landing?: boolean;
  state?: string | null;
  city?: string | null;
  barter_details: string | null;
  shipping_sender?: {
    id: number | null;
    name: string | null;
    phone: string | null;
    address: {
      country?: string | null;
      zip?: string | null;
      street?: string | null;
      number?: string | null;
      complement?: string | null;
      neighborhood?: string | null;
      city?: string | null;
      state?: string | null;
    } | null;
  } | null;
  has_custom_contract?: boolean;
  custom_contract_terms?: string | null;
  application_question?: string | null;
  approval_flow: string | null;
  posting_profile?: "creator" | "brand" | string | null;
  briefing?: Record<string, string | string[] | null> | null;
  deliverables?: Record<string, string | number | null> | null;
  applications?: CampaignCreator[];
  pending_applications?: number;
  accepting_applications?: boolean;
};

export type PostMetrics = {
  network?: string | null;
  url?: string | null;
  likes?: number | null;
  comments?: number | null;
  views?: number | null;
  shares?: number | null;
  engagement?: number | null;
  synced_at?: number | null;
};

export type PostMetricsSyncResult = {
  ok: boolean;
  cached?: boolean;
  network?: string;
  likes?: number | null;
  comments?: number | null;
  views?: number | null;
  shares?: number | null;
  engagement?: number | null;
  message?: string;
};

export type PostMetricsSyncItemStatus = "pending" | "running" | "done" | "failed";

export type PostMetricsSyncProgress = {
  total: number;
  processed: number;
  current_id?: number | null;
  items: Array<{
    id: number;
    status: PostMetricsSyncItemStatus;
    message?: string | null;
  }>;
};

export type ShippingSender = {
  id: number;
  company_id: number | null;
  company_name?: string | null;
  name: string;
  phone: string | null;
  address: {
    country?: string | null;
    zip?: string | null;
    street?: string | null;
    number?: string | null;
    complement?: string | null;
    neighborhood?: string | null;
    city?: string | null;
    state?: string | null;
  };
};

export type CampaignCreator = {
  id: number;
  campaign_id: number;
  creator_id: number;
  creator?: {
    id: number;
    full_name?: string | null;
    artistic_name: string;
    photo_url: string | null;
    status: string;
    city?: string | null;
    country?: string | null;
    state?: string | null;
    whatsapp?: string | null;
    pix_key?: string | null;
    bank_account?: {
      holder_name?: string | null;
      bank_name?: string | null;
      agency?: string | null;
      account?: string | null;
      account_type?: string | null;
      pix_type?: string | null;
      pix_key?: string | null;
    } | null;
    age?: number | null;
    shipping_address?: {
      country?: string | null;
      zip?: string | null;
      street?: string | null;
      number?: string | null;
      complement?: string | null;
      neighborhood?: string | null;
      city?: string | null;
      state?: string | null;
    } | null;
    categories?: string[];
    metrics?: Record<string, number>;
    pricing?: Record<string, number>;
    socials?: Record<string, string>;
  };
  campaign?: { id: number; name: string; status: string; image_url: string | null; currency?: string | null; application_question?: string | null };
  delivery_type: string | null;
  deliverables?: Record<string, number> | null;
  amount: number | null;
  delivery_date: string | null;
  delivery_status: string | null;
  payment_status?: string | null;
  payment_date?: string | null;
  application_status: string | null;
  barter_shipment?: {
    status: string;
    tracking_code: string | null;
  } | null;
  favorited?: boolean;
  notes: string | null;
  additional_briefing?: string | null;
  rejection_reason: string | null;
  revision_details: string | null;
  script_status: string | null;
  video_status: string | null;
  script_feedback: string | null;
  video_feedback: string | null;
  script_liked?: boolean;
  script_reaction?: string | null;
  video_liked?: boolean;
  video_reaction?: string | null;
  script_submitted_at?: string | null;
  video_submitted_at?: string | null;
  pending_upload_id?: string | null;
  upload_progress?: number | null;
  signature_status?: string | null;
  contract_url?: string | null;
  custom_contract_accepted_at?: string | null;
  post_date?: string | null;
  content?: {
    script: string | null;
    script_file_url?: string | null;
    script_file_name?: string | null;
    video_url: string | null;
    video_file_size?: number;
    video_download_url?: string | null;
    image_url: string | null;
    published_link: string | null;
    script_version?: number;
    video_version?: number;
    submission_versions?: SubmissionVersionEntry[];
    revision_history?: RevisionHistoryEntry[];
    movements?: DeliveryMovementLog[];
    story_prints?: unknown[];
    metrics?: PostMetrics;
  } | null;
  demands?: CampaignDemand[];
};

export type CampaignDemand = {
  id: number;
  content_type: string;
  position: number;
  total: number;
  pauta?: string | null;
  delivery_status: string | null;
  script_status: string | null;
  video_status: string | null;
  script_feedback?: string | null;
  video_feedback?: string | null;
  script_liked?: boolean;
  script_reaction?: string | null;
  video_liked?: boolean;
  video_reaction?: string | null;
  revision_details?: string | null;
  script_submitted_at?: string | null;
  video_submitted_at?: string | null;
  pending_upload_id?: string | null;
  upload_progress?: number | null;
  content?: CampaignCreator["content"];
};

export type SubmissionVersionEntry = {
  version: number;
  stage: string;
  submitted_at?: string;
  script?: string | null;
  script_file_url?: string | null;
  script_file_name?: string | null;
  media_url?: string | null;
  submission_url?: string | null;
  video_url?: string | null;
  video_file_size?: number | null;
};

export type RevisionHistoryEntry = {
  stage: string;
  note: string;
  requested_at?: string;
};

export type DeliveryMovementLog = {
  type: string;
  at?: string | null;
  note?: string | null;
};

export type RecurringContract = {
  id: number;
  company_id: number;
  company?: { id: number; name: string; logo_url: string | null; country?: string | null; currency?: string | null };
  title: string;
  objective: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string;
  payment_mode?: "cash" | "barter" | "mixed";
  monthly_fee: number | null;
  currency?: string | null;
  notes: string | null;
  creators?: {
    id: number;
    creator_id: number;
    creator: {
      id: number;
      artistic_name: string;
      full_name?: string | null;
      photo_url: string | null;
      city?: string | null;
      country?: string | null;
      state?: string | null;
      categories?: string[];
      socials?: Record<string, string>;
    } | null;
    monthly_fee: number | null;
    monthly_cache: number | null;
    monthly_deliverables?: Record<string, number>;
    notes?: string | null;
    barter_details?: string | null;
    start_date?: string | null;
    end_date?: string | null;
  }[];
  items?: PlanningItem[];
  excluded_demands?: ExcludedDemand[];
};

export type ExcludedDemand = {
  creator_id: number;
  month: string;
  content_type: string;
  count: number;
};

export type PlanningItem = {
  id: number;
  recurring_contract_id: number;
  company_id?: number;
  company?: { id: number; name: string; logo_url?: string | null } | null;
  creator_id: number;
  creator?: { id: number; artistic_name: string; full_name?: string | null; photo_url: string | null } | null;
  month: string;
  content_type: string;
  title: string;
  description: string | null;
  briefing: string | null;
  briefing_note?: string | null;
  briefing_fields?: {
    product?: string | null;
    key_message?: string | null;
    must_have?: string | null;
    donts?: string | null;
    cta?: string | null;
    hashtags?: string | null;
  } | null;
  references?: string | null;
  script?: string | null;
  pauta_script_file_url?: string | null;
  pauta_script_file_name?: string | null;
  script_file_url?: string | null;
  script_file_name?: string | null;
  caption?: string | null;
  planned_date: string | null;
  post_date?: string | null;
  status: string;
  approval_flow?: string | null;
  posting_profile?: "creator" | "brand" | string | null;
  script_status?: string | null;
  video_status?: string | null;
  script_feedback?: string | null;
  video_feedback?: string | null;
  script_liked?: boolean;
  script_reaction?: string | null;
  video_liked?: boolean;
  video_reaction?: string | null;
  script_submitted_at?: string | null;
  video_submitted_at?: string | null;
  pending_upload_id?: string | null;
  upload_progress?: number | null;
  script_version?: number;
  video_version?: number;
  submission_versions?: SubmissionVersionEntry[];
  revision_history?: RevisionHistoryEntry[];
  movements?: DeliveryMovementLog[];
  submission_url: string | null;
  media_url: string | null;
  video_download_url?: string | null;
  published_url: string | null;
  metrics?: PostMetrics;
  submission_notes: string | null;
  feedback_note: string | null;
  submitted_at?: string | null;
  reviewed_at?: string | null;
};

export type ConversationPartyRef = { id: number; name: string };

export type ConversationParties = {
  company: ConversationPartyRef | null;
  creator: ConversationPartyRef | null;
  agency: boolean;
};

export type ConversationMessage = {
  id: number;
  body: string;
  created_at: string | null;
  mine: boolean;
  author: { id: number | null; name: string | null; photo_url?: string | null; side: "agency" | "company" | "creator" | null };
};

export type ConversationParticipant = {
  id: number | null;
  name: string;
  photo_url: string | null;
};

export type ConversationWork = {
  kind: "campaign" | "recurring";
  id: number;
  name: string;
};

export type ConversationWorkOption = ConversationWork & {
  company: ConversationPartyRef | null;
  creators: ConversationPartyRef[];
};

export type ConversationSummary = {
  id: number;
  subject: string;
  parties: ConversationParties;
  participants: ConversationParticipant[];
  work: ConversationWork | null;
  preview: string | null;
  preview_author: string | null;
  last_message_at: string | null;
  closed: boolean;
  closed_at: string | null;
  close_reason: "resolved" | "no_longer_needed" | "duplicate" | "other" | null;
  unread: boolean;
  receipt: "open" | "opened" | "replied" | null;
};

export type ConversationDetail = ConversationSummary & {
  messages: ConversationMessage[];
};

export type ConversationRecipients = {
  works: ConversationWorkOption[];
  companies: ConversationPartyRef[];
  truncated: boolean;
};

export type AppNotification = {
  id: number;
  title: string;
  message: string;
  type: string;
  target_role?: string | null;
  link: string | null;
  read: boolean;
  creator_id?: number | null;
  campaign_id?: number | null;
  recurring_contract_id?: number | null;
  created_at: string | null;
};

export type CalendarEventKind = "delivery" | "post";

export type CalendarEvent = {
  id: string;
  kind: CalendarEventKind;
  source: "campaign" | "recurring";
  source_id: number;
  date: string;
  title: string;
  format: string | null;
  formats?: string[];
  status: string | null;
  href: string;
  creator?: { id: number; artistic_name: string; photo_url: string | null } | null;
  company?: { id: number; name: string } | null;
};

export type DashboardDeliveryPoint = {
  month: string;
  name: string;
  current: boolean;
  published: number;
  in_progress: number;
  overdue: number;
  campaign_published: number;
  campaign_in_progress: number;
  campaign_overdue: number;
  recurring_published: number;
  recurring_in_progress: number;
  recurring_overdue: number;
  budget: number;
};

export type DashboardPreviewItem = {
  id: number;
  name?: string;
  title?: string;
  company_name?: string | null;
  status?: string | null;
  total_budget?: number;
  monthly_fee?: number;
};

export type DashboardStats = {
  total_creators?: number;
  active_creators?: number;
  pending_approval_creators?: number;
  total_companies?: number;
  managed_content?: number;
  managed_campaign_content?: number;
  managed_recurring_content?: number;
  running_campaigns?: number;
  finished_campaigns?: number;
  running_recurring?: number;
  pending_agency_campaigns?: number;
  pending_agency_recurring?: number;
  total_campaign_value?: number;
  recurring_monthly_value?: number;
  total_managed_value?: number;
  currency?: string | null;
  pending_signatures?: number;
  upcoming_deliveries?: number;
  campaigns?: number;
  approved_campaigns?: number;
  pending_applications?: number;
  status?: string;
  audience?: { network: string; followers: number; views: number; engagement: number }[];
  fees?: { paid: number; pending: number };
  activity?: { name: string; value: number }[];
  revenue?: { name: string; value: number }[];
  content_deliveries?: DashboardDeliveryPoint[];
  signatures?: { id: number; creator_name?: string | null; creator_artistic: string; campaign_name: string; status: string }[];
  deliveries?: {
    id: number | string;
    source?: "campaign" | "recurring";
    href?: string;
    creator_artistic: string;
    campaign_name: string;
    type: string;
    delivery_status: string;
    date: string;
  }[];
  campaigns_preview?: DashboardPreviewItem[];
  recurring_preview?: DashboardPreviewItem[];
  open_backlog?: {
    count: number;
    items: {
      id: string;
      source?: "campaign" | "recurring";
      href?: string;
      title?: string | null;
      creator?: string | null;
      month: string;
      status?: string | null;
    }[];
  };
};

export type StorefrontItemType = "coupon" | "link";

export type StorefrontPartner = {
  id: number | null;
  name: string;
  logo_url: string | null;
};

export type StorefrontCategory = {
  id: number;
  name: string;
  sort_order: number;
};

export type StorefrontItem = {
  id: number;
  creator_id: number;
  company_id: number | null;
  custom_company_name: string | null;
  company: StorefrontPartner | null;
  category_id: number | null;
  category: { id: number; name: string } | null;
  type: StorefrontItemType;
  title: string;
  description: string | null;
  url: string;
  coupon_code: string | null;
  image_url: string | null;
  is_published: boolean;
  likes_count: number;
  shares_count: number;
  clicks_count: number;
  liked: boolean;
  sort_order: number;
};

export type StorefrontEligibility = {
  unlocked: boolean;
  enabled_by_admin: boolean;
  completed_campaigns: number;
  required_campaigns: number;
  remaining_campaigns: number;
  slug: string | null;
  public_url: string | null;
  show_banner: boolean;
  banner_url: string | null;
};

export type StorefrontStatsDay = {
  date: string;
  views: number;
  clicks: number;
};

export type StorefrontStats = {
  views: number;
  unique_visitors: number;
  clicks: number;
  unique_clickers: number;
  likes: number;
  shares: number;
  ctr: number;
  days: StorefrontStatsDay[];
  items: { id: number; title: string; clicks: number; likes: number; shares: number }[];
};

export type StorefrontOverviewRow = {
  id: number;
  artistic_name: string;
  photo_url: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  slug: string | null;
  public_url: string;
  enabled_by_admin: boolean;
  completed_campaigns: number;
  required_campaigns: number;
  published_items: number;
  views: number;
  clicks: number;
  likes: number;
  shares: number;
  ctr: number;
};

export type CreatorStorefront = {
  creator: {
    id: number;
    artistic_name: string;
    photo_url: string | null;
    bio: string | null;
    city: string | null;
    state: string | null;
    country: string | null;
    socials: Record<string, string>;
  };
  show_banner: boolean;
  banner_url: string | null;
  slug: string | null;
  seo?: {
    title: string;
    description: string;
    image: string | null;
    url: string;
  } | null;
  eligibility: StorefrontEligibility;
  partners?: StorefrontPartner[];
  stats?: StorefrontStats;
  categories: StorefrontCategory[];
  items: StorefrontItem[];
};

export type BarterShipmentMethod = "correios" | "hand" | "other";

export type BarterShipmentStatus =
  | "pending"
  | "posted"
  | "in_transit"
  | "out_for_delivery"
  | "awaiting_pickup"
  | "delivered"
  | "handed"
  | "sent"
  | "returned"
  | "issue"
  | "not_found"
  | "other";

export type BarterTrackingEvent = {
  occurred_at: string | null;
  status: string;
  category: string | null;
  details: string | null;
  origin: string | null;
  destination: string | null;
};

export type BarterShipment = {
  method: BarterShipmentMethod;
  tracking_code: string | null;
  carrier_label: string | null;
  status: BarterShipmentStatus;
  status_label: string | null;
  service_label: string | null;
  events: BarterTrackingEvent[];
  days_in_transit: number | null;
  posted_at: string | null;
  delivered_at: string | null;
  last_checked_at: string | null;
  last_error: string | null;
  notes: string | null;
};

export type BarterShipmentRow = {
  id: number | null;
  standalone: boolean;
  campaign_creator_id: number | null;
  can_manage: boolean;
  campaign: {
    id: number | null;
    name: string | null;
    company_name: string | null;
    barter_details: string | null;
  };
  creator: {
    id: number | null;
    artistic_name: string | null;
    full_name: string | null;
    photo_url: string | null;
    city: string | null;
    state: string | null;
  };
  shipment: BarterShipment | null;
};

export type CreatorVideoUsageKind = "posted" | "ad";

export type CreatorVideoStatus = "unused" | "posted" | "ad" | "posted_and_ad";

export type CreatorVideoUsage = {
  id: number;
  kind: CreatorVideoUsageKind;
  url: string | null;
  note: string | null;
  occurred_at: string | null;
  source: "auto" | "manual";
  recorded_by: string | null;
};

export type CreatorVideo = {
  id: number;
  title: string;
  content_type: string | null;
  format: string;
  video_url: string | null;
  video_file_size: number | null;
  received_at: string | null;
  source: "campaign" | "recurring";
  status: CreatorVideoStatus;
  can_manage: boolean;
  campaign_id: number | null;
  campaign_name: string | null;
  recurring_contract_id: number | null;
  contract_name: string | null;
  company_name: string | null;
  tags: string[];
  creator: {
    id: number | null;
    artistic_name: string | null;
    full_name: string | null;
    photo_url: string | null;
  };
  usages: CreatorVideoUsage[];
};

export type CreatorVideoList = {
  data: CreatorVideo[];
  meta: {
    total: number;
    unused: number;
    posted: number;
    ad: number;
  };
};

