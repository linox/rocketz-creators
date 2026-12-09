<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'creator_group_id',
    'name',
    'max_score',
    'position',
])]
class CreatorGroupCriterion extends Model
{
    protected $table = 'creator_group_criteria';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'max_score' => 'integer',
            'position' => 'integer',
        ];
    }

    public function group(): BelongsTo
    {
        return $this->belongsTo(CreatorGroup::class, 'creator_group_id');
    }
}
