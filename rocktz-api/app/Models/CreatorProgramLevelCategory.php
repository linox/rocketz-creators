<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'creator_program_level_id',
    'position',
    'name',
    'description',
    'briefing',
])]
class CreatorProgramLevelCategory extends Model
{
    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'position' => 'integer',
        ];
    }

    public function level(): BelongsTo
    {
        return $this->belongsTo(CreatorProgramLevel::class, 'creator_program_level_id');
    }

    public function challenges(): HasMany
    {
        return $this->hasMany(Campaign::class, 'creator_program_level_category_id');
    }
}
