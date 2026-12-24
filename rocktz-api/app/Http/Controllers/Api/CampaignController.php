<?php

namespace App\Http\Controllers\Api;

use App\Enums\ApplicationStatus;
use App\Enums\ApprovalFlowType;
use App\Enums\BarterShipmentStatus;
use App\Enums\CampaignStatus;
use App\Enums\CreatorStatus;
use App\Enums\DeliveryStatus;
use App\Enums\NotificationType;
use App\Enums\PaymentStatus;
use App\Enums\PostingProfile;
use App\Enums\SignatureStatus;
use App\Enums\StageApprovalStatus;
use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\CampaignCreatorResource;
use App\Http\Resources\CampaignResource;
use App\Jobs\SyncCampaignPostMetricsJob;
use App\Models\Campaign;
use App\Models\CampaignCreator;
use App\Models\CampaignCreatorContent;
use App\Models\CampaignDemand;
use App\Models\Company;
use App\Models\CompanyLandingPage;
use App\Models\Creator;
use App\Models\CreatorGroup;
use App\Models\CreatorProgramLevel;
use App\Models\CreatorProgramLevelCategory;
use App\Services\BarterShipmentSync;
use App\Services\CampaignDemandSync;
use App\Services\CreatorCouponIssuer;
use App\Services\FinancePaymentSync;
use App\Services\Mail\MailNotifier;
use App\Services\NotificationService;
use App\Services\TrainingGate;
use App\Support\ContentReaction;
use App\Support\CreatorFee;
use App\Support\CreatorPrivacy;
use App\Support\DeliveryMovements;
use App\Support\Geo;
use App\Support\MetricsSyncStatus;
use App\Support\PublicationRevert;
use App\Support\RevisionHistory;
use App\Support\SafeHttpUrl;
use App\Support\SubmissionVersioning;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class CampaignController extends Controller
{
    public function __construct(
        private readonly NotificationService $notifications,
        private readonly MailNotifier $mail,
        private readonly CampaignDemandSync $demands,
        private readonly CreatorCouponIssuer $coupons,
        private readonly FinancePaymentSync $finance,
        private readonly BarterShipmentSync $barterShipments,
        private readonly TrainingGate $trainingGate,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $includeContent = $this->wantsInclude($request, 'content');
        $user = $request->user();
        $query = $this->scoped($request)
            ->with(['company', 'deliverable', 'landingPage', 'creatorGroups', 'programLevel', 'programLevelCategory'])
            ->withCount([
                'campaignCreators as pending_applications_count' => fn ($q) => $q->where('application_status', ApplicationStatus::Pending),
                'campaignCreators as approved_creators_count' => fn ($q) => $q->where('application_status', ApplicationStatus::Approved),
                ...$this->barterDeliveredCount(),
            ]);

        if ($user?->role === UserRole::Creator) {
            $creatorId = $user->creator?->id ?: 0;
            $query->with([
                'briefing',
                'campaignCreators' => function ($q) use ($includeContent, $creatorId) {
                    $q->where('creator_id', $creatorId)->with(['creator', 'barterShipment']);
                    if ($includeContent) {
                        $q->with(['content', 'demands']);
                    }
                },
            ]);
        } else {
            $query->with([
                'campaignCreators' => function ($q) use ($includeContent) {
                    $q->with(['creator', 'barterShipment']);
                    if ($includeContent) {
                        $q->with(['content', 'demands']);
                    }
                },
            ]);
        }

        if ($status = $request->string('status')->toString()) {
            $query->where('status', $status);
        }

        if ($search = $request->string('q')->toString()) {
            $query->where('name', 'like', "%{$search}%");
        }

        return response()->json(['data' => CampaignResource::collection($query->latest()->get())]);
    }

    public function available(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_if($user->role === UserRole::Company, 403, __('auth.forbidden'));
        abort_if(
            $user->role === UserRole::Creator && $user->creator?->status !== CreatorStatus::Active,
            403,
            __('auth.creator_must_be_approved'),
        );

        $with = ['company', 'briefing', 'deliverable', 'landingPage', 'creatorGroups', 'program', 'programLevel', 'programLevelCategory'];
        if ($user->role === UserRole::Creator && $user->creator) {
            $creatorId = (int) $user->creator->id;
            $with['campaignCreators'] = fn ($q) => $q->where('creator_id', $creatorId)->with('barterShipment');
        } else {
            $with[] = 'campaignCreators.barterShipment';
        }

        $query = Campaign::query()
            ->with($with)
            ->withCount([
                'campaignCreators as approved_creators_count' => fn ($q) => $q->where('application_status', ApplicationStatus::Approved),
                ...$this->barterDeliveredCount(),
            ])
            ->whereNotIn('status', [CampaignStatus::Finished, CampaignStatus::PendingAgency]);

        if ($user->role !== UserRole::Admin) {
            $creatorId = $user->role === UserRole::Creator ? (int) ($user->creator?->id ?? 0) : 0;
            $query->where(function ($visible) use ($user, $creatorId) {
                $visible->where(function ($open) use ($user) {
                    $open->where('is_secret', false);
                    if ($user->role === UserRole::Creator && $user->creator) {
                        $open->forCreatorMarketplace($user->creator);
                    }
                });
                if ($creatorId > 0) {
                    $visible->orWhere(function ($secret) use ($creatorId) {
                        $secret->where('is_secret', true)
                            ->whereHas('campaignCreators', fn ($q) => $q
                                ->where('creator_id', $creatorId)
                                ->whereIn('application_status', [
                                    ApplicationStatus::Invited->value,
                                    ApplicationStatus::Declined->value,
                                ]));
                    });
                }
            });
        }

        return response()->json(['data' => CampaignResource::collection($query->latest()->get())]);
    }

    public function show(Request $request, Campaign $campaign): JsonResponse
    {
        $this->assertCanView($request, $campaign);
        $campaign->load(['deliverable', 'campaignCreators']);
        $this->demands->syncCampaign($campaign);
        $campaign->load(['company', 'briefing', 'deliverable', 'landingPage', 'creatorGroups', 'program', 'programLevel', 'programLevelCategory', 'campaignCreators.creator', 'campaignCreators.barterShipment', 'campaignCreators.content', 'campaignCreators.demands']);
        $campaign->loadCount([
            'campaignCreators as pending_applications_count' => fn ($q) => $q->where('application_status', ApplicationStatus::Pending),
            'campaignCreators as approved_creators_count' => fn ($q) => $q->where('application_status', ApplicationStatus::Approved),
            ...$this->barterDeliveredCount(),
        ]);

        return response()->json(['data' => new CampaignResource($campaign)]);
    }

    public function syncPostMetrics(Request $request, Campaign $campaign): JsonResponse
    {
        $this->assertCanManage($request, $campaign);

        $data = $request->validate([
            'force' => ['sometimes', 'boolean'],
            'campaign_creator_id' => ['nullable', 'integer'],
        ]);

        $campaignCreatorId = isset($data['campaign_creator_id']) ? (int) $data['campaign_creator_id'] : null;
        $key = MetricsSyncStatus::campaignKey($campaign->id, $campaignCreatorId);

        if (! MetricsSyncStatus::busy($key)) {
            MetricsSyncStatus::put($key, MetricsSyncStatus::QUEUED);
            $job = new SyncCampaignPostMetricsJob(
                $campaign->id,
                $campaignCreatorId,
                (bool) ($data['force'] ?? false),
            );
            if (app()->runningUnitTests()) {
                dispatch_sync($job);
            } else {
                dispatch($job)->afterResponse();
            }
        }

        return $this->postMetricsJobResponse($campaign, $key);
    }

    public function postMetricsStatus(Request $request, Campaign $campaign): JsonResponse
    {
        $this->assertCanManage($request, $campaign);

        $campaignCreatorId = $request->integer('campaign_creator_id') ?: null;
        $key = MetricsSyncStatus::campaignKey($campaign->id, $campaignCreatorId);

        return $this->postMetricsJobResponse($campaign, $key);
    }

    private function postMetricsJobResponse(Campaign $campaign, string $key): JsonResponse
    {
        $state = MetricsSyncStatus::get($key) ?? ['status' => MetricsSyncStatus::QUEUED];
        $status = (string) ($state['status'] ?? MetricsSyncStatus::QUEUED);

        if ($status === MetricsSyncStatus::FAILED) {
            return response()->json([
                'status' => $status,
                'message' => $state['message'] ?? __('auth.post_metrics_unavailable'),
            ], 422);
        }

        if ($status !== MetricsSyncStatus::DONE) {
            return response()->json(['status' => $status], 202);
        }

        $campaign->load(['company', 'briefing', 'deliverable', 'creatorGroups', 'campaignCreators.creator', 'campaignCreators.barterShipment', 'campaignCreators.content', 'campaignCreators.demands']);
        $campaign->loadCount([
            'campaignCreators as pending_applications_count' => fn ($q) => $q->where('application_status', ApplicationStatus::Pending),
            'campaignCreators as approved_creators_count' => fn ($q) => $q->where('application_status', ApplicationStatus::Approved),
        ]);

        return response()->json([
            'status' => $status,
            'data' => new CampaignResource($campaign),
            'sync' => $state['sync'] ?? [],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validatedCampaign($request);
        $groupIds = array_key_exists('creator_group_ids', $data) ? $data['creator_group_ids'] : null;
        unset($data['creator_group_ids']);
        $campaign = DB::transaction(function () use ($data, $groupIds) {
            $briefing = $data['briefing'] ?? [];
            $deliverables = $data['deliverables'] ?? [];
            unset($data['briefing'], $data['deliverables']);
            $campaign = Campaign::query()->create($data);
            $campaign->briefing()->create($briefing);
            $campaign->deliverable()->create($deliverables);
            if (is_array($groupIds)) {
                $this->syncCreatorGroups($campaign, $groupIds);
            }

            return $campaign;
        });

        $campaign->load(['company', 'briefing', 'deliverable', 'landingPage', 'creatorGroups', 'program', 'programLevel', 'programLevelCategory']);
        if ($campaign->isPendingAgency()) {
            $this->notifyAgencyReview($campaign);
            $this->mail->campaignPendingAgency($campaign);
        } else {
            $this->mail->campaignVisible($campaign);
        }

        return response()->json(['data' => new CampaignResource($campaign)], 201);
    }

    public function update(Request $request, Campaign $campaign): JsonResponse
    {
        $this->assertCanManage($request, $campaign);
        $previousStatus = $campaign->status;
        $wasBenefitCoupon = (bool) $campaign->is_benefit_coupon;
        $wasBarter = (bool) $campaign->is_barter;
        $data = $this->validatedCampaign($request, false);
        $hasGroups = array_key_exists('creator_group_ids', $data);
        $groupIds = $hasGroups ? $data['creator_group_ids'] : null;
        unset($data['creator_group_ids']);
        if (
            array_key_exists('company_id', $data)
            && $data['company_id']
            && (int) $data['company_id'] !== (int) $campaign->company_id
        ) {
            Company::assertApproved((int) $data['company_id']);
        }
        DB::transaction(function () use ($campaign, $data, $hasGroups, $groupIds) {
            $briefing = $data['briefing'] ?? null;
            $deliverables = $data['deliverables'] ?? null;
            unset($data['briefing'], $data['deliverables']);
            $companyChanged = array_key_exists('company_id', $data)
                && (int) $data['company_id'] !== (int) $campaign->company_id;
            $campaign->fill($data)->save();
            if (is_array($briefing)) {
                $campaign->briefing()->updateOrCreate(['campaign_id' => $campaign->id], $briefing);
            }
            if (is_array($deliverables)) {
                $campaign->deliverable()->updateOrCreate(['campaign_id' => $campaign->id], $deliverables);
                $campaign->unsetRelation('deliverable');
                $campaign->unsetRelation('campaignCreators');
                $this->demands->syncCampaign($campaign);
            }
            if ($hasGroups) {
                $this->syncCreatorGroups($campaign, is_array($groupIds) ? $groupIds : []);
            } elseif ($companyChanged) {
                $stale = $campaign->creatorGroups()
                    ->where('creator_groups.company_id', '!=', $campaign->company_id)
                    ->pluck('creator_groups.id');
                $campaign->creatorGroups()->detach($stale);
            }
        });

        $campaign = $campaign->fresh()->load(['company', 'briefing', 'deliverable', 'landingPage', 'creatorGroups', 'program', 'programLevel', 'programLevelCategory', 'campaignCreators.creator', 'campaignCreators.barterShipment']);
        if ($campaign->is_barter || $wasBarter) {
            $this->barterShipments->syncCampaign($campaign);
        }
        $this->coupons->syncCampaign($campaign, $campaign->is_benefit_coupon && ! $wasBenefitCoupon);
        $this->notifyReleasedIfNeeded($campaign, $previousStatus);
        $this->syncCampaignApprovedLimit($campaign, false);

        return response()->json(['data' => new CampaignResource($campaign)]);
    }

    public function approveAgency(Request $request, Campaign $campaign): JsonResponse
    {
        abort_unless($campaign->isPendingAgency(), 422, __('auth.agency_approval_not_pending'));
        $data = $request->validate([
            'agency_fee_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
        ]);
        $previousStatus = $campaign->status;
        $percent = array_key_exists('agency_fee_percent', $data) && $data['agency_fee_percent'] !== null
            ? (float) $data['agency_fee_percent']
            : (float) ($campaign->agency_fee_percent ?? Campaign::DEFAULT_AGENCY_FEE_PERCENT);
        $campaign->update([
            'status' => CampaignStatus::Briefing,
            ...Campaign::feeSplit((float) $campaign->total_budget, $percent),
        ]);
        $campaign->load(['company', 'briefing', 'deliverable', 'creatorGroups', 'campaignCreators.creator', 'campaignCreators.barterShipment']);
        $this->notifyReleasedIfNeeded($campaign, $previousStatus);
        foreach ($campaign->campaignCreators as $row) {
            if ($row->application_status === ApplicationStatus::Approved) {
                $row->setRelation('campaign', $campaign);
                $this->finance->ensureCampaignPayment($row);
            }
        }
        $this->syncCampaignApprovedLimit($campaign, false);

        return response()->json(['data' => new CampaignResource($campaign)]);
    }

    public function destroy(Request $request, Campaign $campaign): JsonResponse
    {
        $this->assertCanManage($request, $campaign);
        abort_unless($request->user()->canPublishWithoutApproval(), 403, __('auth.forbidden_permission'));
        $campaign->delete();

        return response()->json(['message' => __('auth.campaign_removed')]);
    }

    public function apply(Request $request, Campaign $campaign): JsonResponse
    {
        $user = $request->user();
        $creator = $user->creator;
        abort_unless($creator, 403, __('auth.creators_only_apply'));
        abort_unless($creator->status === CreatorStatus::Active, 403, __('auth.creator_must_be_approved'));
        abort_if($campaign->isPendingAgency(), 403, __('auth.campaign_awaiting_agency'));
        abort_if($campaign->is_secret, 403, __('auth.campaign_invite_only'));
        abort_unless(
            $creator->contractAcceptances()->exists(),
            403,
            __('auth.creator_must_accept_contract'),
        );
        $campaign->loadMissing('company');
        abort_unless(
            $creator->canAccessCompanyCountry($campaign->company),
            403,
            __('auth.campaign_country_restricted'),
        );
        abort_unless(
            $campaign->matchesCreatorLocation($creator),
            403,
            __('auth.campaign_city_restricted'),
        );
        $this->assertCreatorEligibility($campaign, $creator);
        abort_unless(
            $campaign->matchesCreatorOrigin($creator),
            403,
            $this->landingRestrictionMessage($campaign),
        );
        $this->assertCreatorAudience($campaign, $creator);
        $existingParticipation = CampaignCreator::query()
            ->where('campaign_id', $campaign->id)
            ->where('creator_id', $creator->id)
            ->first();
        if ($existingParticipation?->application_status !== ApplicationStatus::Approved) {
            $this->trainingGate->assertClear((int) $campaign->company_id, (int) $creator->id);
        }

        $data = $request->validate([
            'notes' => ['nullable', 'string'],
            'delivery_type' => ['nullable', 'string', 'max:80'],
            'custom_contract_accepted' => ['sometimes', 'boolean'],
        ]);
        $acceptedCustom = $request->boolean('custom_contract_accepted');

        $row = DB::transaction(function () use ($campaign, $creator, $data, $acceptedCustom) {
            $locked = Campaign::query()->lockForUpdate()->findOrFail($campaign->id);
            $existing = CampaignCreator::query()
                ->where('campaign_id', $locked->id)
                ->where('creator_id', $creator->id)
                ->lockForUpdate()
                ->first();
            $alreadyOpen = $existing !== null
                && in_array($existing->application_status, [ApplicationStatus::Pending, ApplicationStatus::Approved], true);
            abort_unless(
                $alreadyOpen || $locked->isAcceptingApplications(),
                403,
                $locked->approvedCreatorsLimitReached(true)
                    ? __('auth.campaign_approved_limit_full')
                    : __('auth.campaign_budget_full'),
            );

            $payload = [
                'notes' => $data['notes'] ?? null,
                'amount' => (float) ($existing?->amount ?? 0) > 0
                    ? $existing->amount
                    : $this->defaultCreatorAmount($locked, $creator),
                'delivery_type' => $data['delivery_type'] ?? 'ugc',
                'application_status' => ApplicationStatus::Pending,
                'delivery_status' => DeliveryStatus::Pending,
            ];
            if ($locked->requiresCustomContract()) {
                abort_unless(
                    $existing?->custom_contract_accepted_at || $acceptedCustom,
                    403,
                    __('auth.creator_must_accept_campaign_contract'),
                );
                $payload['custom_contract_accepted_at'] = $existing?->custom_contract_accepted_at ?? now();
            }

            return CampaignCreator::query()->updateOrCreate(
                ['campaign_id' => $locked->id, 'creator_id' => $creator->id],
                $payload,
            );
        });

        $this->notifications->notifyAdmins(
            'Nova candidatura',
            "{$creator->artistic_name} se candidatou à campanha {$campaign->name}.",
            NotificationType::Application,
            '/campaigns/'.$campaign->id,
            ['campaign_id' => $campaign->id, 'creator_id' => $creator->id],
        );

        $this->mail->creatorApplied($campaign, $creator);

        return response()->json(['data' => new CampaignCreatorResource($row->load('creator'))], 201);
    }

    public function updateParticipation(Request $request, CampaignCreator $campaignCreator): JsonResponse
    {
        $data = $request->validate([
            'application_status' => ['nullable', Rule::enum(ApplicationStatus::class)],
            'favorited' => ['sometimes', 'boolean'],
            'delivery_status' => ['nullable', Rule::enum(DeliveryStatus::class)],
            'script_status' => ['nullable', Rule::enum(StageApprovalStatus::class)],
            'video_status' => ['nullable', Rule::enum(StageApprovalStatus::class)],
            'rejection_reason' => ['nullable', 'string'],
            'revision_details' => ['nullable', 'string'],
            'script_feedback' => ['nullable', 'string'],
            'video_feedback' => ['nullable', 'string'],
            'amount' => ['nullable', 'numeric'],
            'delivery_type' => ['nullable', 'string'],
            'deliverables' => ['sometimes', 'nullable', 'array'],
            'deliverables.reels' => ['nullable', 'integer', 'min:0', 'max:50'],
            'deliverables.stories' => ['nullable', 'integer', 'min:0', 'max:50'],
            'deliverables.tiktok' => ['nullable', 'integer', 'min:0', 'max:50'],
            'deliverables.ugc' => ['nullable', 'integer', 'min:0', 'max:50'],
            'deliverables.posts' => ['nullable', 'integer', 'min:0', 'max:50'],
            'deliverables.youtube' => ['nullable', 'integer', 'min:0', 'max:50'],
            'deliverables.live_instagram' => ['nullable', 'integer', 'min:0', 'max:50'],
            'deliverables.live_tiktok' => ['nullable', 'integer', 'min:0', 'max:50'],
            'deliverables.live_youtube' => ['nullable', 'integer', 'min:0', 'max:50'],
            'deliverables.live_meli' => ['nullable', 'integer', 'min:0', 'max:50'],
            'payment_status' => ['nullable', Rule::enum(PaymentStatus::class)],
            'payment_date' => ['nullable', 'date', 'required_if:payment_status,scheduled'],
            'signature_status' => ['nullable', Rule::enum(SignatureStatus::class)],
            'delivery_date' => ['nullable', 'date'],
            'post_date' => ['nullable', 'date'],
            'additional_briefing' => ['nullable', 'string', 'max:5000'],
            'demand_id' => ['nullable', 'integer'],
            'pauta' => ['nullable', 'string', 'max:5000'],
            'demand_pautas' => ['sometimes', 'array'],
            'demand_pautas.*.id' => ['required', 'integer'],
            'demand_pautas.*.pauta' => ['nullable', 'string', 'max:5000'],
            'script' => ['nullable', 'string'],
            'script_file_url' => ['nullable', 'string', 'max:2048'],
            'script_file_name' => ['nullable', 'string', 'max:255'],
            'video_url' => ['nullable', 'string', 'max:2048'],
            'video_file_size' => ['nullable', 'integer', 'min:0'],
            'image_url' => ['nullable', 'string', 'max:2048'],
            'published_link' => ['nullable', 'string', 'max:2048'],
            'revert_publication' => ['sometimes', 'boolean'],
            ...ContentReaction::rules(),
        ]);

        $campaignCreator->loadMissing('campaign');
        abort_unless($campaignCreator->campaign, 404);
        $data = $this->authorizeParticipationUpdate($request, $campaignCreator, $data);
        $demandPautas = is_array($data['demand_pautas'] ?? null) ? $data['demand_pautas'] : null;
        unset($data['demand_pautas']);
        if ($demandPautas) {
            $this->applyDemandPautas($campaignCreator, $demandPautas);
        } elseif (array_key_exists('pauta', $data) && ! empty($data['demand_id'])) {
            $this->applyDemandPautas($campaignCreator, [[
                'id' => $data['demand_id'],
                'pauta' => $data['pauta'],
            ]]);
        }
        if (array_keys($data) === ['favorited']) {
            abort_unless(in_array($request->user()?->role, [UserRole::Admin, UserRole::Company], true), 403);
            $campaignCreator->forceFill(['favorited' => (bool) $data['favorited']])->save();

            return response()->json([
                'data' => new CampaignCreatorResource($campaignCreator->fresh()->load(['creator', 'content', 'campaign', 'demands'])),
            ]);
        }
        if (CreatorPrivacy::hidesCreatorValues($request->user())) {
            unset($data['amount']);
        }
        $updatesDeliverables = array_key_exists('deliverables', $data);
        $normalizedDeliverables = $updatesDeliverables
            ? $this->demands->normalizeDeliverables(is_array($data['deliverables'] ?? null) ? $data['deliverables'] : null)
            : null;
        unset($data['deliverables']);
        if ($updatesDeliverables) {
            $this->demands->assertQuota($campaignCreator, $normalizedDeliverables);
        }
        $data = SafeHttpUrl::validateFields($data, ['video_url', 'image_url', 'published_link', 'script_file_url']);

        $contentFields = array_intersect_key($data, array_flip(['script', 'script_file_url', 'script_file_name', 'video_url', 'video_file_size', 'image_url', 'published_link']));
        unset($data['script'], $data['script_file_url'], $data['script_file_name'], $data['video_url'], $data['video_file_size'], $data['image_url'], $data['published_link']);

        $this->demands->syncCreator($campaignCreator);
        $demandId = isset($data['demand_id']) ? (int) $data['demand_id'] : 0;
        unset($data['demand_id']);
        $demand = null;
        if ($demandId > 0) {
            $demand = CampaignDemand::query()
                ->where('campaign_creator_id', $campaignCreator->id)
                ->findOrFail($demandId);
        }

        if ($request->boolean('revert_publication')) {
            if ($campaignCreator->demands()->exists() && ! $demand) {
                throw ValidationException::withMessages([
                    'demand_id' => __('auth.campaign_demand_required'),
                ]);
            }
            if ($demand) {
                abort_unless(PublicationRevert::demandIsConcluded($demand), 422, __('auth.publication_not_concluded'));
                PublicationRevert::demand($demand);
                $demand->loadMissing('campaignCreator');
                if ($demand->campaignCreator) {
                    $this->demands->rollup($demand->campaignCreator);
                }
            } else {
                abort_unless(PublicationRevert::creatorIsConcluded($campaignCreator), 422, __('auth.publication_not_concluded'));
                PublicationRevert::creator($campaignCreator);
            }

            return response()->json([
                'data' => new CampaignCreatorResource($campaignCreator->fresh()->load(['creator', 'content', 'campaign', 'demands'])),
            ]);
        }
        unset($data['revert_publication']);

        $touchesDemandContent = $contentFields !== []
            || array_key_exists('pauta', $data)
            || array_key_exists('script_status', $data)
            || array_key_exists('video_status', $data)
            || array_key_exists('script_feedback', $data)
            || array_key_exists('video_feedback', $data)
            || array_key_exists('revision_details', $data)
            || array_key_exists('script_liked', $data)
            || array_key_exists('script_reaction', $data)
            || array_key_exists('video_liked', $data)
            || array_key_exists('video_reaction', $data);
        $updatesDeliveryStatus = array_key_exists('delivery_status', $data);
        if ($campaignCreator->demands()->exists() && ! $demand && ($touchesDemandContent || $updatesDeliveryStatus)) {
            $castingDecision = array_key_exists('application_status', $data) && ! $touchesDemandContent;
            if (! $castingDecision) {
                throw ValidationException::withMessages([
                    'demand_id' => __('auth.campaign_demand_required'),
                ]);
            }
            unset($data['delivery_status']);
        }

        $demandAttributes = $contentFields;
        $previousPauta = trim((string) ($demand?->pauta ?? ''));
        if ($demand) {
            foreach (['pauta', 'script_status', 'video_status', 'delivery_status', 'script_feedback', 'video_feedback', 'revision_details', 'script_liked', 'script_reaction', 'video_liked', 'video_reaction'] as $key) {
                if (array_key_exists($key, $data)) {
                    $demandAttributes[$key] = $data[$key];
                    unset($data[$key]);
                }
            }
        }

        $approvedStatus = ApplicationStatus::Approved->value;
        $nextStatus = isset($data['application_status'])
            ? ($data['application_status'] instanceof ApplicationStatus ? $data['application_status']->value : $data['application_status'])
            : null;
        if ($nextStatus === $approvedStatus && (! array_key_exists('amount', $data) || $data['amount'] === null) && (float) ($campaignCreator->amount ?? 0) <= 0) {
            $campaignCreator->loadMissing('creator');
            $data['amount'] = $this->defaultCreatorAmount($campaignCreator->campaign, $campaignCreator->creator);
        }

        if (NotificationService::is($data['script_status'] ?? null, StageApprovalStatus::Submitted)) {
            $data['script_submitted_at'] = now();
        }
        if (NotificationService::is($data['video_status'] ?? null, StageApprovalStatus::Submitted)) {
            $data['video_submitted_at'] = now();
        }

        $nextPayment = $data['payment_status'] ?? null;
        $nextPaymentValue = $nextPayment instanceof PaymentStatus ? $nextPayment->value : $nextPayment;
        if ($nextPaymentValue !== null) {
            abort_unless(in_array($request->user()?->role, [UserRole::Admin, UserRole::Company], true), 403);
        }
        if (in_array($nextPaymentValue, [PaymentStatus::Paid->value, PaymentStatus::Scheduled->value], true)
            && ! $this->contentReadyForPayment($campaignCreator, $demand ? $demandAttributes : $data, $demand)) {
            throw ValidationException::withMessages([
                'payment_status' => __('auth.payment_requires_approved_content'),
            ]);
        }
        if ($nextPaymentValue === PaymentStatus::Paid->value && empty($data['payment_date'])) {
            $data['payment_date'] = now()->toDateString();
        }
        if (in_array($nextPaymentValue, [PaymentStatus::Paid->value, PaymentStatus::Scheduled->value], true)) {
            $financePayment = $this->finance->ensureCampaignPayment($campaignCreator);
            if ($financePayment) {
                throw ValidationException::withMessages([
                    'payment_status' => __('auth.finance_invoice_required'),
                ]);
            }
        }

        if (array_key_exists('additional_briefing', $data)) {
            $effectiveStatus = $nextStatus ?? $campaignCreator->application_status?->value;
            if ($effectiveStatus !== $approvedStatus) {
                throw ValidationException::withMessages([
                    'additional_briefing' => __('auth.additional_briefing_requires_allocation'),
                ]);
            }
            $data['additional_briefing'] = trim((string) ($data['additional_briefing'] ?? '')) ?: null;
        }

        $reactionChanges = [];
        if (! $demand) {
            $data = ContentReaction::prepare($campaignCreator, $data, $reactionChanges);
        }

        $previousBriefing = trim((string) ($campaignCreator->additional_briefing ?? ''));
        $movementBefore = [
            'script_status' => $campaignCreator->script_status,
            'video_status' => $campaignCreator->video_status,
            'delivery_status' => $campaignCreator->delivery_status,
        ];
        $wasApproved = $campaignCreator->application_status === ApplicationStatus::Approved;
        $becomingApproved = $nextStatus === $approvedStatus && ! $wasApproved;
        $leavingApproved = $wasApproved && $nextStatus !== null && $nextStatus !== $approvedStatus;
        if ($becomingApproved) {
            $this->trainingGate->assertClear((int) $campaignCreator->campaign->company_id, (int) $campaignCreator->creator_id);
        }

        DB::transaction(function () use ($campaignCreator, $data, $becomingApproved, $leavingApproved, $updatesDeliverables, $normalizedDeliverables) {
            $locked = Campaign::query()->lockForUpdate()->findOrFail($campaignCreator->campaign_id);
            $wasFull = $locked->approvedCreatorsLimitReached(true);
            if ($becomingApproved && $wasFull) {
                abort(422, __('auth.campaign_approved_limit_full'));
            }

            if ($updatesDeliverables) {
                $campaignCreator->deliverables = $normalizedDeliverables;
                $campaignCreator->loadMissing('campaign.deliverable');
                $label = $this->demands->deliveryTypeLabel($normalizedDeliverables, $campaignCreator->campaign?->deliverable);
                $campaignCreator->delivery_type = $label !== '' ? $label : null;
            }
            $campaignCreator->fill($data)->save();
            $campaignCreator->setRelation('campaign', $locked);
            if ($becomingApproved || ($leavingApproved && $wasFull)) {
                $this->syncCampaignApprovedLimit($locked, $leavingApproved && $wasFull);
            }
        });

        if ($becomingApproved) {
            $freshParticipation = $campaignCreator->fresh();
            $this->demands->syncCreator($freshParticipation);
            if ($freshParticipation?->demands()->exists()) {
                $this->demands->rollup($freshParticipation);
            }
            $freshParticipation?->loadMissing(['creator', 'campaign']);
            if ($freshParticipation) {
                $this->barterShipments->syncParticipation($freshParticipation);
            }
            if ($freshParticipation?->creator && $freshParticipation->campaign) {
                $this->coupons->issue($freshParticipation->campaign, $freshParticipation->creator);
            }
            if ($freshParticipation) {
                $this->finance->ensureCampaignPayment($freshParticipation);
            }
        } elseif ($leavingApproved) {
            $this->barterShipments->syncParticipation($campaignCreator->fresh() ?? $campaignCreator);
        } elseif ($updatesDeliverables) {
            $this->demands->syncCreator($campaignCreator->fresh());
        }

        if ($demand) {
            $demandAttributes = $this->demands->storeBriefInsteadOfEmptyRevision($demand, $demandAttributes);
            $demandAttributes = ContentReaction::prepare($demand, $demandAttributes, $reactionChanges);
            $this->demands->fillSubmission($demand, $demandAttributes);
        } elseif ($contentFields) {
            CampaignCreatorContent::query()->updateOrCreate(
                ['campaign_creator_id' => $campaignCreator->id],
                $contentFields,
            );
        }

        $campaignCreator->unsetRelation('content');
        $campaignCreator->unsetRelation('demands');
        $campaignCreator->load(['content', 'demands']);

        $tracksMovement = ! $demand && (
            array_key_exists('script_status', $data)
            || array_key_exists('video_status', $data)
            || array_key_exists('delivery_status', $data)
        );
        if ($tracksMovement) {
            $content = $campaignCreator->content
                ?? CampaignCreatorContent::query()->firstOrCreate(['campaign_creator_id' => $campaignCreator->id]);
            DeliveryMovements::capture($content, array_merge($data, $contentFields), $movementBefore);
            if ($content->isDirty()) {
                $content->save();
                $campaignCreator->setRelation('content', $content);
            }
        }

        if (! $demand && Schema::hasColumn('campaign_creator_contents', 'revision_history')) {
            if (NotificationService::is($data['script_status'] ?? null, StageApprovalStatus::Revision)) {
                $content = $campaignCreator->content
                    ?? CampaignCreatorContent::query()->firstOrCreate(['campaign_creator_id' => $campaignCreator->id]);
                RevisionHistory::append(
                    $content,
                    'script',
                    (string) ($data['script_feedback'] ?? $data['revision_details'] ?? ''),
                );
                $content->save();
            }

            if (NotificationService::is($data['video_status'] ?? null, StageApprovalStatus::Revision)) {
                $content = $campaignCreator->content
                    ?? CampaignCreatorContent::query()->firstOrCreate(['campaign_creator_id' => $campaignCreator->id]);
                RevisionHistory::append(
                    $content,
                    'video',
                    (string) ($data['video_feedback'] ?? $data['revision_details'] ?? ''),
                );
                $content->save();
            }
        }

        if (! $demand && NotificationService::is($data['script_status'] ?? null, StageApprovalStatus::Submitted)) {
            $content = $campaignCreator->content
                ?? CampaignCreatorContent::query()->firstOrCreate(['campaign_creator_id' => $campaignCreator->id]);
            SubmissionVersioning::append($content, 'script', [
                'script' => $content->script,
                'script_file_url' => $content->script_file_url,
                'script_file_name' => $content->script_file_name,
            ]);
        }

        if (! $demand && NotificationService::is($data['video_status'] ?? null, StageApprovalStatus::Submitted)) {
            $content = $campaignCreator->content
                ?? CampaignCreatorContent::query()->firstOrCreate(['campaign_creator_id' => $campaignCreator->id]);
            if ($content->video_url) {
                SubmissionVersioning::append($content, 'video', [
                    'video_url' => $content->video_url,
                    'video_file_size' => $content->video_file_size,
                ]);
            }
        }

        $campaignCreator->loadMissing(['creator.user', 'campaign', 'content', 'demands']);
        $notifyData = $demand ? array_merge($data, $demandAttributes) : $data;
        $this->notifyParticipationChange($campaignCreator, $notifyData);
        ContentReaction::notify(
            $this->notifications,
            (int) $campaignCreator->creator_id,
            $demand?->label() ?? ($campaignCreator->campaign?->name ?? ''),
            '/creators/'.$campaignCreator->creator_id.'?tab=campaigns',
            $reactionChanges,
            ['campaign_id' => (int) $campaignCreator->campaign_id],
        );
        $this->notifyAdditionalBriefing($campaignCreator, $data, $previousBriefing);
        $this->notifyDemandPauta($campaignCreator, $demand, $demandAttributes, $previousPauta);

        return response()->json(['data' => new CampaignCreatorResource($campaignCreator->fresh()->load(['creator', 'content', 'campaign', 'demands']))]);
    }

    public function destroyParticipation(Request $request, CampaignCreator $campaignCreator): JsonResponse
    {
        $campaignCreator->loadMissing('campaign');
        abort_unless($campaignCreator->campaign, 404);
        $this->assertCanManage($request, $campaignCreator->campaign);
        $wasApproved = $campaignCreator->application_status === ApplicationStatus::Approved;
        DB::transaction(function () use ($campaignCreator, $wasApproved) {
            $locked = Campaign::query()->lockForUpdate()->findOrFail($campaignCreator->campaign_id);
            $wasFull = $wasApproved && $locked->approvedCreatorsLimitReached(true);
            $campaignCreator->delete();
            if ($wasFull) {
                $this->syncCampaignApprovedLimit($locked, true);
            }
        });
        $this->coupons->release((int) $campaignCreator->campaign_id, (int) $campaignCreator->creator_id);

        return response()->json(['message' => __('auth.creator_removed')]);
    }

    public function assign(Request $request, Campaign $campaign): JsonResponse
    {
        $data = $request->validate([
            'creator_id' => ['required', 'exists:creators,id'],
            'amount' => ['nullable', 'numeric'],
            'delivery_type' => ['nullable', 'string'],
            'invite' => ['sometimes', 'boolean'],
        ]);

        if (CreatorPrivacy::hidesCreatorValues($request->user())) {
            unset($data['amount']);
        }

        $creator = Creator::query()->findOrFail($data['creator_id']);
        $this->assertCreatorEligibility($campaign, $creator, true);
        $existingParticipation = CampaignCreator::query()
            ->where('campaign_id', $campaign->id)
            ->where('creator_id', $creator->id)
            ->first();
        $inviting = $request->boolean('invite');
        $alreadyClear = $inviting
            ? in_array($existingParticipation?->application_status, [ApplicationStatus::Invited, ApplicationStatus::Approved], true)
            : $existingParticipation?->application_status === ApplicationStatus::Approved;
        if (! $alreadyClear) {
            $this->trainingGate->assertClear((int) $campaign->company_id, (int) $creator->id);
        }

        if ($inviting) {
            return $this->inviteCreator($campaign, $creator, $data);
        }

        $shouldNotify = false;
        $row = DB::transaction(function () use ($campaign, $creator, $data, &$shouldNotify) {
            $locked = Campaign::query()->lockForUpdate()->findOrFail($campaign->id);
            $existing = CampaignCreator::query()
                ->where('campaign_id', $locked->id)
                ->where('creator_id', $data['creator_id'])
                ->lockForUpdate()
                ->first();
            $alreadyApproved = $existing?->application_status === ApplicationStatus::Approved;
            if (! $alreadyApproved && $locked->approvedCreatorsLimitReached(true)) {
                abort(422, __('auth.campaign_approved_limit_full'));
            }

            $created = CampaignCreator::query()->updateOrCreate(
                ['campaign_id' => $locked->id, 'creator_id' => $data['creator_id']],
                [
                    'amount' => array_key_exists('amount', $data) && $data['amount'] !== null
                        ? $data['amount']
                        : ((float) ($existing?->amount ?? 0) > 0
                            ? $existing->amount
                            : $this->defaultCreatorAmount($locked, $creator)),
                    'delivery_type' => $data['delivery_type'] ?? 'ugc',
                    'application_status' => ApplicationStatus::Approved,
                    'delivery_status' => DeliveryStatus::Pending,
                ],
            );
            if (! $alreadyApproved) {
                $this->syncCampaignApprovedLimit($locked, false);
            }
            $created->setRelation('campaign', $locked);
            $shouldNotify = ! $alreadyApproved;
            $this->demands->syncCreator($created->fresh());

            return $created;
        });

        $row->loadMissing('creator');
        if ($row->application_status === ApplicationStatus::Approved) {
            $this->barterShipments->syncParticipation($row);
            $this->finance->ensureCampaignPayment($row);
        }
        if ($row->creator && $row->application_status === ApplicationStatus::Approved) {
            $this->coupons->issue($campaign->fresh(), $row->creator, $shouldNotify);
        }

        if ($shouldNotify && ! $campaign->isPendingAgency()) {
            $this->notifications->notifyCreator((int) $data['creator_id'], [
                'campaign_id' => $campaign->id,
                'title' => __('auth.campaign_assigned_title'),
                'message' => __('auth.campaign_assigned', ['name' => $campaign->name]),
                'type' => NotificationType::Approval,
                'link' => '/creators/'.$data['creator_id'].'?tab=campaigns',
            ]);
            $row->loadMissing('creator.user');
            if ($row->creator) {
                $this->mail->campaignAssigned($campaign->loadMissing('company'), $row->creator);
                $this->mail->applicationDecided($row, true);
            }
        }

        return response()->json(['data' => new CampaignCreatorResource($row->load(['creator', 'demands']))], 201);
    }

    public function respondInvitation(Request $request, Campaign $campaign): JsonResponse
    {
        $user = $request->user();
        $creator = $user->creator;
        abort_unless($user->role === UserRole::Creator && $creator, 403, __('auth.forbidden'));
        abort_unless($creator->status === CreatorStatus::Active, 403, __('auth.creator_must_be_approved'));
        abort_unless(
            $creator->contractAcceptances()->exists(),
            403,
            __('auth.creator_must_accept_contract'),
        );
        abort_if($campaign->isPendingAgency(), 403, __('auth.campaign_awaiting_agency'));

        $data = $request->validate([
            'decision' => ['required', Rule::in(['accept', 'decline'])],
            'custom_contract_accepted' => ['sometimes', 'boolean'],
        ]);

        $row = CampaignCreator::query()
            ->where('campaign_id', $campaign->id)
            ->where('creator_id', $creator->id)
            ->first();
        abort_unless(
            $row && $row->application_status === ApplicationStatus::Invited,
            403,
            __('auth.campaign_invite_missing'),
        );

        if ($data['decision'] === 'decline') {
            $row->forceFill(['application_status' => ApplicationStatus::Declined])->save();
            $this->notifyInviteDecision($campaign, $creator, false);

            return response()->json([
                'data' => new CampaignCreatorResource($row->fresh()->load(['creator', 'campaign'])),
            ]);
        }

        $this->trainingGate->assertClear((int) $campaign->company_id, (int) $creator->id);
        $this->assertCreatorEligibility($campaign, $creator);
        $campaign->loadMissing('company');
        abort_unless(
            $creator->canAccessCompanyCountry($campaign->company),
            403,
            __('auth.campaign_country_restricted'),
        );
        $acceptedCustom = $request->boolean('custom_contract_accepted');
        if ($campaign->requiresCustomContract()) {
            abort_unless(
                $row->custom_contract_accepted_at || $acceptedCustom,
                403,
                __('auth.creator_must_accept_campaign_contract'),
            );
        }

        $row = DB::transaction(function () use ($campaign, $creator, $row) {
            $locked = Campaign::query()->lockForUpdate()->findOrFail($campaign->id);
            $current = CampaignCreator::query()->whereKey($row->id)->lockForUpdate()->firstOrFail();
            abort_unless($current->application_status === ApplicationStatus::Invited, 403, __('auth.campaign_invite_missing'));
            if ($locked->approvedCreatorsLimitReached(true)) {
                abort(422, __('auth.campaign_approved_limit_full'));
            }

            $payload = [
                'application_status' => ApplicationStatus::Approved,
                'amount' => (float) ($current->amount ?? 0) > 0
                    ? $current->amount
                    : $this->defaultCreatorAmount($locked, $creator),
                'delivery_status' => $current->delivery_status ?? DeliveryStatus::Pending,
            ];
            if ($locked->requiresCustomContract() && ! $current->custom_contract_accepted_at) {
                $payload['custom_contract_accepted_at'] = now();
            }
            $current->fill($payload)->save();
            $current->setRelation('campaign', $locked);
            $this->syncCampaignApprovedLimit($locked, false);
            $this->demands->syncCreator($current->fresh());

            return $current->fresh();
        });

        if ($row->application_status === ApplicationStatus::Approved) {
            $this->barterShipments->syncParticipation($row);
            $this->finance->ensureCampaignPayment($row);
            $row->loadMissing('creator');
            if ($row->creator) {
                $this->coupons->issue($campaign->fresh(), $row->creator, true);
            }
            $this->notifyInviteDecision($campaign, $creator, true);
        }

        return response()->json([
            'data' => new CampaignCreatorResource($row->load(['creator', 'campaign', 'demands'])),
        ]);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function inviteCreator(Campaign $campaign, Creator $creator, array $data): JsonResponse
    {
        $row = DB::transaction(function () use ($campaign, $creator, $data) {
            $locked = Campaign::query()->lockForUpdate()->findOrFail($campaign->id);
            $existing = CampaignCreator::query()
                ->where('campaign_id', $locked->id)
                ->where('creator_id', $creator->id)
                ->lockForUpdate()
                ->first();

            if ($existing?->application_status === ApplicationStatus::Approved) {
                $existing->setRelation('campaign', $locked);

                return $existing;
            }

            $created = CampaignCreator::query()->updateOrCreate(
                ['campaign_id' => $locked->id, 'creator_id' => $creator->id],
                [
                    'amount' => array_key_exists('amount', $data) && $data['amount'] !== null
                        ? $data['amount']
                        : ((float) ($existing?->amount ?? 0) > 0
                            ? $existing->amount
                            : $this->defaultCreatorAmount($locked, $creator)),
                    'delivery_type' => $data['delivery_type'] ?? $existing?->delivery_type ?? 'ugc',
                    'application_status' => ApplicationStatus::Invited,
                    'delivery_status' => DeliveryStatus::Pending,
                    'rejection_reason' => null,
                ],
            );
            $created->setRelation('campaign', $locked);

            return $created;
        });

        if ($row->application_status === ApplicationStatus::Invited) {
            $this->notifications->notifyCreator((int) $creator->id, [
                'campaign_id' => $campaign->id,
                'title' => __('auth.campaign_invited_title'),
                'message' => __('auth.campaign_invited', ['name' => $campaign->name]),
                'type' => NotificationType::Application,
                'link' => '/campaigns/'.$campaign->id,
            ]);
            $row->loadMissing('creator.user');
            if ($row->creator) {
                $this->mail->campaignInvited($campaign->loadMissing('company'), $row->creator);
            }
        }

        return response()->json(['data' => new CampaignCreatorResource($row->load(['creator', 'demands']))], 201);
    }

    private function notifyInviteDecision(Campaign $campaign, Creator $creator, bool $accepted): void
    {
        $name = $creator->artistic_name ?: $creator->full_name;
        $title = $accepted ? __('auth.campaign_invite_accepted_title') : __('auth.campaign_invite_declined_title');
        $message = $accepted
            ? __('auth.campaign_invite_accepted', ['creator' => $name, 'name' => $campaign->name])
            : __('auth.campaign_invite_declined', ['creator' => $name, 'name' => $campaign->name]);
        $type = $accepted ? NotificationType::Approval : NotificationType::Rejection;
        $link = '/campaigns/'.$campaign->id;

        $this->notifications->notifyAdmins($title, $message, $type, $link, [
            'campaign_id' => $campaign->id,
            'creator_id' => $creator->id,
        ]);
        if ($campaign->company_id) {
            $this->notifications->notifyCompany((int) $campaign->company_id, [
                'campaign_id' => $campaign->id,
                'creator_id' => $creator->id,
                'title' => $title,
                'message' => $message,
                'type' => $type,
                'link' => $link,
            ]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function validatedCampaign(Request $request, bool $creating = true): array
    {
        $user = $request->user();
        $rules = [
            'company_id' => [$creating && $user->role === UserRole::Admin ? 'required' : 'nullable', 'exists:companies,id'],
            'name' => [$creating ? 'required' : 'sometimes', 'string', 'max:255'],
            'objective' => ['nullable', 'string'],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date'],
            'delivery_date' => ['nullable', 'date'],
            'total_budget' => ['nullable', 'numeric'],
            'agency_fee' => ['nullable', 'numeric'],
            'agency_fee_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'creators_budget' => ['nullable', 'numeric'],
            'creator_cache' => [Rule::requiredIf(fn () => $creating && ! $request->boolean('is_barter') && ! $request->boolean('is_benefit_coupon') && ! CreatorPrivacy::hidesCreatorValues($user)), 'nullable', 'numeric', 'min:0'],
            'status' => ['nullable', Rule::enum(CampaignStatus::class)],
            'image_url' => ['nullable', 'string', 'max:2048'],
            'is_secret' => ['sometimes', 'boolean'],
            'is_direct_contract' => ['sometimes', 'boolean'],
            'is_barter' => ['sometimes', 'boolean'],
            'is_benefit_coupon' => ['sometimes', 'boolean'],
            'benefit_coupon_code' => ['nullable', 'string', 'max:40'],
            'benefit_discount_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'benefit_commission_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'limit_by_city' => ['sometimes', 'boolean'],
            'limit_by_age' => ['sometimes', 'boolean'],
            'min_age' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:120'],
            'max_age' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:120'],
            'max_approved_creators' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:10000'],
            'restrict_to_landing' => ['sometimes', 'boolean'],
            'company_landing_page_id' => ['sometimes', 'nullable', 'integer'],
            'creator_group_id' => ['sometimes', 'nullable', 'integer', 'exists:creator_groups,id'],
            'creator_program_id' => ['sometimes', 'nullable', 'integer', 'exists:creator_programs,id'],
            'creator_program_level_id' => ['sometimes', 'nullable', 'integer', 'exists:creator_program_levels,id'],
            'creator_program_level_category_id' => ['sometimes', 'nullable', 'integer', 'exists:creator_program_level_categories,id'],
            'creator_group_ids' => ['sometimes', 'array'],
            'creator_group_ids.*' => ['integer', 'distinct', 'exists:creator_groups,id'],
            'min_followers' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'max_followers' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'state' => ['nullable', 'string', 'max:12'],
            'city' => ['nullable', 'string', 'max:120'],
            'barter_details' => ['nullable', 'string'],
            'has_custom_contract' => ['sometimes', 'boolean'],
            'custom_contract_terms' => [
                Rule::requiredIf(fn () => $request->boolean('has_custom_contract')),
                'nullable',
                'string',
                'max:50000',
            ],
            'application_question' => ['nullable', 'string', 'max:2000'],
            'approval_flow' => ['nullable', Rule::enum(ApprovalFlowType::class)],
            'posting_profile' => ['nullable', Rule::enum(PostingProfile::class)],
            'briefing' => ['nullable', 'array'],
            'briefing.product' => ['nullable', 'string', 'max:10000'],
            'briefing.key_message' => ['nullable', 'string', 'max:10000'],
            'briefing.must_have' => ['nullable', 'string', 'max:10000'],
            'briefing.donts' => ['nullable', 'string', 'max:10000'],
            'briefing.cta' => ['nullable', 'string', 'max:255'],
            'briefing.hashtags' => ['nullable', 'string', 'max:255'],
            'briefing.link' => ['nullable', 'string', 'max:255'],
            'briefing.coupon' => ['nullable', 'string', 'max:255'],
            'briefing.attachments' => ['nullable', 'array'],
            'briefing.script_file_url' => ['nullable', 'string', 'max:2048'],
            'briefing.script_file_name' => ['nullable', 'string', 'max:255'],
            'deliverables' => ['nullable', 'array'],
        ];

        $data = $request->validate($rules);
        if (array_key_exists('application_question', $data)) {
            $question = trim((string) ($data['application_question'] ?? ''));
            $data['application_question'] = $question !== '' ? $question : null;
        }
        if (isset($data['briefing']) && is_array($data['briefing'])) {
            $data['briefing'] = SafeHttpUrl::validateFields($data['briefing'], ['link', 'script_file_url']);
        }
        if ($user->role === UserRole::Company) {
            $data['company_id'] = $user->actingCompanyId();
        }
        if ($creating) {
            abort_unless($data['company_id'] ?? null, 422, __('auth.company_not_linked'));
            Company::assertApproved((int) $data['company_id']);
        }
        $companyId = (int) ($data['company_id'] ?? $request->route('campaign')?->company_id);
        $company = $companyId ? Company::query()->find($companyId) : null;
        if ($creating || array_key_exists('company_id', $data)) {
            $data['currency'] = $company?->currencyCode() ?: Geo::DEFAULT_CURRENCY;
        }
        $data = $this->withLocationLimit($request, $data, $creating, $company);
        $data = $this->withAgeLimit($request, $data, $creating);
        $data = $this->withNetworkRange($request, $data, $creating);
        if ($creating && ! array_key_exists('restrict_to_landing', $data)) {
            $data['restrict_to_landing'] = false;
        }
        $data = $this->withLandingTarget($request, $data, $creating, $companyId);
        $data = $this->withCustomContract($request, $data);
        if (! $user->canPublishWithoutApproval()) {
            if ($creating) {
                $data['status'] = CampaignStatus::PendingAgency;
            } else {
                unset($data['status']);
            }
        } elseif ($creating) {
            $data['status'] ??= CampaignStatus::Briefing;
        }
        if ($creating) {
            $data['approval_flow'] ??= ApprovalFlowType::ScriptAndVideo;
            $data['posting_profile'] ??= PostingProfile::Creator;
        }

        if (CreatorPrivacy::hidesCreatorValues($user)) {
            unset($data['creator_cache'], $data['creators_budget']);
        }

        $data = $this->withBenefitCoupon($request, $data, $creating);

        return $this->withProgramChallenge(
            $request,
            $this->withChallengeLevel(
                $request,
                $this->withAgencyFeeSplit(
                    $data,
                    $creating ? null : $request->route('campaign'),
                    $user,
                ),
                $creating,
            ),
            $creating,
        );
    }

    /**
     * A challenge belongs to one level and stays visible only to people in it.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function withChallengeLevel(Request $request, array $data, bool $creating): array
    {
        $existing = $creating ? null : $request->route('campaign');
        $campaign = $existing instanceof Campaign ? $existing : null;
        $ownedId = $campaign?->creator_group_id ? (int) $campaign->creator_group_id : null;

        if (! $creating) {
            unset($data['creator_group_id']);
            if ($ownedId) {
                $data['creator_group_ids'] = [$ownedId];
            }

            return $data;
        }

        if (! array_key_exists('creator_group_id', $data) || $data['creator_group_id'] === null) {
            unset($data['creator_group_id']);

            return $data;
        }

        $group = CreatorGroup::query()->find((int) $data['creator_group_id']);
        $companyId = (int) ($data['company_id'] ?? 0);
        abort_unless(
            $group && (int) $group->company_id === $companyId,
            422,
            __('auth.creator_group_not_in_company'),
        );
        $data['creator_group_id'] = $group->id;
        $data['creator_group_ids'] = [$group->id];

        return $data;
    }

    /**
     * A program challenge stays on one program level, optionally on one content category.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function withProgramChallenge(Request $request, array $data, bool $creating): array
    {
        if (! $creating) {
            unset($data['creator_program_id'], $data['creator_program_level_id'], $data['creator_program_level_category_id']);

            return $data;
        }

        $levelId = array_key_exists('creator_program_level_id', $data) ? $data['creator_program_level_id'] : null;
        $categoryId = array_key_exists('creator_program_level_category_id', $data) ? $data['creator_program_level_category_id'] : null;
        if ($levelId === null && $categoryId === null) {
            unset($data['creator_program_id'], $data['creator_program_level_id'], $data['creator_program_level_category_id']);

            return $data;
        }

        abort_if(
            ! empty($data['creator_group_id']) || ! empty($data['creator_group_ids']),
            422,
            __('auth.creator_program_challenge_mixed'),
        );

        $level = CreatorProgramLevel::query()->with('program')->find((int) $levelId);
        $companyId = (int) ($data['company_id'] ?? 0);
        abort_unless(
            $level && (int) $level->program?->company_id === $companyId,
            422,
            __('auth.creator_program_level_invalid'),
        );
        abort_unless(
            $level->program?->status === \App\Enums\CreatorProgramStatus::Published,
            422,
            __('auth.creator_program_challenge_needs_publish'),
        );

        $category = null;
        if ($categoryId) {
            $category = CreatorProgramLevelCategory::query()->find((int) $categoryId);
            abort_unless(
                $category && (int) $category->creator_program_level_id === (int) $level->id,
                422,
                __('auth.creator_program_category_invalid'),
            );
        }

        $data['creator_program_id'] = (int) $level->creator_program_id;
        $data['creator_program_level_id'] = (int) $level->id;
        $data['creator_program_level_category_id'] = $category?->id;
        unset($data['creator_group_id'], $data['creator_group_ids']);

        return $data;
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function withBenefitCoupon(Request $request, array $data, bool $creating): array
    {
        $touches = $creating
            || $request->exists('is_benefit_coupon')
            || $request->exists('benefit_coupon_code')
            || $request->exists('benefit_discount_percent')
            || $request->exists('benefit_commission_percent')
            || $request->exists('is_barter');

        if (! $touches) {
            return $data;
        }

        $existing = $creating ? null : $request->route('campaign');
        $campaign = $existing instanceof Campaign ? $existing : null;
        $enabled = array_key_exists('is_benefit_coupon', $data)
            ? (bool) $data['is_benefit_coupon']
            : (bool) ($campaign?->is_benefit_coupon ?? false);
        $barter = array_key_exists('is_barter', $data)
            ? (bool) $data['is_barter']
            : (bool) ($campaign?->is_barter ?? false);

        if ($enabled && $barter) {
            throw ValidationException::withMessages([
                'is_benefit_coupon' => __('auth.benefit_coupon_exclusive'),
            ]);
        }

        if (! $enabled) {
            if ($creating || array_key_exists('is_benefit_coupon', $data)) {
                $data['is_benefit_coupon'] = false;
                $data['benefit_coupon_code'] = null;
                $data['benefit_discount_percent'] = null;
                $data['benefit_commission_percent'] = null;
            }

            return $data;
        }

        $rawCode = array_key_exists('benefit_coupon_code', $data)
            ? (string) $data['benefit_coupon_code']
            : (string) ($campaign?->benefit_coupon_code ?? '');
        $code = strtoupper((string) preg_replace('/\s+/', '', trim($rawCode)));
        $discount = $this->benefitPercent($data, 'benefit_discount_percent', $campaign);
        $commission = $this->benefitPercent($data, 'benefit_commission_percent', $campaign);

        if ($code !== '' && ! preg_match('/^[A-Z0-9][A-Z0-9-]{0,19}$/', $code)) {
            throw ValidationException::withMessages([
                'benefit_coupon_code' => __('auth.benefit_coupon_suffix'),
            ]);
        }

        if ($discount === null || $commission === null) {
            throw ValidationException::withMessages([
                'benefit_discount_percent' => __('auth.benefit_coupon_required'),
            ]);
        }

        if ($discount <= 0 || $discount > 100 || $commission <= 0 || $commission > 100) {
            throw ValidationException::withMessages([
                'benefit_discount_percent' => __('auth.benefit_coupon_percent_invalid'),
            ]);
        }

        $data['is_benefit_coupon'] = true;
        $data['is_barter'] = false;
        $data['benefit_coupon_code'] = $code !== '' ? $code : null;
        $data['benefit_discount_percent'] = $discount;
        $data['benefit_commission_percent'] = $commission;
        $data['total_budget'] = 0;
        $data['creator_cache'] = 0;

        return $data;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function benefitPercent(array $data, string $key, ?Campaign $campaign): ?float
    {
        if (array_key_exists($key, $data)) {
            if ($data[$key] === null || $data[$key] === '') {
                return null;
            }

            return round((float) $data[$key], 2);
        }

        $current = $campaign?->{$key};

        return $current === null ? null : round((float) $current, 2);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function withLandingTarget(Request $request, array $data, bool $creating, int $companyId): array
    {
        $existing = $creating ? null : $request->route('campaign');
        $campaign = $existing instanceof Campaign ? $existing : null;
        $landingId = array_key_exists('company_landing_page_id', $data) && $data['company_landing_page_id']
            ? (int) $data['company_landing_page_id']
            : null;

        if ($landingId) {
            $page = CompanyLandingPage::query()->whereKey($landingId)->where('company_id', $companyId)->first();
            abort_unless($page, 422, __('auth.landing_not_in_company'));
            $data['company_landing_page_id'] = $page->id;
            $data['restrict_to_landing'] = true;
        } elseif (array_key_exists('company_landing_page_id', $data)) {
            $data['company_landing_page_id'] = null;
        } elseif (
            $campaign?->company_landing_page_id
            && $companyId
            && (int) $campaign->company_id !== $companyId
        ) {
            $ownsPage = CompanyLandingPage::query()
                ->whereKey($campaign->company_landing_page_id)
                ->where('company_id', $companyId)
                ->exists();
            if (! $ownsPage) {
                $data['company_landing_page_id'] = null;
            }
        }

        if (array_key_exists('restrict_to_landing', $data) && ! $data['restrict_to_landing']) {
            $data['company_landing_page_id'] = null;
        }

        return $data;
    }

    /**
     * @param  list<int|string>  $groupIds
     */
    private function syncCreatorGroups(Campaign $campaign, array $groupIds): void
    {
        $ids = collect($groupIds)->map(fn ($id) => (int) $id)->unique()->filter()->values();
        $valid = CreatorGroup::query()
            ->where('company_id', $campaign->company_id)
            ->whereIn('id', $ids)
            ->pluck('id');
        abort_unless($valid->count() === $ids->count(), 422, __('auth.creator_group_not_in_company'));
        $campaign->creatorGroups()->sync($valid->all());
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function withNetworkRange(Request $request, array $data, bool $creating): array
    {
        if (! array_key_exists('min_followers', $data) && ! array_key_exists('max_followers', $data)) {
            return $data;
        }

        $existing = $creating ? null : $request->route('campaign');
        $campaign = $existing instanceof Campaign ? $existing : null;
        $min = array_key_exists('min_followers', $data) ? $data['min_followers'] : $campaign?->min_followers;
        $max = array_key_exists('max_followers', $data) ? $data['max_followers'] : $campaign?->max_followers;
        if ($min !== null && $max !== null && (int) $max < (int) $min) {
            abort(422, __('auth.network_range_invalid'));
        }

        return $data;
    }

    private function assertCreatorAudience(Campaign $campaign, Creator $creator): void
    {
        abort_unless($campaign->matchesCreatorGroups($creator), 403, __('auth.campaign_group_restricted'));
        abort_unless($campaign->matchesCreatorProgramLevel($creator), 403, __('auth.campaign_program_level_restricted'));
        abort_unless($campaign->matchesCreatorNetwork($creator), 403, __('auth.campaign_network_restricted'));
    }

    private function assertCreatorEligibility(Campaign $campaign, Creator $creator, bool $forCompany = false): void
    {
        if ($campaign->limit_by_age) {
            if (! $creator->birth_date) {
                abort(403, __($forCompany ? 'auth.creator_birth_date_required' : 'auth.campaign_birth_date_required'));
            }
            abort_unless(
                $campaign->matchesCreatorAge($creator),
                403,
                __($forCompany ? 'auth.creator_age_restricted' : 'auth.campaign_age_restricted', [
                    'requirement' => $campaign->ageRequirementLabel(),
                ]),
            );
        }

        if ($campaign->is_barter && ! $creator->hasCompleteShippingAddress()) {
            abort(response()->json([
                'message' => __($forCompany ? 'auth.creator_shipping_required' : 'auth.campaign_shipping_required'),
                'code' => 'shipping_required',
            ], 403));
        }
    }

    private function landingRestrictionMessage(Campaign $campaign): string
    {
        return $campaign->company_landing_page_id
            ? __('auth.campaign_landing_page_restricted')
            : __('auth.campaign_landing_restricted');
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function withLocationLimit(Request $request, array $data, bool $creating, ?Company $company): array
    {
        $existing = $creating ? null : $request->route('campaign');
        $campaign = $existing instanceof Campaign ? $existing : null;
        $limited = array_key_exists('limit_by_city', $data)
            ? (bool) $data['limit_by_city']
            : ($creating ? false : (bool) $campaign?->limit_by_city);

        if (! array_key_exists('limit_by_city', $data) && ! $creating && ! array_key_exists('city', $data) && ! array_key_exists('state', $data)) {
            return $data;
        }

        if (! $limited) {
            if ($creating || array_key_exists('limit_by_city', $data)) {
                $data['limit_by_city'] = false;
                $data['state'] = null;
                $data['city'] = null;
            }

            return $data;
        }

        $country = $company?->countryCode() ?: ($campaign?->company?->countryCode() ?: Geo::DEFAULT_COUNTRY);
        $needsRegion = Geo::hasRegions($country);
        $validated = $request->validate([
            'city' => ['required', 'string', 'max:120'],
            'state' => Geo::regionRules($country, $needsRegion),
        ]);
        $data['limit_by_city'] = true;
        $data['city'] = trim((string) $validated['city']);
        $data['state'] = $needsRegion ? Geo::normalizeRegion($validated['state'] ?? null) : null;

        return $data;
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function withAgeLimit(Request $request, array $data, bool $creating): array
    {
        $existing = $creating ? null : $request->route('campaign');
        $campaign = $existing instanceof Campaign ? $existing : null;
        $limited = array_key_exists('limit_by_age', $data)
            ? (bool) $data['limit_by_age']
            : ($creating ? false : (bool) $campaign?->limit_by_age);

        if (! array_key_exists('limit_by_age', $data) && ! $creating && ! array_key_exists('min_age', $data) && ! array_key_exists('max_age', $data)) {
            return $data;
        }

        if (! $limited) {
            if ($creating || array_key_exists('limit_by_age', $data)) {
                $data['limit_by_age'] = false;
                $data['min_age'] = null;
                $data['max_age'] = null;
            }

            return $data;
        }

        $validated = $request->validate([
            'min_age' => ['nullable', 'integer', 'min:0', 'max:120'],
            'max_age' => ['nullable', 'integer', 'min:0', 'max:120'],
        ]);
        $min = $validated['min_age'] ?? null;
        $max = $validated['max_age'] ?? null;
        if ($min === null && $max === null) {
            throw ValidationException::withMessages([
                'min_age' => __('auth.campaign_age_required'),
            ]);
        }
        if ($min !== null && $max !== null && (int) $max < (int) $min) {
            throw ValidationException::withMessages([
                'max_age' => __('auth.campaign_age_range_invalid'),
            ]);
        }

        $data['limit_by_age'] = true;
        $data['min_age'] = $min;
        $data['max_age'] = $max;

        return $data;
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function withCustomContract(Request $request, array $data): array
    {
        if (! array_key_exists('has_custom_contract', $data) && ! array_key_exists('custom_contract_terms', $data)) {
            return $data;
        }

        $enabled = array_key_exists('has_custom_contract', $data)
            ? (bool) $data['has_custom_contract']
            : $request->boolean('has_custom_contract');

        if (! $enabled) {
            $data['has_custom_contract'] = false;
            $data['custom_contract_terms'] = null;

            return $data;
        }

        $terms = trim((string) ($data['custom_contract_terms'] ?? ''));
        if ($terms === '') {
            throw ValidationException::withMessages([
                'custom_contract_terms' => __('validation.required'),
            ]);
        }

        $data['has_custom_contract'] = true;
        $data['custom_contract_terms'] = $terms;

        return $data;
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function withAgencyFeeSplit(array $data, mixed $existing, mixed $user): array
    {
        $campaign = $existing instanceof Campaign ? $existing : null;
        $isAdmin = $user?->role === UserRole::Admin;
        if (! $isAdmin) {
            unset($data['agency_fee_percent'], $data['agency_fee']);
        }

        $savingBarter = ($campaign === null && (bool) ($data['is_barter'] ?? false))
            || (array_key_exists('is_barter', $data) && $data['is_barter']);
        $savingBenefit = array_key_exists('is_benefit_coupon', $data)
            ? (bool) $data['is_benefit_coupon']
            : (bool) ($campaign?->is_benefit_coupon ?? false);
        if ($savingBarter || $savingBenefit) {
            $data['total_budget'] = 0;
            $data['creator_cache'] = 0;
        } elseif (array_key_exists('creator_cache', $data) && $data['creator_cache'] === null) {
            $data['creator_cache'] = 0;
        }

        $shouldSplit = $campaign === null
            || array_key_exists('agency_fee_percent', $data)
            || array_key_exists('total_budget', $data);

        if (! $shouldSplit) {
            return $data;
        }

        $percent = $isAdmin && array_key_exists('agency_fee_percent', $data) && $data['agency_fee_percent'] !== null
            ? (float) $data['agency_fee_percent']
            : (float) ($campaign?->agency_fee_percent ?? Campaign::DEFAULT_AGENCY_FEE_PERCENT);
        $budget = array_key_exists('total_budget', $data)
            ? (float) ($data['total_budget'] ?? 0)
            : (float) ($campaign?->total_budget ?? 0);
        if ($campaign === null || array_key_exists('total_budget', $data)) {
            $data['total_budget'] = $budget;
        }

        return array_merge($data, Campaign::feeSplit($budget, $percent));
    }

    /**
     * @return array<string, \Closure>
     */
    private function barterDeliveredCount(): array
    {
        return [
            'campaignCreators as barter_delivered_count' => function ($relation): void {
                $relation->where('application_status', ApplicationStatus::Approved)
                    ->whereHas('barterShipment', function ($shipment): void {
                        $shipment->whereIn('status', [
                            BarterShipmentStatus::Delivered->value,
                            BarterShipmentStatus::Handed->value,
                        ]);
                    });
            },
        ];
    }

    private function scoped(Request $request)
    {
        $user = $request->user();
        $query = Campaign::query();

        return match ($user->role) {
            UserRole::Admin => $query,
            UserRole::Company => $query->where('company_id', $user->actingCompanyId()),
            UserRole::Creator => $user->creator?->status === CreatorStatus::Active
                ? $query->where('status', '!=', CampaignStatus::PendingAgency)
                    ->where(function ($builder) use ($user) {
                        $builder->whereHas('campaignCreators', fn ($q) => $q->where('creator_id', $user->creator?->id));
                        if ($user->creator?->canAccessAllCountries()) {
                            $builder->orWhere(function ($open) use ($user) {
                                $open->where('is_secret', false)
                                    ->matchingCreatorLocation($user->creator)
                                    ->matchingCreatorOrigin($user->creator)
                                    ->matchingCreatorGroups($user->creator)
                                    ->matchingCreatorNetwork($user->creator)
                                    ->matchingCreatorAge($user->creator);
                            });
                        } else {
                            $country = $user->creator?->countryCode() ?: Geo::DEFAULT_COUNTRY;
                            $builder->orWhere(function ($inner) use ($country, $user) {
                                $inner->where('is_secret', false)
                                    ->whereHas('company', fn ($q) => $q->where('country', $country))
                                    ->matchingCreatorLocation($user->creator)
                                    ->matchingCreatorOrigin($user->creator)
                                    ->matchingCreatorGroups($user->creator)
                                    ->matchingCreatorNetwork($user->creator)
                                    ->matchingCreatorAge($user->creator);
                            });
                        }
                    })
                : $query->whereRaw('1 = 0'),
            default => $query->whereRaw('1=0'),
        };
    }

    private function assertCanView(Request $request, Campaign $campaign): void
    {
        $user = $request->user();
        if ($user->role === UserRole::Admin) {
            return;
        }
        if ($user->role === UserRole::Company && $user->belongsToCompany((int) $campaign->company_id)) {
            return;
        }
        if ($user->role === UserRole::Creator) {
            abort_if($campaign->isPendingAgency(), 403, __('auth.campaign_awaiting_agency'));
            abort_unless($user->creator?->status === CreatorStatus::Active, 403, __('auth.creator_must_be_approved'));
            $assigned = $campaign->campaignCreators()->where('creator_id', $user->creator?->id)->exists();
            if ($assigned) {
                return;
            }
            if ($campaign->is_secret) {
                abort(403, __('auth.forbidden'));
            }
            $campaign->loadMissing('company');
            abort_unless($user->creator?->canAccessCompanyCountry($campaign->company), 403, __('auth.campaign_country_restricted'));
            abort_unless($user->creator && $campaign->matchesCreatorLocation($user->creator), 403, __('auth.campaign_city_restricted'));
            abort_unless(
                $user->creator && $campaign->isVisibleForCreatorAge($user->creator),
                403,
                __('auth.campaign_age_restricted', ['requirement' => $campaign->ageRequirementLabel()]),
            );
            abort_unless($user->creator && $campaign->matchesCreatorOrigin($user->creator), 403, $this->landingRestrictionMessage($campaign));
            if ($user->creator) {
                $this->assertCreatorAudience($campaign, $user->creator);
            }

            return;
        }
        abort(403, __('auth.forbidden'));
    }

    private function assertCanManage(Request $request, Campaign $campaign): void
    {
        $user = $request->user();
        if ($user->role === UserRole::Admin) {
            return;
        }
        if ($user->role === UserRole::Company && $user->belongsToCompany((int) $campaign->company_id)) {
            return;
        }
        abort(403, __('auth.forbidden'));
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function authorizeParticipationUpdate(Request $request, CampaignCreator $campaignCreator, array $data): array
    {
        $user = $request->user();
        $campaign = $campaignCreator->campaign;
        abort_unless($campaign, 404);

        if ($user->role === UserRole::Creator) {
            abort_unless((int) $user->creator?->id === (int) $campaignCreator->creator_id, 403, __('auth.forbidden'));
            $this->assertCanView($request, $campaign);

            return $this->restrictCreatorParticipationPayload($data, $campaignCreator);
        }

        $this->assertCanManage($request, $campaign);

        return $data;
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function restrictCreatorParticipationPayload(array $data, CampaignCreator $campaignCreator): array
    {
        $allowed = [
            'demand_id',
            'script',
            'script_file_url',
            'script_file_name',
            'video_url',
            'video_file_size',
            'image_url',
            'published_link',
            'script_status',
            'video_status',
            'delivery_status',
            'delivery_type',
        ];
        abort_if(array_diff_key($data, array_flip($allowed)) !== [], 403, __('auth.forbidden'));
        $data = array_intersect_key($data, array_flip($allowed));

        foreach (['script_status', 'video_status'] as $field) {
            if (isset($data[$field]) && ! NotificationService::is($data[$field], StageApprovalStatus::Submitted)) {
                abort(403, __('auth.forbidden'));
            }
        }

        if (isset($data['delivery_status'])) {
            $status = NotificationService::value($data['delivery_status']);
            if (! in_array($status, [DeliveryStatus::Sent->value, DeliveryStatus::Published->value], true)) {
                abort(403, __('auth.forbidden'));
            }
        }

        $postsOnBrand = $campaignCreator->campaign?->posting_profile === PostingProfile::Brand;
        if ($postsOnBrand && (
            array_key_exists('published_link', $data)
            || NotificationService::is($data['delivery_status'] ?? null, DeliveryStatus::Published)
        )) {
            abort(403, __('auth.brand_sends_published_link'));
        }

        return $data;
    }

    private function notifyAgencyReview(Campaign $campaign): void
    {
        $this->notifications->notifyAdmins(
            __('auth.agency_review_campaign_title'),
            __('auth.agency_review_campaign', ['name' => $campaign->name]),
            NotificationType::Approval,
            '/campaigns/'.$campaign->id,
            ['campaign_id' => $campaign->id],
        );
    }

    private function notifyReleasedIfNeeded(Campaign $campaign, mixed $previousStatus): void
    {
        $wasPending = $previousStatus === CampaignStatus::PendingAgency
            || $previousStatus === CampaignStatus::PendingAgency->value;
        if (! $wasPending || $campaign->isPendingAgency()) {
            return;
        }

        $this->notifications->notifyCompany((int) $campaign->company_id, [
            'campaign_id' => $campaign->id,
            'title' => __('auth.agency_approved_campaign_title'),
            'message' => __('auth.agency_approved_campaign', ['name' => $campaign->name]),
            'type' => NotificationType::Approval,
            'link' => '/campaigns/'.$campaign->id,
        ]);

        $campaign->loadMissing('campaignCreators');
        foreach ($campaign->campaignCreators as $row) {
            $this->notifications->notifyCreator((int) $row->creator_id, [
                'campaign_id' => $campaign->id,
                'title' => __('auth.campaign_assigned_title'),
                'message' => __('auth.campaign_assigned', ['name' => $campaign->name]),
                'type' => NotificationType::Approval,
                'link' => '/creators/'.$row->creator_id.'?tab=campaigns',
            ]);
        }

        $this->mail->campaignVisible($campaign);
    }

    private function syncCampaignApprovedLimit(Campaign $campaign, bool $mayReopen): void
    {
        $limit = $campaign->max_approved_creators;
        if ($limit === null || (int) $limit < 1) {
            return;
        }

        $reached = $campaign->approvedCreatorsLimitReached(true);
        if ($reached && ! in_array($campaign->status, [CampaignStatus::Finished, CampaignStatus::PendingAgency], true)) {
            $campaign->forceFill(['status' => CampaignStatus::Finished])->save();

            return;
        }

        if ($mayReopen && ! $reached && $campaign->status === CampaignStatus::Finished) {
            $campaign->forceFill(['status' => CampaignStatus::Selection])->save();
        }
    }

    private function defaultCreatorAmount(Campaign $campaign, ?Creator $creator = null): float
    {
        return CreatorFee::quoted($campaign, $creator);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function notifyAdditionalBriefing(CampaignCreator $campaignCreator, array $data, string $previousBriefing): void
    {
        if (! array_key_exists('additional_briefing', $data)) {
            return;
        }

        $next = trim((string) ($data['additional_briefing'] ?? ''));
        if ($next === '' || $next === $previousBriefing) {
            return;
        }

        $this->notifications->notifyCreator((int) $campaignCreator->creator_id, [
            'campaign_id' => (int) $campaignCreator->campaign_id,
            'title' => __('auth.additional_briefing_title'),
            'message' => __('auth.additional_briefing', ['name' => $campaignCreator->campaign?->name ?? '']),
            'type' => NotificationType::General,
            'link' => '/creators/'.$campaignCreator->creator_id.'?tab=campaigns',
        ]);
    }

    /**
     * @param  list<array<string, mixed>>  $items
     */
    private function applyDemandPautas(CampaignCreator $campaignCreator, array $items): void
    {
        foreach ($items as $item) {
            if (! is_array($item)) {
                continue;
            }
            $demand = CampaignDemand::query()
                ->where('campaign_creator_id', $campaignCreator->id)
                ->find((int) ($item['id'] ?? 0));
            if (! $demand) {
                continue;
            }
            $previous = trim((string) ($demand->pauta ?? ''));
            $next = trim((string) ($item['pauta'] ?? '')) ?: null;
            if (($next ?? '') === $previous) {
                continue;
            }
            $demand->forceFill(['pauta' => $next])->save();
            $this->notifyDemandPauta($campaignCreator, $demand, ['pauta' => $next ?? ''], $previous);
        }

        $campaignCreator->unsetRelation('demands');
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function notifyDemandPauta(CampaignCreator $campaignCreator, ?CampaignDemand $demand, array $attributes, string $previousPauta): void
    {
        if (! $demand || ! array_key_exists('pauta', $attributes)) {
            return;
        }

        $next = trim((string) ($attributes['pauta'] ?? ''));
        if ($next === '' || $next === $previousPauta) {
            return;
        }

        $this->notifications->notifyCreator((int) $campaignCreator->creator_id, [
            'campaign_id' => (int) $campaignCreator->campaign_id,
            'title' => __('auth.campaign_demand_pauta_title'),
            'message' => __('auth.campaign_demand_pauta', [
                'name' => $campaignCreator->campaign?->name ?? '',
                'demand' => $demand->label(),
            ]),
            'type' => NotificationType::General,
            'link' => '/creators/'.$campaignCreator->creator_id.'?tab=campaigns',
        ]);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function notifyParticipationChange(CampaignCreator $campaignCreator, array $data): void
    {
        $creatorId = $campaignCreator->creator_id;
        $campaignId = (int) $campaignCreator->campaign_id;
        $companyId = (int) ($campaignCreator->campaign?->company_id ?? 0);
        $campaignName = $campaignCreator->campaign?->name ?? '';
        $companyLink = '/campaigns/'.$campaignId;
        $creatorLink = '/creators/'.$creatorId.'?tab=campaigns';
        $application = NotificationService::value($data['application_status'] ?? null);
        $script = NotificationService::value($data['script_status'] ?? null);
        $video = NotificationService::value($data['video_status'] ?? null);
        $delivery = NotificationService::value($data['delivery_status'] ?? null);
        $materialApproved = $delivery === DeliveryStatus::Approved->value
            || $video === StageApprovalStatus::Approved->value;
        $videoRevision = $video === StageApprovalStatus::Revision->value
            || $delivery === DeliveryStatus::Revision->value;

        if (in_array($application, [ApplicationStatus::Approved->value, ApplicationStatus::Rejected->value], true)) {
            $approved = $application === ApplicationStatus::Approved->value;
            $decisionMessage = $approved
                ? __('auth.application_approved', ['name' => $campaignName])
                : __('auth.application_rejected', ['name' => $campaignName]);
            $reason = trim((string) ($data['rejection_reason'] ?? ''));
            if (! $approved && $reason !== '') {
                $decisionMessage .= "\n\n".$reason;
            }
            $this->notifications->notifyCreator($creatorId, [
                'campaign_id' => $campaignId,
                'title' => $approved ? __('auth.application_approved_title') : __('auth.application_rejected_title'),
                'message' => $decisionMessage,
                'type' => $approved ? NotificationType::Approval : NotificationType::Rejection,
                'link' => $creatorLink,
            ]);
            if ($campaignCreator->creator?->user) {
                $this->mail->applicationDecided(
                    $campaignCreator,
                    $approved,
                    $approved ? null : (($data['rejection_reason'] ?? '') ?: null),
                );
            }
        }

        if ($script === StageApprovalStatus::Approved->value && ! $materialApproved) {
            $this->notifications->notifyCreator($creatorId, [
                'campaign_id' => $campaignId,
                'title' => __('auth.script_approved_title'),
                'message' => __('auth.script_approved', ['title' => $campaignName, 'project' => $campaignName]),
                'type' => NotificationType::Approval,
                'link' => $creatorLink,
            ]);
            if ($campaignCreator->creator?->user) {
                $this->mail->deliveryApproved(
                    $campaignCreator->creator->user,
                    $campaignName,
                    $campaignName,
                    $creatorLink,
                    ['campaign_id' => $campaignId, 'creator_id' => $creatorId, 'company_id' => $companyId],
                );
            }
        }

        if ($materialApproved) {
            $this->notifications->notifyCreator($creatorId, [
                'campaign_id' => $campaignId,
                'title' => __('auth.material_approved_title'),
                'message' => __('auth.material_approved', ['title' => $campaignName, 'project' => $campaignName]),
                'type' => NotificationType::Approval,
                'link' => $creatorLink,
            ]);
            if ($campaignCreator->creator?->user) {
                $this->mail->deliveryApproved(
                    $campaignCreator->creator->user,
                    $campaignName,
                    $campaignName,
                    $creatorLink,
                    ['campaign_id' => $campaignId, 'creator_id' => $creatorId, 'company_id' => $companyId],
                );
            }
        }

        if ($script === StageApprovalStatus::Revision->value && ! $videoRevision) {
            $this->notifications->notifyCreator($creatorId, [
                'campaign_id' => $campaignId,
                'title' => __('auth.material_revision_title'),
                'message' => ($data['script_feedback'] ?? $data['revision_details'] ?? '')
                    ?: __('auth.material_revision', ['title' => $campaignName]),
                'type' => NotificationType::DeliveryReview,
                'link' => $creatorLink,
            ]);
            if ($campaignCreator->creator?->user) {
                $this->mail->revisionRequested(
                    $campaignCreator->creator->user,
                    $campaignName,
                    $campaignName,
                    (string) ($data['script_feedback'] ?? $data['revision_details'] ?? ''),
                    $creatorLink,
                    ['campaign_id' => $campaignId, 'creator_id' => $creatorId, 'company_id' => $companyId],
                );
            }
        }

        if ($videoRevision) {
            $this->notifications->notifyCreator($creatorId, [
                'campaign_id' => $campaignId,
                'title' => __('auth.material_revision_title'),
                'message' => ($data['video_feedback'] ?? $data['revision_details'] ?? '')
                    ?: __('auth.material_revision', ['title' => $campaignName]),
                'type' => NotificationType::DeliveryReview,
                'link' => $creatorLink,
            ]);
            if ($campaignCreator->creator?->user) {
                $this->mail->revisionRequested(
                    $campaignCreator->creator->user,
                    $campaignName,
                    $campaignName,
                    (string) ($data['video_feedback'] ?? $data['revision_details'] ?? ''),
                    $creatorLink,
                    ['campaign_id' => $campaignId, 'creator_id' => $creatorId, 'company_id' => $companyId],
                );
            }
        }

        if ($companyId && $script === StageApprovalStatus::Submitted->value) {
            $this->notifications->notifyCompany($companyId, [
                'creator_id' => $creatorId,
                'campaign_id' => $campaignId,
                'title' => __('auth.script_submitted_title'),
                'message' => __('auth.script_submitted', ['title' => $campaignName, 'project' => $campaignName]),
                'type' => NotificationType::DeliveryReview,
                'link' => $companyLink,
            ]);
            $this->notifications->notifyAdmins(
                __('auth.script_submitted_title'),
                __('auth.script_submitted', ['title' => $campaignName, 'project' => $campaignName]),
                NotificationType::DeliveryReview,
                $companyLink,
                ['creator_id' => $creatorId, 'campaign_id' => $campaignId],
            );
            if ($campaignCreator->creator) {
                $this->mail->deliverySubmitted(
                    $companyId,
                    $campaignCreator->creator,
                    $campaignName,
                    $companyLink,
                    ['campaign_id' => $campaignId, 'company_id' => $companyId, 'creator_id' => $creatorId],
                    $campaignCreator->campaign,
                );
            }
        }

        if ($companyId && ($video === StageApprovalStatus::Submitted->value || $delivery === DeliveryStatus::Sent->value)) {
            $this->notifications->notifyCompany($companyId, [
                'creator_id' => $creatorId,
                'campaign_id' => $campaignId,
                'title' => __('auth.video_submitted_title'),
                'message' => __('auth.video_submitted', ['title' => $campaignName, 'project' => $campaignName]),
                'type' => NotificationType::DeliveryReview,
                'link' => $companyLink,
            ]);
            $this->notifications->notifyAdmins(
                __('auth.video_submitted_title'),
                __('auth.video_submitted', ['title' => $campaignName, 'project' => $campaignName]),
                NotificationType::DeliveryReview,
                $companyLink,
                ['creator_id' => $creatorId, 'campaign_id' => $campaignId],
            );
            if ($campaignCreator->creator) {
                $this->mail->deliverySubmitted(
                    $companyId,
                    $campaignCreator->creator,
                    $campaignName,
                    $companyLink,
                    ['campaign_id' => $campaignId, 'company_id' => $companyId, 'creator_id' => $creatorId],
                    $campaignCreator->campaign,
                );
            }
        }
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function contentReadyForPayment(CampaignCreator $row, array $data, ?CampaignDemand $demand = null): bool
    {
        $row->loadMissing('demands');
        if ($row->demands->isNotEmpty()) {
            if ($demand) {
                $match = $row->demands->firstWhere('id', $demand->id);
                if ($match) {
                    foreach (['delivery_status', 'script_status', 'video_status'] as $key) {
                        if (array_key_exists($key, $data)) {
                            $match->setAttribute($key, $data[$key]);
                        }
                    }
                }
            }

            return $this->demands->contentReady($row);
        }

        $delivery = $data['delivery_status'] ?? $row->delivery_status;
        $deliveryValue = $delivery instanceof DeliveryStatus ? $delivery->value : (string) ($delivery ?? '');
        if (in_array($deliveryValue, [DeliveryStatus::Approved->value, DeliveryStatus::Published->value], true)) {
            return true;
        }

        $row->loadMissing('campaign');
        $flow = $row->campaign?->approval_flow;
        $flowValue = $flow instanceof ApprovalFlowType ? $flow->value : (string) ($flow ?? ApprovalFlowType::ScriptAndVideo->value);

        $script = $data['script_status'] ?? $row->script_status;
        $scriptValue = $script instanceof StageApprovalStatus ? $script->value : (string) ($script ?? '');
        $video = $data['video_status'] ?? $row->video_status;
        $videoValue = $video instanceof StageApprovalStatus ? $video->value : (string) ($video ?? '');

        $scriptApproved = $scriptValue === StageApprovalStatus::Approved->value;
        $videoApproved = $videoValue === StageApprovalStatus::Approved->value;
        $scriptOnly = $flowValue === ApprovalFlowType::ScriptOnly->value;
        $staged = $flowValue !== ApprovalFlowType::VideoOnly->value;

        if ($videoApproved && (! $staged || $scriptApproved || $scriptOnly)) {
            return true;
        }

        return $scriptOnly && $scriptApproved;
    }

    private function wantsInclude(Request $request, string $key): bool
    {
        return collect(explode(',', $request->string('include')->toString()))
            ->contains(fn ($value) => trim($value) === $key);
    }
}
