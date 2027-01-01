"use strict";

const names = ["Dashboard", "Goals", "Reading Log"],
  states = ["Not Started", "In Progress", "Done", "Quiz/Exam"],
  classes = ["notstarted", "inprogress", "done", "quizexam"],
  colors = ["#9c27b0", "#2196f3", "#4caf50", "#ff9800", "#e91e63"];
const day = 86400000,
  base = new Date();
base.setHours(12, 0, 0, 0);
function iso(d) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
function offset(n) {
  let d = new Date(base);
  d.setDate(d.getDate() + n);
  return iso(d);
}
let tasks = [];
let schedule = [];
const el = (q) => document.querySelector(q),
  all = (q) => Array.from(document.querySelectorAll(q)),
  esc = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;"),
  find = (id) => tasks.find((t) => t.id === id);
let tab = 0,
  filter = 0,
  cur = 0,
  col = 0,
  seq = 7,
  undo = [],
  timer,
  visible = [],
  projectOrder = [],
  projectColors = {};
function save() {
  if (undo.length >= 30) undo.shift();
  undo.push(JSON.stringify(tasks));
}
function back() {
  if (!undo.length) return;
  const ids = new Map(tasks.map((t) => [t.id, t.uid]));
  tasks = JSON.parse(undo.pop());
  for (const t of tasks) t.uid ??= ids.get(t.id);
  el("#message").hidden = true;
  saveTasks();
  render();
}
function toast(t) {
  let m = el("#message");
  m.hidden = false;
  m.innerHTML = t + '<button data-click="back">Undo</button>';
  wireButtons(m);
  clearTimeout(timer);
  timer = setTimeout(() => (m.hidden = true), 3200);
}

let pageIndex = 0,
  capacity = 1,
  pageCount = 1;
function fit() {
  if (tab === 1 && !Goals.history) {
    el("#pages").hidden = true;
    return;
  }
  let items = [];
  if (tab === 0) {
    el("#pages").hidden = true;
    all(".entry-row .cell").forEach((c) => (c.title = c.textContent));
    return;
  } else if (tab === 1) {
    items = all(".past");
    capacity = Math.max(1, Math.floor(el(".pastlist").clientHeight / 36));
  } else {
    el("#pages").hidden = true;
    all(".reading .rl-cell").forEach(
      (c) => (c.title = c.querySelector("input")?.value || c.textContent),
    );
    return;
  }
  pageCount = Math.max(1, Math.ceil(items.length / capacity));
  pageIndex = Math.min(pageIndex, pageCount - 1);
  items.forEach((item, i) => {
    item.hidden = Math.floor(i / capacity) !== pageIndex;
    item
      .querySelectorAll(".cell,label,.rl-cell")
      .forEach((c) => (c.title = c.textContent));
  });
  let p = el("#pages");
  p.hidden = pageCount < 2;
  p.innerHTML =
    '<button aria-label="Previous page" ' +
    (!pageIndex ? "disabled" : "") +
    ' data-click="turn:-1">‹</button>' +
    (pageIndex + 1) +
    " / " +
    pageCount +
    '<button aria-label="Next page" ' +
    (pageIndex + 1 === pageCount ? "disabled" : "") +
    ' data-click="turn:1">›</button>';
}
function turn(delta) {
  let next = Math.max(0, Math.min(pageCount - 1, pageIndex + delta));
  if (next === pageIndex) return;
  pageIndex = next;

  render();
}
window.addEventListener("resize", () => {
  if (initialized && tab !== 2 && !busy()) render();
});
function go(i) {
  Goals.history = false;
  storage.set({
    currentScreen: ["assignment-tracker", "levels", "research-logs"][i],
  });
  tab = i;
  pageIndex = 0;
  render();
}
function reveal() {
  const list = el(".assignmentRows"),
    row = cell()?.parentElement;
  if (!list || !row) return;
  const frame = list.getBoundingClientRect(),
    r = row.getBoundingClientRect();
  if (r.top < frame.top) list.scrollTop += r.top - frame.top - 2;
  else if (r.bottom > frame.bottom)
    list.scrollTop += r.bottom - frame.bottom + 2;
}
function render() {
  const restoreGoals = Goals.capture();
  const readingTop = el(".readingRows")?.scrollTop || 0;
  const top = cur === -1 ? 0 : el(".assignmentRows")?.scrollTop || 0;
  el("nav").innerHTML = names
    .map(
      (n, i) =>
        '<button class="nav-item ' +
        (tab === i ? "active" : "") +
        '" data-click="go:' +
        i +
        '">' +
        n +
        "</button>",
    )
    .join("");
  el("main").innerHTML =
    "<h1>" +
    (tab
      ? tab === 1 && Goals.history
        ? "Activity"
        : names[tab]
      : focusMode
        ? "Assignment Tracker"
        : base.toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
          })) +
    "</h1>" +
    [sheet, Goals.view, logs][tab]();
  all(".project b").forEach((bar, i) => {
    let key = projects[projectPage * 4 + i],
      w = bar.style.width;
    if (
      previous[key] &&
      bar.animate &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      bar.animate([{ width: previous[key] }, { width: w }], { duration: 340 });
    previous[key] = w;
  });

  fit();
  wire();
  restoreGoals();
  if (tab === 2) {
    el(".readingRows").scrollTop = readingTop;
    ri = Math.max(0, Math.min(ri, entries.length - 1));
    const index = entries.indexOf(mark);
    if (index >= 0) focusReading(index, rc, false);
    else mark = null;
  } else mark = null;
  if (!tab) {
    select(cur, col);
    el(".assignmentRows").scrollTop = top;
  }
}
let focusMode = false,
  project = null,
  projectPage = 0,
  chosen = "",
  projects = [],
  previous = Object.create(null),
  pastRows = [];
const palette = ["#9781d5", "#62a9da", "#69b78b", "#e59d64", "#d780a0"];

const label = (d) =>
  new Date(d + "T12:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
const statsNames = [
  "Open",
  "Due today",
  "Next 7 days",
  "In progress",
  "Done this week",
];
function matches(t, f) {
  return [
    t.s !== 2,
    t.s !== 2 && t.d === offset(0),
    t.s !== 2 && t.d > offset(0) && t.d <= offset(7),
    t.s === 1,
    t.s === 2 && t.when >= offset(-((base.getDay() + 6) % 7)),
    true,
  ][f];
}
function choose(f) {
  filter = filter === f ? 0 : f;
  project = null;
  pageIndex = 0;
  cur = -1;
  render();
}
function pick(i) {
  project = project === projects[i] ? null : projects[i];
  filter = 0;
  cur = -1;
  pageIndex = 0;
  render();
}
function expand() {
  focusMode = !focusMode;
  render();
}
function more() {
  if (Goals.compact)
    return "<div class=extras>" + agenda() + Goals.panel() + "</div>";
  const names = new Set(tasks.filter((t) => t.s !== 2).map((t) => t.c));
  projects = [
    ...new Set([...projectOrder.filter((p) => names.has(p)), ...names]),
  ];
  projectPage = Math.min(projectPage, Math.ceil(projects.length / 4) - 1);
  projectPage = Math.max(0, projectPage);
  return (
    "<div class=extras>" +
    agenda() +
    "<section><h3>Project progress" +
    '<button class="swap" data-goal="swap">Goals ⇄</button>' +
    (projects.length > 4
      ? '<button data-click="nextProjects">Next ›</button>'
      : "") +
    "</h3>" +
    (projects.length ? "" : "<div class=empty>No active projects</div>") +
    projects
      .map((p, i) => {
        if (Math.floor(i / 4) !== projectPage) return "";
        let items = tasks.filter((t) => t.c === p),
          n = items.filter((t) => t.s === 2).length;
        return (
          '<button class="project ' +
          (project === p ? "active" : "") +
          '" data-click="pick:' +
          i +
          '" style="--accent:' +
          (/^#[0-9a-f]{6}$/i.test(projectColors[p])
            ? projectColors[p]
            : palette[i % 5]) +
          '"><span>' +
          esc(p || "Unassigned") +
          '</span><i><b style="width:' +
          (100 * n) / items.length +
          '%"></b></i><small>' +
          n +
          " / " +
          items.length +
          "</small></button>"
        );
      })
      .join("") +
    "</section></div>"
  );
}
function sheet() {
  if (project !== null && !tasks.some((t) => t.c === project && t.s !== 2))
    project = null;
  visible = tasks
    .filter((t) => matches(t, filter) && (project === null || project === t.c))
    .sort((a, b) => (a.s === 2) - (b.s === 2) || a.d.localeCompare(b.d));
  let stats = focusMode
    ? ""
    : "<div class=stats>" +
      ["#c3e1f7", "#fbe39b", "#ffb6c1", "#d3ecbb"]
        .map(
          (color, i) =>
            '<button class="' +
            (filter === i + 1 ? "active" : "") +
            '" style="--tint:' +
            color +
            '" data-click="choose:' +
            (i + 1) +
            '"><b>' +
            tasks.filter((t) => matches(t, i + 1)).length +
            "</b>" +
            statsNames[i + 1] +
            "</button>",
        )
        .join("") +
      "</div>";
  return (
    stats +
    '<div class=tools><div><strong>Assignment Tracker</strong><button class="' +
    (!filter && project === null ? "active" : "") +
    '" data-click="choose:0">Open</button><button class="' +
    (filter === 5 ? "active" : "") +
    '" data-click="choose:5">All</button>' +
    (project !== null || (filter > 0 && filter < 5)
      ? '<button class=active data-click="choose:0">' +
        esc(project !== null ? project || "Unassigned" : statsNames[filter]) +
        " ×</button>"
      : "") +
    "</div><div><span>" +
    visible.length +
    ' tasks</span><button data-click="expand">' +
    (focusMode ? "↙ Dashboard" : "⛶ Focus") +
    "</button></div></div><div class=scroll><div class=sheet><div class=entry-header>" +
    ["Date", "Topic", "Assignment", "Status", "Days Left"]
      .map((s) => "<div class=cell>" + s + "</div>")
      .join("") +
    '</div><div class=assignmentRows role="region" aria-label="Assignments">' +
    (visible.map(row).join("") ||
      "<div class=empty>No matching assignments</div>") +
    '</div><button class=add data-click="add">＋ Add assignment</button></div></div>' +
    (focusMode ? "" : more()) +
    "<div class=rl-hint><kbd>N</kbd> new　 <kbd>↵</kbd> edit　 <kbd>Space</kbd> toggle done　 <kbd>F</kbd> focus　 <kbd>Ctrl Z</kbd> undo　 Right-click status for Quiz/Exam</div>"
  );
}
function selectDate(n) {
  chosen = chosen === offset(n) ? "" : offset(n);
  pageIndex = 0;
  render();
}
function activity() {
  let done = tasks
    .filter((t) => t.s === 2)
    .sort((a, b) => b.when.localeCompare(a.when));
  pastRows = done.filter((t) => !chosen || t.when === chosen);
  let start = -27 * 7 - ((base.getDay() + 6) % 7);
  return (
    "<div class=history><h3>" +
    done.length +
    " completed<span>Last 28 weeks · Click a day to filter</span></h3><div class=heat>" +
    Array.from({ length: 196 }, (_, i) => {
      let n = start + i,
        d = offset(n),
        k = done.filter((t) => t.when === d).length;
      return (
        "<button " +
        (n > 0 ? "disabled" : "") +
        ' title="' +
        label(d) +
        " · " +
        k +
        ' completed" class="' +
        (chosen === d ? "picked" : "") +
        '" style="--tile:' +
        (n > 0
          ? "transparent"
          : ["#edf0f3", "#a5d9b4", "#5fb981", "#208451"][Math.min(k, 3)]) +
        '" data-click="selectDate:' +
        n +
        '"></button>'
      );
    }).join("") +
    "</div><h3>" +
    (chosen
      ? '<button data-click="clearDay">' + label(chosen) + " ×</button>"
      : "Completed assignments") +
    "<span>Click to reopen</span></h3><div class=pastlist>" +
    (pastRows
      .map(
        (t) =>
          '<button class=past data-click="toggle:' +
          t.id +
          '"><b>✓</b><small>' +
          (t.when ? label(t.when) : "—") +
          "</small><small>" +
          esc(t.c) +
          "</small><span>" +
          esc(t.t) +
          "</span>↶</button>",
      )
      .join("") || "<div class=empty>No tasks completed that day.</div>") +
    "</div></div>"
  );
}
function row(t) {
  let d = new Date(t.d + "T12:00"),
    left = Math.round((d - base) / day),
    id = t.id;
  return (
    '<div class="entry-row ' +
    (t.s === 2 ? "finished" : "") +
    (left > 21 ? " future" : "") +
    '" data-id="' +
    id +
    '"><button class=tick aria-label="Toggle done" data-click="toggle:' +
    id +
    '">' +
    (t.s === 2 ? "✓" : "○") +
    "</button>" +
    [
      !t.d
        ? "—"
        : d.toLocaleDateString(
            "en-US",
            innerWidth < 850
              ? { month: "short", day: "numeric" }
              : {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                },
          ),
      esc(t.c),
      esc(t.t),
    ]
      .map(
        (v, j) =>
          '<div class="cell ' +
          (j === 2 ? "task" : "") +
          '" data-col="' +
          j +
          (j === 0
            ? '" data-click="pickDate:' + id + '">'
            : '" data-click="select:' +
              id +
              ":" +
              j +
              '" data-double="edit">') +
          v +
          "</div>",
      )
      .join("") +
    '<div data-col="3" class="pill ' +
    classes[t.s] +
    '"><button type="button" title="Click to cycle status · Right-click to toggle Quiz/Exam" aria-label="' +
    esc(t.t) +
    ": " +
    states[t.s] +
    '" data-click="cycleStatus:' +
    id +
    '" data-context="quizStatus:' +
    id +
    '">' +
    states[t.s] +
    '</button></div><div class="cell ' +
    (left <= 1 && t.s !== 2 ? "soon" : "") +
    '">' +
    (t.s === 2
      ? "✓"
      : !t.d
        ? "—"
        : left < 0
          ? -left + "d ago"
          : left === 0
            ? "Today"
            : left === 1
              ? "Tomorrow"
              : left + " days") +
    "</div></div>"
  );
}
function select(id, j) {
  if (!visible.length) return;
  cur = visible.some((t) => t.id === id) ? id : visible[0].id;
  col = j;
  all(".selected").forEach((e) => e.classList.remove("selected"));
  cell().classList.add("selected");
}
function cell() {
  return el('[data-id="' + cur + '"] [data-col="' + col + '"]');
}
function toggle(id) {
  let t = find(id);
  statusOf(id, t.s === 2 ? t.prev : 2, t.s === 2);
}
function cycleStatus(id) {
  col = 3;
  const s = find(id).s;
  statusOf(id, s === 3 ? 0 : (s + 1) % 3);
}
function quizStatus(id) {
  col = 3;
  const t = find(id);
  statusOf(id, t.s === 3 ? (t.beforeQuiz ?? 0) : 3, t.s === 3);
}
function statusOf(id, s, restore = false) {
  let t = find(id);
  if (t.s === s) return;
  save();
  if (s === 3 && !restore) t.beforeQuiz = t.s;
  if (s === 2 && !restore) {
    t.prev = t.s;
    t.when = offset(0);
    t.completedAt = new Date().toISOString();
  }
  if (s !== 2 && s !== 3) {
    t.when = "";
    t.completedAt = null;
  }
  t.s = s;
  saveTasks();
  cur = id;
  render();
  toast(s === 2 ? "Assignment completed" : "Status updated");
  let r = el('[data-id="' + id + '"]');
  if (s === 2 && r && !r.hidden) {
    r.classList.add("flash");
    let a = document.createElement("span");
    a.className = "burst";
    a.innerHTML = Array.from(
      { length: 14 },
      (_, i) =>
        '<i style="--a:' +
        (i * 360) / 14 +
        "deg;background:" +
        colors[i % 5] +
        '"></i>',
    ).join("");
    r.querySelector(".pill").append(a);
    setTimeout(() => a.remove(), 700);
  }
}
function add() {
  filter = 0;
  project = null;
  cur = seq++;
  col = 2;
  tasks.unshift({
    id: cur,
    uid: crypto.randomUUID(),
    d: offset(0),
    c: "N/A",
    t: "",
    s: 0,
    prev: 0,
  });
  render();
  reveal();
  edit("", true);
}
// Only parse user input here. Stored dates must never roll into a later year.
function parseDueDate(raw, now = new Date()) {
  const text = raw.trim().toLowerCase().replace(/\s+/g, " ");
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  function shift(days) {
    const result = new Date(today);
    result.setDate(result.getDate() + days);
    return iso(result);
  }
  const relative = {
    today: 0,
    tomorrow: 1,
    tmr: 1,
    tmrw: 1,
    yesterday: -1,
    "next week": 7,
  };
  if (Object.hasOwn(relative, text)) return shift(relative[text]);
  const delta = text.match(/^(?:in )?([+-]?\d{1,4})\s*(d|days?|w|weeks?)$/);
  if (delta) return shift(Number(delta[1]) * (delta[2][0] === "w" ? 7 : 1));
  if (/^[+-]\d{1,4}$/.test(text)) return shift(Number(text));

  const weekdays = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];
  const weekday = text.replace(/^(next|this) /, "").replace(/\.$/, "");
  const index = weekdays.findIndex(
    (name) => weekday.length >= 3 && name.startsWith(weekday),
  );
  if (index !== -1) {
    const ahead = (index - today.getDay() + 7) % 7;
    return shift(ahead || (text.startsWith("next ") ? 7 : 0));
  }

  // Month first for ambiguous numeric dates. Accept unambiguous day-first dates too.
  let month, dayOfMonth, year;
  const numeric = text.match(
    /^(\d{1,2})[/ .-](\d{1,2})(?:[/ .-](\d{2}|\d{4}))?$/,
  );
  const yearFirst = text.match(/^(\d{4})[/ .-](\d{1,2})[/ .-](\d{1,2})$/);
  const compact = text.match(/^(\d{1,2})(\d{2})$/);
  if (yearFirst) {
    [, year, month, dayOfMonth] = yearFirst;
  } else if (numeric || compact) {
    [, month, dayOfMonth, year] = numeric || compact;
    if (numeric && Number(month) > 12 && Number(dayOfMonth) <= 12)
      [month, dayOfMonth] = [dayOfMonth, month];
  } else {
    const words = text
      .replace(/(\d)(st|nd|rd|th)\b/g, "$1")
      .replace(/[.,/-]+/g, " ")
      .trim()
      .replace(/\s+/g, " ");
    const named = words.match(/^([a-z]+)\s*(\d{1,2})(?: (\d{2}|\d{4}))?$/);
    const reversed = words.match(/^(\d{1,2})\s*([a-z]+)(?: (\d{2}|\d{4}))?$/);
    if (!named && !reversed) return "";
    const name = named ? named[1] : reversed[2];
    const months = [
      "january",
      "february",
      "march",
      "april",
      "may",
      "june",
      "july",
      "august",
      "september",
      "october",
      "november",
      "december",
    ];
    month =
      months.findIndex(
        (m) =>
          m === name ||
          m.slice(0, 3) === name ||
          (m === "september" && name === "sept"),
      ) + 1;
    dayOfMonth = named ? named[2] : reversed[1];
    year = (named || reversed)[3];
  }
  if (year?.length === 2) year = 2000 + Number(year);
  const start = year === undefined ? today.getFullYear() : Number(year);
  // A skipped leap year at a century boundary can put Feb 29 eight years away.
  const end = year === undefined ? start + 8 : start;
  for (let y = start; y <= end; y++) {
    if (y < 1000 || y > 9999) return "";
    const date = dateOnly(y + "/" + month + "/" + dayOfMonth);
    if (date && (year !== undefined || date >= iso(today))) return date;
  }
  return "";
}
function openCalendar(input) {
  // Keep this synchronous with the user's click or Enter key.
  try {
    input.showPicker?.();
  } catch {
    // Keep the native date field usable if Chrome declines the popup.
    input.focus();
  }
}
function pickDate(id) {
  select(id, 0);
  edit(undefined, false, true);
}
function edit(seed, fresh = false, calendar = false) {
  if (!visible.length) return;
  if (col === 3) {
    cycleStatus(cur);
    return;
  }
  let t = find(cur),
    key = ["d", "c", "t"][col],
    x = document.createElement("input"),
    done = false;
  x.type = calendar ? "date" : "text";
  x.className = "cell-input";
  x.value = seed ?? t[key];
  x.placeholder = ["Date", "Topic", "Assignment name"][col];
  x.setAttribute("aria-label", x.placeholder);
  // Clicks inside an editor must not restart the cell edit.
  x.onclick = x.ondblclick = (event) => event.stopPropagation();
  cell().replaceChildren(x);
  function finish(cancel, keepInvalid = false) {
    if (done) return;
    let v = x.value.trim();
    if (key === "d" && v && !cancel) {
      v = parseDueDate(v);
      if (!v && keepInvalid) {
        x.setCustomValidity("Enter a date like 3/14, Mar 14, or tomorrow.");
        x.reportValidity();
        return false;
      }
    }
    done = true;
    if (fresh) tasks = tasks.filter((a) => a !== t);
    if (!cancel && (v || key === "c") && (fresh || v !== t[key])) {
      save();
      t[key] = v;
      if (fresh) tasks.unshift(t);
      saveTasks();
    }
    render();
    reveal();
  }
  x.oninput = () => x.setCustomValidity("");
  x.onblur = () => finish(false);
  x.onkeydown = (e) => {
    e.stopPropagation();
    if (["Escape", "Enter", "Tab"].includes(e.key)) {
      e.preventDefault();
      if (finish(e.key === "Escape", true) === false) return;
      if (e.key === "Tab" || (e.key === "Enter" && !fresh))
        select(cur, (col + (e.shiftKey ? 3 : 1)) % 4);
    }
  };
  x.focus();
  if (x.type === "date") {
    x.onclick = (event) => {
      event.stopPropagation();
      openCalendar(x);
    };
    x.onchange = () => {
      if (x.value) finish(false);
    };
    openCalendar(x);
  } else if (seed === undefined) x.select();
}
const entries = [];
let notice = "",
  drag = null,
  mark = null;
function parseLink(raw) {
  let s = raw.trim();
  if (
    !s ||
    (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:\/\//i.test(s)) ||
    /\s/.test(s)
  )
    return;
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  let u;
  try {
    u = new URL(s);
  } catch {
    return;
  }
  if (
    !/^https?:$/.test(u.protocol) ||
    !u.hostname.includes(".") ||
    u.username ||
    u.password
  )
    return;
  const host = u.hostname.replace(/^(www\.|mobile\.)/, "");
  const a =
    ["arxiv.org", "ar5iv.org", "export.arxiv.org"].includes(host) &&
    extractArxivId(u.href);
  const x =
    ["x.com", "twitter.com"].includes(host) &&
    u.pathname.match(/^\/(i\/web|[\w]+)\/status(?:es)?\/(\d+)/);
  let title = u.pathname.split("/").filter(Boolean).pop() || host;
  try {
    title = decodeURIComponent(title).replace(/[-_]+/g, " ");
  } catch {}
  const e = {
    key: u.href,
    url: u.href,
    title,
    category: host,
    source: host,
    author: "—",
    date: "—",
  };
  if (x) {
    let handle = ["i", "i/web"].includes(x[1]) ? "" : "@" + x[1];
    Object.assign(e, {
      key: "x:" + x[2],
      category: "Twitter / X",
      source: "X",
      author: handle || "—",
      title: (handle || "X") + " · Post " + x[2],
    });
  }
  if (a)
    Object.assign(e, {
      key: "arxiv:" + a.replace(/v\d+$/i, ""),
      title: "arXiv · " + a,
      source: "arXiv",
      category: "arXiv",
    });
  return e;
}
function capture(raw) {
  const e = parseLink(raw);
  if (!e) {
    el("#notice").textContent = "Paste one web link.";
    return;
  }
  const old = entries.findIndex((r) => r.key === e.key);
  if (old < 0) {
    e.uid = crypto.randomUUID();
    entries.unshift(e);
    readingOrder.unshift(e);
    saveReading();
    enrich(e);
  }
  notice = old < 0 ? "Added to Reading Log" : "Already in your log";
  ri = Math.max(0, old);
  rc = 3;
  mark = entries[ri];
  render();
  el(".marked")?.scrollIntoView({ block: "nearest" });
}
document.addEventListener("paste", (e) => {
  if (drag || tab !== 2 || el("dialog").open) return;
  let s = e.clipboardData?.getData("text/plain");
  if (!s) return;
  if (
    e.target.isContentEditable ||
    e.target.matches("textarea,input:not(#capture)")
  ) {
    if (!parseLink(s) || e.target.closest(".rl-link")) return;
    e.target.blur();
  }
  e.preventDefault();
  capture(s);
});
const readingOrder = entries.slice();
function unreadCount() {
  return entries.filter((r) => !r.readAt).length;
}
function toggleRead(i) {
  const item = entries[i];
  item.readAt = item.readAt ? null : Date.now();
  const queue = readingOrder.filter((r) => !r.readAt);
  const history = readingOrder
    .filter((r) => r.readAt)
    .sort((a, b) => b.readAt - a.readAt);
  entries.splice(0, entries.length, ...queue, ...history);
  ri = entries.indexOf(item);
  rc = 1;
  mark = item;
  notice = "";
  saveReading();
  render();
}
function moveReading(i, j) {
  if (!entries[i] || entries[i].readAt || entries[j]?.readAt) return;
  if (i === j || j < 0 || j >= entries.length) return;
  let r = entries.splice(i, 1)[0];
  entries.splice(j, 0, r);
  let n = 0;
  for (let k = 0; k < readingOrder.length; k++)
    if (!readingOrder[k].readAt) readingOrder[k] = entries[n++];
  ri = j;
  mark = r;
  notice = "";
  saveReading();
  render();
  el(".marked")?.scrollIntoView({ block: "nearest" });
}
function keyMove(e, i) {
  if (e.target !== e.currentTarget || !["ArrowDown", "ArrowUp"].includes(e.key))
    return;
  e.preventDefault();
  const j = i + (e.key === "ArrowDown" ? 1 : -1);
  if (i >= unreadCount() || j >= unreadCount() || j < 0) return;
  moveReading(i, j);
  all(".readingRows .rl-entry-row")[j]?.focus();
}
function beginDrag(e, i) {
  if (
    entries[i].readAt ||
    e.button !== 0 ||
    drag ||
    e.target.closest("a,button,input") ||
    e.target.isContentEditable
  )
    return;
  const row = e.currentTarget,
    box = el(".readingRows"),
    rows = all(".readingRows .rl-entry-row").slice(0, unreadCount()),
    column = Array.from(row.children).indexOf(e.target.closest(".rl-cell"));
  if (document.activeElement.matches(".rl-cell-input")) return;
  if (document.activeElement.isContentEditable) document.activeElement.blur();
  e.preventDefault();
  row.setPointerCapture(e.pointerId);
  const start = e.clientY,
    scroll = box.scrollTop,
    h = row.offsetHeight;
  let y = start,
    j = i,
    active = false,
    raf = 0;
  drag = { cancel: () => end(false) };
  function layout() {
    const delta = Math.max(
      -i * h,
      Math.min((rows.length - 1 - i) * h, y - start + box.scrollTop - scroll),
    );
    row.style.transform = "translateY(" + delta + "px)";
    const next = i + Math.round(delta / h);
    if (j === next) return;
    j = next;
    rows.forEach((r, k) => {
      if (k === i) return;
      const shift = k > i && k <= j ? -h : k < i && k >= j ? h : 0;
      r.style.transform = "translateY(" + shift + "px)";
    });
  }
  function frame() {
    if (!row.isConnected) {
      end(false);
      return;
    }
    const rect = box.getBoundingClientRect();
    if (y < rect.top + 26) box.scrollTop -= 7;
    else if (
      y > rect.bottom - 26 &&
      box.scrollTop + box.clientHeight < rows.length * h
    )
      box.scrollTop += 7;
    layout();
    raf = requestAnimationFrame(frame);
  }
  function end(commit) {
    if (!drag) return;
    cancelAnimationFrame(raf);
    drag = null;
    row.onpointermove =
      row.onpointerup =
      row.onlostpointercapture =
      row.onpointercancel =
        null;
    if (row.hasPointerCapture(e.pointerId))
      row.releasePointerCapture(e.pointerId);
    if (!active) {
      // Pointer capture can retarget the click to the row instead of its cell.
      if (commit) {
        row.focus({ preventScroll: true });
        focusReading(i, column < 0 ? 3 : column);
      }
      return;
    }
    const positions = rows.map((r) => r.getBoundingClientRect().top);
    row.classList.remove("moving");
    if (commit && i !== j) {
      positions.splice(j, 0, positions.splice(i, 1)[0]);
      moveReading(i, j);
    } else {
      rows.forEach((r) => (r.style.transform = ""));
    }
    if (
      !matchMedia("(prefers-reduced-motion: reduce)").matches &&
      commit &&
      i !== j
    ) {
      all(".readingRows .rl-entry-row")
        .slice(0, rows.length)
        .forEach((r, k) => {
          const dy = positions[k] - r.getBoundingClientRect().top;
          if (Math.abs(dy) > 0.5)
            r.animate(
              [
                { transform: "translateY(" + dy + "px)" },
                { transform: "translateY(0)" },
              ],
              { duration: 175, easing: "cubic-bezier(.2,.8,.25,1)" },
            );
        });
    }
  }
  row.onpointermove = (ev) => {
    y = ev.clientY;
    if (!active && Math.abs(y - start) >= 4) {
      active = true;
      row.classList.add("moving");
      frame();
    } else if (active) layout();
  };
  row.onpointerup = (ev) => {
    if (active) {
      y = ev.clientY;
      layout();
    }
    end(true);
  };
  row.onlostpointercapture = row.onpointercancel = () => end(false);
}
function logs() {
  const cols = [
    "categories",
    "date",
    "published",
    "title",
    "authors",
    "link",
    "summary",
  ];
  const cells = (v) =>
    v
      .map((s, j) => '<div class="rl-cell rl-' + cols[j] + '">' + s + "</div>")
      .join("");
  return (
    '<form class=capture><input id=capture name=url autocomplete=off placeholder="Paste a link anywhere · Articles, arXiv, Twitter / X" aria-label="Paste web link"><button>Add link</button></form><div id=notice aria-live=polite>' +
    esc(
      notice || "Drag TO READ rows to reorder · Read entries are newest first",
    ) +
    '</div><div class="rl-table-wrapper reading"><div class=rl-entry-header>' +
    cells([
      "Categories",
      "Date read",
      "Published",
      "Title",
      "Authors",
      "Link",
      "Notes",
    ]) +
    "</div><div class=readingRows>" +
    entries
      .map(
        (r, i) =>
          '<div tabindex="0" class="rl-entry-row ' +
          (r.readAt ? "read-item " : "") +
          (r === mark ? "marked" : "") +
          '">' +
          cells([
            esc(r.category),
            '<button data-click="toggleRead:' +
              i +
              '">' +
              (r.readAt
                ? new Date(r.readAt).toLocaleDateString()
                : "<span class=rl-toread>TO READ</span>") +
              "</button>",
            esc(r.date),
            "<div data-title>" + esc(r.title) + "</div>",
            esc(r.author),
            '<a target=_blank rel="noopener noreferrer" class=rl-link-anchor href="' +
              esc(r.url) +
              '">' +
              esc(r.source) +
              " ↗</a>",
            '<button title="Open notes for ' +
              esc(filename(r)) +
              '" data-click="openMarkdown:' +
              i +
              '">' +
              esc(filename(r)) +
              "</button>",
          ]) +
          "</div>",
      )
      .join("") +
    "</div></div>"
  );
}
document.onkeydown = (e) => {
  if (drag) {
    if (e.key === "Escape") drag.cancel();
    return;
  }
  if (
    !initialized ||
    e.target.isContentEditable ||
    el("dialog").open ||
    e.target.matches("input,textarea,select")
  )
    return;
  let k = e.key;
  if (tab === 1 && !Goals.history && Goals.key(e)) return;
  if (k === "PageUp" || k === "PageDown") {
    e.preventDefault();
    const direction = k === "PageUp" ? -1 : 1;
    if (tab === 2) {
      const box = el(".readingRows");
      box.scrollTop += direction * box.clientHeight;
    } else if (tab) turn(direction);
    else if (visible.length) {
      const list = el(".assignmentRows"),
        size = el(".entry-row").offsetHeight;
      const count = Math.max(1, Math.floor(list.clientHeight / size));
      list.scrollTop += direction * size * count;
      select(
        visible[Math.min(visible.length - 1, Math.round(list.scrollTop / size))]
          .id,
        col,
      );
    }
    return;
  }
  if (e.ctrlKey && ["ArrowLeft", "ArrowRight"].includes(k)) {
    e.preventDefault();
    go((tab + (k === "ArrowLeft" ? 2 : 1)) % 3);
    return;
  }
  if (tab === 2) {
    readingKey(e);
    return;
  }
  if (e.ctrlKey && k === "z") {
    e.preventDefault();
    back();
    return;
  }
  if (tab || e.ctrlKey || e.altKey || e.metaKey) return;
  if (k === "f") {
    e.preventDefault();
    expand();
    return;
  }
  if (k === "n") {
    e.preventDefault();
    add();
    return;
  }
  if (!visible.length) return;
  let i = visible.findIndex((t) => t.id === cur);
  if (k.startsWith("Arrow") || k === "Tab") {
    e.preventDefault();
    let pos =
      i * 4 +
      col +
      {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowDown: 4,
        ArrowUp: -4,
        Tab: e.shiftKey ? -1 : 1,
      }[k];
    if (pos >= 0 && pos < visible.length * 4) {
      select(visible[Math.floor(pos / 4)].id, pos % 4);
      reveal();
    }
  } else if (k === " " || k === "Enter") {
    if (e.target.matches("button") && e.target.matches(":focus-visible"))
      return;
    e.preventDefault();
    if (k === " ") toggle(cur);
    else edit();
  } else if (k === "Delete") {
    save();
    tasks = tasks.filter((t) => t.id !== cur);
    saveTasks();
    render();
    toast("Row removed");
  } else if (k.length === 1 && col < 3) {
    e.preventDefault();
    edit(k);
  }
};

// MV3 pages use event listeners instead of inline JavaScript.
const actions = {
  go,
  turn,
  pick,
  choose,
  expand,
  add,
  selectDate,
  toggle,
  select,
  pickDate,
  edit,
  cycleStatus,
  quizStatus,
  toggleRead,
  openMarkdown,
  back,
  eventInfo,
  nextProjects() {
    projectPage = (projectPage + 1) % Math.ceil(projects.length / 4);
    render();
  },
  clearDay() {
    chosen = "";
    pageIndex = 0;
    render();
  },
};
function wire() {
  wireButtons(document);
  if (tab === 0 && !focusMode) window.trackerCalendar?.mount();
  if (tab === 2) wireReading();
}
function wireButtons(root) {
  for (const node of root.querySelectorAll(
    "[data-click],[data-context],[data-double]",
  )) {
    for (const [name, type] of [
      ["click", "click"],
      ["context", "contextmenu"],
      ["double", "dblclick"],
    ]) {
      if (!node.dataset[name]) continue;
      const [action, ...args] = node.dataset[name].split(":");
      node["on" + type] = (e) => {
        e.preventDefault();
        actions[action](...args.map(Number));
      };
    }
  }
}
function eventInfo(i) {
  const d = el("dialog"),
    ev = schedule[i] || { date: offset(0), time: "09:00", title: "" };
  d.innerHTML =
    '<form><h2>Schedule</h2><p><input name="title" required placeholder="Event" value="' +
    esc(ev.title) +
    '"></p><p><input name="date" type=date required value="' +
    esc(ev.date) +
    '"> <input name="time" type=time required value="' +
    esc(ev.time) +
    '"></p><button>Save</button> <button type=button id="cancel">Cancel</button> ' +
    (schedule[i] ? '<button type=button id="remove">Remove</button>' : "") +
    "</form>";
  function commit() {
    schedule.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    persist({ dashboardEvents: schedule });
    d.close();
    render();
  }
  const dateInput = d.querySelector('input[name="date"]');
  dateInput.onclick = () => openCalendar(dateInput);
  el("#cancel").onclick = () => d.close();
  if (schedule[i])
    el("#remove").onclick = () => {
      schedule.splice(i, 1);
      commit();
    };
  d.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const item = Object.fromEntries(new FormData(e.target));
    if (i < 0) schedule.push(item);
    else schedule[i] = item;
    commit();
  };
  d.showModal();
}
function agenda() {
  const today = offset(0);
  return (
    '<section id="schedule"><h3>Schedule<button id="calendar-settings">Connect</button><button data-click="eventInfo:-1">＋ Add</button></h3><div class="events calendar-events" hidden></div><div class="events local-events">' +
    (schedule
      .map((e, i) =>
        e.date < today
          ? ""
          : '<button class=event style="--accent:' +
            palette[i % 5] +
            '" data-click="eventInfo:' +
            i +
            '"><time>' +
            esc(e.time) +
            "</time><strong>" +
            esc(e.title) +
            "</strong><small>" +
            (e.date === today ? "Today" : label(e.date)) +
            "</small></button>",
      )
      .join("") || "<div class=empty>No upcoming events</div>") +
    "</div></section>"
  );
}
function filename(r) {
  if (r.file) return r.file;
  const name = getFilenameFromPaper(paperData(r));
  if (knownFiles.has(name)) return name;
  // Legacy TO READ notes used the date the note was first opened.
  const suffix = name.slice(10);
  const matches = [...knownFiles].filter(
    (f) => typeof f === "string" && f.slice(10) === suffix,
  );
  return matches.length === 1 ? matches[0] : name;
}
async function openMarkdown(i) {
  const r = entries[i];
  try {
    const name = filename(r);
    const file = await openNotesFile({ ...paperData(r), noteFile: name });
    if (file && entries.includes(r) && r.file !== file) {
      r.file = file;
      knownFiles.add(file);
      saveReading();
      if (tab === 2 && !busy()) render();
    }
  } catch (e) {
    warn(e.message);
  }
}
async function enrich(r) {
  if (!r.key.startsWith("arxiv:")) return;
  const { title, author, category, url } = r,
    meta = await fetchArxivMetadata(url);
  if (!entries.includes(r) || r.url !== url) return;
  if (!meta) {
    if (tab === 2)
      el("#notice").textContent = "Link saved. arXiv metadata unavailable.";
    return;
  }
  if (meta.title && r.title === title) r.title = meta.title;
  if (meta.authors && author === r.author) r.author = meta.authors;
  if (meta.categories && category === r.category) r.category = meta.categories;
  if (meta.published) {
    r.published = meta.published;
    r.date = formatPaperDate(meta.published);
  }
  saveReading();
  if (tab === 2 && !busy()) render();
}
let ri = 0,
  rc = 0;
const fields = [
  "category",
  "readAt",
  "published",
  "title",
  "author",
  "url",
  "file",
];
function focusReading(i, c, scroll = true) {
  ri = Math.max(0, Math.min(entries.length - 1, i));
  rc = Math.max(0, Math.min(6, c));
  mark = entries[ri] ?? null;
  el(".rl-selected")?.classList.remove("rl-selected");
  const target = all(".readingRows .rl-entry-row")[ri]?.children[rc];
  if (target) {
    target.classList.add("rl-selected");
    if (scroll) target.scrollIntoView({ block: "nearest" });
  }
  return target;
}
function editReading(i, c, seed) {
  const item = entries[i],
    cell = focusReading(i, c);
  if (!item || !cell || c === 2) return;
  if (c === 6) return openMarkdown(i);
  if (c === 5 && item.url && seed === undefined)
    return window.open(item.url, "_blank", "noopener");
  const input = document.createElement("input"),
    key = fields[c];
  input.className = "rl-cell-input";
  input.value =
    seed ??
    (c === 1
      ? item.readAt
        ? iso(new Date(item.readAt))
        : "TO READ"
      : item[key]);
  cell.replaceChildren(input);
  input.focus();
  if (seed === undefined) input.select();
  let finished = false;
  function finish(commit) {
    if (finished) return;
    finished = true;
    const val = input.value.trim();
    if (!readingOrder.includes(item)) {
      if (!commit || !val) {
        entries.splice(entries.indexOf(item), 1);
        render();
        return;
      }
      readingOrder.unshift(item);
    }
    if (commit) {
      if (c === 1) {
        if (item.readAt && val === iso(new Date(item.readAt))) {
        } else if (!val || val.toUpperCase() === "TO READ") item.readAt = null;
        else if (dateOnly(val))
          item.readAt = Date.parse(dateOnly(val) + "T12:00");
        else warn("Invalid date");
        sortReading();
      } else if (c === 5) {
        const parsed = parseLink(val);
        if (parsed && entries.some((a) => a !== item && a.key === parsed.key))
          warn("Already in your log");
        else if (parsed) {
          item.url = parsed.url;
          item.key = parsed.key;
          item.source = parsed.source;
          enrich(item);
        } else warn("Invalid link");
      } else item[key] = val;
      saveReading();
    }
    render();
    focusReading(entries.indexOf(item), c);
  }
  input.onblur = () => finish(true);
  input.onkeydown = (e) => {
    e.stopPropagation();
    if (["Escape", "Enter", "Tab"].includes(e.key)) {
      e.preventDefault();
      finish(e.key !== "Escape");
      if (e.key === "Tab" || e.key === "Enter")
        focusReading(ri, rc + (e.shiftKey ? -1 : 1));
    }
  };
}
function wireReading() {
  el("#capture").onkeydown = (e) => {
    if (e.key === "Escape") {
      e.target.value = "";
      e.target.blur();
    }
  };
  el(".capture").onsubmit = (e) => {
    e.preventDefault();
    capture(el("#capture").value);
  };
  all(".readingRows .rl-entry-row").forEach((row, i) => {
    row.onpointerdown = (e) => beginDrag(e, i);
    row.onkeydown = (e) => {
      if (e.altKey) keyMove(e, i);
    };
    row.onfocus = () => focusReading(i, rc, false);
    row.onclick = (e) => {
      if (!row.isConnected || e.target.closest("input")) return;
      const c = Array.from(row.children).indexOf(e.target.closest(".rl-cell"));
      if (c >= 0 || mark !== entries[i]) focusReading(i, c < 0 ? 3 : c);
    };
    row.ondblclick = (e) => {
      if (e.target.closest("a,button,input")) return;
      const c = Array.from(row.children).indexOf(e.target.closest(".rl-cell"));
      editReading(i, c < 0 ? rc : c);
    };
  });
}
function readingKey(e) {
  const k = e.key;
  if (e.ctrlKey && k === "p") {
    e.preventDefault();
    el("#capture").focus();
    return;
  }
  if (e.ctrlKey && k === "c" && entries[ri] && !String(getSelection())) {
    e.preventDefault();
    const r = entries[ri];
    const val =
      rc === 6 ? filename(r) : rc === 1 ? paperData(r).Date : r[fields[rc]];
    navigator.clipboard
      .writeText(String(val || ""))
      .catch(() => warn("Copy failed"));
    return;
  }
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (k === "n") {
    e.preventDefault();
    let r = loadPaper({ Title: "", Date: "TO READ" });
    r.uid = crypto.randomUUID();
    entries.unshift(r);
    render();
    editReading(0, 3);
    return;
  }
  if (!entries[ri]) return;
  if (k === "Delete") {
    const index = readingOrder.indexOf(mark);
    if (e.repeat || index < 0 || mark !== entries[ri]) return;
    e.preventDefault();
    readingOrder.splice(index, 1);
    entries.splice(ri, 1);
    mark = null;
    notice = "";
    saveReading();
    render();
    focusReading(ri, rc);
    return;
  }
  if (k === "Enter" && !e.target.closest("button,a")) {
    e.preventDefault();
    editReading(ri, rc);
    return;
  }
  if (k.startsWith("Arrow") || k === "Tab") {
    e.preventDefault();
    focusReading(
      ri + (k === "ArrowDown" ? 1 : k === "ArrowUp" ? -1 : 0),
      rc +
        (k === "ArrowLeft"
          ? -1
          : k === "ArrowRight"
            ? 1
            : k === "Tab"
              ? e.shiftKey
                ? -1
                : 1
              : 0),
    );
    return;
  }
  if (k.length === 1 && rc !== 6) {
    e.preventDefault();
    editReading(ri, rc, k);
  }
}

// Keep the extension's original field names and any custom fields on existing records.
const storage = chrome.storage.local;
const taskKeys = ["assignments", "completed"],
  paperKeys = ["researchPapers"],
  eventKeys = ["dashboardEvents"],
  modelKeys = [
    ...taskKeys,
    ...paperKeys,
    ...eventKeys,
    "trackerGoals",
    "goalPreferences",
  ];
const snapshot = {};
function stable(obj) {
  return JSON.stringify(obj, (k, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((key) => [key, v[key]]),
        )
      : v,
  );
}
let initialized = false,
  writing = Promise.resolve();
function dateOnly(v) {
  if (!v) return "";
  const direct = String(v).match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  const d = direct
    ? new Date(+direct[1], +direct[2] - 1, +direct[3], 12)
    : new Date(v);
  if (direct && (d.getMonth() + 1 !== +direct[2] || d.getDate() !== +direct[3]))
    return "";
  return Number.isNaN(+d) ? "" : iso(d);
}
function loadTask(r) {
  return {
    original: r,
    uid: r.trackerId,
    id: seq++,
    c: String(r.Class ?? ""),
    t: String(r.Assignment ?? ""),
    d: dateOnly(r.Date),
    s: Math.max(0, states.indexOf(r.Status)),
    prev: r.previousStatus ?? 0,
    beforeQuiz: r.beforeQuiz,
    when: dateOnly(r.completedOn) || dateOnly(r.completedAt),
    completedAt: r.completedAt,
  };
}
function taskData(t) {
  const o = t.original || {};
  // Patch only edited fields. Legacy dates and any unrecognized fields stay intact.
  const data = { ...o };
  if (t.uid) data.trackerId = t.uid;
  if (t.d !== dateOnly(o.Date)) data.Date = t.d.replaceAll("-", "/");
  if (t.c !== String(o.Class ?? "") || !t.original) data.Class = t.c;
  if (t.t !== String(o.Assignment ?? "") || !t.original) data.Assignment = t.t;
  if (!t.original || t.s !== Math.max(0, states.indexOf(o.Status)))
    data.Status = states[t.s];
  if (t.prev !== (o.previousStatus ?? 0)) data.previousStatus = t.prev;
  if (t.beforeQuiz !== o.beforeQuiz) data.beforeQuiz = t.beforeQuiz;
  if (t.completedAt !== o.completedAt) {
    data.completedAt = t.completedAt;
    data.completedOn = t.when;
  }
  return data;
}
function loadPaper(p) {
  const meta = parseLink(String(p.Link || ""));
  const readAt =
    p.Date && p.Date !== "TO READ"
      ? p.readAt || Date.parse(dateOnly(p.Date) + "T12:00") || null
      : null;
  return {
    original: p,
    uid: p.trackerId,
    title: p.Title || "",
    category: p.Categories || "",
    author: p.Authors || "",
    date: p.Published ? formatPaperDate(p.Published) : "—",
    published: p.Published || "",
    url: meta?.url || "",
    key: meta?.key || "",
    source: meta?.source || "",
    readAt,
    file: p.noteFile || "",
  };
}
function paperData(r) {
  const o = r.original || {};
  const data = { ...o };
  if (r.uid) data.trackerId = r.uid;
  const initial = loadPaper(o);
  for (const [key, field] of Object.entries({
    Title: "title",
    Categories: "category",
    Authors: "author",
    Published: "published",
    Link: "url",
    noteFile: "file",
  })) {
    const val = r[field] ?? "";
    if (!r.original || initial[field] !== val) data[key] = val;
  }
  if (!r.original || (r.readAt ?? null) !== initial.readAt) {
    data.Date = r.readAt
      ? iso(new Date(r.readAt)).replaceAll("-", "/")
      : "TO READ";
    data.readAt = r.readAt || null;
  }
  return data;
}
function sortReading() {
  entries.splice(
    0,
    entries.length,
    ...readingOrder
      .slice()
      .sort((a, b) => (b.readAt || Infinity) - (a.readAt || Infinity)),
  );
}
function applyData(data) {
  seq = 0;
  tasks = [...(data.assignments || []), ...(data.completed || [])].map(
    loadTask,
  );
  schedule = data.dashboardEvents || [];
  projectOrder = data.classOrder || [];
  projectColors = data.classColors || {};
  knownFiles = new Set(data.knownFiles || []);
  readingOrder.splice(
    0,
    readingOrder.length,
    ...(data.researchPapers || []).map(loadPaper),
  );
  sortReading();
  Goals.load(data);
  for (const k of modelKeys) snapshot[k] = stable(data[k] || []);
  undo = [];
  cur = -1;
  initialized = true;
  render();
}
function warn(message) {
  const m = el("#message");
  clearTimeout(timer);
  m.hidden = false;
  m.textContent = message;
}
function persist(values) {
  const keys = Object.keys(values),
    next = structuredClone(values);
  writing = writing
    .then(() =>
      navigator.locks.request("tracker-storage", async () => {
        const live = await storage.get(keys);
        if (keys.some((k) => stable(live[k] || []) !== snapshot[k])) {
          warn(
            "Another tab changed this list. Your edit was not saved. Please retry.",
          );
          refreshPending = true;
          return;
        }
        await storage.set(next);
        for (const k of keys) snapshot[k] = stable(next[k]);
      }),
    )
    .catch((e) => warn("Unable to save · " + e.message))
    .finally(() => {
      if (refreshPending) refresh();
    });
}
function taskValues() {
  const values = { assignments: [], completed: [] };
  for (const t of tasks)
    values[t.s === 2 ? "completed" : "assignments"].push(taskData(t));
  return values;
}
function saveTasks() {
  persist(taskValues());
}
function saveReading() {
  persist({ researchPapers: readingOrder.map(paperData) });
}
function busy() {
  return (
    drag ||
    el(".cell-input,.rl-cell-input") ||
    document.activeElement?.isContentEditable ||
    el("dialog").open ||
    el("#capture")?.value
  );
}
let refreshPending = false;
function refresh() {
  if (!initialized || document.hidden || busy()) {
    refreshPending = true;
    return;
  }
  refreshPending = false;
  const pending = writing;
  pending.then(async () => {
    const data = await storage.get([
      ...modelKeys,
      "classColors",
      "classOrder",
      "knownFiles",
    ]);
    if (pending !== writing) {
      writing.then(refresh);
      return;
    }
    if (busy()) {
      refreshPending = true;
      return;
    }
    knownFiles = new Set(data.knownFiles || []);
    if (
      Object.keys(snapshot).some((k) => snapshot[k] !== stable(data[k] || []))
    )
      applyData(data);
    if (iso(base) !== iso(new Date())) {
      base.setTime(Date.now());
      base.setHours(12, 0, 0, 0);
      render();
    }
  });
}
window.addEventListener("focus", refresh);
for (const type of [
  "close",
  "focusout",
  "pointerup",
  "pointercancel",
  "keydown",
]) {
  document.addEventListener(
    type,
    () => {
      if (refreshPending) queueMicrotask(refresh);
    },
    true,
  );
}
document.addEventListener("visibilitychange", refresh);
chrome.storage.onChanged.addListener((changes, area) => {
  if (
    area === "local" &&
    Object.keys(changes).some((k) => k in snapshot || k === "knownFiles")
  )
    refresh();
});
storage
  .get([
    ...modelKeys,
    "classColors",
    "classOrder",
    "knownFiles",
    "currentScreen",
  ])
  .then((data) => {
    tab = ["assignment-tracker", "levels", "research-logs"].indexOf(
      data.currentScreen,
    );
    if (tab < 0) tab = 0;
    applyData(data);
  })
  .catch((err) => warn("Could not load tracker · " + err.message));
