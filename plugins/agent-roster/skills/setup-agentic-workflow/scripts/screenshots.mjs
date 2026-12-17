#!/usr/bin/env node
// The screenshot rules (docs/agents/review-gate.md, "Screenshots"), in one small
// module so the hook and the record linter share them:
//   - screenshotProblems: whether a PR body has a valid `## Screenshots` section
//     when the diff changes UI. review-record.mjs calls it from bodyProblems.
//   - attachProblem: why `gh ... --attach` may not upload a file, or null.
//     review-gate-hook.mjs calls it.
// It imports only node:fs and node:path. The body helpers are passed in, so
// it needs no import of review-record.mjs or the hook (no import cycle).
// Installed by the setup-agentic-workflow skill, next to the hook.

import fs from "node:fs";
import path from "node:path";

// gh pr and gh issue --attach upload a file to GitHub for good, and in a public
// repo anyone can open it. Only screenshots go up: no dotfile, no other file
// type, no path built at run time, and no symlink. Read whatever the action is,
// so a flag that hides the action does not hide the upload. The file must exist
// when the hook runs and be a plain file, not a link: a link named x.png can
// point at a secret. The hook only sees the disk before the line runs, so gh
// must be the only command on the line: `ln -sf secret a.png && gh ... --attach a.png`
// would swap the file after the check. Only the file itself is checked, not the
// folders on its path, and not hard links.
// where: { dir, alone }. dir is the folder the command runs in, or null when a
// `cd` ran or it cannot be known. alone is true when gh is the only command.
const ATTACH_WHY = "`--attach` uploads a file to GitHub, where gh cannot delete it and a public repo shows it to anyone.";
export function attachProblem(pr, where) {
  if (pr.boolean("--help", "-h")) return null;
  // On a command that takes --attach, a word built at run time may become the flag: `--att$'ach'`,
  // `$(echo --attach)`, an unquoted `$X`. A quoted "$X" cannot split into a flag.
  const upload = ["create", "new", "edit", "comment"].includes(pr.action?.text);
  const built = upload && pr.words.find((w) => w.dynamic && (w.splits || /--att/.test(w.text)));
  if (built) return `${ATTACH_WHY} The hook cannot read ${built.text ? `\`${built.text}\`` : "a word built at run time"}, which may become \`--attach\`. Write the flag out in full, and put quotes around any variable.`;
  for (const value of pr.attachments) {
    const problem = attachValueProblem(value, where);
    if (problem) return `${ATTACH_WHY} ${problem}`;
  }
  return null;
}
// Why this --attach value may not go up, with what to do instead, or "" when it may.
function attachValueProblem(value, { dir, alone }) {
  if (value === undefined || value.dynamic || typeof value.text !== "string") {
    return `Write the screenshot path out in full: no shell variable, glob or command${value?.text ? ` (not \`${value.text}\`)` : ""}.`;
  }
  const parts = value.text.split("#");
  const file = parts[0];
  const name = file.slice(file.lastIndexOf("/") + 1);
  const shown = `\`${file}\``;
  if (!/\.(png|jpe?g|gif|webp)$/i.test(name) || name.startsWith(".")) {
    return `It takes only a screenshot: a .png, .jpg, .jpeg, .gif or .webp file whose name does not start with a dot (not ${shown}).`;
  }
  if (parts.length > 2) return `${shown} has more than one \`#\`. Use one \`#\`, before the alt text, and none inside the alt text.`;
  if (file.startsWith("~")) return `${shown} starts with \`~\`, which the hook cannot read. Write the full path.`;
  if (!alone) return `Run gh on its own line, with no other command before, after or beside it: a command before it could swap ${shown} for a symlink after the hook looked.`;
  if (!path.isAbsolute(file) && !dir) return `${shown} is a relative path and the hook cannot tell which folder the command runs in. Write the full path.`;
  let info;
  try {
    info = fs.lstatSync(path.resolve(dir ?? "/", file));
  } catch (error) {
    return error?.code === "ENOENT"
      ? `${shown} does not exist when the hook runs. Make the file in an earlier command, then run gh on its own.`
      : `${shown} cannot be read (${error?.code ?? "unknown error"}).`;
  }
  if (info.isSymbolicLink()) return `${shown} is a symlink, and it may point at a secret. Copy it to a plain file first (\`cp -L\`), and attach the copy.`;
  return info.isFile() ? "" : `${shown} is not a plain file. Attach a screenshot file.`;
}

// The images in a section's lines, as { alt, src }: markdown `![alt](src)` and
// `<img alt src>`. Code spans are skipped. Reference-style images are not read.
function imagesIn(lines) {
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
const labelLines = (section, cells) => section.flatMap((l) =>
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
