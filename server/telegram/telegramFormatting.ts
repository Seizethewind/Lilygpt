function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(url: string): string {
  return url.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

function formatInlineSegment(raw: string): string {
  const codeParts = raw.split(/(`[^`\n]+`)/g);
  return codeParts
    .map((part) => {
      if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
        return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
      }
      let html = escapeHtml(part);
      html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label: string, href: string) => {
        return `<a href="${escapeAttr(href)}">${label}</a>`;
      });
      html = html.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
      html = html.replace(/^#{1,6}\s+(.+)$/gm, '<b>$1</b>');
      return html;
    })
    .join('');
}

export function markdownToTelegramHtml(markdown: string): string {
  const trimmed = markdown.trim();
  if (!trimmed) return '';
  const blocks = trimmed.split(/(```[\s\S]*?```)/g);
  return blocks
    .map((block) => {
      if (block.startsWith('```') && block.endsWith('```') && block.length >= 6) {
        const inner = block.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '').trimEnd();
        return `<pre><code>${escapeHtml(inner)}</code></pre>`;
      }
      return formatInlineSegment(block);
    })
    .join('');
}

export function splitTelegramText(text: string, maxLen = 3800): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks: string[] = [];
  let remaining = clean;
  while (remaining.length > maxLen) {
    let splitAt = remaining.lastIndexOf('\n\n', maxLen);
    if (splitAt < maxLen * 0.4) splitAt = remaining.lastIndexOf('\n', maxLen);
    if (splitAt < maxLen * 0.4) splitAt = remaining.lastIndexOf(' ', maxLen);
    if (splitAt < 1) splitAt = maxLen;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}
