import { linkToMark } from './link';
import { sortByOrder } from './order';
import { siteLabel } from './sites';
import type { Mark } from './types';

/**
 * Highlights as a Markdown file, grouped by chat or page, ready for notes apps.
 *
 * Every passage carries its own link, the one the library opens, so a quote
 * pasted into a thesis still goes back to its words (14). The page link at the
 * top of each group stays for the passages that have nothing better.
 */
export function toMarkdown(marks: readonly Mark[], today = new Date()): string {
  const groups = new Map<string, Mark[]>();
  for (const mark of marks) {
    const key = `${mark.site}:${mark.pageId}`;
    groups.set(key, [...(groups.get(key) ?? []), mark]);
  }

  const lines = ['# Highlights', '', `Exported ${today.toISOString().slice(0, 10)}`, ''];
  const newest = (group: Mark[]) => Math.max(...group.map((mark) => mark.createdAt));

  for (const group of [...groups.values()].sort((a, b) => newest(b) - newest(a))) {
    const first = group[0]!;
    lines.push(`## ${first.pageTitle || 'Untitled'}`, '');
    const page = pageLink(first.url);
    lines.push(page ? `${siteLabel(first)}, [open](${page})` : siteLabel(first), '');

    for (const mark of sortByOrder(group)) {
      lines.push(...mark.snapshot.split('\n').map((line) => `> ${line}`), '');
      const words = wordsLink(mark);
      if (words) lines.push(words, '');
      if (mark.note) lines.push(mark.note, '');
      if (mark.tags?.length) {
        lines.push(mark.tags.map((tag) => `#${tag.replace(/\s+/g, '-')}`).join(' '), '');
      }
    }
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

/**
 * The passage's own link, where it has one that is more than the page.
 *
 * A picture's link aims at the words written nearest it, which is all a browser
 * can look for, so it says so rather than promising the picture itself.
 */
function wordsLink(mark: Mark): string | null {
  const link = linkToMark(mark);
  if (!link.includes(':~:text=')) return null;
  return `[${mark.image ? 'open near the picture' : 'open at the passage'}](${safe(link)})`;
}

/**
 * Only an address a reader can follow safely: a backup file or a shared space
 * is somebody else's data, and `javascript:` is a URL as well.
 */
function pageLink(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? safe(parsed.toString()) : null;
  } catch {
    return null;
  }
}

/** A bracket the words happened to have would end the Markdown link early. */
const safe = (url: string): string => url.replace(/\(/g, '%28').replace(/\)/g, '%29');
