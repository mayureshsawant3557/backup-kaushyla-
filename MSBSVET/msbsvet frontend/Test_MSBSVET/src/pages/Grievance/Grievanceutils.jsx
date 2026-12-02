// Helpers for the grievance list APIs.
// The stored procedures return pre-built HTML strings, e.g.
//   CandidateInfo = 'Name : A B C (ID)<br />E-Mail : x@y.com<br />Mobile : 99999'
//   Grievance     = 'Date & Time : 21 Jan, 2026 10:23:43 PM<br />text... <a href="URL" ...><i ...></i></a>'
// These helpers split them into plain text so React can render them safely
// (no dangerouslySetInnerHTML).

const decodeEntities = (s) =>
  s
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, "&");

// Read a value from a row, ignoring key case
export const pick = (row, names) => {
  const keys = Object.keys(row || {});
  for (const name of names) {
    const key = keys.find((k) => k.toLowerCase() === name.toLowerCase());
    if (key && row[key] !== null && row[key] !== undefined) return row[key];
  }
  return "";
};

// "Name : X<br />E-Mail : y<br />Mobile : z"  ->  ["Name : X", "E-Mail : y", "Mobile : z"]
export const parseCandidateInfo = (html) =>
  String(html || "")
    .split(/<br\s*\/?>/i)
    .map((line) => decodeEntities(line.replace(/<[^>]+>/g, "")).trim())
    .filter(Boolean);

// "Date & Time : <date><br />text <a href="URL">..</a>"
//   -> { dateText, text, fileUrl }
export const parseGrievanceHtml = (html) => {
  const raw = String(html || "");

  // 1. attachment link
  const hrefMatch = raw.match(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/i);
  const fileUrl = hrefMatch ? hrefMatch[1].trim() : "";

  // 2. remove the <a>...</a> so it does not show as text
  const noAnchor = raw.replace(/<a\b[\s\S]*?<\/a>/gi, "");

  // 3. split the leading "Date & Time : ..." line from the body
  let dateText = "";
  let body = noAnchor;
  const firstBr = noAnchor.search(/<br\s*\/?>/i);
  if (firstBr !== -1 && /^\s*Date\s*(&|&amp;)\s*Time/i.test(noAnchor)) {
    dateText = decodeEntities(noAnchor.slice(0, firstBr))
      .replace(/^\s*Date\s*&\s*Time\s*:?/i, "")
      .trim();
    body = noAnchor.slice(firstBr).replace(/^<br\s*\/?>/i, "");
  }

  // 4. body: <br /> -> new line, drop any other tags, decode entities
  const text = decodeEntities(
    body.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""),
  ).trim();

  return { dateText, text, fileUrl };
};