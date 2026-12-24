<?php

namespace App\Http\Requests\Auth;

use App\Models\Company;
use App\Models\CompanyLandingPage;
use App\Services\CompanyLandingService;
use App\Support\Geo;
use Illuminate\Foundation\Http\FormRequest;

class RegisterCreatorRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $country = Geo::normalizeCountry($this->input('country') ?: Geo::DEFAULT_COUNTRY);
        $this->merge([
            'country' => $country,
            'currency' => Geo::normalizeCurrency($this->input('currency') ?: Geo::defaultCurrency($country)),
            'invite_code' => $this->filled('invite_code')
                ? Company::normalizeInviteCode((string) $this->input('invite_code'))
                : null,
            'landing_slug' => $this->filled('landing_slug')
                ? CompanyLandingPage::normalizeSlug((string) $this->input('landing_slug'))
                : null,
            'program_slug' => $this->filled('program_slug')
                ? \App\Models\CreatorProgram::normalizeSlug((string) $this->input('program_slug'))
                : null,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $country = Geo::normalizeCountry((string) $this->input('country', Geo::DEFAULT_COUNTRY));

        return [
            'full_name' => ['required', 'string', 'max:255'],
            'artistic_name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'whatsapp' => ['required', 'string', 'max:30'],
            'city' => ['required', 'string', 'max:120'],
            'country' => Geo::countryRules(),
            'currency' => Geo::currencyRules(),
            'state' => Geo::regionRules($country),
            'instagram' => ['required', 'string', 'max:255'],
            'category' => ['nullable', 'string', 'max:120'],
            'invite_code' => ['nullable', 'string', 'max:16', function (string $attribute, mixed $value, \Closure $fail) {
                if (! filled($value)) {
                    return;
                }
                if (! Company::findActiveByInviteCode((string) $value)) {
                    $fail(__('auth.invite_code_invalid'));
                }
            }],
            'landing_slug' => ['nullable', 'string', 'max:64', function (string $attribute, mixed $value, \Closure $fail) {
                if (! filled($value)) {
                    return;
                }
                try {
                    app(CompanyLandingService::class)->publishedBySlug((string) $value);
                } catch (\Throwable) {
                    $fail(__('auth.landing_unavailable'));
                }
            }],
            'program_slug' => ['nullable', 'string', 'max:80', function (string $attribute, mixed $value, \Closure $fail) {
                if (! filled($value)) {
                    return;
                }
                $program = \App\Models\CreatorProgram::query()
                    ->where('slug', \App\Models\CreatorProgram::normalizeSlug((string) $value))
                    ->first();
                if (! $program?->isLandingPublished()) {
                    $fail(__('auth.creator_program_landing_unavailable'));
                }
            }],
            'lgpd_accepted' => ['accepted'],
            'locale' => ['nullable', 'string', 'in:pt-BR,en,es'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'lgpd_accepted.accepted' => __('auth.lgpd_required'),
        ];
    }
}
