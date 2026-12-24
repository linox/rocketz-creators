<?php

use App\Support\ProgramHashtags;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('creator_program_levels', function (Blueprint $table) {
            $table->json('hashtags')->nullable()->after('monthly_quota');
        });

        $programs = DB::table('creator_programs')->select('id', 'hashtags')->get();
        foreach ($programs as $program) {
            $tags = ProgramHashtags::parse(json_decode((string) $program->hashtags, true) ?: $program->hashtags);
            if ($tags === []) {
                continue;
            }
            DB::table('creator_program_levels')
                ->where('creator_program_id', $program->id)
                ->where('delivery_mode', 'links')
                ->whereNull('hashtags')
                ->update(['hashtags' => json_encode($tags)]);
        }
    }

    public function down(): void
    {
        Schema::table('creator_program_levels', function (Blueprint $table) {
            $table->dropColumn('hashtags');
        });
    }
};
