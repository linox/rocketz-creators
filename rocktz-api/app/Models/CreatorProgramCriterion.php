<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'creator_program_id',
    'key',
    'name',
    'description',
    'source',
    'direction',
    'target',
    'weight',
    'unit',
    'position',
])]
class CreatorProgramCriterion extends Model
{
    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'target' => 'float',
            'weight' => 'integer',
            'position' => 'integer',
        ];
    }

    public function program(): BelongsTo
    {
        return $this->belongsTo(CreatorProgram::class, 'creator_program_id');
    }

    public function metrics(): HasMany
    {
        return $this->hasMany(CreatorProgramMetric::class);
    }
}
