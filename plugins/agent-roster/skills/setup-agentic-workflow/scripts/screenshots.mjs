#!/usr/bin/env node
// The screenshot rules (docs/agents/review-gate.md, "Screenshots"), in one small
// module so the hook and the record linter share them:
//   - screenshotProblems: whether a PR body has a valid `## Screenshots` section
//     when the diff changes UI. review-record.mjs calls it from bodyProblems.
//   - attachRefusal and attachableImage: which files `gh ... --attach` may
//     upload. review-gate-hook.mjs calls them.
// It imports nothing. The body helpers and the hook's `refuse` are passed in, so
// it needs no import of review-record.mjs or the hook (no import cycle).
// Installed by the setup-agentic-workflow skill, next to the hook.

// gh pr and gh issue --attach upload a file to GitHub for good, and in a public
// repo anyone can open it. Only screenshots go up: no dotfile, no other file
// type, and no path built at run time. Read whatever the action is, so a flag
// that hides the action does not hide the upload. The check reads names, not
// symlink targets: never attach a link.
export function attachRefusal(pr, refuse) {
  if (pr.boolean("--help", "-h")) return null;
  const bad = pr.attachments.find((value) => !attachableImage(value));
  if (!bad) return null;
  return refuse(`\`--attach\` uploads a file to GitHub, where gh cannot delete it and a public repo shows it to anyone. It takes only a screenshot: a .png, .jpg, .jpeg, .gif or .webp file whose name does not start with a dot, written out in full${bad.text ? ` (not \`${bad.text}\`)` : ""}.`);
}
// A --attach value gh may upload: `<file>#<alt text>`, the file a screenshot type and not a dotfile.
export const attachableImage = (value) => {
  if (value === undefined || value.dynamic || typeof value.text !== "string") return false;
  const file = value.text.split("#")[0];
  const name = file.slice(file.lastIndexOf("/") + 1);
  return /\.(png|jpe?g|gif|webp)$/i.test(name) && !name.startsWith(".");
};

// The images in a section's lines, as { alt, src }: markdown `![alt](src)` and
// `<img alt src>`. Code spans are skipped. Reference-style images are not read.
export function imagesIn(lines) {
  const found = [];
  const attr = (tag, name) => {
    const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag);
    return (m?.[1] ?? m?.[2] ?? "").trim();
  };
  for (const line of lines.map((l) => l.replace(/`[^`]*`/g, ""))) {
    for (const m of line.matchAll(/!\[([^\][]*)\]\(\s*<?([^)\s>]*)/g)) found.push({ alt: m[1].trim(), src: m[2] });
    for (const m of line.matchAll(/<img\b[^<>]*>/gi)) found.push({ alt: attr(m[0], "alt"), src: attr(m[0], "src") });
  }
  return found;
}

// A section's lines with table cells and list markers split out, so
// `| Not shot: why |` and `- Not shot: why` read like `Not shot: why`.
export const labelLines = (section, cells) => section.flatMap((l) =>
  l.trim().startsWith("|") ? cells(l) : [l.replace(/^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+/, "")]);

// The `## Screenshots` problems when the diff changes UI (docs/agents/review-gate.md,
// "Screenshots"): [] or one message. Needs `Not shot: <why>`, or a Before and an
// After image (`Before: none, <why>` stands in for the Before). `uploaded` is
// true once the PR is open (ready and merge): every image must be an https link,
// not a local path that gh --attach left behind.
export function screenshotProblems(body, expected, uploaded, { namedSection, labelledIn, cells }) {
  if (expected.screenshotPaths.length === 0) return [];
  const named = expected.screenshotPaths.slice(0, 3).join(", ");
  const escape = "Fix this, or write a `Not shot: <why>` line.";
  const { section, error } = namedSection(body, "Screenshots");
  if (error) return [`${error}, and the diff changes UI (${named}). Add \`## Screenshots\` with a Before and an After image. ${escape}`];
  const labelled = labelLines(section, cells);
  // A real reason: not empty, and not the `<why>` placeholder.
  const reason = (value) => /^\S/.test(value ?? "") && !/^<[^>]*>$/.test(value.trim());
  if (labelledIn(labelled, "not shot").some(reason)) return [];
  const images = imagesIn(section);
  const has = (word) => images.some((i) => new RegExp(`^${word}\\b`, "i").test(i.alt));
  const noBefore = labelledIn(labelled, "before").some((v) => /^none[\s,:;.-]+\S/i.test(v) && reason(v.replace(/^none[\s,:;.-]+/i, "")));
  const problems = [];
  if (!has("before") && !noBefore) problems.push("the Screenshots section has no image with alt text starting `Before`, and no `Before: none, <why>` line");
  if (!has("after")) problems.push("the Screenshots section has no image with alt text starting `After`");
  if (uploaded && images.some((i) => !/^https:\/\//i.test(i.src))) {
    problems.push("a Screenshots image is not uploaded (its link is not https); run `gh pr edit <N> --attach <file>` for it (in a public repo, only after the owner's yes)");
  }
  return problems.length ? [`${problems.join("; ")}. ${escape}`] : [];
}
