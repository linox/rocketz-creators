<?php

namespace App\Services;

use App\Enums\TrainingStatus;
use App\Models\Training;
use App\Models\TrainingLesson;
use App\Models\TrainingLessonProgress;
use App\Models\TrainingQuizAttempt;
use Illuminate\Support\Collection;

class TrainingGate
{
    public const COMPLETE_PERCENT = 90;

    /**
     * @param  list<int>  $creatorIds
     * @return array<int, array{participation_percent: int, completed_lessons: int, total_lessons: int, quiz_score: int|null, approved: bool, status: string}>
     */
    public function snapshots(Training $training, array $creatorIds): array
    {
        $creatorIds = array_values(array_unique(array_map('intval', $creatorIds)));
        if ($creatorIds === []) {
            return [];
        }

        $lessonIds = $training->lessons()->pluck('training_lessons.id')->map(fn ($id) => (int) $id)->all();
        $total = count($lessonIds);
        $completed = collect();
        $touched = collect();
        if ($total > 0) {
            $completed = TrainingLessonProgress::query()
                ->selectRaw('creator_id, COUNT(*) as completed')
                ->whereIn('training_lesson_id', $lessonIds)
                ->whereIn('creator_id', $creatorIds)
                ->whereNotNull('completed_at')
                ->groupBy('creator_id')
                ->pluck('completed', 'creator_id');
            $touched = TrainingLessonProgress::query()
                ->whereIn('training_lesson_id', $lessonIds)
                ->whereIn('creator_id', $creatorIds)
                ->distinct()
                ->pluck('creator_id');
        }

        $best = $training->has_quiz
            ? TrainingQuizAttempt::query()
                ->selectRaw('creator_id, MAX(score_percent) as best')
                ->where('training_id', $training->id)
                ->whereIn('creator_id', $creatorIds)
                ->groupBy('creator_id')
                ->pluck('best', 'creator_id')
            : collect();

        $passing = (int) ($training->quiz_passing_score ?? 0);
        $out = [];
        foreach ($creatorIds as $creatorId) {
            $done = (int) $completed->get($creatorId, $completed->get((string) $creatorId, 0));
            $score = $best->has($creatorId) || $best->has((string) $creatorId)
                ? (int) $best->get($creatorId, $best->get((string) $creatorId))
                : null;
            $lessonsDone = $total > 0 && $done === $total;
            $quizOk = ! $training->has_quiz || ($score !== null && $score >= $passing && $passing >= 1);
            $approved = $lessonsDone && $quizOk;
            $started = $touched->contains($creatorId) || $score !== null;
            $out[$creatorId] = [
                'participation_percent' => $total === 0 ? 0 : (int) round($done / $total * 100),
                'completed_lessons' => $done,
                'total_lessons' => $total,
                'quiz_score' => $score,
                'approved' => $approved,
                'status' => $approved ? 'approved' : ($started ? 'in_progress' : 'not_started'),
            ];
        }

        return $out;
    }

    /**
     * @return array{participation_percent: int, completed_lessons: int, total_lessons: int, quiz_score: int|null, approved: bool, status: string}
     */
    public function snapshot(Training $training, int $creatorId): array
    {
        return $this->snapshots($training, [$creatorId])[$creatorId];
    }

    public function isApproved(Training $training, int $creatorId): bool
    {
        return $this->snapshot($training, $creatorId)['approved'];
    }

    /**
     * @return list<string>
     */
    public function blockingTitles(int $companyId, int $creatorId): array
    {
        $trainings = Training::query()
            ->where('company_id', $companyId)
            ->where('status', TrainingStatus::Published)
            ->whereHas('assignments', fn ($query) => $query
                ->where('creator_id', $creatorId)
                ->where('required', true))
            ->orderBy('id')
            ->get();

        $titles = [];
        foreach ($trainings as $training) {
            if (! $this->isApproved($training, $creatorId)) {
                $titles[] = $training->title;
            }
        }

        return $titles;
    }

    public function assertClear(int $companyId, int $creatorId): void
    {
        $titles = $this->blockingTitles($companyId, $creatorId);
        if ($titles === []) {
            return;
        }

        abort(403, __('training.blocked', ['name' => implode(', ', $titles)]));
    }

    /**
     * @return array{lesson_id: int, progress_percent: int, completed_at: string|null, progress: array<string, mixed>}
     */
    public function recordProgress(TrainingLesson $lesson, int $creatorId, ?int $percent, bool $markComplete): array
    {
        $lesson->loadMissing('module.training');
        $training = $lesson->module?->training;
        abort_unless($training && $training->status === TrainingStatus::Published, 403, __('auth.forbidden'));
        abort_unless(
            $training->assignments()->where('creator_id', $creatorId)->exists(),
            403,
            __('auth.forbidden'),
        );

        $row = TrainingLessonProgress::query()->firstOrNew([
            'training_lesson_id' => $lesson->id,
            'creator_id' => $creatorId,
        ]);
        $next = (int) $row->progress_percent;
        if ($percent !== null) {
            $next = max($next, min(100, $percent));
        }

        $complete = $row->completed_at !== null;
        if ($lesson->hasVideo()) {
            if ($next >= self::COMPLETE_PERCENT) {
                $complete = true;
            }
        } elseif ($markComplete) {
            $next = 100;
            $complete = true;
        }

        $row->progress_percent = $next;
        if ($complete && $row->completed_at === null) {
            $row->completed_at = now();
        }
        $row->save();

        return [
            'lesson_id' => (int) $lesson->id,
            'progress_percent' => (int) $row->progress_percent,
            'completed_at' => $row->completed_at?->toIso8601String(),
            'progress' => $this->snapshot($training, $creatorId),
        ];
    }

    /**
     * @param  list<array{question_id: int, option_id: int}>  $answers
     * @return array{score_percent: int, passed: bool, answers: list<array<string, mixed>>, progress: array<string, mixed>}
     */
    public function submitQuiz(Training $training, int $creatorId, array $answers): array
    {
        abort_unless($training->status === TrainingStatus::Published, 403, __('auth.forbidden'));
        abort_unless($training->has_quiz, 422, __('training.quiz_disabled'));
        abort_unless(
            $training->assignments()->where('creator_id', $creatorId)->exists(),
            403,
            __('auth.forbidden'),
        );

        $progress = $this->snapshot($training, $creatorId);
        abort_unless(
            $progress['total_lessons'] > 0 && $progress['completed_lessons'] === $progress['total_lessons'],
            422,
            __('training.lessons_incomplete'),
        );

        $questions = $training->questions()->with('options')->get();
        abort_if($questions->isEmpty(), 422, __('training.quiz_incomplete'));

        /** @var Collection<int, array{question_id: int, option_id: int}> $chosen */
        $chosen = collect($answers)->keyBy(fn (array $answer) => (int) $answer['question_id']);
        $correctCount = 0;
        $stored = [];
        foreach ($questions as $question) {
            $optionId = (int) ($chosen->get($question->id)['option_id'] ?? 0);
            $option = $question->options->firstWhere('id', $optionId);
            abort_unless($option, 422, __('training.quiz_incomplete'));
            $isCorrect = (bool) $option->is_correct;
            if ($isCorrect) {
                $correctCount++;
            }
            $stored[] = [
                'question_id' => (int) $question->id,
                'option_id' => (int) $option->id,
                'correct' => $isCorrect,
                'correct_option_id' => (int) ($question->options->firstWhere('is_correct', true)?->id ?? 0),
            ];
        }

        $score = (int) round($correctCount / $questions->count() * 100);
        $passing = (int) ($training->quiz_passing_score ?? 0);
        $passed = $passing >= 1 && $score >= $passing;
        TrainingQuizAttempt::query()->create([
            'training_id' => $training->id,
            'creator_id' => $creatorId,
            'score_percent' => $score,
            'passed' => $passed,
            'answers' => $stored,
        ]);

        return [
            'score_percent' => $score,
            'passed' => $passed,
            'answers' => $stored,
            'progress' => $this->snapshot($training, $creatorId),
        ];
    }
}
