export type TrainingProgress = {
  participation_percent: number;
  completed_lessons: number;
  total_lessons: number;
  quiz_score: number | null;
  approved: boolean;
  status: "not_started" | "in_progress" | "approved";
};

export type TrainingLesson = {
  id: number;
  title: string;
  body: string | null;
  position: number;
  video_url: string | null;
  video_path?: string | null;
  progress_percent?: number;
  completed_at?: string | null;
};

export type TrainingModule = {
  id: number;
  title: string;
  description: string | null;
  position: number;
  lessons: TrainingLesson[];
};

export type TrainingOption = {
  id: number;
  label: string;
  is_correct?: boolean;
};

export type TrainingQuestion = {
  id: number;
  prompt: string;
  options: TrainingOption[];
};

export type TrainingPerson = {
  id: number;
  artistic_name: string | null;
  full_name: string | null;
  photo_url: string | null;
};

export type TrainingAssignment = {
  id: number;
  creator_id: number;
  required: boolean;
  creator: TrainingPerson | null;
  progress: TrainingProgress | null;
};

export type TrainingAttempt = {
  score_percent: number;
  passed: boolean;
  answers: { question_id: number; option_id: number; correct: boolean; correct_option_id: number }[];
};

export type TrainingDetail = {
  id: number;
  company_id: number;
  company: { id: number; name: string } | null;
  title: string;
  description: string | null;
  status: "draft" | "published";
  has_quiz: boolean;
  quiz_passing_score: number | null;
  modules_count?: number;
  lessons_count?: number;
  assignments_count?: number;
  required?: boolean;
  progress?: TrainingProgress;
  modules?: TrainingModule[];
  questions?: TrainingQuestion[];
  assignments?: TrainingAssignment[];
  latest_attempt?: TrainingAttempt | null;
};

export type TrainingViewer = {
  creator_id: number;
  creator: TrainingPerson | null;
  progress_percent: number;
  completed_at: string | null;
  updated_at: string | null;
};

export function creatorLabel(person?: { artistic_name?: string | null; full_name?: string | null } | null) {
  return person?.artistic_name || person?.full_name || "—";
}
