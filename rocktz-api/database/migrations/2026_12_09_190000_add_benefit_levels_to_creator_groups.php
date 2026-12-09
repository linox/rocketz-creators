<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('creator_groups', function (Blueprint $table) {
            $table->unsignedSmallInteger('position')->default(1);
        });

        $companyIds = DB::table('creator_groups')->distinct()->pluck('company_id');
        foreach ($companyIds as $companyId) {
            $ids = DB::table('creator_groups')
                ->where('company_id', $companyId)
                ->orderBy('id')
                ->pluck('id');
            $position = 1;
            foreach ($ids as $id) {
                DB::table('creator_groups')->where('id', $id)->update(['position' => $position]);
                $position++;
            }
        }

        Schema::table('creator_groups', function (Blueprint $table) {
            $table->unique(['company_id', 'position']);
        });

        Schema::table('creator_group_members', function (Blueprint $table) {
            $table->text('evaluation_note')->nullable();
            $table->timestamp('evaluated_at')->nullable();
            $table->foreignId('evaluated_by')->nullable()->constrained('users')->nullOnDelete();
        });

        Schema::create('creator_group_benefits', function (Blueprint $table) {
            $table->id();
            $table->foreignId('creator_group_id')->constrained()->cascadeOnDelete();
            $table->string('title');
            $table->text('description')->nullable();
            $table->unsignedSmallInteger('position')->default(1);
            $table->timestamps();
        });

        Schema::create('creator_group_criteria', function (Blueprint $table) {
            $table->id();
            $table->foreignId('creator_group_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->unsignedTinyInteger('max_score')->default(5);
            $table->unsignedSmallInteger('position')->default(1);
            $table->timestamps();
        });

        Schema::create('creator_group_scores', function (Blueprint $table) {
            $table->id();
            $table->foreignId('creator_group_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_group_criterion_id')->constrained('creator_group_criteria')->cascadeOnDelete();
            $table->unsignedTinyInteger('score');
            $table->timestamps();

            $table->unique(
                ['creator_group_id', 'creator_id', 'creator_group_criterion_id'],
                'group_score_unique',
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('creator_group_scores');
        Schema::dropIfExists('creator_group_criteria');
        Schema::dropIfExists('creator_group_benefits');

        Schema::table('creator_group_members', function (Blueprint $table) {
            $table->dropConstrainedForeignId('evaluated_by');
            $table->dropColumn(['evaluation_note', 'evaluated_at']);
        });

        Schema::table('creator_groups', function (Blueprint $table) {
            $table->dropUnique(['company_id', 'position']);
            $table->dropColumn('position');
        });
    }
};
