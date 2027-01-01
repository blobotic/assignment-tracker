/**
 * Default template content for a new paper notes file.
 * Can be overridden by storing a "notesTemplate" key in chrome.storage.local.
 */
const DEFAULT_NOTES_TEMPLATE = `# {TITLE} \n
**Authors:** ... \n
**Date:** ... \n
**Categories:** ... \n
**Link:** ... \n
---
## Abstract

<!-- ## Summary -->

## Three Important Things

## Most Glaring Deficiency

## Conclusions for Future Work

<!-- ## Notes -->

## Questions

`;

let knownFiles = new Set();
function buildTemplateContent(paper, template = DEFAULT_NOTES_TEMPLATE) {
  return template.replace(
    /{(TITLE|AUTHORS|DATE|CATEGORIES|LINK)}/g,
    (_, key) => paper[key[0] + key.slice(1).toLowerCase()] || "",
  );
}
async function openNotesFile(paper) {
  const { notesTemplate } = await chrome.storage.local.get("notesTemplate");
  const response = await chrome.runtime.sendMessage({
    type: "CREATE_AND_OPEN_NOTE",
    filename: paper.noteFile,
    content: buildTemplateContent(
      paper,
      notesTemplate || DEFAULT_NOTES_TEMPLATE,
    ),
  });
  if (!response?.success)
    throw Error(response?.error || "Could not open notes");
  return response.filename;
}

// ─── arXiv category taxonomy (id → full name) ────────────────────────────────
// Loaded once from arxiv_categories.json; falls back to the raw id if missing.
let ARXIV_CATEGORIES = {};
fetch(
  chrome?.runtime?.getURL
    ? chrome.runtime.getURL("arxiv_categories.json")
    : "arxiv_categories.json",
)
  .then((r) => r.json())
  .then((data) => {
    ARXIV_CATEGORIES = data;
  })
  .catch(() => {});

function expandCategories(rawCats) {
  // rawCats is a comma-separated string of ids, e.g. "cs.LG, cs.AI, stat.ML"
  if (!rawCats) return "";
  return rawCats
    .split(/,\s*/)
    .map((id) => ARXIV_CATEGORIES[id.trim()] || id.trim())
    .join(", ");
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatPaperDate(str) {
  if (!str || str === "TO READ") return "TO READ";
  const date = new Date(dateOnly(str) + "T12:00");
  if (isNaN(date.getTime())) return str;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function getFilenameFromPaper(paper) {
  const dateStr = new Date(
    paper.Date && paper.Date !== "TO READ" ? paper.Date : new Date(),
  )
    .toLocaleDateString("en-US", {
      month: "2-digit",
      day: "2-digit",
      year: "numeric",
    })
    .replace(/\//g, "_");
  const titleStr = (paper.Title || "untitled")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .substring(0, 50);
  return `${dateStr}_${titleStr}.md`;
}

// ─── arXiv API ───────────────────────────────────────────────────────────────

function extractArxivId(url) {
  const patterns = [
    /arxiv\.org\/(?:abs|pdf|html)\/([0-9]{4}\.[0-9]{4,5}(?:v[0-9]+)?)/i,
    /arxiv\.org\/(?:abs|pdf|html)\/((?:[a-z\-]+\/)?[0-9]{7}(?:v[0-9]+)?)/i,
    /ar5iv\.org\/(?:abs|pdf)\/([0-9]{4}\.[0-9]{4,5}(?:v[0-9]+)?)/i,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

/**
 * Queries https://export.arxiv.org/api/query?id_list={id}
 * Returns { title, authors, categories, published } or null.
 * Categories are expanded to full names via ARXIV_CATEGORIES.
 */
async function fetchArxivMetadata(url) {
  const arxivId = extractArxivId(url);
  if (!arxivId) return null;

  const idForQuery = arxivId.replace(/v[0-9]+$/i, "");
  const apiUrl = `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(idForQuery)}`;

  try {
    const response = await fetch(apiUrl, { credentials: "omit" });
    if (!response.ok) return null;

    const xmlText = await response.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, "application/xml");

    const entry = doc.querySelector("entry");
    if (!entry) return null;

    // Title
    const titleEl = entry.querySelector("title");
    const title = titleEl
      ? titleEl.textContent.trim().replace(/\s+/g, " ")
      : null;

    // Authors
    const authorNameEls = entry.querySelectorAll("author name");
    const authors = authorNameEls.length
      ? Array.from(authorNameEls)
          .map((n) => n.textContent.trim())
          .join(", ")
      : null;

    // Categories — collect raw ids then expand to full names
    const catEls = entry.querySelectorAll("category");
    const rawCatIds = catEls.length
      ? Array.from(catEls)
          .map((c) => c.getAttribute("term"))
          .filter(Boolean)
          .join(", ")
      : null;
    const categories = rawCatIds ? expandCategories(rawCatIds) : null;

    // Published date
    const publishedEl = entry.querySelector("published");
    let published = null;
    if (publishedEl) {
      const d = new Date(publishedEl.textContent.trim());
      if (!isNaN(d.getTime())) {
        published = `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
      }
    }

    return { title, authors, categories, published };
  } catch (e) {
    return null;
  }
}

// ─── ResearchLogEditor ───────────────────────────────────────────────────────
