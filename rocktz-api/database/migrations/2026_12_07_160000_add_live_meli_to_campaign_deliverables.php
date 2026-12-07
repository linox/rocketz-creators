<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('campaign_deliverables', function (Blueprint $table) {
            if (! Schema::hasColumn('campaign_deliverables', 'live_meli')) {
                $table->unsignedInteger('live_meli')->default(0)->after('live_youtube');
            }
        });
    }

    public function down(): void
    {
        Schema::table('campaign_deliverables', function (Blueprint $table) {
            if (Schema::hasColumn('campaign_deliverables', 'live_meli')) {
                $table->dropColumn('live_meli');
            }
        });
    }
};
