<?php

namespace App\Models;

use App\Enums\ApplicationStatus;
use App\Enums\ApprovalFlowType;
use App\Enums\CampaignStatus;
use App\Enums\CreatorProgramStatus;
use App\Enums\PostingProfile;
use App\Support\Geo;
use App\Support\NetworkSize;
use Database\Factories\CampaignFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Fillable([
    'company_id',
    'creator_group_id',
    'creator_program_id',
    'creator_program_level_id',
    'creator_program_level_category_id',
    'company_landing_page_id',
    'name',
    'objective',
    'start_date',
    'end_date',
    'delivery_date',
    'total_budget',
    'agency_fee',
    'agency_fee_percent',
    'creators_budget',
    'creator_cache',
    'currency',
    'status',
    'image_url',
    'is_secret',
    'is_direct_contract',
    'is_barter',
    'is_benefit_coupon',
    'benefit_coupon_code',
    'benefit_discount_percent',
    'benefit_commission_percent',
    'limit_by_city',
    'limit_by_age',
    'min_age',
    'max_age',
    'max_approved_creators',
    'restrict_to_landing',
    'min_followers',
    'max_followers',
    'state',
    'city',
    'barter_details',
    'shipping_sender_id',
    'sender_name',
    'sender_phone',
    'sender_address',
    'has_custom_contract',
    'custom_contract_terms',
    'application_question',
    'approval_flow',
    'posting_profile',
])]
class Campaign extends Model
{
    public const DEFAULT_AGENCY_FEE_PERCENT = 20.0;

    /** @use HasFactory<CampaignFactory> */
    use HasFactory;

    /**
     * @return array{agency_fee_percent: float, agency_fee: float, creators_budget: float}
     */
    public static function feeSplit(?float $totalBudget, ?float $percent = null): array
    {
        $percent = max(0, min(100, $percent ?? self::DEFAULT_AGENCY_FEE_PERCENT));
        $budget = max(0, (float) $totalBudget);
        $agencyFee = round($budget * $percent / 100, 2);

        return [
            'agency_fee_percent' => round($percent, 2),
            'agency_fee' => $agencyFee,
            'creators_budget' => round($budget - $agencyFee, 2),
        ];
    }

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'start_date' => 'date',
            'end_date' => 'date',
            'delivery_date' => 'date',
            'total_budget' => 'decimal:2',
            'agency_fee' => 'decimal:2',
            'agency_fee_percent' => 'decimal:2',
            'creators_budget' => 'decimal:2',
            'creator_cache' => 'decimal:2',
            'status' => CampaignStatus::class,
            'is_secret' => 'boolean',
            'is_direct_contract' => 'boolean',
            'is_barter' => 'boolean',
            'is_benefit_coupon' => 'boolean',
            'benefit_discount_percent' => 'decimal:2',
            'benefit_commission_percent' => 'decimal:2',
            'limit_by_city' => 'boolean',
            'limit_by_age' => 'boolean',
            'min_age' => 'integer',
            'max_age' => 'integer',
            'max_approved_creators' => 'integer',
            'restrict_to_landing' => 'boolean',
            'min_followers' => 'integer',
            'max_followers' => 'integer',
            'has_custom_contract' => 'boolean',
            'sender_phone' => 'encrypted',
            'sender_address' => 'encrypted:array',
            'approval_flow' => ApprovalFlowType::class,
            'posting_profile' => PostingProfile::class,
        ];
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function level(): BelongsTo
    {
        return $this->belongsTo(CreatorGroup::class, 'creator_group_id');
    }

    public function program(): BelongsTo
    {
        return $this->belongsTo(CreatorProgram::class, 'creator_program_id');
    }

    public function programLevel(): BelongsTo
    {
        return $this->belongsTo(CreatorProgramLevel::class, 'creator_program_level_id');
    }

    public function programLevelCategory(): BelongsTo
    {
        return $this->belongsTo(CreatorProgramLevelCategory::class, 'creator_program_level_category_id');
    }

    public function landingPage(): BelongsTo
    {
        return $this->belongsTo(CompanyLandingPage::class, 'company_landing_page_id');
    }

    public function briefing(): HasOne
    {
        return $this->hasOne(CampaignBriefing::class);
    }

    public function deliverable(): HasOne
    {
        return $this->hasOne(CampaignDeliverable::class);
    }

    public function campaignCreators(): HasMany
    {
        return $this->hasMany(CampaignCreator::class);
    }

    public function creatorCoupons(): HasMany
    {
        return $this->hasMany(CreatorCoupon::class);
    }

    public function creators(): BelongsToMany
    {
        return $this->belongsToMany(Creator::class, 'campaign_creators')
            ->withTimestamps();
    }

    public function creatorGroups(): BelongsToMany
    {
        return $this->belongsToMany(CreatorGroup::class, 'campaign_creator_group')
            ->withTimestamps();
    }

    public function notifications(): HasMany
    {
        return $this->hasMany(Notification::class);
    }

    public function shippingSender(): BelongsTo
    {
        return $this->belongsTo(ShippingSender::class);
    }

    public function isPendingAgency(): bool
    {
        return $this->status === CampaignStatus::PendingAgency;
    }

    public function approvedCreatorsAmount(): float
    {
        if (isset($this->approved_creators_amount)) {
            return round((float) $this->approved_creators_amount, 2);
        }

        if ($this->relationLoaded('campaignCreators')) {
            return round((float) $this->campaignCreators
                ->filter(fn (CampaignCreator $row) => $row->application_status === ApplicationStatus::Approved)
                ->sum(fn (CampaignCreator $row) => (float) $row->amount), 2);
        }

        return round((float) $this->campaignCreators()
            ->where('application_status', ApplicationStatus::Approved)
            ->sum('amount'), 2);
    }

    public function creatorsBudgetLimit(): float
    {
        return round((float) ($this->creators_budget ?? 0), 2);
    }

    public function requiresCustomContract(): bool
    {
        return (bool) $this->has_custom_contract && filled($this->custom_contract_terms);
    }

    public function approvedCreatorsCount(bool $fresh = false): int
    {
        if (! $fresh && array_key_exists('approved_creators_count', $this->attributes)) {
            return (int) $this->attributes['approved_creators_count'];
        }

        return (int) $this->campaignCreators()
            ->where('application_status', ApplicationStatus::Approved)
            ->count();
    }

    public function barterDeliveredCount(): ?int
    {
        if (! array_key_exists('barter_delivered_count', $this->attributes)) {
            return null;
        }

        return (int) $this->attributes['barter_delivered_count'];
    }

    public function approvedCreatorsLimitReached(bool $fresh = false): bool
    {
        $limit = $this->max_approved_creators;
        if ($limit === null || (int) $limit < 1) {
            return false;
        }

        return $this->approvedCreatorsCount($fresh) >= (int) $limit;
    }

    public function isAcceptingApplications(): bool
    {
        if ($this->status === CampaignStatus::Finished || $this->approvedCreatorsLimitReached()) {
            return false;
        }

        if ($this->is_barter) {
            return true;
        }

        $limit = $this->creatorsBudgetLimit();
        if ($limit <= 0) {
            return true;
        }

        return $this->approvedCreatorsAmount() < $limit;
    }

    public function matchesCreatorLocation(?Creator $creator): bool
    {
        if (! $this->limit_by_city) {
            return true;
        }
        if (! $creator) {
            return false;
        }

        $state = Geo::normalizeRegion($this->state);
        if ($state !== '' && Geo::normalizeRegion($creator->state) !== $state) {
            return false;
        }

        $city = mb_strtolower(trim((string) $this->city));
        if ($city !== '' && mb_strtolower(trim((string) $creator->city)) !== $city) {
            return false;
        }

        return $state !== '' || $city !== '';
    }

    public function matchesCreatorAge(?Creator $creator): bool
    {
        if (! $this->limit_by_age) {
            return true;
        }
        if (! $creator?->birth_date) {
            return false;
        }

        $age = $creator->birth_date->age;
        if ($this->min_age !== null && $age < (int) $this->min_age) {
            return false;
        }
        if ($this->max_age !== null && $age > (int) $this->max_age) {
            return false;
        }

        return $this->min_age !== null || $this->max_age !== null;
    }

    public function isVisibleForCreatorAge(?Creator $creator): bool
    {
        if (! $this->limit_by_age || ! $creator?->birth_date) {
            return true;
        }

        return $this->matchesCreatorAge($creator);
    }

    public function ageRequirementLabel(): string
    {
        if ($this->min_age !== null && $this->max_age !== null) {
            return __('auth.age_between', ['min' => $this->min_age, 'max' => $this->max_age]);
        }
        if ($this->min_age !== null) {
            return __('auth.age_from', ['min' => $this->min_age]);
        }
        if ($this->max_age !== null) {
            return __('auth.age_up_to', ['max' => $this->max_age]);
        }

        return __('auth.age_validated');
    }

    public function matchesCreatorOrigin(?Creator $creator): bool
    {
        if ($this->company_landing_page_id) {
            return $creator?->cameFromLanding((int) $this->company_landing_page_id) ?? false;
        }

        if (! $this->restrict_to_landing) {
            return true;
        }
        if (! $creator) {
            return false;
        }

        return $creator->isInCompanyPool((int) $this->company_id);
    }

    public function matchesCreatorGroups(?Creator $creator): bool
    {
        $hasGroups = $this->relationLoaded('creatorGroups')
            ? $this->creatorGroups->isNotEmpty()
            : $this->creatorGroups()->exists();
        if (! $hasGroups) {
            return true;
        }
        if (! $creator) {
            return false;
        }

        $groupIds = $this->relationLoaded('creatorGroups')
            ? $this->creatorGroups->modelKeys()
            : $this->creatorGroups()->pluck('creator_groups.id')->all();

        return $creator->creatorGroups()->whereIn('creator_groups.id', $groupIds)->exists();
    }

    public function matchesCreatorProgramLevel(?Creator $creator): bool
    {
        if (! $this->creator_program_level_id) {
            return true;
        }
        if (! $creator) {
            return false;
        }

        $program = $this->relationLoaded('program')
            ? $this->program
            : $this->program()->first();
        if (! $program || $program->status !== CreatorProgramStatus::Published) {
            return false;
        }

        return CreatorProgramMember::query()
            ->where('creator_program_id', (int) $this->creator_program_id)
            ->where('creator_id', $creator->id)
            ->where('creator_program_level_id', (int) $this->creator_program_level_id)
            ->exists();
    }

    public function matchesCreatorNetwork(?Creator $creator): bool
    {
        if ($this->min_followers === null && $this->max_followers === null) {
            return true;
        }
        if (! $creator) {
            return false;
        }

        $size = NetworkSize::of($creator->metrics);
        if ($this->min_followers !== null && $size < (int) $this->min_followers) {
            return false;
        }
        if ($this->max_followers !== null && $size > (int) $this->max_followers) {
            return false;
        }

        return true;
    }

    public function scopeMatchingCreatorLocation($query, Creator $creator)
    {
        return $query->where(function ($builder) use ($creator) {
            $builder->where('limit_by_city', false)
                ->orWhere(function ($limited) use ($creator) {
                    $state = Geo::normalizeRegion($creator->state);
                    $city = trim((string) $creator->city);
                    $limited->where('limit_by_city', true);
                    if ($state === '' || $city === '') {
                        $limited->whereRaw('0 = 1');

                        return;
                    }
                    $limited->whereRaw('UPPER(state) = ?', [$state])
                        ->whereRaw('LOWER(TRIM(city)) = LOWER(TRIM(?))', [$city]);
                });
        });
    }

    public function scopeMatchingCreatorAge($query, Creator $creator)
    {
        return $query->where(function ($builder) use ($creator) {
            $builder->where('limit_by_age', false);
            if (! $creator->birth_date) {
                $builder->orWhere('limit_by_age', true);

                return;
            }

            $age = $creator->birth_date->age;
            $builder->orWhere(function ($limited) use ($age) {
                $limited->where('limit_by_age', true)
                    ->where(function ($min) use ($age) {
                        $min->whereNull('min_age')->orWhere('min_age', '<=', $age);
                    })
                    ->where(function ($max) use ($age) {
                        $max->whereNull('max_age')->orWhere('max_age', '>=', $age);
                    });
            });
        });
    }

    public function scopeMatchingCreatorOrigin($query, Creator $creator)
    {
        $companyIds = $creator->originCompanyIds();
        $landingIds = $creator->originLandingPageIds();

        return $query->where(function ($builder) use ($companyIds, $landingIds) {
            $builder->where(function ($open) {
                $open->where('restrict_to_landing', false)
                    ->whereNull('company_landing_page_id');
            });

            if ($landingIds !== []) {
                $builder->orWhereIn('company_landing_page_id', $landingIds);
            }

            if ($companyIds === []) {
                return;
            }

            $builder->orWhere(function ($limited) use ($companyIds) {
                $limited->where('restrict_to_landing', true)
                    ->whereNull('company_landing_page_id')
                    ->whereIn('company_id', $companyIds);
            });
        });
    }

    public function scopeMatchingCreatorGroups($query, Creator $creator)
    {
        return $query->where(function ($builder) use ($creator) {
            $builder->whereDoesntHave('creatorGroups')
                ->orWhereHas('creatorGroups', function ($groups) use ($creator) {
                    $groups->whereHas('creators', fn ($members) => $members->where('creators.id', $creator->id));
                });
        });
    }

    public function scopeMatchingCreatorProgramLevel($query, Creator $creator)
    {
        return $query->where(function ($builder) use ($creator) {
            $builder->whereNull('creator_program_level_id')
                ->orWhere(function ($program) use ($creator) {
                    $program->whereHas('program', fn ($row) => $row->where('status', CreatorProgramStatus::Published->value))
                        ->whereExists(function ($members) use ($creator) {
                            $members->selectRaw('1')
                                ->from('creator_program_members')
                                ->whereColumn('creator_program_members.creator_program_id', 'campaigns.creator_program_id')
                                ->whereColumn('creator_program_members.creator_program_level_id', 'campaigns.creator_program_level_id')
                                ->where('creator_program_members.creator_id', $creator->id);
                        });
                });
        });
    }

    public function scopeMatchingCreatorNetwork($query, Creator $creator)
    {
        $size = NetworkSize::of($creator->metrics);

        return $query->where(function ($builder) use ($size) {
            $builder->where(function ($min) use ($size) {
                $min->whereNull('min_followers')->orWhere('min_followers', '<=', $size);
            })->where(function ($max) use ($size) {
                $max->whereNull('max_followers')->orWhere('max_followers', '>=', $size);
            });
        });
    }

    public function scopeForCreatorMarketplace($query, Creator $creator)
    {
        if (! $creator->canAccessAllCountries()) {
            $query->whereHas('company', fn ($builder) => $builder->where('country', $creator->countryCode()));
        }

        return $query->where(function ($builder) use ($creator) {
            $builder->where(function ($eligible) use ($creator) {
                $eligible->matchingCreatorLocation($creator)
                    ->matchingCreatorOrigin($creator)
                    ->matchingCreatorGroups($creator)
                    ->matchingCreatorProgramLevel($creator)
                    ->matchingCreatorNetwork($creator)
                    ->matchingCreatorAge($creator);
            })->orWhereHas('campaignCreators', fn ($q) => $q->where('creator_id', $creator->id));
        });
    }
}
