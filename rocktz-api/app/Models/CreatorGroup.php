<?php

namespace App\Models;

use Database\Factories\CreatorGroupFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'company_id',
    'position',
    'name',
    'description',
    'points_required',
])]
class CreatorGroup extends Model
{
    /** @use HasFactory<CreatorGroupFactory> */
    use HasFactory;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'points_required' => 'integer',
        ];
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function creators(): BelongsToMany
    {
        return $this->belongsToMany(Creator::class, 'creator_group_members')
            ->using(CreatorGroupMember::class)
            ->withPivot(['evaluation_note', 'evaluated_at', 'evaluated_by'])
            ->withTimestamps();
    }

    public function benefits(): HasMany
    {
        return $this->hasMany(CreatorGroupBenefit::class)->orderBy('position')->orderBy('id');
    }

    public function criteria(): HasMany
    {
        return $this->hasMany(CreatorGroupCriterion::class)->orderBy('position')->orderBy('id');
    }

    public function scores(): HasMany
    {
        return $this->hasMany(CreatorGroupScore::class);
    }

    public function campaigns(): BelongsToMany
    {
        return $this->belongsToMany(Campaign::class, 'campaign_creator_group')->withTimestamps();
    }

    public function challenges(): HasMany
    {
        return $this->hasMany(Campaign::class, 'creator_group_id');
    }
}
