<?php

namespace App\Models;

use App\Support\ProgramHashtags;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'creator_program_id',
    'position',
    'name',
    'description',
    'entry_criterion',
    'delivery',
    'perk',
    'min_score',
    'color',
    'delivery_mode',
    'recurring_contract_id',
    'monthly_quota',
    'hashtags',
])]
class CreatorProgramLevel extends Model
{
    public const PALETTE = ['#0EA5E9', '#14B8A6', '#F59E0B', '#A855F7', '#F43F5E', '#6366F1'];

    public static function defaultColor(int $position): string
    {
        $index = max($position - 1, 0) % count(self::PALETTE);

        return self::PALETTE[$index];
    }

    public function resolvedColor(): string
    {
        return filled($this->color) ? (string) $this->color : self::defaultColor((int) $this->position);
    }

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'min_score' => 'integer',
            'recurring_contract_id' => 'integer',
            'monthly_quota' => 'integer',
            'hashtags' => 'array',
        ];
    }

    /**
     * @return list<string>
     */
    public function trackingHashtags(?CreatorProgram $program = null): array
    {
        if ($this->usesRecurring()) {
            return [];
        }

        if (is_array($this->hashtags)) {
            return ProgramHashtags::parse($this->hashtags);
        }

        return ProgramHashtags::parse($program?->hashtags ?? $this->program?->hashtags ?? []);
    }

    public function usesRecurring(): bool
    {
        return $this->delivery_mode === 'recurring';
    }

    public function recurringContract(): BelongsTo
    {
        return $this->belongsTo(RecurringContract::class);
    }

    public function program(): BelongsTo
    {
        return $this->belongsTo(CreatorProgram::class, 'creator_program_id');
    }

    public function members(): HasMany
    {
        return $this->hasMany(CreatorProgramMember::class);
    }

    public function criteria(): HasMany
    {
        return $this->hasMany(CreatorProgramCriterion::class, 'creator_program_level_id')->orderBy('position')->orderBy('id');
    }

    public function categories(): HasMany
    {
        return $this->hasMany(CreatorProgramLevelCategory::class, 'creator_program_level_id')->orderBy('position')->orderBy('id');
    }

    public function challenges(): HasMany
    {
        return $this->hasMany(Campaign::class, 'creator_program_level_id')->orderByDesc('id');
    }
}
