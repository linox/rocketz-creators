<?php

namespace App\Services;

use App\Models\CampaignCreatorContent;
use App\Models\CampaignDemand;
use App\Models\Company;
use App\Models\CompanyLevelQualityScore;
use App\Models\ContentPlanningItem;
use App\Models\Creator;
use App\Models\CreatorGroup;
use App\Models\CreatorGroupScore;
use Illuminate\Support\Facades\DB;

class LevelProgression
{
    /**
     * @param  list<int>  $creatorIds
     * @return array<int, array{points: int, likes: int, comments: int, shares: int, views: int, engagement: float, quality: int}>
     */
    public function pointsFor(Company $company, array $creatorIds): array
    {
        $ids = array_values(array_unique(array_filter(array_map('intval', $creatorIds))));
        $totals = [];
        foreach ($ids as $id) {
            $totals[$id] = [
                'points' => 0,
                'likes' => 0,
                'comments' => 0,
                'shares' => 0,
                'views' => 0,
                'engagement' => 0.0,
                'quality' => 0,
            ];
        }
        if ($ids === []) {
            return [];
        }

        $demands = CampaignDemand::query()
            ->whereNotNull('metrics')
            ->whereHas('campaignCreator', function ($query) use ($company, $ids) {
                $query->whereIn('creator_id', $ids)
                    ->whereHas('campaign', fn ($campaign) => $campaign->where('company_id', $company->id));
            })
            ->with('campaignCreator:id,creator_id')
            ->get(['id', 'campaign_creator_id', 'metrics']);

        $covered = [];
        foreach ($demands as $demand) {
            $creatorId = (int) $demand->campaignCreator?->creator_id;
            if (! isset($totals[$creatorId])) {
                continue;
            }
            $this->addPost($totals[$creatorId], is_array($demand->metrics) ? $demand->metrics : []);
            $covered[] = (int) $demand->campaign_creator_id;
        }

        $contents = CampaignCreatorContent::query()
            ->whereNotNull('metrics')
            ->whereHas('campaignCreator', function ($query) use ($company, $ids) {
                $query->whereIn('creator_id', $ids)
                    ->whereHas('campaign', fn ($campaign) => $campaign->where('company_id', $company->id));
            })
            ->when($covered !== [], fn ($query) => $query->whereNotIn('campaign_creator_id', array_values(array_unique($covered))))
            ->with('campaignCreator:id,creator_id')
            ->get(['id', 'campaign_creator_id', 'metrics']);

        foreach ($contents as $content) {
            $creatorId = (int) $content->campaignCreator?->creator_id;
            if (! isset($totals[$creatorId])) {
                continue;
            }
            $this->addPost($totals[$creatorId], is_array($content->metrics) ? $content->metrics : []);
        }

        $items = ContentPlanningItem::query()
            ->where('company_id', $company->id)
            ->whereIn('creator_id', $ids)
            ->whereNotNull('metrics')
            ->get(['creator_id', 'metrics']);

        foreach ($items as $item) {
            $creatorId = (int) $item->creator_id;
            if (! isset($totals[$creatorId])) {
                continue;
            }
            $this->addPost($totals[$creatorId], is_array($item->metrics) ? $item->metrics : []);
        }

        $this->addQuality($company, $totals);

        foreach ($totals as $id => $row) {
            $totals[$id]['points'] = $this->points($company, $row);
        }

        return $totals;
    }

    /**
     * @return list<int> creator ids that moved up
     */
    public function promoteCompany(Company $company): array
    {
        $memberIds = CreatorGroup::query()
            ->where('company_id', $company->id)
            ->with('creators:id')
            ->get()
            ->flatMap(fn (CreatorGroup $group) => $group->creators->pluck('id'))
            ->map(fn ($id) => (int) $id)
            ->all();

        $campaignIds = DB::table('campaign_creators')
            ->join('campaigns', 'campaigns.id', '=', 'campaign_creators.campaign_id')
            ->where('campaigns.company_id', $company->id)
            ->pluck('campaign_creators.creator_id')
            ->map(fn ($id) => (int) $id)
            ->all();

        $planningIds = ContentPlanningItem::query()
            ->where('company_id', $company->id)
            ->pluck('creator_id')
            ->map(fn ($id) => (int) $id)
            ->all();

        return $this->promote($company, array_values(array_unique([...$memberIds, ...$campaignIds, ...$planningIds])));
    }

    /**
     * @param  list<int>  $creatorIds
     * @return list<int>
     */
    public function promote(Company $company, array $creatorIds): array
    {
        $ids = array_values(array_unique(array_filter(array_map('intval', $creatorIds))));
        if ($ids === []) {
            return [];
        }

        $levels = CreatorGroup::query()
            ->where('company_id', $company->id)
            ->orderBy('position')
            ->orderBy('id')
            ->get();
        if ($levels->isEmpty()) {
            return [];
        }

        $points = $this->pointsFor($company, $ids);
        $memberships = DB::table('creator_group_members')
            ->join('creator_groups', 'creator_groups.id', '=', 'creator_group_members.creator_group_id')
            ->where('creator_groups.company_id', $company->id)
            ->whereIn('creator_group_members.creator_id', $ids)
            ->get(['creator_group_members.creator_id', 'creator_groups.id as group_id', 'creator_groups.position', 'creator_groups.points_required']);

        $currentByCreator = [];
        foreach ($memberships as $row) {
            $creatorId = (int) $row->creator_id;
            $candidate = [
                'id' => (int) $row->group_id,
                'position' => (int) $row->position,
                'points_required' => (int) $row->points_required,
            ];
            if (! isset($currentByCreator[$creatorId]) || $candidate['position'] > $currentByCreator[$creatorId]['position']) {
                $currentByCreator[$creatorId] = $candidate;
            }
        }

        $moved = [];
        foreach ($ids as $creatorId) {
            $score = (int) ($points[$creatorId]['points'] ?? 0);
            $target = $levels
                ->filter(fn (CreatorGroup $level) => (int) $level->points_required <= $score)
                ->last();
            if (! $target) {
                continue;
            }

            $current = $currentByCreator[$creatorId] ?? null;
            if ($current === null) {
                $creator = Creator::query()->find($creatorId);
                if (! $creator || ! $creator->isInCompanyPool((int) $company->id) || (int) $target->points_required <= 0) {
                    continue;
                }
                $this->place($target, $creatorId);
                $moved[] = $creatorId;

                continue;
            }

            if ((int) $current['id'] === (int) $target->id || (int) $target->position <= (int) $current['position']) {
                continue;
            }
            if ((int) $target->points_required <= (int) $current['points_required']) {
                continue;
            }

            $this->place($target, $creatorId);
            $moved[] = $creatorId;
        }

        return $moved;
    }

    /**
     * @param  array{likes: int, comments: int, shares: int, views: int, engagement: float, quality: int}  $row
     */
    private function points(Company $company, array $row): int
    {
        return ((int) $company->level_points_per_like * $row['likes'])
            + ((int) $company->level_points_per_comment * $row['comments'])
            + ((int) $company->level_points_per_share * $row['shares'])
            + ((int) $company->level_points_per_view * intdiv($row['views'], 100))
            + ((int) $company->level_points_per_engagement * (int) round($row['engagement']))
            + $row['quality'];
    }

    /**
     * @param  array<int, array{quality: int}>  $totals
     */
    private function addQuality(Company $company, array &$totals): void
    {
        $scores = CompanyLevelQualityScore::query()
            ->whereIn('creator_id', array_keys($totals))
            ->whereHas('quality', fn ($query) => $query->where('company_id', $company->id))
            ->with('quality:id,points,max_score')
            ->get();

        foreach ($scores as $score) {
            $creatorId = (int) $score->creator_id;
            if (! isset($totals[$creatorId]) || ! $score->quality) {
                continue;
            }
            $value = min($this->whole($score->score), $this->whole($score->quality->max_score));
            $totals[$creatorId]['quality'] += $value * $this->whole($score->quality->points);
        }
    }

    /**
     * @param  array{likes: int, comments: int, shares: int, views: int, engagement: float}  $row
     * @param  array<string, mixed>  $metrics
     */
    private function addPost(array &$row, array $metrics): void
    {
        $row['likes'] += $this->whole($metrics['likes'] ?? 0);
        $row['comments'] += $this->whole($metrics['comments'] ?? 0);
        $row['shares'] += $this->whole($metrics['shares'] ?? 0);
        $row['views'] += $this->whole($metrics['views'] ?? 0);
        $engagement = $metrics['engagement'] ?? 0;
        $row['engagement'] += is_numeric($engagement) ? max(0, (float) $engagement) : 0;
    }

    private function whole(mixed $value): int
    {
        return is_numeric($value) ? max(0, (int) $value) : 0;
    }

    private function place(CreatorGroup $level, int $creatorId): void
    {
        DB::transaction(function () use ($level, $creatorId) {
            $siblingIds = CreatorGroup::query()
                ->where('company_id', $level->company_id)
                ->whereKeyNot($level->id)
                ->pluck('id');
            if ($siblingIds->isNotEmpty()) {
                DB::table('creator_group_members')
                    ->where('creator_id', $creatorId)
                    ->whereIn('creator_group_id', $siblingIds)
                    ->delete();
                CreatorGroupScore::query()
                    ->where('creator_id', $creatorId)
                    ->whereIn('creator_group_id', $siblingIds)
                    ->delete();
            }
            $level->creators()->syncWithoutDetaching([$creatorId]);
        });
    }
}
