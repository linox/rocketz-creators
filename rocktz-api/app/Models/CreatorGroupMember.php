<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\Pivot;

class CreatorGroupMember extends Pivot
{
    public $incrementing = true;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'evaluated_at' => 'datetime',
        ];
    }
}
