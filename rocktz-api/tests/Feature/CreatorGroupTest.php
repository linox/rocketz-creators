<?php

namespace Tests\Feature;

use App\Enums\CampaignStatus;
use App\Models\Campaign;
use App\Models\CampaignCreator;
use App\Models\CampaignCreatorContent;
use App\Models\CampaignDemand;
use App\Models\Company;
use App\Models\CompanyUser;
use App\Models\Creator;
use App\Models\CreatorContractAcceptance;
use App\Models\CreatorGroup;
use App\Models\CreatorGroupScore;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CreatorGroupTest extends TestCase
{
    use RefreshDatabase;

    public function test_company_manages_groups_and_only_pool_creators_can_join(): void
    {
        $company = Company::factory()->active()->create();
        $user = User::factory()->company()->create();
        CompanyUser::factory()->active()->create([
            'user_id' => $user->id,
            'company_id' => $company->id,
        ]);
        $member = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
        ]);
        $outsider = Creator::factory()->active()->create();

        $created = $this->asUser($user)
            ->postJson('/api/creator-groups', [
                'name' => 'Micro beleza',
                'description' => 'Beleza até 100 mil',
            ])
            ->assertCreated()
            ->assertJsonPath('data.name', 'Micro beleza')
            ->assertJsonPath('data.company_id', $company->id)
            ->assertJsonPath('data.position', 1)
            ->assertJsonCount(0, 'data.benefits')
            ->assertJsonCount(0, 'data.criteria');

        $groupId = (int) $created->json('data.id');

        $this->asUser($user)
            ->postJson("/api/creator-groups/{$groupId}/members", ['creator_id' => $member->id])
            ->assertOk()
            ->assertJsonPath('data.members_count', 1);

        $this->asUser($user)
            ->postJson("/api/creator-groups/{$groupId}/members", ['creator_id' => $outsider->id])
            ->assertStatus(422);

        $other = User::factory()->company()->create();
        $otherCompany = Company::factory()->active()->create();
        CompanyUser::factory()->active()->create([
            'user_id' => $other->id,
            'company_id' => $otherCompany->id,
        ]);
        $this->asUser($other)
            ->patchJson("/api/creator-groups/{$groupId}", ['name' => 'Invadido'])
            ->assertForbidden();
    }

    public function test_campaign_can_target_a_group_and_a_network_size(): void
    {
        $campaign = Campaign::factory()->create([
            'is_barter' => true,
            'is_secret' => false,
            'status' => CampaignStatus::Briefing,
            'min_followers' => 10001,
            'max_followers' => 100000,
        ]);
        $group = CreatorGroup::factory()->create([
            'company_id' => $campaign->company_id,
            'name' => 'Micro beleza',
        ]);
        $campaign->creatorGroups()->attach($group->id);

        $inside = $this->applicant([
            'invited_by_company_id' => $campaign->company_id,
            'metrics' => ['instagram_followers' => 40000, 'tiktok_followers' => 8000],
        ]);
        $wrongSize = $this->applicant([
            'invited_by_company_id' => $campaign->company_id,
            'metrics' => ['instagram_followers' => 5000, 'tiktok_followers' => 250000],
        ]);
        $outside = $this->applicant([
            'metrics' => ['instagram_followers' => 40000],
        ]);
        $group->creators()->attach($inside->id);
        $group->creators()->attach($wrongSize->id);

        $this->assertTrue($this->seesCampaign($inside, $campaign));
        $this->assertFalse($this->seesCampaign($wrongSize, $campaign));
        $this->assertFalse($this->seesCampaign($outside, $campaign));

        $this->asUser($outside->user)
            ->postJson("/api/campaigns/{$campaign->id}/apply", ['notes' => 'Quero'])
            ->assertForbidden()
            ->assertJsonPath('message', __('auth.campaign_group_restricted'));

        $this->asUser($wrongSize->user)
            ->postJson("/api/campaigns/{$campaign->id}/apply", ['notes' => 'Quero'])
            ->assertForbidden()
            ->assertJsonPath('message', __('auth.campaign_network_restricted'));

        $admin = User::factory()->admin()->create();
        $otherGroup = CreatorGroup::factory()->create();
        $this->asUser($admin)
            ->patchJson("/api/campaigns/{$campaign->id}", [
                'creator_group_ids' => [$otherGroup->id],
            ])
            ->assertStatus(422);

        $this->asUser($inside->user)
            ->postJson("/api/campaigns/{$campaign->id}/apply", ['notes' => 'Quero'])
            ->assertCreated();
    }

    public function test_benefit_level_is_exclusive_and_keeps_an_evaluation(): void
    {
        $company = Company::factory()->active()->create();
        $user = User::factory()->company()->create();
        CompanyUser::factory()->active()->create([
            'user_id' => $user->id,
            'company_id' => $company->id,
        ]);
        $member = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
        ]);
        $admin = User::factory()->admin()->create();

        $base = $this->asUser($user)
            ->postJson('/api/creator-groups', [
                'name' => 'Prata',
                'benefits' => [
                    ['title' => 'Cupom de 10%', 'description' => 'Nas campanhas da marca'],
                ],
                'criteria' => [
                    ['name' => 'Entrega no prazo', 'max_score' => 5],
                ],
            ])
            ->assertCreated()
            ->assertJsonPath('data.position', 1)
            ->assertJsonPath('data.benefits.0.title', 'Cupom de 10%')
            ->json('data');

        $gold = $this->asUser($admin)
            ->postJson('/api/creator-groups', [
                'company_id' => $company->id,
                'name' => 'Ouro',
            ])
            ->assertCreated()
            ->assertJsonPath('data.position', 2)
            ->json('data');

        $this->asUser($user)
            ->postJson("/api/creator-groups/{$base['id']}/members", ['creator_id' => $member->id])
            ->assertOk();

        $criterionId = (int) $base['criteria'][0]['id'];
        $this->asUser($user)
            ->putJson("/api/creator-groups/{$base['id']}/members/{$member->id}/evaluation", [
                'note' => 'Entrega constante',
                'scores' => [
                    ['criterion_id' => $criterionId, 'score' => 4],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('data.creators.0.evaluation.note', 'Entrega constante')
            ->assertJsonPath('data.creators.0.evaluation.scores.0.score', 4);

        $this->asUser($user)
            ->putJson("/api/creator-groups/{$base['id']}/members/{$member->id}/evaluation", [
                'note' => 'Acima do máximo',
                'scores' => [
                    ['criterion_id' => $criterionId, 'score' => 6],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonPath('message', __('auth.benefit_level_score_invalid'));

        $this->asUser($admin)
            ->postJson("/api/creator-groups/{$gold['id']}/members", ['creator_id' => $member->id])
            ->assertOk()
            ->assertJsonPath('data.members_count', 1);

        $this->assertDatabaseMissing('creator_group_members', [
            'creator_group_id' => $base['id'],
            'creator_id' => $member->id,
        ]);
        $this->assertSame(0, CreatorGroupScore::query()->where('creator_group_id', $base['id'])->count());

        $this->asUser($user)
            ->putJson("/api/creator-groups/{$base['id']}/members/{$member->id}/evaluation", [
                'note' => 'Fora do nível',
                'scores' => [],
            ])
            ->assertStatus(422);

        $listed = $this->asUser($user)
            ->getJson('/api/creator-groups?company_id='.$company->id)
            ->assertOk()
            ->json('data');
        $this->assertSame(['Prata', 'Ouro'], array_column($listed, 'name'));

        $this->asUser($user)
            ->patchJson("/api/creator-groups/{$gold['id']}", ['position' => 1])
            ->assertOk()
            ->assertJsonPath('data.position', 1);

        $reordered = $this->asUser($user)
            ->getJson('/api/creator-groups?company_id='.$company->id)
            ->assertOk()
            ->json('data');
        $this->assertSame(['Ouro', 'Prata'], array_column($reordered, 'name'));
    }

    public function test_level_challenge_stays_limited_to_that_level(): void
    {
        $company = Company::factory()->active()->create();
        $user = User::factory()->company()->create();
        CompanyUser::factory()->active()->create([
            'user_id' => $user->id,
            'company_id' => $company->id,
        ]);
        $level = CreatorGroup::factory()->create([
            'company_id' => $company->id,
            'name' => 'Ouro',
        ]);
        $otherLevel = CreatorGroup::factory()->create();

        $created = $this->asUser($user)
            ->postJson('/api/campaigns', [
                'name' => 'Desafio de reels',
                'is_barter' => true,
                'creator_group_id' => $level->id,
            ])
            ->assertCreated()
            ->assertJsonPath('data.creator_group_id', $level->id)
            ->assertJsonPath('data.level.name', 'Ouro')
            ->assertJsonPath('data.creator_groups.0.id', $level->id);

        $campaignId = (int) $created->json('data.id');

        $this->asUser($user)
            ->getJson('/api/creator-groups')
            ->assertOk()
            ->assertJsonPath('data.0.challenges.0.name', 'Desafio de reels');

        $this->asUser($user)
            ->patchJson("/api/campaigns/{$campaignId}", [
                'creator_group_ids' => [],
            ])
            ->assertOk()
            ->assertJsonPath('data.creator_group_id', $level->id)
            ->assertJsonPath('data.creator_groups.0.id', $level->id);

        $this->asUser($user)
            ->postJson('/api/campaigns', [
                'name' => 'Desafio de outra empresa',
                'is_barter' => true,
                'creator_group_id' => $otherLevel->id,
            ])
            ->assertStatus(422);
    }

    public function test_points_move_a_creator_up_when_the_level_target_is_reached(): void
    {
        $company = Company::factory()->active()->create();
        $user = User::factory()->company()->create();
        CompanyUser::factory()->active()->create([
            'user_id' => $user->id,
            'company_id' => $company->id,
        ]);
        $base = CreatorGroup::factory()->create([
            'company_id' => $company->id,
            'name' => 'Prata',
            'position' => 1,
            'points_required' => 0,
        ]);
        $gold = CreatorGroup::factory()->create([
            'company_id' => $company->id,
            'name' => 'Ouro',
            'position' => 2,
            'points_required' => 10,
        ]);
        $climber = Creator::factory()->active()->create(['invited_by_company_id' => $company->id]);
        $steady = Creator::factory()->active()->create(['invited_by_company_id' => $company->id]);
        $senior = Creator::factory()->active()->create(['invited_by_company_id' => $company->id]);
        $newcomer = Creator::factory()->active()->create(['invited_by_company_id' => $company->id]);
        $quiet = Creator::factory()->active()->create(['invited_by_company_id' => $company->id]);
        $base->creators()->attach([$climber->id, $steady->id]);
        $gold->creators()->attach($senior->id);
        $criterion = $base->criteria()->create([
            'name' => 'Entrega no prazo',
            'max_score' => 5,
            'position' => 1,
        ]);
        CreatorGroupScore::query()->create([
            'creator_group_id' => $base->id,
            'creator_id' => $climber->id,
            'creator_group_criterion_id' => $criterion->id,
            'score' => 4,
        ]);

        $campaign = Campaign::factory()->create([
            'company_id' => $company->id,
            'is_barter' => true,
        ]);
        $this->publish($campaign, $climber, ['likes' => 10], ['likes' => 100]);
        $this->publish($campaign, $steady, ['likes' => 3]);
        $this->publish($campaign, $newcomer, ['likes' => 10]);
        $this->publish($campaign, $quiet, ['likes' => 3]);
        $this->publish(Campaign::factory()->create(['is_barter' => true]), $steady, ['likes' => 1000]);

        $listed = $this->asUser($user)
            ->getJson('/api/creator-groups')
            ->assertOk()
            ->assertJsonPath('program.points_per_like', 1)
            ->assertJsonPath('program.points_per_comment', 2)
            ->json('data');
        $prata = collect($listed)->firstWhere('name', 'Prata');
        $this->assertSame(10, collect($prata['creators'])->firstWhere('id', $climber->id)['points']);
        $this->assertSame(3, collect($prata['creators'])->firstWhere('id', $steady->id)['points']);

        $other = User::factory()->company()->create();
        $otherCompany = Company::factory()->active()->create();
        CompanyUser::factory()->active()->create([
            'user_id' => $other->id,
            'company_id' => $otherCompany->id,
        ]);
        $weights = [
            'points_per_like' => 1,
            'points_per_comment' => 2,
            'points_per_share' => 1,
            'points_per_view' => 0,
            'points_per_engagement' => 1,
        ];
        $this->asUser($other)
            ->patchJson("/api/companies/{$company->id}/level-program", $weights)
            ->assertForbidden();

        $this->asUser($user)
            ->patchJson("/api/companies/{$company->id}/level-program", $weights)
            ->assertOk()
            ->assertJsonPath('program.points_per_like', 1);

        $applied = $this->asUser($user)
            ->postJson("/api/companies/{$company->id}/level-program/apply")
            ->assertOk()
            ->assertJsonPath('moved', 2)
            ->json('data');

        $goldIds = collect([$senior->id, $climber->id, $newcomer->id])->sort()->values()->all();
        $this->assertSame(
            $goldIds,
            collect(collect($applied)->firstWhere('name', 'Ouro')['creators'])->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all(),
        );
        $this->assertSame([$steady->id], collect(collect($applied)->firstWhere('name', 'Prata')['creators'])->pluck('id')->all());
        $this->assertDatabaseMissing('creator_group_members', [
            'creator_group_id' => $base->id,
            'creator_id' => $climber->id,
        ]);
        $this->assertDatabaseMissing('creator_group_members', [
            'creator_id' => $quiet->id,
        ]);
        $this->assertSame(0, CreatorGroupScore::query()->where('creator_id', $climber->id)->count());
        $this->assertDatabaseHas('creator_group_members', [
            'creator_group_id' => $gold->id,
            'creator_id' => $senior->id,
        ]);
    }

    public function test_quality_scores_add_points_and_stay_when_the_creator_moves_up(): void
    {
        $company = Company::factory()->active()->create();
        $user = User::factory()->company()->create();
        CompanyUser::factory()->active()->create([
            'user_id' => $user->id,
            'company_id' => $company->id,
        ]);
        $base = CreatorGroup::factory()->create([
            'company_id' => $company->id,
            'name' => 'Prata',
            'position' => 1,
            'points_required' => 0,
        ]);
        $gold = CreatorGroup::factory()->create([
            'company_id' => $company->id,
            'name' => 'Ouro',
            'position' => 2,
            'points_required' => 10,
        ]);
        $ready = Creator::factory()->active()->create(['invited_by_company_id' => $company->id]);
        $short = Creator::factory()->active()->create(['invited_by_company_id' => $company->id]);
        $base->creators()->attach([$ready->id, $short->id]);

        $program = $this->asUser($user)
            ->getJson('/api/creator-groups')
            ->assertOk()
            ->json('program');
        $this->assertSame(
            ['video_quality', 'creativity', 'camera', 'equipment'],
            array_column($program['qualities'], 'key'),
        );
        $video = collect($program['qualities'])->firstWhere('key', 'video_quality');
        $this->assertSame(5, $video['max_score']);
        $this->assertSame(2, $video['points']);

        $this->asUser($user)
            ->putJson("/api/creator-groups/{$base->id}/members/{$ready->id}/evaluation", [
                'note' => 'Vídeo forte',
                'scores' => [],
                'qualities' => [
                    ['quality_id' => $video['id'], 'score' => 5],
                ],
            ])
            ->assertOk();

        $this->assertDatabaseHas('creator_group_members', [
            'creator_group_id' => $gold->id,
            'creator_id' => $ready->id,
        ]);
        $this->assertDatabaseMissing('creator_group_members', [
            'creator_group_id' => $base->id,
            'creator_id' => $ready->id,
        ]);
        $this->assertDatabaseHas('company_level_quality_scores', [
            'company_level_quality_id' => $video['id'],
            'creator_id' => $ready->id,
            'score' => 5,
        ]);

        $this->asUser($user)
            ->putJson("/api/creator-groups/{$base->id}/members/{$short->id}/evaluation", [
                'scores' => [],
                'qualities' => [
                    ['quality_id' => $video['id'], 'score' => 2],
                ],
            ])
            ->assertOk();

        $listed = $this->asUser($user)->getJson('/api/creator-groups')->assertOk()->json('data');
        $prata = collect($listed)->firstWhere('name', 'Prata');
        $ouro = collect($listed)->firstWhere('name', 'Ouro');
        $this->assertSame(4, collect($prata['creators'])->firstWhere('id', $short->id)['points']);
        $this->assertSame(10, collect($ouro['creators'])->firstWhere('id', $ready->id)['points']);
        $this->assertSame(5, collect($ouro['creators'])->firstWhere('id', $ready->id)['quality_scores'][0]['score']);

        $this->asUser($user)
            ->putJson("/api/creator-groups/{$gold->id}/members/{$ready->id}/evaluation", [
                'scores' => [],
                'qualities' => [
                    ['quality_id' => $video['id'], 'score' => 6],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonPath('message', __('auth.benefit_level_score_invalid'));
    }

    private function seesCampaign(Creator $creator, Campaign $campaign): bool
    {
        $available = $this->asUser($creator->user)
            ->getJson('/api/campaigns/available')
            ->assertOk()
            ->json('data');

        return collect($available)->contains(fn ($row) => (int) $row['id'] === $campaign->id);
    }

    private function asUser(User $user): static
    {
        $this->flushHeaders();
        $this->app['auth']->forgetGuards();

        return $this->withToken($user->createToken('auth')->plainTextToken);
    }

    /**
     * @param  array<string, mixed>  $attrs
     */
    private function applicant(array $attrs = []): Creator
    {
        $creator = Creator::factory()->active()->create([
            'country' => 'BR',
            ...$attrs,
        ]);
        CreatorContractAcceptance::factory()->valid()->create([
            'creator_id' => $creator->id,
            'full_name' => $creator->full_name,
            'email' => $creator->user?->email,
        ]);

        return $creator->load('user');
    }

    /**
     * @param  array<string, int>  $metrics
     * @param  array<string, int>|null  $ignoredContent
     */
    private function publish(Campaign $campaign, Creator $creator, array $metrics, ?array $ignoredContent = null): void
    {
        $participation = CampaignCreator::factory()->create([
            'campaign_id' => $campaign->id,
            'creator_id' => $creator->id,
        ]);
        CampaignDemand::query()->create([
            'campaign_creator_id' => $participation->id,
            'content_type' => 'reel',
            'position' => 1,
            'metrics' => $metrics,
        ]);
        if ($ignoredContent !== null) {
            CampaignCreatorContent::query()->create([
                'campaign_creator_id' => $participation->id,
                'metrics' => $ignoredContent,
            ]);
        }
    }
}
