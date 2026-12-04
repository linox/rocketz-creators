<?php

namespace App\Support;

use App\Models\Campaign;
use App\Models\Creator;

class CreatorFee
{
    /**
     * Fee charged for one creator on a cash campaign.
     * The campaign cache wins. When it was never informed, the creator rate card is used.
     */
    public static function quoted(Campaign $campaign, ?Creator $creator): float
    {
        if ($campaign->is_barter || $campaign->is_benefit_coupon || $campaign->is_direct_contract) {
            return 0.0;
        }

        $cache = round((float) ($campaign->creator_cache ?? 0), 2);
        if ($cache > 0) {
            return $cache;
        }

        if ($creator === null) {
            return 0.0;
        }

        return self::fromRateCard($campaign, $creator);
    }

    private static function fromRateCard(Campaign $campaign, Creator $creator): float
    {
        $pricing = is_array($creator->pricing) ? $creator->pricing : [];
        $campaign->loadMissing('deliverable');
        $deliverable = $campaign->deliverable;
        $from = $creator->currencyCode();
        $to = $campaign->currency ?: Geo::DEFAULT_CURRENCY;

        $unit = function (string $key) use ($pricing, $from, $to): float {
            return Geo::convertMoney($pricing[$key] ?? 0, $from, $to);
        };

        $lines = [
            'reels' => 'reel',
            'stories' => 'story',
            'tiktok' => 'tiktok',
            'posts' => 'post',
            'youtube' => 'youtube',
            'ugc' => 'reel',
            'live_instagram' => 'reel',
            'live_tiktok' => 'tiktok',
            'live_youtube' => 'youtube',
        ];

        $total = 0.0;
        foreach ($lines as $field => $key) {
            $count = (int) ($deliverable?->{$field} ?? 0);
            if ($count < 1) {
                continue;
            }
            $total += $count * $unit($key);
        }

        if ($total > 0) {
            return round($total, 2);
        }

        if ($deliverable !== null) {
            return 0.0;
        }

        foreach (['combo', 'reel', 'story', 'post', 'tiktok', 'youtube'] as $key) {
            $value = $unit($key);
            if ($value > 0) {
                return round($value, 2);
            }
        }

        return 0.0;
    }
}
