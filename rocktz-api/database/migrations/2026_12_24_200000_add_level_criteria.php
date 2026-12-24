<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('creator_program_criteria', function (Blueprint $table) {
            $table->index('creator_program_id');
        });

        Schema::table('creator_program_criteria', function (Blueprint $table) {
            $table->dropUnique(['creator_program_id', 'key']);
            $table->foreignId('creator_program_level_id')
                ->nullable()
                ->after('creator_program_id')
                ->constrained('creator_program_levels')
                ->cascadeOnDelete();
        });

        $programs = DB::table('creator_programs')->pluck('id');
        foreach ($programs as $programId) {
            $levels = DB::table('creator_program_levels')
                ->where('creator_program_id', $programId)
                ->orderBy('position')
                ->orderBy('id')
                ->get();
            $criteria = DB::table('creator_program_criteria')
                ->where('creator_program_id', $programId)
                ->whereNull('creator_program_level_id')
                ->orderBy('position')
                ->orderBy('id')
                ->get();

            if ($levels->isEmpty() || $criteria->isEmpty()) {
                continue;
            }

            $map = [];
            foreach ($levels as $level) {
                foreach ($criteria as $criterion) {
                    $newId = DB::table('creator_program_criteria')->insertGetId([
                        'creator_program_id' => $programId,
                        'creator_program_level_id' => $level->id,
                        'key' => $criterion->key,
                        'name' => $criterion->name,
                        'description' => $criterion->description,
                        'source' => $criterion->source,
                        'direction' => $criterion->direction,
                        'target' => $criterion->target,
                        'weight' => $criterion->weight,
                        'unit' => $criterion->unit,
                        'position' => $criterion->position,
                        'created_at' => $criterion->created_at,
                        'updated_at' => $criterion->updated_at,
                    ]);
                    $map[$level->id][$criterion->id] = $newId;
                }
            }

            $members = DB::table('creator_program_members')
                ->where('creator_program_id', $programId)
                ->get(['creator_id', 'creator_program_level_id']);
            $levelByCreator = [];
            foreach ($members as $member) {
                $levelByCreator[(int) $member->creator_id] = $member->creator_program_level_id
                    ? (int) $member->creator_program_level_id
                    : (int) $levels->first()->id;
            }

            $metrics = DB::table('creator_program_metrics')
                ->where('creator_program_id', $programId)
                ->get();
            foreach ($metrics as $metric) {
                $levelId = $levelByCreator[(int) $metric->creator_id] ?? (int) $levels->first()->id;
                $newCriterionId = $map[$levelId][$metric->creator_program_criterion_id] ?? null;
                if (! $newCriterionId) {
                    continue;
                }
                DB::table('creator_program_metrics')
                    ->where('id', $metric->id)
                    ->update(['creator_program_criterion_id' => $newCriterionId]);
            }

            DB::table('creator_program_criteria')
                ->where('creator_program_id', $programId)
                ->whereNull('creator_program_level_id')
                ->delete();
        }

        Schema::table('creator_program_criteria', function (Blueprint $table) {
            $table->unique(['creator_program_level_id', 'key']);
        });
    }

    public function down(): void
    {
        Schema::table('creator_program_criteria', function (Blueprint $table) {
            $table->dropUnique(['creator_program_level_id', 'key']);
            $table->dropConstrainedForeignId('creator_program_level_id');
            $table->unique(['creator_program_id', 'key']);
            $table->dropIndex(['creator_program_id']);
        });
    }
};
