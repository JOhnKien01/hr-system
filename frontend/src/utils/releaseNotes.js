// Small, dependency-free renderer input for GitHub release notes: paragraphs,
// bold text, inline code and `*` bullet lists (including indented sub-bullets).
const INLINE = /(\*\*[^*]+\*\*|`[^`]+`)/g;

export function parseInlineMarkdown(text) {
  return String(text || "")
    .split(INLINE)
    .filter(Boolean)
    .map((part) => {
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return { type: "bold", text: part.slice(2, -2) };
      }
      if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
        return { type: "code", text: part.slice(1, -1) };
      }
      return { type: "text", text: part };
    });
}

export function parseReleaseNotes(raw) {
  const lines = String(raw || "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let paragraph = [];
  let list = null;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push({ type: "paragraph", spans: parseInlineMarkdown(paragraph.join(" ")) });
    paragraph = [];
  };
  const flushList = () => {
    if (!list) return;
    blocks.push(list);
    list = null;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }
    const bullet = line.match(/^(\s*)[*+-]\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      if (!list) list = { type: "list", items: [] };
      list.items.push({
        depth: Math.min(2, Math.floor(bullet[1].length / 2)),
        spans: parseInlineMarkdown(bullet[2].trim()),
      });
      continue;
    }
    flushList();
    paragraph.push(trimmed);
  }
  flushParagraph();
  flushList();
  return blocks;
}
