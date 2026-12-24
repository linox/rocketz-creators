<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'creator_program_id',
    'creator_id',
    'creator_program_level_id',
    'kind',
    'status',
    'note',
    'invited_by',
    'responded_at',
])]
class CreatorProgramInvite extends Model
{
    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'responded_at' => 'datetime',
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
