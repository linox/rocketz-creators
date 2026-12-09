<?php

namespace App\Http\Controllers\Api;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\CreatorGroupResource;
use App\Models\Campaign;
use App\Models\Company;
use App\Models\CompanyLevelQuality;
use App\Models\CompanyLevelQualityScore;
use App\Models\Creator;
use App\Models\CreatorGroup;
use App\Models\CreatorGroupScore;
use App\Services\LevelProgression;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class CreatorGroupController extends Controller
{
    public function index(Request $request, LevelProgression $progression): JsonResponse
    {
        $user = $request->user();
        $query = CreatorGroup::query()
            ->with(['company:id,name', 'creators', 'benefits', 'criteria', 'scores', 'challenges'])
            ->withCount('creators')
            ->orderBy('position')
            ->orderBy('name');

        $companyId = null;
        if ($user->role === UserRole::Company) {
            $companyId = (int) $user->actingCompanyId();
            abort_unless($companyId, 403, __('auth.company_not_linked'));
            $query->where('company_id', $companyId);
        } elseif ($request->filled('company_id')) {
            $companyId = $request->integer('company_id');
            $query->where('company_id', $companyId);
        }

        $groups = $query->get();
        if ($companyId) {
            $this->attachPoints($progression, $companyId, $groups);
            $this->attachQualities($companyId, $groups);
        }

        return response()->json([
            'data' => CreatorGroupResource::collection($groups),
            'program' => $companyId ? $this->programPayload(Company::query()->find($companyId)) : null,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'company_id' => [$user->role === UserRole::Admin ? 'required' : 'nullable', 'integer', 'exists:companies,id'],
            'name' => ['required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:500'],
            ...$this->configRules(),
        ]);

        $companyId = $user->role === UserRole::Company
            ? (int) $user->actingCompanyId()
            : (int) $data['company_id'];
        abort_unless($companyId, 422, __('auth.company_not_linked'));
        if ($user->role === UserRole::Company) {
            abort_unless($user->belongsToCompany($companyId), 403, __('auth.forbidden'));
        }
        Company::assertApproved($companyId);

        $group = DB::transaction(function () use ($companyId, $data) {
            $position = (int) CreatorGroup::query()->where('company_id', $companyId)->max('position') + 1;
            $group = CreatorGroup::query()->create([
                'company_id' => $companyId,
                'position' => $position,
                'name' => trim($data['name']),
                'description' => filled($data['description'] ?? null) ? trim((string) $data['description']) : null,
            ]);
            if (array_key_exists('benefits', $data)) {
                $this->syncBenefits($group, $data['benefits']);
            }
            if (array_key_exists('criteria', $data)) {
                $this->syncCriteria($group, $data['criteria']);
            }

            return $group;
        });

        return response()->json(['data' => new CreatorGroupResource($this->present($group))], 201);
    }

    public function update(Request $request, CreatorGroup $creatorGroup): JsonResponse
    {
        $this->assertCanManage($request, $creatorGroup);
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:500'],
            'position' => ['sometimes', 'integer', 'min:1', 'max:500'],
            'points_required' => ['sometimes', 'integer', 'min:0', 'max:100000000'],
            ...$this->configRules(),
        ]);
        if (array_key_exists('name', $data)) {
            $creatorGroup->name = trim((string) $data['name']);
        }
        if (array_key_exists('description', $data)) {
            $creatorGroup->description = filled($data['description']) ? trim((string) $data['description']) : null;
        }
        if (array_key_exists('points_required', $data)) {
            $creatorGroup->points_required = (int) $data['points_required'];
        }
        if (array_key_exists('benefits', $data)) {
            $this->syncBenefits($creatorGroup, $data['benefits']);
        }
        if (array_key_exists('criteria', $data)) {
            $this->syncCriteria($creatorGroup, $data['criteria']);
        }
        if (array_key_exists('position', $data) && (int) $data['position'] !== (int) $creatorGroup->position) {
            $this->placeAt($creatorGroup, (int) $data['position']);
        } else {
            $creatorGroup->save();
        }
        if (array_key_exists('points_required', $data)) {
            app(LevelProgression::class)->promoteCompany($creatorGroup->company);
        }

        return response()->json(['data' => new CreatorGroupResource($this->present($creatorGroup))]);
    }

    public function destroy(Request $request, CreatorGroup $creatorGroup): JsonResponse
    {
        $this->assertCanManage($request, $creatorGroup);
        $creatorGroup->delete();

        return response()->json(['message' => __('auth.creator_group_removed')]);
    }

    public function attachMember(Request $request, CreatorGroup $creatorGroup): JsonResponse
    {
        $this->assertCanManage($request, $creatorGroup);
        $data = $request->validate([
            'creator_id' => ['required', 'integer', 'exists:creators,id'],
        ]);
        $creator = Creator::query()->findOrFail($data['creator_id']);
        abort_unless(
            $creator->isInCompanyPool((int) $creatorGroup->company_id),
            422,
            __('auth.creator_not_in_company_pool'),
        );

        DB::transaction(function () use ($creatorGroup, $creator) {
            $siblingIds = CreatorGroup::query()
                ->where('company_id', $creatorGroup->company_id)
                ->whereKeyNot($creatorGroup->id)
                ->pluck('id');
            if ($siblingIds->isNotEmpty()) {
                DB::table('creator_group_members')
                    ->where('creator_id', $creator->id)
                    ->whereIn('creator_group_id', $siblingIds)
                    ->delete();
                CreatorGroupScore::query()
                    ->where('creator_id', $creator->id)
                    ->whereIn('creator_group_id', $siblingIds)
                    ->delete();
            }
            $creatorGroup->creators()->syncWithoutDetaching([$creator->id]);
        });

        return response()->json(['data' => new CreatorGroupResource($this->present($creatorGroup))]);
    }

    public function detachMember(Request $request, CreatorGroup $creatorGroup, Creator $creator): JsonResponse
    {
        $this->assertCanManage($request, $creatorGroup);
        DB::transaction(function () use ($creatorGroup, $creator) {
            $creatorGroup->creators()->detach($creator->id);
            CreatorGroupScore::query()
                ->where('creator_group_id', $creatorGroup->id)
                ->where('creator_id', $creator->id)
                ->delete();
        });

        return response()->json(['data' => new CreatorGroupResource($this->present($creatorGroup))]);
    }

    public function updateProgram(Request $request, Company $company): JsonResponse
    {
        $this->assertCompany($request, $company);
        $data = $request->validate([
            'points_per_like' => ['required', 'integer', 'min:0', 'max:1000'],
            'points_per_comment' => ['required', 'integer', 'min:0', 'max:1000'],
            'points_per_share' => ['required', 'integer', 'min:0', 'max:1000'],
            'points_per_view' => ['required', 'integer', 'min:0', 'max:1000'],
            'points_per_engagement' => ['required', 'integer', 'min:0', 'max:1000'],
            'qualities' => ['sometimes', 'array', 'max:20'],
            'qualities.*.id' => ['nullable', 'integer'],
            'qualities.*.key' => ['nullable', 'string', Rule::in(array_column(CompanyLevelQuality::DEFAULTS, 'key'))],
            'qualities.*.name' => ['required', 'string', 'max:80'],
            'qualities.*.max_score' => ['required', 'integer', 'min:1', 'max:10'],
            'qualities.*.points' => ['required', 'integer', 'min:0', 'max:1000'],
        ]);
        $keys = array_values(array_filter(array_map(
            fn ($row) => $row['key'] ?? null,
            $data['qualities'] ?? [],
        )));
        abort_if(count($keys) !== count(array_unique($keys)), 422, __('auth.benefit_level_score_invalid'));
        $company->update([
            'level_points_per_like' => (int) $data['points_per_like'],
            'level_points_per_comment' => (int) $data['points_per_comment'],
            'level_points_per_share' => (int) $data['points_per_share'],
            'level_points_per_view' => (int) $data['points_per_view'],
            'level_points_per_engagement' => (int) $data['points_per_engagement'],
        ]);
        if (array_key_exists('qualities', $data)) {
            $this->syncQualities($company, $data['qualities']);
        }

        return response()->json(['program' => $this->programPayload($company->fresh())]);
    }

    public function applyProgram(Request $request, Company $company, LevelProgression $progression): JsonResponse
    {
        $this->assertCompany($request, $company);
        $moved = $progression->promoteCompany($company);
        $groups = CreatorGroup::query()
            ->with(['company:id,name', 'creators', 'benefits', 'criteria', 'scores', 'challenges'])
            ->withCount('creators')
            ->where('company_id', $company->id)
            ->orderBy('position')
            ->orderBy('name')
            ->get();
        $this->attachPoints($progression, (int) $company->id, $groups);
        $this->attachQualities((int) $company->id, $groups);

        return response()->json([
            'data' => CreatorGroupResource::collection($groups),
            'program' => $this->programPayload($company),
            'moved' => count($moved),
        ]);
    }

    public function evaluate(Request $request, CreatorGroup $creatorGroup, Creator $creator): JsonResponse
    {
        $this->assertCanManage($request, $creatorGroup);
        abort_unless(
            $creatorGroup->creators()->whereKey($creator->id)->exists(),
            422,
            __('auth.benefit_level_member_required'),
        );
        $data = $request->validate([
            'note' => ['nullable', 'string', 'max:2000'],
            'scores' => ['present', 'array', 'max:20'],
            'scores.*.criterion_id' => [
                'required',
                'integer',
                'distinct',
                Rule::exists('creator_group_criteria', 'id')->where(
                    fn ($query) => $query->where('creator_group_id', $creatorGroup->id),
                ),
            ],
            'scores.*.score' => ['required', 'integer', 'min:1', 'max:10'],
            'qualities' => ['sometimes', 'array', 'max:20'],
            'qualities.*.quality_id' => [
                'required',
                'integer',
                'distinct',
                Rule::exists('company_level_qualities', 'id')->where(
                    fn ($query) => $query->where('company_id', $creatorGroup->company_id),
                ),
            ],
            'qualities.*.score' => ['required', 'integer', 'min:1', 'max:10'],
        ]);

        $criteria = $creatorGroup->criteria()->get()->keyBy('id');
        foreach ($data['scores'] as $row) {
            $criterion = $criteria->get($row['criterion_id']);
            abort_if(
                ! $criterion || (int) $row['score'] > (int) $criterion->max_score,
                422,
                __('auth.benefit_level_score_invalid'),
            );
        }

        $qualities = CompanyLevelQuality::query()
            ->where('company_id', $creatorGroup->company_id)
            ->get()
            ->keyBy('id');
        foreach ($data['qualities'] ?? [] as $row) {
            $quality = $qualities->get($row['quality_id']);
            abort_if(
                ! $quality || (int) $row['score'] > (int) $quality->max_score,
                422,
                __('auth.benefit_level_score_invalid'),
            );
        }

        DB::transaction(function () use ($request, $creatorGroup, $creator, $data) {
            $creatorGroup->creators()->updateExistingPivot($creator->id, [
                'evaluation_note' => filled($data['note'] ?? null) ? trim((string) $data['note']) : null,
                'evaluated_at' => now(),
                'evaluated_by' => $request->user()->id,
            ]);
            $kept = [];
            foreach ($data['scores'] as $row) {
                $score = CreatorGroupScore::query()->updateOrCreate(
                    [
                        'creator_group_id' => $creatorGroup->id,
                        'creator_id' => $creator->id,
                        'creator_group_criterion_id' => (int) $row['criterion_id'],
                    ],
                    ['score' => (int) $row['score']],
                );
                $kept[] = $score->id;
            }
            CreatorGroupScore::query()
                ->where('creator_group_id', $creatorGroup->id)
                ->where('creator_id', $creator->id)
                ->when($kept !== [], fn ($query) => $query->whereNotIn('id', $kept))
                ->delete();

            if (array_key_exists('qualities', $data)) {
                $keptQualities = [];
                foreach ($data['qualities'] as $row) {
                    $score = CompanyLevelQualityScore::query()->updateOrCreate(
                        [
                            'company_level_quality_id' => (int) $row['quality_id'],
                            'creator_id' => $creator->id,
                        ],
                        ['score' => (int) $row['score']],
                    );
                    $keptQualities[] = $score->id;
                }
                CompanyLevelQualityScore::query()
                    ->where('creator_id', $creator->id)
                    ->whereIn('company_level_quality_id', CompanyLevelQuality::query()->where('company_id', $creatorGroup->company_id)->select('id'))
                    ->when($keptQualities !== [], fn ($query) => $query->whereNotIn('id', $keptQualities))
                    ->delete();
            }
        });

        if ($creatorGroup->company) {
            app(LevelProgression::class)->promote($creatorGroup->company, [(int) $creator->id]);
        }

        return response()->json(['data' => new CreatorGroupResource($this->present($creatorGroup))]);
    }

    private function present(CreatorGroup $group): CreatorGroup
    {
        return $group->fresh()->load(['company:id,name', 'creators', 'benefits', 'criteria', 'scores', 'challenges'])->loadCount('creators');
    }

    private function assertCanManage(Request $request, CreatorGroup $group): void
    {
        $user = $request->user();
        if ($user->role === UserRole::Admin) {
            return;
        }
        if ($user->role === UserRole::Company && $user->belongsToCompany((int) $group->company_id)) {
            return;
        }
        abort(403, __('auth.forbidden'));
    }

    private function assertCompany(Request $request, Company $company): void
    {
        $user = $request->user();
        if ($user->role === UserRole::Admin) {
            return;
        }
        if ($user->role === UserRole::Company && $user->belongsToCompany((int) $company->id)) {
            Company::assertApproved((int) $company->id);

            return;
        }
        abort(403, __('auth.forbidden'));
    }

    /**
     * @return array{points_per_like: int, points_per_comment: int, points_per_share: int, points_per_view: int, points_per_engagement: int}|null
     */
    private function programPayload(?Company $company): ?array
    {
        if (! $company) {
            return null;
        }

        return [
            'points_per_like' => (int) $company->level_points_per_like,
            'points_per_comment' => (int) $company->level_points_per_comment,
            'points_per_share' => (int) $company->level_points_per_share,
            'points_per_view' => (int) $company->level_points_per_view,
            'points_per_engagement' => (int) $company->level_points_per_engagement,
            'qualities' => CompanyLevelQuality::ensureFor($company)->map(fn (CompanyLevelQuality $quality) => [
                'id' => $quality->id,
                'key' => $quality->key,
                'name' => $quality->name,
                'max_score' => (int) $quality->max_score,
                'points' => (int) $quality->points,
                'position' => (int) $quality->position,
            ])->values(),
        ];
    }

    /**
     * @param  Collection<int, CreatorGroup>  $groups
     */
    private function attachPoints(LevelProgression $progression, int $companyId, Collection $groups): void
    {
        $company = Company::query()->find($companyId);
        if (! $company) {
            return;
        }
        $creatorIds = $groups
            ->flatMap(fn (CreatorGroup $group) => $group->creators->pluck('id'))
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values()
            ->all();
        $points = $progression->pointsFor($company, $creatorIds);
        foreach ($groups as $group) {
            foreach ($group->creators as $creator) {
                $creator->setAttribute('level_points', (int) ($points[(int) $creator->id]['points'] ?? 0));
            }
        }
    }

    /**
     * @param  Collection<int, CreatorGroup>  $groups
     */
    private function attachQualities(int $companyId, Collection $groups): void
    {
        $creatorIds = $groups
            ->flatMap(fn (CreatorGroup $group) => $group->creators->pluck('id'))
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values()
            ->all();
        $scores = $creatorIds === []
            ? collect()
            : CompanyLevelQualityScore::query()
                ->whereIn('creator_id', $creatorIds)
                ->whereIn('company_level_quality_id', CompanyLevelQuality::query()->where('company_id', $companyId)->select('id'))
                ->get(['company_level_quality_id', 'creator_id', 'score'])
                ->groupBy('creator_id');
        foreach ($groups as $group) {
            foreach ($group->creators as $creator) {
                $rows = collect($scores->get($creator->id, []))->map(fn (CompanyLevelQualityScore $score) => [
                    'quality_id' => (int) $score->company_level_quality_id,
                    'score' => (int) $score->score,
                ])->values()->all();
                $creator->setAttribute('quality_scores', $rows);
            }
        }
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     */
    private function syncQualities(Company $company, array $rows): void
    {
        $keep = [];
        foreach (array_values($rows) as $index => $row) {
            $payload = [
                'key' => filled($row['key'] ?? null) ? (string) $row['key'] : null,
                'name' => trim((string) $row['name']),
                'max_score' => (int) $row['max_score'],
                'points' => (int) $row['points'],
                'position' => $index + 1,
            ];
            $quality = ! empty($row['id'])
                ? CompanyLevelQuality::query()->where('company_id', $company->id)->whereKey($row['id'])->first()
                : null;
            if ($quality) {
                $quality->update($payload);
                CompanyLevelQualityScore::query()
                    ->where('company_level_quality_id', $quality->id)
                    ->where('score', '>', $payload['max_score'])
                    ->update(['score' => $payload['max_score']]);
                $keep[] = $quality->id;

                continue;
            }
            $keep[] = CompanyLevelQuality::query()->create([
                ...$payload,
                'company_id' => $company->id,
            ])->id;
        }
        CompanyLevelQuality::query()
            ->where('company_id', $company->id)
            ->reorder()
            ->when($keep !== [], fn ($query) => $query->whereNotIn('id', $keep))
            ->delete();
    }

    /**
     * @return array<string, mixed>
     */
    private function configRules(): array
    {
        return [
            'benefits' => ['sometimes', 'array', 'max:40'],
            'benefits.*.id' => ['nullable', 'integer'],
            'benefits.*.title' => ['required', 'string', 'max:120'],
            'benefits.*.description' => ['nullable', 'string', 'max:500'],
            'criteria' => ['sometimes', 'array', 'max:20'],
            'criteria.*.id' => ['nullable', 'integer'],
            'criteria.*.name' => ['required', 'string', 'max:120'],
            'criteria.*.max_score' => ['required', 'integer', 'min:1', 'max:10'],
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     */
    private function syncBenefits(CreatorGroup $group, array $rows): void
    {
        $keep = [];
        foreach (array_values($rows) as $index => $row) {
            $payload = [
                'title' => trim((string) $row['title']),
                'description' => filled($row['description'] ?? null) ? trim((string) $row['description']) : null,
                'position' => $index + 1,
            ];
            $benefit = ! empty($row['id'])
                ? $group->benefits()->whereKey($row['id'])->first()
                : null;
            if ($benefit) {
                $benefit->update($payload);
                $keep[] = $benefit->id;

                continue;
            }
            $keep[] = $group->benefits()->create($payload)->id;
        }
        $group->benefits()->reorder()->when($keep !== [], fn ($query) => $query->whereNotIn('id', $keep))->delete();
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     */
    private function syncCriteria(CreatorGroup $group, array $rows): void
    {
        $keep = [];
        foreach (array_values($rows) as $index => $row) {
            $payload = [
                'name' => trim((string) $row['name']),
                'max_score' => (int) $row['max_score'],
                'position' => $index + 1,
            ];
            $criterion = ! empty($row['id'])
                ? $group->criteria()->whereKey($row['id'])->first()
                : null;
            if ($criterion) {
                $criterion->update($payload);
                CreatorGroupScore::query()
                    ->where('creator_group_criterion_id', $criterion->id)
                    ->where('score', '>', $payload['max_score'])
                    ->update(['score' => $payload['max_score']]);
                $keep[] = $criterion->id;

                continue;
            }
            $keep[] = $group->criteria()->create($payload)->id;
        }
        $group->criteria()->reorder()->when($keep !== [], fn ($query) => $query->whereNotIn('id', $keep))->delete();
    }

    private function placeAt(CreatorGroup $group, int $position): void
    {
        $position = max(1, $position);
        DB::transaction(function () use ($group, $position) {
            $other = CreatorGroup::query()
                ->where('company_id', $group->company_id)
                ->where('position', $position)
                ->whereKeyNot($group->id)
                ->lockForUpdate()
                ->first();
            if (! $other) {
                $group->position = $position;
                $group->save();

                return;
            }
            $current = (int) $group->position;
            $temp = (int) CreatorGroup::query()->where('company_id', $group->company_id)->max('position') + 1;
            $other->position = $temp;
            $other->save();
            $group->position = $position;
            $group->save();
            $other->position = $current;
            $other->save();
        });
    }
}
