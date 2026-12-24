<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('creator_program_invites', function (Blueprint $table) {
            $table->id();
            $table->foreignId('creator_program_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_id')->constrained()->cascadeOnDelete();
            $table->foreignId('creator_program_level_id')->nullable()->constrained('creator_program_levels')->nullOnDelete();
            $table->string('kind', 20);
            $table->string('status', 20)->default('pending');
            $table->text('note')->nullable();
            $table->foreignId('invited_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('responded_at')->nullable();
            $table->timestamps();

            $table->index(['creator_program_id', 'status']);
            $table->index(['creator_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('creator_program_invites');
    }
};
