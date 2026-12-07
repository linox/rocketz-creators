<?php

namespace App\Http\Controllers\Api;

use App\Enums\ApprovalFlowType;
use App\Enums\ContentPlanningStatus;
use App\Enums\ContentType;
use App\Enums\NotificationType;
use App\Enums\PostingProfile;
use App\Enums\RecurringContractStatus;
use App\Enums\RecurringPaymentMode;
use App\Enums\StageApprovalStatus;
use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\ContentPlanningItemResource;
use App\Http\Resources\RecurringContractResource;
use App\Jobs\SyncRecurringPostMetricsJob;
use App\Models\Company;
use App\Models\ContentPlanningItem;
use App\Models\Creator;
use App\Models\RecurringContract;
use App\Models\RecurringContractCreator;
use App\Services\Mail\MailNotifier;
use App\Services\NotificationService;
use App\Services\TrainingGate;
use App\Support\ContentReaction;
use App\Support\CreatorPrivacy;
use App\Support\DeliveryMovements;
use App\Support\Geo;
use App\Support\MetricsSyncStatus;
use App\Support\PublicationRevert;
use App\Support\RevisionHistory;
use App\Support\SafeHttpUrl;
use App\Support\SubmissionVersioning;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class RecurringContractController extends Controller
{
    /** @var array<string, array{type: ContentType, format_key: string}> */
    private const DELIVERABLE_MAP = [
        'reels' => ['type' => ContentType::Reel, 'format_key' => 'reels'],
        'stories' => ['type' => ContentType::Story, 'format_key' => 'stories'],
        'posts' => ['type' => ContentType::Post, 'format_key' => 'posts'],
        'tiktok' => ['type' => ContentType::Tiktok, 'format_key' => 'tiktok'],
        'ugc' => ['type' => ContentType::Ugc, 'format_key' => 'ugc'],
        'youtube' => ['type' => ContentType::Youtube, 'format_key' => 'youtube'],
        'live_instagram' => ['type' => ContentType::LiveInstagram, 'format_key' => 'live_instagram'],
        'live_tiktok' => ['type' => ContentType::LiveTiktok, 'format_key' => 'live_tiktok'],
        'live_youtube' => ['type' => ContentType::LiveYoutube, 'format_key' => 'live_youtube'],
        'live_meli' => ['type' => ContentType::LiveMeli, 'format_key' => 'live_meli'],
    ];

    public function __construct(
        private readonly NotificationService $notifications,
        private readonly MailNotifier $mail,
        private readonly TrainingGate $trainingGate,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = RecurringContract::query()->with('company');
        $this->scopeContractsForUser($query, $user);
        $this->eagerLoadForUser($query, $user, $this->wantsInclude($request, 'items'));

        if ($status = $request->string('status')->toString()) {
            $query->where('status', $status);
        }

        return response()->json(['data' => RecurringContractResource::collection($query->latest()->get())]);
    }

    public function show(Request $request, RecurringContract $recurringContract): JsonResponse
    {
        $this->assertCanView($request, $recurringContract);
        $this->loadVisibleRelations($request, $recurringContract);

        return response()->json(['data' => new RecurringContractResource($recurringContract)]);
    }

    public function syncPostMetrics(Request $request, RecurringContract $recurringContract): JsonResponse
    {
        $this->assertCanManage($request, $recurringContract);

        $data = $request->validate([
            'force' => ['sometimes', 'boolean'],
            'month' => ['nullable', 'string', 'regex:/^\d{4}-\d{2}$/'],
            'content_planning_item_id' => ['nullable', 'integer'],
        ]);

        $month = $data['month'] ?? null;
        $itemId = isset($data['content_planning_item_id']) ? (int) $data['content_planning_item_id'] : null;
        $key = MetricsSyncStatus::recurringKey($recurringContract->id, $month, $itemId);

        if (! MetricsSyncStatus::busy($key)) {
            MetricsSyncStatus::put($key, MetricsSyncStatus::QUEUED);
            $job = new SyncRecurringPostMetricsJob(
                $recurringContract->id,
                $month,
                $itemId,
                (bool) ($data['force'] ?? false),
            );
            if (app()->runningUnitTests()) {
                dispatch_sync($job);
            } else {
                dispatch($job)->afterResponse();
            }
        }

        return $this->postMetricsJobResponse($recurringContract, $key);
    }

    public function postMetricsStatus(Request $request, RecurringContract $recurringContract): JsonResponse
    {
        $this->assertCanManage($request, $recurringContract);

        $month = $request->string('month')->toString() ?: null;
        $itemId = $request->integer('content_planning_item_id') ?: null;
        $key = MetricsSyncStatus::recurringKey($recurringContract->id, $month, $itemId);

        return $this->postMetricsJobResponse($recurringContract, $key);
    }

    private function postMetricsJobResponse(RecurringContract $contract, string $key): JsonResponse
    {
        $state = MetricsSyncStatus::get($key) ?? ['status' => MetricsSyncStatus::QUEUED];
        $status = (string) ($state['status'] ?? MetricsSyncStatus::QUEUED);
        $progress = is_array($state['progress'] ?? null) ? ['progress' => $state['progress']] : [];

        if ($status === MetricsSyncStatus::FAILED) {
            return response()->json([
                'status' => $status,
                'message' => $state['message'] ?? __('auth.post_metrics_unavailable'),
                ...$progress,
            ], 422);
        }

        if ($status !== MetricsSyncStatus::DONE) {
            return response()->json([
                'status' => $status,
                ...$progress,
            ], 202);
        }

        $this->loadVisibleRelations(request(), $contract);

        return response()->json([
            'status' => $status,
            'data' => new RecurringContractResource($contract),
            'sync' => $state['sync'] ?? [],
            ...$progress,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'company_id' => [$request->user()->role === UserRole::Admin ? 'required' : 'nullable', 'exists:companies,id'],
            'title' => ['required', 'string', 'max:255'],
            'objective' => ['nullable', 'string'],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date'],
            'status' => ['nullable', Rule::enum(RecurringContractStatus::class)],
            'payment_mode' => ['nullable', Rule::enum(RecurringPaymentMode::class)],
            'monthly_fee' => ['nullable', 'numeric'],
            'notes' => ['nullable', 'string'],
            'creator_ids' => ['nullable', 'array'],
            'creator_ids.*' => ['exists:creators,id'],
        ]);

        if ($request->user()->role === UserRole::Company) {
            $data['company_id'] = $request->user()->actingCompanyId();
        }

        abort_unless($data['company_id'] ?? null, 422, __('auth.company_not_linked'));
        Company::assertApproved((int) $data['company_id']);
        $data['currency'] = Company::query()->find((int) $data['company_id'])?->currencyCode() ?: Geo::DEFAULT_CURRENCY;
        $data['start_date'] ??= now()->toDateString();
        $data['payment_mode'] = RecurringPaymentMode::tryFrom((string) ($data['payment_mode'] ?? '')) ?? RecurringPaymentMode::Cash;
        if ($data['payment_mode'] === RecurringPaymentMode::Barter) {
            $data['monthly_fee'] = 0;
        }

        $ids = $data['creator_ids'] ?? [];
        unset($data['creator_ids']);
        $this->assertCompanyCanAssignCreators($request, $ids);
        foreach ($ids as $creatorId) {
            $this->trainingGate->assertClear((int) $data['company_id'], (int) $creatorId);
        }
        if (! $request->user()->canPublishWithoutApproval()) {
            $data['status'] = RecurringContractStatus::PendingAgency;
        } else {
            $data['status'] ??= RecurringContractStatus::Active;
        }
        $contract = RecurringContract::query()->create($data);
        foreach ($ids as $creatorId) {
            $contract->recurringContractCreators()->create(['creator_id' => $creatorId]);
            if (! $contract->isPendingAgency()) {
                $this->notifyRecurringAssigned($contract, (int) $creatorId);
            }
        }

        if ($contract->isPendingAgency()) {
            $this->notifyAgencyReview($contract);
            $this->mail->recurringPendingAgency($contract->loadMissing('company'));
        }

        return response()->json(['data' => new RecurringContractResource($contract->load(['company', 'recurringContractCreators.creator']))], 201);
    }

    public function update(Request $request, RecurringContract $recurringContract): JsonResponse
    {
        $this->assertCanManage($request, $recurringContract);
        $data = $request->validate([
            'title' => ['sometimes', 'string', 'max:255'],
            'objective' => ['nullable', 'string'],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date'],
            'status' => ['nullable', Rule::enum(RecurringContractStatus::class)],
            'payment_mode' => ['sometimes', Rule::enum(RecurringPaymentMode::class)],
            'monthly_fee' => ['nullable', 'numeric'],
            'notes' => ['nullable', 'string'],
        ]);
        if (! $request->user()->canPublishWithoutApproval()) {
            unset($data['status']);
        }
        $mode = isset($data['payment_mode'])
            ? RecurringPaymentMode::from((string) $data['payment_mode'])
            : ($recurringContract->payment_mode ?? RecurringPaymentMode::Cash);
        if ($mode === RecurringPaymentMode::Barter) {
            $data['monthly_fee'] = 0;
        }
        $previousStatus = $recurringContract->status;
        $recurringContract->fill($data)->save();
        $this->notifyReleasedIfNeeded($recurringContract, $previousStatus);

        return response()->json(['data' => new RecurringContractResource($recurringContract->fresh()->load(['company', 'recurringContractCreators.creator']))]);
    }

    public function approveAgency(Request $request, RecurringContract $recurringContract): JsonResponse
    {
        abort_unless($recurringContract->isPendingAgency(), 422, __('auth.agency_approval_not_pending'));
        $previousStatus = $recurringContract->status;
        $recurringContract->update(['status' => RecurringContractStatus::Active]);
        $this->notifyReleasedIfNeeded($recurringContract, $previousStatus);

        return response()->json(['data' => new RecurringContractResource($recurringContract->fresh()->load(['company', 'recurringContractCreators.creator']))]);
    }

    public function destroy(Request $request, RecurringContract $recurringContract): JsonResponse
    {
        $this->assertCanManage($request, $recurringContract);
        abort_unless($request->user()->canPublishWithoutApproval(), 403, __('auth.forbidden_permission'));
        $recurringContract->delete();

        return response()->json(['message' => __('auth.contract_removed')]);
    }

    public function attachCreator(Request $request, RecurringContract $recurringContract): JsonResponse
    {
        $this->assertCanManage($request, $recurringContract);
        $data = $request->validate([
            'creator_id' => ['required', 'exists:creators,id'],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'monthly_fee' => ['nullable', 'numeric'],
            'monthly_cache' => ['nullable', 'numeric'],
            'monthly_deliverables' => ['nullable', 'array'],
            'notes' => ['nullable', 'string'],
            'barter_details' => ['nullable', 'string', 'max:2000'],
        ]);
        if (CreatorPrivacy::hidesCreatorValues($request->user())) {
            unset($data['monthly_cache'], $data['monthly_fee'], $data['deliverables_fee'], $data['barter_details']);
        } else {
            $data = $this->normalizeCreatorPayment($recurringContract, $data);
        }
        $this->assertCompanyCanAssignCreators($request, [(int) $data['creator_id']], $recurringContract);
        $alreadyAttached = $recurringContract->recurringContractCreators()
            ->where('creator_id', $data['creator_id'])
            ->exists();
        if (! $alreadyAttached) {
            $this->trainingGate->assertClear((int) $recurringContract->company_id, (int) $data['creator_id']);
        }
        $this->publishIfActorCan($request, $recurringContract);
        $row = $recurringContract->recurringContractCreators()->updateOrCreate(
            ['creator_id' => $data['creator_id']],
            $data,
        );

        $this->syncMonthlyDeliverables($recurringContract, $row);

        if ($row->wasRecentlyCreated && ! $recurringContract->isPendingAgency()) {
            $this->notifyRecurringAssigned($recurringContract, (int) $row->creator_id);
        }

        $row->load('creator');
        if (CreatorPrivacy::hidesCreatorValues($request->user())) {
            $row->makeHidden(['monthly_cache', 'monthly_fee', 'deliverables_fee', 'barter_details']);
            $row->creator?->makeHidden(['pricing']);
        }

        return response()->json(['data' => $row], 201);
    }

    public function generateMonthDemands(Request $request, RecurringContract $recurringContract): JsonResponse
    {
        $this->assertCanManage($request, $recurringContract);
        $data = $request->validate([
            'creator_id' => ['required', 'exists:creators,id'],
            'month' => ['required', 'string', 'regex:/^\d{4}-\d{2}$/'],
        ]);

        $row = $recurringContract->recurringContractCreators()
            ->where('creator_id', $data['creator_id'])
            ->firstOrFail();

        $this->publishIfActorCan($request, $recurringContract);
        $created = $this->syncMonthlyDeliverables($recurringContract, $row, $data['month']);

        if ($created > 0 && ! $recurringContract->isPendingAgency()) {
            $row->loadMissing('creator.user');
            $this->notifications->notifyCreator($row->creator_id, [
                'recurring_contract_id' => $recurringContract->id,
                'title' => __('auth.new_demands_title'),
                'message' => __('auth.new_demands', [
                    'count' => $created,
                    'project' => $recurringContract->title,
                    'month' => $data['month'],
                ]),
                'type' => NotificationType::Contract,
                'link' => '/creators/'.$row->creator_id.'?tab=recurring&month='.$data['month'],
            ]);
            if ($row->creator?->user) {
                $this->mail->demandAssignedToCreator($row->creator, $recurringContract);
            }
        }

        return response()->json([
            'message' => __('auth.recurring_demands_generated', ['count' => $created]),
            'created' => $created,
            'data' => new RecurringContractResource($recurringContract->fresh()->load([
                'company',
                'recurringContractCreators.creator',
                'contentPlanningItems.creator',
                'contentPlanningItems.company',
                'excludedPlanningItems' => $this->excludedPlanningConstraint(),
            ])),
        ]);
    }

    public function detachCreator(RecurringContract $recurringContract, RecurringContractCreator $recurringContractCreator): JsonResponse
    {
        abort_unless($recurringContractCreator->recurring_contract_id === $recurringContract->id, 404);
        $recurringContractCreator->delete();

        return response()->json(['message' => __('auth.recurring_creator_removed')]);
    }

    public function storeItem(Request $request, RecurringContract $recurringContract): JsonResponse
    {
        $data = $request->validate([
            'creator_id' => ['required', 'exists:creators,id'],
            'month' => ['required', 'string', 'max:7'],
            'content_type' => ['required', Rule::enum(ContentType::class)],
            'title' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'briefing' => ['nullable'],
            'briefing_fields' => ['nullable', 'array'],
            'briefing_fields.product' => ['nullable', 'string'],
            'briefing_fields.key_message' => ['nullable', 'string'],
            'briefing_fields.must_have' => ['nullable', 'string'],
            'briefing_fields.donts' => ['nullable', 'string'],
            'briefing_fields.cta' => ['nullable', 'string'],
            'briefing_fields.hashtags' => ['nullable', 'string'],
            'script' => ['nullable', 'string'],
            'pauta_script_file_url' => ['nullable', 'string', 'max:2048'],
            'pauta_script_file_name' => ['nullable', 'string', 'max:255'],
            'references' => ['nullable', 'string', 'max:2048'],
            'planned_date' => ['nullable', 'date'],
            'post_date' => ['nullable', 'date'],
            'status' => ['nullable', Rule::enum(ContentPlanningStatus::class)],
            'approval_flow' => ['nullable', Rule::enum(ApprovalFlowType::class)],
            'posting_profile' => ['nullable', Rule::enum(PostingProfile::class)],
            'published_url' => ['nullable', 'string', 'max:2048'],
        ]);
        $this->assertCanManage($request, $recurringContract);
        $this->assertCompanyCanAssignCreators($request, [(int) $data['creator_id']], $recurringContract);
        $this->normalizeBriefingPayload($data);
        $data = SafeHttpUrl::validateFields($data, ['references', 'published_url', 'pauta_script_file_url']);
        $this->ensureContractCreator($recurringContract, (int) $data['creator_id']);
        $this->publishIfActorCan($request, $recurringContract);

        if ($this->isLiveContentType($data['content_type'] ?? null)) {
            $data['approval_flow'] = ApprovalFlowType::LiveLink;
            if (! empty($data['published_url'])) {
                $data['status'] = ContentPlanningStatus::Published;
                $data['reviewed_at'] = now();
            }
        } else {
            $data['approval_flow'] ??= ApprovalFlowType::ScriptAndVideo;
        }
        $data['posting_profile'] ??= PostingProfile::Creator;

        $item = $recurringContract->contentPlanningItems()->create([
            ...$data,
            'company_id' => $recurringContract->company_id,
            'status' => $data['status'] ?? ContentPlanningStatus::Planned,
        ]);

        if (! $recurringContract->isPendingAgency() && $item->isVisibleToCreator()) {
            $this->notifyPautaReady($item, $recurringContract);
        }

        return response()->json(['data' => new ContentPlanningItemResource($item->load('creator'))], 201);
    }

    public function updateItem(Request $request, ContentPlanningItem $contentPlanningItem): JsonResponse
    {
        $data = $request->validate([
            'title' => ['sometimes', 'nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'briefing' => ['nullable'],
            'briefing_fields' => ['nullable', 'array'],
            'briefing_fields.product' => ['nullable', 'string'],
            'briefing_fields.key_message' => ['nullable', 'string'],
            'briefing_fields.must_have' => ['nullable', 'string'],
            'briefing_fields.donts' => ['nullable', 'string'],
            'briefing_fields.cta' => ['nullable', 'string'],
            'briefing_fields.hashtags' => ['nullable', 'string'],
            'script' => ['nullable', 'string'],
            'pauta_script_file_url' => ['nullable', 'string', 'max:2048'],
            'pauta_script_file_name' => ['nullable', 'string', 'max:255'],
            'script_file_url' => ['nullable', 'string', 'max:2048'],
            'script_file_name' => ['nullable', 'string', 'max:255'],
            'references' => ['nullable', 'string', 'max:2048'],
            'caption' => ['nullable', 'string'],
            'content_type' => ['sometimes', Rule::enum(ContentType::class)],
            'creator_id' => ['sometimes', 'exists:creators,id'],
            'month' => ['sometimes', 'string', 'max:7'],
            'planned_date' => ['nullable', 'date'],
            'post_date' => ['nullable', 'date'],
            'status' => ['nullable', Rule::enum(ContentPlanningStatus::class)],
            'submission_url' => ['nullable', 'string', 'max:2048'],
            'media_url' => ['nullable', 'string', 'max:2048'],
            'published_url' => ['nullable', 'string', 'max:2048'],
            'submission_notes' => ['nullable', 'string'],
            'feedback_note' => ['nullable', 'string'],
            'approval_flow' => ['nullable', Rule::enum(ApprovalFlowType::class)],
            'posting_profile' => ['nullable', Rule::enum(PostingProfile::class)],
            'script_status' => ['nullable', Rule::enum(StageApprovalStatus::class)],
            'video_status' => ['nullable', Rule::enum(StageApprovalStatus::class)],
            'script_feedback' => ['nullable', 'string'],
            'video_feedback' => ['nullable', 'string'],
            'revert_publication' => ['sometimes', 'boolean'],
            ...ContentReaction::rules(),
        ]);
        $this->normalizeBriefingPayload($data);
        $data = SafeHttpUrl::validateFields($data, [
            'references',
            'submission_url',
            'media_url',
            'published_url',
            'pauta_script_file_url',
            'script_file_url',
        ]);

        $this->assertCanViewItem($request, $contentPlanningItem);
        $actorIsCreator = $request->user()->role === UserRole::Creator;
        if (! $actorIsCreator && $contentPlanningItem->recurringContract) {
            $this->publishIfActorCan($request, $contentPlanningItem->recurringContract);
        }
        $wasVisibleToCreator = $contentPlanningItem->isVisibleToCreator();
        if ($actorIsCreator) {
            abort_unless($contentPlanningItem->creator_id === $request->user()->creator?->id, 403, __('auth.forbidden'));
            $data = $this->restrictCreatorPlanningPayload($data, $contentPlanningItem);
            $this->assertCreatorCanSubmitPauta($data, $contentPlanningItem);
            if (isset($data['published_url']) && trim((string) $data['published_url']) !== '') {
                $isLive = $contentPlanningItem->approval_flow === ApprovalFlowType::LiveLink
                    || $this->isLiveContentType($contentPlanningItem->content_type?->value);
                if ($isLive && $contentPlanningItem->script_status !== StageApprovalStatus::Approved) {
                    abort(422, __('auth.live_awaiting_script_approval'));
                }
            }
        }

        if ($request->boolean('revert_publication')) {
            abort_if($actorIsCreator, 403, __('auth.forbidden'));
            $contentPlanningItem->loadMissing('recurringContract');
            abort_unless($contentPlanningItem->recurringContract, 404);
            $this->assertCanManage($request, $contentPlanningItem->recurringContract);
            abort_unless(PublicationRevert::planningIsConcluded($contentPlanningItem), 422, __('auth.publication_not_concluded'));
            PublicationRevert::planning($contentPlanningItem);

            return response()->json([
                'data' => new ContentPlanningItemResource($contentPlanningItem->fresh()->load(['creator', 'company'])),
            ]);
        }
        unset($data['revert_publication']);

        if (isset($data['content_type']) && $this->isLiveContentType($data['content_type'])) {
            $data['approval_flow'] = ApprovalFlowType::LiveLink;
        }

        if (isset($data['published_url']) && trim((string) $data['published_url']) !== '') {
            $isLive = $contentPlanningItem->approval_flow === ApprovalFlowType::LiveLink
                || $this->isLiveContentType($data['content_type'] ?? $contentPlanningItem->content_type?->value);
            $materialApproved = $contentPlanningItem->status === ContentPlanningStatus::Approved
                || $contentPlanningItem->status === ContentPlanningStatus::Published
                || $contentPlanningItem->video_status === StageApprovalStatus::Approved;
            $brandPosts = ($data['posting_profile'] ?? $contentPlanningItem->posting_profile) === PostingProfile::Brand;
            // Empresa/admin sempre; criador (quando não é marca) pode concluir com link mesmo sem vídeo enviado.
            $canConcludeWithPublishedLink = ! $actorIsCreator || ! $brandPosts;
            if ($isLive || $materialApproved || $canConcludeWithPublishedLink) {
                $data['status'] = ContentPlanningStatus::Published;
                $data['reviewed_at'] = now();
                if (! $materialApproved && ! $isLive) {
                    $data['video_status'] = StageApprovalStatus::Approved;
                    $flowForPublish = $data['approval_flow'] ?? $contentPlanningItem->approval_flow;
                    if (
                        $flowForPublish !== ApprovalFlowType::VideoOnly
                        && $contentPlanningItem->script_status !== StageApprovalStatus::Approved
                    ) {
                        $data['script_status'] = StageApprovalStatus::Approved;
                    }
                }
            }
        }

        if (isset($data['submission_url']) || isset($data['media_url'])) {
            $data['submitted_at'] = now();
            $data['status'] ??= ContentPlanningStatus::Review;
        }

        if (NotificationService::is($data['script_status'] ?? null, StageApprovalStatus::Submitted)) {
            $data['script_submitted_at'] = now();
            $data['submitted_at'] = now();
            $data['status'] ??= ContentPlanningStatus::Review;
        }

        if (NotificationService::is($data['video_status'] ?? null, StageApprovalStatus::Submitted)) {
            $data['video_submitted_at'] = now();
            $data['submitted_at'] = now();
            $data['status'] ??= ContentPlanningStatus::Review;
        }

        $flow = $data['approval_flow'] ?? $contentPlanningItem->approval_flow;
        $nextVideo = $data['video_status'] ?? $contentPlanningItem->video_status;

        if ($flow === ApprovalFlowType::ScriptAndVideo) {
            if (NotificationService::is($data['script_status'] ?? null, StageApprovalStatus::Approved) && ! NotificationService::is($nextVideo, StageApprovalStatus::Approved)) {
                $data['status'] = ContentPlanningStatus::InProduction;
                $data['reviewed_at'] = now();
            }
            if (NotificationService::is($data['video_status'] ?? null, StageApprovalStatus::Approved)) {
                // Não rebaixa published → approved quando a conclusão veio pelo link da postagem.
                if (! NotificationService::is($data['status'] ?? null, ContentPlanningStatus::Published)) {
                    $data['status'] = ContentPlanningStatus::Approved;
                }
                $data['reviewed_at'] = now();
            }
        }

        if (isset($data['status']) && in_array(NotificationService::value($data['status']), [
            ContentPlanningStatus::Approved->value,
            ContentPlanningStatus::Rejected->value,
            ContentPlanningStatus::Published->value,
        ], true)) {
            $data['reviewed_at'] = now();
        }

        $reactionChanges = [];
        $data = ContentReaction::prepare($contentPlanningItem, $data, $reactionChanges);

        DeliveryMovements::capture($contentPlanningItem, $data);
        $contentPlanningItem->fill($data);

        if (NotificationService::is($data['script_status'] ?? null, StageApprovalStatus::Revision)) {
            RevisionHistory::append(
                $contentPlanningItem,
                'script',
                (string) ($data['script_feedback'] ?? $data['feedback_note'] ?? ''),
            );
        }

        if (NotificationService::is($data['video_status'] ?? null, StageApprovalStatus::Revision)) {
            RevisionHistory::append(
                $contentPlanningItem,
                'video',
                (string) ($data['video_feedback'] ?? $data['feedback_note'] ?? ''),
            );
        }

        $contentPlanningItem->save();

        if (NotificationService::is($data['script_status'] ?? null, StageApprovalStatus::Submitted)) {
            SubmissionVersioning::append($contentPlanningItem, 'script', [
                'script' => $contentPlanningItem->script,
                'script_file_url' => $contentPlanningItem->script_file_url,
                'script_file_name' => $contentPlanningItem->script_file_name,
            ]);
        }

        if (NotificationService::is($data['video_status'] ?? null, StageApprovalStatus::Submitted)) {
            SubmissionVersioning::append($contentPlanningItem, 'video', [
                'media_url' => $contentPlanningItem->media_url ?: $contentPlanningItem->submission_url,
                'submission_url' => $contentPlanningItem->submission_url,
            ]);
        }

        $contentPlanningItem->loadMissing(['creator.user', 'recurringContract']);
        $this->notifyPlanningItemChange($contentPlanningItem, $data);
        ContentReaction::notify(
            $this->notifications,
            (int) $contentPlanningItem->creator_id,
            $contentPlanningItem->notificationTitle(),
            $contentPlanningItem->creatorFocusPath(),
            $reactionChanges,
            ['recurring_contract_id' => $contentPlanningItem->recurring_contract_id],
        );

        if (
            $contentPlanningItem->isVisibleToCreator()
            && (
                isset($data['planned_date'])
                || NotificationService::is($data['status'] ?? null, ContentPlanningStatus::Rejected)
            )
        ) {
            $this->mail->demandUpdated(
                $contentPlanningItem,
                $data['feedback_note'] ?? null,
            );
        }

        if (
            ! $actorIsCreator
            && ! $wasVisibleToCreator
            && $contentPlanningItem->isVisibleToCreator()
            && $contentPlanningItem->recurringContract
        ) {
            $this->notifyPautaReady($contentPlanningItem, $contentPlanningItem->recurringContract);
        }

        return response()->json(['data' => new ContentPlanningItemResource($contentPlanningItem->fresh()->load(['creator', 'company']))]);
    }

    public function destroyItem(Request $request, ContentPlanningItem $contentPlanningItem): JsonResponse
    {
        $contentPlanningItem->loadMissing(['creator.user', 'recurringContract.company']);
        abort_unless($contentPlanningItem->recurringContract, 404);
        $this->assertCanManage($request, $contentPlanningItem->recurringContract);
        if ($contentPlanningItem->creator?->user) {
            $this->mail->demandUpdated($contentPlanningItem, __('auth.item_removed'));
        }
        $contentPlanningItem->delete();

        return response()->json(['message' => __('auth.item_removed')]);
    }

    private function scopeContractsForUser(Builder $query, mixed $user): void
    {
        if ($user->role === UserRole::Company) {
            $query->where('company_id', $user->actingCompanyId());
        } elseif ($user->role === UserRole::Creator) {
            $creatorId = $user->creator?->id;
            $query->where('status', '!=', RecurringContractStatus::PendingAgency)
                ->where(function (Builder $builder) use ($creatorId) {
                    $builder->whereHas('recurringContractCreators', fn ($q) => $q->where('creator_id', $creatorId))
                        ->orWhereHas('contentPlanningItems', fn ($q) => $q->where('creator_id', $creatorId));
                });
        }
    }

    private function eagerLoadForUser(Builder $query, mixed $user, bool $withItems = true): void
    {
        $creatorId = $user->creator?->id;
        if ($user->role === UserRole::Creator && $creatorId) {
            $with = [
                'company',
                'recurringContractCreators' => fn ($q) => $q->where('creator_id', $creatorId)->with('creator'),
            ];
            if ($withItems) {
                $with['contentPlanningItems'] = fn ($q) => $q->where('creator_id', $creatorId)->visibleToCreator()->with(['creator', 'company']);
                $with['excludedPlanningItems'] = $this->excludedPlanningConstraint($creatorId);
            }
            $query->with($with);

            return;
        }

        $with = ['recurringContractCreators.creator'];
        if ($withItems) {
            $with[] = 'contentPlanningItems.creator';
            $with[] = 'contentPlanningItems.company';
            $with['excludedPlanningItems'] = $this->excludedPlanningConstraint();
        }
        $query->with($with);
    }

    /**
     * @return \Closure(Relation): void
     */
    private function excludedPlanningConstraint(?int $creatorId = null): \Closure
    {
        return function ($query) use ($creatorId) {
            $query->select(['id', 'recurring_contract_id', 'creator_id', 'month', 'content_type']);
            if ($creatorId) {
                $query->where('creator_id', $creatorId);
            }
        };
    }

    private function wantsInclude(Request $request, string $key): bool
    {
        return collect(explode(',', $request->string('include')->toString()))
            ->contains(fn ($value) => trim($value) === $key);
    }

    private function loadVisibleRelations(Request $request, RecurringContract $contract): void
    {
        $user = $request->user();
        $creatorId = $user->creator?->id;
        if ($user->role === UserRole::Creator && $creatorId) {
            $contract->load([
                'company',
                'recurringContractCreators' => fn ($q) => $q->where('creator_id', $creatorId)->with('creator'),
                'contentPlanningItems' => fn ($q) => $q->where('creator_id', $creatorId)->visibleToCreator()->with(['creator', 'company']),
                'excludedPlanningItems' => $this->excludedPlanningConstraint($creatorId),
            ]);

            return;
        }

        $contract->load([
            'company',
            'recurringContractCreators.creator',
            'contentPlanningItems.creator',
            'contentPlanningItems.company',
            'excludedPlanningItems' => $this->excludedPlanningConstraint(),
        ]);
    }

    private function isLiveContentType(mixed $type): bool
    {
        if ($type instanceof ContentType) {
            $type = $type->value;
        }

        return in_array($type, ['live', 'live_instagram', 'live_tiktok', 'live_youtube', 'live_meli'], true);
    }

    private function syncMonthlyDeliverables(RecurringContract $contract, RecurringContractCreator $row, ?string $targetMonth = null): int
    {
        $deliverables = $row->monthly_deliverables;
        if (! is_array($deliverables) || $deliverables === []) {
            return 0;
        }

        $anchorDate = $row->start_date ? Carbon::parse($row->start_date) : now();
        if ($targetMonth) {
            $month = $targetMonth;
            $plannedDate = Carbon::createFromFormat('Y-m-d', $targetMonth.'-01')->toDateString();
        } else {
            $month = $anchorDate->format('Y-m');
            $plannedDate = $anchorDate->toDateString();
        }

        $created = 0;

        foreach (self::DELIVERABLE_MAP as $key => $config) {
            $quota = max(0, (int) ($deliverables[$key] ?? 0));
            if ($quota === 0) {
                continue;
            }

            $existing = ContentPlanningItem::withTrashed()
                ->where('recurring_contract_id', $contract->id)
                ->where('creator_id', $row->creator_id)
                ->where('month', $month)
                ->where('content_type', $config['type'])
                ->count();

            $isLive = $this->isLiveContentType($config['type']->value);

            for ($index = $existing + 1; $index <= $quota; $index++) {
                $contract->contentPlanningItems()->create([
                    'company_id' => $contract->company_id,
                    'creator_id' => $row->creator_id,
                    'month' => $month,
                    'content_type' => $config['type'],
                    'title' => null,
                    'planned_date' => $plannedDate,
                    'status' => ContentPlanningStatus::Planned,
                    'approval_flow' => $isLive ? ApprovalFlowType::LiveLink : ApprovalFlowType::ScriptAndVideo,
                    'posting_profile' => PostingProfile::Creator,
                ]);
                $created++;
            }
        }

        return $created;
    }

    private function itemLabel(ContentPlanningItem $item): string
    {
        return $item->notificationTitle();
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function restrictCreatorPlanningPayload(array $data, ContentPlanningItem $item): array
    {
        $allowed = [
            'script',
            'script_file_url',
            'script_file_name',
            'submission_url',
            'media_url',
            'published_url',
            'submission_notes',
            'script_status',
            'video_status',
            'status',
        ];
        abort_if(array_diff_key($data, array_flip($allowed)) !== [], 403, __('auth.forbidden'));
        $data = array_intersect_key($data, array_flip($allowed));

        foreach (['script_status', 'video_status'] as $field) {
            if (isset($data[$field]) && ! NotificationService::is($data[$field], StageApprovalStatus::Submitted)) {
                abort(403, __('auth.forbidden'));
            }
        }

        if (isset($data['status'])) {
            $status = NotificationService::value($data['status']);
            $publishingLive = $status === ContentPlanningStatus::Published->value
                && $this->isLiveContentType($item->content_type);
            if ($status !== ContentPlanningStatus::Review->value && ! $publishingLive) {
                abort(403, __('auth.forbidden'));
            }
            if ($publishingLive && $item->script_status !== StageApprovalStatus::Approved) {
                abort(422, __('auth.live_awaiting_script_approval'));
            }
        }

        if ($item->posting_profile === PostingProfile::Brand && array_key_exists('published_url', $data)) {
            abort(403, __('auth.brand_sends_published_link'));
        }

        return $data;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function assertCreatorCanSubmitPauta(array $data, ContentPlanningItem $item): void
    {
        if ($this->itemHasBriefing($item) || filled($item->pauta_script_file_url)) {
            return;
        }

        $submitting = array_key_exists('script', $data)
            || array_key_exists('script_file_url', $data)
            || array_key_exists('script_file_name', $data)
            || array_key_exists('script_status', $data)
            || array_key_exists('media_url', $data)
            || array_key_exists('submission_url', $data)
            || array_key_exists('published_url', $data)
            || array_key_exists('video_status', $data)
            || array_key_exists('status', $data);

        abort_if($submitting, 422, __('auth.pauta_awaiting_briefing'));
    }

    private function assertCanViewItem(Request $request, ContentPlanningItem $item): void
    {
        $item->loadMissing('recurringContract');
        abort_unless($item->recurringContract, 404);
        $this->assertCanView($request, $item->recurringContract);
    }

    private function assertCanView(Request $request, RecurringContract $contract): void
    {
        $user = $request->user();
        if ($user->role === UserRole::Admin) {
            return;
        }
        if ($user->role === UserRole::Company && $user->belongsToCompany((int) $contract->company_id)) {
            return;
        }
        $creatorId = $user->creator?->id;
        $assigned = $user->role === UserRole::Creator && $creatorId && (
            $contract->recurringContractCreators()->where('creator_id', $creatorId)->exists()
            || $contract->contentPlanningItems()->where('creator_id', $creatorId)->exists()
        );
        if ($assigned) {
            abort_if($contract->isPendingAgency(), 403, __('auth.recurring_awaiting_agency'));

            return;
        }
        abort(403, __('auth.forbidden'));
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function normalizeCreatorPayment(RecurringContract $contract, array $data): array
    {
        $mode = $contract->payment_mode ?? RecurringPaymentMode::Cash;
        $barter = trim((string) ($data['barter_details'] ?? ''));
        $cash = (float) ($data['monthly_cache'] ?? 0);

        if ($mode === RecurringPaymentMode::Barter) {
            if ($barter === '') {
                throw ValidationException::withMessages([
                    'barter_details' => [__('auth.recurring_barter_required')],
                ]);
            }
            $data['barter_details'] = $barter;
            $data['monthly_cache'] = 0;
            $data['monthly_fee'] = 0;

            return $data;
        }

        if ($mode === RecurringPaymentMode::Cash) {
            $data['barter_details'] = null;

            return $data;
        }

        if ($cash <= 0 && $barter === '') {
            throw ValidationException::withMessages([
                'barter_details' => [__('auth.recurring_payment_required')],
            ]);
        }

        $data['barter_details'] = $barter !== '' ? $barter : null;
        if ($cash <= 0) {
            $data['monthly_cache'] = 0;
        }

        return $data;
    }

    private function assertCanManage(Request $request, RecurringContract $contract): void
    {
        $user = $request->user();
        if ($user->role === UserRole::Admin) {
            return;
        }
        if ($user->role === UserRole::Company && $user->belongsToCompany((int) $contract->company_id)) {
            return;
        }
        abort(403, __('auth.forbidden'));
    }

    /**
     * @param  list<int|string>  $creatorIds
     */
    private function assertCompanyCanAssignCreators(Request $request, array $creatorIds, ?RecurringContract $contract = null): void
    {
        if ($request->user()?->role !== UserRole::Company || $creatorIds === []) {
            return;
        }

        $companyId = (int) $request->user()->actingCompanyId();
        abort_unless($companyId, 403, __('auth.company_not_linked'));

        $ids = array_values(array_unique(array_map('intval', $creatorIds)));
        $alreadyAttached = $contract
            ? array_map('intval', $contract->recurringContractCreators()->whereIn('creator_id', $ids)->pluck('creator_id')->all())
            : [];
        $pending = array_values(array_diff($ids, $alreadyAttached));
        if ($pending === []) {
            return;
        }

        $allowed = Creator::query()->inCompanyPool($companyId)->whereIn('id', $pending)->count();
        abort_unless($allowed === count($pending), 403, __('auth.creator_not_in_company_pool'));
    }

    private function notifyAgencyReview(RecurringContract $contract): void
    {
        $this->notifications->notifyAdmins(
            __('auth.agency_review_recurring_title'),
            __('auth.agency_review_recurring', ['name' => $contract->title]),
            NotificationType::Approval,
            '/recurring/'.$contract->id,
            ['recurring_contract_id' => $contract->id],
        );
    }

    private function notifyReleasedIfNeeded(RecurringContract $contract, mixed $previousStatus): void
    {
        $wasPending = $previousStatus === RecurringContractStatus::PendingAgency
            || $previousStatus === RecurringContractStatus::PendingAgency->value;
        if (! $wasPending || $contract->isPendingAgency()) {
            return;
        }

        $this->notifications->notifyCompany((int) $contract->company_id, [
            'recurring_contract_id' => $contract->id,
            'title' => __('auth.agency_approved_recurring_title'),
            'message' => __('auth.agency_approved_recurring', ['name' => $contract->title]),
            'type' => NotificationType::Approval,
            'link' => '/recurring/'.$contract->id,
        ]);

        $contract->loadMissing(['recurringContractCreators', 'contentPlanningItems']);
        $creatorIds = $contract->recurringContractCreators->pluck('creator_id')
            ->merge($contract->contentPlanningItems->pluck('creator_id'))
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->filter();
        foreach ($creatorIds as $creatorId) {
            $this->notifyRecurringAssigned($contract, $creatorId);
        }
    }

    private function ensureContractCreator(RecurringContract $contract, int $creatorId): RecurringContractCreator
    {
        return $contract->recurringContractCreators()->firstOrCreate(
            ['creator_id' => $creatorId],
            ['start_date' => $contract->start_date?->toDateString()],
        );
    }

    private function publishIfActorCan(Request $request, RecurringContract $contract): void
    {
        if (! $contract->isPendingAgency() || ! $request->user()?->canPublishWithoutApproval()) {
            return;
        }

        $previous = $contract->status;
        $contract->update(['status' => RecurringContractStatus::Active]);
        $this->notifyReleasedIfNeeded($contract, $previous);
    }

    private function notifyRecurringAssigned(RecurringContract $contract, int $creatorId): void
    {
        $this->notifications->notifyCreator($creatorId, [
            'recurring_contract_id' => $contract->id,
            'title' => __('auth.recurring_assigned_title'),
            'message' => __('auth.recurring_assigned', ['project' => $contract->title]),
            'type' => NotificationType::Contract,
            'link' => '/creators/'.$creatorId.'?tab=recurring',
        ]);
        $creator = Creator::query()->with('user')->find($creatorId);
        if ($creator?->user) {
            $this->mail->demandAssignedToCreator($creator, $contract);
        }
    }

    private function notifyPautaReady(ContentPlanningItem $item, RecurringContract $contract): void
    {
        $this->notifications->notifyCreator($item->creator_id, [
            'recurring_contract_id' => $contract->id,
            'title' => __('auth.pauta_ready_title'),
            'message' => __('auth.pauta_ready', [
                'title' => $this->itemLabel($item),
                'project' => $contract->title,
            ]),
            'type' => NotificationType::Contract,
            'link' => $item->creatorFocusPath(),
        ]);
        $item->loadMissing('creator.user');
        if ($item->creator?->user) {
            $this->mail->demandAssignedToCreator($item->creator, $contract, $item);
        }
    }

    private function itemHasBriefing(ContentPlanningItem $item): bool
    {
        if (trim((string) ($item->briefing ?: $item->briefing_note)) !== '') {
            return true;
        }

        return $this->briefingFieldsSummary($item->briefing_fields ?? []) !== '';
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function normalizeBriefingPayload(array &$data): void
    {
        if (isset($data['briefing']) && is_array($data['briefing'])) {
            $data['briefing_fields'] = array_merge($data['briefing_fields'] ?? [], $data['briefing']);
            unset($data['briefing']);
        }

        if (! isset($data['briefing_fields']) || ! is_array($data['briefing_fields'])) {
            return;
        }

        $data['briefing_fields'] = $this->sanitizeBriefingFields($data['briefing_fields']);
        $summary = $this->briefingFieldsSummary($data['briefing_fields']);
        if ($summary !== '' && (! array_key_exists('briefing', $data) || $data['briefing'] === null || $data['briefing'] === '')) {
            $data['briefing'] = $summary;
        }
        if (is_string($data['briefing'] ?? null)) {
            $data['briefing'] = trim((string) $data['briefing']) ?: null;
        }
    }

    /**
     * @param  array<string, mixed>  $fields
     * @return array<string, string|null>
     */
    private function sanitizeBriefingFields(array $fields): array
    {
        $clean = [];
        foreach (['product', 'key_message', 'must_have', 'donts', 'cta', 'hashtags'] as $key) {
            $value = $fields[$key] ?? null;
            if (is_string($value) || is_numeric($value)) {
                $trimmed = trim((string) $value);
                $clean[$key] = $trimmed === '' ? null : $trimmed;
            } else {
                $clean[$key] = null;
            }
        }

        return $clean;
    }

    /**
     * @param  array<string, mixed>  $fields
     */
    private function briefingFieldsSummary(array $fields): string
    {
        $parts = [];
        foreach (['product', 'key_message', 'must_have', 'donts', 'cta', 'hashtags'] as $key) {
            $value = trim((string) ($fields[$key] ?? ''));
            if ($value !== '') {
                $parts[] = $value;
            }
        }

        return implode("\n\n", $parts);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function notifyPlanningItemChange(ContentPlanningItem $item, array $data): void
    {
        $creatorId = $item->creator_id;
        $contractId = $item->recurring_contract_id;
        $companyId = (int) ($item->company_id ?: $item->recurringContract?->company_id);
        $projectTitle = $item->recurringContract?->title ?? '';
        $itemTitle = $this->itemLabel($item);
        $companyLink = $item->agencyFocusPath();
        $creatorLink = $item->creatorFocusPath();
        $script = NotificationService::value($data['script_status'] ?? null);
        $video = NotificationService::value($data['video_status'] ?? null);
        $status = NotificationService::value($data['status'] ?? null);
        $materialApproved = $video === StageApprovalStatus::Approved->value
            || (
                $status === ContentPlanningStatus::Approved->value
                && $video === null
                && $script !== StageApprovalStatus::Approved->value
            );

        if ($companyId && $script === StageApprovalStatus::Submitted->value) {
            $this->notifications->notifyCompany($companyId, [
                'creator_id' => $creatorId,
                'recurring_contract_id' => $contractId,
                'title' => __('auth.script_submitted_title'),
                'message' => __('auth.script_submitted', ['title' => $itemTitle, 'project' => $projectTitle]),
                'type' => NotificationType::DeliveryReview,
                'link' => $companyLink,
            ]);
            $this->notifications->notifyAdmins(
                __('auth.script_submitted_title'),
                __('auth.script_submitted', ['title' => $itemTitle, 'project' => $projectTitle]),
                NotificationType::DeliveryReview,
                $companyLink,
                ['creator_id' => $creatorId, 'recurring_contract_id' => $contractId],
            );
        }

        if ($companyId && $video === StageApprovalStatus::Submitted->value) {
            $this->notifications->notifyCompany($companyId, [
                'creator_id' => $creatorId,
                'recurring_contract_id' => $contractId,
                'title' => __('auth.video_submitted_title'),
                'message' => __('auth.video_submitted', ['title' => $itemTitle, 'project' => $projectTitle]),
                'type' => NotificationType::DeliveryReview,
                'link' => $companyLink,
            ]);
            $this->notifications->notifyAdmins(
                __('auth.video_submitted_title'),
                __('auth.video_submitted', ['title' => $itemTitle, 'project' => $projectTitle]),
                NotificationType::DeliveryReview,
                $companyLink,
                ['creator_id' => $creatorId, 'recurring_contract_id' => $contractId],
            );
        }

        if (
            $companyId
            && (isset($data['submission_url']) || isset($data['media_url']))
            && $script !== StageApprovalStatus::Submitted->value
            && $video !== StageApprovalStatus::Submitted->value
        ) {
            $this->notifications->notifyCompany($companyId, [
                'creator_id' => $creatorId,
                'recurring_contract_id' => $contractId,
                'title' => __('auth.video_submitted_title'),
                'message' => __('auth.video_submitted', ['title' => $itemTitle, 'project' => $projectTitle]),
                'type' => NotificationType::DeliveryReview,
                'link' => $companyLink,
            ]);
            $this->notifications->notifyAdmins(
                __('auth.video_submitted_title'),
                __('auth.video_submitted', ['title' => $itemTitle, 'project' => $projectTitle]),
                NotificationType::DeliveryReview,
                $companyLink,
                ['creator_id' => $creatorId, 'recurring_contract_id' => $contractId],
            );
        }

        if ($script === StageApprovalStatus::Approved->value && ! $materialApproved) {
            $this->notifications->notifyCreator($creatorId, [
                'recurring_contract_id' => $contractId,
                'title' => __('auth.script_approved_title'),
                'message' => __('auth.script_approved', ['title' => $itemTitle, 'project' => $projectTitle]),
                'type' => NotificationType::Approval,
                'link' => $creatorLink,
            ]);
        }

        if ($materialApproved) {
            $this->notifications->notifyCreator($creatorId, [
                'recurring_contract_id' => $contractId,
                'title' => __('auth.material_approved_title'),
                'message' => __('auth.material_approved', ['title' => $itemTitle, 'project' => $projectTitle]),
                'type' => NotificationType::Approval,
                'link' => $creatorLink,
            ]);
        }

        if ($status === ContentPlanningStatus::Published->value) {
            $this->notifications->notifyCreator($creatorId, [
                'recurring_contract_id' => $contractId,
                'title' => __('auth.material_published_title'),
                'message' => __('auth.material_published', ['title' => $itemTitle, 'project' => $projectTitle]),
                'type' => NotificationType::Approval,
                'link' => $creatorLink,
            ]);
        }

        if ($script === StageApprovalStatus::Revision->value && $video !== StageApprovalStatus::Revision->value) {
            $this->notifications->notifyCreator($creatorId, [
                'recurring_contract_id' => $contractId,
                'title' => __('auth.material_revision_title'),
                'message' => ($data['script_feedback'] ?? '')
                    ?: __('auth.material_revision', ['title' => $itemTitle]),
                'type' => NotificationType::DeliveryReview,
                'link' => $creatorLink,
            ]);
        }

        if ($video === StageApprovalStatus::Revision->value) {
            $this->notifications->notifyCreator($creatorId, [
                'recurring_contract_id' => $contractId,
                'title' => __('auth.material_revision_title'),
                'message' => ($data['video_feedback'] ?? $data['feedback_note'] ?? '')
                    ?: __('auth.material_revision', ['title' => $itemTitle]),
                'type' => NotificationType::DeliveryReview,
                'link' => $creatorLink,
            ]);
        }

        $user = $item->creator?->user;
        $ids = ['creator_id' => $creatorId, 'company_id' => $companyId];
        if ($companyId && $item->creator && (
            $script === StageApprovalStatus::Submitted->value
            || $video === StageApprovalStatus::Submitted->value
            || isset($data['submission_url'])
            || isset($data['media_url'])
        )) {
            $this->mail->deliverySubmitted($companyId, $item->creator, $itemTitle, $companyLink, $ids, $item->recurringContract);
        }
        if ($user && ($materialApproved || $status === ContentPlanningStatus::Published->value || $status === ContentPlanningStatus::Approved->value)) {
            $this->mail->deliveryApproved($user, $projectTitle, $itemTitle, $creatorLink, $ids);
        }
        if ($user && ($script === StageApprovalStatus::Revision->value || $video === StageApprovalStatus::Revision->value)) {
            $this->mail->revisionRequested(
                $user,
                $projectTitle,
                $itemTitle,
                (string) ($data['video_feedback'] ?? $data['script_feedback'] ?? $data['feedback_note'] ?? ''),
                $creatorLink,
                $ids,
            );
        }
    }
}
