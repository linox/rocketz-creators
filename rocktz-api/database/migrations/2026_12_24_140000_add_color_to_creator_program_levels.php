<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('creator_program_levels', function (Blueprint $table) {
            $table->string('color', 20)->nullable()->after('min_score');
        });

        $palette = ['#0EA5E9', '#14B8A6', '#F59E0B', '#A855F7', '#F43F5E', '#6366F1'];
        $levels = DB::table('creator_program_levels')->orderBy('creator_program_id')->orderBy('position')->get();
        foreach ($levels as $level) {
            $index = max(((int) $level->position) - 1, 0) % count($palette);
            DB::table('creator_program_levels')->where('id', $level->id)->update([
                'color' => $palette[$index],
            ]);
        }
    }

    public function down(): void
    {
        Schema::table('creator_program_levels', function (Blueprint $table) {
            $table->dropColumn('color');
        });
    }
};
