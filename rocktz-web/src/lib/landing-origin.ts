import { api } from "@/lib/api";
import type { AuthUser } from "@/lib/auth";

const LANDING_SLUG_KEY = "rocketz:landing_slug";
const PROGRAM_SLUG_KEY = "rocketz:program_slug";

export function setLandingOrigin(slug: string) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(LANDING_SLUG_KEY, slug);
}

export function getLandingOrigin(): string | null {
  if (typeof window === "undefined") return null;
  const value = sessionStorage.getItem(LANDING_SLUG_KEY)?.trim();
  return value || null;
}

export function clearLandingOrigin() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(LANDING_SLUG_KEY);
}

export function companyLandingPath(slug: string) {
  return `/l/${slug}`;
}

export function companyProgramPath(slug: string) {
  return `/l/${slug}/programa`;
}

export function creatorProgramPath(slug: string) {
  return `/p/${slug}`;
}

export function creatorProgramLandingPath(slug: string) {
  return `/j/${slug}`;
}

export function setProgramOrigin(slug: string) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(PROGRAM_SLUG_KEY, slug);
}

export function getProgramOrigin(): string | null {
  if (typeof window === "undefined") return null;
  const value = sessionStorage.getItem(PROGRAM_SLUG_KEY)?.trim();
  return value || null;
}

export function clearProgramOrigin() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(PROGRAM_SLUG_KEY);
}

export async function attachLandingOrigin(user?: AuthUser | null) {
  if (user?.role !== "creator") return;
  const slug = getLandingOrigin();
  if (slug) {
    try {
      await api.claimLanding(slug);
      clearLandingOrigin();
    } catch {
      /* keep slug so a later retry can attach the origin */
    }
  }
  await attachProgramOrigin(user);
}

export async function attachProgramOrigin(user?: AuthUser | null) {
  const slug = getProgramOrigin();
  if (!slug || user?.role !== "creator") return;
  try {
    await api.applyCreatorProgramLanding(slug);
    clearProgramOrigin();
  } catch {
    /* keep slug so a later retry can attach the program signup */
  }
}
