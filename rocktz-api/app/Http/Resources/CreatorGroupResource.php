<?php

namespace App\Http\Resources;

use App\Models\Campaign;
use App\Models\Creator;
use App\Models\CreatorGroupBenefit;
use App\Models\CreatorGroupCriterion;
use App\Models\CreatorGroupScore;
use App\Support\MediaUrl;
use DateTimeInterface;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Collection;

class CreatorGroupResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $scoresByCreator = $this->relationLoaded('scores')
            ? $this->scores->groupBy('creator_id')
            : collect();

        return [
            'id' => $this->id,
            'company_id' => (int) $this->company_id,
            'company' => $this->whenLoaded('company', fn () => $this->company ? [
                'id' => $this->company->id,
                'name' => $this->company->name,
            ] : null),
            'position' => (int) $this->position,
            'points_required' => (int) $this->points_required,
            'name' => $this->name,
            'description' => $this->description,
            'members_count' => (int) ($this->creators_count ?? ($this->relationLoaded('creators') ? $this->creators->count() : 0)),
            'benefits' => $this->relationLoaded('benefits')
                ? $this->benefits->map(fn (CreatorGroupBenefit $benefit) => [
                    'id' => $benefit->id,
                    'title' => $benefit->title,
                    'description' => $benefit->description,
                    'position' => (int) $benefit->position,
                ])->values()
                : [],
            'challenges' => $this->relationLoaded('challenges')
                ? $this->challenges->sortByDesc('id')->values()->map(fn (Campaign $campaign) => [
                    'id' => $campaign->id,
                    'name' => $campaign->name,
                    'status' => $campaign->status?->value ?? $campaign->status,
                    'start_date' => $campaign->start_date?->toDateString(),
                    'end_date' => $campaign->end_date?->toDateString(),
                ])
                : [],
            'criteria' => $this->relationLoaded('criteria')
                ? $this->criteria->map(fn (CreatorGroupCriterion $criterion) => [
                    'id' => $criterion->id,
                    'name' => $criterion->name,
                    'max_score' => (int) $criterion->max_score,
                    'position' => (int) $criterion->position,
                ])->values()
                : [],
            'creators' => $this->whenLoaded('creators', fn () => $this->creators->map(fn (Creator $creator) => [
                'id' => $creator->id,
                'artistic_name' => $creator->artistic_name,
                'photo_url' => MediaUrl::publicAbsolute($creator->photo_url),
                'metrics' => $creator->metrics ?? [],
                'status' => $creator->status?->value,
                'city' => $creator->city,
                'points' => (int) ($creator->level_points ?? 0),
                'quality_scores' => array_values($creator->quality_scores ?? []),
                'evaluation' => $this->evaluationPayload($creator, $scoresByCreator->get($creator->id)),
            ])->values()),
        ];
    }

    /**
     * @param  Collection<int, CreatorGroupScore>|null  $scores
     * @return array<string, mixed>|null
     */
    private function evaluationPayload(Creator $creator, ?Collection $scores): ?array
    {
        $note = $creator->pivot?->evaluation_note;
        $evaluatedAt = $creator->pivot?->evaluated_at;
        $scoreRows = collect($scores ?? [])->map(fn (CreatorGroupScore $score) => [
            'criterion_id' => (int) $score->creator_group_criterion_id,
            'score' => (int) $score->score,
        ])->values();

        $hasNote = is_string($note) && trim($note) !== '';
        if (! $hasNote && $evaluatedAt === null && $scoreRows->isEmpty()) {
            return null;
        }

        return [
            'note' => $hasNote ? trim($note) : null,
            'evaluated_at' => $evaluatedAt instanceof DateTimeInterface ? $evaluatedAt->toIso8601String() : (is_string($evaluatedAt) && $evaluatedAt !== '' ? $evaluatedAt : null),
            'scores' => $scoreRows,
        ];
    }
}
