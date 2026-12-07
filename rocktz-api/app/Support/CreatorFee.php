<?php

namespace App\Support;

use App\Models\Campaign;
use App\Models\Creator;

class CreatorFee
{
    /**
     * Fee charged for one creator on a cash campaign, including contrato direto.
     * The campaign cache wins. When it was never informed, the creator rate card is used.
     *
     * @param  array<string, mixed>|null  $quota
     */
    public static function quoted(Campaign $campaign, ?Creator $creator, ?array $quota = null): float
    {
        if ($campaign->is_barter || $campaign->is_benefit_coupon) {
            return 0.0;
        }

        $cache = round((float) ($campaign->creator_cache ?? 0), 2);
        if ($cache > 0) {
            return $cache;
        }

        if ($creator === null) {
            return 0.0;
        }

        return self::fromRateCard($campaign, $creator, $quota);
    }

    /**
     * @param  array<string, mixed>|null  $quota
     */
    private static function fromRateCard(Campaign $campaign, Creator $creator, ?array $quota): float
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
            'live_meli' => 'reel',
        ];

        $total = 0.0;
        $pieces = 0;
        foreach ($lines as $field => $key) {
            $count = is_array($quota)
                ? max(0, (int) ($quota[$field] ?? 0))
                : (int) ($deliverable?->{$field} ?? 0);
            if ($count < 1) {
                continue;
            }
            $pieces += $count;
            $total += $count * $unit($key);
        }

        if ($total > 0) {
            return round($total, 2);
        }

        $combo = $unit('combo');
        if ($combo > 0) {
            return round($combo, 2);
        }

        $positives = [];
        foreach (['reel', 'story', 'post', 'tiktok', 'youtube', 'kwai'] as $key) {
            $value = $unit($key);
            if ($value > 0) {
                $positives[$key] = $value;
            }
        }
        if ($positives === []) {
            return 0.0;
        }

        if ($pieces < 1) {
            return round($positives['reel'] ?? reset($positives), 2);
        }

        if (count($positives) === 1) {
            return round($pieces * reset($positives), 2);
        }

        return 0.0;
    }
}
