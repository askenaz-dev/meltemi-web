/** Escapes a value before writing it to HTML. */
export function escape(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Replaces a block between unique, ordered markers.
 * @param {string} html
 * @param {string} begin
 * @param {string} end
 * @param {string} block
 */
export function between(html, begin, end, block) {
  const start = html.indexOf(begin);
  const stop = html.indexOf(end);
  if (
    start < 0 ||
    stop < start + begin.length ||
    html.indexOf(begin, start + begin.length) !== -1 ||
    html.indexOf(end, stop + end.length) !== -1
  ) {
    return undefined;
  }
  const prefix = html.slice(html.lastIndexOf("\n", start) + 1, start);
  const indent = /^[ \t]*$/.test(prefix) ? prefix : "";
  const content = block.replaceAll("\n", "\n" + indent);
  return (
    html.slice(0, start + begin.length) + "\n" + indent + content + "\n" + indent + html.slice(stop)
  );
}
