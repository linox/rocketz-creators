<?php

namespace App\Http\Controllers\Api;

use App\Enums\CampaignStatus;
use App\Enums\CompanyStatus;
use App\Enums\LandingSignupStatus;
use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\CompanyLandingPageResource;
use App\Http\Resources\CompanyLandingSignupResource;
use App\Models\Company;
use App\Models\CompanyLandingPage;
use App\Models\CompanyLandingSignup;
use App\Models\CompanyLevelQuality;
use App\Models\CompanyLevelQualityScore;
use App\Models\CreatorGroup;
use App\Services\CompanyLandingService;
use App\Services\LevelProgression;
use App\Support\MediaUrl;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class CompanyLandingController extends Controller
{
    public function __construct(private readonly CompanyLandingService $landings) {}

    public function showPublic(string $slug): JsonResponse
    {
        $page = $this->landings->publishedBySlug($slug);

        return response()->json([
            'data' => new CompanyLandingPageResource($page),
        ]);
    }

    public function program(Request $request, string $slug, LevelProgression $progression): JsonResponse
    {
        $page = $this->landings->findBySlug($slug);
        $company = $page->company;
        abort_unless($company, 404, __('auth.landing_unavailable'));
        $public = $page->isPublished() && $company->status === CompanyStatus::Active;
        if (! $public) {
            $user = $request->user('sanctum');
            $canPreview = $user
                && ($user->role === UserRole::Admin
                    || ($user->role === UserRole::Company && $user->belongsToCompany((int) $company->id)));
            abort_unless($canPreview, 404, __('auth.landing_unavailable'));
        }

        $levels = CreatorGroup::query()
            ->where('company_id', $company->id)
            ->with([
                'benefits',
                'challenges' => fn ($query) => $query
                    ->where('is_secret', false)
                    ->where('status', '!=', CampaignStatus::PendingAgency->value)
                    ->orderByDesc('id'),
            ])
            ->orderBy('position')
            ->orderBy('id')
            ->get();

        $qualities = CompanyLevelQuality::ensureFor($company);

        return response()->json([
            'data' => [
                'brand' => [
                    'slug' => $page->slug,
                    'display_name' => $page->display_name,
                    'logo_url' => MediaUrl::publicAbsolute($page->logo_url ?: $company->logo_url),
                    'banner_url' => MediaUrl::publicAbsolute($page->banner_url),
                    'primary_color' => $page->primary_color ?: '#8A3FFC',
                    'button_color' => $page->button_color ?: '#8A3FFC',
                    'background_color' => $page->background_color ?: '#FDFDFE',
                    'company_name' => $company->name,
                ],
                'levels' => $levels->map(fn (CreatorGroup $level) => [
                    'id' => $level->id,
                    'position' => (int) $level->position,
                    'name' => $level->name,
                    'description' => $level->description,
                    'points_required' => (int) $level->points_required,
                    'benefits' => $level->benefits->map(fn ($benefit) => [
                        'title' => $benefit->title,
                        'description' => $benefit->description,
                    ])->values(),
                    'challenges' => $level->challenges->map(fn ($challenge) => [
                        'id' => $challenge->id,
                        'name' => $challenge->name,
                    ])->values(),
                ])->values(),
                'qualities' => $qualities->map(fn (CompanyLevelQuality $quality) => [
                    'id' => $quality->id,
                    'key' => $quality->key,
                    'name' => $quality->name,
                    'max_score' => (int) $quality->max_score,
                    'points' => (int) $quality->points,
                ])->values(),
                'viewer' => $this->programViewer($request, $company, $progression),
                'preview' => ! $public,
            ],
        ]);
    }

    /**
     * @return array<string, mixed>|null
     */
    private function programViewer(Request $request, Company $company, LevelProgression $progression): ?array
    {
        $user = $request->user('sanctum');
        if (! $user) {
            return null;
        }
        if ($user->role !== UserRole::Creator || ! $user->creator) {
            return [
                'role' => $user->role?->value ?? (string) $user->role,
                'name' => $user->name,
            ];
        }

        $creator = $user->creator;
        try {
            $progression->promote($company, [(int) $creator->id]);
        } catch (\Throwable $e) {
            report($e);
        }

        $points = (int) ($progression->pointsFor($company, [(int) $creator->id])[(int) $creator->id]['points'] ?? 0);
        $membership = DB::table('creator_group_members')
            ->join('creator_groups', 'creator_groups.id', '=', 'creator_group_members.creator_group_id')
            ->where('creator_groups.company_id', $company->id)
            ->where('creator_group_members.creator_id', $creator->id)
            ->orderByDesc('creator_groups.position')
            ->first(['creator_groups.id as group_id']);
        $scores = CompanyLevelQualityScore::query()
            ->where('creator_id', $creator->id)
            ->whereIn('company_level_quality_id', CompanyLevelQuality::query()->where('company_id', $company->id)->select('id'))
            ->get(['company_level_quality_id', 'score']);

        return [
            'role' => UserRole::Creator->value,
            'name' => $creator->artistic_name ?: $user->name,
            'artistic_name' => $creator->artistic_name,
            'photo_url' => MediaUrl::publicAbsolute($creator->photo_url),
            'points' => $points,
            'level_id' => $membership ? (int) $membership->group_id : null,
            'in_company' => $creator->isInCompanyPool((int) $company->id),
            'quality_scores' => $scores->map(fn (CompanyLevelQualityScore $score) => [
                'quality_id' => (int) $score->company_level_quality_id,
                'score' => (int) $score->score,
            ])->values(),
        ];
    }

    public function track(Request $request, string $slug): JsonResponse
    {
        $data = $request->validate([
            'event' => ['required', 'in:view,cta_click,signup_started'],
        ]);

        $page = $this->landings->publishedBySlug($slug);
        $this->landings->trackEvent($page, $data['event']);

        return response()->json(['ok' => true]);
    }

    public function claim(Request $request, string $slug): JsonResponse
    {
        $user = $request->user();
        abort_unless($user?->role === UserRole::Creator && $user->creator, 403, __('auth.forbidden'));

        $signup = $this->landings->attributeCreator($slug, $user->creator);

        return response()->json([
            'data' => new CompanyLandingSignupResource($signup),
        ]);
    }

    public function index(Request $request, Company $company): JsonResponse
    {
        $this->authorizeCompany($request, $company);
        $this->landings->firstOrCreateForCompany($company);

        $pages = $company->landingPages()->with('company')->orderBy('id')->get();

        return response()->json([
            'data' => CompanyLandingPageResource::collection($pages),
        ]);
    }

    public function store(Request $request, Company $company): JsonResponse
    {
        $this->authorizeCompany($request, $company);

        $data = $request->validate([
            'display_name' => ['required', 'string', 'max:255'],
            'slug' => ['nullable', 'string', 'max:64'],
        ]);

        $page = $this->landings->create($company, $data['display_name'], $data['slug'] ?? null);

        return $this->landingResponse($page, 201);
    }

    public function show(Request $request, Company $company): JsonResponse
    {
        $this->authorizeCompany($request, $company);

        return $this->landingResponse($this->landings->firstOrCreateForCompany($company));
    }

    public function showOne(Request $request, Company $company, CompanyLandingPage $landing): JsonResponse
    {
        $this->authorizeCompany($request, $company);
        $this->assertOwns($company, $landing);

        return $this->landingResponse($landing);
    }

    public function update(Request $request, Company $company): JsonResponse
    {
        $this->authorizeCompany($request, $company);
        $page = $this->landings->firstOrCreateForCompany($company);
        $page = $this->landings->update($page, $this->landingPayload($request));

        return $this->landingResponse($page);
    }

    public function updateOne(Request $request, Company $company, CompanyLandingPage $landing): JsonResponse
    {
        $this->authorizeCompany($request, $company);
        $this->assertOwns($company, $landing);

        return $this->landingResponse($this->landings->update($landing, $this->landingPayload($request)));
    }

    public function publish(Request $request, Company $company): JsonResponse
    {
        $this->authorizeCompany($request, $company);

        return $this->landingResponse($this->landings->publish($this->landings->firstOrCreateForCompany($company)));
    }

    public function publishOne(Request $request, Company $company, CompanyLandingPage $landing): JsonResponse
    {
        $this->authorizeCompany($request, $company);
        $this->assertOwns($company, $landing);

        return $this->landingResponse($this->landings->publish($landing));
    }

    public function disable(Request $request, Company $company): JsonResponse
    {
        $this->authorizeCompany($request, $company);

        return $this->landingResponse($this->landings->disable($this->landings->firstOrCreateForCompany($company)));
    }

    public function disableOne(Request $request, Company $company, CompanyLandingPage $landing): JsonResponse
    {
        $this->authorizeCompany($request, $company);
        $this->assertOwns($company, $landing);

        return $this->landingResponse($this->landings->disable($landing));
    }

    public function signups(Request $request, Company $company): JsonResponse
    {
        $this->authorizeCompany($request, $company);
        $default = $this->landings->firstOrCreateForCompany($company);

        $landingId = $request->integer('landing_id');
        $metricsPage = $default;
        if ($landingId > 0) {
            $metricsPage = CompanyLandingPage::query()
                ->where('company_id', $company->id)
                ->findOrFail($landingId);
        }

        $query = CompanyLandingSignup::query()
            ->where('company_id', $company->id)
            ->with(['creator.user', 'creator.portfolioVideos', 'reviewedBy', 'landingPage'])
            ->latest();

        if ($landingId > 0) {
            $query->where('company_landing_page_id', $metricsPage->id);
        }

        if ($status = $request->string('status')->toString()) {
            $query->where('status', $status);
        }

        if ($search = $request->string('q')->toString()) {
            $canSearchPersonal = $request->user()?->role !== UserRole::Company;
            $query->whereHas('creator', function ($builder) use ($search, $canSearchPersonal) {
                $builder->where(function ($inner) use ($search, $canSearchPersonal) {
                    $inner->where('artistic_name', 'like', "%{$search}%")
                        ->orWhere('socials', 'like', "%{$search}%");
                    if ($canSearchPersonal) {
                        $inner->orWhere('full_name', 'like', "%{$search}%");
                    }
                });
            });
        }

        return response()->json([
            'data' => CompanyLandingSignupResource::collection($query->get()),
            'metrics' => $this->landings->metrics($metricsPage),
        ]);
    }

    public function showSignup(Request $request, Company $company, CompanyLandingSignup $signup): JsonResponse
    {
        $this->authorizeCompany($request, $company);
        abort_unless($signup->company_id === $company->id, 404);

        $signup->load(['creator.user', 'creator.portfolioVideos', 'reviewedBy', 'landingPage']);

        return response()->json([
            'data' => new CompanyLandingSignupResource($signup),
        ]);
    }

    public function updateSignup(Request $request, Company $company, CompanyLandingSignup $signup): JsonResponse
    {
        $this->authorizeCompany($request, $company);
        abort_unless($signup->company_id === $company->id, 404);

        $data = $request->validate([
            'status' => ['required', Rule::enum(LandingSignupStatus::class)],
        ]);

        $updated = $this->landings->updateSignupStatus(
            $signup,
            LandingSignupStatus::from($data['status']),
            $request->user(),
        );

        return response()->json([
            'data' => new CompanyLandingSignupResource($updated),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function landingPayload(Request $request): array
    {
        $color = ['nullable', 'string', 'regex:/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/'];

        return $request->validate([
            'slug' => ['sometimes', 'string', 'max:64'],
            'display_name' => ['sometimes', 'string', 'max:255'],
            'logo_url' => ['nullable', 'string', 'max:2048'],
            'banner_url' => ['nullable', 'string', 'max:2048'],
            'title' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'cta_text' => ['nullable', 'string', 'max:80'],
            'primary_color' => $color,
            'button_color' => $color,
            'background_color' => $color,
            'website_url' => ['nullable', 'string', 'max:2048'],
            'socials' => ['nullable', 'array'],
            'socials.instagram' => ['nullable', 'string', 'max:255'],
            'socials.tiktok' => ['nullable', 'string', 'max:255'],
            'socials.youtube' => ['nullable', 'string', 'max:255'],
            'socials.linkedin' => ['nullable', 'string', 'max:255'],
        ]);
    }

    private function landingResponse(CompanyLandingPage $page, int $status = 200): JsonResponse
    {
        $page->load('company');

        return response()->json([
            'data' => (new CompanyLandingPageResource($page))->additional([
                'include_private' => true,
                'metrics' => $this->landings->metrics($page),
            ]),
        ], $status);
    }

    private function assertOwns(Company $company, CompanyLandingPage $landing): void
    {
        abort_unless((int) $landing->company_id === (int) $company->id, 404);
    }

    private function authorizeCompany(Request $request, Company $company): void
    {
        $user = $request->user();

        if ($user->role === UserRole::Admin) {
            return;
        }

        abort_unless(
            $user->role === UserRole::Company && $user->belongsToCompany((int) $company->id),
            403,
            __('auth.forbidden'),
        );
    }
}
