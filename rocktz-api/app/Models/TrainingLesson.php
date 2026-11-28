<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'training_module_id',
    'title',
    'body',
    'video_path',
    'position',
])]
class TrainingLesson extends Model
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

    public function module(): BelongsTo
    {
        return $this->belongsTo(TrainingModule::class, 'training_module_id');
    }

    public function progress(): HasMany
    {
        return $this->hasMany(TrainingLessonProgress::class);
    }

    public function hasVideo(): bool
    {
        return filled($this->video_path);
    }
}
