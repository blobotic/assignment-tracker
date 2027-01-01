// Research Logs - Paper tracking system
let researchPapers = [];

const PAPER_COLUMNS        = ["Categories", "Date", "Published", "Title", "Authors", "Link", "Summary"];
const PAPER_COLUMN_KEYS    = ["Categories", "Date", "Published", "Title", "Authors", "Link", "Summary"];
const PAPER_COLUMN_CLASSES = ["rl-categories","rl-date","rl-published","rl-title","rl-authors","rl-link","rl-summary"];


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

function buildTemplateContent(paper) {
	return DEFAULT_NOTES_TEMPLATE
		.replace("{TITLE}",      paper.Title      || "")
		.replace("{AUTHORS}",    paper.Authors    || "")
		.replace("{DATE}",       paper.Date       || "")
		.replace("{CATEGORIES}", paper.Categories || "")
		.replace("{LINK}",       paper.Link       || "");
}

/**
 * Central function for opening a notes file.
 * - If filename is in knownFiles → open directly via chrome.tabs.create
 * - Otherwise → show a modal asking to Open or Create
 */
async function openNotesFile(paper) {
	const filename = getFilenameFromPaper(paper);
	const filePath = `C:/Victoria/Papers/${filename}`;
	const fileUrl  = `file:///${filePath.replace(/\\/g, '/')}`;

	// Already created by the extension — just open it
	if (knownFiles.has(filename)) {
		chrome.tabs.create({ url: fileUrl });
		return;
	}

	// Not known — create from template, mark as known, then open
	const templateContent = await new Promise(resolve => {
		chrome.storage.local.get(["notesTemplate"], (result) => {
			resolve(result.notesTemplate || null);
		});
	});

	const content = templateContent || buildTemplateContent(paper);

	// chrome.downloads is only available in the background service worker,
	// not in newtab pages — so we send a message to background.js to do it.
	chrome.runtime.sendMessage({
		type:     "CREATE_AND_OPEN_NOTE",
		filename: filename,
		content:  content,
		fileUrl:  fileUrl
	}, (response) => {
		if (response?.success) {
			knownFiles.add(filename);
			saveKnownFiles();
		}
	});
}

// ─── Known files registry ────────────────────────────────────────────────────
let knownFiles = new Set();

function saveKnownFiles() {
	if (typeof chrome !== "undefined" && chrome.storage) {
		chrome.storage.local.set({ "knownFiles": [...knownFiles] });
	}
}

// ─── arXiv category taxonomy (id → full name) ────────────────────────────────
// Loaded once from arxiv_categories.json; falls back to the raw id if missing.
let ARXIV_CATEGORIES = {};
fetch(chrome?.runtime?.getURL
	? chrome.runtime.getURL("arxiv_categories.json")
	: "arxiv_categories.json")
	.then(r => r.json())
	.then(data => { ARXIV_CATEGORIES = data; })
	.catch(() => {});

function expandCategories(rawCats) {
	// rawCats is a comma-separated string of ids, e.g. "cs.LG, cs.AI, stat.ML"
	if (!rawCats) return "";
	return rawCats
		.split(/,\s*/)
		.map(id => ARXIV_CATEGORIES[id.trim()] || id.trim())
		.join(", ");
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatPaperDate(str) {
	if (!str || str === "TO READ") return "TO READ";
	const date = new Date(str);
	if (isNaN(date.getTime())) return str;
	return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function validatePaperDate(str) {
	if (!str) return false;
	if (str.trim().toUpperCase() === "TO READ") return "TO READ";
	const date = new Date(str);
	return !isNaN(date.getTime()) ? str : false;
}

function isPaperPrintableCharacter(event) {
	if (event.ctrlKey || event.altKey || event.metaKey) return false;
	return event.key.length === 1;
}

function getFilenameFromPaper(paper) {
	const dateStr = new Date(
		(paper.Date && paper.Date !== "TO READ") ? paper.Date : new Date()
	).toLocaleDateString('en-US', {
		month: '2-digit', day: '2-digit', year: 'numeric'
	}).replace(/\//g, '_');
	const titleStr = (paper.Title || "untitled")
		.toLowerCase()
		.replace(/[^a-z0-9\s]/g, '')
		.trim()
		.replace(/\s+/g, '_')
		.substring(0, 50);
	return `${dateStr}_${titleStr}.md`;
}

function sortPapers(papers) {
	return [...papers].sort((a, b) => {
		const aToRead = !a.Date || a.Date === "TO READ";
		const bToRead = !b.Date || b.Date === "TO READ";
		if (aToRead && bToRead) return 0;
		if (aToRead) return -1;
		if (bToRead) return 1;
		return new Date(b.Date) - new Date(a.Date);
	});
}

function isValidUrl(str) {
	try {
		const url = new URL(str);
		return url.protocol === "http:" || url.protocol === "https:";
	} catch { return false; }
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

	const idForQuery = arxivId.replace(/v[0-9]+$/i, '');
	const apiUrl = `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(idForQuery)}`;

	try {
		const response = await fetch(apiUrl, { credentials: "omit" });
		if (!response.ok) return null;

		const xmlText = await response.text();
		const parser  = new DOMParser();
		const doc     = parser.parseFromString(xmlText, "application/xml");

		const entry = doc.querySelector("entry");
		if (!entry) return null;

		// Title
		const titleEl = entry.querySelector("title");
		const title   = titleEl ? titleEl.textContent.trim().replace(/\s+/g, ' ') : null;

		// Authors
		const authorNameEls = entry.querySelectorAll("author name");
		const authors = authorNameEls.length
			? Array.from(authorNameEls).map(n => n.textContent.trim()).join(", ")
			: null;

		// Categories — collect raw ids then expand to full names
		const catEls    = entry.querySelectorAll("category");
		const rawCatIds = catEls.length
			? Array.from(catEls).map(c => c.getAttribute("term")).filter(Boolean).join(", ")
			: null;
		const categories = rawCatIds ? expandCategories(rawCatIds) : null;

		// Published date
		const publishedEl = entry.querySelector("published");
		let published = null;
		if (publishedEl) {
			const d = new Date(publishedEl.textContent.trim());
			if (!isNaN(d.getTime())) {
				published = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
			}
		}

		return { title, authors, categories, published };

	} catch (e) {
		console.error("arXiv API fetch failed:", e);
		return null;
	}
}

// ─── ResearchLogEditor ───────────────────────────────────────────────────────

class ResearchLogEditor {
	constructor(container) {
		this.container     = container;
		this.data          = [];
		this.columns       = PAPER_COLUMNS;
		this.columnKeys    = PAPER_COLUMN_KEYS;
		this.columnClasses = PAPER_COLUMN_CLASSES;
		this.currentCell   = { row: 0, col: 0 };
		this.editing       = false;
		this.originalValue   = null;
		this.originalDisplay = null;
		this.pasteOverlay  = null;
		this.init();
	}

	init() {
		if (typeof chrome !== "undefined" && chrome.storage) {
			chrome.storage.local.get(["researchPapers", "knownFiles"], (result) => {
				if (result.researchPapers && result.researchPapers.length > 0) {
					this.data      = result.researchPapers;
					researchPapers = result.researchPapers;
				}
				if (result.knownFiles) knownFiles = new Set(result.knownFiles);
				this.render();
				this.addEventListeners();
				if (this.data.length > 0) this.selectCell(0, 0);
			});
		} else {
			this.render();
			this.addEventListeners();
			if (this.data.length > 0) this.selectCell(0, 0);
		}
	}

	getSortedData() { return sortPapers(this.data); }

	// ── Rendering ─────────────────────────────────────────────────────────────

	render() {
		this.container.innerHTML = "";
		const sorted = this.getSortedData();

		sorted.forEach((item, rowIndex) => {
			const row = document.createElement("div");
			row.className   = "rl-entry-row";
			row.dataset.row = rowIndex;

			this.columnKeys.forEach((key, colIndex) => {
				const cell = document.createElement("div");
				cell.className   = `rl-cell ${this.columnClasses[colIndex]}`;
				cell.dataset.row = rowIndex;
				cell.dataset.col = colIndex;

				if (key === "Date") {
					const val = item[key];
					cell.textContent = (val === "TO READ") ? "TO READ"
					                 : val ? formatPaperDate(val) : "";
					if (val === "TO READ") cell.classList.add("rl-toread");

				} else if (key === "Published") {
					cell.textContent = item[key] ? formatPaperDate(item[key]) : "—";

				} else if (key === "Link") {
					if (item[key]) {
						const a       = document.createElement("a");
						a.href        = item[key];
						a.target      = "_blank";
						a.textContent = item[key];
						a.className   = "rl-link-anchor";
						a.title       = item[key];
						a.addEventListener("click", e => e.stopPropagation());
						cell.appendChild(a);
					}

				} else if (key === "Summary") {
					if (item["Title"]) {
						const filename = getFilenameFromPaper(item);
						const filePath = `C:/Victoria/Papers/${filename}`;
						const fileUrl  = `file:///${filePath.replace(/\\/g, '/')}`;
						const a        = document.createElement("a");
						a.href         = "#";
						a.textContent  = filename;
						a.className    = "rl-link-anchor";
						a.title        = filePath;
						a.addEventListener("click", (e) => {
							e.preventDefault();
							e.stopPropagation();
							openNotesFile(item);
						});
						cell.appendChild(a);
					}

				} else {
					cell.textContent = item[key] || "";
				}

				row.appendChild(cell);
			});

			this.container.appendChild(row);
		});

		// Re-apply selection after re-render
		if (this.data.length > 0) {
			this.selectCell(
				Math.min(this.currentCell.row, this.data.length - 1),
				this.currentCell.col
			);
		}
	}

	// ── Event listeners ───────────────────────────────────────────────────────

	addEventListeners() {b
		document.addEventListener("keydown", this.handleKeyDown.bind(this));
		this.container.addEventListener("click", (e) => {
			const cell = e.target.closest(".rl-cell");
			if (cell) {
				this.selectCell(parseInt(cell.dataset.row), parseInt(cell.dataset.col));
			}
		});
	}

	// ── Keyboard handling ─────────────────────────────────────────────────────

	handleKeyDown(e) {
		const screen = document.getElementById("screen-research-logs");
		if (!screen || screen.style.display === "none") return;

		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
			e.preventDefault();
			this.showUrlInput();
			return;
		}

		if (this.editing) { this.handleEditingKeyDown(e); return; }

		// Ctrl+C — copy selected cell contents to clipboard
		if ((e.ctrlKey || e.metaKey) && e.key === "c") {
			e.preventDefault();
			this.copyCurrentCell();
			return;
		}

		switch (e.key) {
			case 'ArrowUp':
				e.preventDefault();
				this.moveSelection(this.currentCell.row - 1, this.currentCell.col);
				break;
			case 'ArrowDown':
				e.preventDefault();
				this.moveSelection(this.currentCell.row + 1, this.currentCell.col);
				break;
			case 'ArrowLeft':
				e.preventDefault();
				this.moveSelection(this.currentCell.row, this.currentCell.col - 1);
				break;
			case 'ArrowRight':
				e.preventDefault();
				this.moveSelection(this.currentCell.row, this.currentCell.col + 1);
				break;
			case 'Tab':
				e.preventDefault();
				this.moveSelection(this.currentCell.row, this.currentCell.col + (e.shiftKey ? -1 : 1));
				break;
			case 'Enter': {
				e.preventDefault();
				const col = this.currentCell.col;
				const key = this.columnKeys[col];
				if (key === "Link") {
					const item = this.getSortedData()[this.currentCell.row];
					if (item && item.Link) window.open(item.Link, "_blank");
				} else if (key === "Summary") {
					const item = this.getSortedData()[this.currentCell.row];
					if (item) openNotesFile(item);
				} else if (key === "Published") {
					// Published is read-only (scraped from arXiv), do nothing
				} else {
					this.startEditing();
				}
				break;
			}
			case 'n':
				e.preventDefault();
				this.addNewRow();
				break;
			case 'Delete':
				e.preventDefault();
				this.removeCurrentRow();
				break;
			default:
				if (!e.ctrlKey && !e.metaKey && isPaperPrintableCharacter(e)) {
					const col = this.currentCell.col;
					const key = this.columnKeys[col];
					if (key !== "Link" && key !== "Summary" && key !== "Published") {
						e.preventDefault();
						this.startEditing(e.key);
					}
				}
				break;
		}
	}

	handleEditingKeyDown(e) {
		if (e.key === "Enter")  { e.preventDefault(); this.confirmEdit(); }
		if (e.key === "Escape") { e.preventDefault(); this.cancelEdit(); }
	}

	// ── Copy cell ─────────────────────────────────────────────────────────────

	copyCurrentCell() {
		const item = this.getSortedData()[this.currentCell.row];
		if (!item) return;
		const key = this.columnKeys[this.currentCell.col];
		let value = item[key] || "";

		if (navigator.clipboard && navigator.clipboard.writeText) {
			navigator.clipboard.writeText(value).then(() => {
				this.flashCell(this.currentCell.row, this.currentCell.col);
			}).catch(() => {});
		}
	}

	flashCell(row, col) {
		const cell = document.querySelector(`.rl-cell[data-row="${row}"][data-col="${col}"]`);
		if (!cell) return;
		cell.classList.add("rl-copied");
		setTimeout(() => cell.classList.remove("rl-copied"), 600);
	}

	// ── Selection ─────────────────────────────────────────────────────────────

	moveSelection(row, col) {
		row = Math.max(0, Math.min(row, this.data.length - 1));
		col = Math.max(0, Math.min(col, this.columns.length - 1));
		this.selectCell(row, col);
	}

	selectCell(row, col) {
		const prev = document.querySelector(".rl-cell.rl-selected");
		if (prev) prev.classList.remove("rl-selected");
		this.currentCell = { row, col };
		const cell = document.querySelector(`.rl-cell[data-row="${row}"][data-col="${col}"]`);
		if (cell) { cell.classList.add("rl-selected"); cell.scrollIntoView({ block: "nearest" }); }
	}

	// ── Cell editing ──────────────────────────────────────────────────────────

	startEditing(initialKey = null) {
		const col = this.currentCell.col;
		const key = this.columnKeys[col];
		if (key === "Link" || key === "Summary" || key === "Published") return;

		this.editing = true;
		const item         = this.getSortedData()[this.currentCell.row];
		const currentValue = item ? (item[key] || "") : "";
		this.originalValue = currentValue;

		const cell = document.querySelector(`.rl-cell[data-row="${this.currentCell.row}"][data-col="${col}"]`);
		this.originalDisplay = cell.textContent;

		const input     = document.createElement("input");
		input.className = "rl-cell-input";
		input.value     = initialKey ? initialKey : currentValue;
		cell.textContent = "";
		cell.appendChild(input);
		input.focus();
		if (!initialKey) input.select();
	}

	confirmEdit() {
		const col   = this.currentCell.col;
		const key   = this.columnKeys[col];
		const cell  = document.querySelector(`.rl-cell[data-row="${this.currentCell.row}"][data-col="${col}"]`);
		const input = cell ? cell.querySelector("input") : null;
		if (!input) { this.editing = false; return; }

		const newVal      = input.value.trim();
		const sorted      = this.getSortedData();
		const item        = sorted[this.currentCell.row];
		const actualIndex = this.data.indexOf(item);

		if (actualIndex !== -1) {
			if (key === "Date") {
				const validated = validatePaperDate(newVal);
				if (validated !== false) {
					this.data[actualIndex][key] = (validated === "TO READ") ? "TO READ" : newVal;
				}
			} else {
				this.data[actualIndex][key] = newVal;
			}
		}

		this.editing = false;
		this.saveToStorage();
		this.render();
		this.moveSelection(this.currentCell.row, this.currentCell.col + 1);
	}

	cancelEdit() {
		const col  = this.currentCell.col;
		const cell = document.querySelector(`.rl-cell[data-row="${this.currentCell.row}"][data-col="${col}"]`);
		if (cell) cell.textContent = this.originalDisplay;
		this.editing = false;
		this.selectCell(this.currentCell.row, col);
	}

	addNewRow() {
		this.data.push({ Categories: "", Date: "TO READ", Published: "",
		                 Title: "New Paper", Authors: "", Link: "", Summary: "" });
		this.saveToStorage();
		this.render();
		this.selectCell(0, 0);
	}

	removeCurrentRow() {
		if (this.data.length === 0) return;
		const item        = this.getSortedData()[this.currentCell.row];
		const actualIndex = this.data.indexOf(item);
		if (actualIndex !== -1) this.data.splice(actualIndex, 1);
		this.saveToStorage();
		this.render();
		if (this.data.length > 0) {
			this.selectCell(Math.min(this.currentCell.row, this.data.length - 1), this.currentCell.col);
		}
	}

	// ── URL paste modal ───────────────────────────────────────────────────────

	showUrlInput() {
		if (this.pasteOverlay) this.pasteOverlay.remove();

		const overlay = document.createElement("div");
		overlay.className = "rl-paste-overlay";
		overlay.innerHTML = `
			<div class="rl-paste-box">
				<div class="rl-paste-title">Add Paper via URL</div>
				<input class="rl-paste-input" type="text"
				       placeholder="Paste URL here — arXiv links auto-populate metadata…" autofocus />
				<div class="rl-paste-hint">Enter to add; Esc to cancel</div>
				<div class="rl-paste-status"></div>
			</div>
		`;
		document.body.appendChild(overlay);
		this.pasteOverlay = overlay;

		const input  = overlay.querySelector(".rl-paste-input");
		const status = overlay.querySelector(".rl-paste-status");

		if (navigator.clipboard && navigator.clipboard.readText) {
			navigator.clipboard.readText()
				.then(text => { if (isValidUrl(text)) input.value = text; })
				.catch(() => {});
		}
		input.focus();

		input.addEventListener("keydown", async (e) => {
			if (e.key === "Escape") {
				input.blur();
				overlay.remove();
				this.pasteOverlay = null;
				document.body.focus();
				return;
			}
			if (e.key !== "Enter") return;
			e.preventDefault();

			const url = input.value.trim();
			if (!isValidUrl(url)) {
				status.textContent = "⚠️ Not a valid URL.";
				status.style.color = "#c00";
				return;
			}

			let meta = null;
			if (extractArxivId(url)) {
				status.textContent = "🔍 Querying arXiv API…";
				status.style.color = "#555";
				input.disabled = true;
				meta = await fetchArxivMetadata(url);
				if (!meta) {
					status.textContent = "⚠️ arXiv API unreachable — added with URL only.";
					status.style.color = "#c05c00";
					input.disabled = false;
				}
			}

			const newPaper = {
				Categories: meta?.categories || "",
				Date:       "TO READ",
				Published:  meta?.published  || "",
				Title:      meta?.title      || url,
				Authors:    meta?.authors    || "",
				Link:       url,
				Summary:    ""
			};

			this.data.push(newPaper);
			this.saveToStorage();
			this.render();
			input.blur();
			overlay.remove();
			this.pasteOverlay = null;

			const newIdx = this.getSortedData().indexOf(newPaper);
			if (newIdx !== -1) this.selectCell(newIdx, 0);
			document.body.focus();
		});

		overlay.addEventListener("click", (e) => {
			if (e.target === overlay) {
				input.blur();
				overlay.remove();
				this.pasteOverlay = null;
				document.body.focus();
			}
		});
	}

	// ── Storage ───────────────────────────────────────────────────────────────

	saveToStorage() {
		researchPapers = this.data;
		if (typeof chrome !== "undefined" && chrome.storage) {
			chrome.storage.local.set({ "researchPapers": this.data }, () => {
				console.log("Research papers saved.");
			});
		}
	}
}

let researchLogEditor;