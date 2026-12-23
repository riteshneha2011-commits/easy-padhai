/**
 * Single source of truth for displaying chapter subject/discipline tags.
 * Always trusts the parent subject from the database; only resolves
 * Physics / Chemistry / Biology sub-disciplines inside general "Science"
 * using the chapter TITLE/SLUG (never noisy description substrings).
 */

export type SubjectCategory =
  | "Physics"
  | "Chemistry"
  | "Biology"
  | "Mathematics"
  | "Social Science"
  | "English Core"
  | "Hindi Core"
  | "EVS"
  | "Science";

export function detectSubjectCategory(
  slug: string,
  title: string,
  parentSubjectName: string,
): string {
  const parent = (parentSubjectName || "").trim();
  const p = parent.toLowerCase();

  // For specific subjects, always return the real DB subject name verbatim.
  if (p.includes("evs") || p.includes("environmental")) return "EVS";
  if (p.includes("english")) return "English Core";
  if (p.includes("hindi")) return "Hindi Core";
  if (p.includes("math")) return "Mathematics";
  if (
    p.includes("social") ||
    p.includes("history") ||
    p.includes("geography") ||
    p.includes("civics") ||
    p.includes("economics") ||
    p.includes("sst")
  ) {
    return "Social Science";
  }
  if (p === "physics") return "Physics";
  if (p === "chemistry") return "Chemistry";
  if (p === "biology") return "Biology";

  // Only classify sub-discipline inside general "Science" (Class 9 & 10)
  if (!p.includes("science")) {
    return parent || "Science";
  }

  const text = `${slug} ${title}`.toLowerCase();

  // Biology chapters (title/slug only)
  if (
    /\b(cell|tissue|tissues|life|living|organism|diversity|classification|reproduction|heredity|evolution|ecosystem|earth as a system|health|disease|control and coordination|life processes)\b/.test(
      text,
    )
  ) {
    return "Biology";
  }

  // Chemistry chapters (title/slug only)
  if (
    /\b(atom|atomic|matter|mixture|mixtures|separation|chemical|reaction|reactions|equations|acid|acids|base|bases|salt|salts|metal|metals|carbon|periodic|molecule|molecules|mole)\b/.test(
      text,
    )
  ) {
    return "Chemistry";
  }

  // Physics chapters (title/slug only)
  if (
    /\b(motion|force|forces|work|energy|power|sound|wave|waves|light|optics|electricity|magnetic|magnetism|gravitation|exploration|secondary science|simple machines)\b/.test(
      text,
    )
  ) {
    return "Physics";
  }

  return "Science";
}
