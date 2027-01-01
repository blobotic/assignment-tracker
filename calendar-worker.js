// ical.js 2.2.1 (MPL-2.0) from https://github.com/kewisch/ical.js/releases/tag/v2.2.1
// Expand recurrences off the new-tab UI thread. Only return the upcoming events.
import ICAL from "./ical.min.js";

function instant(time) {
  if (time.isDate)
    return new Date(time.year, time.month - 1, time.day).getTime();
  return time.toJSDate().getTime();
}

export function upcoming(text, now = Date.now(), limit = 32) {
  const cal = new ICAL.Component(ICAL.parse(text));
  if (cal.name !== "vcalendar") throw Error("Invalid calendar");
  const events = [];
  const components = cal.getAllSubcomponents("vevent");
  const overrides = new Set();
  const key = (id, date) => JSON.stringify([id, instant(date)]);
  const currentMinute = Math.floor(now / 60000) * 60000;
  function add(event, start, original) {
    const time = instant(start);
    const expires = start.isDate
      ? new Date(start.year, start.month - 1, start.day + 1).getTime()
      : time + 60000;
    if (!Number.isFinite(time) || expires <= currentMinute) return false;
    events.push({
      key: key(event.uid, original),
      time,
      expires,
      allDay: start.isDate,
      title: String(event.summary || "Untitled event").slice(0, 512),
    });
    return true;
  }
  // A moved occurrence may be earlier than its original position in the series.
  for (const component of components) {
    const id = component.getFirstPropertyValue("recurrence-id");
    if (id) overrides.add(key(component.getFirstPropertyValue("uid"), id));
  }
  for (const component of components) {
    if (
      !component.hasProperty("dtstart") ||
      !component.hasProperty("uid") ||
      component.getFirstPropertyValue("status") === "CANCELLED"
    )
      continue;
    const event = new ICAL.Event(component, { exceptions: [] });
    if (event.isRecurrenceException() || !event.isRecurring()) {
      add(event, event.startDate, event.recurrenceId || event.startDate);
      continue;
    }
    const iterator = event.iterator();
    let count = 0;
    for (let steps = 0; steps < 100000 && count < limit; steps++) {
      const start = iterator.next();
      if (!start) break;
      if (!overrides.has(key(event.uid, start)) && add(event, start, start))
        count++;
    }
  }
  events.sort((a, b) => a.time - b.time);
  return {
    name: String(
      cal.getFirstPropertyValue("x-wr-calname") || "Google Calendar",
    ).slice(0, 100),
    events: events.slice(0, limit),
  };
}

self.onmessage = ({ data }) => {
  try {
    self.postMessage(upcoming(data));
  } catch {
    self.postMessage(null);
  }
};
