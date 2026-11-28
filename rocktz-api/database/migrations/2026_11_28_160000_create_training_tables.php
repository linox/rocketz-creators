<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('trainings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('title');
            $table->text('description')->nullable();
            $table->string('status')->default('draft');
            $table->boolean('has_quiz')->default(false);
            $table->unsignedTinyInteger('quiz_passing_score')->nullable();
            $table->timestamps();

            $table->index(['company_id', 'status']);
        });

        Schema::create('training_modules', function (Blueprint $table) {
            $table->id();
            $table->foreignId('training_id')->constrained()->cascadeOnDelete();
            $table->string('title');
            $table->text('description')->nullable();
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();
        });

        Schema::create('training_lessons', function (Blueprint $table) {
            $table->id();
            $table->foreignId('training_module_id')->constrained()->cascadeOnDelete();
            $table->string('title');
            $table->text('body')->nullable();
            $table->string('video_path', 2048)->nullable();
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();
        });

        Schema::create('training_questions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('training_id')->constrained()->cascadeOnDelete();
            $table->text('prompt');
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();
        });

        Schema::create('training_question_options', function (Blueprint $table) {
            $table->id();
            $table->foreignId('training_question_id')->constrained()->cascadeOnDelete();
            $table->string('label');
            $table->boolean('is_correct')->default(false);
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();
        });

        Schema::create('training_assignments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('training_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_id')->constrained()->cascadeOnDelete();
            $table->boolean('required')->default(true);
            $table->timestamps();

            $table->unique(['training_id', 'creator_id']);
        });

        Schema::create('training_lesson_progress', function (Blueprint $table) {
            $table->id();
            $table->foreignId('training_lesson_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('progress_percent')->default(0);
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->unique(['training_lesson_id', 'creator_id']);
        });

        Schema::create('training_quiz_attempts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('training_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('score_percent');
            $table->boolean('passed')->default(false);
            $table->json('answers');
            $table->timestamps();

            $table->index(['training_id', 'creator_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('training_quiz_attempts');
        Schema::dropIfExists('training_lesson_progress');
        Schema::dropIfExists('training_assignments');
        Schema::dropIfExists('training_question_options');
        Schema::dropIfExists('training_questions');
        Schema::dropIfExists('training_lessons');
        Schema::dropIfExists('training_modules');
        Schema::dropIfExists('trainings');
    }
};
