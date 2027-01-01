// Google Calendar's private iCal URLs are read-only credentials. Keep them in
// local extension storage, never in rendered HTML, logs, or synced settings.
window.trackerCalendar = (() => {
  const origins = ["https://calendar.google.com/*"];
  const ttl = 5 * 60 * 1000;
  const local = chrome.storage.local;
  const session = chrome.storage.session;
  const locked = (fn) => navigator.locks.request("tracker-calendar", fn);
  let feeds = [],
    cache = {},
    count = 4,
    running = false;

  function address(raw) {
    const url = new URL(raw.trim());
    if (
      url.origin !== "https://calendar.google.com" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !/^\/calendar\/ical\/[^/]+\/(?:private-[\w-]+|public)\/basic\.ics$/.test(
        url.pathname,
      )
    )
      throw Error("Invalid address");
    return url.href;
  }

  async function loadFeed(url) {
    const response = await fetch(address(url), {
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw Error("Calendar unavailable");
    const body = await response.text();
    return new Promise((resolve, reject) => {
      const worker = new Worker(chrome.runtime.getURL("calendar-worker.js"), {
        type: "module",
      });
      const timeout = setTimeout(() => finish(null), 15000);
      function finish(result) {
        clearTimeout(timeout);
        worker.terminate();
        if (result) resolve({ ...result, checked: Date.now() });
        else reject(Error("Calendar unreadable"));
      }
      worker.onmessage = (e) => finish(e.data);
      worker.onerror = () => finish(null);
      worker.postMessage(body);
    });
  }

  async function readState() {
    const { scheduleCalendars = [], scheduleCount = 4 } = await local.get([
      "scheduleCalendars",
      "scheduleCount",
    ]);
    const { scheduleCache = {} } = await session.get("scheduleCache");
    return {
      feeds: scheduleCalendars,
      cache: scheduleCache,
      count: scheduleCount,
    };
  }

  async function update() {
    ({ feeds, cache, count } = await readState());
    mount();
  }

  async function refresh(force = false) {
    if (document.hidden || running || !feeds.length) return;
    running = true;
    try {
      await locked(async () => {
        const state = await readState();
        const pending = state.feeds.filter(
          (f) => force || Date.now() - (state.cache[f.id]?.checked || 0) >= ttl,
        );
        if (!pending.length) return;
        const allowed = await chrome.permissions.contains({ origins });
        await Promise.all(
          pending.map(async (f) => {
            try {
              if (!allowed) throw Error("Permission required");
              state.cache[f.id] = await loadFeed(f.url);
            } catch {
              state.cache[f.id] = {
                ...state.cache[f.id],
                failed: true,
                checked: Date.now(),
              };
            }
          }),
        );
        await session.set({ scheduleCache: state.cache });
      });
      await update();
    } finally {
      running = false;
    }
  }

  function nextEvents(now) {
    const unique = new Map();
    for (const [index, feed] of feeds.entries()) {
      for (const item of cache[feed.id]?.events || []) {
        if (item.expires > now && !unique.has(item.key))
          unique.set(item.key, { ...item, index });
      }
    }
    return [...unique.values()].sort((a, b) => a.time - b.time).slice(0, count);
  }

  function mount() {
    const root = document.getElementById("schedule");
    if (!root) return;
    const button = root.querySelector("#calendar-settings");
    const list = root.querySelector(".calendar-events");
    const connected = feeds.length > 0;
    const failed = feeds.some((f) => cache[f.id]?.failed);
    button.onclick = settings;
    button.textContent = connected
      ? failed
        ? "⚠ Calendar"
        : "Calendar"
      : "Connect";
    button.title = failed
      ? "Refresh failed. Showing saved events where available."
      : "Google Calendar settings";
    root.querySelector(".local-events").hidden = connected;
    root.querySelector('[data-click="eventInfo:-1"]').hidden = connected;
    list.hidden = !connected;
    if (!connected) {
      list.replaceChildren();
      return;
    }
    const now = new Date();
    const rows = nextEvents(+now);
    const fragment = document.createDocumentFragment();
    for (const item of rows) {
      const date = new Date(item.time);
      const row = document.createElement("a");
      row.className = "event";
      row.style.setProperty(
        "--accent",
        ["#9781d5", "#62a9da", "#69b78b", "#e59d64", "#d780a0"][item.index % 5],
      );
      row.href =
        "https://calendar.google.com/calendar/r/day/" +
        [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("/");
      row.target = "_blank";
      row.rel = "noopener noreferrer";
      row.title = item.title + " · " + date.toLocaleDateString();
      const time = document.createElement("time"),
        title = document.createElement("strong"),
        day = document.createElement("small");
      time.textContent = item.allDay
        ? "All day"
        : date.toLocaleTimeString("en-GB", {
            hour: "2-digit",
            minute: "2-digit",
          });
      title.textContent = item.title;
      day.textContent =
        date.toDateString() === now.toDateString()
          ? "Today"
          : date.toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year:
                date.getFullYear() !== now.getFullYear()
                  ? "numeric"
                  : undefined,
            });
      row.append(time, title, day);
      fragment.append(row);
    }
    if (!rows.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = failed
        ? "Calendar unavailable"
        : feeds.some((f) => !cache[f.id])
          ? "Loading calendar…"
          : "No upcoming events";
      fragment.append(empty);
    }
    list.replaceChildren(fragment);
  }

  function settings() {
    const dialog = document.querySelector("dialog");
    dialog.innerHTML =
      '<form class="calendar-settings" autocomplete="off"><h2>Google Calendar</h2>' +
      "<p>Read-only · Calendar links stay in this Chrome profile.</p><ul></ul>" +
      "<label>Show the next <select></select> events</label>" +
      '<p>In <a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noreferrer">Google Calendar settings</a>, choose a calendar, then <b>Integrate calendar</b>. Copy the <b>Secret address in iCal format</b>. Keep it private.</p>' +
      '<label>Calendar link<input type="password" required autocomplete="off" placeholder="Paste the iCal address here"></label>' +
      '<button type="submit">Connect</button> <button type="button" id="retry">Refresh</button> <button type="button" id="close-calendar">Done</button><p role="status"></p></form>';
    const form = dialog.querySelector("form"),
      field = form.querySelector("input"),
      status = form.querySelector("[role=status]");
    const select = form.querySelector("select");
    for (let n = 1; n <= 20; n++)
      select.add(new Option(String(n), String(n), false, n === count));
    select.onchange = () => local.set({ scheduleCount: Number(select.value) });
    function showFeeds() {
      const list = form.querySelector("ul");
      list.replaceChildren();
      form.querySelector("#retry").hidden = !feeds.length;
      feeds.forEach((f, index) => {
        const li = document.createElement("li"),
          remove = document.createElement("button");
        li.textContent = f.name + (cache[f.id]?.failed ? " (offline)" : "");
        remove.type = "button";
        remove.textContent = "Disconnect";
        remove.onclick = async () => {
          await locked(async () => {
            const state = await readState();
            const remaining = state.feeds.filter((item) => item.id !== f.id);
            delete state.cache[f.id];
            await local.set({ scheduleCalendars: remaining });
            await session.set({ scheduleCache: state.cache });
            if (!remaining.length) await chrome.permissions.remove({ origins });
          });
          await update();
          showFeeds();
        };
        li.append(remove);
        list.append(li);
      });
    }
    form.querySelector("#close-calendar").onclick = () => dialog.close();
    dialog.addEventListener(
      "close",
      () => {
        field.value = "";
        form.remove();
      },
      { once: true },
    );
    form.querySelector("#retry").onclick = async () => {
      if (!(await chrome.permissions.request({ origins }))) {
        status.textContent = "Calendar access was declined.";
        return;
      }
      status.textContent = "Refreshing…";
      await refresh(true);
      showFeeds();
      status.textContent = feeds.some((f) => cache[f.id]?.failed)
        ? "Check offline calendar links."
        : "Updated";
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      let url;
      try {
        url = address(field.value);
      } catch {
        status.textContent =
          "Use a Google Calendar iCal address ending in /basic.ics.";
        return;
      }
      field.value = "";
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        if (!(await chrome.permissions.request({ origins }))) {
          status.textContent = "Calendar access was declined.";
          return;
        }
        status.textContent = "Checking calendar…";
        await locked(async () => {
          const state = await readState();
          if (state.feeds.some((f) => f.url === url)) {
            status.textContent = "Already connected.";
            return;
          }
          const result = await loadFeed(url);
          const id = crypto.randomUUID();
          state.cache[id] = result;
          await session.set({ scheduleCache: state.cache });
          await local.set({
            scheduleCalendars: [...state.feeds, { id, url, name: result.name }],
          });
          status.textContent = "Connected. You can add another calendar.";
        });
        await update();
        showFeeds();
      } catch {
        status.textContent =
          "Could not read this calendar. Check the iCal address and try again.";
      } finally {
        submit.disabled = false;
      }
    };
    showFeeds();
    dialog.showModal();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (
      (area === "local" &&
        (changes.scheduleCalendars || changes.scheduleCount)) ||
      (area === "session" && changes.scheduleCache)
    )
      update();
  });
  function tick() {
    if (document.hidden || !feeds.length) return;
    mount();
    refresh();
  }
  document.addEventListener("visibilitychange", tick);
  setInterval(tick, 60000);
  update().then(() => refresh());
  return { mount };
})();
