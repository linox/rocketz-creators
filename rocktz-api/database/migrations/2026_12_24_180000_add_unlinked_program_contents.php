<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('creator_program_contents', function (Blueprint $table) {
            $table->dropForeign(['creator_id']);
        });

        Schema::table('creator_program_contents', function (Blueprint $table) {
            $table->unsignedBigInteger('creator_id')->nullable()->change();
            $table->foreign('creator_id')->references('id')->on('creators')->nullOnDelete();
            $table->string('instagram_handle', 80)->nullable()->after('creator_id');
        });
    }

    public function down(): void
    {
        Schema::table('creator_program_contents', function (Blueprint $table) {
            $table->dropForeign(['creator_id']);
            $table->dropColumn('instagram_handle');
        });

        Schema::table('creator_program_contents', function (Blueprint $table) {
            $table->unsignedBigInteger('creator_id')->nullable(false)->change();
            $table->foreign('creator_id')->references('id')->on('creators')->cascadeOnDelete();
        });
    }
};
