<?php

namespace App\Http\Controllers\Api;

use App\Enums\CompanyStatus;
use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\Company;
use App\Models\Creator;
use App\Models\CreatorProgram;
use App\Models\CreatorProgramContent;
use App\Models\CreatorProgramCriterion;
use App\Models\CreatorProgramLevel;
use App\Models\CreatorProgramLevelCategory;
use App\Models\CreatorProgramInvite;
use App\Models\CreatorProgramMember;
use App\Models\CreatorProgramMetric;
use App\Jobs\SyncCreatorProgramHashtagsJob;
use App\Services\CreatorProgramService;
use App\Support\CreatorProgramTemplates;
use App\Support\MetricsSyncStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class CreatorProgramController extends Controller
{
    public function __construct(private readonly CreatorProgramService $programs) {}

    public function templates(): JsonResponse
    {
        return response()->json([
            'data' => CreatorProgramTemplates::catalog(),
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = CreatorProgram::query()
            ->with(['company:id,name', 'levels', 'criteria'])
            ->withCount('members')
            ->orderByDesc('id');

        if ($user->role === UserRole::Company) {
            $companyId = (int) $user->actingCompanyId();
            abort_unless($companyId, 403, __('auth.company_not_linked'));
            $query->where('company_id', $companyId);
        } elseif ($user->role === UserRole::Creator) {
            $creatorId = (int) $user->creator?->id;
            abort_unless($creatorId, 403, __('auth.forbidden'));
            $query->where('status', 'published')
                ->where(function ($inner) use ($creatorId) {
                    $inner->whereHas('members', fn ($members) => $members->where('creator_id', $creatorId))
                        ->orWhereHas('invites', fn ($invites) => $invites->where('creator_id', $creatorId)->whereIn('status', ['pending', 'negotiating']));
                });
        } elseif ($request->filled('company_id')) {
            $query->where('company_id', $request->integer('company_id'));
        }

        $withRanking = $user->role === UserRole::Creator;
        $rows = $query->get()->map(function (CreatorProgram $program) use ($withRanking, $user) {
            $payload = $this->programs->present($program, $withRanking);
            if ($user->role === UserRole::Creator) {
                unset($payload['invites'], $payload['applications']);
                $payload = $this->withoutCriteria($payload);
                $payload = $this->onlyOwnContents($payload, (int) $user->creator?->id);
            }

            return $payload;
        });

        return response()->json(['data' => $rows]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless(in_array($user->role, [UserRole::Admin, UserRole::Company], true), 403, __('auth.forbidden'));

        $data = $request->validate([
            'company_id' => [$user->role === UserRole::Admin ? 'required' : 'nullable', 'integer', 'exists:companies,id'],
            'name' => ['nullable', 'string', 'max:120'],
            'slug' => ['nullable', 'string', 'max:80'],
            'subtitle' => ['nullable', 'string', 'max:180'],
            'description' => ['nullable', 'string', 'max:2000'],
            'template' => ['nullable', 'string', Rule::in(['custom', 'cricut_2027'])],
        ]);

        $companyId = $user->role === UserRole::Company
            ? (int) $user->actingCompanyId()
            : (int) $data['company_id'];
        abort_unless($companyId, 422, __('auth.company_not_linked'));
        if ($user->role === UserRole::Company) {
            abort_unless($user->belongsToCompany($companyId), 403, __('auth.forbidden'));
        }
        Company::assertApproved($companyId);
        $company = Company::query()->findOrFail($companyId);

        if (($data['template'] ?? 'custom') === 'custom' && ! filled($data['name'] ?? null)) {
            return response()->json([
                'message' => __('validation.required', ['attribute' => 'name']),
                'errors' => ['name' => [__('validation.required', ['attribute' => 'name'])]],
            ], 422);
        }

        $program = $this->programs->create($company, $data);

        return response()->json(['data' => $this->programs->present($program, true)], 201);
    }

    public function show(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        $this->assertCanView($request, $creatorProgram);
        $payload = $this->programs->present($creatorProgram, true);
        if ($request->user()?->role === UserRole::Creator) {
            unset($payload['invites'], $payload['applications']);
            $payload = $this->withoutCriteria($payload);
            $payload = $this->onlyOwnContents($payload, (int) $request->user()?->creator?->id);
        }

        return response()->json([
            'data' => $payload,
        ]);
    }

    public function update(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'slug' => ['sometimes', 'required', 'string', 'max:80'],
            'subtitle' => ['nullable', 'string', 'max:180'],
            'description' => ['nullable', 'string', 'max:2000'],
            'logo_url' => ['nullable', 'string', 'max:500'],
            'banner_url' => ['nullable', 'string', 'max:500'],
            'primary_color' => ['nullable', 'string', 'max:20'],
            'button_color' => ['nullable', 'string', 'max:20'],
            'background_color' => ['nullable', 'string', 'max:20'],
            'ignore_missing_metrics' => ['sometimes', 'boolean'],
            'count_only_active_months' => ['sometimes', 'boolean'],
            'bonus_enabled' => ['sometimes', 'boolean'],
            'hashtags' => ['nullable'],
        ]);

        $program = $this->programs->update($creatorProgram, $data);

        return response()->json(['data' => $this->programs->present($program, true)]);
    }

    public function publish(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);

        return response()->json([
            'data' => $this->programs->present($this->programs->publish($creatorProgram->load('company')), true),
        ]);
    }

    public function disable(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);

        return response()->json([
            'data' => $this->programs->present($this->programs->disable($creatorProgram), true),
        ]);
    }

    public function destroy(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        $creatorProgram->delete();

        return response()->json(['message' => __('auth.creator_program_removed')]);
    }

    public function storeLevel(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        $data = $request->validate($this->levelRules(true));
        $this->programs->saveLevel($creatorProgram, $data);

        return response()->json(['data' => $this->programs->present($creatorProgram->fresh(), true)], 201);
    }

    public function updateLevel(Request $request, CreatorProgram $creatorProgram, CreatorProgramLevel $level): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        abort_unless((int) $level->creator_program_id === (int) $creatorProgram->id, 404);
        $data = $request->validate($this->levelRules(false));
        $this->programs->saveLevel($creatorProgram, $data, $level);

        return response()->json(['data' => $this->programs->present($creatorProgram->fresh(), true)]);
    }

    public function destroyLevel(Request $request, CreatorProgram $creatorProgram, CreatorProgramLevel $level): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        abort_unless((int) $level->creator_program_id === (int) $creatorProgram->id, 404);
        $level->delete();

        return response()->json(['data' => $this->programs->present($creatorProgram->fresh(), true)]);
    }

    public function storeCategory(Request $request, CreatorProgram $creatorProgram, CreatorProgramLevel $level): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        abort_unless((int) $level->creator_program_id === (int) $creatorProgram->id, 404);
        $data = $request->validate($this->categoryRules(true));
        $this->programs->saveCategory($creatorProgram, $level, $data);

        return response()->json(['data' => $this->programs->present($creatorProgram->fresh(), true)], 201);
    }

    public function updateCategory(Request $request, CreatorProgram $creatorProgram, CreatorProgramLevel $level, CreatorProgramLevelCategory $category): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        abort_unless((int) $level->creator_program_id === (int) $creatorProgram->id, 404);
        abort_unless((int) $category->creator_program_level_id === (int) $level->id, 404);
        $data = $request->validate($this->categoryRules(false));
        $this->programs->saveCategory($creatorProgram, $level, $data, $category);

        return response()->json(['data' => $this->programs->present($creatorProgram->fresh(), true)]);
    }

    public function destroyCategory(Request $request, CreatorProgram $creatorProgram, CreatorProgramLevel $level, CreatorProgramLevelCategory $category): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        abort_unless((int) $level->creator_program_id === (int) $creatorProgram->id, 404);
        abort_unless((int) $category->creator_program_level_id === (int) $level->id, 404);
        $category->delete();

        return response()->json(['data' => $this->programs->present($creatorProgram->fresh(), true)]);
    }

    public function storeCriterion(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        $data = $request->validate($this->criterionRules(true));
        $this->programs->saveCriterion($creatorProgram, $data);

        return response()->json(['data' => $this->programs->present($creatorProgram->fresh(), true)], 201);
    }

    public function updateCriterion(Request $request, CreatorProgram $creatorProgram, CreatorProgramCriterion $criterion): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        abort_unless((int) $criterion->creator_program_id === (int) $creatorProgram->id, 404);
        $data = $request->validate($this->criterionRules(false));
        $this->programs->saveCriterion($creatorProgram, [...$criterion->only([
            'key', 'name', 'description', 'source', 'direction', 'target', 'weight', 'unit', 'position',
        ]), 'level_id' => $criterion->creator_program_level_id, ...$data], $criterion);

        return response()->json(['data' => $this->programs->present($creatorProgram->fresh(), true)]);
    }

    public function destroyCriterion(Request $request, CreatorProgram $creatorProgram, CreatorProgramCriterion $criterion): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        abort_unless((int) $criterion->creator_program_id === (int) $creatorProgram->id, 404);
        $criterion->delete();

        return response()->json(['data' => $this->programs->present($creatorProgram->fresh(), true)]);
    }

    public function storeMember(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        $data = $request->validate([
            'creator_id' => ['required', 'integer', 'exists:creators,id'],
            'level_id' => ['nullable', 'integer'],
            'note' => ['nullable', 'string', 'max:1000'],
        ]);
        $creator = Creator::query()->findOrFail((int) $data['creator_id']);
        $this->programs->invite(
            $creatorProgram,
            $creator,
            isset($data['level_id']) ? (int) $data['level_id'] : null,
            $data['note'] ?? null,
            $request->user()?->id,
        );

        return response()->json(['data' => $this->programs->present($creatorProgram->fresh(), true)]);
    }

    public function inviteCandidates(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);

        return response()->json(['data' => $this->programs->inviteCandidates($creatorProgram)]);
    }

    public function updateLanding(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        abort_unless($request->user()?->role === UserRole::Admin, 403, __('auth.forbidden'));
        $this->assertCanManage($request, $creatorProgram);
        $data = $request->validate([
            'landing_title' => ['nullable', 'string', 'max:180'],
            'landing_description' => ['nullable', 'string', 'max:2000'],
            'landing_details' => ['nullable', 'string', 'max:4000'],
            'landing_cta_text' => ['nullable', 'string', 'max:80'],
        ]);

        return response()->json([
            'data' => $this->programs->present($this->programs->updateLanding($creatorProgram, $data), true),
        ]);
    }

    public function publishLanding(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        abort_unless($request->user()?->role === UserRole::Admin, 403, __('auth.forbidden'));
        $this->assertCanManage($request, $creatorProgram);

        return response()->json([
            'data' => $this->programs->present($this->programs->publishLanding($creatorProgram->load('company')), true),
        ]);
    }

    public function disableLanding(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        abort_unless($request->user()?->role === UserRole::Admin, 403, __('auth.forbidden'));
        $this->assertCanManage($request, $creatorProgram);

        return response()->json([
            'data' => $this->programs->present($this->programs->disableLanding($creatorProgram), true),
        ]);
    }

    public function showLanding(Request $request, string $slug): JsonResponse
    {
        $program = CreatorProgram::query()
            ->with(['company', 'levels'])
            ->where('slug', CreatorProgram::normalizeSlug($slug))
            ->first();
        abort_unless($program?->company, 404, __('auth.creator_program_landing_unavailable'));

        $public = $program->isLandingPublished() && $program->company->status === CompanyStatus::Active;
        if (! $public) {
            $user = $request->user('sanctum');
            abort_unless($user?->role === UserRole::Admin, 404, __('auth.creator_program_landing_unavailable'));
        }

        return response()->json([
            'data' => $this->programs->presentLanding($program, ! $public),
        ]);
    }

    public function applyLanding(Request $request, string $slug): JsonResponse
    {
        $user = $request->user();
        abort_unless($user?->role === UserRole::Creator && $user->creator, 403, __('auth.forbidden'));

        $program = CreatorProgram::query()
            ->with('company')
            ->where('slug', CreatorProgram::normalizeSlug($slug))
            ->first();
        abort_unless($program?->company && $program->company->status === CompanyStatus::Active, 404, __('auth.creator_program_landing_unavailable'));

        $application = $this->programs->applyFromLanding($program, $user->creator);

        return response()->json([
            'data' => [
                'id' => $application->id,
                'status' => $application->status,
                'program_id' => $program->id,
                'program_name' => $program->name,
            ],
        ]);
    }

    public function updateMember(Request $request, CreatorProgram $creatorProgram, Creator $creator): JsonResponse
    {
        abort(422, __('auth.creator_program_level_manual'));
    }

    public function myInvites(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->role === UserRole::Creator && $user->creator, 403, __('auth.forbidden'));
        $rows = CreatorProgramInvite::query()
            ->with(['program.company', 'level', 'creator'])
            ->where('creator_id', $user->creator->id)
            ->whereIn('status', ['pending', 'negotiating'])
            ->orderByDesc('id')
            ->get()
            ->map(fn (CreatorProgramInvite $invite) => $this->programs->presentInvite($invite));

        return response()->json(['data' => $rows]);
    }

    public function negotiateInvite(Request $request, CreatorProgram $creatorProgram, CreatorProgramInvite $invite): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        abort_unless((int) $invite->creator_program_id === (int) $creatorProgram->id, 404);
        $data = $request->validate([
            'note' => ['nullable', 'string', 'max:1000'],
        ]);
        $this->programs->negotiate($invite, $data['note'] ?? null);

        return response()->json(['data' => $this->programs->present($creatorProgram->fresh(), true)]);
    }

    public function acceptInvite(Request $request, CreatorProgramInvite $invite): JsonResponse
    {
        $this->assertOwnInvite($request, $invite);
        $this->programs->respond($invite, true);

        return response()->json(['data' => $this->programs->presentInvite($invite->fresh(['program.company', 'level', 'creator']))]);
    }

    public function declineInvite(Request $request, CreatorProgramInvite $invite): JsonResponse
    {
        $this->assertOwnInvite($request, $invite);
        $this->programs->respond($invite, false);

        return response()->json(['data' => $this->programs->presentInvite($invite->fresh(['program.company', 'level', 'creator']))]);
    }

    public function destroyMember(Request $request, CreatorProgram $creatorProgram, Creator $creator): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        CreatorProgramMember::query()
            ->where('creator_program_id', $creatorProgram->id)
            ->where('creator_id', $creator->id)
            ->delete();
        CreatorProgramMetric::query()
            ->where('creator_program_id', $creatorProgram->id)
            ->where('creator_id', $creator->id)
            ->delete();

        return response()->json(['data' => $this->programs->present($creatorProgram->fresh(), true)]);
    }

    public function saveMetrics(Request $request, CreatorProgram $creatorProgram, Creator $creator): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        $data = $request->validate([
            'entries' => ['required', 'array', 'min:1'],
            'entries.*.criterion_id' => ['required', 'integer'],
            'entries.*.month' => ['required', 'date_format:Y-m'],
            'entries.*.value' => ['required', 'numeric', 'min:0', 'max:99999999'],
        ]);
        $this->programs->saveMetrics($creatorProgram, $creator, $data['entries']);

        return response()->json(['data' => $this->programs->present($creatorProgram->fresh(), true)]);
    }

    public function showPublic(Request $request, string $slug): JsonResponse
    {
        $program = CreatorProgram::query()
            ->with(['company', 'levels', 'criteria', 'members.creator', 'members.level'])
            ->where('slug', CreatorProgram::normalizeSlug($slug))
            ->first();
        abort_unless($program?->company, 404, __('auth.creator_program_unavailable'));

        $public = $program->isPublished() && $program->company->status === CompanyStatus::Active;
        if (! $public) {
            $user = $request->user('sanctum');
            $canPreview = $user && (
                $user->role === UserRole::Admin
                || ($user->role === UserRole::Company && $user->belongsToCompany((int) $program->company_id))
            );
            abort_unless($canPreview, 404, __('auth.creator_program_unavailable'));
        }

        $payload = $this->programs->present($program, true);
        unset($payload['invites'], $payload['applications']);
        $user = $request->user('sanctum');
        $viewer = null;
        if ($user?->role === UserRole::Creator && $user->creator) {
            $creatorId = (int) $user->creator->id;
            foreach ($payload['ranking'] as $row) {
                if ((int) ($row['creator_id'] ?? 0) === $creatorId) {
                    $viewer = $row;
                    break;
                }
            }
        }

        $payload = $this->withoutCriteria($payload);
        $payload = $this->onlyOwnContents($payload, $user?->role === UserRole::Creator ? (int) $user->creator?->id : 0);
        if (is_array($viewer)) {
            unset($viewer['criteria']);
        }

        return response()->json([
            'data' => [
                ...$payload,
                'preview' => ! $public,
                'viewer' => $viewer,
            ],
        ]);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function withoutCriteria(array $payload): array
    {
        $payload['criteria'] = [];
        if (isset($payload['levels'])) {
            $levels = $payload['levels'] instanceof \Illuminate\Support\Collection
                ? $payload['levels']->all()
                : $payload['levels'];
            if (is_array($levels)) {
                $payload['levels'] = array_map(function ($level) {
                    if (is_array($level)) {
                        $level['criteria'] = [];
                    }

                    return $level;
                }, $levels);
            }
        }
        foreach (['ranking', 'members'] as $key) {
            if (! isset($payload[$key])) {
                continue;
            }
            $rows = $payload[$key] instanceof \Illuminate\Support\Collection
                ? $payload[$key]->all()
                : $payload[$key];
            if (! is_array($rows)) {
                continue;
            }
            $payload[$key] = array_map(function ($row) {
                if (is_array($row)) {
                    unset($row['criteria']);
                }

                return $row;
            }, $rows);
        }
        if (isset($payload['viewer']) && is_array($payload['viewer'])) {
            unset($payload['viewer']['criteria']);
        }

        return $payload;
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function onlyOwnContents(array $payload, int $creatorId): array
    {
        $rows = $payload['contents'] ?? [];
        if ($rows instanceof \Illuminate\Support\Collection) {
            $rows = $rows->all();
        }
        if (! is_array($rows) || $creatorId < 1) {
            $payload['contents'] = [];
            unset($payload['level_metrics'], $payload['dashboard'], $payload['applications']);

            return $payload;
        }

        $payload['contents'] = array_values(array_filter(
            $rows,
            fn ($row) => is_array($row) && (int) ($row['creator_id'] ?? 0) === $creatorId,
        ));
        unset($payload['level_metrics'], $payload['dashboard'], $payload['applications']);

        return $payload;
    }

    /**
     * @return array<string, mixed>
     */
    private function levelRules(bool $creating): array
    {
        return [
            'name' => [$creating ? 'required' : 'sometimes', 'required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:500'],
            'entry_criterion' => ['nullable', 'string', 'max:255'],
            'delivery' => ['nullable', 'string', 'max:255'],
            'perk' => ['nullable', 'string', 'max:255'],
            'min_score' => ['nullable', 'integer', 'min:0', 'max:120'],
            'position' => ['nullable', 'integer', 'min:1', 'max:100'],
            'color' => ['nullable', 'string', 'max:20'],
            'delivery_mode' => ['nullable', 'string', Rule::in(['links', 'recurring'])],
            'recurring_contract_id' => ['nullable', 'integer', 'exists:recurring_contracts,id'],
            'monthly_quota' => ['nullable', 'integer', 'min:0', 'max:100'],
            'hashtags' => ['nullable'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function categoryRules(bool $creating): array
    {
        return [
            'name' => [$creating ? 'required' : 'sometimes', 'required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:500'],
            'briefing' => ['nullable', 'string', 'max:10000'],
            'position' => ['nullable', 'integer', 'min:1', 'max:100'],
        ];
    }

    public function syncHashtags(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);
        $data = $request->validate([
            'force' => ['sometimes', 'boolean'],
        ]);
        $creatorProgram->loadMissing('levels');
        $hasLevelTags = $creatorProgram->levels->contains(
            fn ($level) => ! $level->usesRecurring() && $level->trackingHashtags($creatorProgram) !== [],
        );
        abort_if(! $hasLevelTags, 422, __('auth.creator_program_hashtags_required'));

        $key = MetricsSyncStatus::programKey($creatorProgram->id);
        if (! MetricsSyncStatus::busy($key)) {
            MetricsSyncStatus::put($key, MetricsSyncStatus::QUEUED);
            $job = new SyncCreatorProgramHashtagsJob(
                $creatorProgram->id,
                (bool) ($data['force'] ?? false),
            );
            if (app()->runningUnitTests()) {
                dispatch_sync($job);
            } else {
                dispatch($job)->afterResponse();
            }
        }

        return $this->hashtagSyncResponse($creatorProgram, $key);
    }

    public function hashtagSyncStatus(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        $this->assertCanManage($request, $creatorProgram);

        return $this->hashtagSyncResponse($creatorProgram, MetricsSyncStatus::programKey($creatorProgram->id));
    }

    public function storeContent(Request $request, CreatorProgram $creatorProgram): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->role === UserRole::Creator && $user->creator, 403, __('auth.forbidden'));
        $this->assertCanView($request, $creatorProgram);
        $data = $request->validate([
            'url' => ['required', 'string', 'max:2048'],
        ]);
        $this->programs->submitContent($creatorProgram, $user->creator, (string) $data['url']);
        $payload = $this->programs->present($creatorProgram->fresh(), true);
        unset($payload['invites']);
        $payload = $this->withoutCriteria($payload);
        $payload = $this->onlyOwnContents($payload, (int) $user->creator->id);

        return response()->json(['data' => $payload], 201);
    }

    public function destroyContent(Request $request, CreatorProgram $creatorProgram, CreatorProgramContent $content): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->role === UserRole::Creator && $user->creator, 403, __('auth.forbidden'));
        $this->programs->removeContent($creatorProgram, $content, $user->creator);
        $payload = $this->programs->present($creatorProgram->fresh(), true);
        unset($payload['invites']);
        $payload = $this->withoutCriteria($payload);
        $payload = $this->onlyOwnContents($payload, (int) $user->creator->id);

        return response()->json(['data' => $payload]);
    }

    /**
     * @return array<string, mixed>
     */
    private function criterionRules(bool $creating): array
    {
        return [
            'key' => ['nullable', 'string', 'max:40'],
            'level_id' => [$creating ? 'required' : 'sometimes', 'integer'],
            'name' => [$creating ? 'required' : 'sometimes', 'required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:255'],
            'source' => [$creating ? 'required' : 'sometimes', 'string', Rule::in(['coupon_orders', 'coupon_amount', 'engagement', 'views', 'cpm', 'manual'])],
            'direction' => ['nullable', 'string', Rule::in(['higher', 'lower'])],
            'target' => ['nullable', 'numeric', 'min:0'],
            'weight' => ['nullable', 'integer', 'min:0', 'max:100'],
            'unit' => ['nullable', 'string', 'max:20'],
            'position' => ['nullable', 'integer', 'min:1', 'max:100'],
        ];
    }

    private function assertOwnInvite(Request $request, CreatorProgramInvite $invite): void
    {
        $user = $request->user();
        abort_unless(
            $user->role === UserRole::Creator && $user->creator && (int) $invite->creator_id === (int) $user->creator->id,
            403,
            __('auth.forbidden'),
        );
    }

    private function hashtagSyncResponse(CreatorProgram $program, string $key): JsonResponse
    {
        $state = MetricsSyncStatus::get($key) ?? ['status' => MetricsSyncStatus::IDLE];
        $status = (string) ($state['status'] ?? MetricsSyncStatus::IDLE);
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
            ], $status === MetricsSyncStatus::IDLE ? 200 : 202);
        }

        return response()->json([
            'status' => $status,
            'data' => $this->programs->present($program->fresh(), true),
            'sync' => $state['sync'] ?? [],
            ...$progress,
        ]);
    }

    private function assertCanManage(Request $request, CreatorProgram $program): void
    {
        $user = $request->user();
        if ($user->role === UserRole::Admin) {
            return;
        }
        abort_unless(
            $user->role === UserRole::Company && $user->belongsToCompany((int) $program->company_id),
            403,
            __('auth.forbidden'),
        );
    }

    private function assertCanView(Request $request, CreatorProgram $program): void
    {
        $user = $request->user();
        if ($user->role === UserRole::Admin) {
            return;
        }
        if ($user->role === UserRole::Company && $user->belongsToCompany((int) $program->company_id)) {
            return;
        }
        if ($user->role === UserRole::Creator && $user->creator) {
            $member = $program->members()->where('creator_id', $user->creator->id)->exists();
            $invited = $program->invites()->where('creator_id', $user->creator->id)->whereIn('status', ['pending', 'negotiating'])->exists();
            abort_unless(($member || $invited) && $program->isPublished(), 403, __('auth.forbidden'));

            return;
        }
        abort(403, __('auth.forbidden'));
    }
}
