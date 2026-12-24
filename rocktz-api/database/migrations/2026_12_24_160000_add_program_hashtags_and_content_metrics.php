<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('creator_programs', function (Blueprint $table) {
            $table->json('hashtags')->nullable()->after('bonus_enabled');
        });

        Schema::table('creator_program_contents', function (Blueprint $table) {
            $table->string('shortcode', 64)->nullable()->after('url');
            $table->text('caption')->nullable()->after('shortcode');
            $table->string('content_type', 20)->default('reel')->after('caption');
            $table->string('source', 20)->default('manual')->after('content_type');
            $table->unsignedInteger('likes')->nullable()->after('source');
            $table->unsignedInteger('comments')->nullable()->after('likes');
            $table->unsignedInteger('views')->nullable()->after('comments');
            $table->decimal('engagement', 8, 2)->nullable()->after('views');
            $table->timestamp('posted_at')->nullable()->after('engagement');
            $table->timestamp('metrics_synced_at')->nullable()->after('posted_at');

            $table->unique(['creator_program_id', 'shortcode'], 'creator_program_contents_shortcode');
        });
    }

    public function down(): void
    {
        Schema::table('creator_program_contents', function (Blueprint $table) {
            $table->dropUnique('creator_program_contents_shortcode');
            $table->dropColumn([
                'shortcode',
                'caption',
                'content_type',
                'source',
                'likes',
                'comments',
                'views',
                'engagement',
                'posted_at',
                'metrics_synced_at',
            ]);
        });

        Schema::table('creator_programs', function (Blueprint $table) {
            $table->dropColumn('hashtags');
        });
    }
};
