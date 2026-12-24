<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\CompanyUser;
use App\Models\Creator;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class CreatorProgramHashtagTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Http::preventStrayRequests();
        config()->set('services.social.scrape_creators_key', '');
        config()->set('services.social.fetch_delay_ms', 0);
        config()->set('services.social.auto_sync_in_tests', true);
    }

    public function test_company_tracks_instagram_posts_by_hashtag_for_registered_creators(): void
    {
        [$company, $user] = $this->companyUser();
        $lia = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Lia',
            'socials' => ['instagram' => '@lia.maker'],
        ]);
        $ana = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Ana',
            'socials' => ['instagram' => '@ana.ugc'],
        ]);
        $nina = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Nina',
            'socials' => ['instagram' => '@nina.maker'],
        ]);

        $program = $this->asUser($user)
            ->postJson('/api/creator-programs', ['template' => 'cricut_2027'])
            ->assertCreated()
            ->assertJsonPath('data.levels.2.hashtags.0', 'cricutcreatorz2027')
            ->json('data');

        $this->asUser($user)
            ->patchJson("/api/creator-programs/{$program['id']}/levels/{$program['levels'][2]['id']}", [
                'hashtags' => '#CricutExpert',
            ])
            ->assertOk()
            ->assertJsonPath('data.levels.2.hashtags.0', 'cricutexpert');

        $this->asUser($user)
            ->patchJson("/api/creator-programs/{$program['id']}/levels/{$program['levels'][1]['id']}", [
                'hashtags' => '#CricutCreator',
            ])
            ->assertOk()
            ->assertJsonPath('data.levels.1.hashtags.0', 'cricutcreator');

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
            ->assertJsonPath('data.levels.3.hashtags', []);

        $this->asUser($user)->postJson("/api/creator-programs/{$program['id']}/publish")->assertOk();

        $liaInvite = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/members", [
                'creator_id' => $lia->id,
                'level_id' => $program['levels'][2]['id'],
            ])
            ->assertOk()
            ->json('data.invites.0.id');
        $ninaInvite = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/members", [
                'creator_id' => $nina->id,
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

        $this->asUser($lia->user)->postJson("/api/creator-program-invites/{$liaInvite}/accept")->assertOk();
        $this->asUser($nina->user)->postJson("/api/creator-program-invites/{$ninaInvite}/accept")->assertOk();
        $this->asUser($ana->user)->postJson("/api/creator-program-invites/{$anaInvite}/accept")->assertOk();

        Http::fake(function (Request $request) {
            $url = $request->url();
            if (str_contains($url, 'web_profile_info')) {
                parse_str((string) parse_url($url, PHP_URL_QUERY), $query);
                $username = (string) ($query['username'] ?? '');

                return Http::response($this->profilePayload($username), 200);
            }

            return Http::response('', 404);
        });

        $this->asUser($lia->user)
            ->postJson("/api/creator-programs/{$program['id']}/hashtag-sync")
            ->assertForbidden();

        $sync = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/hashtag-sync", ['force' => true])
            ->assertOk()
            ->assertJsonPath('status', 'done')
            ->assertJsonPath('sync.found', 2)
            ->json();

        $contents = collect($sync['data']['contents'])->keyBy('shortcode');
        $this->assertCount(2, $contents);
        $this->assertSame($lia->id, $contents['liaTagged']['creator_id']);
        $this->assertSame('hashtag', $contents['liaTagged']['source']);
        $this->assertSame(120, $contents['liaTagged']['likes']);
        $this->assertSame(8, $contents['liaTagged']['comments']);
        $this->assertSame(2500, $contents['liaTagged']['views']);
        $this->assertStringContainsString('#CricutExpert', (string) $contents['liaTagged']['caption']);
        $this->assertSame($nina->id, $contents['ninaTagged']['creator_id']);
        $this->assertFalse($contents->has('liaOtherLevel'));
        $this->assertFalse($contents->has('ninaOtherLevel'));

        $ranking = collect($sync['data']['ranking'])->firstWhere('creator_id', $lia->id);
        $views = collect($ranking['criteria'])->firstWhere('key', 'views');
        $this->assertSame(2500.0, (float) $views['value']);

        $anaRanking = collect($sync['data']['ranking'])->firstWhere('creator_id', $ana->id);
        $anaViews = collect($anaRanking['criteria'])->firstWhere('key', 'views');
        $this->assertTrue($anaViews['missing']);

        $manage = $this->asUser($user)
            ->getJson("/api/creator-programs/{$program['id']}")
            ->assertOk()
            ->json('data');
        $this->assertNotEmpty($manage['level_metrics']);
        $expertMetrics = collect($manage['level_metrics'])->firstWhere('level_id', $program['levels'][2]['id']);
        $this->assertSame(1, $expertMetrics['posts']);
        $this->assertSame(2500, $expertMetrics['views']);
        $this->assertSame(2, $manage['dashboard']['hashtag']['posts']);
        $this->assertGreaterThanOrEqual(2500, $manage['dashboard']['hashtag']['views']);
        $this->assertNotEmpty($manage['dashboard']['hashtag']['top_posts']);
        $this->assertNotEmpty($manage['dashboard']['delivery']['levels']);

        $creatorView = $this->asUser($lia->user)
            ->getJson("/api/creator-programs/{$program['id']}")
            ->assertOk()
            ->json('data');
        $this->assertArrayNotHasKey('level_metrics', $creatorView);
        $this->assertArrayNotHasKey('dashboard', $creatorView);
        $this->assertCount(1, $creatorView['contents']);
        $this->assertSame($lia->id, $creatorView['contents'][0]['creator_id']);
    }

    public function test_hashtag_search_links_registered_creators_and_keeps_unlinked_posts_for_analysis(): void
    {
        [$company, $user] = $this->companyUser();
        config()->set('services.social.scrape_creators_key', 'test-key');

        $lia = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Lia',
            'socials' => ['instagram' => '@lia.maker'],
        ]);
        $bia = Creator::factory()->active()->create([
            'invited_by_company_id' => $company->id,
            'artistic_name' => 'Bia',
            'socials' => ['instagram' => '@bia.maker'],
        ]);

        $program = $this->asUser($user)
            ->postJson('/api/creator-programs', ['template' => 'cricut_2027'])
            ->assertCreated()
            ->json('data');

        $this->asUser($user)
            ->patchJson("/api/creator-programs/{$program['id']}/levels/{$program['levels'][2]['id']}", [
                'hashtags' => '#CricutExpert',
            ])
            ->assertOk();
        $this->asUser($user)
            ->patchJson("/api/creator-programs/{$program['id']}/levels/{$program['levels'][1]['id']}", [
                'hashtags' => '#CricutCreator',
            ])
            ->assertOk();
        $this->asUser($user)
            ->patchJson("/api/creator-programs/{$program['id']}/levels/{$program['levels'][0]['id']}", [
                'hashtags' => '#CricutInspira',
            ])
            ->assertOk();

        $this->asUser($user)->postJson("/api/creator-programs/{$program['id']}/publish")->assertOk();

        $liaInvite = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/members", [
                'creator_id' => $lia->id,
                'level_id' => $program['levels'][2]['id'],
            ])
            ->assertOk()
            ->json('data.invites.0.id');
        $this->asUser($lia->user)->postJson("/api/creator-program-invites/{$liaInvite}/accept")->assertOk();

        Http::fake(function (Request $request) {
            $url = $request->url();
            if (str_contains($url, 'web_profile_info')) {
                parse_str((string) parse_url($url, PHP_URL_QUERY), $query);
                $username = (string) ($query['username'] ?? '');

                return Http::response($this->profilePayload($username), 200);
            }
            if (str_contains($url, '/v1/instagram/search/hashtag')) {
                parse_str((string) parse_url($url, PHP_URL_QUERY), $query);
                $tag = strtolower((string) ($query['hashtag'] ?? ''));

                return Http::response($this->hashtagSearchPayload($tag), 200);
            }

            return Http::response('', 404);
        });

        $sync = $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/hashtag-sync", ['force' => true])
            ->assertOk()
            ->json();

        $contents = collect($sync['data']['contents'])->keyBy('shortcode');
        $this->assertSame($lia->id, $contents['liaTagged']['creator_id']);
        $this->assertTrue($contents['liaTagged']['in_program']);
        $this->assertSame($bia->id, $contents['biaTagged']['creator_id']);
        $this->assertFalse($contents['biaTagged']['in_program']);
        $this->assertTrue($contents['biaTagged']['can_invite']);
        $this->assertSame('bia.maker', $contents['biaTagged']['instagram_handle']);
        $this->assertNull($contents['guestTagged']['creator_id']);
        $this->assertFalse($contents['guestTagged']['linked']);
        $this->assertSame('guest.maker', $contents['guestTagged']['instagram_handle']);
        $this->assertSame(90, $contents['guestTagged']['likes']);

        $creatorView = $this->asUser($lia->user)
            ->getJson("/api/creator-programs/{$program['id']}")
            ->assertOk()
            ->json('data');
        $creatorCodes = collect($creatorView['contents'])->pluck('shortcode');
        $this->assertTrue($creatorCodes->contains('liaTagged'));
        $this->assertFalse($creatorCodes->contains('biaTagged'));
        $this->assertFalse($creatorCodes->contains('guestTagged'));
        $this->assertArrayNotHasKey('level_metrics', $creatorView);
        $this->assertArrayNotHasKey('dashboard', $creatorView);

        $this->flushHeaders();
        $this->app['auth']->forgetGuards();
        $public = $this->getJson('/api/programs/'.$program['slug'])->assertOk()->json('data');
        $this->assertSame([], $public['contents']);
        $this->assertArrayNotHasKey('level_metrics', $public);
        $this->assertArrayNotHasKey('dashboard', $public);
    }

    public function test_hashtag_sync_requires_program_hashtags(): void
    {
        [$company, $user] = $this->companyUser();
        $program = $this->asUser($user)
            ->postJson('/api/creator-programs', [
                'template' => 'custom',
                'name' => 'Time sem tag',
            ])
            ->assertCreated()
            ->json('data');

        $this->asUser($user)
            ->postJson("/api/creator-programs/{$program['id']}/hashtag-sync")
            ->assertStatus(422);
    }

    /**
     * @return array<string, mixed>
     */
    private function profilePayload(string $username): array
    {
        $posts = match ($username) {
            'lia.maker' => [
                $this->mediaNode('liaTagged', 'lia.maker', 'Corte novo #CricutExpert', 120, 8, 2500),
                $this->mediaNode('liaOtherLevel', 'lia.maker', 'Post #CricutCreator', 40, 2, 800),
                $this->mediaNode('liaPlain', 'lia.maker', 'Sem a tag do programa', 10, 1, 400),
                $this->mediaNode('otherOwner', 'outra.pessoa', 'Post #CricutExpert', 90, 4, 1800),
            ],
            'nina.maker' => [
                $this->mediaNode('ninaTagged', 'nina.maker', 'Creator #CricutCreator', 80, 6, 1600),
                $this->mediaNode('ninaOtherLevel', 'nina.maker', 'Post #CricutExpert', 50, 3, 900),
            ],
            'ana.ugc' => [
                $this->mediaNode('anaTagged', 'ana.ugc', 'Estrelas #CricutCreatorz2027', 300, 20, 9000),
            ],
            default => [],
        };

        return [
            'data' => [
                'user' => [
                    'username' => $username,
                    'edge_followed_by' => ['count' => 1000],
                    'edge_owner_to_timeline_media' => [
                        'edges' => array_map(fn (array $node) => ['node' => $node], $posts),
                    ],
                ],
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function hashtagSearchPayload(string $tag): array
    {
        $posts = match ($tag) {
            'cricutexpert' => [
                $this->hashtagPost('liaTagged', 'lia.maker', 'Corte novo #CricutExpert', 120, 8, 2500),
                $this->hashtagPost('biaTagged', 'bia.maker', 'Peça nova #CricutExpert', 70, 5, 1400),
                $this->hashtagPost('guestTagged', 'guest.maker', 'Teste #CricutExpert', 90, 4, 1800),
            ],
            default => [],
        };

        return [
            'posts' => $posts,
            'has_more' => false,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function hashtagPost(string $shortcode, string $owner, string $caption, int $likes, int $comments, int $views): array
    {
        return [
            'shortcode' => $shortcode,
            'url' => 'https://www.instagram.com/reel/'.$shortcode.'/',
            'caption' => $caption,
            'is_video' => true,
            'taken_at' => now()->toIso8601String(),
            'like_count' => $likes,
            'comment_count' => $comments,
            'video_play_count' => $views,
            'owner' => ['username' => $owner],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mediaNode(string $shortcode, string $owner, string $caption, int $likes, int $comments, int $views): array
    {
        return [
            'shortcode' => $shortcode,
            'is_video' => true,
            'taken_at_timestamp' => now()->timestamp,
            'video_play_count' => $views,
            'edge_liked_by' => ['count' => $likes],
            'edge_media_to_comment' => ['count' => $comments],
            'edge_media_to_caption' => [
                'edges' => [
                    ['node' => ['text' => $caption]],
                ],
            ],
            'owner' => ['username' => $owner],
        ];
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
