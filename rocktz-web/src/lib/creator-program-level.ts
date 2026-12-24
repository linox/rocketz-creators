import type { CreatorProgram, CreatorProgramLevel } from "@/lib/types";

const LEVEL_PALETTE = ["#0EA5E9", "#14B8A6", "#F59E0B", "#A855F7", "#F43F5E", "#6366F1"];

export function programLevelColor(level?: Pick<CreatorProgramLevel, "color" | "position"> | null) {
  if (level?.color) return level.color;
  const position = Math.max(level?.position ?? 1, 1);
  return LEVEL_PALETTE[(position - 1) % LEVEL_PALETTE.length];
}

export function programLevelById(program: CreatorProgram, levelId?: number | null) {
  if (!levelId) return null;
  return program.levels.find((level) => level.id === levelId) ?? null;
}
