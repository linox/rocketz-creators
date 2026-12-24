<?php

namespace App\Enums;

enum CreatorProgramStatus: string
{
    case Draft = 'draft';
    case Published = 'published';
    case Disabled = 'disabled';
}
