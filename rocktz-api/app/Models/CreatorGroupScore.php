<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'creator_group_id',
    'creator_id',
    'creator_group_criterion_id',
    'score',
])]
class CreatorGroupScore extends Model
{
    protected $table = 'creator_group_scores';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'score' => 'integer',
        ];
    }

    public function criterion(): BelongsTo
    {
        return $this->belongsTo(CreatorGroupCriterion::class, 'creator_group_criterion_id');
    }
}
