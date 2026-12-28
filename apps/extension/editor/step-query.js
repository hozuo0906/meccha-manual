// Match only text already visible to the author. The caller owns the query for
// the lifetime of the search surface; neither queries nor results are persisted.
function fold(value) {
  return String(value ?? "").normalize("NFKC").toLowerCase()
    .replace(/[ぁ-ゖ]/gu, letter => String.fromCharCode(letter.charCodeAt(0) + 0x60));
}

export function compileStepQuery(value) {
  const query = fold(value).trim();
  const number = /^(?:#|手順)?\s*(\d{1,3})$/.exec(query);
  if (number) return order => order === Number(number[1]);
  const words = query.split(/\s+/u).filter(Boolean);
  if (!words.length) return () => true;
  return (_order, ...fields) => {
    const haystack = fields.map(fold).join(" ");
    return words.every(word => haystack.includes(word));
  };
}

// Keep the draft's original spelling. Half-width kana plus a voiced mark can
// collapse to one character in the index, so don't use its offsets directly.
export function findStepExcerpt(text, value) {
  const normalized = fold(text);
  const terms = fold(value).trim().split(/\s+/u).filter(Boolean);
  let offset = -1;
  let length = 0;
  for (const term of terms) {
    const at = normalized.indexOf(term);
    if (at !== -1 && (offset === -1 || at < offset || (at === offset && term.length > length))) {
      offset = at;
      length = term.length;
    }
  }
  if (offset < 0) return null;
  let start = offset;
  let end = offset + length;
  if (normalized.length !== text.length) {
    const segments = new Intl.Segmenter("ja", { granularity: "grapheme" });
    let pos = 0;
    for (const { index, segment } of segments.segment(text)) {
      const next = pos + fold(segment).length;
      if (pos <= offset && offset < next) start = index;
      if (next >= offset + length) { end = index + segment.length; break; }
      pos = next;
    }
  }
  const before = Array.from(text.slice(0, start));
  const after = Array.from(text.slice(end));
  return {
    before: (before.length > 20 ? "…" : "") + before.slice(-20).join(""),
    match: text.slice(start, end),
    after: after.slice(0, 38).join("") + (after.length > 38 ? "…" : "")
  };
}
