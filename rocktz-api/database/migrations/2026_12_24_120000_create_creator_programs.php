<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('creator_programs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('slug', 80);
            $table->string('name', 120);
            $table->string('subtitle', 180)->nullable();
            $table->text('description')->nullable();
            $table->string('template', 40)->default('custom');
            $table->string('status', 20)->default('draft');
            $table->string('logo_url', 500)->nullable();
            $table->string('banner_url', 500)->nullable();
            $table->string('primary_color', 20)->nullable();
            $table->string('button_color', 20)->nullable();
            $table->string('background_color', 20)->nullable();
            $table->boolean('ignore_missing_metrics')->default(true);
            $table->boolean('count_only_active_months')->default(true);
            $table->boolean('bonus_enabled')->default(true);
            $table->timestamp('published_at')->nullable();
            $table->timestamps();

            $table->unique('slug');
            $table->index(['company_id', 'status']);
        });

        Schema::create('creator_program_levels', function (Blueprint $table) {
            $table->id();
            $table->foreignId('creator_program_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('position')->default(1);
            $table->string('name', 80);
            $table->text('description')->nullable();
            $table->string('entry_criterion', 255)->nullable();
            $table->string('delivery', 255)->nullable();
            $table->string('perk', 255)->nullable();
            $table->unsignedInteger('min_score')->default(0);
            $table->timestamps();

            $table->index(['creator_program_id', 'position']);
        });

        Schema::create('creator_program_criteria', function (Blueprint $table) {
            $table->id();
            $table->foreignId('creator_program_id')->constrained()->cascadeOnDelete();
            $table->string('key', 40);
            $table->string('name', 80);
            $table->string('description', 255)->nullable();
            $table->string('source', 40);
            $table->string('direction', 20)->default('higher');
            $table->decimal('target', 12, 2)->default(0);
            $table->unsignedTinyInteger('weight')->default(0);
            $table->string('unit', 20)->nullable();
            $table->unsignedSmallInteger('position')->default(1);
            $table->timestamps();

            $table->unique(['creator_program_id', 'key']);
        });

        Schema::create('creator_program_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('creator_program_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_program_level_id')->nullable()->constrained('creator_program_levels')->nullOnDelete();
            $table->timestamp('joined_at')->nullable();
            $table->timestamps();

            $table->unique(['creator_program_id', 'creator_id']);
        });

        Schema::create('creator_program_metrics', function (Blueprint $table) {
            $table->id();
            $table->foreignId('creator_program_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_program_criterion_id')->constrained('creator_program_criteria')->cascadeOnDelete();
            $table->date('reference_month');
            $table->decimal('value', 14, 4);
            $table->timestamps();

            $table->unique(
                ['creator_program_id', 'creator_id', 'creator_program_criterion_id', 'reference_month'],
                'creator_program_metrics_unique',
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('creator_program_metrics');
        Schema::dropIfExists('creator_program_members');
        Schema::dropIfExists('creator_program_criteria');
        Schema::dropIfExists('creator_program_levels');
        Schema::dropIfExists('creator_programs');
    }
};
