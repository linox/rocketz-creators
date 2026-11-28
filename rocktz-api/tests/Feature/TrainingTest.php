<?php

namespace Tests\Feature;

use App\Enums\ApplicationStatus;
use App\Enums\CampaignStatus;
use App\Enums\TrainingStatus;
use App\Models\Campaign;
use App\Models\CampaignCreator;
use App\Models\Company;
use App\Models\CompanyUser;
use App\Models\Creator;
use App\Models\CreatorContractAcceptance;
use App\Models\RecurringContract;
use App\Models\Training;
use App\Models\TrainingAssignment;
use App\Models\TrainingLesson;
use App\Models\TrainingModule;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TrainingTest extends TestCase
{
    use RefreshDatabase;

    public function test_company_manages_only_its_own_training_and_creators_do_not_see_drafts(): void
    {
        $company = Company::factory()->active()->create();
        $other = Company::factory()->active()->create();
        $owner = $this->companyUser($company);
        $stranger = $this->companyUser($other);
        $creator = $this->applicant($company);

        $created = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/trainings', [
                'title' => 'Boas-vindas',
                'description' => 'Como a marca funciona',
                'has_quiz' => false,
            ])
            ->assertCreated()
            ->json('data');

        $this->actingAs($stranger, 'sanctum')
            ->patchJson("/api/trainings/{$created['id']}", ['title' => 'Invadido'])
            ->assertForbidden();

        $this->actingAs($creator->user, 'sanctum')
            ->getJson('/api/trainings')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $this->actingAs($creator->user, 'sanctum')
            ->getJson("/api/trainings/{$created['id']}")
            ->assertNotFound();

        $module = $this->actingAs($owner, 'sanctum')
            ->postJson("/api/trainings/{$created['id']}/modules", ['title' => 'Módulo 1'])
            ->assertOk()
            ->json('data.modules.0');

        $this->actingAs($owner, 'sanctum')
            ->postJson("/api/training-modules/{$module['id']}/lessons", [
                'title' => 'Aula 1',
                'body' => 'Leia com atenção',
            ])
            ->assertOk();

        $this->actingAs($owner, 'sanctum')
            ->postJson("/api/trainings/{$created['id']}/assignments", [
                'creator_id' => $creator->id,
                'required' => true,
            ])
            ->assertOk();

        $this->actingAs($owner, 'sanctum')
            ->patchJson("/api/trainings/{$created['id']}", ['status' => TrainingStatus::Published->value])
            ->assertOk()
            ->assertJsonPath('data.status', TrainingStatus::Published->value);

        $visible = $this->actingAs($creator->user, 'sanctum')
            ->getJson('/api/trainings')
            ->assertOk()
            ->json('data');
        $this->assertCount(1, $visible);
        $this->assertSame($created['id'], $visible[0]['id']);

        $outsider = $this->applicant($other);
        $this->actingAs($outsider->user, 'sanctum')
            ->getJson('/api/trainings')
            ->assertOk()
            ->assertJsonCount(0, 'data');
        $this->actingAs($outsider->user, 'sanctum')
            ->getJson("/api/trainings/{$created['id']}")
            ->assertForbidden();
    }

    public function test_video_lesson_completes_at_the_watch_threshold(): void
    {
        [$creator, $lesson] = $this->publishedLesson(video: true);

        $this->actingAs($creator->user, 'sanctum')
            ->postJson("/api/training-lessons/{$lesson->id}/progress", ['percent' => 89])
            ->assertOk()
            ->assertJsonPath('data.modules.0.lessons.0.progress_percent', 89)
            ->assertJsonPath('data.modules.0.lessons.0.completed_at', null);

        $this->actingAs($creator->user, 'sanctum')
            ->postJson("/api/training-lessons/{$lesson->id}/progress", ['percent' => 90])
            ->assertOk()
            ->assertJsonPath('data.progress.participation_percent', 100)
            ->assertJsonPath('data.progress.approved', true);

        $viewers = $this->actingAs(User::factory()->admin()->create(), 'sanctum')
            ->getJson("/api/training-lessons/{$lesson->id}/viewers")
            ->assertOk()
            ->json('data');
        $this->assertSame($creator->id, $viewers[0]['creator_id']);
        $this->assertNotNull($viewers[0]['completed_at']);
    }

    public function test_quiz_below_the_cutoff_does_not_approve(): void
    {
        $company = Company::factory()->active()->create();
        $owner = $this->companyUser($company);
        $creator = $this->applicant($company);
        $training = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/trainings', [
                'title' => 'Prova da marca',
                'has_quiz' => true,
                'quiz_passing_score' => 70,
            ])
            ->assertCreated()
            ->json('data');

        $moduleId = $this->actingAs($owner, 'sanctum')
            ->postJson("/api/trainings/{$training['id']}/modules", ['title' => 'Módulo'])
            ->assertOk()
            ->json('data.modules.0.id');
        $lessonId = $this->actingAs($owner, 'sanctum')
            ->postJson("/api/training-modules/{$moduleId}/lessons", ['title' => 'Leitura', 'body' => 'Texto'])
            ->assertOk()
            ->json('data.modules.0.lessons.0.id');

        $this->actingAs($owner, 'sanctum')
            ->putJson("/api/trainings/{$training['id']}/questions", [
                'questions' => [
                    [
                        'prompt' => 'Primeira',
                        'options' => [
                            ['label' => 'Certa', 'is_correct' => true],
                            ['label' => 'Errada', 'is_correct' => false],
                        ],
                    ],
                    [
                        'prompt' => 'Segunda',
                        'options' => [
                            ['label' => 'Certa', 'is_correct' => true],
                            ['label' => 'Errada', 'is_correct' => false],
                        ],
                    ],
                ],
            ])
            ->assertOk();

        $this->actingAs($owner, 'sanctum')
            ->postJson("/api/trainings/{$training['id']}/assignments", [
                'creator_id' => $creator->id,
                'required' => true,
            ])
            ->assertOk();
        $this->actingAs($owner, 'sanctum')
            ->patchJson("/api/trainings/{$training['id']}", ['status' => 'published'])
            ->assertOk();

        $player = $this->actingAs($creator->user, 'sanctum')
            ->getJson("/api/trainings/{$training['id']}")
            ->assertOk()
            ->json('data');
        $this->assertArrayNotHasKey('is_correct', $player['questions'][0]['options'][0]);

        $this->actingAs($creator->user, 'sanctum')
            ->postJson("/api/training-lessons/{$lessonId}/progress", ['mark_complete' => true])
            ->assertOk();

        $wrong = $player['questions'];
        $failed = $this->actingAs($creator->user, 'sanctum')
            ->postJson("/api/trainings/{$training['id']}/quiz", [
                'answers' => [
                    ['question_id' => $wrong[0]['id'], 'option_id' => $wrong[0]['options'][1]['id']],
                    ['question_id' => $wrong[1]['id'], 'option_id' => $wrong[1]['options'][0]['id']],
                ],
            ])
            ->assertOk()
            ->json('data');
        $this->assertSame(50, $failed['latest_attempt']['score_percent']);
        $this->assertFalse($failed['latest_attempt']['passed']);
        $this->assertFalse($failed['progress']['approved']);
        $this->assertTrue($failed['latest_attempt']['answers'][0]['correct'] === false);

        $campaign = Campaign::factory()->create([
            'company_id' => $company->id,
            'status' => CampaignStatus::Briefing,
            'is_secret' => false,
        ]);
        $this->actingAs($creator->user, 'sanctum')
            ->postJson("/api/campaigns/{$campaign->id}/apply")
            ->assertForbidden()
            ->assertJsonPath('message', __('training.blocked', ['name' => 'Prova da marca']));

        $passed = $this->actingAs($creator->user, 'sanctum')
            ->postJson("/api/trainings/{$training['id']}/quiz", [
                'answers' => [
                    ['question_id' => $wrong[0]['id'], 'option_id' => $wrong[0]['options'][0]['id']],
                    ['question_id' => $wrong[1]['id'], 'option_id' => $wrong[1]['options'][0]['id']],
                ],
            ])
            ->assertOk()
            ->json('data');
        $this->assertTrue($passed['progress']['approved']);

        $this->actingAs($creator->user, 'sanctum')
            ->postJson("/api/campaigns/{$campaign->id}/apply")
            ->assertCreated();
    }

    public function test_required_creator_is_blocked_from_campaigns_and_recurring_until_approved(): void
    {
        $company = Company::factory()->active()->create();
        $owner = $this->companyUser($company);
        $required = $this->applicant($company);
        $free = $this->applicant($company);
        $optional = $this->applicant($company);
        $training = $this->course($company, $required, required: true);
        TrainingAssignment::query()->create([
            'training_id' => $training->id,
            'creator_id' => $optional->id,
            'required' => false,
        ]);

        $campaign = Campaign::factory()->create([
            'company_id' => $company->id,
            'status' => CampaignStatus::Briefing,
            'is_secret' => false,
        ]);

        $this->actingAs($required->user, 'sanctum')
            ->postJson("/api/campaigns/{$campaign->id}/apply")
            ->assertForbidden()
            ->assertJsonPath('message', __('training.blocked', ['name' => $training->title]));

        $this->actingAs($free->user, 'sanctum')
            ->postJson("/api/campaigns/{$campaign->id}/apply")
            ->assertCreated();

        $this->actingAs($optional->user, 'sanctum')
            ->postJson("/api/campaigns/{$campaign->id}/apply")
            ->assertCreated();

        $admin = User::factory()->admin()->create();
        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/campaigns/{$campaign->id}/assign", [
                'creator_id' => $required->id,
                'invite' => true,
            ])
            ->assertForbidden();

        CampaignCreator::factory()->invited()->create([
            'campaign_id' => $campaign->id,
            'creator_id' => $required->id,
        ]);
        $this->actingAs($required->user, 'sanctum')
            ->postJson("/api/campaigns/{$campaign->id}/invitation", ['decision' => 'accept'])
            ->assertForbidden()
            ->assertJsonPath('message', __('training.blocked', ['name' => $training->title]));
        $this->assertSame(
            ApplicationStatus::Invited,
            CampaignCreator::query()->where('creator_id', $required->id)->firstOrFail()->application_status,
        );

        $contract = RecurringContract::factory()->create([
            'company_id' => $company->id,
        ]);
        $this->actingAs($owner, 'sanctum')
            ->postJson("/api/recurring-contracts/{$contract->id}/creators", [
                'creator_id' => $required->id,
            ])
            ->assertForbidden()
            ->assertJsonPath('message', __('training.blocked', ['name' => $training->title]));
        $this->assertDatabaseMissing('recurring_contract_creators', [
            'recurring_contract_id' => $contract->id,
            'creator_id' => $required->id,
        ]);

        $other = Company::factory()->active()->create();
        $elsewhere = Campaign::factory()->create([
            'company_id' => $other->id,
            'status' => CampaignStatus::Briefing,
            'is_secret' => false,
        ]);
        $this->actingAs($required->user, 'sanctum')
            ->postJson("/api/campaigns/{$elsewhere->id}/apply")
            ->assertCreated();
    }

    public function test_draft_training_does_not_block(): void
    {
        $company = Company::factory()->active()->create();
        $creator = $this->applicant($company);
        $training = $this->course($company, $creator, required: true);
        $training->update(['status' => TrainingStatus::Draft]);

        $campaign = Campaign::factory()->create([
            'company_id' => $company->id,
            'status' => CampaignStatus::Briefing,
            'is_secret' => false,
        ]);

        $this->actingAs($creator->user, 'sanctum')
            ->postJson("/api/campaigns/{$campaign->id}/apply")
            ->assertCreated();
    }

    private function companyUser(Company $company): User
    {
        $user = User::factory()->company()->create();
        CompanyUser::factory()->active()->create([
            'user_id' => $user->id,
            'company_id' => $company->id,
        ]);

        return $user;
    }

    private function applicant(Company $company): Creator
    {
        $creator = Creator::factory()->active()->create([
            'country' => 'BR',
            'invited_by_company_id' => $company->id,
        ]);
        CreatorContractAcceptance::factory()->valid()->create([
            'creator_id' => $creator->id,
            'full_name' => $creator->full_name,
            'email' => $creator->user?->email,
        ]);

        return $creator->load('user');
    }

    /**
     * @return array{0: Creator, 1: TrainingLesson}
     */
    private function publishedLesson(bool $video): array
    {
        $company = Company::factory()->active()->create();
        $creator = $this->applicant($company);
        $training = $this->course($company, $creator, required: true, video: $video);

        return [$creator, $training->modules()->firstOrFail()->lessons()->firstOrFail()];
    }

    private function course(Company $company, Creator $creator, bool $required, bool $video = false): Training
    {
        $training = Training::query()->create([
            'company_id' => $company->id,
            'title' => 'Onboarding '.$company->id,
            'description' => null,
            'status' => TrainingStatus::Published,
            'has_quiz' => false,
            'quiz_passing_score' => null,
        ]);
        $module = TrainingModule::query()->create([
            'training_id' => $training->id,
            'title' => 'Módulo',
            'position' => 1,
        ]);
        $module->lessons()->create([
            'title' => 'Aula',
            'body' => 'Conteúdo',
            'video_path' => $video ? 'portfolio/video-test.mp4' : null,
            'position' => 1,
        ]);
        TrainingAssignment::query()->create([
            'training_id' => $training->id,
            'creator_id' => $creator->id,
            'required' => $required,
        ]);

        return $training;
    }
}
