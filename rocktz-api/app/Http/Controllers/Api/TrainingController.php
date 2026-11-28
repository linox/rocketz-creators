<?php

namespace App\Http\Controllers\Api;

use App\Enums\TrainingStatus;
use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\Company;
use App\Models\Creator;
use App\Models\CreatorGroup;
use App\Models\Training;
use App\Models\TrainingLesson;
use App\Models\TrainingModule;
use App\Models\TrainingQuestionOption;
use App\Services\TrainingGate;
use App\Support\MediaUrl;
use App\Support\TrainingPayload;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class TrainingController extends Controller
{
    public function __construct(
        private readonly TrainingGate $gate,
        private readonly TrainingPayload $payload,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user->role === UserRole::Creator) {
            $creator = $user->creator;
            abort_unless($creator, 403, __('auth.forbidden'));
            $rows = Training::query()
                ->where('status', TrainingStatus::Published)
                ->whereHas('assignments', fn ($query) => $query->where('creator_id', $creator->id))
                ->with([
                    'company:id,name',
                    'assignments' => fn ($query) => $query->where('creator_id', $creator->id),
                ])
                ->withCount(['modules', 'lessons'])
                ->latest('id')
                ->get();

            return response()->json([
                'data' => $rows->map(fn (Training $training) => $this->payload->creatorSummary($training, (int) $creator->id))->values(),
            ]);
        }

        abort_unless(in_array($user->role, [UserRole::Admin, UserRole::Company], true), 403, __('auth.forbidden'));
        $query = Training::query()
            ->with('company:id,name')
            ->withCount(['modules', 'lessons', 'assignments'])
            ->latest('id');

        if ($user->role === UserRole::Company) {
            $companyId = (int) $user->actingCompanyId();
            abort_unless($companyId, 403, __('auth.company_not_linked'));
            $query->where('company_id', $companyId);
        } elseif ($request->filled('company_id')) {
            $query->where('company_id', $request->integer('company_id'));
        }

        return response()->json([
            'data' => $query->get()->map(fn (Training $training) => $this->payload->summary($training))->values(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless(in_array($user->role, [UserRole::Admin, UserRole::Company], true), 403, __('auth.forbidden'));
        $data = $request->validate([
            'company_id' => [$user->role === UserRole::Admin ? 'required' : 'nullable', 'integer', 'exists:companies,id'],
            'title' => ['required', 'string', 'max:160'],
            'description' => ['nullable', 'string', 'max:5000'],
            'has_quiz' => ['sometimes', 'boolean'],
            'quiz_passing_score' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $companyId = $user->role === UserRole::Company
            ? (int) $user->actingCompanyId()
            : (int) $data['company_id'];
        abort_unless($companyId, 422, __('auth.company_not_linked'));
        if ($user->role === UserRole::Company) {
            abort_unless($user->belongsToCompany($companyId), 403, __('auth.forbidden'));
        }
        Company::assertApproved($companyId);
        $hasQuiz = $request->boolean('has_quiz');
        abort_if($hasQuiz && empty($data['quiz_passing_score']), 422, __('training.publish_needs_quiz'));

        $training = Training::query()->create([
            'company_id' => $companyId,
            'title' => trim($data['title']),
            'description' => $this->nullableText($data['description'] ?? null),
            'status' => TrainingStatus::Draft,
            'has_quiz' => $hasQuiz,
            'quiz_passing_score' => $hasQuiz ? (int) $data['quiz_passing_score'] : ($data['quiz_passing_score'] ?? null),
        ]);
        $training->load('company:id,name')->loadCount(['modules', 'lessons', 'assignments']);

        return response()->json(['data' => $this->payload->detail($training)], 201);
    }

    public function show(Request $request, Training $training): JsonResponse
    {
        $user = $request->user();
        if ($user->role === UserRole::Creator) {
            $creator = $this->assignedCreator($request, $training);

            return response()->json(['data' => $this->payload->player($training, (int) $creator->id)]);
        }

        $this->assertCanManage($request, $training);

        return response()->json(['data' => $this->payload->detail($training->loadCount(['modules', 'lessons', 'assignments']))]);
    }

    public function update(Request $request, Training $training): JsonResponse
    {
        $this->assertCanManage($request, $training);
        $data = $request->validate([
            'title' => ['sometimes', 'required', 'string', 'max:160'],
            'description' => ['nullable', 'string', 'max:5000'],
            'has_quiz' => ['sometimes', 'boolean'],
            'quiz_passing_score' => ['nullable', 'integer', 'min:1', 'max:100'],
            'status' => ['sometimes', Rule::enum(TrainingStatus::class)],
        ]);

        if (array_key_exists('title', $data)) {
            $training->title = trim((string) $data['title']);
        }
        if (array_key_exists('description', $data)) {
            $training->description = $this->nullableText($data['description']);
        }
        if (array_key_exists('has_quiz', $data)) {
            $training->has_quiz = $request->boolean('has_quiz');
        }
        if (array_key_exists('quiz_passing_score', $data)) {
            $training->quiz_passing_score = $data['quiz_passing_score'] !== null ? (int) $data['quiz_passing_score'] : null;
        }
        if (array_key_exists('status', $data)) {
            $training->status = $data['status'] instanceof TrainingStatus
                ? $data['status']
                : TrainingStatus::from((string) $data['status']);
        }
        if ($training->status === TrainingStatus::Published) {
            $this->assertPublishable($training);
        }
        $training->save();

        return response()->json(['data' => $this->payload->detail($training->fresh()->loadCount(['modules', 'lessons', 'assignments']))]);
    }

    public function destroy(Request $request, Training $training): JsonResponse
    {
        $this->assertCanManage($request, $training);
        $training->delete();

        return response()->json(['message' => __('training.removed')]);
    }

    public function roster(Request $request, Training $training): JsonResponse
    {
        $this->assertCanManage($request, $training);

        return response()->json(['data' => $this->payload->assignments($training)]);
    }

    public function storeModule(Request $request, Training $training): JsonResponse
    {
        $this->assertCanManage($request, $training);
        $data = $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'description' => ['nullable', 'string', 'max:5000'],
        ]);
        $position = (int) $training->modules()->max('position') + 1;
        $training->modules()->create([
            'title' => trim($data['title']),
            'description' => $this->nullableText($data['description'] ?? null),
            'position' => $position,
        ]);

        return response()->json(['data' => $this->freshDetail($training)]);
    }

    public function updateModule(Request $request, TrainingModule $trainingModule): JsonResponse
    {
        $trainingModule->load('training');
        $training = $trainingModule->training;
        abort_unless($training, 404);
        $this->assertCanManage($request, $training);
        $data = $request->validate([
            'title' => ['sometimes', 'required', 'string', 'max:160'],
            'description' => ['nullable', 'string', 'max:5000'],
        ]);
        if (array_key_exists('title', $data)) {
            $trainingModule->title = trim((string) $data['title']);
        }
        if (array_key_exists('description', $data)) {
            $trainingModule->description = $this->nullableText($data['description']);
        }
        $trainingModule->save();

        return response()->json(['data' => $this->freshDetail($training)]);
    }

    public function destroyModule(Request $request, TrainingModule $trainingModule): JsonResponse
    {
        $trainingModule->load('training');
        $training = $trainingModule->training;
        abort_unless($training, 404);
        $this->assertCanManage($request, $training);
        DB::transaction(function () use ($trainingModule, $training) {
            $trainingModule->delete();
            if ($training->status === TrainingStatus::Published) {
                $this->assertPublishable($training->fresh());
            }
        });

        return response()->json(['data' => $this->freshDetail($training)]);
    }

    public function storeLesson(Request $request, TrainingModule $trainingModule): JsonResponse
    {
        $trainingModule->load('training');
        $training = $trainingModule->training;
        abort_unless($training, 404);
        $this->assertCanManage($request, $training);
        $data = $this->lessonData($request, true);
        $position = (int) $trainingModule->lessons()->max('position') + 1;
        $trainingModule->lessons()->create([
            'title' => trim($data['title']),
            'body' => $this->nullableText($data['body'] ?? null),
            'video_path' => $this->videoPath($data['video_path'] ?? null),
            'position' => $position,
        ]);

        return response()->json(['data' => $this->freshDetail($training)]);
    }

    public function updateLesson(Request $request, TrainingLesson $trainingLesson): JsonResponse
    {
        $training = $this->lessonTraining($trainingLesson);
        $this->assertCanManage($request, $training);
        $data = $this->lessonData($request, false);
        if (array_key_exists('title', $data)) {
            $trainingLesson->title = trim((string) $data['title']);
        }
        if (array_key_exists('body', $data)) {
            $trainingLesson->body = $this->nullableText($data['body']);
        }
        if (array_key_exists('video_path', $data)) {
            $trainingLesson->video_path = $this->videoPath($data['video_path']);
        }
        $trainingLesson->save();

        return response()->json(['data' => $this->freshDetail($training)]);
    }

    public function destroyLesson(Request $request, TrainingLesson $trainingLesson): JsonResponse
    {
        $training = $this->lessonTraining($trainingLesson);
        $this->assertCanManage($request, $training);
        DB::transaction(function () use ($trainingLesson, $training) {
            $trainingLesson->delete();
            if ($training->status === TrainingStatus::Published) {
                $this->assertPublishable($training->fresh());
            }
        });

        return response()->json(['data' => $this->freshDetail($training)]);
    }

    public function syncQuestions(Request $request, Training $training): JsonResponse
    {
        $this->assertCanManage($request, $training);
        $data = $request->validate([
            'questions' => ['present', 'array'],
            'questions.*.prompt' => ['required', 'string', 'max:2000'],
            'questions.*.options' => ['required', 'array', 'min:2'],
            'questions.*.options.*.label' => ['required', 'string', 'max:500'],
            'questions.*.options.*.is_correct' => ['required', 'boolean'],
        ]);
        $this->assertQuestionShape($data['questions']);
        if ($training->status === TrainingStatus::Published && ($training->has_quiz || $request->boolean('has_quiz'))) {
            abort_if($data['questions'] === [], 422, __('training.publish_needs_question'));
        }

        DB::transaction(function () use ($training, $data) {
            $ids = $training->questions()->pluck('id');
            if ($ids->isNotEmpty()) {
                TrainingQuestionOption::query()->whereIn('training_question_id', $ids)->delete();
                $training->questions()->delete();
            }
            foreach (array_values($data['questions']) as $index => $question) {
                $row = $training->questions()->create([
                    'prompt' => trim((string) $question['prompt']),
                    'position' => $index + 1,
                ]);
                foreach (array_values($question['options']) as $optionIndex => $option) {
                    $row->options()->create([
                        'label' => trim((string) $option['label']),
                        'is_correct' => (bool) $option['is_correct'],
                        'position' => $optionIndex + 1,
                    ]);
                }
            }
            if ($training->status === TrainingStatus::Published && $training->has_quiz) {
                $this->assertPublishable($training->fresh());
            }
        });

        return response()->json(['data' => $this->freshDetail($training)]);
    }

    public function storeAssignments(Request $request, Training $training): JsonResponse
    {
        $this->assertCanManage($request, $training);
        $data = $request->validate([
            'creator_id' => ['nullable', 'integer', 'exists:creators,id'],
            'creator_ids' => ['nullable', 'array'],
            'creator_ids.*' => ['integer', 'exists:creators,id'],
            'creator_group_id' => ['nullable', 'integer'],
            'required' => ['sometimes', 'boolean'],
        ]);
        $required = $request->exists('required') ? $request->boolean('required') : true;
        $ids = array_values(array_unique(array_map('intval', array_filter([
            ...((array) ($data['creator_ids'] ?? [])),
            $data['creator_id'] ?? null,
        ]))));

        if (! empty($data['creator_group_id'])) {
            $group = CreatorGroup::query()
                ->where('company_id', $training->company_id)
                ->findOrFail($data['creator_group_id']);
            $memberIds = $group->creators()->pluck('creators.id')->map(fn ($id) => (int) $id)->all();
            $inPool = Creator::query()
                ->inCompanyPool((int) $training->company_id)
                ->whereIn('id', $memberIds)
                ->pluck('id')
                ->map(fn ($id) => (int) $id)
                ->all();
            abort_if($inPool === [] && $ids === [], 422, __('training.creator_not_in_pool'));
            $ids = array_values(array_unique([...$ids, ...$inPool]));
        }

        abort_if($ids === [], 422, __('training.assignment_required'));
        $allowed = Creator::query()
            ->inCompanyPool((int) $training->company_id)
            ->whereIn('id', $ids)
            ->pluck('id');
        abort_unless($allowed->count() === count($ids), 422, __('training.creator_not_in_pool'));

        foreach ($ids as $creatorId) {
            $training->assignments()->updateOrCreate(
                ['creator_id' => $creatorId],
                ['required' => $required],
            );
        }

        return response()->json(['data' => $this->freshDetail($training)]);
    }

    public function destroyAssignment(Request $request, Training $training, Creator $creator): JsonResponse
    {
        $this->assertCanManage($request, $training);
        $training->assignments()->where('creator_id', $creator->id)->delete();

        return response()->json(['data' => $this->freshDetail($training)]);
    }

    public function viewers(Request $request, TrainingLesson $trainingLesson): JsonResponse
    {
        $training = $this->lessonTraining($trainingLesson);
        $this->assertCanManage($request, $training);

        return response()->json(['data' => $this->payload->viewers($trainingLesson)]);
    }

    public function recordProgress(Request $request, TrainingLesson $trainingLesson): JsonResponse
    {
        $creator = $this->playerCreator($request);
        $data = $request->validate([
            'percent' => ['nullable', 'integer', 'min:0', 'max:100'],
            'mark_complete' => ['sometimes', 'boolean'],
        ]);
        $this->gate->recordProgress(
            $trainingLesson,
            (int) $creator->id,
            array_key_exists('percent', $data) ? (int) $data['percent'] : null,
            $request->boolean('mark_complete'),
        );
        $training = $this->lessonTraining($trainingLesson);

        return response()->json(['data' => $this->payload->player($training, (int) $creator->id)]);
    }

    public function submitQuiz(Request $request, Training $training): JsonResponse
    {
        $creator = $this->assignedCreator($request, $training);
        $data = $request->validate([
            'answers' => ['required', 'array', 'min:1'],
            'answers.*.question_id' => ['required', 'integer'],
            'answers.*.option_id' => ['required', 'integer'],
        ]);
        $this->gate->submitQuiz($training, (int) $creator->id, $data['answers']);

        return response()->json(['data' => $this->payload->player($training->fresh(), (int) $creator->id)]);
    }

    private function freshDetail(Training $training): array
    {
        return $this->payload->detail($training->fresh()->loadCount(['modules', 'lessons', 'assignments']));
    }

    private function assertCanManage(Request $request, Training $training): void
    {
        $user = $request->user();
        if ($user->role === UserRole::Admin) {
            return;
        }
        if ($user->role === UserRole::Company && $user->belongsToCompany((int) $training->company_id)) {
            return;
        }
        abort(403, __('auth.forbidden'));
    }

    private function assignedCreator(Request $request, Training $training): Creator
    {
        $creator = $this->playerCreator($request);
        abort_unless($training->status === TrainingStatus::Published, 404);
        abort_unless(
            $training->assignments()->where('creator_id', $creator->id)->exists(),
            403,
            __('auth.forbidden'),
        );

        return $creator;
    }

    private function playerCreator(Request $request): Creator
    {
        $user = $request->user();
        $creator = $user->creator;
        abort_unless($user->role === UserRole::Creator && $creator, 403, __('auth.forbidden'));

        return $creator;
    }

    private function lessonTraining(TrainingLesson $lesson): Training
    {
        $lesson->loadMissing('module.training');
        $training = $lesson->module?->training;
        abort_unless($training, 404);

        return $training;
    }

    /**
     * @return array<string, mixed>
     */
    private function lessonData(Request $request, bool $creating): array
    {
        return $request->validate([
            'title' => [$creating ? 'required' : 'sometimes', 'required', 'string', 'max:160'],
            'body' => ['nullable', 'string', 'max:20000'],
            'video_path' => ['nullable', 'string', 'max:2048'],
        ]);
    }

    private function assertPublishable(Training $training): void
    {
        abort_unless($training->lessons()->count() > 0, 422, __('training.publish_needs_lesson'));
        if (! $training->has_quiz) {
            return;
        }
        $score = (int) $training->quiz_passing_score;
        abort_unless($score >= 1 && $score <= 100, 422, __('training.publish_needs_quiz'));
        $questions = $training->questions()->with('options')->get();
        abort_if($questions->isEmpty(), 422, __('training.publish_needs_question'));
        foreach ($questions as $question) {
            $correct = $question->options->where('is_correct', true)->count();
            abort_unless(
                $question->options->count() >= 2 && $correct === 1,
                422,
                __('training.publish_needs_question'),
            );
        }
    }

    /**
     * @param  list<array<string, mixed>>  $questions
     */
    private function assertQuestionShape(array $questions): void
    {
        foreach ($questions as $question) {
            $correct = 0;
            foreach ($question['options'] as $option) {
                if (! empty($option['is_correct'])) {
                    $correct++;
                }
            }
            abort_unless($correct === 1, 422, __('training.publish_needs_question'));
        }
    }

    private function nullableText(mixed $value): ?string
    {
        $text = trim((string) $value);

        return $text === '' ? null : $text;
    }

    private function videoPath(mixed $value): ?string
    {
        $value = trim((string) $value);
        if ($value === '') {
            return null;
        }
        $key = MediaUrl::objectKeyFromPublicUrl($value);
        abort_unless(is_string($key) && $key !== '', 422, __('auth.invalid_media_type'));

        return $key;
    }
}
