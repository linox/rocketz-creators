<?php

namespace App\Services;

use App\Exceptions\SocialMetricsException;
use App\Models\Creator;
use App\Models\CreatorProgram;
use App\Models\CreatorProgramContent;
use App\Models\CreatorProgramLevel;
use App\Models\CreatorProgramMember;
use App\Support\PostLink;
use App\Support\ProgramHashtags;
use App\Support\SocialHandle;
use Illuminate\Support\Carbon;

class CreatorProgramHashtagSync
{
    public function __construct(
        private readonly SocialMetricsService $social,
        private readonly PostMetricsService $posts,
    ) {}

    /**
     * @param  callable(array{done: int, total: int, found: int}): void|null  $onProgress
     * @return array{found: int, scanned: int, skipped: int}
     */
    public function sync(CreatorProgram $program, bool $force = false, ?callable $onProgress = null): array
    {
        $program->loadMissing(['members.creator', 'members.level', 'levels']);
        $members = $program->members->filter(function (CreatorProgramMember $member) use ($program) {
            return $member->level
                && ! $member->level->usesRecurring()
                && $member->level->trackingHashtags($program) !== [];
        })->values();

        if ($members->isEmpty() && $program->levels()->get()->every(
            fn ($level) => $level->usesRecurring() || $level->trackingHashtags($program) === [],
        )) {
            throw new SocialMetricsException(__('auth.creator_program_hashtags_required'));
        }

        $found = 0;
        $scanned = 0;
        $skipped = 0;
        $hashtags = $this->programHashtags($program);
        $total = $members->count() + count($hashtags);
        $done = 0;
        $creatorsByHandle = $this->creatorsByHandle();
        $membersByCreator = $program->members->keyBy(fn (CreatorProgramMember $member) => (int) $member->creator_id);

        foreach ($members as $member) {
            $creator = $member->creator;
            $handle = $creator?->instagramHandle();
            if (! $creator || ! $handle) {
                $skipped++;
                $done++;
                $onProgress && $onProgress(['done' => $done, 'total' => $total, 'found' => $found]);
                continue;
            }

            $tags = $member->level->trackingHashtags($program);
            $posts = $this->social->instagramRecentPosts($handle);
            $scanned++;
            foreach ($posts as $post) {
                $owner = SocialHandle::instagram($post['owner'] ?? '') ?: $handle;
                if (strcasecmp($owner, $handle) !== 0) {
                    continue;
                }
                if (! ProgramHashtags::captionMatches($post['caption'] ?? '', $tags)) {
                    continue;
                }
                $this->storePost($program, $post, $force, $creator, $member, $member->level);
                $found++;
            }

            $this->refreshStoredMetrics($program, (int) $creator->id, $force);
            $done++;
            $onProgress && $onProgress(['done' => $done, 'total' => $total, 'found' => $found]);
            $this->pause();
        }

        foreach ($hashtags as $tag) {
            $posts = $this->social->instagramHashtagPosts($tag);
            $scanned++;
            foreach ($posts as $post) {
                $level = $this->matchingLevel($program, $post['caption'] ?? '');
                if (! $level) {
                    continue;
                }
                $owner = strtolower(SocialHandle::instagram($post['owner'] ?? ''));
                $creator = $owner !== '' ? ($creatorsByHandle[$owner] ?? null) : null;
                $member = $creator ? ($membersByCreator[(int) $creator->id] ?? null) : null;
                if ($member && $member->level && ! $member->level->usesRecurring()) {
                    $memberTags = $member->level->trackingHashtags($program);
                    if (! ProgramHashtags::captionMatches($post['caption'] ?? '', $memberTags)) {
                        $member = null;
                    }
                } elseif ($member) {
                    $member = null;
                }
                $this->storePost($program, $post, $force, $creator, $member, $member?->level ?? $level);
                $found++;
            }
            $done++;
            $onProgress && $onProgress(['done' => $done, 'total' => $total, 'found' => $found]);
            $this->pause();
        }

        $this->refreshUnlinkedMetrics($program, $force);

        return [
            'found' => $found,
            'scanned' => $scanned,
            'skipped' => $skipped,
        ];
    }

    /**
     * @return list<string>
     */
    private function programHashtags(CreatorProgram $program): array
    {
        $program->loadMissing('levels');
        $tags = [];
        foreach ($program->levels as $level) {
            foreach ($level->trackingHashtags($program) as $tag) {
                $tags[$tag] = $tag;
            }
        }

        return array_values($tags);
    }

    /**
     * @return array<string, Creator>
     */
    private function creatorsByHandle(): array
    {
        $map = [];
        foreach (Creator::query()->whereNotNull('socials')->get(['id', 'artistic_name', 'full_name', 'socials', 'invited_by_company_id']) as $creator) {
            $handle = strtolower((string) $creator->instagramHandle());
            if ($handle !== '') {
                $map[$handle] = $creator;
            }
        }

        return $map;
    }

    private function matchingLevel(CreatorProgram $program, string $caption): ?CreatorProgramLevel
    {
        foreach ($program->levels as $level) {
            if ($level->usesRecurring()) {
                continue;
            }
            if (ProgramHashtags::captionMatches($caption, $level->trackingHashtags($program))) {
                return $level;
            }
        }

        return null;
    }

    /**
     * @param  array{shortcode: string, url: string, caption: string, likes: int|null, comments: int|null, views: int|null, taken_at: int|null, is_video: bool, owner: string}  $post
     */
    private function storePost(
        CreatorProgram $program,
        array $post,
        bool $force,
        ?Creator $creator,
        ?CreatorProgramMember $member,
        ?CreatorProgramLevel $level,
    ): void {
        $postedAt = isset($post['taken_at']) && $post['taken_at']
            ? Carbon::createFromTimestamp((int) $post['taken_at'])
            : now();
        $likes = $post['likes'];
        $comments = $post['comments'];
        $views = $post['views'];
        $engagement = $this->engagement($likes, $comments, $views);
        $handle = SocialHandle::instagram($post['owner'] ?? '') ?: ($creator?->instagramHandle() ?: null);

        $existing = CreatorProgramContent::query()
            ->where('creator_program_id', $program->id)
            ->where(function ($query) use ($post) {
                $query->where('shortcode', $post['shortcode'])
                    ->orWhere('url', $post['url']);
            })
            ->first();

        $payload = [
            'creator_id' => $creator?->id,
            'instagram_handle' => $handle,
            'creator_program_level_id' => $member?->creator_program_level_id ?? $level?->id,
            'url' => $post['url'],
            'shortcode' => $post['shortcode'],
            'caption' => $post['caption'] !== '' ? $post['caption'] : null,
            'content_type' => ! empty($post['is_video']) ? 'reel' : 'post',
            'source' => 'hashtag',
            'likes' => $likes,
            'comments' => $comments,
            'views' => $views,
            'engagement' => $engagement,
            'posted_at' => $postedAt,
            'metrics_synced_at' => now(),
            'reference_month' => $postedAt->copy()->startOfMonth()->toDateString(),
        ];

        if ($existing) {
            if ($existing->creator_id && $creator && (int) $existing->creator_id !== (int) $creator->id) {
                return;
            }
            if ($existing->creator_id && ! $creator) {
                return;
            }
            if (! $force && $existing->metrics_synced_at && $existing->metrics_synced_at->gt(now()->subHours($this->cacheHours()))) {
                $existing->forceFill([
                    'caption' => $payload['caption'] ?? $existing->caption,
                    'creator_id' => $payload['creator_id'] ?? $existing->creator_id,
                    'instagram_handle' => $payload['instagram_handle'] ?? $existing->instagram_handle,
                    'creator_program_level_id' => $payload['creator_program_level_id'] ?? $existing->creator_program_level_id,
                ])->save();

                return;
            }
            $existing->forceFill($payload)->save();

            return;
        }

        CreatorProgramContent::query()->create([
            'creator_program_id' => $program->id,
            ...$payload,
        ]);
    }

    private function refreshStoredMetrics(CreatorProgram $program, int $creatorId, bool $force): void
    {
        $rows = CreatorProgramContent::query()
            ->where('creator_program_id', $program->id)
            ->where('creator_id', $creatorId)
            ->get();

        $this->refreshRows($rows, $force);
    }

    private function refreshUnlinkedMetrics(CreatorProgram $program, bool $force): void
    {
        $memberIds = $program->members->pluck('creator_id')->filter()->all();
        $rows = CreatorProgramContent::query()
            ->where('creator_program_id', $program->id)
            ->where(function ($query) use ($memberIds) {
                $query->whereNull('creator_id');
                if ($memberIds !== []) {
                    $query->orWhereNotIn('creator_id', $memberIds);
                }
            })
            ->get();

        $this->refreshRows($rows, $force);
    }

    /**
     * @param  \Illuminate\Support\Collection<int, CreatorProgramContent>  $rows
     */
    private function refreshRows($rows, bool $force): void
    {
        foreach ($rows as $row) {
            if (! $force && $row->metrics_synced_at && $row->metrics_synced_at->gt(now()->subHours($this->cacheHours())) && $row->views !== null) {
                continue;
            }
            $this->attachUrlMetrics($row, $force);
        }
    }

    public function attachUrlMetrics(CreatorProgramContent $content, bool $force = false): void
    {
        if (app()->runningUnitTests() && ! config('services.social.auto_sync_in_tests')) {
            return;
        }

        $link = PostLink::parse($content->url);
        if (! $link) {
            return;
        }

        try {
            $snapshot = $this->posts->snapshot($link, null, $force);
        } catch (\Throwable) {
            return;
        }

        $shortcode = $content->shortcode ?: ($link->network === 'instagram' ? $link->id : null);
        $content->forceFill([
            'shortcode' => $shortcode,
            'likes' => $snapshot->likes ?? $content->likes,
            'comments' => $snapshot->comments ?? $content->comments,
            'views' => $snapshot->views ?? $content->views,
            'engagement' => $snapshot->engagement ?? $this->engagement($snapshot->likes, $snapshot->comments, $snapshot->views),
            'metrics_synced_at' => now(),
            'content_type' => $content->content_type ?: ($link->network === 'instagram' ? 'reel' : $link->network),
        ])->save();
    }

    private function engagement(?int $likes, ?int $comments, ?int $views): ?float
    {
        if ($views === null || $views < 1) {
            return null;
        }

        return round((((int) $likes + (int) $comments) / $views) * 100, 2);
    }

    private function cacheHours(): int
    {
        return max(1, (int) config('services.social.cache_hours', 24));
    }

    private function pause(): void
    {
        $ms = max(0, (int) config('services.social.fetch_delay_ms', 400));
        if ($ms > 0) {
            usleep($ms * 1000);
        }
    }
}
