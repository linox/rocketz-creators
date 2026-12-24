<?php

namespace App\Services;

use App\Models\CampaignCreatorContent;
use App\Models\CampaignDemand;
use App\Models\ContentPlanningItem;
use App\Models\CreatorCouponEarning;
use App\Models\CreatorProgram;
use App\Models\CreatorProgramCriterion;
use App\Models\CreatorProgramMember;
use App\Models\CreatorProgramContent;
use App\Models\CreatorProgramMetric;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

class CreatorProgramScoring
{
    private const VIDEO_TYPES = ['reel', 'tiktok'];

    /**
     * @return list<array<string, mixed>>
     */
    public function ranking(CreatorProgram $program): array
    {
        $program->loadMissing(['criteria', 'levels.criteria', 'members.creator', 'members.level.criteria']);
        $members = $program->members;
        if ($members->isEmpty()) {
            return [];
        }

        $creatorIds = $members->pluck('creator_id')->map(fn ($id) => (int) $id)->all();
        $posts = $this->postsByCreator($program, $members);
        $sales = $this->salesByCreator($program, $members);
        $overrides = $this->overridesByCreator($program, $creatorIds);

        $rows = [];
        foreach ($members as $member) {
            $rows[] = $this->scoreMember($program, $member, $posts, $sales, $overrides);
        }

        usort($rows, function (array $left, array $right) {
            $score = $right['score'] <=> $left['score'];
            if ($score !== 0) {
                return $score;
            }

            return strcasecmp((string) $left['artistic_name'], (string) $right['artistic_name']);
        });

        foreach ($rows as $index => $row) {
            $rows[$index]['rank'] = $index + 1;
        }

        return $rows;
    }

    /**
     * @param  array<int, list<array{views: int, likes: int, comments: int, type: string}>>  $posts
     * @param  array<int, array{amount: float, months: int}>  $sales
     * @param  array<int, array<int, list<float>>>  $overrides
     * @return array<string, mixed>
     */
    private function scoreMember(
        CreatorProgram $program,
        CreatorProgramMember $member,
        array $posts,
        array $sales,
        array $overrides,
    ): array {
        $creator = $member->creator;
        $creatorId = (int) $member->creator_id;
        $creatorPosts = $posts[$creatorId] ?? [];
        $criteria = [];
        $weighted = 0.0;
        $weightUsed = 0;
        $bonus = 0.0;
        $viral = false;

        foreach ($creatorPosts as $post) {
            if (($post['views'] ?? 0) >= 30000) {
                $viral = true;
            }
        }

        foreach ($this->criteriaFor($program, $member) as $criterion) {
            $value = $this->valueFor($criterion, $creatorId, $creatorPosts, $sales, $overrides);
            $missing = $value === null;
            $points = $missing ? null : $this->points((float) $value, (float) $criterion->target, (string) $criterion->direction);
            $hit = $points !== null && $points >= 100;

            if (! $missing && $program->bonus_enabled && $hit) {
                $bonus += 2.5;
            }

            if (! $missing || ! $program->ignore_missing_metrics) {
                $weight = (int) $criterion->weight;
                $weighted += ((float) ($points ?? 0)) * $weight;
                $weightUsed += $weight;
            }

            $criteria[] = [
                'id' => $criterion->id,
                'key' => $criterion->key,
                'name' => $criterion->name,
                'source' => $criterion->source,
                'direction' => $criterion->direction,
                'target' => (float) $criterion->target,
                'weight' => (int) $criterion->weight,
                'unit' => $criterion->unit,
                'value' => $missing ? null : round((float) $value, 2),
                'points' => $points === null ? null : round($points, 1),
                'missing' => $missing,
            ];
        }

        if ($program->bonus_enabled && $viral) {
            $bonus += 5;
        }

        $base = $weightUsed > 0 ? $weighted / $weightUsed : 0;
        $score = round(min(120, $base + $bonus), 1);
        $consistency = $this->consistency($program, $member);

        return [
            'creator_id' => $creatorId,
            'artistic_name' => $creator?->artistic_name ?: $creator?->full_name,
            'photo_url' => $creator?->photo_url,
            'level_id' => $member->creator_program_level_id ? (int) $member->creator_program_level_id : null,
            'level_name' => $member->level?->name,
            'joined_at' => $member->joined_at?->toIso8601String(),
            'score' => $score,
            'bonus' => round($bonus, 1),
            'criteria' => $criteria,
            'months' => $consistency['months'],
            'consistent' => $consistency['consistent'],
            'ready_for_invite' => $consistency['ready_for_invite'],
            'months_analyzed' => $consistency['months_analyzed'],
            'months_consistent' => $consistency['months_consistent'],
        ];
    }

    /**
     * @return array{months: list<array<string, mixed>>, consistent: bool, ready_for_invite: bool, months_analyzed: int, months_consistent: int}
     */
    public function consistency(CreatorProgram $program, CreatorProgramMember $member): array
    {
        $program->loadMissing(['criteria', 'levels.criteria', 'members.level.criteria']);
        $start = ($member->joined_at ?? now())->copy()->startOfMonth();
        $end = now()->copy()->startOfMonth();
        $overrides = $this->monthlyOverrides($program, (int) $member->creator_id);
        $sales = $this->monthlySales($program, (int) $member->creator_id);
        $months = [];
        $cursor = $start->copy();
        while ($cursor->lte($end)) {
            $key = $cursor->format('Y-m');
            $score = $this->monthScore($program, $member, $overrides[$key] ?? [], $sales[$key] ?? null);
            $months[] = [
                'month' => $key,
                'score' => $score,
                'has_data' => $score !== null,
                'consistent' => $score !== null && $score >= 70,
            ];
            $cursor->addMonth();
        }

        $closed = array_values(array_filter(
            $months,
            fn (array $row) => $row['month'] !== now()->format('Y-m') || $row['has_data'],
        ));
        $analyzed = array_values(array_filter($closed, fn (array $row) => $row['has_data']));
        $consistentMonths = array_values(array_filter($closed, fn (array $row) => $row['consistent']));
        $consistent = count($analyzed) >= 2
            && count($consistentMonths) === count($closed)
            && count($closed) === count($analyzed);

        return [
            'months' => $months,
            'consistent' => $consistent,
            'ready_for_invite' => $consistent,
            'months_analyzed' => count($analyzed),
            'months_consistent' => count($consistentMonths),
        ];
    }

    /**
     * @param  array<int, float>  $overrides
     */
    private function monthScore(CreatorProgram $program, CreatorProgramMember $member, array $overrides, ?float $sales): ?float
    {
        $weighted = 0.0;
        $weightUsed = 0;
        $hasData = false;
        foreach ($this->criteriaFor($program, $member) as $criterion) {
            $value = $overrides[$criterion->id] ?? null;
            if ($value === null && in_array($criterion->source, ['coupon_orders', 'coupon_amount'], true)) {
                $value = $sales;
            }
            if ($value === null) {
                if (! $program->ignore_missing_metrics) {
                    $weightUsed += (int) $criterion->weight;
                }
                continue;
            }
            $hasData = true;
            $points = $this->points((float) $value, (float) $criterion->target, (string) $criterion->direction);
            $weight = (int) $criterion->weight;
            $weighted += $points * $weight;
            $weightUsed += $weight;
        }
        if (! $hasData || $weightUsed < 1) {
            return null;
        }

        return round($weighted / $weightUsed, 1);
    }

    /**
     * @return \Illuminate\Support\Collection<int, CreatorProgramCriterion>
     */
    private function criteriaFor(CreatorProgram $program, CreatorProgramMember $member)
    {
        $levelId = (int) ($member->creator_program_level_id ?: 0);
        if ($levelId < 1) {
            return collect();
        }

        $level = $program->levels->firstWhere('id', $levelId) ?? $member->level;
        if ($level) {
            $level->loadMissing('criteria');

            return $level->criteria;
        }

        return $program->criteria->where('creator_program_level_id', $levelId)->values();
    }

    /**
     * @return array<string, array<int, float>>
     */
    private function monthlyOverrides(CreatorProgram $program, int $creatorId): array
    {
        $rows = CreatorProgramMetric::query()
            ->where('creator_program_id', $program->id)
            ->where('creator_id', $creatorId)
            ->get();
        $map = [];
        foreach ($rows as $row) {
            $month = $row->reference_month instanceof Carbon
                ? $row->reference_month->format('Y-m')
                : Carbon::parse((string) $row->reference_month)->format('Y-m');
            $map[$month][(int) $row->creator_program_criterion_id] = (float) $row->value;
        }

        return $map;
    }

    /**
     * @return array<string, float>
     */
    private function monthlySales(CreatorProgram $program, int $creatorId): array
    {
        $rows = CreatorCouponEarning::query()
            ->where('company_id', $program->company_id)
            ->where('creator_id', $creatorId)
            ->get(['reference_month', 'amount']);
        $map = [];
        foreach ($rows as $row) {
            $month = $row->reference_month instanceof Carbon
                ? $row->reference_month->format('Y-m')
                : Carbon::parse((string) $row->reference_month)->format('Y-m');
            $map[$month] = (float) $row->amount;
        }

        return $map;
    }

    /**
     * @param  list<array{views: int, likes: int, comments: int, type: string}>  $posts
     * @param  array<int, array{amount: float, months: int}>  $sales
     * @param  array<int, array<int, list<float>>>  $overrides
     */
    private function valueFor(
        CreatorProgramCriterion $criterion,
        int $creatorId,
        array $posts,
        array $sales,
        array $overrides,
    ): ?float {
        $manual = $overrides[$creatorId][$criterion->id] ?? [];
        if ($manual !== []) {
            return array_sum($manual) / count($manual);
        }

        return match ($criterion->source) {
            'coupon_orders', 'coupon_amount' => $this->salesValue($sales[$creatorId] ?? null, $criterion->source),
            'engagement' => $this->engagementValue($posts),
            'views' => $this->viewsValue($posts),
            'cpm' => null,
            default => null,
        };
    }

    /**
     * @param  array{amount: float, months: int}|null  $sales
     */
    private function salesValue(?array $sales, string $source): ?float
    {
        if (! $sales || $sales['months'] < 1) {
            return null;
        }

        $average = $sales['amount'] / $sales['months'];

        return $source === 'coupon_orders' ? $average : $average;
    }

    /**
     * @param  list<array{views: int, likes: int, comments: int, type: string}>  $posts
     */
    private function engagementValue(array $posts): ?float
    {
        $views = 0;
        $interactions = 0;
        foreach ($posts as $post) {
            $views += $post['views'];
            $interactions += $post['likes'] + $post['comments'];
        }
        if ($views < 1) {
            return null;
        }

        return ($interactions / $views) * 100;
    }

    /**
     * @param  list<array{views: int, likes: int, comments: int, type: string}>  $posts
     */
    private function viewsValue(array $posts): ?float
    {
        if ($posts === []) {
            return null;
        }
        $views = array_sum(array_column($posts, 'views'));

        return $views / count($posts);
    }

    private function points(float $value, float $target, string $direction): float
    {
        if ($target <= 0) {
            return $value > 0 ? 100 : 0;
        }
        if ($direction === 'lower') {
            if ($value <= 0) {
                return 0;
            }

            return min(100, ($target / $value) * 100);
        }

        return min(100, ($value / $target) * 100);
    }

    /**
     * @param  Collection<int, CreatorProgramMember>  $members
     * @return array<int, list<array{views: int, likes: int, comments: int, type: string}>>
     */
    private function postsByCreator(CreatorProgram $program, Collection $members): array
    {
        $joined = [];
        foreach ($members as $member) {
            $joined[(int) $member->creator_id] = $program->count_only_active_months
                ? $member->joined_at
                : null;
        }
        $ids = array_keys($joined);
        $companyId = (int) $program->company_id;
        $posts = [];
        foreach ($ids as $id) {
            $posts[$id] = [];
        }

        $demands = CampaignDemand::query()
            ->whereNotNull('metrics')
            ->whereHas('campaignCreator', function ($query) use ($companyId, $ids) {
                $query->whereIn('creator_id', $ids)
                    ->whereHas('campaign', fn ($campaign) => $campaign->where('company_id', $companyId));
            })
            ->with('campaignCreator:id,creator_id')
            ->get(['id', 'campaign_creator_id', 'content_type', 'metrics', 'created_at']);

        $covered = [];
        foreach ($demands as $demand) {
            $creatorId = (int) $demand->campaignCreator?->creator_id;
            if (! isset($posts[$creatorId]) || ! $this->inWindow($demand->created_at, $joined[$creatorId] ?? null)) {
                continue;
            }
            if (! $this->isVideoType((string) $demand->content_type)) {
                continue;
            }
            $posts[$creatorId][] = $this->postFromMetrics(is_array($demand->metrics) ? $demand->metrics : [], (string) $demand->content_type);
            $covered[] = (int) $demand->campaign_creator_id;
        }

        $contents = CampaignCreatorContent::query()
            ->whereNotNull('metrics')
            ->whereHas('campaignCreator', function ($query) use ($companyId, $ids) {
                $query->whereIn('creator_id', $ids)
                    ->whereHas('campaign', fn ($campaign) => $campaign->where('company_id', $companyId));
            })
            ->when($covered !== [], fn ($query) => $query->whereNotIn('campaign_creator_id', array_values(array_unique($covered))))
            ->with('campaignCreator:id,creator_id')
            ->get(['id', 'campaign_creator_id', 'metrics', 'created_at']);

        foreach ($contents as $content) {
            $creatorId = (int) $content->campaignCreator?->creator_id;
            if (! isset($posts[$creatorId]) || ! $this->inWindow($content->created_at, $joined[$creatorId] ?? null)) {
                continue;
            }
            $posts[$creatorId][] = $this->postFromMetrics(is_array($content->metrics) ? $content->metrics : [], 'reel');
        }

        $items = ContentPlanningItem::query()
            ->where('company_id', $companyId)
            ->whereIn('creator_id', $ids)
            ->whereNotNull('metrics')
            ->get(['creator_id', 'content_type', 'metrics', 'created_at', 'post_date']);

        foreach ($items as $item) {
            $creatorId = (int) $item->creator_id;
            $when = $item->post_date ?: $item->created_at;
            if (! isset($posts[$creatorId]) || ! $this->inWindow($when, $joined[$creatorId] ?? null)) {
                continue;
            }
            $type = $item->content_type instanceof \BackedEnum ? $item->content_type->value : (string) $item->content_type;
            if (! $this->isVideoType($type)) {
                continue;
            }
            $posts[$creatorId][] = $this->postFromMetrics(is_array($item->metrics) ? $item->metrics : [], $type);
        }

        $programContents = CreatorProgramContent::query()
            ->where('creator_program_id', $program->id)
            ->whereIn('creator_id', $ids)
            ->get(['creator_id', 'content_type', 'likes', 'comments', 'views', 'posted_at', 'created_at']);

        foreach ($programContents as $content) {
            $creatorId = (int) $content->creator_id;
            $when = $content->posted_at ?: $content->created_at;
            if (! isset($posts[$creatorId]) || ! $this->inWindow($when, $joined[$creatorId] ?? null)) {
                continue;
            }
            if ($content->views === null && $content->likes === null && $content->comments === null) {
                continue;
            }
            $posts[$creatorId][] = [
                'views' => $this->whole($content->views),
                'likes' => $this->whole($content->likes),
                'comments' => $this->whole($content->comments),
                'type' => $content->content_type ?: 'reel',
            ];
        }

        return $posts;
    }

    /**
     * @param  Collection<int, CreatorProgramMember>  $members
     * @return array<int, array{amount: float, months: int}>
     */
    private function salesByCreator(CreatorProgram $program, Collection $members): array
    {
        $ids = $members->pluck('creator_id')->map(fn ($id) => (int) $id)->all();
        $rows = CreatorCouponEarning::query()
            ->where('company_id', $program->company_id)
            ->whereIn('creator_id', $ids)
            ->get(['creator_id', 'reference_month', 'amount']);

        $joined = [];
        foreach ($members as $member) {
            $joined[(int) $member->creator_id] = $program->count_only_active_months ? $member->joined_at : null;
        }

        $totals = [];
        foreach ($rows as $row) {
            $creatorId = (int) $row->creator_id;
            $month = $row->reference_month instanceof Carbon ? $row->reference_month : Carbon::parse((string) $row->reference_month);
            if (! $this->inWindow($month->copy()->endOfMonth(), $joined[$creatorId] ?? null)) {
                continue;
            }
            $totals[$creatorId] ??= ['amount' => 0.0, 'months' => 0];
            $totals[$creatorId]['amount'] += (float) $row->amount;
            $totals[$creatorId]['months']++;
        }

        return $totals;
    }

    /**
     * @param  list<int>  $creatorIds
     * @return array<int, array<int, list<float>>>
     */
    private function overridesByCreator(CreatorProgram $program, array $creatorIds): array
    {
        $rows = CreatorProgramMetric::query()
            ->where('creator_program_id', $program->id)
            ->whereIn('creator_id', $creatorIds)
            ->get();

        $joined = [];
        foreach ($program->members as $member) {
            $joined[(int) $member->creator_id] = $program->count_only_active_months ? $member->joined_at : null;
        }

        $map = [];
        foreach ($rows as $row) {
            $creatorId = (int) $row->creator_id;
            $month = $row->reference_month instanceof Carbon ? $row->reference_month : Carbon::parse((string) $row->reference_month);
            if (! $this->inWindow($month->copy()->endOfMonth(), $joined[$creatorId] ?? null)) {
                continue;
            }
            $map[$creatorId][(int) $row->creator_program_criterion_id][] = (float) $row->value;
        }

        return $map;
    }

    /**
     * @param  array<string, mixed>  $metrics
     * @return array{views: int, likes: int, comments: int, type: string}
     */
    private function postFromMetrics(array $metrics, string $type): array
    {
        return [
            'views' => $this->whole($metrics['views'] ?? 0),
            'likes' => $this->whole($metrics['likes'] ?? 0),
            'comments' => $this->whole($metrics['comments'] ?? 0),
            'type' => $type,
        ];
    }

    private function isVideoType(string $type): bool
    {
        return in_array($type, self::VIDEO_TYPES, true);
    }

    private function inWindow(mixed $when, mixed $joinedAt): bool
    {
        if (! $joinedAt || ! $when) {
            return true;
        }
        $moment = $when instanceof Carbon ? $when : Carbon::parse((string) $when);
        $start = $joinedAt instanceof Carbon ? $joinedAt : Carbon::parse((string) $joinedAt);

        return $moment->gte($start->copy()->startOfMonth());
    }

    private function whole(mixed $value): int
    {
        return is_numeric($value) ? max(0, (int) $value) : 0;
    }
}
