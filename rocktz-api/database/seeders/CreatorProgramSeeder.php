<?php

namespace Database\Seeders;

use App\Enums\LandingPageStatus;
use App\Enums\LandingSignupStatus;
use App\Enums\UserRole;
use App\Models\Company;
use App\Models\CompanyLandingPage;
use App\Models\CompanyLandingSignup;
use App\Models\CompanyUser;
use App\Models\Creator;
use App\Models\CreatorProgram;
use App\Models\CreatorProgramCriterion;
use App\Models\RecurringContract;
use App\Models\User;
use App\Services\CreatorProgramService;
use App\Support\SensitiveIndex;
use Database\Seeders\Concerns\SeedsDemoAccounts;
use Illuminate\Database\Seeder;

class CreatorProgramSeeder extends Seeder
{
    use SeedsDemoAccounts;

    public function run(): void
    {
        $cricutUser = $this->ensureUser(DemoAccounts::COMPANY_CRICUT, UserRole::Company, 'Cricut');
        $cricut = Company::query()
            ->where('email_hash', SensitiveIndex::normalized(DemoAccounts::COMPANY_CRICUT))
            ->orWhere('cnpj_hash', SensitiveIndex::digits('11.222.333/0001-81'))
            ->first();

        if (! $cricut) {
            $cricut = Company::factory()->active()->create([
                'name' => 'Cricut',
                'cnpj' => '11.222.333/0001-81',
                'segment' => 'varejo',
                'responsible_name' => 'Time Creatorz',
                'whatsapp' => '+55 11 4000-2027',
                'email' => DemoAccounts::COMPANY_CRICUT,
                'city' => 'São Paulo',
                'country' => 'BR',
                'currency' => 'BRL',
                'objective' => 'Programa de criadoras Cricut Creatorz 2027.',
                'logo_url' => 'https://placehold.co/200x200/00A88F/ffffff?text=Cricut',
            ]);
        }

        if (! CompanyUser::query()->where('user_id', $cricutUser->id)->exists()) {
            CompanyUser::factory()->active()->create([
                'user_id' => $cricutUser->id,
                'company_id' => $cricut->id,
            ]);
        }

        $landing = CompanyLandingPage::query()->firstOrCreate(
            ['company_id' => $cricut->id, 'slug' => 'cricut'],
            [
                'display_name' => 'Cricut',
                'logo_url' => $cricut->logo_url,
                'status' => LandingPageStatus::Published,
                'published_at' => now(),
                'primary_color' => '#00A88F',
                'button_color' => '#0F766E',
                'background_color' => '#F3FBFA',
                'socials' => [],
            ],
        );

        $ana = $this->demoCreator(DemoAccounts::CREATOR_ANA);
        CompanyLandingSignup::query()->firstOrCreate(
            [
                'company_landing_page_id' => $landing->id,
                'creator_id' => $ana->id,
            ],
            [
                'company_id' => $cricut->id,
                'status' => LandingSignupStatus::Approved,
                'reviewed_at' => now(),
            ],
        );

        $lia = $this->ensureInvitedCreator($cricut, 'lia.creator@rocketz.test', 'Lia Maker', 'Lia');
        $nina = $this->ensureInvitedCreator($cricut, 'nina.creator@rocketz.test', 'Nina Craft', 'Nina');
        $this->ensureInvitedCreator($cricut, 'maya.creator@rocketz.test', 'Maya Studio', 'Maya');

        $programs = app(CreatorProgramService::class);
        $program = CreatorProgram::query()->where('slug', 'cricut-creatorz-2027')->first();
        if (! $program) {
            $program = $programs->create($cricut, [
                'template' => 'cricut_2027',
                'slug' => 'cricut-creatorz-2027',
                'logo_url' => $cricut->logo_url,
            ]);
            $programs->publish($program->load('company'));
        }
        $program->forceFill(['hashtags' => \App\Support\ProgramHashtags::parse($program->hashtags ?: ['CricutCreatorz2027'])])->save();

        $levels = $program->levels()->orderBy('position')->get();
        $contract = RecurringContract::query()->firstOrCreate(
            ['company_id' => $cricut->id, 'title' => 'Cricut Creatorz Estrelas'],
            [
                'objective' => 'Trabalho recorrente do time Estrelas, com aprovação das entregas.',
                'start_date' => now()->startOfMonth()->toDateString(),
                'end_date' => now()->addYear()->toDateString(),
                'status' => 'active',
                'payment_mode' => 'cash',
                'monthly_fee' => 0,
                'currency' => $cricut->currency ?: 'BRL',
            ],
        );
        $estrelas = $levels->firstWhere('name', 'Estrelas');
        if ($estrelas) {
            $programs->saveLevel($program, [
                'name' => $estrelas->name,
                'delivery_mode' => 'recurring',
                'recurring_contract_id' => $contract->id,
            ], $estrelas);
        }
        foreach (['Inspira' => 0, 'Creator' => 2, 'Expert' => 3] as $name => $quota) {
            $level = $levels->firstWhere('name', $name);
            if ($level) {
                $programs->saveLevel($program, [
                    'name' => $level->name,
                    'delivery_mode' => 'links',
                    'monthly_quota' => $quota,
                    'hashtags' => $level->hashtags ?: ($program->hashtags ?: ['CricutCreatorz2027']),
                ], $level);
            }
        }

        $anaMember = $programs->addMember($program, $ana, $levels->firstWhere('name', 'Estrelas')?->id);
        $liaMember = $programs->addMember($program, $lia, $levels->firstWhere('name', 'Expert')?->id);
        $ninaMember = $programs->addMember($program, $nina, $levels->firstWhere('name', 'Creator')?->id);
        $joined = now()->subMonths(2)->startOfMonth();
        $anaMember->forceFill(['joined_at' => $joined])->save();
        $liaMember->forceFill(['joined_at' => $joined])->save();
        $ninaMember->forceFill(['joined_at' => $joined])->save();

        foreach ([now()->subMonths(2), now()->subMonth(), now()] as $monthDate) {
            $month = $monthDate->format('Y-m');
            $this->seedMetrics($programs, $program, $ana, $this->criteriaForCreator($program, $ana), $month, [
                'sales' => 5,
                'engagement' => 5.2,
                'cpm' => 42,
                'views' => 36000,
            ]);
            $this->seedMetrics($programs, $program, $lia, $this->criteriaForCreator($program, $lia), $month, [
                'sales' => 3,
                'engagement' => 4.1,
                'cpm' => 51,
                'views' => 28000,
            ]);
        }
        $this->seedMetrics($programs, $program, $nina, $this->criteriaForCreator($program, $nina), now()->format('Y-m'), [
            'sales' => 1,
            'engagement' => 3.4,
            'cpm' => 70,
            'views' => 12000,
        ]);
    }

    private function ensureInvitedCreator(Company $company, string $email, string $fullName, string $artistic): Creator
    {
        $user = $this->ensureUser($email, UserRole::Creator, $fullName);
        $creator = Creator::query()->where('user_id', $user->id)->first();
        if ($creator) {
            return $creator;
        }

        return Creator::factory()->active()->create([
            'user_id' => $user->id,
            'full_name' => $fullName,
            'artistic_name' => $artistic,
            'invited_by_company_id' => $company->id,
            'photo_url' => 'https://i.pravatar.cc/400?u='.$email,
        ]);
    }

    /**
     * @return \Illuminate\Support\Collection<string, CreatorProgramCriterion>
     */
    private function criteriaForCreator(CreatorProgram $program, Creator $creator)
    {
        $levelId = $program->members()->where('creator_id', $creator->id)->value('creator_program_level_id');

        return $program->criteria()
            ->when($levelId, fn ($query) => $query->where('creator_program_level_id', $levelId))
            ->get()
            ->keyBy('key');
    }

    /**
     * @param  \Illuminate\Support\Collection<string, CreatorProgramCriterion>  $criteria
     * @param  array<string, float|int>  $values
     */
    private function seedMetrics(
        CreatorProgramService $programs,
        CreatorProgram $program,
        Creator $creator,
        $criteria,
        string $month,
        array $values,
    ): void {
        $entries = [];
        foreach ($values as $key => $value) {
            $criterion = $criteria->get($key);
            if (! $criterion) {
                continue;
            }
            $entries[] = [
                'criterion_id' => $criterion->id,
                'month' => $month,
                'value' => $value,
            ];
        }
        if ($entries !== []) {
            $programs->saveMetrics($program, $creator, $entries);
        }
    }
}
