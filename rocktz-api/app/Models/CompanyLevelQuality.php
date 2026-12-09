<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;

#[Fillable([
    'company_id',
    'key',
    'name',
    'max_score',
    'points',
    'position',
])]
class CompanyLevelQuality extends Model
{
    public const DEFAULTS = [
        ['key' => 'video_quality', 'name' => 'Qualidade do vídeo'],
        ['key' => 'creativity', 'name' => 'Criatividade'],
        ['key' => 'camera', 'name' => 'Comportamento na câmera'],
        ['key' => 'equipment', 'name' => 'Domínio do equipamento e do material'],
    ];

    protected $table = 'company_level_qualities';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'max_score' => 'integer',
            'points' => 'integer',
            'position' => 'integer',
        ];
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function scores(): HasMany
    {
        return $this->hasMany(CompanyLevelQualityScore::class);
    }

    /**
     * @return Collection<int, self>
     */
    public static function ensureFor(Company $company): Collection
    {
        $existing = static::query()
            ->where('company_id', $company->id)
            ->orderBy('position')
            ->orderBy('id')
            ->get();
        if ($existing->isNotEmpty()) {
            return $existing;
        }

        foreach (self::DEFAULTS as $index => $row) {
            static::query()->create([
                'company_id' => $company->id,
                'key' => $row['key'],
                'name' => $row['name'],
                'max_score' => 5,
                'points' => 2,
                'position' => $index + 1,
            ]);
        }

        return static::query()
            ->where('company_id', $company->id)
            ->orderBy('position')
            ->orderBy('id')
            ->get();
    }
}
