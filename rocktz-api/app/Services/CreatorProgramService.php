<?php

namespace App\Services;

use App\Enums\CompanyStatus;
use App\Enums\CreatorProgramStatus;
use App\Enums\CreatorStatus;
use App\Enums\LandingPageStatus;
use App\Enums\LandingSignupStatus;
use App\Models\Company;
use App\Models\CompanyLandingSignup;
use App\Models\Creator;
use App\Models\CreatorProgram;
use App\Models\CreatorProgramApplication;
use App\Models\CreatorProgramCriterion;
use App\Models\CreatorProgramLevel;
use App\Models\CreatorProgramLevelCategory;
use App\Enums\CampaignStatus;
use App\Enums\ContentPlanningStatus;
use App\Enums\NotificationType;
use App\Models\Campaign;
use App\Models\CreatorProgramContent;
use App\Models\CreatorProgramInvite;
use App\Models\CreatorProgramMember;
use App\Models\CreatorProgramMetric;
use App\Models\ContentPlanningItem;
use App\Models\RecurringContract;
use App\Models\RecurringContractCreator;
use App\Support\CreatorProgramTemplates;
use App\Support\MediaUrl;
use App\Support\PostLink;
use App\Support\ProgramHashtags;
use App\Support\SafeHttpUrl;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class CreatorProgramService
{
    public function __construct(
        private readonly CreatorProgramScoring $scoring,
        private readonly NotificationService $notifications,
        private readonly TrainingGate $trainingGate,
        private readonly CreatorProgramHashtagSync $hashtags,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(Company $company, array $data): CreatorProgram
    {
        $templateKey = (string) ($data['template'] ?? 'custom');
        $template = CreatorProgramTemplates::definition($templateKey);

        return DB::transaction(function () use ($company, $data, $template, $templateKey) {
            $name = trim((string) ($data['name'] ?? ($template['name'] ?? '')));
            if ($name === '') {
                throw ValidationException::withMessages([
                    'name' => [__('validation.required', ['attribute' => 'name'])],
                ]);
            }

            $program = CreatorProgram::query()->create([
                'company_id' => $company->id,
                'slug' => $this->uniqueSlug((string) ($data['slug'] ?? $name)),
                'name' => $name,
                'subtitle' => $data['subtitle'] ?? ($template['subtitle'] ?? null),
                'description' => $data['description'] ?? ($template['description'] ?? null),
                'template' => $template ? $templateKey : 'custom',
                'status' => CreatorProgramStatus::Draft,
                'logo_url' => $data['logo_url'] ?? $company->logo_url,
                'banner_url' => $data['banner_url'] ?? null,
                'primary_color' => $data['primary_color'] ?? ($template['primary_color'] ?? '#8A3FFC'),
                'button_color' => $data['button_color'] ?? ($template['button_color'] ?? '#8A3FFC'),
                'background_color' => $data['background_color'] ?? ($template['background_color'] ?? '#F8F5FF'),
                'ignore_missing_metrics' => $data['ignore_missing_metrics'] ?? ($template['ignore_missing_metrics'] ?? true),
                'count_only_active_months' => $data['count_only_active_months'] ?? ($template['count_only_active_months'] ?? true),
                'bonus_enabled' => $data['bonus_enabled'] ?? ($template['bonus_enabled'] ?? true),
                'hashtags' => \App\Support\ProgramHashtags::parse($data['hashtags'] ?? ($template['hashtags'] ?? [])),
            ]);

            if ($template) {
                $this->applyTemplate($program, $template);
            }

            return $program->fresh(['levels.criteria', 'criteria', 'company']) ?? $program;
        });
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(CreatorProgram $program, array $data): CreatorProgram
    {
        if (array_key_exists('slug', $data) && filled($data['slug'])) {
            $slug = CreatorProgram::normalizeSlug((string) $data['slug']);
            $this->assertSlugAvailable($slug, $program->id);
            $data['slug'] = $slug;
        }
        if (array_key_exists('hashtags', $data)) {
            $data['hashtags'] = \App\Support\ProgramHashtags::parse($data['hashtags']);
        }

        $program->fill($data)->save();

        return $program->fresh(['levels', 'criteria', 'company', 'members.creator', 'members.level']) ?? $program;
    }

    public function publish(CreatorProgram $program): CreatorProgram
    {
        abort_unless(
            $program->company?->status === CompanyStatus::Active,
            422,
            __('auth.company_not_approved'),
        );
        $this->assertSlugAvailable($program->slug, $program->id);
        $program->forceFill([
            'status' => CreatorProgramStatus::Published,
            'published_at' => $program->published_at ?? now(),
        ])->save();

        return $program->fresh(['levels', 'criteria', 'company']) ?? $program;
    }

    public function disable(CreatorProgram $program): CreatorProgram
    {
        $program->forceFill([
            'status' => CreatorProgramStatus::Disabled,
            'landing_status' => LandingPageStatus::Disabled,
        ])->save();

        return $program->fresh(['levels', 'criteria', 'company']) ?? $program;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function saveLevel(CreatorProgram $program, array $data, ?CreatorProgramLevel $level = null): CreatorProgramLevel
    {
        $payload = [
            'name' => trim((string) ($data['name'] ?? $level?->name ?? '')),
            'description' => filled($data['description'] ?? null) ? trim((string) $data['description']) : null,
            'entry_criterion' => filled($data['entry_criterion'] ?? null) ? trim((string) $data['entry_criterion']) : null,
            'delivery' => filled($data['delivery'] ?? null) ? trim((string) $data['delivery']) : null,
            'perk' => filled($data['perk'] ?? null) ? trim((string) $data['perk']) : null,
            'min_score' => (int) ($data['min_score'] ?? ($level?->min_score ?? 0)),
        ];

        if ($level) {
            if (! array_key_exists('name', $data) || trim((string) $data['name']) === '') {
                $payload['name'] = $level->name;
            }
            if (! array_key_exists('description', $data)) {
                $payload['description'] = $level->description;
            }
            if (! array_key_exists('entry_criterion', $data)) {
                $payload['entry_criterion'] = $level->entry_criterion;
            }
            if (! array_key_exists('delivery', $data)) {
                $payload['delivery'] = $level->delivery;
            }
            if (! array_key_exists('perk', $data)) {
                $payload['perk'] = $level->perk;
            }
            if (array_key_exists('position', $data)) {
                $payload['position'] = (int) $data['position'];
            }
            if (array_key_exists('color', $data) && filled($data['color'])) {
                $payload['color'] = (string) $data['color'];
            }
            $payload = [...$payload, ...$this->deliveryPayload($program, $data, $level)];
            if (array_key_exists('hashtags', $data)) {
                $payload['hashtags'] = \App\Support\ProgramHashtags::parse($data['hashtags']);
            }
            $level->fill($payload)->save();
            $this->syncLevelMembersToRecurring($program, $level->fresh() ?? $level);

            return $level->fresh(['recurringContract']) ?? $level;
        }

        $payload['creator_program_id'] = $program->id;
        $payload['position'] = (int) ($data['position'] ?? ((int) $program->levels()->max('position') + 1));
        $payload['color'] = filled($data['color'] ?? null)
            ? (string) $data['color']
            : CreatorProgramLevel::defaultColor((int) $payload['position']);
        $payload = [...$payload, ...$this->deliveryPayload($program, $data, null)];
        $payload['hashtags'] = \App\Support\ProgramHashtags::parse($data['hashtags'] ?? []);

        $created = CreatorProgramLevel::query()->create($payload);
        if (($data['copy_criteria'] ?? true) !== false) {
            $this->copyCriteriaFromPreviousLevel($program, $created);
        }

        return $created->fresh(['criteria', 'recurringContract']) ?? $created;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function saveCategory(CreatorProgram $program, CreatorProgramLevel $level, array $data, ?CreatorProgramLevelCategory $category = null): CreatorProgramLevelCategory
    {
        abort_unless((int) $level->creator_program_id === (int) $program->id, 404);
        if ($category) {
            abort_unless((int) $category->creator_program_level_id === (int) $level->id, 404);
            $payload = [];
            if (array_key_exists('name', $data)) {
                $payload['name'] = trim((string) $data['name']);
            }
            if (array_key_exists('description', $data)) {
                $payload['description'] = filled($data['description']) ? trim((string) $data['description']) : null;
            }
            if (array_key_exists('briefing', $data)) {
                $payload['briefing'] = filled($data['briefing']) ? trim((string) $data['briefing']) : null;
            }
            if (array_key_exists('position', $data)) {
                $payload['position'] = (int) $data['position'];
            }
            $category->fill($payload)->save();

            return $category->fresh() ?? $category;
        }

        return CreatorProgramLevelCategory::query()->create([
            'creator_program_level_id' => $level->id,
            'position' => (int) ($data['position'] ?? ((int) $level->categories()->max('position') + 1)),
            'name' => trim((string) $data['name']),
            'description' => filled($data['description'] ?? null) ? trim((string) $data['description']) : null,
            'briefing' => filled($data['briefing'] ?? null) ? trim((string) $data['briefing']) : null,
        ]);
    }

    private function copyCriteriaFromPreviousLevel(CreatorProgram $program, CreatorProgramLevel $level): void
    {
        $source = $program->levels()
            ->reorder()
            ->where('id', '!=', $level->id)
            ->orderByDesc('position')
            ->orderByDesc('id')
            ->first();
        if (! $source) {
            return;
        }

        foreach ($source->criteria as $criterion) {
            CreatorProgramCriterion::query()->create([
                'creator_program_id' => $program->id,
                'creator_program_level_id' => $level->id,
                'key' => $criterion->key,
                'name' => $criterion->name,
                'description' => $criterion->description,
                'source' => $criterion->source,
                'direction' => $criterion->direction,
                'target' => $criterion->target,
                'weight' => $criterion->weight,
                'unit' => $criterion->unit,
                'position' => $criterion->position,
            ]);
        }
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function saveCriterion(CreatorProgram $program, array $data, ?CreatorProgramCriterion $criterion = null): CreatorProgramCriterion
    {
        $levelId = (int) ($data['level_id'] ?? $criterion?->creator_program_level_id ?? 0);
        $level = $program->levels()->whereKey($levelId)->first();
        abort_unless($level, 422, __('auth.creator_program_level_invalid'));

        $key = CreatorProgram::normalizeSlug((string) ($data['key'] ?? $data['name'] ?? $criterion?->key ?? ''));
        if ($key === '') {
            $key = 'criterio';
        }

        $payload = [
            'key' => $key,
            'name' => trim((string) ($data['name'] ?? $criterion?->name ?? '')),
            'description' => array_key_exists('description', $data)
                ? (filled($data['description']) ? trim((string) $data['description']) : null)
                : $criterion?->description,
            'source' => (string) ($data['source'] ?? $criterion?->source ?? 'manual'),
            'direction' => (string) ($data['direction'] ?? $criterion?->direction ?? 'higher'),
            'target' => (float) ($data['target'] ?? $criterion?->target ?? 0),
            'weight' => (int) ($data['weight'] ?? $criterion?->weight ?? 0),
            'unit' => array_key_exists('unit', $data)
                ? (filled($data['unit']) ? trim((string) $data['unit']) : null)
                : $criterion?->unit,
            'creator_program_level_id' => $level->id,
        ];

        if ($criterion) {
            if (array_key_exists('position', $data)) {
                $payload['position'] = (int) $data['position'];
            }
            if (! array_key_exists('key', $data) && ! array_key_exists('name', $data)) {
                $payload['key'] = $criterion->key;
            }
            $criterion->fill($payload)->save();

            return $criterion->fresh() ?? $criterion;
        }

        $exists = $level->criteria()->where('key', $key)->exists();
        if ($exists) {
            $key .= '-'.($level->criteria()->count() + 1);
            $payload['key'] = $key;
        }
        $payload['creator_program_id'] = $program->id;
        $payload['position'] = (int) ($data['position'] ?? ((int) $level->criteria()->max('position') + 1));

        return CreatorProgramCriterion::query()->create($payload);
    }

    public function invite(
        CreatorProgram $program,
        Creator $creator,
        ?int $levelId,
        ?string $note,
        ?int $invitedBy,
    ): CreatorProgramInvite {
        abort_unless(
            in_array($creator->status, [CreatorStatus::Active, CreatorStatus::Review], true),
            422,
            __('auth.creator_program_creator_unavailable'),
        );
        $this->attachToCompanyPool($program, $creator);

        $member = CreatorProgramMember::query()
            ->where('creator_program_id', $program->id)
            ->where('creator_id', $creator->id)
            ->first();

        $kind = $member ? 'level_up' : 'join';
        if ($kind === 'join') {
            $levelId = $levelId ?: $program->levels()->orderBy('position')->value('id');
        } else {
            abort_unless($levelId, 422, __('auth.creator_program_level_invalid'));
            $current = $program->levels()->whereKey($member->creator_program_level_id)->first();
            $target = $program->levels()->whereKey($levelId)->first();
            abort_unless($target && (! $current || (int) $target->position > (int) $current->position), 422, __('auth.creator_program_level_invite'));
        }
        if ($levelId) {
            $this->assertLevel($program, $levelId);
        }

        $open = CreatorProgramInvite::query()
            ->where('creator_program_id', $program->id)
            ->where('creator_id', $creator->id)
            ->whereIn('status', ['pending', 'negotiating'])
            ->first();
        abort_if($open, 422, __('auth.creator_program_invite_open'));

        $invite = CreatorProgramInvite::query()->create([
            'creator_program_id' => $program->id,
            'creator_id' => $creator->id,
            'creator_program_level_id' => $levelId,
            'kind' => $kind,
            'status' => 'pending',
            'note' => filled($note) ? trim((string) $note) : null,
            'invited_by' => $invitedBy,
        ]);
        $invite->load('level');

        $this->notifications->notifyCreator($creator->id, [
            'company_id' => $program->company_id,
            'title' => __('auth.creator_program_invite_title'),
            'message' => __('auth.creator_program_invite_message', [
                'program' => $program->name,
                'level' => $invite->level?->name,
            ]),
            'type' => NotificationType::General,
            'link' => '/creator-programs',
        ]);

        CreatorProgramApplication::query()
            ->where('creator_program_id', $program->id)
            ->where('creator_id', $creator->id)
            ->where('status', 'pending')
            ->update(['status' => 'invited']);

        return $invite->fresh(['creator', 'level']) ?? $invite;
    }

    public function applyFromLanding(CreatorProgram $program, Creator $creator): CreatorProgramApplication
    {
        abort_unless($program->isLandingPublished(), 404, __('auth.creator_program_landing_unavailable'));
        abort_if(
            CreatorProgramMember::query()
                ->where('creator_program_id', $program->id)
                ->where('creator_id', $creator->id)
                ->exists(),
            422,
            __('auth.creator_program_already_member'),
        );

        $this->attachToCompanyPool($program, $creator);

        $application = CreatorProgramApplication::query()->firstOrCreate(
            [
                'creator_program_id' => $program->id,
                'creator_id' => $creator->id,
            ],
            ['status' => 'pending'],
        );

        if ($application->wasRecentlyCreated) {
            $this->notifications->notifyCompany((int) $program->company_id, [
                'title' => __('auth.creator_program_application_title'),
                'message' => __('auth.creator_program_application_message', [
                    'creator' => $creator->artistic_name ?: $creator->full_name,
                    'program' => $program->name,
                ]),
                'type' => NotificationType::Application,
                'link' => '/creator-programs/'.$program->id,
            ]);
        }

        return $application->fresh(['creator']) ?? $application;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function updateLanding(CreatorProgram $program, array $data): CreatorProgram
    {
        $program->fill($data)->save();

        return $program->fresh(['levels', 'criteria', 'company', 'members.creator', 'members.level', 'applications.creator']) ?? $program;
    }

    public function publishLanding(CreatorProgram $program): CreatorProgram
    {
        abort_unless($program->isPublished(), 422, __('auth.creator_program_landing_needs_program'));
        $program->forceFill([
            'landing_status' => LandingPageStatus::Published,
            'landing_published_at' => $program->landing_published_at ?? now(),
            'landing_title' => $program->landing_title ?: $program->name,
            'landing_description' => $program->landing_description ?: $program->description,
        ])->save();

        return $program->fresh(['levels', 'criteria', 'company']) ?? $program;
    }

    public function disableLanding(CreatorProgram $program): CreatorProgram
    {
        $program->forceFill(['landing_status' => LandingPageStatus::Disabled])->save();

        return $program->fresh(['levels', 'criteria', 'company']) ?? $program;
    }

    /**
     * @return array<string, mixed>
     */
    public function presentLanding(CreatorProgram $program, bool $preview = false): array
    {
        $program->loadMissing(['company', 'levels.categories']);

        return [
            'id' => $program->id,
            'slug' => $program->slug,
            'name' => $program->name,
            'subtitle' => $program->subtitle,
            'company' => $program->company ? [
                'id' => $program->company->id,
                'name' => $program->company->name,
            ] : null,
            'logo_url' => MediaUrl::publicAbsolute($program->logo_url ?: $program->company?->logo_url),
            'banner_url' => MediaUrl::publicAbsolute($program->banner_url),
            'primary_color' => $program->primary_color ?: '#8A3FFC',
            'button_color' => $program->button_color ?: '#8A3FFC',
            'background_color' => $program->background_color ?: '#F8F5FF',
            'landing_status' => $program->landing_status?->value ?? (string) $program->landing_status,
            'landing_title' => $program->landing_title ?: $program->name,
            'landing_description' => $program->landing_description ?: $program->description,
            'landing_details' => $program->landing_details,
            'landing_cta_text' => $program->landing_cta_text,
            'preview' => $preview,
            'levels' => $program->levels->map(fn (CreatorProgramLevel $level) => [
                'id' => $level->id,
                'position' => (int) $level->position,
                'name' => $level->name,
                'description' => $level->description,
                'entry_criterion' => $level->entry_criterion,
                'delivery' => $level->delivery,
                'perk' => $level->perk,
                'color' => $level->resolvedColor(),
                'categories' => $level->categories->map(fn (CreatorProgramLevelCategory $category) => [
                    'id' => $category->id,
                    'name' => $category->name,
                    'description' => $category->description,
                ])->values(),
            ])->values(),
        ];
    }

    /**
     * @return list<array{id: int, artistic_name: string|null, instagram: string|null}>
     */
    public function inviteCandidates(CreatorProgram $program): array
    {
        $taken = $program->members()->pluck('creator_id')
            ->merge(
                $program->invites()
                    ->whereIn('status', ['pending', 'negotiating'])
                    ->pluck('creator_id'),
            )
            ->unique()
            ->all();

        return Creator::query()
            ->whereIn('status', [CreatorStatus::Active, CreatorStatus::Review])
            ->when($taken !== [], fn ($query) => $query->whereNotIn('id', $taken))
            ->orderBy('artistic_name')
            ->get(['id', 'artistic_name', 'full_name', 'socials'])
            ->map(fn (Creator $creator) => [
                'id' => $creator->id,
                'artistic_name' => $creator->artistic_name ?: $creator->full_name,
                'instagram' => $creator->instagramHandle(),
            ])
            ->values()
            ->all();
    }

    private function attachToCompanyPool(CreatorProgram $program, Creator $creator): void
    {
        $companyId = (int) $program->company_id;
        if ($creator->isInCompanyPool($companyId)) {
            return;
        }

        $company = $program->company ?? Company::query()->find($companyId);
        if (! $company) {
            return;
        }

        $page = app(CompanyLandingService::class)->firstOrCreateForCompany($company);
        CompanyLandingSignup::query()->firstOrCreate(
            [
                'company_id' => $companyId,
                'creator_id' => $creator->id,
            ],
            [
                'company_landing_page_id' => $page->id,
                'status' => LandingSignupStatus::Approved,
            ],
        );
    }

    public function negotiate(CreatorProgramInvite $invite, ?string $note): CreatorProgramInvite
    {
        abort_unless(in_array($invite->status, ['pending', 'negotiating'], true), 422, __('auth.creator_program_invite_closed'));
        $invite->forceFill([
            'status' => 'negotiating',
            'note' => filled($note) ? trim((string) $note) : $invite->note,
        ])->save();

        return $invite->fresh(['creator', 'level']) ?? $invite;
    }

    public function respond(CreatorProgramInvite $invite, bool $accept): CreatorProgramInvite
    {
        abort_unless(in_array($invite->status, ['pending', 'negotiating'], true), 422, __('auth.creator_program_invite_closed'));
        $invite->forceFill([
            'status' => $accept ? 'accepted' : 'declined',
            'responded_at' => now(),
        ])->save();

        if ($accept) {
            $program = $invite->program()->firstOrFail();
            $creator = $invite->creator()->firstOrFail();
            $member = CreatorProgramMember::query()
                ->where('creator_program_id', $program->id)
                ->where('creator_id', $creator->id)
                ->first();
            if ($member) {
                $this->updateMember($program, $member, $invite->creator_program_level_id);
            } else {
                $this->addMember($program, $creator, $invite->creator_program_level_id);
            }
        }

        return $invite->fresh(['creator', 'level', 'program']) ?? $invite;
    }

    public function addMember(CreatorProgram $program, Creator $creator, ?int $levelId = null): CreatorProgramMember
    {
        abort_unless(
            $creator->isInCompanyPool((int) $program->company_id),
            422,
            __('auth.creator_not_in_company_pool'),
        );

        if ($levelId) {
            $this->assertLevel($program, $levelId);
        } else {
            $levelId = $program->levels()->orderBy('position')->value('id');
        }

        $member = CreatorProgramMember::query()->firstOrCreate(
            [
                'creator_program_id' => $program->id,
                'creator_id' => $creator->id,
            ],
            [
                'creator_program_level_id' => $levelId,
                'joined_at' => now(),
            ],
        );

        if ($levelId && (int) $member->creator_program_level_id !== $levelId) {
            $member->forceFill(['creator_program_level_id' => $levelId])->save();
        }

        $this->attachMemberToLevelRecurring($program, $member->fresh(['level', 'creator']) ?? $member);

        return $member->fresh(['creator', 'level']) ?? $member;
    }

    public function updateMember(CreatorProgram $program, CreatorProgramMember $member, ?int $levelId): CreatorProgramMember
    {
        abort_unless((int) $member->creator_program_id === (int) $program->id, 404);
        if ($levelId) {
            $this->assertLevel($program, $levelId);
        }
        $member->forceFill(['creator_program_level_id' => $levelId])->save();
        $this->attachMemberToLevelRecurring($program, $member->fresh(['level', 'creator']) ?? $member);

        return $member->fresh(['creator', 'level']) ?? $member;
    }

    public function submitContent(CreatorProgram $program, Creator $creator, string $url): CreatorProgramContent
    {
        $member = CreatorProgramMember::query()
            ->with('level')
            ->where('creator_program_id', $program->id)
            ->where('creator_id', $creator->id)
            ->first();
        abort_unless($member, 422, __('auth.creator_program_not_member'));
        abort_unless($member->level && ! $member->level->usesRecurring(), 422, __('auth.creator_program_content_links_only'));

        $url = trim($url);
        abort_unless(SafeHttpUrl::isValid($url) && $url !== '', 422, __('auth.creator_program_content_invalid'));

        $link = PostLink::parse($url);
        $canonical = $link?->canonicalUrl() ?: $url;
        $shortcode = $link?->network === 'instagram' ? $link->id : null;

        $existing = CreatorProgramContent::query()
            ->where('creator_program_id', $program->id)
            ->where('creator_id', $creator->id)
            ->where(function ($query) use ($url, $canonical, $shortcode) {
                $query->where('url', $url)->orWhere('url', $canonical);
                if ($shortcode) {
                    $query->orWhere('shortcode', $shortcode);
                }
            })
            ->first();
        if ($existing) {
            $this->hashtags->attachUrlMetrics($existing);

            return $existing->fresh() ?? $existing;
        }

        $content = CreatorProgramContent::query()->create([
            'creator_program_id' => $program->id,
            'creator_id' => $creator->id,
            'creator_program_level_id' => $member->creator_program_level_id,
            'url' => $canonical,
            'shortcode' => $shortcode,
            'content_type' => $link?->network === 'instagram' ? 'reel' : ($link?->network ?: 'post'),
            'source' => 'manual',
            'reference_month' => now()->startOfMonth()->toDateString(),
        ]);
        $this->hashtags->attachUrlMetrics($content);

        return $content->fresh() ?? $content;
    }

    public function removeContent(CreatorProgram $program, CreatorProgramContent $content, Creator $creator): void
    {
        abort_unless((int) $content->creator_program_id === (int) $program->id, 404);
        abort_unless((int) $content->creator_id === (int) $creator->id, 403, __('auth.forbidden'));
        $content->delete();
    }

    /**
     * @param  list<array{criterion_id: int, month: string, value: float|int|string}>  $entries
     */
    public function saveMetrics(CreatorProgram $program, Creator $creator, array $entries): void
    {
        $member = CreatorProgramMember::query()
            ->where('creator_program_id', $program->id)
            ->where('creator_id', $creator->id)
            ->first();
        abort_unless($member, 422, __('auth.creator_program_not_member'));

        $levelId = (int) ($member->creator_program_level_id ?: 0);
        abort_unless($levelId, 422, __('auth.creator_program_level_invalid'));
        $criterionIds = $program->criteria()->where('creator_program_level_id', $levelId)->pluck('id')->all();

        foreach ($entries as $entry) {
            $criterionId = (int) $entry['criterion_id'];
            abort_unless(in_array($criterionId, $criterionIds, true), 422, __('auth.creator_program_criterion_invalid'));
            $month = $entry['month'].'-01';
            CreatorProgramMetric::query()->updateOrCreate(
                [
                    'creator_program_id' => $program->id,
                    'creator_id' => $creator->id,
                    'creator_program_criterion_id' => $criterionId,
                    'reference_month' => $month,
                ],
                ['value' => (float) $entry['value']],
            );
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function present(CreatorProgram $program, bool $withRanking = false): array
    {
        $program->loadMissing(['company', 'levels.recurringContract', 'levels.criteria', 'levels.categories', 'criteria', 'members.creator', 'members.level', 'invites.creator', 'invites.level', 'contents.creator.landingSignups', 'applications.creator']);
        $ranking = $withRanking ? $this->scoring->ranking($program) : [];
        $challengesByLevel = Campaign::query()
            ->with('programLevelCategory:id,name')
            ->where('creator_program_id', $program->id)
            ->where('status', '!=', CampaignStatus::Finished)
            ->orderByDesc('id')
            ->get()
            ->groupBy('creator_program_level_id');
        $byCreator = [];
        foreach ($ranking as $row) {
            $byCreator[(int) $row['creator_id']] = $row;
        }

        return [
            'id' => $program->id,
            'company_id' => (int) $program->company_id,
            'company' => $program->company ? [
                'id' => $program->company->id,
                'name' => $program->company->name,
            ] : null,
            'slug' => $program->slug,
            'name' => $program->name,
            'subtitle' => $program->subtitle,
            'description' => $program->description,
            'template' => $program->template,
            'status' => $program->status?->value ?? (string) $program->status,
            'logo_url' => MediaUrl::publicAbsolute($program->logo_url ?: $program->company?->logo_url),
            'banner_url' => MediaUrl::publicAbsolute($program->banner_url),
            'primary_color' => $program->primary_color ?: '#8A3FFC',
            'button_color' => $program->button_color ?: '#8A3FFC',
            'background_color' => $program->background_color ?: '#F8F5FF',
            'ignore_missing_metrics' => (bool) $program->ignore_missing_metrics,
            'count_only_active_months' => (bool) $program->count_only_active_months,
            'bonus_enabled' => (bool) $program->bonus_enabled,
            'hashtags' => \App\Support\ProgramHashtags::parse($program->hashtags ?? []),
            'published_at' => $program->published_at?->toIso8601String(),
            'landing_status' => $program->landing_status?->value ?? (string) ($program->landing_status ?: 'draft'),
            'landing_title' => $program->landing_title,
            'landing_description' => $program->landing_description,
            'landing_details' => $program->landing_details,
            'landing_cta_text' => $program->landing_cta_text,
            'landing_published_at' => $program->landing_published_at?->toIso8601String(),
            'members_count' => (int) ($program->members_count ?? $program->members->count()),
            'levels' => $program->levels->map(fn (CreatorProgramLevel $level) => [
                'id' => $level->id,
                'position' => (int) $level->position,
                'name' => $level->name,
                'description' => $level->description,
                'entry_criterion' => $level->entry_criterion,
                'delivery' => $level->delivery,
                'perk' => $level->perk,
                'min_score' => (int) $level->min_score,
                'color' => $level->resolvedColor(),
                'delivery_mode' => $level->delivery_mode ?: 'links',
                'recurring_contract_id' => $level->recurring_contract_id ? (int) $level->recurring_contract_id : null,
                'recurring_contract_title' => $level->recurringContract?->title,
                'monthly_quota' => (int) $level->monthly_quota,
                'hashtags' => $level->trackingHashtags($program),
                'members_count' => $program->members->where('creator_program_level_id', $level->id)->count(),
                'criteria' => $level->criteria->map(fn (CreatorProgramCriterion $criterion) => $this->presentCriterion($criterion))->values(),
                'categories' => $level->categories->map(fn (CreatorProgramLevelCategory $category) => [
                    'id' => $category->id,
                    'position' => (int) $category->position,
                    'name' => $category->name,
                    'description' => $category->description,
                    'briefing' => $category->briefing,
                    'challenges' => ($challengesByLevel->get($level->id) ?? $challengesByLevel->get((string) $level->id) ?? collect())
                        ->where('creator_program_level_category_id', $category->id)
                        ->map(fn (Campaign $campaign) => $this->presentChallenge($campaign))
                        ->values(),
                ])->values(),
                'challenges' => ($challengesByLevel->get($level->id) ?? $challengesByLevel->get((string) $level->id) ?? collect())
                    ->whereNull('creator_program_level_category_id')
                    ->map(fn (Campaign $campaign) => $this->presentChallenge($campaign))
                    ->values(),
            ])->values(),
            'criteria' => $program->levels
                ->flatMap(fn (CreatorProgramLevel $level) => $level->criteria)
                ->map(fn (CreatorProgramCriterion $criterion) => $this->presentCriterion($criterion))
                ->values(),
            'members' => $program->members->map(function (CreatorProgramMember $member) use ($byCreator, $program) {
                $rank = $byCreator[(int) $member->creator_id] ?? null;
                $creator = $member->creator;

                return [
                    'id' => $member->id,
                    'creator_id' => (int) $member->creator_id,
                    'artistic_name' => $creator?->artistic_name ?: $creator?->full_name,
                    'photo_url' => MediaUrl::publicAbsolute($creator?->photo_url),
                    'level_id' => $member->creator_program_level_id ? (int) $member->creator_program_level_id : null,
                    'level_name' => $member->level?->name,
                    'joined_at' => $member->joined_at?->toIso8601String(),
                    'score' => $rank['score'] ?? null,
                    'rank' => $rank['rank'] ?? null,
                    'bonus' => $rank['bonus'] ?? null,
                    'criteria' => $rank['criteria'] ?? [],
                    'months' => $rank['months'] ?? [],
                    'consistent' => (bool) ($rank['consistent'] ?? false),
                    'ready_for_invite' => (bool) ($rank['ready_for_invite'] ?? false),
                    'months_analyzed' => (int) ($rank['months_analyzed'] ?? 0),
                    'months_consistent' => (int) ($rank['months_consistent'] ?? 0),
                    'next_level_id' => $this->nextLevelId($program, $member->creator_program_level_id),
                    'next_level_name' => $this->nextLevelName($program, $member->creator_program_level_id),
                ];
            })->values(),
            'invites' => $program->invites
                ->sortByDesc('id')
                ->values()
                ->map(fn (CreatorProgramInvite $invite) => $this->presentInvite($invite)),
            'ranking' => array_map(function (array $row) {
                $row['photo_url'] = MediaUrl::publicAbsolute($row['photo_url'] ?? null);

                return $row;
            }, $ranking),
            'contents' => $program->contents->map(fn (CreatorProgramContent $content) => $this->presentContent($program, $content))->values(),
            'level_metrics' => $this->levelMetrics($program),
            'dashboard' => $this->dashboard($program),
            'applications' => $program->applications
                ->sortByDesc('id')
                ->values()
                ->map(fn (CreatorProgramApplication $application) => [
                    'id' => $application->id,
                    'creator_id' => (int) $application->creator_id,
                    'artistic_name' => $application->creator?->artistic_name ?: $application->creator?->full_name,
                    'instagram' => $application->creator?->instagramHandle(),
                    'status' => $application->status,
                    'created_at' => $application->created_at?->toIso8601String(),
                ])
                ->values(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function presentCriterion(CreatorProgramCriterion $criterion): array
    {
        return [
            'id' => $criterion->id,
            'level_id' => $criterion->creator_program_level_id ? (int) $criterion->creator_program_level_id : null,
            'key' => $criterion->key,
            'name' => $criterion->name,
            'description' => $criterion->description,
            'source' => $criterion->source,
            'direction' => $criterion->direction,
            'target' => (float) $criterion->target,
            'weight' => (int) $criterion->weight,
            'unit' => $criterion->unit,
            'position' => (int) $criterion->position,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function presentChallenge(Campaign $campaign): array
    {
        return [
            'id' => $campaign->id,
            'name' => $campaign->name,
            'status' => $campaign->status?->value ?? (string) $campaign->status,
            'category_id' => $campaign->creator_program_level_category_id ? (int) $campaign->creator_program_level_category_id : null,
            'category_name' => $campaign->programLevelCategory?->name,
            'start_date' => $campaign->start_date?->toDateString(),
            'end_date' => $campaign->end_date?->toDateString(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function presentContent(CreatorProgram $program, CreatorProgramContent $content): array
    {
        $memberIds = $program->members->pluck('creator_id')->map(fn ($id) => (int) $id)->all();
        $creatorId = $content->creator_id ? (int) $content->creator_id : null;
        $creator = $content->creator;
        $inProgram = $creatorId !== null && in_array($creatorId, $memberIds, true);
        $canInvite = $creator !== null
            && ! $inProgram
            && in_array($creator->status, [CreatorStatus::Active, CreatorStatus::Review], true);

        return [
            'id' => $content->id,
            'creator_id' => $creatorId,
            'artistic_name' => $creator?->artistic_name ?: $creator?->full_name,
            'instagram_handle' => $content->instagram_handle ?: $creator?->instagramHandle(),
            'linked' => $creatorId !== null,
            'in_program' => $inProgram,
            'can_invite' => $canInvite,
            'level_id' => $content->creator_program_level_id ? (int) $content->creator_program_level_id : null,
            'url' => $content->url,
            'shortcode' => $content->shortcode,
            'caption' => $content->caption,
            'content_type' => $content->content_type ?: 'reel',
            'source' => $content->source ?: 'manual',
            'likes' => $content->likes,
            'comments' => $content->comments,
            'views' => $content->views,
            'engagement' => $content->engagement,
            'posted_at' => $content->posted_at?->toIso8601String(),
            'metrics_synced_at' => $content->metrics_synced_at?->toIso8601String(),
            'month' => $content->reference_month?->format('Y-m'),
            'created_at' => $content->created_at?->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function dashboard(CreatorProgram $program): array
    {
        $month = now()->format('Y-m');
        $memberIds = $program->members->pluck('creator_id')->map(fn ($id) => (int) $id)->all();
        $contents = $program->contents;
        $hashtagContents = $contents->filter(fn (CreatorProgramContent $content) => ($content->source ?: 'manual') === 'hashtag')->values();
        $hashtagTotals = $this->contentTotals($hashtagContents);
        $allTotals = $this->contentTotals($contents);
        $trackedTags = [];
        foreach ($program->levels as $level) {
            foreach ($level->trackingHashtags($program) as $tag) {
                $trackedTags[$tag] = $tag;
            }
        }

        $byHashtag = [];
        foreach ($trackedTags as $tag) {
            $rows = $hashtagContents->filter(function (CreatorProgramContent $content) use ($tag) {
                return in_array($tag, ProgramHashtags::fromCaption($content->caption), true);
            })->values();
            $byHashtag[] = [
                'tag' => $tag,
                ...$this->contentTotals($rows),
            ];
        }

        $topPosts = $hashtagContents
            ->sortByDesc(fn (CreatorProgramContent $content) => (int) $content->views)
            ->take(8)
            ->values()
            ->map(fn (CreatorProgramContent $content) => [
                'id' => (int) $content->id,
                'url' => $content->url,
                'caption' => $content->caption,
                'instagram_handle' => $content->instagram_handle ?: $content->creator?->instagramHandle(),
                'artistic_name' => $content->creator?->artistic_name ?: $content->creator?->full_name,
                'level_id' => $content->creator_program_level_id ? (int) $content->creator_program_level_id : null,
                'in_program' => $content->creator_id !== null && in_array((int) $content->creator_id, $memberIds, true),
                'views' => (int) $content->views,
                'likes' => (int) $content->likes,
                'comments' => (int) $content->comments,
                'month' => $this->contentMonth($content),
            ])
            ->all();

        $deliveryLevels = [];
        $quotaExpected = 0;
        $quotaDelivered = 0;
        $recurringPlanned = 0;
        $recurringPublished = 0;
        $recurringPosts = 0;
        $recurringViews = 0;
        $recurringLikes = 0;
        $recurringComments = 0;

        foreach ($program->levels as $level) {
            $members = $program->members->where('creator_program_level_id', $level->id)->values();
            $levelMemberIds = $members->pluck('creator_id')->map(fn ($id) => (int) $id)->all();
            $levelContents = $contents->filter(function (CreatorProgramContent $content) use ($level, $levelMemberIds) {
                return (int) $content->creator_program_level_id === (int) $level->id
                    && $content->creator_id
                    && in_array((int) $content->creator_id, $levelMemberIds, true);
            })->values();
            $monthContents = $levelContents->filter(fn (CreatorProgramContent $content) => $this->contentMonth($content) === $month)->values();
            $hashtagLevelContents = $contents->filter(fn (CreatorProgramContent $content) => (int) $content->creator_program_level_id === (int) $level->id)->values();

            $memberRows = [];
            $levelDelivered = 0;
            $levelExpected = 0;
            $recurring = null;

            if ($level->usesRecurring()) {
                $items = collect();
                if ($level->recurring_contract_id && $levelMemberIds !== []) {
                    $items = ContentPlanningItem::query()
                        ->where('recurring_contract_id', $level->recurring_contract_id)
                        ->whereIn('creator_id', $levelMemberIds)
                        ->get();
                }
                $monthItems = $items->filter(fn (ContentPlanningItem $item) => $item->demandMonth() === $month)->values();
                $publishedItems = $monthItems->filter(function (ContentPlanningItem $item) {
                    $status = $item->status instanceof ContentPlanningStatus ? $item->status : ContentPlanningStatus::tryFrom((string) $item->status);

                    return $status === ContentPlanningStatus::Published;
                })->values();
                $metricItems = $items->filter(fn (ContentPlanningItem $item) => is_array($item->metrics))->values();
                $views = 0;
                $likes = 0;
                $comments = 0;
                foreach ($metricItems as $item) {
                    $metrics = is_array($item->metrics) ? $item->metrics : [];
                    $views += (int) ($metrics['views'] ?? 0);
                    $likes += (int) ($metrics['likes'] ?? 0);
                    $comments += (int) ($metrics['comments'] ?? 0);
                }
                $statusCount = function (ContentPlanningStatus $status) use ($monthItems): int {
                    return $monthItems->filter(function (ContentPlanningItem $item) use ($status) {
                        $current = $item->status instanceof ContentPlanningStatus ? $item->status : ContentPlanningStatus::tryFrom((string) $item->status);

                        return $current === $status;
                    })->count();
                };
                $recurring = [
                    'planned' => $monthItems->count(),
                    'in_production' => $statusCount(ContentPlanningStatus::InProduction),
                    'review' => $statusCount(ContentPlanningStatus::Review),
                    'approved' => $statusCount(ContentPlanningStatus::Approved),
                    'published' => $publishedItems->count(),
                    'rejected' => $statusCount(ContentPlanningStatus::Rejected),
                    'posts' => $metricItems->count(),
                    'views' => $views,
                    'likes' => $likes,
                    'comments' => $comments,
                ];
                $levelExpected = $monthItems->count();
                $levelDelivered = $publishedItems->count();
                $recurringPlanned += $levelExpected;
                $recurringPublished += $levelDelivered;
                $recurringPosts += $metricItems->count();
                $recurringViews += $views;
                $recurringLikes += $likes;
                $recurringComments += $comments;

                foreach ($members as $member) {
                    $creatorItems = $monthItems->where('creator_id', $member->creator_id);
                    $creatorPublished = $creatorItems->filter(function (ContentPlanningItem $item) {
                        $status = $item->status instanceof ContentPlanningStatus ? $item->status : ContentPlanningStatus::tryFrom((string) $item->status);

                        return $status === ContentPlanningStatus::Published;
                    })->count();
                    $memberRows[] = [
                        'creator_id' => (int) $member->creator_id,
                        'artistic_name' => $member->creator?->artistic_name ?: $member->creator?->full_name,
                        'delivered' => $creatorPublished,
                        'quota' => $creatorItems->count(),
                        'posts' => $creatorItems->count(),
                    ];
                }
            } else {
                $quota = (int) $level->monthly_quota;
                foreach ($members as $member) {
                    $sent = $monthContents->where('creator_id', $member->creator_id)->count();
                    $memberRows[] = [
                        'creator_id' => (int) $member->creator_id,
                        'artistic_name' => $member->creator?->artistic_name ?: $member->creator?->full_name,
                        'delivered' => $sent,
                        'quota' => $quota,
                        'posts' => $levelContents->where('creator_id', $member->creator_id)->count(),
                    ];
                    $levelDelivered += $sent;
                }
                $levelExpected = $quota > 0 ? $quota * $members->count() : 0;
                $quotaExpected += $levelExpected;
                $quotaDelivered += $levelDelivered;
            }

            $deliveryLevels[] = [
                'level_id' => (int) $level->id,
                'name' => $level->name,
                'delivery_mode' => $level->delivery_mode ?: 'links',
                'quota' => (int) $level->monthly_quota,
                'members_count' => $members->count(),
                'delivered' => $levelDelivered,
                'expected' => $levelExpected,
                'missing' => max(0, $levelExpected - $levelDelivered),
                ...$this->contentTotals($level->usesRecurring() ? collect() : $hashtagLevelContents),
                'recurring' => $recurring,
                'members' => $memberRows,
                'hashtags' => $level->trackingHashtags($program),
            ];
        }

        $analysisPosts = $contents->filter(function (CreatorProgramContent $content) use ($memberIds) {
            return ! $content->creator_id || ! in_array((int) $content->creator_id, $memberIds, true);
        })->count();

        return [
            'month' => $month,
            'hashtag' => [
                ...$hashtagTotals,
                'linked_posts' => $hashtagContents->filter(fn (CreatorProgramContent $content) => $content->creator_id && in_array((int) $content->creator_id, $memberIds, true))->count(),
                'analysis_posts' => $hashtagContents->filter(fn (CreatorProgramContent $content) => ! $content->creator_id || ! in_array((int) $content->creator_id, $memberIds, true))->count(),
                'by_hashtag' => $byHashtag,
                'top_posts' => $topPosts,
            ],
            'delivery' => [
                'month' => $month,
                'quota_expected' => $quotaExpected,
                'quota_delivered' => $quotaDelivered,
                'quota_missing' => max(0, $quotaExpected - $quotaDelivered),
                'recurring_planned' => $recurringPlanned,
                'recurring_published' => $recurringPublished,
                'recurring_views' => $recurringViews,
                'recurring_likes' => $recurringLikes,
                'recurring_comments' => $recurringComments,
                'levels' => $deliveryLevels,
            ],
            'totals' => [
                'posts' => $allTotals['posts'] + $recurringPosts,
                'views' => $allTotals['views'] + $recurringViews,
                'likes' => $allTotals['likes'] + $recurringLikes,
                'comments' => $allTotals['comments'] + $recurringComments,
                'engagement' => ($allTotals['views'] + $recurringViews) > 0
                    ? round((($allTotals['likes'] + $allTotals['comments'] + $recurringLikes + $recurringComments) / ($allTotals['views'] + $recurringViews)) * 100, 2)
                    : null,
                'analysis_posts' => $analysisPosts,
            ],
        ];
    }

    /**
     * @param  \Illuminate\Support\Collection<int, CreatorProgramContent>  $contents
     * @return array{posts: int, views: int, likes: int, comments: int, engagement: float|null}
     */
    private function contentTotals($contents): array
    {
        $posts = $contents->count();
        $views = (int) $contents->sum(fn (CreatorProgramContent $content) => (int) $content->views);
        $likes = (int) $contents->sum(fn (CreatorProgramContent $content) => (int) $content->likes);
        $comments = (int) $contents->sum(fn (CreatorProgramContent $content) => (int) $content->comments);

        return [
            'posts' => $posts,
            'views' => $views,
            'likes' => $likes,
            'comments' => $comments,
            'engagement' => $views > 0 ? round((($likes + $comments) / $views) * 100, 2) : null,
        ];
    }

    private function contentMonth(CreatorProgramContent $content): ?string
    {
        return $content->reference_month?->format('Y-m')
            ?? $content->posted_at?->format('Y-m');
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function levelMetrics(CreatorProgram $program): array
    {
        $rows = [];
        foreach ($program->levels as $level) {
            $members = $program->members->where('creator_program_level_id', $level->id)->values();
            $memberIds = $members->pluck('creator_id')->map(fn ($id) => (int) $id)->all();
            $contents = $program->contents->filter(function (CreatorProgramContent $content) use ($level, $memberIds) {
                return (int) $content->creator_program_level_id === (int) $level->id
                    && $content->creator_id
                    && in_array((int) $content->creator_id, $memberIds, true);
            })->values();

            $posts = $contents->count();
            $views = (int) $contents->sum(fn (CreatorProgramContent $content) => (int) $content->views);
            $likes = (int) $contents->sum(fn (CreatorProgramContent $content) => (int) $content->likes);
            $comments = (int) $contents->sum(fn (CreatorProgramContent $content) => (int) $content->comments);

            if ($level->usesRecurring() && $level->recurring_contract_id && $memberIds !== []) {
                $items = ContentPlanningItem::query()
                    ->where('recurring_contract_id', $level->recurring_contract_id)
                    ->whereIn('creator_id', $memberIds)
                    ->whereNotNull('metrics')
                    ->get(['metrics']);
                $posts = $items->count();
                $views = 0;
                $likes = 0;
                $comments = 0;
                foreach ($items as $item) {
                    $metrics = is_array($item->metrics) ? $item->metrics : [];
                    $views += (int) ($metrics['views'] ?? 0);
                    $likes += (int) ($metrics['likes'] ?? 0);
                    $comments += (int) ($metrics['comments'] ?? 0);
                }
            }

            $rows[] = [
                'level_id' => (int) $level->id,
                'name' => $level->name,
                'delivery_mode' => $level->delivery_mode ?: 'links',
                'members_count' => $members->count(),
                'posts' => $posts,
                'views' => $views,
                'likes' => $likes,
                'comments' => $comments,
                'engagement' => $views > 0 ? round((($likes + $comments) / $views) * 100, 2) : null,
            ];
        }

        return $rows;
    }

    /**
     * @return array<string, mixed>
     */
    public function presentInvite(CreatorProgramInvite $invite): array
    {
        $invite->loadMissing(['creator', 'level', 'program.company']);

        return [
            'id' => $invite->id,
            'program_id' => (int) $invite->creator_program_id,
            'program_name' => $invite->program?->name,
            'program_slug' => $invite->program?->slug,
            'company_name' => $invite->program?->company?->name,
            'creator_id' => (int) $invite->creator_id,
            'artistic_name' => $invite->creator?->artistic_name ?: $invite->creator?->full_name,
            'level_id' => $invite->creator_program_level_id ? (int) $invite->creator_program_level_id : null,
            'level_name' => $invite->level?->name,
            'kind' => $invite->kind,
            'status' => $invite->status,
            'note' => $invite->note,
            'created_at' => $invite->created_at?->toIso8601String(),
        ];
    }

    public function uniqueSlug(string $source, ?int $ignoreId = null): string
    {
        $base = CreatorProgram::normalizeSlug($source);
        if ($base === '' || strlen($base) < 3) {
            $base = 'programa';
        }
        $candidate = $base;
        $suffix = 2;
        while (! $this->slugIsFree($candidate, $ignoreId)) {
            $candidate = $base.'-'.$suffix;
            $suffix++;
        }

        return $candidate;
    }

    public function assertSlugAvailable(string $slug, ?int $ignoreId = null): void
    {
        $normalized = CreatorProgram::normalizeSlug($slug);
        if ($normalized === '' || strlen($normalized) < 3) {
            throw ValidationException::withMessages([
                'slug' => [__('auth.landing_slug_invalid')],
            ]);
        }
        if (CreatorProgram::isReservedSlug($normalized) || ! $this->slugIsFree($normalized, $ignoreId)) {
            throw ValidationException::withMessages([
                'slug' => [__('auth.creator_program_slug_taken')],
            ]);
        }
    }

    /**
     * @param  array<string, mixed>  $template
     */
    private function applyTemplate(CreatorProgram $program, array $template): void
    {
        foreach (array_values($template['levels'] ?? []) as $index => $level) {
            $created = $this->saveLevel($program, [...$level, 'position' => $index + 1, 'copy_criteria' => false]);
            foreach (array_values($template['criteria'] ?? []) as $criterionIndex => $criterion) {
                $this->saveCriterion($program, [...$criterion, 'level_id' => $created->id, 'position' => $criterionIndex + 1]);
            }
        }
    }

    private function slugIsFree(string $slug, ?int $ignoreId = null): bool
    {
        return ! CreatorProgram::query()
            ->where('slug', $slug)
            ->when($ignoreId, fn ($query) => $query->where('id', '!=', $ignoreId))
            ->exists();
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function deliveryPayload(CreatorProgram $program, array $data, ?CreatorProgramLevel $level): array
    {
        $mode = (string) ($data['delivery_mode'] ?? $level?->delivery_mode ?? 'links');
        if (! in_array($mode, ['links', 'recurring'], true)) {
            $mode = 'links';
        }

        $quota = array_key_exists('monthly_quota', $data)
            ? max(0, (int) $data['monthly_quota'])
            : (int) ($level?->monthly_quota ?? 0);

        $contractId = array_key_exists('recurring_contract_id', $data)
            ? ($data['recurring_contract_id'] ? (int) $data['recurring_contract_id'] : null)
            : ($level?->recurring_contract_id ? (int) $level->recurring_contract_id : null);

        if ($mode === 'recurring') {
            if ($contractId) {
                $contract = RecurringContract::query()->find($contractId);
                abort_unless(
                    $contract && (int) $contract->company_id === (int) $program->company_id,
                    422,
                    __('auth.creator_program_recurring_invalid'),
                );
            }

            return [
                'delivery_mode' => 'recurring',
                'recurring_contract_id' => $contractId,
                'monthly_quota' => 0,
            ];
        }

        return [
            'delivery_mode' => 'links',
            'recurring_contract_id' => null,
            'monthly_quota' => $quota,
        ];
    }

    private function syncLevelMembersToRecurring(CreatorProgram $program, CreatorProgramLevel $level): void
    {
        if (! $level->usesRecurring() || ! $level->recurring_contract_id) {
            return;
        }

        $members = CreatorProgramMember::query()
            ->with(['creator', 'level'])
            ->where('creator_program_id', $program->id)
            ->where('creator_program_level_id', $level->id)
            ->get();

        foreach ($members as $member) {
            $this->attachMemberToLevelRecurring($program, $member);
        }
    }

    private function attachMemberToLevelRecurring(CreatorProgram $program, CreatorProgramMember $member): void
    {
        $level = $member->level ?? $program->levels()->whereKey($member->creator_program_level_id)->first();
        if (! $level?->usesRecurring() || ! $level->recurring_contract_id || ! $member->creator) {
            return;
        }

        $contract = RecurringContract::query()->find($level->recurring_contract_id);
        if (! $contract || (int) $contract->company_id !== (int) $program->company_id) {
            return;
        }

        $already = RecurringContractCreator::query()
            ->where('recurring_contract_id', $contract->id)
            ->where('creator_id', $member->creator_id)
            ->exists();
        if ($already) {
            return;
        }

        $this->trainingGate->assertClear((int) $program->company_id, (int) $member->creator_id);
        RecurringContractCreator::query()->create([
            'recurring_contract_id' => $contract->id,
            'creator_id' => $member->creator_id,
            'start_date' => now()->toDateString(),
        ]);
    }

    private function nextLevelId(CreatorProgram $program, mixed $currentLevelId): ?int
    {
        $current = $program->levels->firstWhere('id', (int) $currentLevelId);
        $next = $program->levels
            ->filter(fn (CreatorProgramLevel $level) => ! $current || (int) $level->position > (int) $current->position)
            ->sortBy('position')
            ->first();

        return $next?->id;
    }

    private function nextLevelName(CreatorProgram $program, mixed $currentLevelId): ?string
    {
        $id = $this->nextLevelId($program, $currentLevelId);

        return $id ? $program->levels->firstWhere('id', $id)?->name : null;
    }

    private function assertLevel(CreatorProgram $program, int $levelId): void
    {
        abort_unless(
            $program->levels()->whereKey($levelId)->exists(),
            422,
            __('auth.creator_program_level_invalid'),
        );
    }
}
