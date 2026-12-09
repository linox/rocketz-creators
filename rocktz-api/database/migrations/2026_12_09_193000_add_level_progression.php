<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('companies', function (Blueprint $table) {
            $table->unsignedSmallInteger('level_points_per_like')->default(1);
            $table->unsignedSmallInteger('level_points_per_comment')->default(2);
            $table->unsignedSmallInteger('level_points_per_share')->default(1);
            $table->unsignedSmallInteger('level_points_per_view')->default(0);
            $table->unsignedSmallInteger('level_points_per_engagement')->default(1);
        });

        Schema::table('creator_groups', function (Blueprint $table) {
            $table->unsignedInteger('points_required')->default(0);
        });
    }

    public function down(): void
    {
        Schema::table('creator_groups', function (Blueprint $table) {
            $table->dropColumn('points_required');
        });

        Schema::table('companies', function (Blueprint $table) {
            $table->dropColumn([
                'level_points_per_like',
                'level_points_per_comment',
                'level_points_per_share',
                'level_points_per_view',
                'level_points_per_engagement',
            ]);
        });
    }
};
