<?php

namespace App\Models;

use App\Enums\CreatorProgramStatus;
use App\Enums\LandingPageStatus;
use Database\Factories\CreatorProgramFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

#[Fillable([
    'company_id',
    'slug',
    'name',
    'subtitle',
    'description',
    'template',
    'status',
    'logo_url',
    'banner_url',
    'primary_color',
    'button_color',
    'background_color',
    'ignore_missing_metrics',
    'count_only_active_months',
    'bonus_enabled',
    'hashtags',
    'published_at',
    'landing_status',
    'landing_title',
    'landing_description',
    'landing_details',
    'landing_cta_text',
    'landing_published_at',
])]
class CreatorProgram extends Model
{
    /** @use HasFactory<CreatorProgramFactory> */
    use HasFactory;

    /** @var list<string> */
    public const RESERVED_SLUGS = [
        'admin', 'api', 'auth', 'p', 'l', 'c', 'j', 'login', 'join', 'dashboard',
        'creator-programs', 'creator-groups', 'company-dashboard', 'creators',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'status' => CreatorProgramStatus::class,
            'ignore_missing_metrics' => 'boolean',
            'count_only_active_months' => 'boolean',
            'bonus_enabled' => 'boolean',
            'hashtags' => 'array',
            'published_at' => 'datetime',
            'landing_status' => LandingPageStatus::class,
            'landing_published_at' => 'datetime',
        ];
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function levels(): HasMany
    {
        return $this->hasMany(CreatorProgramLevel::class)->orderBy('position')->orderBy('id');
    }

    public function criteria(): HasMany
    {
        return $this->hasMany(CreatorProgramCriterion::class)->orderBy('creator_program_level_id')->orderBy('position')->orderBy('id');
    }

    public function challenges(): HasMany
    {
        return $this->hasMany(Campaign::class, 'creator_program_id')->orderByDesc('id');
    }

    public function members(): HasMany
    {
        return $this->hasMany(CreatorProgramMember::class);
    }

    public function metrics(): HasMany
    {
        return $this->hasMany(CreatorProgramMetric::class);
    }

    public function invites(): HasMany
    {
        return $this->hasMany(CreatorProgramInvite::class);
    }

    public function contents(): HasMany
    {
        return $this->hasMany(CreatorProgramContent::class)->latest('id');
    }

    public function applications(): HasMany
    {
        return $this->hasMany(CreatorProgramApplication::class);
    }

    public static function normalizeSlug(?string $slug): string
    {
        return Str::slug((string) $slug);
    }

    public static function isReservedSlug(string $slug): bool
    {
        return in_array($slug, self::RESERVED_SLUGS, true);
    }

    public function isPublished(): bool
    {
        return $this->status === CreatorProgramStatus::Published;
    }

    public function isLandingPublished(): bool
    {
        return $this->isPublished() && $this->landing_status === LandingPageStatus::Published;
    }
}
