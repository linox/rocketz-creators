<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('creator_program_level_categories', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('creator_program_level_id');
            $table->unsignedInteger('position')->default(1);
            $table->string('name', 80);
            $table->string('description', 500)->nullable();
            $table->text('briefing')->nullable();
            $table->timestamps();

            $table->foreign('creator_program_level_id', 'plc_level_fk')
                ->references('id')
                ->on('creator_program_levels')
                ->cascadeOnDelete();
            $table->index(['creator_program_level_id', 'position'], 'plc_level_position');
        });

        Schema::table('campaigns', function (Blueprint $table) {
            $table->unsignedBigInteger('creator_program_id')->nullable()->after('creator_group_id');
            $table->unsignedBigInteger('creator_program_level_id')->nullable()->after('creator_program_id');
            $table->unsignedBigInteger('creator_program_level_category_id')->nullable()->after('creator_program_level_id');

            $table->foreign('creator_program_id', 'campaigns_program_fk')
                ->references('id')
                ->on('creator_programs')
                ->nullOnDelete();
            $table->foreign('creator_program_level_id', 'campaigns_program_level_fk')
                ->references('id')
                ->on('creator_program_levels')
                ->nullOnDelete();
            $table->foreign('creator_program_level_category_id', 'campaigns_program_category_fk')
                ->references('id')
                ->on('creator_program_level_categories')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('campaigns', function (Blueprint $table) {
            $table->dropForeign('campaigns_program_category_fk');
            $table->dropForeign('campaigns_program_level_fk');
            $table->dropForeign('campaigns_program_fk');
            $table->dropColumn([
                'creator_program_level_category_id',
                'creator_program_level_id',
                'creator_program_id',
            ]);
        });

        Schema::dropIfExists('creator_program_level_categories');
    }
};
