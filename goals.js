"use strict";

// Keep only references here. Dashboard tasks and reading entries own their content.
const Goals = (() => {
  let goals = [],
    prefs = {},
    selected = null,
    filter = "Active";
  let showHistory = false,
    showDone = false,
    revealGoal = false;
  const id = () => crypto.randomUUID();
  const threshold = () => prefs.days || 14;
  const active = () => goals.find((g) => g.id === selected);
  const reached = (g) =>
    !!g.completedAt ||
    (!g.reopened && g.steps.length > 0 && g.steps.every((s) => s.completedAt));
  const tone = (g) => palette[g.color % palette.length] || palette[0];
  const projectName = (g) => g.topic || "N/A";
  const format = (value) => {
    const d = dateOnly(value);
    if (!d) return "—";
    return d.slice(0, 4) === offset(0).slice(0, 4)
      ? label(d)
      : new Date(d + "T12:00").toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
  };
  function summarize() {
    const assignments = new Map(
      tasks.filter((t) => t.uid).map((t) => [t.uid, t]),
    );
    const papers = new Map(entries.filter((r) => r.uid).map((r) => [r.uid, r]));
    return goals.map((g) => {
      const linked = g.taskIds.map((k) => assignments.get(k)).filter(Boolean);
      const reading = g.readingIds.map((k) => papers.get(k)).filter(Boolean);
      const open = linked.filter((t) => t.s !== 2),
        done = linked.filter((t) => t.s === 2);
      const dates = [
        ...done.map((t) => t.when),
        ...reading.map((r) => r.readAt && dateOnly(r.readAt)),
        ...g.steps.map((s) => dateOnly(s.completedAt)),
        dateOnly(g.completedAt),
      ]
        .filter((d) => d && d <= offset(0))
        .sort();
      const last = dates.at(-1);
      const complete = reached(g);
      const current = !g.archived && !complete;
      // The creation date starts the grace period but is never a contribution.
      const stale = (last || dateOnly(g.createdAt)) <= offset(-threshold());
      return {
        g,
        open,
        done,
        reading,
        dates,
        last,
        complete,
        current,
        review: current && (!open.length || stale),
        stale,
        n: g.steps.filter((s) => s.completedAt).length,
        total: g.steps.length,
      };
    });
  }
  function matchesFilter(m, mode) {
    return {
      Active: m.current,
      "Needs attention": m.review,
      Reached: m.complete && !m.g.archived,
      Archived: m.g.archived,
    }[mode];
  }
  function choose(g) {
    selected = g.id;
    filter = g.archived ? "Archived" : reached(g) ? "Reached" : "Active";
    revealGoal = true;
  }
  function action(kind, text, cls = "", index = "", title = "") {
    return (
      '<button type="button" class="' +
      cls +
      '" data-goal="' +
      kind +
      '" data-index="' +
      index +
      '"' +
      (title
        ? ' title="' + esc(title) + '" aria-label="' + esc(title) + '"'
        : "") +
      ">" +
      text +
      "</button>"
    );
  }
  function panel() {
    return (
      "<section><h3>Goals" +
      action("swap", "Project progress ⇄", "swap") +
      '</h3><div class="gcompact">' +
      (summarize()
        .filter((m) => m.current)
        .map((m) => {
          const { g } = m;
          return (
            '<button class="gmini" data-goal="open" data-index="' +
            goals.indexOf(g) +
            '" style="--ink:' +
            tone(g) +
            '" title="' +
            esc(g.name) +
            '"><i></i><b>' +
            esc(g.name) +
            "</b><span>" +
            esc(m.open[0]?.t || "Choose next task") +
            "</span><small>" +
            m.n +
            " / " +
            m.total +
            "</small></button>"
          );
        })
        .join("") || action("new", "＋ New goal", "gempty")) +
      "</div></section>"
    );
  }
  function recent(m) {
    const age = m.last
      ? Math.round((base - new Date(m.last + "T12:00")) / day)
      : null;
    const text =
      age === null
        ? "No activity"
        : age === 0
          ? "Today"
          : age === 1
            ? "Yesterday"
            : age + "d ago";
    const status = m.review && !m.open.length ? "No next task" : text;
    return (
      '<span class="grecent" title="' +
      esc(m.last || "No recorded activity") +
      '"><span class="' +
      (m.review ? "gwarn" : m.complete ? "gok" : "") +
      '">' +
      status +
      "</span></span>"
    );
  }
  function goalRow(m) {
    const { g } = m,
      next = m.complete ? "—" : m.open[0]?.t || "Choose a task";
    return (
      '<button class="grow" data-goal="select" data-index="' +
      goals.indexOf(g) +
      '" aria-pressed="' +
      (selected === g.id) +
      '" style="--ink:' +
      tone(g) +
      '">' +
      '<span class="gtitle" title="' +
      esc(g.name) +
      '"><i></i><strong>' +
      esc(g.name) +
      "</strong></span>" +
      '<span class="gbar"><i><b style="width:' +
      (100 * m.n) / (m.total || 1) +
      '%"></b></i><small>' +
      m.n +
      " / " +
      m.total +
      "</small></span>" +
      '<span title="' +
      esc(next) +
      '">' +
      esc(next) +
      '</span><span class="gdate">' +
      format(g.target) +
      "</span>" +
      recent(m) +
      "</button>"
    );
  }
  function view() {
    if (showHistory)
      return (
        '<div class="gswitch">' +
        action("goals", "Goals") +
        action("history", "Activity", "current") +
        "</div>" +
        activity()
      );
    const data = summarize();
    if (filter === "Archived" && !goals.some((g) => g.archived))
      filter = "Active";
    const modes = ["Active", "Needs attention", "Reached"];
    if (goals.some((g) => g.archived)) modes.push("Archived");
    const rows = data.filter((m) => matchesFilter(m, filter));
    const chosen = rows.find((m) => m.g.id === selected) || rows[0];
    if (selected !== chosen?.g.id) showDone = false;
    selected = chosen?.g.id ?? null;
    return (
      '<div class="goalview"><div class="gtoolbar"><div class="gline">' +
      modes
        .map((mode, i) =>
          action(
            "filter",
            mode + " " + data.filter((m) => matchesFilter(m, mode)).length,
            filter === mode ? "current" : "",
            i,
          ),
        )
        .join("") +
      '</div><div class="gline">' +
      action("history", "Activity ↗") +
      action("new", "＋ New goal", "primary") +
      "</div></div>" +
      '<div class="gtable"><div class="grow glabels"><span>Goal</span><span>Milestones</span><span>Next task</span><span>Target</span><span>Last activity</span></div>' +
      (rows.map(goalRow).join("") ||
        '<div class="empty">' +
          (goals.length
            ? "No goals in this view."
            : "Create a goal to get started.") +
          "</div>") +
      "</div>" +
      (chosen ? details(chosen) : "") +
      "</div>"
    );
  }
  function details(m) {
    const { g } = m;
    const steps = g.steps
      .map(
        (step, i) =>
          '<div class="gstep"><label><input type="checkbox" data-goal="step" data-index="' +
          i +
          '" ' +
          (step.completedAt ? "checked" : "") +
          "><span>" +
          esc(step.name) +
          "</span></label>" +
          "<small>" +
          (step.completedAt ? format(step.completedAt) : "") +
          '</small><div class="gmove">' +
          (i ? action("up", "↑", "", i, "Move up") : "") +
          (i < g.steps.length - 1
            ? action("down", "↓", "", i, "Move down")
            : "") +
          action("editStep", "✎", "", i, "Edit milestone") +
          "</div></div>",
      )
      .join("");
    const taskRow = (t) => {
      const index = g.taskIds.indexOf(t.uid);
      return (
        '<div class="glink"><input type="checkbox" data-goal="task" data-index="' +
        index +
        '" aria-label="Toggle task completion" ' +
        (t.s === 2 ? "checked" : "") +
        "><span>" +
        esc(t.t) +
        "</span>" +
        (t.s !== 2 && t !== m.open[0]
          ? action("first", "↑", "gclose", index, "Make next task")
          : "") +
        "<small>" +
        format(t.s === 2 ? t.when : t.d) +
        "</small>" +
        action("unlink", "×", "gclose", index, "Unlink task") +
        "</div>"
      );
    };
    const strips = Array.from({ length: 28 }, (_, j) => {
      const d = offset(j - 27),
        count = m.dates.filter((x) => x === d).length;
      return (
        '<i title="' +
        d +
        " · " +
        count +
        ' completed" ' +
        (count
          ? 'class="used" style="opacity:' +
            Math.min(1, 0.4 + count * 0.2) +
            '"'
          : "") +
        "></i>"
      );
    }).join("");
    return (
      '<div class="gdetails" style="--ink:' +
      tone(g) +
      '"><section><div class="ghead"><h3>Milestones</h3><small title="' +
      esc(projectName(g)) +
      '">' +
      esc(projectName(g)) +
      "</small>" +
      action("edit", "Edit goal") +
      "</div>" +
      '<div class="gsteps">' +
      steps +
      '</div><div class="gact">' +
      action("newStep", "＋ Milestone") +
      action("complete", m.complete ? "Reopen goal" : "Mark reached") +
      "</div></section>" +
      '<section><div class="ghead"><h3>Linked tasks</h3>' +
      action("newTask", "＋ New task") +
      "</div>" +
      (m.open.map(taskRow).join("") ||
        '<div class="gempty">No open tasks</div>') +
      '<div class="gact">' +
      action("linkTask", "＋ Link task") +
      action("linkReading", "＋ Link reading") +
      (m.done.length
        ? action("done", m.done.length + " completed " + (showDone ? "▴" : "▾"))
        : "") +
      "</div>" +
      (showDone ? m.done.map(taskRow).join("") : "") +
      m.reading
        .map((r) => {
          const j = g.readingIds.indexOf(r.uid);
          return (
            '<div class="glink"><small>Reading</small>' +
            action("reading", esc(r.title || r.url) + " ↗", "garticle", j) +
            action("unreadLink", "×", "gclose", j, "Unlink reading") +
            "</div>"
          );
        })
        .join("") +
      '</section></div><div class="gfoot" style="--ink:' +
      tone(g) +
      '"><span>Last 28 days <span class="gstrip">' +
      strips +
      "</span></span>" +
      "<span>" +
      (m.last ? "Last activity " + format(m.last) : "No activity") +
      "</span>" +
      action("settings", "Review after " + threshold() + " days") +
      "</div>"
    );
  }
  function commit(g, other = {}) {
    if (
      g &&
      (!matchesFilter(
        summarize().find((m) => m.g === g),
        filter,
      ) ||
        selected !== g.id)
    )
      choose(g);
    persist({ ...other, trackerGoals: goals });
    render();
  }
  function dialog(title, fields, submit, extra = "", button = "Save") {
    const box = el("dialog");
    box.innerHTML =
      '<form class="gform"><h2>' +
      esc(title) +
      "</h2>" +
      fields +
      '<footer><button type="button" class="gcancel">Cancel</button><button class="primary">' +
      button +
      "</button></footer>" +
      extra +
      "</form>";
    const form = box.querySelector("form");
    form.querySelector(".gcancel").onclick = () => box.close();
    form.onsubmit = (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      for (const field of form.querySelectorAll("input[type=text]")) {
        values[field.name] = field.value.trim();
        if (field.required && !values[field.name]) {
          field.focus();
          return;
        }
      }
      box.close();
      submit(values);
    };
    box.showModal();
  }
  const field = (name, label, value = "", type = "text", required = true) =>
    "<label>" +
    label +
    '<input name="' +
    name +
    '" type="' +
    type +
    '" ' +
    (required ? "required" : "") +
    ' value="' +
    esc(value) +
    '"></label>';
  function goalForm(g) {
    dialog(
      g ? "Edit goal" : "New goal",
      field("name", "Goal", g?.name) +
        field("topic", "Topic", g?.topic) +
        field("target", "Target date · optional", g?.target, "date", false) +
        (g
          ? ""
          : '<label>Milestones · one per line<textarea name="steps"></textarea></label>'),
      (v) => {
        if (!g) {
          g = {
            id: id(),
            createdAt: new Date().toISOString(),
            color: goals.length % palette.length,
            steps: v.steps
              .split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean)
              .map((name) => ({ id: id(), name })),
            taskIds: [],
            readingIds: [],
          };
          goals.push(g);
          showDone = false;
        }
        Object.assign(g, { name: v.name, topic: v.topic, target: v.target });
        choose(g);
        commit(g);
      },
      g
        ? '<div class="gmanage">' +
            action("archive", g.archived ? "Restore" : "Archive") +
            action("delete", "Delete goal", "danger") +
            "</div>"
        : "",
    );
  }
  function stepForm(g, i) {
    const step = g.steps[i];
    dialog(
      step ? "Edit milestone" : "New milestone",
      field("name", "Milestone", step?.name) +
        field(
          "date",
          "Completed on · optional",
          dateOnly(step?.completedAt),
          "date",
          false,
        ),
      (v) => {
        const item = step || { id: id() };
        item.name = v.name;
        if (v.date !== dateOnly(item.completedAt)) {
          item.completedAt = v.date
            ? new Date(v.date + "T12:00").toISOString()
            : null;
          g.reopened = false;
          if (!v.date) g.completedAt = null;
        }
        if (!step) g.steps.push(item);
        commit(g);
      },
      step ? action("removeStep", "Remove milestone", "danger", i) : "",
    );
    el('dialog input[type="date"]').max = iso(new Date());
  }
  function newTask(g) {
    dialog(
      "New task",
      field("name", "Next action") +
        field("due", "Due", offset(0), "date") +
        "<p>Topic · " +
        esc(projectName(g)) +
        "</p>",
      (v) => {
        const t = {
          uid: id(),
          id: seq++,
          c: projectName(g),
          t: v.name,
          d: v.due,
          s: 0,
          prev: 0,
        };
        save();
        tasks.push(t);
        g.taskIds.unshift(t.uid);
        // One write for both sides. Undoing the task leaves no visible link.
        commit(g, taskValues());
      },
      "",
      "Add task",
    );
  }
  function link(g, reading) {
    const ids = reading ? g.readingIds : g.taskIds;
    const options = (reading ? entries : tasks).filter(
      (item) => !item.uid || !ids.includes(item.uid),
    );
    if (!reading)
      options.sort(
        (a, b) => (a.s === 2) - (b.s === 2) || a.d.localeCompare(b.d),
      );
    const labels = options.map((item) =>
      reading
        ? (item.title || item.url) + " · " + item.source
        : (item.s === 2 ? "✓ " : "") +
          item.t +
          " · " +
          item.c +
          " · " +
          format(item.d),
    );
    dialog(
      reading ? "Link reading" : "Link existing task",
      '<input type="search" placeholder="Search" aria-label="Search"><select size="7" required name="choice" aria-label="Choose an entry"></select>',
      (v) => {
        if (!v.choice) return;
        const item = options[Number(v.choice)];
        if (!item) return;
        const needsId = !item.uid;
        item.uid ??= id();
        ids.unshift(item.uid);
        // Lazy, additive migration: preserve every legacy field, including dates
        // and the original assignment/completed split, until edited normally.
        const other = {};
        if (needsId) {
          const keys = reading ? paperKeys : taskKeys;
          for (const key of keys) {
            const records = JSON.parse(snapshot[key]);
            const index = reading
              ? readingOrder.indexOf(item)
              : tasks.indexOf(item) -
                (key === "completed"
                  ? JSON.parse(snapshot.assignments).length
                  : 0);
            if (
              index >= 0 &&
              index < records.length &&
              stable(records[index]) === stable(item.original)
            ) {
              records[index].trackerId = item.uid;
              other[key] = records;
              break;
            }
          }
          if (!Object.keys(other).length)
            Object.assign(
              other,
              reading
                ? { researchPapers: readingOrder.map(paperData) }
                : taskValues(),
            );
        }
        commit(g, other);
      },
      "",
      "Link",
    );
    const input = el("dialog input[type=search]"),
      list = el("dialog select");
    input.oninput = () => {
      list.replaceChildren();
      labels.forEach((text, i) => {
        if (text.toLowerCase().includes(input.value.trim().toLowerCase()))
          list.add(new Option(text, String(i)));
      });
      if (list.length) list.selectedIndex = 0;
      else list.add(new Option("Nothing available", ""));
    };
    input.oninput();
  }
  function setPrefs(patch) {
    prefs = { ...prefs, ...patch };
    persist({ goalPreferences: prefs });
    render();
  }
  function handle(kind, i) {
    const g = active();
    switch (kind) {
      case "swap":
        setPrefs({ compact: !prefs.compact });
        return;
      case "history":
      case "goals":
        showHistory = kind === "history";
        pageIndex = 0;
        chosen = "";
        render();
        return;
      case "new":
        goalForm();
        return;
      case "open":
        choose(goals[i]);
        showDone = false;
        go(1);
        return;
      case "filter":
        filter = ["Active", "Needs attention", "Reached", "Archived"][i];
        render();
        return;
      case "select":
        selected = goals[i].id;
        showDone = false;
        render();
        return;
      case "settings":
        dialog(
          "Needs attention",
          '<label>Days without activity<input type="number" min="1" max="365" required name="days" value="' +
            threshold() +
            '"></label><p>Goals without an open task always appear here.</p>',
          (v) => setPrefs({ days: Number(v.days) }),
        );
        return;
    }
    if (!g) return;
    const step = g.steps[i];
    switch (kind) {
      case "edit":
        goalForm(g);
        return;
      case "archive":
        el("dialog").close();
        g.archived = !g.archived;
        choose(g);
        break;
      case "delete":
        el("dialog").close();
        dialog(
          "Delete goal?",
          "<p>" +
            esc(g.name) +
            " and its milestones will be deleted. Linked tasks and readings will stay.</p>",
          () => {
            goals = goals.filter((x) => x !== g);
            commit(null);
          },
          "",
          "Delete",
        );
        return;
      case "complete":
        if (reached(g)) {
          g.completedAt = null;
          g.reopened = true;
        } else {
          g.completedAt = new Date().toISOString();
          g.reopened = false;
        }
        break;
      case "step":
        step.completedAt = step.completedAt ? null : new Date().toISOString();
        g.reopened = false;
        if (!step.completedAt) g.completedAt = null;
        break;
      case "newStep":
        stepForm(g, -1);
        return;
      case "editStep":
        stepForm(g, i);
        return;
      case "removeStep":
        el("dialog").close();
        g.steps.splice(i, 1);
        break;
      case "up":
      case "down":
        g.steps.splice(
          i + (kind === "up" ? -1 : 1),
          0,
          g.steps.splice(i, 1)[0],
        );
        break;
      case "newTask":
        newTask(g);
        return;
      case "linkTask":
        link(g, false);
        return;
      case "linkReading":
        link(g, true);
        return;
      case "unlink":
        g.taskIds.splice(i, 1);
        break;
      case "unreadLink":
        g.readingIds.splice(i, 1);
        break;
      case "first":
        g.taskIds.unshift(g.taskIds.splice(i, 1)[0]);
        break;
      case "done":
        showDone = !showDone;
        render();
        return;
      case "task": {
        const item = tasks.find((t) => t.uid === g.taskIds[i]);
        if (item) toggle(item.id);
        return;
      }
      case "reading": {
        mark = entries.find((r) => r.uid === g.readingIds[i]);
        if (mark) {
          ri = entries.indexOf(mark);
          rc = 3;
          go(2);
          focusReading(ri, 3);
        }
        return;
      }
      default:
        return;
    }
    commit(g);
  }
  document.addEventListener("click", (e) => {
    const target = e.target.closest("[data-goal]");
    if (target) handle(target.dataset.goal, Number(target.dataset.index));
  });
  function key(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return false;
    if (e.key === "n") {
      e.preventDefault();
      goalForm();
      return true;
    }
    const list = el(".gtable");
    if (e.key === "PageDown" || e.key === "PageUp") {
      e.preventDefault();
      list.scrollTop += (e.key === "PageDown" ? 1 : -1) * list.clientHeight;
      return true;
    }
    if (!["ArrowUp", "ArrowDown"].includes(e.key)) return false;
    e.preventDefault();
    const rows = all(".grow[data-goal]");
    const row =
      rows[
        rows.findIndex((r) => r.getAttribute("aria-pressed") === "true") +
          (e.key === "ArrowUp" ? -1 : 1)
      ];
    if (row) {
      revealGoal = true;
      row.click();
    }
    return true;
  }
  function capture() {
    const table = el(".gtable");
    const top = table?.scrollTop || 0;
    const old = table?.querySelector('[aria-pressed="true"]')?.dataset.index;
    const positions = all(".gdetails section").map((s) => s.scrollTop);
    return () => {
      const next = el(".gtable");
      if (!next) return;
      next.scrollTop = top;
      const row = next.querySelector('[aria-pressed="true"]');
      if (row && old === row.dataset.index)
        all(".gdetails section").forEach(
          (s, i) => (s.scrollTop = positions[i] || 0),
        );
      if (row && (revealGoal || !table)) {
        const rect = row.getBoundingClientRect(),
          frame = next.getBoundingClientRect();
        if (rect.top < frame.top + 34 || rect.bottom > frame.bottom)
          next.scrollTop += rect.top - frame.top - 34;
      }
      revealGoal = false;
    };
  }
  return {
    view,
    panel,
    key,
    capture,
    load(data) {
      goals = data.trackerGoals || [];
      prefs = data.goalPreferences || {};
    },
    get history() {
      return showHistory;
    },
    set history(value) {
      showHistory = value;
    },
    get compact() {
      return !!prefs.compact;
    },
  };
})();
