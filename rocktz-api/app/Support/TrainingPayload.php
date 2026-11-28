<?php

namespace App\Support;

use App\Models\Creator;
use App\Models\Training;
use App\Models\TrainingAssignment;
use App\Models\TrainingLesson;
use App\Models\TrainingLessonProgress;
use App\Models\TrainingQuizAttempt;
use App\Services\TrainingGate;

class TrainingPayload
{
    public function __construct(private readonly TrainingGate $gate) {}

    /**
     * @return array<string, mixed>
     */
    public function summary(Training $training): array
    {
        return [
            'id' => (int) $training->id,
            'company_id' => (int) $training->company_id,
            'company' => $this->company($training),
            'title' => $training->title,
            'description' => $training->description,
            'status' => $training->status?->value,
            'has_quiz' => (bool) $training->has_quiz,
            'quiz_passing_score' => $training->quiz_passing_score,
            'modules_count' => (int) ($training->modules_count ?? 0),
            'lessons_count' => (int) ($training->lessons_count ?? 0),
            'assignments_count' => (int) ($training->assignments_count ?? 0),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function creatorSummary(Training $training, int $creatorId): array
    {
        $assignment = $training->relationLoaded('assignments')
            ? $training->assignments->firstWhere('creator_id', $creatorId)
            : null;

        return [
            'id' => (int) $training->id,
            'company_id' => (int) $training->company_id,
            'company' => $this->company($training),
            'title' => $training->title,
            'description' => $training->description,
            'status' => $training->status?->value,
            'has_quiz' => (bool) $training->has_quiz,
            'quiz_passing_score' => $training->quiz_passing_score,
            'required' => (bool) ($assignment?->required ?? false),
            'modules_count' => (int) ($training->modules_count ?? 0),
            'lessons_count' => (int) ($training->lessons_count ?? 0),
            'progress' => $this->gate->snapshot($training, $creatorId),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function detail(Training $training): array
    {
        $training->loadMissing(['company:id,name', 'modules.lessons', 'questions.options']);

        return [
            ...$this->summary($training),
            'modules' => $training->modules->map(fn ($module) => [
                'id' => (int) $module->id,
                'title' => $module->title,
                'description' => $module->description,
                'position' => (int) $module->position,
                'lessons' => $module->lessons->map(fn (TrainingLesson $lesson) => $this->lesson($lesson, false))->values(),
            ])->values(),
            'questions' => $training->questions->map(fn ($question) => [
                'id' => (int) $question->id,
                'prompt' => $question->prompt,
                'position' => (int) $question->position,
                'options' => $question->options->map(fn ($option) => [
                    'id' => (int) $option->id,
                    'label' => $option->label,
                    'is_correct' => (bool) $option->is_correct,
                    'position' => (int) $option->position,
                ])->values(),
            ])->values(),
            'assignments' => $this->assignments($training),
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function assignments(Training $training): array
    {
        $training->loadMissing('assignments.creator:id,artistic_name,full_name,photo_url');
        $ids = $training->assignments->map(fn (TrainingAssignment $row) => (int) $row->creator_id)->all();
        $snapshots = $this->gate->snapshots($training, $ids);

        return $training->assignments->map(function (TrainingAssignment $row) use ($snapshots) {
            $creator = $row->creator;

            return [
                'id' => (int) $row->id,
                'creator_id' => (int) $row->creator_id,
                'required' => (bool) $row->required,
                'creator' => $creator ? $this->creator($creator) : null,
                'progress' => $snapshots[(int) $row->creator_id] ?? null,
            ];
        })->values()->all();
    }

    /**
     * @return array<string, mixed>
     */
    public function player(Training $training, int $creatorId): array
    {
        $training->loadMissing(['company:id,name', 'modules.lessons', 'questions.options', 'assignments']);
        $assignment = $training->assignments->firstWhere('creator_id', $creatorId);
        $lessonIds = $training->modules->flatMap->lessons->map(fn (TrainingLesson $lesson) => (int) $lesson->id)->all();
        $rows = TrainingLessonProgress::query()
            ->where('creator_id', $creatorId)
            ->whereIn('training_lesson_id', $lessonIds)
            ->get()
            ->keyBy('training_lesson_id');
        $attempt = TrainingQuizAttempt::query()
            ->where('training_id', $training->id)
            ->where('creator_id', $creatorId)
            ->latest('id')
            ->first();

        return [
            'id' => (int) $training->id,
            'company_id' => (int) $training->company_id,
            'company' => $this->company($training),
            'title' => $training->title,
            'description' => $training->description,
            'status' => $training->status?->value,
            'has_quiz' => (bool) $training->has_quiz,
            'quiz_passing_score' => $training->quiz_passing_score,
            'required' => (bool) ($assignment?->required ?? false),
            'progress' => $this->gate->snapshot($training, $creatorId),
            'modules' => $training->modules->map(fn ($module) => [
                'id' => (int) $module->id,
                'title' => $module->title,
                'description' => $module->description,
                'position' => (int) $module->position,
                'lessons' => $module->lessons->map(function (TrainingLesson $lesson) use ($rows) {
                    $row = $rows->get($lesson->id);

                    return [
                        ...$this->lesson($lesson, true),
                        'progress_percent' => (int) ($row?->progress_percent ?? 0),
                        'completed_at' => $row?->completed_at?->toIso8601String(),
                    ];
                })->values(),
            ])->values(),
            'questions' => $training->has_quiz ? $training->questions->map(fn ($question) => [
                'id' => (int) $question->id,
                'prompt' => $question->prompt,
                'options' => $question->options->map(fn ($option) => [
                    'id' => (int) $option->id,
                    'label' => $option->label,
                ])->values(),
            ])->values() : [],
            'latest_attempt' => $attempt ? [
                'score_percent' => (int) $attempt->score_percent,
                'passed' => (bool) $attempt->passed,
                'answers' => $attempt->answers ?? [],
            ] : null,
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function viewers(TrainingLesson $lesson): array
    {
        return TrainingLessonProgress::query()
            ->where('training_lesson_id', $lesson->id)
            ->with('creator:id,artistic_name,full_name,photo_url')
            ->orderByDesc('updated_at')
            ->get()
            ->map(function (TrainingLessonProgress $row) {
                $creator = $row->creator;

                return [
                    'creator_id' => (int) $row->creator_id,
                    'creator' => $creator ? $this->creator($creator) : null,
                    'progress_percent' => (int) $row->progress_percent,
                    'completed_at' => $row->completed_at?->toIso8601String(),
                    'updated_at' => $row->updated_at?->toIso8601String(),
                ];
            })
            ->values()
            ->all();
    }

    /**
     * @return array<string, mixed>
     */
    private function lesson(TrainingLesson $lesson, bool $hidePath): array
    {
        $payload = [
            'id' => (int) $lesson->id,
            'title' => $lesson->title,
            'body' => $lesson->body,
            'position' => (int) $lesson->position,
            'video_url' => $this->videoUrl($lesson->video_path),
        ];
        if (! $hidePath) {
            $payload['video_path'] = $lesson->video_path;
        }

        return $payload;
    }

    /**
     * @return array{id: int, name: string}|null
     */
    private function company(Training $training): ?array
    {
        $company = $training->relationLoaded('company') ? $training->company : null;
        if (! $company) {
            return null;
        }

        return [
            'id' => (int) $company->id,
            'name' => $company->name,
        ];
    }

    /**
     * @return array{id: int, artistic_name: string|null, full_name: string|null, photo_url: string|null}
     */
    private function creator(Creator $creator): array
    {
        return [
            'id' => (int) $creator->id,
            'artistic_name' => $creator->artistic_name,
            'full_name' => $creator->full_name,
            'photo_url' => MediaUrl::publicAbsolute($creator->photo_url),
        ];
    }

    private function videoUrl(?string $path): ?string
    {
        $path = trim((string) $path);
        if ($path === '') {
            return null;
        }
        if (str_starts_with($path, 'http://') || str_starts_with($path, 'https://')) {
            return MediaUrl::publicAbsolute($path);
        }

        return MediaUrl::deliveryUrl($path);
    }
}
