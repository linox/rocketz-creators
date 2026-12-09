<?php

namespace App\Jobs;

use App\Exceptions\SocialMetricsException;
use App\Models\ContentPlanningItem;
use App\Models\RecurringContract;
use App\Services\LevelProgression;
use App\Services\PostMetricsService;
use App\Support\MetricsSyncStatus;
use Illuminate\Foundation\Bus\Dispatchable;

class SyncRecurringPostMetricsJob
{
    use Dispatchable;

    public function __construct(
        public int $contractId,
        public ?string $month = null,
        public ?int $itemId = null,
        public bool $force = false,
    ) {}

    public function handle(PostMetricsService $postMetrics): void
    {
        $key = MetricsSyncStatus::recurringKey($this->contractId, $this->month, $this->itemId);
        MetricsSyncStatus::put($key, MetricsSyncStatus::RUNNING);

        $progress = null;

        try {
            $contract = RecurringContract::query()->findOrFail($this->contractId);
            $sync = $postMetrics->syncPlanning(
                $contract,
                $this->month,
                $this->itemId,
                $this->force,
                function (array $next) use ($key, &$progress): void {
                    $progress = $next;
                    MetricsSyncStatus::put($key, MetricsSyncStatus::RUNNING, ['progress' => $next]);
                },
            );
            $this->promote($contract);
            MetricsSyncStatus::put($key, MetricsSyncStatus::DONE, [
                'sync' => $sync,
                'progress' => $progress,
            ]);
        } catch (SocialMetricsException $e) {
            MetricsSyncStatus::put($key, MetricsSyncStatus::FAILED, [
                'message' => $e->getMessage(),
                'progress' => $progress,
            ]);
        } catch (\Throwable $e) {
            report($e);
            MetricsSyncStatus::put($key, MetricsSyncStatus::FAILED, [
                'message' => __('auth.post_metrics_unavailable'),
                'progress' => $progress,
            ]);
        }
    }

    private function promote(RecurringContract $contract): void
    {
        try {
            $company = $contract->company;
            if (! $company) {
                return;
            }
            $creatorIds = ContentPlanningItem::query()
                ->where('recurring_contract_id', $contract->id)
                ->when($this->itemId, fn ($query) => $query->whereKey($this->itemId))
                ->when($this->month, fn ($query) => $query->where('month', $this->month))
                ->pluck('creator_id')
                ->map(fn ($id) => (int) $id)
                ->all();
            app(LevelProgression::class)->promote($company, $creatorIds);
        } catch (\Throwable $e) {
            report($e);
        }
    }
}
