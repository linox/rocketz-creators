<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'company_level_quality_id',
    'creator_id',
    'score',
])]
class CompanyLevelQualityScore extends Model
{
    protected $table = 'company_level_quality_scores';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'score' => 'integer',
        ];
    }

    public function quality(): BelongsTo
    {
        return $this->belongsTo(CompanyLevelQuality::class, 'company_level_quality_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(Creator::class);
    }
}
