<?php

namespace App\Support;

class CreatorProgramTemplates
{
    /**
     * @return list<array{key: string, name: string}>
     */
    public static function catalog(): array
    {
        return [
            ['key' => 'cricut_2027', 'name' => 'Cricut Creatorz 2027'],
            ['key' => 'custom', 'name' => 'custom'],
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    public static function definition(string $key): ?array
    {
        return match ($key) {
            'cricut_2027' => self::cricut2027(),
            default => null,
        };
    }

    /**
     * @return array<string, mixed>
     */
    public static function cricut2027(): array
    {
        return [
            'template' => 'cricut_2027',
            'name' => 'Cricut Creatorz 2027',
            'subtitle' => 'Estrelas da Cricut · Time 2027',
            'description' => 'Programa com categorias. Cada pessoa entra no lugar que combina com a sua força e sabe como pode crescer. Os mesmos critérios, pesos e metas valem para todas.',
            'primary_color' => '#00A88F',
            'button_color' => '#0F766E',
            'background_color' => '#F3FBFA',
            'ignore_missing_metrics' => true,
            'count_only_active_months' => true,
            'bonus_enabled' => true,
            'hashtags' => ['CricutCreatorz2027'],
            'levels' => [
                [
                    'name' => 'Inspira',
                    'description' => 'Quem usa a Cricut.',
                    'entry_criterion' => 'Ter uma máquina Cricut',
                    'delivery' => 'Nada fixo, só incentivo a postar',
                    'perk' => 'Sem contrato e sem comissão',
                    'min_score' => 0,
                    'color' => '#0EA5E9',
                    'delivery_mode' => 'links',
                    'monthly_quota' => 0,
                    'hashtags' => ['CricutCreatorz2027'],
                ],
                [
                    'name' => 'Creator',
                    'description' => 'Quem se destaca.',
                    'entry_criterion' => 'Qualidade de imagem, áudio e edição',
                    'delivery' => '1 post e 1 story por mês',
                    'perk' => 'Sem contrato, com 3% de comissão',
                    'min_score' => 40,
                    'color' => '#14B8A6',
                    'delivery_mode' => 'links',
                    'monthly_quota' => 2,
                    'hashtags' => ['CricutCreatorz2027'],
                ],
                [
                    'name' => 'Expert',
                    'description' => 'Quem produz e ensina.',
                    'entry_criterion' => 'Vendas pelo cupom e qualidade da live',
                    'delivery' => '2 posts por mês e conteúdo longo',
                    'perk' => 'Contrato sem valor fixo, com 5% de comissão',
                    'min_score' => 65,
                    'color' => '#F59E0B',
                    'delivery_mode' => 'links',
                    'monthly_quota' => 3,
                    'hashtags' => ['CricutCreatorz2027'],
                ],
                [
                    'name' => 'Estrelas',
                    'description' => 'O time oficial da Cricut.',
                    'entry_criterion' => 'Influência na venda e comunidade forte',
                    'delivery' => '3 posts por mês (1 longo) e campanhas',
                    'perk' => 'Remuneração fixa, máquinas, materiais e 5% de comissão',
                    'min_score' => 85,
                    'color' => '#A855F7',
                    'delivery_mode' => 'recurring',
                    'monthly_quota' => 0,
                ],
            ],
            'criteria' => [
                [
                    'key' => 'sales',
                    'name' => 'Vendas',
                    'description' => 'Média de pedidos por mês feitos com o cupom dela',
                    'source' => 'coupon_orders',
                    'direction' => 'higher',
                    'target' => 3,
                    'weight' => 35,
                    'unit' => 'orders',
                ],
                [
                    'key' => 'engagement',
                    'name' => 'Engajamento',
                    'description' => 'Curtidas e comentários em relação às views. Só Reels e TikTok.',
                    'source' => 'engagement',
                    'direction' => 'higher',
                    'target' => 4,
                    'weight' => 30,
                    'unit' => 'percent',
                ],
                [
                    'key' => 'cpm',
                    'name' => 'CPM',
                    'description' => 'Quanto custa cada mil views nos vídeos dela. Só Reels e TikTok.',
                    'source' => 'cpm',
                    'direction' => 'lower',
                    'target' => 50,
                    'weight' => 20,
                    'unit' => 'currency',
                ],
                [
                    'key' => 'views',
                    'name' => 'Views',
                    'description' => 'Média de views por vídeo, incluindo os virais. Só Reels e TikTok.',
                    'source' => 'views',
                    'direction' => 'higher',
                    'target' => 30000,
                    'weight' => 15,
                    'unit' => 'views',
                ],
            ],
        ];
    }
}
