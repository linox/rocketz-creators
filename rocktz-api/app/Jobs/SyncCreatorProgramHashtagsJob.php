<?php

namespace App\Jobs;

use App\Exceptions\SocialMetricsException;
use App\Models\CreatorProgram;
use App\Services\CreatorProgramHashtagSync;
use App\Support\MetricsSyncStatus;
use Illuminate\Foundation\Bus\Dispatchable;

class SyncCreatorProgramHashtagsJob
{
    use Dispatchable;

    public function __construct(
        public int $programId,
        public bool $force = false,
    ) {}

    public function handle(CreatorProgramHashtagSync $sync): void
    {
        $key = MetricsSyncStatus::programKey($this->programId);
        MetricsSyncStatus::put($key, MetricsSyncStatus::RUNNING);

        $progress = null;

        try {
            $program = CreatorProgram::query()->findOrFail($this->programId);
            $result = $sync->sync(
                $program,
                $this->force,
                function (array $next) use ($key, &$progress): void {
                    $progress = $next;
                    MetricsSyncStatus::put($key, MetricsSyncStatus::RUNNING, ['progress' => $next]);
                },
            );
            MetricsSyncStatus::put($key, MetricsSyncStatus::DONE, [
                'sync' => $result,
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
}
