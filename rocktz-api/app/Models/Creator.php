<?php

namespace App\Models;

use App\Casts\EncryptedDate;
use App\Enums\CreatorStatus;
use App\Enums\Permission;
use App\Enums\UserRole;
use App\Support\Geo;
use App\Support\SocialHandle;
use Database\Factories\CreatorFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Str;

#[Fillable([
    'user_id',
    'full_name',
    'artistic_name',
    'photo_url',
    'document',
    'cpf',
    'whatsapp',
    'city',
    'country',
    'currency',
    'state',
    'birth_date',
    'shipping_address',
    'pix_key',
    'bank_account',
    'bank_details',
    'socials',
    'metrics',
    'categories',
    'pricing',
    'accepts_exchange',
    'accepts_paid_traffic',
    'accepts_exclusivity',
    'bio',
    'work_affinities',
    'internal_notes',
    'status',
    'can_access_all_countries',
    'invited_by_company_id',
    'storefront_enabled',
    'storefront_show_banner',
    'storefront_banner_url',
    'storefront_slug',
])]
class Creator extends Model
{
    /** @use HasFactory<CreatorFactory> */
    use HasFactory;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'document' => 'encrypted',
            'cpf' => 'encrypted',
            'whatsapp' => 'encrypted',
            'birth_date' => EncryptedDate::class,
            'shipping_address' => 'encrypted:array',
            'pix_key' => 'encrypted',
            'bank_account' => 'encrypted:array',
            'bank_details' => 'encrypted',
            'socials' => 'array',
            'metrics' => 'array',
            'categories' => 'array',
            'pricing' => 'array',
            'accepts_exchange' => 'boolean',
            'accepts_paid_traffic' => 'boolean',
            'accepts_exclusivity' => 'boolean',
            'work_affinities' => 'array',
            'status' => CreatorStatus::class,
            'can_access_all_countries' => 'boolean',
            'storefront_enabled' => 'boolean',
            'storefront_show_banner' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Creator $creator): void {
            if (! Geo::isValidCurrency($creator->currency)) {
                $creator->currency = Geo::defaultCurrency($creator->countryCode());
            } else {
                $creator->currency = Geo::normalizeCurrency($creator->currency);
            }
        });
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function invitedByCompany(): BelongsTo
    {
        return $this->belongsTo(Company::class, 'invited_by_company_id');
    }

    public function portfolioVideos(): HasMany
    {
        return $this->hasMany(CreatorPortfolioVideo::class);
    }

    public function contractAcceptances(): HasMany
    {
        return $this->hasMany(CreatorContractAcceptance::class);
    }

    public function latestContractAcceptance(): HasOne
    {
        return $this->hasOne(CreatorContractAcceptance::class)->latestOfMany();
    }

    public function favoritedByCompanies(): BelongsToMany
    {
        return $this->belongsToMany(Company::class, 'company_favorite_creators')
            ->withTimestamps();
    }

    public function creatorGroups(): BelongsToMany
    {
        return $this->belongsToMany(CreatorGroup::class, 'creator_group_members')
            ->using(CreatorGroupMember::class)
            ->withPivot(['evaluation_note', 'evaluated_at', 'evaluated_by'])
            ->withTimestamps();
    }

    public function instagramHandle(): ?string
    {
        $socials = is_array($this->socials) ? $this->socials : [];
        $raw = $socials['instagram'] ?? null;
        $handle = SocialHandle::instagram(is_string($raw) ? $raw : null);

        return $handle !== '' ? $handle : null;
    }

    public function campaignCreators(): HasMany
    {
        return $this->hasMany(CampaignCreator::class);
    }

    public function creatorCoupons(): HasMany
    {
        return $this->hasMany(CreatorCoupon::class);
    }

    public function campaigns(): BelongsToMany
    {
        return $this->belongsToMany(Campaign::class, 'campaign_creators')
            ->withTimestamps();
    }

    public function recurringContractCreators(): HasMany
    {
        return $this->hasMany(RecurringContractCreator::class);
    }

    public function contentPlanningItems(): HasMany
    {
        return $this->hasMany(ContentPlanningItem::class);
    }

    public function notifications(): HasMany
    {
        return $this->hasMany(Notification::class);
    }

    public function landingSignups(): HasMany
    {
        return $this->hasMany(CompanyLandingSignup::class);
    }

    public function storefrontCategories(): HasMany
    {
        return $this->hasMany(CreatorStorefrontCategory::class)->orderBy('sort_order')->orderBy('id');
    }

    public function storefrontItems(): HasMany
    {
        return $this->hasMany(CreatorStorefrontItem::class)->orderBy('sort_order')->orderBy('id');
    }

    public function storefrontEvents(): HasMany
    {
        return $this->hasMany(CreatorStorefrontEvent::class);
    }

    public function scopeInCompanyPool(Builder $query, int $companyId): Builder
    {
        return $query->where(function (Builder $builder) use ($companyId) {
            $builder->where('invited_by_company_id', $companyId)
                ->orWhereHas('landingSignups', fn (Builder $inner) => $inner->where('company_id', $companyId));
        });
    }

    public function scopeAvailableToCompanyContext(Builder $query, int $companyId, bool $includeGlobalCasting = false): Builder
    {
        if (! $includeGlobalCasting) {
            return $query->inCompanyPool($companyId);
        }

        return $query->where(function (Builder $builder) use ($companyId) {
            $builder->where(function (Builder $pool) use ($companyId) {
                $pool->where('invited_by_company_id', $companyId)
                    ->orWhereHas('landingSignups', fn (Builder $inner) => $inner->where('company_id', $companyId));
            })->orWhere(function (Builder $global) {
                $global->whereNull('invited_by_company_id')
                    ->whereDoesntHave('landingSignups');
            });
        });
    }

    public function isInCompanyPool(int $companyId): bool
    {
        if ($this->invited_by_company_id && (int) $this->invited_by_company_id === $companyId) {
            return true;
        }

        if ($this->relationLoaded('landingSignups')) {
            return $this->landingSignups->contains(
                fn (CompanyLandingSignup $signup) => (int) $signup->company_id === $companyId
            );
        }

        return $this->landingSignups()->where('company_id', $companyId)->exists();
    }

    /**
     * @return list<int>
     */
    public function originCompanyIds(): array
    {
        $ids = [];
        if ($this->invited_by_company_id) {
            $ids[] = (int) $this->invited_by_company_id;
        }

        $signups = $this->relationLoaded('landingSignups')
            ? $this->landingSignups
            : $this->landingSignups()->get(['company_id']);
        foreach ($signups as $signup) {
            $ids[] = (int) $signup->company_id;
        }

        return array_values(array_unique(array_filter($ids)));
    }

    /**
     * @return list<int>
     */
    public function originLandingPageIds(): array
    {
        $signups = $this->relationLoaded('landingSignups')
            ? $this->landingSignups
            : $this->landingSignups()->get(['company_landing_page_id']);

        return array_values(array_unique($signups
            ->pluck('company_landing_page_id')
            ->map(fn ($id) => (int) $id)
            ->filter()
            ->all()));
    }

    public function cameFromLanding(int $landingPageId): bool
    {
        if ($this->relationLoaded('landingSignups')) {
            return $this->landingSignups->contains(
                fn (CompanyLandingSignup $signup) => (int) $signup->company_landing_page_id === $landingPageId
            );
        }

        return $this->landingSignups()->where('company_landing_page_id', $landingPageId)->exists();
    }

    public function canBeModeratedBy(?User $user): bool
    {
        return $user
            && $this->status === CreatorStatus::Review
            && $this->moderationAllowedFor($user);
    }

    public function canRestoreRegistration(?User $user): bool
    {
        return $user
            && $this->status === CreatorStatus::Rejected
            && $this->moderationAllowedFor($user);
    }

    private function moderationAllowedFor(User $user): bool
    {
        if ($user->role === UserRole::Admin) {
            return $user->hasPermission(Permission::CreatorsModerate);
        }

        if ($user->role !== UserRole::Company) {
            return false;
        }

        $companyId = (int) $user->actingCompanyId();

        return $companyId > 0 && $this->isInCompanyPool($companyId);
    }

    public function isAccessibleByCompany(int $companyId): bool
    {
        if ($this->isInCompanyPool($companyId)) {
            return true;
        }

        if ($this->campaignCreators()->whereHas('campaign', fn (Builder $query) => $query->where('company_id', $companyId))->exists()) {
            return true;
        }

        return $this->recurringContractCreators()
            ->whereHas('recurringContract', fn (Builder $query) => $query->where('company_id', $companyId))
            ->exists();
    }

    public function age(): ?int
    {
        return $this->birth_date?->age;
    }

    public function hasCompleteShippingAddress(): bool
    {
        $address = is_array($this->shipping_address) ? $this->shipping_address : [];
        foreach (['zip', 'street', 'number', 'neighborhood', 'city'] as $key) {
            if (! filled($address[$key] ?? null)) {
                return false;
            }
        }

        $country = Geo::isValidCountry($address['country'] ?? null)
            ? Geo::normalizeCountry($address['country'])
            : $this->countryCode();

        if (Geo::hasRegions($country) && ! filled($address['state'] ?? null)) {
            return false;
        }

        if ($country === 'BR') {
            $zip = preg_replace('/\D/', '', (string) ($address['zip'] ?? '')) ?? '';
            if (strlen($zip) !== 8) {
                return false;
            }
        }

        return true;
    }

    public function countryCode(): string
    {
        return Geo::isValidCountry($this->country) ? Geo::normalizeCountry($this->country) : Geo::DEFAULT_COUNTRY;
    }

    public function currencyCode(): string
    {
        return Geo::isValidCurrency($this->currency) ? Geo::normalizeCurrency($this->currency) : Geo::defaultCurrency($this->countryCode());
    }

    public function canAccessAllCountries(): bool
    {
        return filter_var($this->can_access_all_countries, FILTER_VALIDATE_BOOLEAN);
    }

    public function canAccessCompanyCountry(?Company $company): bool
    {
        if ($this->canAccessAllCountries()) {
            return true;
        }

        $companyCountry = $company?->countryCode() ?: Geo::DEFAULT_COUNTRY;

        return $this->countryCode() === $companyCountry;
    }

    /**
     * @return list<string>
     */
    public static function storefrontReservedSlugs(): array
    {
        return array_values(array_unique(array_merge(CompanyLandingPage::RESERVED_SLUGS, [
            'c',
            'settings',
            'storefront',
        ])));
    }

    public static function normalizeStorefrontSlug(?string $slug): string
    {
        return Str::slug((string) $slug);
    }

    public static function isReservedStorefrontSlug(string $slug): bool
    {
        return in_array($slug, self::storefrontReservedSlugs(), true);
    }
}
