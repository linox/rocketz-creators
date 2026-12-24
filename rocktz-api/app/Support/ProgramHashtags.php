<?php

namespace App\Support;

class ProgramHashtags
{
    /**
     * @return list<string>
     */
    public static function parse(mixed $value): array
    {
        $chunks = [];
        if (is_array($value)) {
            foreach ($value as $item) {
                if (is_scalar($item)) {
                    $chunks[] = (string) $item;
                }
            }
        } elseif (is_scalar($value)) {
            $chunks[] = (string) $value;
        }

        $tags = [];
        foreach ($chunks as $chunk) {
            foreach (preg_split('/[\s,;]+/u', $chunk) ?: [] as $part) {
                $tag = self::normalize($part);
                if ($tag !== '') {
                    $tags[$tag] = $tag;
                }
            }
        }

        return array_values($tags);
    }

    public static function normalize(?string $value): string
    {
        $tag = mb_strtolower(trim((string) $value));
        $tag = ltrim($tag, '#');
        $tag = (string) preg_replace('/[^\p{L}\p{N}_]/u', '', $tag);

        return $tag;
    }

    /**
     * @param  list<string>  $tags
     */
    public static function captionMatches(?string $caption, array $tags): bool
    {
        if ($tags === []) {
            return false;
        }

        $found = self::fromCaption($caption);
        foreach ($tags as $tag) {
            if (in_array($tag, $found, true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @return list<string>
     */
    public static function fromCaption(?string $caption): array
    {
        $text = (string) $caption;
        if ($text === '') {
            return [];
        }

        preg_match_all('/#([\p{L}\p{N}_]+)/u', $text, $matches);
        $tags = [];
        foreach ($matches[1] ?? [] as $raw) {
            $tag = self::normalize((string) $raw);
            if ($tag !== '') {
                $tags[$tag] = $tag;
            }
        }

        return array_values($tags);
    }

    /**
     * @param  list<string>  $tags
     */
    public static function display(array $tags): string
    {
        return implode(' ', array_map(fn (string $tag) => '#'.$tag, $tags));
    }
}
