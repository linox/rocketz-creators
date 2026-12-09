<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('company_level_qualities', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('key', 40)->nullable();
            $table->string('name', 80);
            $table->unsignedTinyInteger('max_score')->default(5);
            $table->unsignedSmallInteger('points')->default(2);
            $table->unsignedSmallInteger('position');
            $table->timestamps();

            $table->unique(['company_id', 'key']);
        });

        Schema::create('company_level_quality_scores', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_level_quality_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('score');
            $table->timestamps();

            $table->unique(['company_level_quality_id', 'creator_id'], 'level_quality_score_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('company_level_quality_scores');
        Schema::dropIfExists('company_level_qualities');
    }
};
