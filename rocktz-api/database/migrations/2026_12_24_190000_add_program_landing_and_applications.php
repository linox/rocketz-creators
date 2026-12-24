<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('creator_programs', function (Blueprint $table) {
            $table->string('landing_status', 20)->default('draft')->after('status');
            $table->string('landing_title', 180)->nullable()->after('landing_status');
            $table->text('landing_description')->nullable()->after('landing_title');
            $table->text('landing_details')->nullable()->after('landing_description');
            $table->string('landing_cta_text', 80)->nullable()->after('landing_details');
            $table->timestamp('landing_published_at')->nullable()->after('landing_cta_text');
        });

        Schema::create('creator_program_applications', function (Blueprint $table) {
            $table->id();
            $table->foreignId('creator_program_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_id')->constrained()->cascadeOnDelete();
            $table->string('status', 20)->default('pending');
            $table->timestamps();

            $table->unique(['creator_program_id', 'creator_id'], 'creator_program_applications_unique');
            $table->index(['creator_program_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('creator_program_applications');
        Schema::table('creator_programs', function (Blueprint $table) {
            $table->dropColumn([
                'landing_status',
                'landing_title',
                'landing_description',
                'landing_details',
                'landing_cta_text',
                'landing_published_at',
            ]);
        });
    }
};
