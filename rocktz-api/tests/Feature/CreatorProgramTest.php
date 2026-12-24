<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\CompanyUser;
use App\Models\Creator;
use App\Models\CreatorProgram;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CreatorProgramTest extends TestCase
{
    use RefreshDatabase;

    public function test_company_creates_cricut_template_and_ranks_members(): void
    {
        [$company, $user] = $this->companyUser();
        $ana = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Ana',
        ]);
        $bia = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Bia',
        ]);

        $created = $this->asUser($user)
            ->postJson('/api/creator-programs', [
                'template' => 'cricut_2027',
            ])
            ->assertCreated()
            ->assertJsonPath('data.template', 'cricut_2027')
            ->assertJsonPath('data.name', 'Cricut Creatorz 2027')
            ->json('data');

        $this->assertSame(['Inspira', 'Creator', 'Expert', 'Estrelas'], array_column($created['levels'], 'name'));
        $this->assertSame(['#0EA5E9', '#14B8A6', '#F59E0B', '#A855F7'], array_column($created['levels'], 'color'));
        $this->assertSame([35, 30, 20, 15], array_column($created['levels'][0]['criteria'], 'weight'));
        $this->assertSame([3, 4, 50, 30000], array_map('intval', array_column($created['levels'][3]['criteria'], 'target')));
        $this->assertCount(4, $created['levels'][1]['criteria']);

        $programId = (int) $created['id'];
        $estrelasCriteria = collect($created['levels'][3]['criteria'])->keyBy('key');
        $creatorCriteria = collect($created['levels'][1]['criteria'])->keyBy('key');
        $estrelasId = (int) $created['levels'][3]['id'];
        $creatorLevelId = (int) $created['levels'][1]['id'];

        $anaInvite = $this->asUser($user)
            ->postJson("/api/creator-programs/{$programId}/members", [
                'creator_id' => $ana->id,
                'level_id' => $estrelasId,
                'note' => 'Vamos negociar o time Estrelas.',
            ])
            ->assertOk()
            ->json('data.invites.0.id');
        $biaInvite = $this->asUser($user)
            ->postJson("/api/creator-programs/{$programId}/members", [
                'creator_id' => $bia->id,
                'level_id' => $creatorLevelId,
            ])
            ->assertOk()
            ->json('data.invites.0.id');

        $this->asUser($ana->user)
            ->postJson("/api/creator-program-invites/{$anaInvite}/accept")
            ->assertOk();
        $this->asUser($bia->user)
            ->postJson("/api/creator-program-invites/{$biaInvite}/accept")
            ->assertOk();

        $month = now()->format('Y-m');
        $this->asUser($user)
            ->putJson("/api/creator-programs/{$programId}/members/{$ana->id}/metrics", [
                'entries' => [
                    ['criterion_id' => $estrelasCriteria['sales']['id'], 'month' => $month, 'value' => 6],
                    ['criterion_id' => $estrelasCriteria['engagement']['id'], 'month' => $month, 'value' => 5],
                    ['criterion_id' => $estrelasCriteria['cpm']['id'], 'month' => $month, 'value' => 40],
                    ['criterion_id' => $estrelasCriteria['views']['id'], 'month' => $month, 'value' => 40000],
                ],
            ])
            ->assertOk();
        $board = $this->asUser($user)
            ->putJson("/api/creator-programs/{$programId}/members/{$bia->id}/metrics", [
                'entries' => [
                    ['criterion_id' => $creatorCriteria['sales']['id'], 'month' => $month, 'value' => 1],
                    ['criterion_id' => $creatorCriteria['engagement']['id'], 'month' => $month, 'value' => 2],
                    ['criterion_id' => $creatorCriteria['cpm']['id'], 'month' => $month, 'value' => 80],
                    ['criterion_id' => $creatorCriteria['views']['id'], 'month' => $month, 'value' => 10000],
                ],
            ])
            ->assertOk()
            ->json('data');

        $this->assertSame('Ana', $board['ranking'][0]['artistic_name']);
        $this->assertSame(1, $board['ranking'][0]['rank']);
        $this->assertSame('Estrelas', $board['ranking'][0]['level_name']);
        $this->assertSame('Bia', $board['ranking'][1]['artistic_name']);
        $this->assertGreaterThan($board['ranking'][1]['score'], $board['ranking'][0]['score']);

        $this->asUser($user)
            ->postJson("/api/creator-programs/{$programId}/publish")
            ->assertOk()
            ->assertJsonPath('data.status', 'published');

        $public = $this->getJson('/api/programs/'.$created['slug'])
            ->assertOk()
            ->json('data');
        $this->assertSame('Cricut Creatorz 2027', $public['name']);
        $this->assertCount(2, $public['ranking']);
        $this->assertSame([], $public['criteria']);
        $this->assertSame([], $public['levels'][0]['criteria']);
        $this->assertArrayNotHasKey('criteria', $public['ranking'][0]);

        $viewer = $this->asUser($ana->user)
            ->getJson('/api/programs/'.$created['slug'])
            ->assertOk()
            ->json('data.viewer');
        $this->assertSame($ana->id, $viewer['creator_id']);
        $this->assertSame('Estrelas', $viewer['level_name']);
        $this->assertSame(1, $viewer['rank']);

        $listed = $this->asUser($ana->user)
            ->getJson('/api/creator-programs')
            ->assertOk()
            ->json('data.0');
        $this->assertSame('Cricut Creatorz 2027', $listed['name']);
        $this->assertArrayNotHasKey('invites', $listed);
        $this->assertSame([], $listed['criteria']);
        $this->assertSame([], $listed['levels'][0]['criteria']);
        $anaMember = collect($listed['members'])->firstWhere('creator_id', $ana->id);
        $this->assertArrayNotHasKey('criteria', $anaMember);
        $this->assertSame('Estrelas', $anaMember['level_name']);
        $this->assertSame(1, $anaMember['rank']);
    }

    public function test_missing_metrics_do_not_change_the_weight_of_the_others(): void
    {
        [$company, $user] = $this->companyUser();
        $creator = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Lia',
        ]);
        $program = $this->asUser($user)
            ->postJson('/api/creator-programs', ['template' => 'cricut_2027'])
            ->assertCreated()
            ->json('data');

        $inviteId = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/members", ['creator_id' => $creator->id])
            ->assertOk()
            ->json('data.invites.0.id');
        $this->asUser($creator->user)
            ->postJson("/api/creator-program-invites/{$inviteId}/accept")
            ->assertOk();

        $month = now()->format('Y-m');
        $board = $this->asUser($user)
            ->putJson("/api/creator-programs/{$program['id']}/members/{$creator->id}/metrics", [
                'entries' => [
                    ['criterion_id' => $program['levels'][0]['criteria'][0]['id'], 'month' => $month, 'value' => 3],
                ],
            ])
            ->assertOk()
            ->json('data.ranking.0');

        $this->assertSame(100.0, (float) $board['criteria'][0]['points']);
        $this->assertTrue($board['criteria'][1]['missing']);
        $this->assertEquals(100.0, (float) $board['score'] - (float) $board['bonus']);
    }

    public function test_unpublished_program_is_hidden_from_the_public(): void
    {
        $program = CreatorProgram::factory()->create(['slug' => 'rascunho-programa']);

        $this->getJson('/api/programs/rascunho-programa')->assertNotFound();
        $this->getJson('/api/programs/'.$program->slug)->assertNotFound();
    }

    public function test_level_changes_only_after_consistency_invite_and_acceptance(): void
    {
        [$company, $user] = $this->companyUser();
        $creator = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Mel',
        ]);
        $program = $this->asUser($user)
            ->postJson('/api/creator-programs', ['template' => 'cricut_2027'])
            ->assertCreated()
            ->json('data');
        $joinId = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/members", [
                'creator_id' => $creator->id,
                'level_id' => $program['levels'][1]['id'],
            ])
            ->assertOk()
            ->json('data.invites.0.id');
        $this->asUser($creator->user)
            ->postJson("/api/creator-program-invites/{$joinId}/accept")
            ->assertOk();

        $this->asUser($user)
            ->patchJson("/api/creator-programs/{$program['id']}/members/{$creator->id}", [
                'level_id' => $program['levels'][2]['id'],
            ])
            ->assertStatus(422);

        $member = \App\Models\CreatorProgramMember::query()
            ->where('creator_program_id', $program['id'])
            ->where('creator_id', $creator->id)
            ->firstOrFail();
        $member->forceFill(['joined_at' => now()->subMonths(2)->startOfMonth()])->save();

        foreach ([now()->subMonths(2), now()->subMonth(), now()] as $month) {
            $entries = [];
            foreach ($program['levels'][1]['criteria'] as $criterion) {
                $entries[] = [
                    'criterion_id' => $criterion['id'],
                    'month' => $month->format('Y-m'),
                    'value' => $criterion['key'] === 'cpm' ? 40 : ($criterion['key'] === 'views' ? 40000 : 6),
                ];
            }
            $this->asUser($user)
                ->putJson("/api/creator-programs/{$program['id']}/members/{$creator->id}/metrics", ['entries' => $entries])
                ->assertOk();
        }

        $board = $this->asUser($user)
            ->getJson("/api/creator-programs/{$program['id']}")
            ->assertOk()
            ->json('data.members.0');
        $this->assertTrue($board['consistent']);
        $this->assertTrue($board['ready_for_invite']);
        $this->assertSame('Creator', $board['level_name']);

        $inviteId = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/members", [
                'creator_id' => $creator->id,
                'level_id' => $program['levels'][2]['id'],
                'note' => 'Consistência boa. Vamos negociar Expert.',
            ])
            ->assertOk()
            ->json('data.invites.0.id');

        $this->asUser($user)
            ->patchJson("/api/creator-programs/{$program['id']}/invites/{$inviteId}", [
                'note' => 'Proposta: Expert com 5% de comissão.',
            ])
            ->assertOk()
            ->assertJsonPath('data.invites.0.status', 'negotiating');

        $this->asUser($creator->user)
            ->postJson("/api/creator-program-invites/{$inviteId}/accept")
            ->assertOk();

        $this->asUser($user)
            ->getJson("/api/creator-programs/{$program['id']}")
            ->assertOk()
            ->assertJsonPath('data.members.0.level_name', 'Expert');
    }

    public function test_other_company_cannot_manage_the_program(): void
    {
        [$company, $user] = $this->companyUser();
        $program = CreatorProgram::factory()->create(['company_id' => $company->id]);
        [, $other] = $this->companyUser();

        $this->asUser($other)
            ->patchJson("/api/creator-programs/{$program->id}", ['name' => 'Invadido'])
            ->assertForbidden();
        $this->asUser($user)
            ->patchJson("/api/creator-programs/{$program->id}", ['name' => 'Time 2027'])
            ->assertOk()
            ->assertJsonPath('data.name', 'Time 2027');
    }

    public function test_level_can_use_published_links_or_recurring_work(): void
    {
        [$company, $user] = $this->companyUser();
        $lia = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Lia',
        ]);
        $ana = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Ana',
        ]);
        $program = $this->asUser($user)
            ->postJson('/api/creator-programs', ['template' => 'cricut_2027'])
            ->assertCreated()
            ->json('data');
        $this->assertSame('links', $program['levels'][1]['delivery_mode']);
        $this->assertSame(2, $program['levels'][1]['monthly_quota']);
        $this->assertSame('recurring', $program['levels'][3]['delivery_mode']);

        $contract = \App\Models\RecurringContract::factory()->active()->create([
            'company_id' => $company->id,
            'title' => 'Estrelas recorrente',
        ]);
        $this->asUser($user)
            ->patchJson("/api/creator-programs/{$program['id']}/levels/{$program['levels'][3]['id']}", [
                'delivery_mode' => 'recurring',
                'recurring_contract_id' => $contract->id,
            ])
            ->assertOk()
            ->assertJsonPath('data.levels.3.recurring_contract_id', $contract->id);

        $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/publish")
            ->assertOk();

        $liaInvite = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/members", [
                'creator_id' => $lia->id,
                'level_id' => $program['levels'][1]['id'],
            ])
            ->assertOk()
            ->json('data.invites.0.id');
        $anaInvite = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/members", [
                'creator_id' => $ana->id,
                'level_id' => $program['levels'][3]['id'],
            ])
            ->assertOk()
            ->json('data.invites.0.id');

        $this->asUser($lia->user)
            ->postJson("/api/creator-program-invites/{$liaInvite}/accept")
            ->assertOk();
        $this->asUser($ana->user)
            ->postJson("/api/creator-program-invites/{$anaInvite}/accept")
            ->assertOk();

        $this->assertTrue(
            \App\Models\RecurringContractCreator::query()
                ->where('recurring_contract_id', $contract->id)
                ->where('creator_id', $ana->id)
                ->exists(),
        );

        $this->asUser($lia->user)
            ->postJson("/api/creator-programs/{$program['id']}/contents", [
                'url' => 'https://instagram.com/p/lia-post',
            ])
            ->assertCreated()
            ->assertJsonPath('data.contents.0.url', 'https://www.instagram.com/p/lia-post/');

        $this->asUser($ana->user)
            ->postJson("/api/creator-programs/{$program['id']}/contents", [
                'url' => 'https://instagram.com/p/ana-post',
            ])
            ->assertStatus(422);

        $this->asUser($user)
            ->getJson("/api/creator-programs/{$program['id']}")
            ->assertOk()
            ->assertJsonPath('data.contents.0.url', 'https://www.instagram.com/p/lia-post/');
    }

    public function test_company_can_invite_a_creatorz_creator_outside_the_pool(): void
    {
        [$company, $user] = $this->companyUser();
        $outsider = Creator::factory()->active()->create([
            'artistic_name' => 'Fora',
        ]);
        $program = $this->asUser($user)
            ->postJson('/api/creator-programs', ['template' => 'cricut_2027'])
            ->assertCreated()
            ->json('data');

        $candidates = $this->asUser($user)
            ->getJson("/api/creator-programs/{$program['id']}/invite-candidates")
            ->assertOk()
            ->json('data');
        $this->assertTrue(collect($candidates)->contains(fn ($row) => (int) $row['id'] === $outsider->id));

        $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/members", [
                'creator_id' => $outsider->id,
                'level_id' => $program['levels'][0]['id'],
            ])
            ->assertOk()
            ->assertJsonPath('data.invites.0.creator_id', $outsider->id);

        $this->assertTrue($outsider->fresh()->isInCompanyPool($company->id));
    }

    public function test_only_admin_can_edit_and_publish_the_program_landing(): void
    {
        [$company, $user] = $this->companyUser();
        $admin = User::factory()->admin()->create();
        $program = $this->asUser($user)
            ->postJson('/api/creator-programs', ['template' => 'cricut_2027'])
            ->assertCreated()
            ->json('data');

        $this->asUser($user)
            ->patchJson("/api/creator-programs/{$program['id']}/landing", [
                'landing_title' => 'Entre no Creatorz',
            ])
            ->assertForbidden();

        $this->asUser($admin)
            ->patchJson("/api/creator-programs/{$program['id']}/landing", [
                'landing_title' => 'Entre no Creatorz',
                'landing_description' => 'Cadastre-se para o programa.',
                'landing_details' => 'Os níveis vão de Inspira a Estrelas.',
                'landing_cta_text' => 'Quero participar',
            ])
            ->assertOk()
            ->assertJsonPath('data.landing_title', 'Entre no Creatorz');

        $this->flushHeaders();
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/programs/'.$program['slug'].'/landing')->assertNotFound();

        $this->asUser($admin)
            ->postJson("/api/creator-programs/{$program['id']}/landing/publish")
            ->assertStatus(422);

        $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/publish")
            ->assertOk();

        $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/landing/publish")
            ->assertForbidden();

        $this->asUser($admin)
            ->postJson("/api/creator-programs/{$program['id']}/landing/publish")
            ->assertOk()
            ->assertJsonPath('data.landing_status', 'published');

        $this->flushHeaders();
        $this->app['auth']->forgetGuards();
        $landing = $this->getJson('/api/programs/'.$program['slug'].'/landing')
            ->assertOk()
            ->json('data');
        $this->assertSame('Entre no Creatorz', $landing['landing_title']);
        $this->assertSame('Os níveis vão de Inspira a Estrelas.', $landing['landing_details']);
        $this->assertCount(4, $landing['levels']);
        $this->assertArrayNotHasKey('criteria', $landing);
        $this->assertArrayNotHasKey('members_count', $landing['levels'][0]);
    }

    public function test_creator_can_apply_from_the_program_landing(): void
    {
        [$company, $user] = $this->companyUser();
        $admin = User::factory()->admin()->create();
        $program = $this->asUser($user)
            ->postJson('/api/creator-programs', ['template' => 'cricut_2027'])
            ->assertCreated()
            ->json('data');
        $this->asUser($user)->postJson("/api/creator-programs/{$program['id']}/publish")->assertOk();
        $this->asUser($admin)
            ->patchJson("/api/creator-programs/{$program['id']}/landing", [
                'landing_title' => 'Cricut Creatorz',
            ])
            ->assertOk();
        $this->asUser($admin)
            ->postJson("/api/creator-programs/{$program['id']}/landing/publish")
            ->assertOk();

        $registered = $this->postJson('/api/auth/register/creator', [
            'full_name' => 'Lia Landing',
            'artistic_name' => 'LiaLanding',
            'email' => 'lia.landing@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
            'whatsapp' => '11988887777',
            'city' => 'São Paulo',
            'state' => 'SP',
            'instagram' => 'lialanding',
            'category' => 'UGC Content',
            'lgpd_accepted' => true,
            'program_slug' => $program['slug'],
        ])->assertCreated();

        $creatorId = (int) $registered->json('user.creator.id');
        $this->assertDatabaseHas('creator_program_applications', [
            'creator_program_id' => $program['id'],
            'creator_id' => $creatorId,
            'status' => 'pending',
        ]);

        $manage = $this->asUser($user)
            ->getJson("/api/creator-programs/{$program['id']}")
            ->assertOk()
            ->json('data');
        $this->assertSame('LiaLanding', $manage['applications'][0]['artistic_name']);
        $this->assertSame('pending', $manage['applications'][0]['status']);

        $creatorUser = User::query()->where('email', 'lia.landing@example.com')->firstOrFail();
        $creatorView = $this->asUser($creatorUser)
            ->getJson("/api/creator-programs/{$program['id']}")
            ->assertForbidden();

        $this->flushHeaders();
        $this->app['auth']->forgetGuards();
        $public = $this->getJson('/api/programs/'.$program['slug'])
            ->assertOk()
            ->json('data');
        $this->assertArrayNotHasKey('applications', $public);

        $inviteId = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/members", [
                'creator_id' => $creatorId,
                'level_id' => $program['levels'][0]['id'],
            ])
            ->assertOk()
            ->json('data.invites.0.id');
        $this->assertNotEmpty($inviteId);
        $this->assertDatabaseHas('creator_program_applications', [
            'creator_program_id' => $program['id'],
            'creator_id' => $creatorId,
            'status' => 'invited',
        ]);

        $invitedView = $this->asUser($creatorUser)
            ->getJson("/api/creator-programs/{$program['id']}")
            ->assertOk()
            ->json('data');
        $this->assertArrayNotHasKey('applications', $invitedView);
    }

    public function test_company_can_customize_a_level_color(): void
    {
        [$company, $user] = $this->companyUser();
        $program = $this->asUser($user)
            ->postJson('/api/creator-programs', ['template' => 'cricut_2027'])
            ->assertCreated()
            ->json('data');

        $this->asUser($user)
            ->patchJson("/api/creator-programs/{$program['id']}/levels/{$program['levels'][0]['id']}", [
                'color' => '#123456',
            ])
            ->assertOk()
            ->assertJsonPath('data.levels.0.color', '#123456')
            ->assertJsonPath('data.levels.0.name', 'Inspira');
    }

    public function test_company_can_add_levels_and_customize_criteria_per_level(): void
    {
        [, $user] = $this->companyUser();
        $program = $this->asUser($user)
            ->postJson('/api/creator-programs', [
                'template' => 'custom',
                'name' => 'Programa em branco',
            ])
            ->assertCreated()
            ->json('data');

        $this->assertSame([], $program['levels']);

        $created = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/levels", [
                'name' => 'Base',
                'description' => 'Primeiro nível',
                'delivery_mode' => 'links',
            ])
            ->assertCreated()
            ->json('data');

        $this->assertSame('Base', $created['levels'][0]['name']);
        $this->assertSame([], $created['levels'][0]['criteria']);
        $baseId = (int) $created['levels'][0]['id'];

        $withCriterion = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/criteria", [
                'level_id' => $baseId,
                'name' => 'Vendas',
                'source' => 'coupon_orders',
                'target' => 2,
                'weight' => 40,
            ])
            ->assertCreated()
            ->json('data');

        $this->assertSame('Vendas', $withCriterion['levels'][0]['criteria'][0]['name']);
        $this->assertSame(40, $withCriterion['levels'][0]['criteria'][0]['weight']);

        $next = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/levels", [
                'name' => 'Destaque',
            ])
            ->assertCreated()
            ->json('data');

        $this->assertSame(['Base', 'Destaque'], array_column($next['levels'], 'name'));
        $this->assertSame('Vendas', $next['levels'][1]['criteria'][0]['name']);
        $this->assertNotSame($next['levels'][0]['criteria'][0]['id'], $next['levels'][1]['criteria'][0]['id']);

        $updated = $this->asUser($user)
            ->patchJson("/api/creator-programs/{$program['id']}/criteria/{$next['levels'][1]['criteria'][0]['id']}", [
                'name' => 'Vendas do destaque',
                'target' => 8,
                'weight' => 55,
            ])
            ->assertOk()
            ->json('data');

        $this->assertSame('Vendas', $updated['levels'][0]['criteria'][0]['name']);
        $this->assertSame(2, (int) $updated['levels'][0]['criteria'][0]['target']);
        $this->assertSame('Vendas do destaque', $updated['levels'][1]['criteria'][0]['name']);
        $this->assertSame(8, (int) $updated['levels'][1]['criteria'][0]['target']);
        $this->assertSame(55, $updated['levels'][1]['criteria'][0]['weight']);
    }

    public function test_level_categories_direct_briefings_and_challenges(): void
    {
        [$company, $user] = $this->companyUser();
        $user->companyUser()->update(['can_publish_without_approval' => true]);
        $ana = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Ana',
        ]);
        $bia = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Bia',
        ]);

        $program = $this->asUser($user)
            ->postJson('/api/creator-programs', [
                'template' => 'custom',
                'name' => 'Programa categorias',
            ])
            ->assertCreated()
            ->json('data');

        $withLevel = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/levels", [
                'name' => 'Creator',
            ])
            ->assertCreated()
            ->json('data');
        $levelId = (int) $withLevel['levels'][0]['id'];

        $otherLevel = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/levels", [
                'name' => 'Expert',
            ])
            ->assertCreated()
            ->json('data');
        $otherLevelId = (int) $otherLevel['levels'][1]['id'];

        $withCategory = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/levels/{$levelId}/categories", [
                'name' => 'Papelaria',
                'description' => 'Conteúdos de papelaria',
                'briefing' => 'Mostre o planner da semana.',
            ])
            ->assertCreated()
            ->json('data');

        $this->assertSame('Papelaria', $withCategory['levels'][0]['categories'][0]['name']);
        $this->assertSame('Mostre o planner da semana.', $withCategory['levels'][0]['categories'][0]['briefing']);
        $categoryId = (int) $withCategory['levels'][0]['categories'][0]['id'];

        $this->asUser($user)
            ->postJson('/api/campaigns', [
                'name' => 'Desafio papelaria',
                'is_barter' => true,
                'creator_program_level_id' => $levelId,
                'creator_program_level_category_id' => $categoryId,
            ])
            ->assertStatus(422);

        $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/publish")
            ->assertOk();

        $anaInvite = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/members", [
                'creator_id' => $ana->id,
                'level_id' => $levelId,
            ])
            ->assertOk()
            ->json('data.invites.0.id');
        $biaInvite = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/members", [
                'creator_id' => $bia->id,
                'level_id' => $otherLevelId,
            ])
            ->assertOk()
            ->json('data.invites.0.id');
        $this->asUser($ana->user)->postJson("/api/creator-program-invites/{$anaInvite}/accept")->assertOk();
        $this->asUser($bia->user)->postJson("/api/creator-program-invites/{$biaInvite}/accept")->assertOk();

        $categoryChallenge = $this->asUser($user)
            ->postJson('/api/campaigns', [
                'name' => 'Desafio papelaria',
                'is_barter' => true,
                'creator_program_level_id' => $levelId,
                'creator_program_level_category_id' => $categoryId,
                'briefing' => ['key_message' => 'Mostre o planner da semana.'],
            ])
            ->assertCreated()
            ->assertJsonPath('data.creator_program_level_id', $levelId)
            ->assertJsonPath('data.creator_program_level_category_id', $categoryId)
            ->assertJsonPath('data.program_level.category_name', 'Papelaria')
            ->json('data');

        $levelChallenge = $this->asUser($user)
            ->postJson('/api/campaigns', [
                'name' => 'Desafio do nível',
                'is_barter' => true,
                'creator_program_level_id' => $levelId,
            ])
            ->assertCreated()
            ->assertJsonPath('data.creator_program_level_category_id', null)
            ->json('data');

        $anaAvailable = collect($this->asUser($ana->user)->getJson('/api/campaigns/available')->assertOk()->json('data'))
            ->pluck('id')
            ->all();
        $biaAvailable = collect($this->asUser($bia->user)->getJson('/api/campaigns/available')->assertOk()->json('data'))
            ->pluck('id')
            ->all();

        $this->assertContains((int) $categoryChallenge['id'], $anaAvailable);
        $this->assertContains((int) $levelChallenge['id'], $anaAvailable);
        $this->assertNotContains((int) $categoryChallenge['id'], $biaAvailable);
        $this->assertNotContains((int) $levelChallenge['id'], $biaAvailable);

        $this->asUser($bia->user)
            ->getJson('/api/campaigns/'.$categoryChallenge['id'])
            ->assertForbidden();

        $shown = $this->asUser($user)
            ->getJson("/api/creator-programs/{$program['id']}")
            ->assertOk()
            ->json('data');
        $this->assertSame('Desafio do nível', $shown['levels'][0]['challenges'][0]['name']);
        $this->assertSame('Desafio papelaria', $shown['levels'][0]['categories'][0]['challenges'][0]['name']);
    }

    /**
     * @return array{0: Company, 1: User}
     */
    private function companyUser(): array
    {
        $company = Company::factory()->active()->create();
        $user = User::factory()->company()->create();
        CompanyUser::factory()->active()->create([
            'user_id' => $user->id,
            'company_id' => $company->id,
        ]);

        return [$company, $user];
    }

    private function asUser(User $user): static
    {
        $this->flushHeaders();
        $this->app['auth']->forgetGuards();

        return $this->withToken($user->createToken('auth')->plainTextToken);
    }
}
