<?php

namespace Tests\Feature;

use App\Enums\ApprovalFlowType;
use App\Enums\ContentPlanningStatus;
use App\Enums\ContentType;
use App\Enums\StageApprovalStatus;
use App\Models\ContentPlanningItem;
use App\Models\Creator;
use App\Models\RecurringContract;
use App\Models\RecurringContractCreator;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LivePautaTest extends TestCase
{
    use RefreshDatabase;

    public function test_generated_live_demand_uses_live_link_flow(): void
    {
        $admin = User::factory()->admin()->create();
        $contract = RecurringContract::factory()->create();
        $creator = Creator::factory()->active()->create();
        $token = $admin->createToken('auth')->plainTextToken;
        $month = now()->format('Y-m');

        $this->withToken($token)
            ->postJson("/api/recurring-contracts/{$contract->id}/creators", [
                'creator_id' => $creator->id,
                'start_date' => now()->startOfMonth()->toDateString(),
                'monthly_cache' => 800,
                'monthly_deliverables' => [
                    'live_instagram' => 1,
                ],
            ])
            ->assertCreated();

        $item = ContentPlanningItem::query()
            ->where('recurring_contract_id', $contract->id)
            ->where('creator_id', $creator->id)
            ->where('month', $month)
            ->where('content_type', ContentType::LiveInstagram)
            ->firstOrFail();

        $this->assertSame(ApprovalFlowType::LiveLink, $item->approval_flow);
        $this->assertSame(ContentPlanningStatus::Planned, $item->status);
        $this->assertNull($item->briefing);
    }

    public function test_filling_live_pauta_keeps_live_link_flow(): void
    {
        $admin = User::factory()->admin()->create();
        $creator = Creator::factory()->active()->create();
        $item = ContentPlanningItem::factory()->create([
            'creator_id' => $creator->id,
            'content_type' => ContentType::LiveInstagram,
            'title' => null,
            'briefing' => null,
            'briefing_fields' => null,
            'approval_flow' => ApprovalFlowType::LiveLink,
            'status' => ContentPlanningStatus::Planned,
        ]);
        RecurringContractCreator::factory()->create([
            'recurring_contract_id' => $item->recurring_contract_id,
            'creator_id' => $creator->id,
        ]);
        $token = $admin->createToken('auth')->plainTextToken;

        $this->withToken($token)
            ->patchJson("/api/content-planning-items/{$item->id}", [
                'title' => 'Live de lançamento',
                'content_type' => ContentType::LiveInstagram->value,
                'briefing_fields' => [
                    'product' => 'Sérum Aurora',
                    'key_message' => 'Responder dúvidas ao vivo',
                ],
                'script' => 'Abertura, produto, Q&A',
            ])
            ->assertOk()
            ->assertJsonPath('data.approval_flow', 'live_link')
            ->assertJsonPath('data.briefing_fields.product', 'Sérum Aurora')
            ->assertJsonPath('data.script', 'Abertura, produto, Q&A');
    }

    public function test_creator_cannot_submit_live_script_or_link_before_briefing(): void
    {
        $creator = Creator::factory()->active()->create();
        $item = ContentPlanningItem::factory()->create([
            'creator_id' => $creator->id,
            'content_type' => ContentType::LiveInstagram,
            'title' => null,
            'briefing' => null,
            'briefing_note' => null,
            'briefing_fields' => null,
            'script' => null,
            'pauta_script_file_url' => null,
            'status' => ContentPlanningStatus::Planned,
            'approval_flow' => ApprovalFlowType::LiveLink,
        ]);
        RecurringContractCreator::factory()->create([
            'recurring_contract_id' => $item->recurring_contract_id,
            'creator_id' => $creator->id,
        ]);
        $token = $creator->user->createToken('auth')->plainTextToken;

        $this->withToken($token)
            ->patchJson("/api/content-planning-items/{$item->id}", [
                'script' => 'Roteiro da live',
                'script_status' => StageApprovalStatus::Submitted->value,
                'status' => 'review',
            ])
            ->assertUnprocessable()
            ->assertJsonPath('message', __('auth.pauta_awaiting_briefing'));

        $this->withToken($token)
            ->patchJson("/api/content-planning-items/{$item->id}", [
                'published_url' => 'https://instagram.com/live/aurora',
            ])
            ->assertUnprocessable()
            ->assertJsonPath('message', __('auth.pauta_awaiting_briefing'));
    }

    public function test_live_script_then_link_flow(): void
    {
        $admin = User::factory()->admin()->create();
        $creator = Creator::factory()->active()->create();
        $item = ContentPlanningItem::factory()->create([
            'creator_id' => $creator->id,
            'content_type' => ContentType::LiveInstagram,
            'briefing' => 'Tema da live',
            'briefing_fields' => ['product' => 'Sérum Aurora'],
            'status' => ContentPlanningStatus::Planned,
            'approval_flow' => ApprovalFlowType::LiveLink,
            'script_status' => StageApprovalStatus::Pending,
        ]);
        RecurringContractCreator::factory()->create([
            'recurring_contract_id' => $item->recurring_contract_id,
            'creator_id' => $creator->id,
        ]);
        $adminToken = $admin->createToken('auth')->plainTextToken;
        $creatorToken = $creator->user->createToken('auth')->plainTextToken;

        $this->withToken($creatorToken)
            ->patchJson("/api/content-planning-items/{$item->id}", [
                'published_url' => 'https://instagram.com/live/too-soon',
            ])
            ->assertUnprocessable()
            ->assertJsonPath('message', __('auth.live_awaiting_script_approval'));

        $this->app['auth']->forgetGuards();
        $this->withToken($creatorToken)
            ->patchJson("/api/content-planning-items/{$item->id}", [
                'script' => 'Abertura e Q&A',
                'script_status' => StageApprovalStatus::Submitted->value,
                'status' => 'review',
            ])
            ->assertOk()
            ->assertJsonPath('data.script_status', 'submitted')
            ->assertJsonPath('data.status', 'review');

        $this->app['auth']->forgetGuards();
        $this->withToken($adminToken)
            ->patchJson("/api/content-planning-items/{$item->id}", [
                'script_status' => StageApprovalStatus::Approved->value,
                'status' => 'in_production',
            ])
            ->assertOk()
            ->assertJsonPath('data.script_status', 'approved')
            ->assertJsonPath('data.approval_flow', 'live_link');

        $this->app['auth']->forgetGuards();
        $this->withToken($creatorToken)
            ->patchJson("/api/content-planning-items/{$item->id}", [
                'published_url' => 'https://instagram.com/live/aurora',
            ])
            ->assertOk()
            ->assertJsonPath('data.published_url', 'https://instagram.com/live/aurora')
            ->assertJsonPath('data.status', 'published');
    }

    public function test_creator_can_finish_a_live_without_a_link(): void
    {
        $creator = Creator::factory()->active()->create();
        $item = ContentPlanningItem::factory()->create([
            'creator_id' => $creator->id,
            'content_type' => ContentType::LiveMeli,
            'briefing' => 'Live de lançamento',
            'status' => ContentPlanningStatus::InProduction,
            'approval_flow' => ApprovalFlowType::LiveLink,
            'script_status' => StageApprovalStatus::Approved,
            'script' => 'Abertura e ofertas',
        ]);
        RecurringContractCreator::factory()->create([
            'recurring_contract_id' => $item->recurring_contract_id,
            'creator_id' => $creator->id,
        ]);

        $this->withToken($creator->user->createToken('auth')->plainTextToken)
            ->patchJson("/api/content-planning-items/{$item->id}", [
                'status' => ContentPlanningStatus::Published->value,
            ])
            ->assertOk()
            ->assertJsonPath('data.status', 'published')
            ->assertJsonPath('data.published_url', null)
            ->assertJsonPath('data.content_type', 'live_meli');
    }

    public function test_reverting_a_published_link_stays_open_for_the_creator(): void
    {
        $admin = User::factory()->admin()->create();
        $creator = Creator::factory()->active()->create();
        $item = ContentPlanningItem::factory()->create([
            'creator_id' => $creator->id,
            'content_type' => ContentType::Reel,
            'approval_flow' => ApprovalFlowType::ScriptAndVideo,
            'status' => ContentPlanningStatus::InProduction,
            'script' => 'Roteiro já aprovado',
            'script_status' => StageApprovalStatus::Approved,
            'script_submitted_at' => now()->subDay(),
            'video_status' => StageApprovalStatus::Pending,
            'published_url' => null,
            'movements' => [[
                'type' => 'script_approved',
                'at' => now()->subDay()->toIso8601String(),
            ]],
        ]);
        RecurringContractCreator::factory()->create([
            'recurring_contract_id' => $item->recurring_contract_id,
            'creator_id' => $creator->id,
        ]);
        $adminToken = $admin->createToken('auth')->plainTextToken;

        $this->withToken($adminToken)
            ->patchJson("/api/content-planning-items/{$item->id}", [
                'published_url' => 'https://instagram.com/reel/direct',
            ])
            ->assertOk()
            ->assertJsonPath('data.status', 'published')
            ->assertJsonPath('data.video_status', 'approved');

        $notifications = DB::table('notifications')->count();

        $this->withToken($adminToken)
            ->patchJson("/api/content-planning-items/{$item->id}", [
                'revert_publication' => true,
            ])
            ->assertOk()
            ->assertJsonPath('data.status', 'in_production')
            ->assertJsonPath('data.script_status', 'approved')
            ->assertJsonPath('data.video_status', 'pending')
            ->assertJsonPath('data.published_url', null);

        $this->assertSame($notifications, DB::table('notifications')->count());

        $this->withToken($adminToken)
            ->patchJson("/api/content-planning-items/{$item->id}", [
                'title' => 'Pauta ainda aberta',
            ])
            ->assertOk()
            ->assertJsonPath('data.status', 'in_production')
            ->assertJsonPath('data.published_url', null);

        $this->app['auth']->forgetGuards();
        $items = $this->withToken($creator->user->createToken('creator')->plainTextToken)
            ->getJson("/api/recurring-contracts/{$item->recurring_contract_id}")
            ->assertOk()
            ->json('data.items');
        $seen = collect($items)->firstWhere('id', $item->id);
        $this->assertSame('in_production', $seen['status']);
        $this->assertNull($seen['published_url']);
    }
}
