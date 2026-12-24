<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'creator_program_id',
    'creator_id',
    'instagram_handle',
    'creator_program_level_id',
    'url',
    'shortcode',
    'caption',
    'content_type',
    'source',
    'likes',
    'comments',
    'views',
    'engagement',
    'posted_at',
    'metrics_synced_at',
    'reference_month',
])]
class CreatorProgramContent extends Model
{
    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'reference_month' => 'date',
            'likes' => 'integer',
            'comments' => 'integer',
            'views' => 'integer',
            'engagement' => 'float',
            'posted_at' => 'datetime',
            'metrics_synced_at' => 'datetime',
            'creator_id' => 'integer',
        ];
    }

    public function program(): BelongsTo
    {
        return $this->belongsTo(CreatorProgram::class, 'creator_program_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(Creator::class);
    }

    public function level(): BelongsTo
    {
        return $this->belongsTo(CreatorProgramLevel::class, 'creator_program_level_id');
    }
}
