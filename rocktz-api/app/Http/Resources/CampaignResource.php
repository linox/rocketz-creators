<?php

namespace App\Http\Resources;

use App\Enums\UserRole;
use App\Support\CreatorPrivacy;
use App\Support\MediaUrl;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class CampaignResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $viewer = $request->user();
        $isCreator = $viewer?->role === UserRole::Creator;
        $foreignCompany = $viewer?->role === UserRole::Company
            && ! $viewer->belongsToCompany((int) $this->company_id);
        $hideCreatorValues = CreatorPrivacy::hidesCreatorValues($viewer);
        $hideCommercial = $isCreator || $foreignCompany;

        return [
            'id' => $this->id,
            'company_id' => $this->company_id,
            'creator_group_id' => $this->creator_group_id ? (int) $this->creator_group_id : null,
            'creator_program_id' => $this->creator_program_id ? (int) $this->creator_program_id : null,
            'creator_program_level_id' => $this->creator_program_level_id ? (int) $this->creator_program_level_id : null,
            'creator_program_level_category_id' => $this->creator_program_level_category_id ? (int) $this->creator_program_level_category_id : null,
            'level' => $this->levelPayload(),
            'program_level' => $this->programLevelPayload(),
            'company' => $this->whenLoaded('company', fn () => [
                'id' => $this->company->id,
                'name' => $this->company->name,
                'logo_url' => MediaUrl::publicAbsolute($this->company->logo_url),
                'status' => $this->company->status?->value,
                'segment' => $this->company->segment,
                'country' => $this->company->country,
                'currency' => $this->company->currency,
            ]),
            'name' => $this->name,
            'objective' => $this->objective,
            'start_date' => $this->start_date?->toDateString(),
            'end_date' => $this->end_date?->toDateString(),
            'delivery_date' => $this->delivery_date?->toDateString(),
            'total_budget' => $hideCommercial ? null : ($this->total_budget !== null ? (float) $this->total_budget : null),
            'agency_fee' => $hideCommercial ? null : ($this->agency_fee !== null ? (float) $this->agency_fee : null),
            'agency_fee_percent' => $hideCommercial ? null : ($this->agency_fee_percent !== null ? (float) $this->agency_fee_percent : null),
            'creators_budget' => $hideCommercial || $hideCreatorValues ? null : ($this->creators_budget !== null ? (float) $this->creators_budget : null),
            'creator_cache' => $foreignCompany || $hideCreatorValues ? null : ($this->creator_cache !== null ? (float) $this->creator_cache : null),
            'currency' => $this->currency ?: $this->company?->currency,
            'status' => $this->status?->value,
            'image_url' => MediaUrl::publicAbsolute($this->image_url),
            'is_secret' => (bool) $this->is_secret,
            'is_direct_contract' => (bool) $this->is_direct_contract,
            'is_barter' => (bool) $this->is_barter,
            'is_benefit_coupon' => (bool) $this->is_benefit_coupon,
            'benefit_coupon_code' => $foreignCompany ? null : $this->benefit_coupon_code,
            'benefit_discount_percent' => $foreignCompany || $this->benefit_discount_percent === null ? null : (float) $this->benefit_discount_percent,
            'benefit_commission_percent' => $foreignCompany || $this->benefit_commission_percent === null ? null : (float) $this->benefit_commission_percent,
            'limit_by_city' => (bool) $this->limit_by_city,
            'limit_by_age' => (bool) $this->limit_by_age,
            'min_age' => $this->min_age !== null ? (int) $this->min_age : null,
            'max_age' => $this->max_age !== null ? (int) $this->max_age : null,
            'max_approved_creators' => $this->max_approved_creators !== null ? (int) $this->max_approved_creators : null,
            'approved_creators_count' => $this->when(! $isCreator && ! $foreignCompany, fn () => $this->approvedCreatorsCount()),
            'barter_delivered_count' => $this->when(
                ! $isCreator && ! $foreignCompany && $this->is_barter && $this->barterDeliveredCount() !== null,
                fn () => $this->barterDeliveredCount(),
            ),
            'restrict_to_landing' => (bool) $this->restrict_to_landing,
            'company_landing_page_id' => $this->company_landing_page_id ? (int) $this->company_landing_page_id : null,
            'min_followers' => $this->audienceVisible($request) && $this->min_followers !== null ? (int) $this->min_followers : null,
            'max_followers' => $this->audienceVisible($request) && $this->max_followers !== null ? (int) $this->max_followers : null,
            'creator_groups' => $this->when(
                $this->audienceVisible($request) && $this->relationLoaded('creatorGroups'),
                fn () => $this->creatorGroups->map(fn ($group) => [
                    'id' => $group->id,
                    'name' => $group->name,
                ])->values(),
            ),
            'landing_page' => $this->whenLoaded('landingPage', fn () => $this->landingPage ? [
                'id' => $this->landingPage->id,
                'display_name' => $this->landingPage->display_name,
                'slug' => $this->landingPage->slug,
            ] : null),
            'state' => $this->state,
            'city' => $this->city,
            'barter_details' => $foreignCompany ? null : $this->barter_details,
            'shipping_sender' => $this->when($this->audienceVisible($request), fn () => [
                'id' => $this->shipping_sender_id ? (int) $this->shipping_sender_id : null,
                'name' => $this->sender_name,
                'phone' => $this->sender_phone,
                'address' => $this->sender_address,
            ]),
            'has_custom_contract' => $this->requiresCustomContract(),
            'custom_contract_terms' => $foreignCompany || ! $this->requiresCustomContract() ? null : $this->custom_contract_terms,
            'application_question' => $foreignCompany ? null : ($this->application_question ? trim((string) $this->application_question) : null),
            'approval_flow' => $this->approval_flow?->value,
            'posting_profile' => $this->posting_profile?->value ?? 'creator',
            'briefing' => $this->when($this->relationLoaded('briefing') && ! $foreignCompany, fn () => $this->briefing ? [
                'product' => $this->briefing->product,
                'key_message' => $this->briefing->key_message,
                'must_have' => $this->briefing->must_have,
                'donts' => $this->briefing->donts,
                'cta' => $this->briefing->cta,
                'hashtags' => $this->briefing->hashtags,
                'link' => $this->briefing->link,
                'coupon' => $this->briefing->coupon,
                'attachments' => $this->briefing->attachments ?? [],
                'script_file_url' => MediaUrl::publicAbsolute($this->briefing->script_file_url),
                'script_file_name' => $this->briefing->script_file_name,
            ] : null),
            'deliverables' => $this->when($this->relationLoaded('deliverable') && ! $foreignCompany, fn () => $this->deliverable ? [
                'summary' => $this->deliverable->summary,
                'reels' => $this->deliverable->reels,
                'stories' => $this->deliverable->stories,
                'tiktok' => $this->deliverable->tiktok,
                'ugc' => $this->deliverable->ugc,
                'posts' => $this->deliverable->posts,
                'youtube' => $this->deliverable->youtube,
                'live_instagram' => $this->deliverable->live_instagram,
                'live_tiktok' => $this->deliverable->live_tiktok,
                'live_youtube' => $this->deliverable->live_youtube,
                'live_meli' => $this->deliverable->live_meli,
                'deadline_days' => $this->deliverable->deadline_days,
                'guidelines' => $this->deliverable->guidelines,
            ] : null),
            'applications' => $this->whenLoaded('campaignCreators', function () use ($request, $isCreator, $foreignCompany) {
                if ($foreignCompany) {
                    return [];
                }

                $rows = $this->campaignCreators;
                if ($isCreator) {
                    $ownId = $request->user()?->creator?->id;
                    $rows = $rows->where('creator_id', $ownId);
                }

                return CampaignCreatorResource::collection($rows);
            }),
            'pending_applications' => $this->when(isset($this->pending_applications_count), (int) $this->pending_applications_count),
            'accepting_applications' => $this->isAcceptingApplications(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }

    /**
     * @return array{id: int, name: string|null}|null
     */
    private function levelPayload(): ?array
    {
        if (! $this->creator_group_id) {
            return null;
        }

        $name = null;
        if ($this->relationLoaded('level') && $this->level) {
            $name = $this->level->name;
        } elseif ($this->relationLoaded('creatorGroups')) {
            $name = $this->creatorGroups->firstWhere('id', (int) $this->creator_group_id)?->name;
        }

        return [
            'id' => (int) $this->creator_group_id,
            'name' => $name,
        ];
    }

    /**
     * @return array{id: int, name: string|null, category_id: int|null, category_name: string|null}|null
     */
    private function programLevelPayload(): ?array
    {
        if (! $this->creator_program_level_id) {
            return null;
        }

        $name = $this->relationLoaded('programLevel') ? $this->programLevel?->name : null;
        $categoryName = $this->relationLoaded('programLevelCategory') ? $this->programLevelCategory?->name : null;

        return [
            'id' => (int) $this->creator_program_level_id,
            'name' => $name,
            'category_id' => $this->creator_program_level_category_id ? (int) $this->creator_program_level_category_id : null,
            'category_name' => $categoryName,
        ];
    }

    private function audienceVisible(Request $request): bool
    {
        $viewer = $request->user();
        if (! $viewer || $viewer->role === UserRole::Creator) {
            return false;
        }
        if ($viewer->role === UserRole::Admin) {
            return true;
        }

        return $viewer->role === UserRole::Company && $viewer->belongsToCompany((int) $this->company_id);
    }
}
