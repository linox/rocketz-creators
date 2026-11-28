<?php

namespace App\Models;

use App\Enums\TrainingStatus;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasManyThrough;

#[Fillable([
    'company_id',
    'title',
    'description',
    'status',
    'has_quiz',
    'quiz_passing_score',
])]
class Training extends Model
{
    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'status' => TrainingStatus::class,
            'has_quiz' => 'boolean',
            'quiz_passing_score' => 'integer',
        ];
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function modules(): HasMany
    {
        return $this->hasMany(TrainingModule::class)->orderBy('position')->orderBy('id');
    }

    public function lessons(): HasManyThrough
    {
        return $this->hasManyThrough(TrainingLesson::class, TrainingModule::class);
    }

    public function questions(): HasMany
    {
        return $this->hasMany(TrainingQuestion::class)->orderBy('position')->orderBy('id');
    }

    public function assignments(): HasMany
    {
        return $this->hasMany(TrainingAssignment::class);
    }

    public function quizAttempts(): HasMany
    {
        return $this->hasMany(TrainingQuizAttempt::class);
    }

    public function loadTree(): static
    {
        return $this->load([
            'company:id,name',
            'modules.lessons',
            'questions.options',
            'assignments.creator:id,artistic_name,full_name,photo_url',
        ]);
    }
}
