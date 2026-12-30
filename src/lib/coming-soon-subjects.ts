/**
 * Honest "Coming Soon" subject slots for public Class 9–11 curriculum.
 * Automatically hidden for any subject that already exists with live chapters in DB.
 */
export type ComingSoonSubjectSlot = {
  id: string;
  name: string;
  class_level: number;
  description: string;
};

export const COMING_SOON_SUBJECT_SLOTS: readonly ComingSoonSubjectSlot[] = [
  // Class 9
  {
    id: "coming-soon-9-english",
    name: "English",
    class_level: 9,
    description: "Audio summaries, prose & poetry notes, and practice tests coming soon.",
  },
  {
    id: "coming-soon-9-hindi",
    name: "Hindi",
    class_level: 9,
    description: "Chapter walkthroughs, key points, and board-style practice coming soon.",
  },
  // Class 10
  {
    id: "coming-soon-10-social-science",
    name: "Social Science",
    class_level: 10,
    description: "History, Geography, Civics & Economics in simple Hinglish coming soon.",
  },
  {
    id: "coming-soon-10-english",
    name: "English",
    class_level: 10,
    description: "First Flight & Footprints chapter walkthroughs coming soon.",
  },
  {
    id: "coming-soon-10-hindi",
    name: "Hindi",
    class_level: 10,
    description: "Chapter summaries, grammar, and board exam practice coming soon.",
  },
  // Class 11
  {
    id: "coming-soon-11-english",
    name: "English",
    class_level: 11,
    description: "Hornbill & Snapshots chapter notes and audio summaries coming soon.",
  },
  {
    id: "coming-soon-11-hindi",
    name: "Hindi",
    class_level: 11,
    description: "Aaroh & Vitan chapter walkthroughs and revision notes coming soon.",
  },
];

export function getComingSoonSubjects(
  classLevel: number,
  liveSubjects: Array<{ name: string; chapters?: Array<{ lessonCount?: number; lessons?: unknown[] }> }>,
): ComingSoonSubjectSlot[] {
  const liveNames = new Set(
    liveSubjects
      .filter((s) =>
        (s.chapters ?? []).some((c) => (c.lessonCount ?? c.lessons?.length ?? 0) > 0),
      )
      .map((s) => s.name.trim().toLowerCase()),
  );

  return COMING_SOON_SUBJECT_SLOTS.filter((slot) => {
    if (slot.class_level !== classLevel) return false;
    const key = slot.name.trim().toLowerCase();
    for (const live of liveNames) {
      if (live === key || live.includes(key)) return false;
    }
    return true;
  });
}

/** Strip raw markdown formatting tokens (**, __, leading #) from plain-text descriptions. */
export function cleanPlainDescription(input: string | null | undefined): string {
  if (!input) return "";
  return input
    .replace(/\r\n/g, " ")
    .replace(/^#+\s*/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}
