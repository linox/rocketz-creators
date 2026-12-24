<?php

namespace Database\Factories;

use App\Enums\CreatorProgramStatus;
use App\Models\Company;
use App\Models\CreatorProgram;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<CreatorProgram>
 */
class CreatorProgramFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $name = fake()->unique()->words(3, true);

        return [
            'company_id' => Company::factory()->active(),
            'slug' => CreatorProgram::normalizeSlug($name).'-'.fake()->unique()->numerify('###'),
            'name' => $name,
            'subtitle' => fake()->optional()->sentence(4),
            'description' => fake()->optional()->sentence(),
            'template' => 'custom',
            'status' => CreatorProgramStatus::Draft,
            'primary_color' => '#8A3FFC',
            'button_color' => '#8A3FFC',
            'background_color' => '#F8F5FF',
            'ignore_missing_metrics' => true,
            'count_only_active_months' => true,
            'bonus_enabled' => true,
        ];
    }

    public function published(): static
    {
        return $this->state(fn () => [
            'status' => CreatorProgramStatus::Published,
            'published_at' => now(),
        ]);
    }
}
