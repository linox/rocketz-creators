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
            $table->string('delivery_mode', 20)->default('links')->after('color');
            $table->foreignId('recurring_contract_id')->nullable()->after('delivery_mode')->constrained('recurring_contracts')->nullOnDelete();
            $table->unsignedSmallInteger('monthly_quota')->default(0)->after('recurring_contract_id');
        });

        $quotas = [1 => 0, 2 => 2, 3 => 3, 4 => 0];
        foreach (DB::table('creator_program_levels')->orderBy('id')->get() as $level) {
            $position = (int) $level->position;
            DB::table('creator_program_levels')->where('id', $level->id)->update([
                'delivery_mode' => $position === 4 ? 'recurring' : 'links',
                'monthly_quota' => $quotas[$position] ?? 0,
            ]);
        }

        Schema::create('creator_program_contents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('creator_program_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_program_level_id')->nullable()->constrained('creator_program_levels')->nullOnDelete();
            $table->string('url', 2048);
            $table->date('reference_month');
            $table->timestamps();

            $table->index(['creator_program_id', 'creator_id', 'reference_month'], 'creator_program_contents_month');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('creator_program_contents');
        Schema::table('creator_program_levels', function (Blueprint $table) {
            $table->dropConstrainedForeignId('recurring_contract_id');
            $table->dropColumn(['delivery_mode', 'monthly_quota']);
        });
    }
};
