<?php

namespace Tests\Feature;

use App\Enums\CampaignStatus;
use App\Models\Campaign;
use App\Models\Company;
use App\Models\CompanyLandingPage;
use App\Models\CompanyLevelQuality;
use App\Models\CompanyLevelQualityScore;
use App\Models\CompanyUser;
use App\Models\Creator;
use App\Models\CreatorGroup;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CompanyProgramTest extends TestCase
{
    use RefreshDatabase;

    public function test_program_page_shows_levels_and_the_signed_in_creator_progress(): void
    {
        $page = CompanyLandingPage::factory()->published()->create([
            'slug' => 'aurora',
            'display_name' => 'Aurora',
        ]);
        $company = $page->company;
        CreatorGroup::factory()->create([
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
        Campaign::factory()->create([
            'company_id' => $company->id,
            'creator_group_id' => $gold->id,
            'name' => 'Desafio público',
            'is_barter' => true,
            'is_secret' => false,
            'status' => CampaignStatus::Briefing,
        ]);
        Campaign::factory()->create([
            'company_id' => $company->id,
            'creator_group_id' => $gold->id,
            'name' => 'Desafio secreto',
            'is_barter' => true,
            'is_secret' => true,
            'status' => CampaignStatus::Briefing,
        ]);

        $guest = $this->getJson('/api/landings/aurora/program')
            ->assertOk()
            ->assertJsonPath('data.brand.display_name', 'Aurora')
            ->assertJsonPath('data.viewer', null)
            ->assertJsonPath('data.preview', false)
            ->json('data');
        $this->assertSame(['Prata', 'Ouro'], array_column($guest['levels'], 'name'));
        $this->assertSame(['Desafio público'], array_column($guest['levels'][1]['challenges'], 'name'));
        $this->assertSame(
            ['video_quality', 'creativity', 'camera', 'equipment'],
            array_column($guest['qualities'], 'key'),
        );

        $creator = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Ana',
        ]);
        $video = CompanyLevelQuality::query()->where('company_id', $company->id)->where('key', 'video_quality')->firstOrFail();
        CompanyLevelQualityScore::query()->create([
            'company_level_quality_id' => $video->id,
            'creator_id' => $creator->id,
            'score' => 5,
        ]);

        $viewer = $this->withToken($creator->user->createToken('auth')->plainTextToken)
            ->getJson('/api/landings/aurora/program')
            ->assertOk()
            ->json('data.viewer');

        $this->assertSame('Ana', $viewer['artistic_name']);
        $this->assertSame(10, $viewer['points']);
        $this->assertSame($gold->id, $viewer['level_id']);
        $this->assertSame(5, $viewer['quality_scores'][0]['score']);
        $this->assertDatabaseHas('creator_group_members', [
            'creator_group_id' => $gold->id,
            'creator_id' => $creator->id,
        ]);
    }

    public function test_unpublished_program_is_hidden(): void
    {
        CompanyLandingPage::factory()->create(['slug' => 'rascunho']);

        $this->getJson('/api/landings/rascunho/program')->assertNotFound();
    }

    public function test_the_company_can_preview_its_draft_program(): void
    {
        $page = CompanyLandingPage::factory()->create([
            'slug' => 'rascunho',
            'display_name' => 'Rascunho',
        ]);
        $owner = User::factory()->company()->create();
        CompanyUser::factory()->active()->create([
            'user_id' => $owner->id,
            'company_id' => $page->company_id,
        ]);
        $other = User::factory()->company()->create();
        $otherCompany = Company::factory()->active()->create();
        CompanyUser::factory()->active()->create([
            'user_id' => $other->id,
            'company_id' => $otherCompany->id,
        ]);

        $this->withToken($owner->createToken('auth')->plainTextToken)
            ->getJson('/api/landings/rascunho/program')
            ->assertOk()
            ->assertJsonPath('data.preview', true)
            ->assertJsonPath('data.brand.display_name', 'Rascunho');

        $this->flushHeaders();
        $this->app['auth']->forgetGuards();

        $this->withToken($other->createToken('auth')->plainTextToken)
            ->getJson('/api/landings/rascunho/program')
            ->assertNotFound();
    }
}
