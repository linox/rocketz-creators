<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'creator_program_id',
    'creator_id',
    'status',
])]
class CreatorProgramApplication extends Model
{
    public function program(): BelongsTo
    {
        return $this->belongsTo(CreatorProgram::class, 'creator_program_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(Creator::class);
    }
}
