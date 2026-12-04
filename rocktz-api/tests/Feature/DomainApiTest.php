<?php

namespace Tests\Feature;

use App\Enums\CampaignStatus;
use App\Enums\ContentPlanningStatus;
use App\Enums\CreatorStatus;
use App\Enums\DeliveryStatus;
use App\Enums\LandingSignupStatus;
use App\Enums\NotificationTargetRole;
use App\Enums\NotificationType;
use App\Enums\Permission;
use App\Models\Campaign;
use App\Models\CampaignCreator;
use App\Models\CampaignDemand;
use App\Models\Company;
use App\Models\CompanyLandingPage;
use App\Models\CompanyLandingSignup;
use App\Models\CompanyUser;
use App\Models\ContentPlanningItem;
use App\Models\Creator;
use App\Models\Notification;
use App\Models\RecurringContract;
use App\Models\RecurringContractCreator;
use App\Models\User;
use App\Services\PermissionService;
use Database\Seeders\DemoAccounts;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class DomainApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_load_dashboard_and_lists(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->first();
        $token = $admin->createToken('auth')->plainTextToken;

        $this->withToken($token)->getJson('/api/dashboard')->assertOk()
            ->assertJsonPath('total_creators', 4);

        $this->withToken($token)->getJson('/api/creators')->assertOk()
            ->assertJsonCount(4, 'data');

        $this->withToken($token)->getJson('/api/companies')->assertOk()
            ->assertJsonCount(2, 'data');

        $this->withToken($token)->getJson('/api/campaigns')->assertOk();
        $this->withToken($token)->getJson('/api/campaigns/available')->assertOk();
        $this->withToken($token)->getJson('/api/notifications')->assertOk();
        $this->withToken($token)->getJson('/api/recurring-contracts')->assertOk();
        $this->withToken($token)->getJson('/api/admin-users')->assertOk();
        $this->withToken($token)->getJson('/api/nav')->assertOk()
            ->assertJsonStructure(['unread', 'pending_applications', 'has_recurring'])
            ->assertJsonPath('has_recurring', true);
    }

    public function test_nav_has_recurring_follows_the_signed_in_user(): void
    {
        $this->seed();

        $ana = User::query()->where('email', DemoAccounts::CREATOR_ANA)->firstOrFail();
        $bruno = User::query()->where('email', DemoAccounts::CREATOR_BRUNO)->firstOrFail();
        $aurora = User::query()->where('email', DemoAccounts::COMPANY_AURORA)->firstOrFail();
        $lumen = User::query()->where('email', DemoAccounts::COMPANY_LUMEN)->firstOrFail();

        $this->actingAs($ana, 'sanctum')->getJson('/api/nav')->assertOk()
            ->assertJsonPath('has_recurring', true);

        $this->actingAs($bruno, 'sanctum')->getJson('/api/nav')->assertOk()
            ->assertJsonPath('has_recurring', false);

        $this->actingAs($aurora, 'sanctum')->getJson('/api/nav')->assertOk()
            ->assertJsonPath('has_recurring', true);

        $this->actingAs($lumen, 'sanctum')->getJson('/api/nav')->assertOk()
            ->assertJsonPath('has_recurring', false);
    }

    public function test_admin_dashboard_includes_campaign_and_recurring_stats(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->first();
        $token = $admin->createToken('auth')->plainTextToken;

        $response = $this->withToken($token)->getJson('/api/dashboard')->assertOk()
            ->assertJsonStructure([
                'running_campaigns',
                'running_recurring',
                'total_companies',
                'managed_content',
                'recurring_monthly_value',
                'total_managed_value',
                'pending_agency_campaigns',
                'pending_agency_recurring',
                'campaigns_preview' => [['id', 'name', 'company_name', 'status', 'total_budget']],
                'recurring_preview' => [['id', 'title', 'company_name', 'status', 'monthly_fee']],
                'deliveries' => [['id', 'source', 'campaign_name']],
            ])
            ->assertJsonPath('running_recurring', 1)
            ->assertJsonPath('total_companies', 2);

        $this->assertGreaterThanOrEqual(3, (int) $response->json('managed_content'));

        $this->assertEqualsWithDelta(4500, (float) $response->json('recurring_monthly_value'), 0.01);
    }

    public function test_admin_dashboard_groups_content_deliveries_by_month(): void
    {
        $admin = User::factory()->admin()->create();
        $company = Company::factory()->active()->create();
        $creator = Creator::factory()->active()->create();
        $campaign = Campaign::factory()->production()->create([
            'company_id' => $company->id,
            'start_date' => now()->startOfMonth()->toDateString(),
            'total_budget' => 1000,
        ]);

        $currentCreator = CampaignCreator::factory()->approved()->create([
            'campaign_id' => $campaign->id,
            'creator_id' => $creator->id,
            'delivery_date' => now()->endOfMonth()->toDateString(),
        ]);
        CampaignDemand::query()->create([
            'campaign_creator_id' => $currentCreator->id,
            'content_type' => 'reels',
            'position' => 1,
            'delivery_status' => DeliveryStatus::Published,
        ]);
        CampaignDemand::query()->create([
            'campaign_creator_id' => $currentCreator->id,
            'content_type' => 'stories',
            'position' => 1,
            'delivery_status' => DeliveryStatus::Pending,
        ]);

        $overdueCreator = CampaignCreator::factory()->approved()->create([
            'campaign_id' => $campaign->id,
            'creator_id' => Creator::factory()->active(),
            'delivery_date' => now()->subMonth()->startOfMonth()->addDays(4)->toDateString(),
        ]);
        CampaignDemand::query()->create([
            'campaign_creator_id' => $overdueCreator->id,
            'content_type' => 'reels',
            'position' => 1,
            'delivery_status' => DeliveryStatus::Revision,
        ]);

        $pending = CampaignCreator::factory()->pendingApplication()->create([
            'campaign_id' => $campaign->id,
            'creator_id' => Creator::factory()->active(),
            'delivery_date' => now()->endOfMonth()->toDateString(),
        ]);
        CampaignDemand::query()->create([
            'campaign_creator_id' => $pending->id,
            'content_type' => 'reels',
            'position' => 1,
            'delivery_status' => DeliveryStatus::Published,
        ]);

        CampaignCreator::factory()->approved()->create([
            'campaign_id' => $campaign->id,
            'creator_id' => Creator::factory()->active(),
            'delivery_date' => now()->endOfMonth()->toDateString(),
            'delivery_status' => DeliveryStatus::Sent,
        ]);

        $contract = RecurringContract::factory()->active()->create([
            'company_id' => $company->id,
            'start_date' => now()->subMonths(2)->startOfMonth()->toDateString(),
            'end_date' => now()->addMonth()->toDateString(),
            'monthly_fee' => 0,
        ]);
        $previousMonth = now()->subMonth()->format('Y-m');
        ContentPlanningItem::factory()->published()->create([
            'recurring_contract_id' => $contract->id,
            'company_id' => $company->id,
            'creator_id' => $creator->id,
            'month' => $previousMonth,
            'planned_date' => now()->subMonth()->startOfMonth()->addDays(6)->toDateString(),
        ]);
        ContentPlanningItem::factory()->planned()->create([
            'recurring_contract_id' => $contract->id,
            'company_id' => $company->id,
            'creator_id' => $creator->id,
            'month' => $previousMonth,
            'planned_date' => now()->subMonth()->startOfMonth()->addDays(12)->toDateString(),
        ]);
        ContentPlanningItem::factory()->create([
            'recurring_contract_id' => $contract->id,
            'company_id' => $company->id,
            'creator_id' => $creator->id,
            'month' => now()->format('Y-m'),
            'planned_date' => now()->toDateString(),
            'status' => ContentPlanningStatus::Rejected,
        ]);

        $response = $this->actingAs($admin, 'sanctum')->getJson('/api/dashboard')->assertOk()
            ->assertJsonStructure([
                'content_deliveries' => [[
                    'month',
                    'name',
                    'current',
                    'published',
                    'in_progress',
                    'overdue',
                    'campaign_published',
                    'campaign_in_progress',
                    'campaign_overdue',
                    'recurring_published',
                    'recurring_in_progress',
                    'recurring_overdue',
                    'budget',
                ]],
            ]);

        $series = collect($response->json('content_deliveries'));
        $current = $series->firstWhere('current', true);
        $previous = $series->firstWhere('month', $previousMonth);

        $this->assertNotNull($current);
        $this->assertSame(1, $current['campaign_published']);
        $this->assertSame(2, $current['campaign_in_progress']);
        $this->assertSame(0, $current['campaign_overdue']);
        $this->assertSame(0, $current['recurring_published']);
        $this->assertEqualsWithDelta(1000, (float) $current['budget'], 0.01);

        $this->assertNotNull($previous);
        $this->assertSame(1, $previous['campaign_overdue']);
        $this->assertSame(1, $previous['recurring_published']);
        $this->assertSame(1, $previous['recurring_overdue']);
        $this->assertSame(0, $previous['recurring_in_progress']);

        $backlog = collect($response->json('open_backlog.items'));
        $this->assertSame(2, $response->json('open_backlog.count'));
        $this->assertTrue($backlog->contains(fn ($item) => $item['source'] === 'campaign' && $item['month'] === $previousMonth));
        $this->assertTrue($backlog->contains(fn ($item) => $item['source'] === 'recurring' && $item['month'] === $previousMonth));
    }

    public function test_creator_dashboard_includes_audience_activity_and_fees(): void
    {
        $this->seed();

        $creator = User::query()->where('email', DemoAccounts::CREATOR_ANA)->first();
        $token = $creator->createToken('auth')->plainTextToken;

        $this->withToken($token)->getJson('/api/dashboard')->assertOk()
            ->assertJsonPath('audience.0.network', 'instagram')
            ->assertJsonPath('audience.0.followers', 82000)
            ->assertJsonPath('audience.1.network', 'tiktok')
            ->assertJsonPath('audience.1.followers', 145000)
            ->assertJsonStructure([
                'campaigns',
                'approved_campaigns',
                'pending_applications',
                'status',
                'audience' => [['network', 'followers', 'views', 'engagement']],
                'fees' => ['paid', 'pending'],
                'activity' => [['name', 'value']],
            ]);
    }

    public function test_list_endpoints_omit_heavy_relations_until_requested(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->first();
        $token = $admin->createToken('auth')->plainTextToken;

        $creator = $this->withToken($token)->getJson('/api/creators')->assertOk()->json('data.0');
        $this->assertIsArray($creator);
        $this->assertArrayNotHasKey('portfolio', $creator);

        $campaign = $this->withToken($token)->getJson('/api/campaigns')->assertOk()->json('data.0');
        if (is_array($campaign)) {
            $application = $campaign['applications'][0] ?? null;
            if (is_array($application)) {
                $this->assertArrayNotHasKey('content', $application);
            }
        }

        $withContent = $this->withToken($token)->getJson('/api/campaigns?include=content')->assertOk()->json('data.0');
        if (is_array($withContent)) {
            $application = $withContent['applications'][0] ?? null;
            if (is_array($application)) {
                $this->assertArrayHasKey('content', $application);
                $this->assertArrayHasKey('creator', $application);
                $this->assertNotSame('', (string) ($application['creator']['artistic_name'] ?? ''));
            }
        }

        $contract = $this->withToken($token)->getJson('/api/recurring-contracts')->assertOk()->json('data.0');
        if (is_array($contract)) {
            $this->assertArrayNotHasKey('items', $contract);
        }

        $withItems = $this->withToken($token)->getJson('/api/recurring-contracts?include=items')->assertOk()->json('data.0');
        if (is_array($withItems)) {
            $this->assertArrayHasKey('items', $withItems);
        }
    }

    public function test_admin_can_approve_creator(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->first();
        $token = $admin->createToken('auth')->plainTextToken;
        $bruno = Creator::query()->where('status', CreatorStatus::Review)->first();

        $this->withToken($token)
            ->postJson("/api/creators/{$bruno->id}/approve")
            ->assertOk()
            ->assertJsonPath('data.status', 'active');
    }

    public function test_creator_cannot_list_all_creators(): void
    {
        $this->seed();

        $creator = User::query()->where('email', 'ana.creator@rocketz.test')->first();
        $token = $creator->createToken('auth')->plainTextToken;

        $this->withToken($token)->getJson('/api/creators')->assertOk()
            ->assertJsonCount(1, 'data');
    }

    public function test_company_lists_only_landing_and_invited_creators_and_can_filter_by_country(): void
    {
        $this->seed();

        $companyUser = User::query()->where('email', 'empresa@rocketz.test')->firstOrFail();
        $company = $companyUser->company;
        $token = $companyUser->createToken('auth')->plainTextToken;

        $this->withToken($token)->getJson('/api/creators')->assertOk()
            ->assertJsonMissing(['artistic_name' => 'Ana UGC']);

        $page = CompanyLandingPage::factory()->published()->create([
            'company_id' => $company->id,
            'slug' => 'aurora-landing',
            'display_name' => $company->name,
        ]);

        $brLanding = Creator::factory()->active()->create([
            'country' => 'BR',
            'state' => 'SP',
            'artistic_name' => 'Landing BR',
        ]);
        $usLanding = Creator::factory()->active()->create([
            'country' => 'US',
            'state' => 'CA',
            'artistic_name' => 'Landing US',
        ]);
        Creator::factory()->active()->create([
            'country' => 'US',
            'state' => 'CA',
            'artistic_name' => 'Maya Cast',
        ]);

        foreach ([$brLanding, $usLanding] as $creator) {
            CompanyLandingSignup::query()->create([
                'company_id' => $company->id,
                'company_landing_page_id' => $page->id,
                'creator_id' => $creator->id,
                'status' => LandingSignupStatus::Approved,
            ]);
        }

        $this->withToken($token)->getJson('/api/creators')->assertOk()
            ->assertJsonFragment(['artistic_name' => 'Landing BR'])
            ->assertJsonFragment(['artistic_name' => 'Landing US'])
            ->assertJsonMissing(['artistic_name' => 'Maya Cast'])
            ->assertJsonMissing(['artistic_name' => 'Ana UGC']);

        $this->withToken($token)->getJson('/api/creators?country=US')->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.country', 'US')
            ->assertJsonPath('data.0.artistic_name', 'Landing US');

        $this->withToken($token)->getJson('/api/creators?country=US&state=CA')->assertOk()
            ->assertJsonCount(1, 'data');

        $this->withToken($token)->getJson('/api/creators?country=US&state=NY')->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_company_sees_creators_without_personal_or_contact_data(): void
    {
        $this->seed();

        $company = User::query()->where('email', 'empresa@rocketz.test')->firstOrFail();
        $token = $company->createToken('auth')->plainTextToken;
        $ana = Creator::query()
            ->whereHas('user', fn ($query) => $query->where('email', 'ana.creator@rocketz.test'))
            ->firstOrFail();

        $this->withToken($token)
            ->getJson("/api/creators/{$ana->id}")
            ->assertOk()
            ->assertJsonPath('data.artistic_name', 'Ana UGC')
            ->assertJsonPath('data.socials.instagram', '@ana.ugc')
            ->assertJsonPath('data.city', 'São Paulo')
            ->assertJsonMissingPath('data.email')
            ->assertJsonMissingPath('data.whatsapp')
            ->assertJsonMissingPath('data.cpf')
            ->assertJsonMissingPath('data.document')
            ->assertJsonMissingPath('data.pix_key')
            ->assertJsonMissingPath('data.bank_details')
            ->assertJsonMissingPath('data.full_name')
            ->assertJsonMissingPath('data.birth_date')
            ->assertJsonMissingPath('data.shipping_address')
            ->assertJsonMissingPath('data.contract_acceptance');

        $this->withToken($token)
            ->getJson('/api/creators')
            ->assertOk()
            ->assertJsonMissing(['artistic_name' => 'Ana UGC']);

        $invited = Creator::factory()->review()->create([
            'invited_by_company_id' => $company->companyUser?->company_id,
            'artistic_name' => 'Convite Privado',
            'full_name' => 'Nome Completo Oculto',
            'whatsapp' => '11988887777',
        ]);

        $this->withToken($token)
            ->getJson('/api/creators')
            ->assertOk()
            ->assertJsonFragment(['artistic_name' => 'Convite Privado'])
            ->assertJsonMissingPath('data.0.email')
            ->assertJsonMissingPath('data.0.whatsapp')
            ->assertJsonMissingPath('data.0.full_name');

        $this->withToken($token)
            ->getJson("/api/creators/{$invited->id}")
            ->assertOk()
            ->assertJsonMissingPath('data.full_name')
            ->assertJsonMissingPath('data.whatsapp')
            ->assertJsonPath('data.artistic_name', 'Convite Privado')
            ->assertJsonStructure(['data' => ['bio', 'socials', 'metrics', 'pricing', 'categories']]);

        $this->withToken($token)
            ->patchJson("/api/creators/{$ana->id}", ['whatsapp' => '11988887777'])
            ->assertForbidden();

        $row = CampaignCreator::query()
            ->where('creator_id', $ana->id)
            ->whereHas('campaign', fn ($query) => $query->where('company_id', $company->companyUser?->company_id))
            ->firstOrFail();
        $application = collect($this->withToken($token)
            ->getJson("/api/campaigns/{$row->campaign_id}")
            ->assertOk()
            ->json('data.applications'))
            ->firstWhere('creator_id', $ana->id);

        $this->assertNotNull($application);
        $this->assertSame('Ana UGC', $application['creator']['artistic_name']);
        $this->assertSame('@ana.ugc', $application['creator']['socials']['instagram'] ?? null);
        $this->assertArrayNotHasKey('whatsapp', $application['creator']);
        $this->assertArrayNotHasKey('full_name', $application['creator']);
    }

    public function test_admin_still_sees_creator_personal_and_contact_data(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $ana = Creator::query()
            ->whereHas('user', fn ($query) => $query->where('email', 'ana.creator@rocketz.test'))
            ->firstOrFail();

        $this->withToken($admin->createToken('auth')->plainTextToken)
            ->getJson("/api/creators/{$ana->id}")
            ->assertOk()
            ->assertJsonPath('data.email', 'ana.creator@rocketz.test')
            ->assertJsonPath('data.full_name', 'Ana Beatriz Oliveira')
            ->assertJsonPath('data.whatsapp', '+55 11 98888-1001')
            ->assertJsonPath('data.cpf', '123.456.789-00');
    }

    public function test_creator_can_see_own_personal_data(): void
    {
        $this->seed();

        $creator = User::query()->where('email', 'ana.creator@rocketz.test')->firstOrFail();

        $this->withToken($creator->createToken('auth')->plainTextToken)
            ->getJson("/api/creators/{$creator->creator->id}")
            ->assertOk()
            ->assertJsonPath('data.email', 'ana.creator@rocketz.test')
            ->assertJsonPath('data.full_name', 'Ana Beatriz Oliveira')
            ->assertJsonPath('data.whatsapp', '+55 11 98888-1001');
    }

    public function test_company_can_approve_invited_creator_and_cannot_approve_others(): void
    {
        $this->seed();

        $companyUser = User::query()->where('email', 'empresa@rocketz.test')->firstOrFail();
        $companyId = $companyUser->companyUser?->company_id;
        $token = $companyUser->createToken('auth')->plainTextToken;

        $invited = Creator::factory()->review()->create([
            'invited_by_company_id' => $companyId,
            'artistic_name' => 'Convite Aurora',
        ]);
        $other = Creator::query()->where('status', CreatorStatus::Review)->whereNull('invited_by_company_id')->firstOrFail();

        $this->withToken($token)->getJson('/api/creators')->assertOk()
            ->assertJsonFragment(['artistic_name' => 'Convite Aurora']);

        $this->withToken($token)
            ->postJson("/api/creators/{$other->id}/approve")
            ->assertForbidden();

        $this->withToken($token)
            ->postJson("/api/creators/{$invited->id}/approve")
            ->assertOk()
            ->assertJsonPath('data.status', 'active');
    }

    public function test_company_can_rotate_creator_invite_code(): void
    {
        $this->seed();

        $companyUser = User::query()->where('email', 'empresa@rocketz.test')->firstOrFail();
        $company = $companyUser->company;
        $token = $companyUser->createToken('auth')->plainTextToken;
        $previous = $company->creator_invite_code;

        $this->withToken($token)
            ->postJson("/api/companies/{$company->id}/invite-code")
            ->assertOk()
            ->assertJsonPath('data.id', $company->id);

        $this->assertNotSame($previous, $company->fresh()->creator_invite_code);
        $this->assertNotEmpty($company->fresh()->creator_invite_code);
    }

    public function test_company_can_create_campaign_without_sending_company_id(): void
    {
        $this->seed();

        $company = User::query()->where('email', 'empresa@rocketz.test')->first();
        $token = $company->createToken('auth')->plainTextToken;

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $adminToken = $admin->createToken('auth')->plainTextToken;
        $this->app['auth']->forgetGuards();
        $before = $this->withToken($adminToken)->getJson('/api/nav')->json('pending_agency');

        $this->app['auth']->forgetGuards();
        $this->withToken($token)
            ->postJson('/api/campaigns', ['name' => 'Campanha Aurora', 'is_barter' => true])
            ->assertCreated()
            ->assertJsonPath('data.name', 'Campanha Aurora')
            ->assertJsonPath('data.status', 'pending_agency');

        $this->app['auth']->forgetGuards();
        $this->withToken($adminToken)
            ->getJson('/api/nav')
            ->assertOk()
            ->assertJsonPath('pending_agency', $before + 1);
    }

    public function test_privileged_company_user_creates_campaign_without_agency_approval(): void
    {
        $this->seed();

        $company = User::query()->where('email', 'empresa@rocketz.test')->firstOrFail();
        $company->companyUser()->update(['can_publish_without_approval' => true]);
        $token = $company->createToken('auth')->plainTextToken;

        $this->withToken($token)
            ->postJson('/api/campaigns', ['name' => 'Campanha Direta', 'is_barter' => true])
            ->assertCreated()
            ->assertJsonPath('data.status', 'briefing');
    }

    public function test_privileged_company_user_can_delete_own_campaign_and_recurring_any_time(): void
    {
        $this->seed();

        $company = User::query()->where('email', 'empresa@rocketz.test')->firstOrFail();
        $companyId = (int) $company->actingCompanyId();
        $token = $company->createToken('auth')->plainTextToken;
        $campaign = Campaign::factory()->published()->create(['company_id' => $companyId]);
        $contract = RecurringContract::factory()->create(['company_id' => $companyId]);
        $foreignCampaign = Campaign::factory()->finished()->create();
        $foreignContract = RecurringContract::factory()->create();

        $this->withToken($token)->deleteJson("/api/campaigns/{$campaign->id}")->assertForbidden();
        $this->withToken($token)->deleteJson("/api/recurring-contracts/{$contract->id}")->assertForbidden();

        $company->companyUser()->update(['can_publish_without_approval' => true]);

        $this->withToken($token)
            ->deleteJson("/api/campaigns/{$foreignCampaign->id}")
            ->assertForbidden();
        $this->withToken($token)
            ->deleteJson("/api/recurring-contracts/{$foreignContract->id}")
            ->assertForbidden();

        $this->withToken($token)
            ->deleteJson("/api/campaigns/{$campaign->id}")
            ->assertOk();
        $this->withToken($token)
            ->deleteJson("/api/recurring-contracts/{$contract->id}")
            ->assertOk();

        $this->assertDatabaseMissing('campaigns', ['id' => $campaign->id]);
        $this->assertDatabaseMissing('recurring_contracts', ['id' => $contract->id]);
        $this->assertDatabaseHas('campaigns', ['id' => $foreignCampaign->id]);
        $this->assertDatabaseHas('recurring_contracts', ['id' => $foreignContract->id]);
    }

    public function test_company_cannot_self_approve_pending_campaign(): void
    {
        $this->seed();

        $company = User::query()->where('email', 'empresa@rocketz.test')->firstOrFail();
        $token = $company->createToken('auth')->plainTextToken;

        $id = $this->withToken($token)
            ->postJson('/api/campaigns', ['name' => 'Campanha Fila', 'is_barter' => true])
            ->assertCreated()
            ->json('data.id');

        $this->withToken($token)
            ->patchJson("/api/campaigns/{$id}", ['status' => 'briefing'])
            ->assertOk()
            ->assertJsonPath('data.status', 'pending_agency');
    }

    public function test_admin_approves_pending_campaign_and_creator_cannot_see_it_before(): void
    {
        $this->seed();

        $company = User::query()->where('email', 'empresa@rocketz.test')->firstOrFail();
        $companyToken = $company->createToken('auth')->plainTextToken;
        $id = $this->withToken($companyToken)
            ->postJson('/api/campaigns', ['name' => 'Campanha Revisão', 'is_barter' => true, 'is_secret' => false])
            ->assertCreated()
            ->json('data.id');

        $creator = User::query()->where('email', 'ana.creator@rocketz.test')->firstOrFail();
        $creatorToken = $creator->createToken('auth')->plainTextToken;
        $available = $this->withToken($creatorToken)->getJson('/api/campaigns/available')->assertOk()->json('data');
        $this->assertFalse(collect($available)->contains(fn ($row) => (int) $row['id'] === (int) $id));

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $this->withoutToken()->actingAs($admin, 'sanctum')
            ->postJson("/api/campaigns/{$id}/approve-agency")
            ->assertOk()
            ->assertJsonPath('data.status', 'briefing');

        $availableAfter = $this->withToken($creatorToken)->getJson('/api/campaigns/available')->assertOk()->json('data');
        $this->assertTrue(collect($availableAfter)->contains(fn ($row) => (int) $row['id'] === (int) $id));
    }

    public function test_admin_can_set_agency_fee_percent_when_approving_campaign(): void
    {
        $this->seed();

        $company = User::query()->where('email', 'empresa@rocketz.test')->firstOrFail();
        $companyToken = $company->createToken('auth')->plainTextToken;
        $id = $this->withToken($companyToken)
            ->postJson('/api/campaigns', [
                'name' => 'Campanha com Fee',
                'total_budget' => 10000,
                'creator_cache' => 800,
                'agency_fee_percent' => 50,
            ])
            ->assertCreated()
            ->assertJsonPath('data.agency_fee_percent', 20)
            ->assertJsonPath('data.agency_fee', 2000)
            ->json('data.id');

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $this->withoutToken()->actingAs($admin, 'sanctum')
            ->postJson("/api/campaigns/{$id}/approve-agency", ['agency_fee_percent' => 15])
            ->assertOk()
            ->assertJsonPath('data.status', 'briefing')
            ->assertJsonPath('data.agency_fee_percent', 15)
            ->assertJsonPath('data.agency_fee', 1500)
            ->assertJsonPath('data.creators_budget', 8500);
    }

    public function test_admin_can_update_agency_fee_percent_after_campaign_is_online(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $token = $admin->createToken('auth')->plainTextToken;
        $campaign = Campaign::factory()->published()->create([
            'total_budget' => 10000,
            ...Campaign::feeSplit(10000, 20),
        ]);

        $this->withToken($token)
            ->patchJson("/api/campaigns/{$campaign->id}", ['agency_fee_percent' => 25])
            ->assertOk()
            ->assertJsonPath('data.status', 'published')
            ->assertJsonPath('data.agency_fee_percent', 25)
            ->assertJsonPath('data.agency_fee', 2500)
            ->assertJsonPath('data.creators_budget', 7500);
    }

    public function test_company_creates_recurring_pending_until_agency_or_privilege(): void
    {
        $this->seed();

        $company = User::query()->where('email', 'empresa@rocketz.test')->firstOrFail();
        $token = $company->createToken('auth')->plainTextToken;

        $id = $this->withToken($token)
            ->postJson('/api/recurring-contracts', ['title' => 'Contrato Fila', 'start_date' => now()->toDateString()])
            ->assertCreated()
            ->assertJsonPath('data.status', 'pending_agency')
            ->json('data.id');

        $this->withToken($token)
            ->patchJson("/api/recurring-contracts/{$id}", ['status' => 'active'])
            ->assertOk()
            ->assertJsonPath('data.status', 'pending_agency');

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $this->withoutToken()->actingAs($admin, 'sanctum')
            ->postJson("/api/recurring-contracts/{$id}/approve-agency")
            ->assertOk()
            ->assertJsonPath('data.status', 'active');

        $company->companyUser()->update(['can_publish_without_approval' => true]);
        $company->unsetRelation('companyUser');
        $this->actingAs($company->fresh(['companyUser']), 'sanctum')
            ->postJson('/api/recurring-contracts', ['title' => 'Contrato Direto', 'start_date' => now()->toDateString()])
            ->assertCreated()
            ->assertJsonPath('data.status', 'active');
    }

    public function test_creator_sees_company_recurring_work_after_agency_release(): void
    {
        $this->seed();

        $company = User::query()->where('email', 'empresa@rocketz.test')->firstOrFail();
        $companyId = (int) $company->actingCompanyId();
        $creator = Creator::factory()->active()->create([
            'invited_by_company_id' => $companyId,
        ]);
        $companyToken = $company->createToken('auth')->plainTextToken;
        $creatorToken = $creator->user->createToken('auth')->plainTextToken;

        $contractId = $this->withToken($companyToken)
            ->postJson('/api/recurring-contracts', [
                'title' => 'Recorrente da empresa',
                'start_date' => now()->toDateString(),
            ])
            ->assertCreated()
            ->assertJsonPath('data.status', 'pending_agency')
            ->json('data.id');

        $this->withToken($companyToken)
            ->postJson("/api/recurring-contracts/{$contractId}/items", [
                'creator_id' => $creator->id,
                'month' => now()->format('Y-m'),
                'content_type' => 'reel',
                'title' => 'Reels da marca',
                'briefing' => 'Mostrar o produto.',
                'planned_date' => now()->toDateString(),
            ])
            ->assertCreated();

        $this->assertDatabaseHas('recurring_contract_creators', [
            'recurring_contract_id' => $contractId,
            'creator_id' => $creator->id,
        ]);

        $this->app['auth']->forgetGuards();
        $hidden = $this->withToken($creatorToken)
            ->getJson('/api/recurring-contracts?include=items')
            ->assertOk()
            ->json('data');
        $this->assertFalse(collect($hidden)->contains(fn ($row) => (int) $row['id'] === (int) $contractId));

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $this->app['auth']->forgetGuards();
        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/recurring-contracts/{$contractId}/approve-agency")
            ->assertOk()
            ->assertJsonPath('data.status', 'active');

        $this->app['auth']->forgetGuards();
        $visible = $this->withToken($creatorToken)
            ->getJson('/api/recurring-contracts?include=items')
            ->assertOk()
            ->json('data');
        $row = collect($visible)->firstWhere('id', $contractId);
        $this->assertNotNull($row);
        $this->assertSame($creator->id, $row['creators'][0]['creator_id']);
        $this->assertTrue(collect($row['items'])->contains(fn ($item) => $item['title'] === 'Reels da marca'));

        $this->withToken($creatorToken)
            ->getJson("/api/recurring-contracts/{$contractId}")
            ->assertOk()
            ->assertJsonPath('data.title', 'Recorrente da empresa');

        $legacy = RecurringContract::factory()->active()->create([
            'company_id' => $companyId,
            'title' => 'Pauta sem alocação',
        ]);
        ContentPlanningItem::factory()->planned()->create([
            'recurring_contract_id' => $legacy->id,
            'company_id' => $companyId,
            'creator_id' => $creator->id,
            'title' => 'Reels sem vínculo',
            'month' => now()->format('Y-m'),
        ]);

        $this->app['auth']->forgetGuards();
        $withLegacy = $this->withToken($creatorToken)
            ->getJson('/api/recurring-contracts?include=items')
            ->assertOk()
            ->json('data');
        $legacyRow = collect($withLegacy)->firstWhere('id', $legacy->id);
        $this->assertNotNull($legacyRow);
        $this->assertTrue(collect($legacyRow['items'])->contains(fn ($item) => $item['title'] === 'Reels sem vínculo'));
    }

    public function test_direct_publish_company_demand_is_visible_to_creator(): void
    {
        $this->seed();

        $company = User::query()->where('email', 'empresa@rocketz.test')->firstOrFail();
        $company->companyUser()->update(['can_publish_without_approval' => false]);
        $company->permissionGrants()->create([
            'permission' => Permission::CampaignsPublishWithoutApproval->value,
        ]);
        $company->unsetRelation('companyUser');
        $company->unsetRelation('permissionGrants');

        $companyId = (int) $company->actingCompanyId();
        $creator = Creator::factory()->active()->create([
            'invited_by_company_id' => $companyId,
        ]);
        $companyToken = $company->fresh()->createToken('auth')->plainTextToken;
        $creatorToken = $creator->user->createToken('auth')->plainTextToken;

        $activeId = $this->withToken($companyToken)
            ->postJson('/api/recurring-contracts', [
                'title' => 'Recorrente direto',
                'start_date' => now()->toDateString(),
            ])
            ->assertCreated()
            ->assertJsonPath('data.status', 'active')
            ->json('data.id');

        $this->withToken($companyToken)
            ->postJson("/api/recurring-contracts/{$activeId}/items", [
                'creator_id' => $creator->id,
                'month' => now()->format('Y-m'),
                'content_type' => 'reel',
                'title' => 'Demanda direta',
                'briefing' => 'Mostrar o produto.',
                'planned_date' => now()->toDateString(),
            ])
            ->assertCreated();

        $pending = RecurringContract::factory()->create([
            'company_id' => $companyId,
            'title' => 'Recorrente que estava na fila',
            'status' => 'pending_agency',
            'start_date' => now()->toDateString(),
        ]);

        $this->app['auth']->forgetGuards();
        $this->withToken($companyToken)
            ->postJson("/api/recurring-contracts/{$pending->id}/items", [
                'creator_id' => $creator->id,
                'month' => now()->format('Y-m'),
                'content_type' => 'reel',
                'title' => 'Demanda da fila',
                'briefing' => 'Falar do benefício.',
                'planned_date' => now()->toDateString(),
            ])
            ->assertCreated();

        $this->assertSame('active', $pending->fresh()->status->value);

        $this->app['auth']->forgetGuards();
        $visible = $this->withToken($creatorToken)
            ->getJson('/api/recurring-contracts?include=items')
            ->assertOk()
            ->json('data');

        $direct = collect($visible)->firstWhere('id', $activeId);
        $released = collect($visible)->firstWhere('id', $pending->id);
        $this->assertNotNull($direct);
        $this->assertNotNull($released);
        $this->assertTrue(collect($direct['items'])->contains(fn ($item) => $item['title'] === 'Demanda direta'));
        $this->assertTrue(collect($released['items'])->contains(fn ($item) => $item['title'] === 'Demanda da fila'));
    }

    public function test_admin_can_toggle_company_user_publish_without_approval(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $company = User::query()->where('email', 'empresa@rocketz.test')->firstOrFail();
        $companyUser = $company->companyUser;

        $this->actingAs($admin, 'sanctum')
            ->patchJson("/api/companies/{$companyUser->company_id}/users/{$companyUser->id}", [
                'can_publish_without_approval' => true,
            ])
            ->assertOk()
            ->assertJsonPath('data.can_publish_without_approval', true);
    }

    public function test_pending_company_cannot_create_campaign_or_recurring_contract(): void
    {
        $this->seed();

        $pendingUser = User::query()->where('email', 'pending.empresa@rocketz.test')->firstOrFail();
        $token = $pendingUser->createToken('auth')->plainTextToken;

        $this->withToken($token)
            ->postJson('/api/campaigns', ['name' => 'Campanha Bloqueada', 'is_barter' => true])
            ->assertStatus(422)
            ->assertJsonPath('message', __('auth.company_not_approved'));

        $this->withToken($token)
            ->postJson('/api/recurring-contracts', ['title' => 'Contrato Bloqueado'])
            ->assertStatus(422)
            ->assertJsonPath('message', __('auth.company_not_approved'));
    }

    public function test_admin_cannot_create_campaign_or_recurring_for_pending_company(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $pendingCompany = Company::query()->where('email', 'pending.empresa@rocketz.test')->firstOrFail();
        $token = $admin->createToken('auth')->plainTextToken;

        $this->withToken($token)
            ->postJson('/api/campaigns', [
                'name' => 'Campanha Bloqueada',
                'company_id' => $pendingCompany->id,
                'is_barter' => true,
            ])
            ->assertStatus(422)
            ->assertJsonPath('message', __('auth.company_not_approved'));

        $this->withToken($token)
            ->postJson('/api/recurring-contracts', [
                'title' => 'Contrato Bloqueado',
                'company_id' => $pendingCompany->id,
            ])
            ->assertStatus(422)
            ->assertJsonPath('message', __('auth.company_not_approved'));
    }

    public function test_active_creator_can_apply_to_available_campaign(): void
    {
        $this->seed();

        $creator = User::query()->where('email', 'ana.creator@rocketz.test')->first();
        $token = $creator->createToken('auth')->plainTextToken;

        $campaigns = $this->withToken($token)->getJson('/api/campaigns/available')->assertOk();
        $id = $campaigns->json('data.0.id');
        $this->assertNotEmpty($id);
        $this->assertNotEmpty($campaigns->json('data.0.company.logo_url'));

        $expectedCache = (float) Campaign::query()->findOrFail($id)->creator_cache;

        $response = $this->withToken($token)
            ->postJson("/api/campaigns/{$id}/apply", ['notes' => 'Quero participar'])
            ->assertCreated();

        $this->assertSame($expectedCache, (float) $response->json('data.amount'));
    }

    public function test_active_creator_without_contract_cannot_apply(): void
    {
        $this->seed();

        $user = User::factory()->creator()->create([
            'email' => 'sem.contrato@rocketz.test',
            'password' => 'password',
        ]);
        $creator = Creator::factory()->create([
            'user_id' => $user->id,
            'full_name' => 'Sem Contrato',
            'artistic_name' => 'Sem Contrato',
            'status' => CreatorStatus::Active,
        ]);
        $this->assertFalse($creator->contractAcceptances()->exists());

        $token = $user->createToken('auth')->plainTextToken;
        $campaignId = Campaign::query()->where('status', '!=', CampaignStatus::Finished)->value('id');
        $this->assertNotEmpty($campaignId);

        $this->withToken($token)
            ->postJson("/api/campaigns/{$campaignId}/apply", ['notes' => 'Quero participar'])
            ->assertForbidden()
            ->assertJsonPath('message', __('auth.creator_must_accept_contract'));
    }

    public function test_review_creator_cannot_access_or_apply_to_campaigns(): void
    {
        $this->seed();

        $reviewUser = User::query()->where('email', 'bruno.creator@rocketz.test')->first();
        $reviewToken = $reviewUser->createToken('auth')->plainTextToken;

        $this->withToken($reviewToken)->getJson('/api/campaigns/available')
            ->assertForbidden()
            ->assertJsonPath('message', __('auth.creator_must_be_approved'));

        $this->withToken($reviewToken)->getJson('/api/campaigns')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $campaignId = Campaign::query()->where('status', '!=', CampaignStatus::Finished)->value('id');
        $this->assertNotEmpty($campaignId);

        $this->withToken($reviewToken)
            ->postJson("/api/campaigns/{$campaignId}/apply", ['notes' => 'Quero participar'])
            ->assertForbidden();
    }

    public function test_admin_can_create_creator_from_casting_form(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->first();
        $token = $admin->createToken('auth')->plainTextToken;

        $this->withToken($token)
            ->postJson('/api/creators', [
                'full_name' => 'Juliana Fit',
                'artistic_name' => 'juliana.fit',
                'email' => 'juliana.fit@rocketz.test',
                'category' => 'Fitness',
            ])
            ->assertCreated()
            ->assertJsonPath('data.artistic_name', 'juliana.fit')
            ->assertJsonPath('data.status', 'review')
            ->assertJsonPath('data.role', 'creator');
    }

    public function test_company_registers_creator_only_for_the_selected_company(): void
    {
        $user = User::factory()->company()->create();
        $selected = Company::factory()->active()->create();
        $other = Company::factory()->active()->create();

        CompanyUser::factory()->active()->create([
            'user_id' => $user->id,
            'company_id' => $selected->id,
        ]);
        CompanyUser::factory()->active()->create([
            'user_id' => $user->id,
            'company_id' => $other->id,
        ]);

        $user->forceFill(['active_company_id' => $selected->id])->save();
        $token = $user->createToken('auth')->plainTextToken;

        $this->withToken($token)
            ->postJson('/api/creators', [
                'full_name' => 'Marina Manual',
                'artistic_name' => 'marina.manual',
                'email' => 'marina.manual@rocketz.test',
                'password' => 'senha-forte',
                'cpf' => '123.456.789-00',
                'category' => 'Beleza',
                'status' => 'review',
                'can_access_all_countries' => true,
            ])
            ->assertCreated()
            ->assertJsonPath('data.artistic_name', 'marina.manual')
            ->assertJsonPath('data.status', 'active')
            ->assertJsonPath('data.invited_by_company_id', $selected->id)
            ->assertJsonPath('data.can_access_all_countries', false)
            ->assertJsonPath('data.can_moderate', false);

        $creator = Creator::query()->where('artistic_name', 'marina.manual')->firstOrFail();
        $this->assertNull($creator->cpf);
        $this->assertNull($creator->document);
        $this->assertSame($selected->id, (int) $creator->invited_by_company_id);
        $this->assertSame(__('auth.creator_registered_by_company'), $creator->internal_notes);
        $this->assertTrue(Hash::check('senha-forte', (string) $creator->user?->password));

        $listed = collect($this->withToken($token)->getJson('/api/creators')->json('data'))->pluck('id');
        $this->assertTrue($listed->contains($creator->id));

        $this->withToken($token)
            ->patchJson('/api/auth/company', ['company_id' => $other->id])
            ->assertOk()
            ->assertJsonPath('user.company.id', $other->id);

        $hidden = collect($this->withToken($token)->getJson('/api/creators')->json('data'))->pluck('id');
        $this->assertFalse($hidden->contains($creator->id));
    }

    public function test_creator_can_add_portfolio_video_with_orientation(): void
    {
        $this->seed();

        $user = User::query()->where('email', 'ana.creator@rocketz.test')->first();
        $creator = Creator::query()->where('user_id', $user->id)->firstOrFail();
        $token = $user->createToken('auth')->plainTextToken;

        $this->withToken($token)
            ->postJson("/api/creators/{$creator->id}/portfolio", [
                'title' => 'Reel vertical',
                'url' => 'https://example.com/portfolio/reel.mp4',
                'description' => 'Teste de orientação',
                'orientation' => 'vertical',
                'file_size' => 220_000_000,
            ])
            ->assertCreated()
            ->assertJsonPath('data.orientation', 'vertical')
            ->assertJsonPath('data.file_size', 220000000);
    }

    public function test_admin_can_create_company_with_name_only(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->first();
        $token = $admin->createToken('auth')->plainTextToken;

        $this->withToken($token)
            ->postJson('/api/companies', [
                'name' => 'Bia Ribeiro Beauty',
                'segment' => 'Beleza',
                'city' => 'Brasília',
            ])
            ->assertCreated()
            ->assertJsonPath('data.name', 'Bia Ribeiro Beauty')
            ->assertJsonPath('data.status', 'active')
            ->assertJsonPath('data.country', 'BR')
            ->assertJsonPath('data.currency', 'BRL');
    }

    public function test_admin_can_delete_company_and_linked_users(): void
    {
        $admin = User::factory()->admin()->create();
        $company = Company::factory()->active()->create();
        $user = User::factory()->company()->create();
        CompanyUser::factory()->active()->create([
            'user_id' => $user->id,
            'company_id' => $company->id,
        ]);
        $campaign = Campaign::factory()->create(['company_id' => $company->id]);

        $this->withToken($admin->createToken('auth')->plainTextToken)
            ->deleteJson("/api/companies/{$company->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Empresa removida.');

        $this->assertDatabaseMissing('companies', ['id' => $company->id]);
        $this->assertDatabaseMissing('users', ['id' => $user->id]);
        $this->assertDatabaseMissing('campaigns', ['id' => $campaign->id]);
    }

    public function test_company_cannot_delete_company(): void
    {
        $company = Company::factory()->active()->create();
        $user = User::factory()->company()->create();
        CompanyUser::factory()->active()->create([
            'user_id' => $user->id,
            'company_id' => $company->id,
        ]);

        $this->withToken($user->createToken('auth')->plainTextToken)
            ->deleteJson("/api/companies/{$company->id}")
            ->assertForbidden();

        $this->assertDatabaseHas('companies', ['id' => $company->id]);
    }

    public function test_admin_without_companies_moderate_cannot_delete_company(): void
    {
        $limited = User::factory()->admin()->create();
        app(PermissionService::class)->sync($limited, [Permission::CreatorsModerate->value]);
        $company = Company::factory()->active()->create();

        $this->withToken($limited->createToken('auth')->plainTextToken)
            ->deleteJson("/api/companies/{$company->id}")
            ->assertForbidden();

        $this->assertDatabaseHas('companies', ['id' => $company->id]);
    }

    public function test_admin_can_update_creator_password(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->first();
        $token = $admin->createToken('auth')->plainTextToken;
        $creator = Creator::query()->first();

        $this->withToken($token)
            ->postJson("/api/creators/{$creator->id}/password", ['password' => 'nova-senha'])
            ->assertOk();
    }

    public function test_admin_can_remove_creator_from_campaign(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->first();
        $token = $admin->createToken('auth')->plainTextToken;
        $row = CampaignCreator::query()->firstOrFail();

        $this->withToken($token)
            ->deleteJson("/api/campaign-creators/{$row->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Criador removido do casting.');

        $this->assertDatabaseMissing('campaign_creators', ['id' => $row->id]);
    }

    public function test_admin_can_approve_campaign_application_with_agreed_fee(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->first();
        $token = $admin->createToken('auth')->plainTextToken;
        $row = CampaignCreator::query()->where('application_status', 'pending')->firstOrFail();

        $this->withToken($token)
            ->getJson("/api/campaigns/{$row->campaign_id}")
            ->assertOk()
            ->assertJsonPath('data.applications.0.creator.id', $row->creator_id)
            ->assertJsonStructure(['data' => ['applications' => [['creator' => ['whatsapp', 'categories', 'metrics', 'pricing']]]]]);

        $this->withToken($token)
            ->patchJson("/api/campaign-creators/{$row->id}", [
                'application_status' => 'approved',
                'amount' => 3200,
                'delivery_status' => 'pending',
            ])
            ->assertOk()
            ->assertJsonPath('data.application_status', 'approved')
            ->assertJsonPath('data.amount', 3200);
    }

    public function test_admin_can_reject_campaign_application_with_reason(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->first();
        $token = $admin->createToken('auth')->plainTextToken;
        $row = CampaignCreator::query()->where('application_status', 'pending')->firstOrFail();

        $this->withToken($token)
            ->patchJson("/api/campaign-creators/{$row->id}", [
                'application_status' => 'rejected',
                'rejection_reason' => 'Perfil fora do nicho',
            ])
            ->assertOk()
            ->assertJsonPath('data.application_status', 'rejected')
            ->assertJsonPath('data.rejection_reason', 'Perfil fora do nicho');
    }

    public function test_admin_can_remove_creator_from_recurring_contract(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->first();
        $token = $admin->createToken('auth')->plainTextToken;
        $row = RecurringContractCreator::query()->firstOrFail();

        $this->withToken($token)
            ->deleteJson("/api/recurring-contracts/{$row->recurring_contract_id}/creators/{$row->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Criador removido do contrato.');

        $this->assertDatabaseMissing('recurring_contract_creators', ['id' => $row->id]);
    }

    public function test_attaching_recurring_creator_generates_planned_demands_from_monthly_quota(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $contract = RecurringContract::query()->where('title', 'Conteúdo mensal Aurora + Ana')->firstOrFail();
        $creator = Creator::factory()->active()->create();
        $token = $admin->createToken('auth')->plainTextToken;
        $month = now()->startOfMonth()->format('Y-m');
        $before = ContentPlanningItem::query()
            ->where('recurring_contract_id', $contract->id)
            ->where('creator_id', $creator->id)
            ->where('month', $month)
            ->count();

        $this->withToken($token)
            ->postJson("/api/recurring-contracts/{$contract->id}/creators", [
                'creator_id' => $creator->id,
                'start_date' => now()->startOfMonth()->toDateString(),
                'monthly_cache' => 550,
                'monthly_deliverables' => [
                    'reels' => 4,
                    'stories' => 8,
                ],
            ])
            ->assertCreated();

        $this->assertSame($before + 12, ContentPlanningItem::query()
            ->where('recurring_contract_id', $contract->id)
            ->where('creator_id', $creator->id)
            ->where('month', $month)
            ->count());

        $this->assertSame(4, ContentPlanningItem::query()
            ->where('recurring_contract_id', $contract->id)
            ->where('creator_id', $creator->id)
            ->where('month', $month)
            ->where('content_type', 'reel')
            ->where('status', 'planned')
            ->count());

        $this->assertSame(8, ContentPlanningItem::query()
            ->where('recurring_contract_id', $contract->id)
            ->where('creator_id', $creator->id)
            ->where('month', $month)
            ->where('content_type', 'story')
            ->where('status', 'planned')
            ->count());
    }

    public function test_admin_can_generate_month_demands_for_another_month(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $contract = RecurringContract::query()->where('title', 'Conteúdo mensal Aurora + Ana')->firstOrFail();
        $ana = Creator::query()
            ->whereHas('user', fn ($query) => $query->where('email', 'ana.creator@rocketz.test'))
            ->firstOrFail();
        $token = $admin->createToken('auth')->plainTextToken;
        $targetMonth = now()->addMonths(2)->format('Y-m');

        $before = ContentPlanningItem::query()
            ->where('recurring_contract_id', $contract->id)
            ->where('creator_id', $ana->id)
            ->where('month', $targetMonth)
            ->count();

        $this->withToken($token)
            ->postJson("/api/recurring-contracts/{$contract->id}/generate-month-demands", [
                'creator_id' => $ana->id,
                'month' => $targetMonth,
            ])
            ->assertOk()
            ->assertJsonPath('created', 8);

        $this->assertSame($before + 8, ContentPlanningItem::query()
            ->where('recurring_contract_id', $contract->id)
            ->where('creator_id', $ana->id)
            ->where('month', $targetMonth)
            ->count());
    }

    public function test_creator_only_sees_own_recurring_demands_and_fees(): void
    {
        $this->seed();

        $ana = User::query()->where('email', 'ana.creator@rocketz.test')->firstOrFail();
        $contract = RecurringContract::query()->where('title', 'Conteúdo mensal Aurora + Ana')->firstOrFail();
        $other = Creator::factory()->active()->create();

        RecurringContractCreator::factory()->create([
            'recurring_contract_id' => $contract->id,
            'creator_id' => $other->id,
            'monthly_cache' => 9999,
        ]);

        ContentPlanningItem::factory()->planned()->create([
            'recurring_contract_id' => $contract->id,
            'company_id' => $contract->company_id,
            'creator_id' => $other->id,
            'title' => 'Pauta secreta de outro criador',
            'month' => now()->format('Y-m'),
        ]);

        $token = $ana->createToken('auth')->plainTextToken;
        $payload = $this->withToken($token)
            ->getJson("/api/recurring-contracts/{$contract->id}")
            ->assertOk()
            ->assertJsonPath('data.monthly_fee', null)
            ->assertJsonPath('data.notes', null)
            ->assertJsonCount(1, 'data.creators')
            ->assertJsonPath('data.creators.0.creator_id', $ana->creator->id)
            ->assertJsonPath('data.creators.0.monthly_cache', 3500)
            ->assertJsonPath('data.company.logo_url', $contract->company?->logo_url)
            ->json('data');

        $this->assertNotEmpty($payload['company']['logo_url'] ?? null);
        $this->assertNotContains('Pauta secreta de outro criador', array_column($payload['items'], 'title'));
        $this->assertNotEmpty($payload['items']);
        $this->assertNotEmpty($payload['items'][0]['company']['logo_url'] ?? null);
        foreach ($payload['items'] as $item) {
            $this->assertSame($ana->creator->id, $item['creator_id']);
        }

        $otherItem = ContentPlanningItem::query()->where('title', 'Pauta secreta de outro criador')->firstOrFail();
        $this->withToken($token)
            ->patchJson("/api/content-planning-items/{$otherItem->id}", ['published_url' => 'https://example.com/live'])
            ->assertForbidden();
    }

    public function test_creator_receives_approval_and_revision_notifications(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $ana = User::query()->where('email', 'ana.creator@rocketz.test')->firstOrFail();
        $participation = CampaignCreator::query()
            ->where('creator_id', $ana->creator->id)
            ->where('application_status', 'approved')
            ->firstOrFail();
        $planningItem = ContentPlanningItem::query()
            ->where('creator_id', $ana->creator->id)
            ->where('status', 'review')
            ->firstOrFail();
        $adminToken = $admin->createToken('auth')->plainTextToken;
        $creatorToken = $ana->createToken('auth')->plainTextToken;

        Notification::factory()->unread()->create([
            'user_id' => $admin->id,
            'creator_id' => $ana->creator->id,
            'campaign_id' => $participation->campaign_id,
            'title' => 'Vídeo enviado',
            'message' => 'O criador enviou o vídeo.',
            'type' => NotificationType::DeliveryReview,
            'target_role' => NotificationTargetRole::Admin,
            'link' => '/campaigns/'.$participation->campaign_id,
        ]);

        $this->withToken($adminToken)
            ->patchJson("/api/campaign-creators/{$participation->id}", [
                'script_status' => 'approved',
                'script_feedback' => '',
            ])
            ->assertOk();

        $this->withToken($adminToken)
            ->patchJson("/api/campaign-creators/{$participation->id}", [
                'video_status' => 'revision',
                'delivery_status' => 'revision',
                'video_feedback' => 'Ajuste o gancho inicial.',
            ])
            ->assertOk()
            ->assertJsonPath('data.video_feedback', 'Ajuste o gancho inicial.')
            ->assertJsonPath('data.content.revision_history.0.stage', 'video')
            ->assertJsonPath('data.content.revision_history.0.note', 'Ajuste o gancho inicial.');

        $this->withToken($adminToken)
            ->patchJson("/api/content-planning-items/{$planningItem->id}", [
                'video_status' => 'approved',
                'status' => 'approved',
            ])
            ->assertOk();

        $this->app['auth']->forgetGuards();

        $inbox = $this->withToken($creatorToken)
            ->getJson('/api/notifications')
            ->assertOk()
            ->json('data');

        $titles = array_column($inbox, 'title');
        $this->assertContains(__('auth.script_approved_title'), $titles);
        $this->assertContains(__('auth.material_revision_title'), $titles);
        $this->assertContains(__('auth.material_approved_title'), $titles);
        $this->assertNotContains('Vídeo enviado', $titles);
        $this->assertNotContains('Nova candidatura na Campanha Verão Aurora', $titles);

        foreach ($inbox as $notification) {
            $this->assertSame('creator', $notification['target_role']);
        }
    }

    public function test_creator_is_notified_when_added_to_recurring_work_and_when_receiving_pauta(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $contract = RecurringContract::query()->where('title', 'Conteúdo mensal Aurora + Ana')->firstOrFail();
        $campaign = Campaign::query()->firstOrFail();
        $creator = Creator::factory()->active()->create();
        $adminToken = $admin->createToken('auth')->plainTextToken;
        $creatorToken = $creator->user->createToken('auth')->plainTextToken;

        $this->withToken($adminToken)
            ->postJson("/api/recurring-contracts/{$contract->id}/creators", [
                'creator_id' => $creator->id,
                'start_date' => now()->startOfMonth()->toDateString(),
                'monthly_deliverables' => ['reels' => 1],
            ])
            ->assertCreated();

        $this->app['auth']->forgetGuards();
        $inbox = $this->withToken($creatorToken)
            ->getJson('/api/notifications')
            ->assertOk()
            ->json('data');
        $titles = array_column($inbox, 'title');
        $this->assertContains(__('auth.recurring_assigned_title'), $titles);
        $this->assertSame(1, count(array_filter($titles, fn ($title) => $title === __('auth.recurring_assigned_title'))));

        $item = ContentPlanningItem::query()
            ->where('recurring_contract_id', $contract->id)
            ->where('creator_id', $creator->id)
            ->where('status', 'planned')
            ->firstOrFail();

        $this->app['auth']->forgetGuards();
        $this->withToken($adminToken)
            ->patchJson("/api/content-planning-items/{$item->id}", [
                'title' => 'Tutorial de produto',
                'briefing' => 'Fale dos 3 benefícios principais.',
            ])
            ->assertOk();

        $this->app['auth']->forgetGuards();
        $this->withToken($adminToken)
            ->postJson("/api/recurring-contracts/{$contract->id}/items", [
                'creator_id' => $creator->id,
                'month' => now()->format('Y-m'),
                'content_type' => 'post',
                'title' => 'Post da semana',
                'briefing' => 'Mostre o produto no feed.',
                'planned_date' => now()->toDateString(),
            ])
            ->assertCreated();

        $this->app['auth']->forgetGuards();
        $this->withToken($adminToken)
            ->patchJson("/api/content-planning-items/{$item->id}", [
                'briefing' => 'Atualize o gancho inicial.',
            ])
            ->assertOk();

        $this->app['auth']->forgetGuards();
        $this->withToken($adminToken)
            ->postJson("/api/recurring-contracts/{$contract->id}/creators", [
                'creator_id' => $creator->id,
                'monthly_cache' => 800,
            ])
            ->assertCreated();

        $this->app['auth']->forgetGuards();
        $this->withToken($adminToken)
            ->postJson("/api/campaigns/{$campaign->id}/assign", [
                'creator_id' => $creator->id,
            ])
            ->assertCreated();

        $this->app['auth']->forgetGuards();
        $inbox = $this->withToken($creatorToken)
            ->getJson('/api/notifications')
            ->assertOk()
            ->json('data');
        $titles = array_column($inbox, 'title');

        $this->assertContains(__('auth.pauta_ready_title'), $titles);
        $this->assertSame(2, count(array_filter($titles, fn ($title) => $title === __('auth.pauta_ready_title'))));
        $this->assertSame(1, count(array_filter($titles, fn ($title) => $title === __('auth.recurring_assigned_title'))));
        $this->assertContains(__('auth.campaign_assigned_title'), $titles);

        foreach ($inbox as $notification) {
            $this->assertSame('creator', $notification['target_role']);
        }
    }

    public function test_recurring_pauta_accepts_structured_briefing_and_published_url_after_approval(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $ana = User::query()->where('email', 'ana.creator@rocketz.test')->firstOrFail();
        $contract = RecurringContract::query()->where('title', 'Conteúdo mensal Aurora + Ana')->firstOrFail();
        $adminToken = $admin->createToken('auth')->plainTextToken;
        $creatorToken = $ana->createToken('auth')->plainTextToken;

        $created = $this->withToken($adminToken)
            ->postJson("/api/recurring-contracts/{$contract->id}/items", [
                'creator_id' => $ana->creator->id,
                'month' => now()->format('Y-m'),
                'content_type' => 'reel',
                'title' => 'Reels de rotina',
                'planned_date' => now()->toDateString(),
                'briefing_fields' => [
                    'product' => 'Sérum Aurora Glow',
                    'key_message' => 'Pele iluminada em 7 dias.',
                    'must_have' => 'Mostrar a embalagem nos primeiros 3 segundos.',
                    'donts' => 'Não citar concorrentes.',
                    'cta' => 'Link na bio',
                    'hashtags' => '#AuroraGlow',
                ],
            ])
            ->assertCreated()
            ->json('data');

        $this->assertSame('Sérum Aurora Glow', $created['briefing_fields']['product']);
        $this->assertStringContainsString('Sérum Aurora Glow', (string) $created['briefing']);

        $itemId = $created['id'];
        $this->app['auth']->forgetGuards();
        $this->withToken($adminToken)
            ->patchJson("/api/content-planning-items/{$itemId}", [
                'video_status' => 'approved',
                'status' => 'approved',
            ])
            ->assertOk()
            ->assertJsonPath('data.status', 'approved');

        $this->app['auth']->forgetGuards();
        $this->withToken($creatorToken)
            ->patchJson("/api/content-planning-items/{$itemId}", [
                'published_url' => 'https://instagram.com/reel/aurora-glow',
            ])
            ->assertOk()
            ->assertJsonPath('data.published_url', 'https://instagram.com/reel/aurora-glow')
            ->assertJsonPath('data.status', 'published');
    }

    public function test_admin_can_list_all_users_and_manage_permissions(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $token = $admin->createToken('auth')->plainTextToken;
        $company = Company::query()->firstOrFail();

        $this->withToken($token)
            ->getJson('/api/users')
            ->assertOk()
            ->assertJsonStructure(['data' => [['id', 'name', 'email', 'role', 'permissions']]]);

        $created = $this->withToken($token)
            ->postJson('/api/users', [
                'name' => 'Ops Rocketz',
                'email' => 'ops@rocketz.test',
                'password' => 'password',
                'role' => 'admin',
                'permissions' => ['users.manage', 'creators.moderate'],
            ])
            ->assertCreated()
            ->json('data');

        $this->assertEqualsCanonicalizing(['users.manage', 'creators.moderate'], $created['permissions']);

        $this->withToken($token)
            ->patchJson("/api/users/{$created['id']}", [
                'permissions' => ['creators.moderate'],
            ])
            ->assertOk()
            ->assertJsonPath('data.permissions', ['creators.moderate']);

        $companyUser = $this->withToken($token)
            ->postJson('/api/users', [
                'name' => 'Editor Empresa',
                'email' => 'editor.empresa@rocketz.test',
                'password' => 'password',
                'role' => 'company',
                'company_id' => $company->id,
                'permissions' => ['campaigns.publish_without_approval'],
            ])
            ->assertCreated()
            ->json('data');

        $this->assertTrue($companyUser['can_publish_without_approval']);
        $this->assertContains('campaigns.publish_without_approval', $companyUser['permissions']);

        $this->withToken($token)
            ->deleteJson("/api/users/{$created['id']}")
            ->assertOk();
    }

    public function test_admin_can_change_any_user_password(): void
    {
        $admin = User::factory()->admin()->create();
        $user = User::factory()->create();

        $this->withToken($admin->createToken('auth')->plainTextToken)
            ->patchJson("/api/users/{$user->id}", [
                'password' => 'nova-senha',
            ])
            ->assertOk();

        $this->assertTrue(Hash::check('nova-senha', $user->fresh()->password));

        $this->withToken($admin->createToken('auth')->plainTextToken)
            ->patchJson("/api/users/{$user->id}", [
                'password' => 'curta',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['password']);

        $this->assertTrue(Hash::check('nova-senha', $user->fresh()->password));
    }

    public function test_admin_can_remove_creator_user_and_profile(): void
    {
        $admin = User::factory()->admin()->create();
        $creator = Creator::factory()->active()->create();
        $userId = $creator->user_id;
        $creatorId = $creator->id;

        $this->withToken($admin->createToken('auth')->plainTextToken)
            ->deleteJson("/api/users/{$userId}")
            ->assertOk()
            ->assertJsonPath('message', 'Usuário removido.');

        $this->assertDatabaseMissing('users', ['id' => $userId]);
        $this->assertDatabaseMissing('creators', ['id' => $creatorId]);
    }

    public function test_admin_can_delete_creator_account(): void
    {
        $admin = User::factory()->admin()->create();
        $creator = Creator::factory()->active()->create();
        $userId = $creator->user_id;

        $this->withToken($admin->createToken('auth')->plainTextToken)
            ->deleteJson("/api/creators/{$creator->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Criador removido.');

        $this->assertDatabaseMissing('users', ['id' => $userId]);
        $this->assertDatabaseMissing('creators', ['id' => $creator->id]);
    }

    public function test_admin_cannot_remove_self(): void
    {
        $admin = User::factory()->admin()->create();

        $this->withToken($admin->createToken('auth')->plainTextToken)
            ->deleteJson("/api/users/{$admin->id}")
            ->assertStatus(422);
    }

    public function test_admin_without_users_manage_cannot_delete_creator(): void
    {
        $limited = User::factory()->admin()->create();
        app(PermissionService::class)->sync($limited, [Permission::CreatorsModerate->value]);
        $creator = Creator::factory()->active()->create();

        $this->withToken($limited->createToken('auth')->plainTextToken)
            ->deleteJson("/api/creators/{$creator->id}")
            ->assertForbidden();

        $this->assertDatabaseHas('creators', ['id' => $creator->id]);
    }

    public function test_admin_without_users_manage_cannot_list_users(): void
    {
        $this->seed();

        $limited = User::factory()->admin()->create(['email' => 'limited@rocketz.test']);
        app(PermissionService::class)->sync($limited, [Permission::CreatorsModerate->value]);
        $token = $limited->createToken('auth')->plainTextToken;

        $this->withToken($token)->getJson('/api/users')->assertForbidden();

        $bruno = Creator::query()->where('status', CreatorStatus::Review)->firstOrFail();
        $this->withToken($token)
            ->postJson("/api/creators/{$bruno->id}/approve")
            ->assertOk();
    }

    public function test_admin_cannot_remove_own_users_manage_permission(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $token = $admin->createToken('auth')->plainTextToken;

        $this->withToken($token)
            ->patchJson("/api/users/{$admin->id}", [
                'permissions' => [Permission::CreatorsModerate->value],
            ])
            ->assertStatus(422);
    }

    public function test_campaign_and_recurring_inherit_company_currency(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $token = $admin->createToken('auth')->plainTextToken;

        $company = Company::factory()->active()->create([
            'name' => 'Marca México',
            'country' => 'MX',
            'currency' => 'MXN',
        ]);

        $campaign = $this->withToken($token)
            ->postJson('/api/campaigns', [
                'name' => 'Campanha MXN',
                'company_id' => $company->id,
                'is_barter' => true,
            ])
            ->assertCreated()
            ->json('data');

        $this->assertSame('MXN', $campaign['currency']);
        $this->assertSame('MX', $campaign['company']['country']);

        $recurring = $this->withToken($token)
            ->postJson('/api/recurring-contracts', [
                'title' => 'Retainer MXN',
                'company_id' => $company->id,
                'monthly_fee' => 1500,
                'start_date' => now()->toDateString(),
            ])
            ->assertCreated()
            ->json('data');

        $this->assertSame('MXN', $recurring['currency']);
    }

    public function test_sync_currencies_converts_existing_campaigns_to_company_currency(): void
    {
        $company = Company::factory()->active()->create([
            'country' => 'MX',
            'currency' => 'MXN',
        ]);

        $campaign = Campaign::query()->create([
            'company_id' => $company->id,
            'name' => 'Campanha em BRL',
            'total_budget' => 5450,
            'agency_fee' => 545,
            'creators_budget' => 4905,
            'creator_cache' => 4905,
            'currency' => 'BRL',
            'status' => CampaignStatus::Briefing,
            'is_barter' => true,
        ]);

        $this->artisan('geo:sync-currencies')->assertSuccessful();

        $campaign->refresh();
        $this->assertSame('MXN', $campaign->currency);
        $this->assertSame(18600.0, (float) $campaign->total_budget);
        $this->assertSame(1860.0, (float) $campaign->agency_fee);
    }

    public function test_sync_currencies_can_treat_existing_amounts_as_brl(): void
    {
        $company = Company::factory()->active()->create([
            'country' => 'MX',
            'currency' => 'MXN',
        ]);

        $campaign = Campaign::query()->create([
            'company_id' => $company->id,
            'name' => 'Já marcada MXN',
            'total_budget' => 5450,
            'agency_fee' => 0,
            'creators_budget' => 5450,
            'creator_cache' => 5450,
            'currency' => 'MXN',
            'status' => CampaignStatus::Briefing,
            'is_barter' => true,
        ]);

        $this->artisan('geo:sync-currencies', ['--from' => 'BRL'])->assertSuccessful();

        $campaign->refresh();
        $this->assertSame('MXN', $campaign->currency);
        $this->assertSame(18600.0, (float) $campaign->total_budget);
    }

    public function test_creator_only_sees_campaigns_from_own_country_unless_unlocked(): void
    {
        $this->seed();

        $admin = User::query()->where('email', 'admin@rocketz.test')->firstOrFail();
        $adminToken = $admin->createToken('auth')->plainTextToken;

        $foreign = Company::factory()->active()->create([
            'name' => 'US Brand',
            'country' => 'US',
            'currency' => 'USD',
        ]);
        $this->assertSame('US', $foreign->fresh()->country);

        $campaign = Campaign::query()->create([
            'company_id' => $foreign->id,
            'name' => 'US Only Campaign',
            'is_barter' => true,
            'is_secret' => false,
            'status' => CampaignStatus::Briefing,
            'currency' => 'USD',
            'creator_cache' => 0,
        ]);
        $campaignId = $campaign->id;

        $creator = User::query()->where('email', 'ana.creator@rocketz.test')->firstOrFail();
        $creator->load('creator');
        $this->assertFalse($creator->creator->canAccessAllCountries());
        $this->assertSame('BR', $creator->creator->countryCode());
        $creatorToken = $creator->createToken('auth')->plainTextToken;

        $available = $this->withToken($creatorToken)->getJson('/api/campaigns/available')->assertOk()->json('data');
        $this->assertFalse(collect($available)->contains(fn ($row) => (int) $row['id'] === (int) $campaignId));

        $this->withToken($creatorToken)
            ->postJson("/api/campaigns/{$campaignId}/apply", ['notes' => 'Quero participar'])
            ->assertForbidden()
            ->assertJsonPath('message', __('auth.campaign_country_restricted'));

        $this->app['auth']->forgetGuards();
        $this->withToken($adminToken)
            ->patchJson("/api/creators/{$creator->creator->id}", ['can_access_all_countries' => true])
            ->assertOk()
            ->assertJsonPath('data.can_access_all_countries', true);

        $this->app['auth']->forgetGuards();
        $availableAfter = $this->withToken($creatorToken)->getJson('/api/campaigns/available')->assertOk()->json('data');
        $this->assertTrue(collect($availableAfter)->contains(fn ($row) => (int) $row['id'] === (int) $campaignId));
    }

    public function test_creator_only_sees_city_limited_campaigns_in_own_city(): void
    {
        $this->seed();

        $company = Company::query()->where('country', 'BR')->firstOrFail();
        $sp = Campaign::factory()->create([
            'company_id' => $company->id,
            'name' => 'SP City Campaign',
            'is_barter' => true,
            'is_secret' => false,
            'limit_by_city' => true,
            'state' => 'SP',
            'city' => 'São Paulo',
            'status' => CampaignStatus::Briefing,
        ]);
        $rj = Campaign::factory()->create([
            'company_id' => $company->id,
            'name' => 'RJ City Campaign',
            'is_barter' => true,
            'is_secret' => false,
            'limit_by_city' => true,
            'state' => 'RJ',
            'city' => 'Rio de Janeiro',
            'status' => CampaignStatus::Briefing,
        ]);

        $creator = User::query()->where('email', 'ana.creator@rocketz.test')->firstOrFail();
        $creator->load('creator');
        $this->assertSame('SP', $creator->creator->state);
        $token = $creator->createToken('auth')->plainTextToken;

        $available = $this->withToken($token)->getJson('/api/campaigns/available')->assertOk()->json('data');
        $ids = collect($available)->pluck('id')->map(fn ($id) => (int) $id);
        $this->assertTrue($ids->contains($sp->id));
        $this->assertFalse($ids->contains($rj->id));

        $this->withToken($token)
            ->postJson("/api/campaigns/{$rj->id}/apply", ['notes' => 'Quero participar'])
            ->assertForbidden()
            ->assertJsonPath('message', __('auth.campaign_city_restricted'));

        $this->withToken($token)
            ->postJson("/api/campaigns/{$sp->id}/apply", ['notes' => 'Quero participar'])
            ->assertCreated();
    }

    public function test_deleted_recurring_demand_is_hidden_and_not_regenerated(): void
    {
        Mail::fake();

        $admin = User::factory()->admin()->create();
        $creator = Creator::factory()->active()->create();
        $contract = RecurringContract::factory()->active()->create();
        $month = now()->format('Y-m');

        RecurringContractCreator::factory()->create([
            'recurring_contract_id' => $contract->id,
            'creator_id' => $creator->id,
            'monthly_deliverables' => ['reels' => 2],
        ]);

        ContentPlanningItem::factory()->published()->create([
            'recurring_contract_id' => $contract->id,
            'company_id' => $contract->company_id,
            'creator_id' => $creator->id,
            'month' => $month,
            'content_type' => 'reel',
            'title' => 'Reel que fica',
            'published_url' => 'https://instagram.com/p/reel-que-fica',
        ]);
        $removed = ContentPlanningItem::factory()->planned()->create([
            'recurring_contract_id' => $contract->id,
            'company_id' => $contract->company_id,
            'creator_id' => $creator->id,
            'month' => $month,
            'content_type' => 'reel',
            'title' => 'Reel excluido',
        ]);

        $this->withToken($admin->createToken('auth')->plainTextToken)
            ->deleteJson("/api/content-planning-items/{$removed->id}")
            ->assertOk();

        $this->assertSoftDeleted('content_planning_items', ['id' => $removed->id]);

        $adminView = $this->withToken($admin->createToken('auth')->plainTextToken)
            ->getJson("/api/recurring-contracts/{$contract->id}")
            ->assertOk()
            ->json('data');

        $titles = array_column($adminView['items'], 'title');
        $this->assertContains('Reel que fica', $titles);
        $this->assertNotContains('Reel excluido', $titles);
        $this->assertSame(1, collect($adminView['excluded_demands'])->where('creator_id', $creator->id)->where('month', $month)->sum('count'));

        $creatorView = $this->withToken($creator->user->createToken('auth')->plainTextToken)
            ->getJson('/api/recurring-contracts?include=items')
            ->assertOk()
            ->json('data');
        $own = collect($creatorView)->firstWhere('id', $contract->id);
        $this->assertNotNull($own);
        $this->assertNotContains('Reel excluido', array_column($own['items'], 'title'));
        $this->assertSame(1, collect($own['excluded_demands'])->where('month', $month)->sum('count'));

        $this->withToken($admin->createToken('auth')->plainTextToken)
            ->postJson("/api/recurring-contracts/{$contract->id}/generate-month-demands", [
                'creator_id' => $creator->id,
                'month' => $month,
            ])
            ->assertOk()
            ->assertJsonPath('created', 0);

        $this->assertSame(1, ContentPlanningItem::query()
            ->where('recurring_contract_id', $contract->id)
            ->where('creator_id', $creator->id)
            ->where('month', $month)
            ->count());
    }
}
