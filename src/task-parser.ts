// Matches: optional indent, "- [x/X/ ]", whitespace, rest of line
const TASK_REGEX = /^(\s*-\s+\[)([xX ])\]\s+(.+)$/;
const UID_REGEX = /<!--\s*caldav-uid:([\w-]+)\s*-->/;
const DUE_FIELD_REGEX = /\[due::\s*(\d{4}-\d{2}-\d{2})\s*\]/;
const METADATA_REGEX = /\[[^\[\]]+::[^\[\]]*\]/g;

export interface ParsedTask {
  lineIndex: number;
  raw: string;
  completed: boolean;
  title: string;
  uid: string | null;
  dueDate: string | null;
  syncTag: string;
  metadata: string; // trailing content to preserve, e.g. "[due:: 2024-03-15]"
}

/**
 * Parse all tasks in the content that include any of the given syncTags.
 */
export function parseTasks(content: string, syncTags: string[]): ParsedTask[] {
  const lines = content.split("\n");
  const tasks: ParsedTask[] = [];
  const configuredTags = syncTags.filter(Boolean);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = TASK_REGEX.exec(line);
    if (!match) continue;
    
    const fullTaskText = match[3];
    const syncTag = findMatchingTag(fullTaskText, configuredTags);
    if (!syncTag) continue;
    
    const completed = match[2].toLowerCase() === "x";
    const uid = UID_REGEX.exec(fullTaskText)?.[1] ?? null;
    const dueDate = DUE_FIELD_REGEX.exec(fullTaskText)?.[1] ?? null;
    
    const metadata = (fullTaskText.match(METADATA_REGEX) ?? [])
      .filter((m) => !DUE_FIELD_REGEX.test(m))
      .join(" ");
    
    let title = fullTaskText
      .replace(UID_REGEX, "")
      .replace(buildTagRegex(syncTag), "")
      .replace(METADATA_REGEX, "")
      .trim();
    
    tasks.push({ lineIndex: i, raw: line, completed, title, uid, dueDate, syncTag, metadata });
  }

  return tasks;
}

function findMatchingTag(text: string, syncTags: string[]): string | null {
  for (const syncTag of syncTags) {
    if (buildTagRegex(syncTag).test(text)) return syncTag;
  }
  return null;
}

function buildTagRegex(tag: string): RegExp {
  return new RegExp(`(^|\\s)${escapeRegExp(tag)}(?=\\s|$)`);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Build the full task line with a UID comment appended.
 * Preserves existing indentation.
 */
export function buildLineWithUid(task: ParsedTask, uid: string, syncTag: string): string {
  const marker = task.completed ? "x" : " ";
  const indent = task.raw.match(/^(\s*)/)?.[1] ?? "";
  const duePart = task.dueDate ? ` [due:: ${task.dueDate}]` : "";
  const metaPart = task.metadata ? ` ${task.metadata}` : "";
  return `${indent}- [${marker}] ${syncTag} ${task.title}${duePart}${metaPart} <!-- caldav-uid:${uid} -->`;
}

/**
 * Build the full task line with updated completion state.
 * Preserves UID comment if present.
 */
export function buildLineWithCompletion(
  task: ParsedTask,
  completed: boolean,
  syncTag: string,
  uid?: string,
  dueDate?: string | null
): string {
  const marker = completed ? "x" : " ";
  const indent = task.raw.match(/^(\s*)/)?.[1] ?? "";
  const uidPart = uid ? ` <!-- caldav-uid:${uid} -->` : task.uid ? ` <!-- caldav-uid:${task.uid} -->` : "";
  const resolvedDue = dueDate !== undefined ? dueDate : task.dueDate;
  const duePart = resolvedDue ? ` [due:: ${resolvedDue}]` : "";
  const metaPart = task.metadata ? ` ${task.metadata}` : "";
  return `${indent}- [${marker}] ${syncTag} ${task.title}${duePart}${metaPart}${uidPart}`;
}

/**
 * Apply line patches (lineIndex -> newLine) to content and return updated content.
 */
export function applyLinePatch(content: string, patches: Map<number, string>): string {
  if (patches.size === 0) return content;
  const lines = content.split("\n");
  for (const [idx, newLine] of patches) {
    lines[idx] = newLine;
  }
  return lines.join("\n");
}
