import { useCallback, useEffect, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import Modal from "../common/Modal";
import { confirmAction } from "../../utils/confirmAction";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendar,
  updateCalendarEvent,
} from "../../services/calendarService";
import "./CompanyCalendar.css";

// Company calendar on the dashboard overview, for everyone.
// Left: FullCalendar month view (public holidays, company holidays, events).
// Right: what's on the selected day, and what's coming up.
// Admins can add (click a day, or drag across several), edit and delete
// company events; public holidays come from the server and can't be changed.

const UPCOMING_DAYS = 60;

// ---- date helpers: everything is a local "YYYY-MM-DD" key -------------

const pad = (n) => String(n).padStart(2, "0");
const toKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const fromKey = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const formatDay = (key, options) => fromKey(key).toLocaleDateString("en-IN", options);
const longDay = (key) => formatDay(key, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const shortDay = (key) => formatDay(key, { day: "numeric", month: "short" });
const rangeLabel = (item) =>
  item.end && item.end !== item.start ? `${shortDay(item.start)} – ${shortDay(item.end)}` : shortDay(item.start);

// Holidays and events in one shape: { key, kind, title, start, end, event? }
// kind: "public" (national holiday) | "company-holiday" | "event"
const toItems = (data) => [
  ...(data?.holidays ?? []).map((h) => ({
    key: `h${h.id}`,
    kind: "public",
    title: h.name,
    start: h.date,
    end: h.date,
  })),
  ...(data?.events ?? []).map((e) => ({
    key: `e${e.id}`,
    kind: e.is_holiday ? "company-holiday" : "event",
    title: e.title,
    start: e.start_date,
    end: e.end_date,
    event: e,
  })),
];

// "YYYY-MM-DD" strings compare correctly as text.
const onDay = (items, key) => items.filter((item) => item.start <= key && item.end >= key);

const KIND_STYLE = {
  public: { dot: "bg-red-500", chip: "bg-red-50 text-red-700", label: "Public holiday" },
  "company-holiday": { dot: "bg-amber-500", chip: "bg-amber-50 text-amber-700", label: "Company holiday" },
  event: { dot: "bg-blue-600", chip: "bg-slate-100 text-slate-700", label: "Event" },
};

// Our items -> FullCalendar events. FullCalendar's all-day `end` is
// exclusive (the day after the last day), hence the +1.
const toCalendarEvents = (items) =>
  items.map((item) => ({
    id: item.key,
    title: item.title,
    start: item.start,
    end: toKey(addDays(fromKey(item.end), 1)),
    allDay: true,
    classNames: [`pd-fc-${item.kind}`],
  }));

// Loads a date range; returns { items, loading, error, reload }.
function useCalendarRange(from, to) {
  const [state, setState] = useState({ range: null, data: null, error: "" });

  const load = useCallback(async () => {
    if (!from || !to) return;
    try {
      const data = await getCalendar(from, to);
      setState({ range: `${from}|${to}`, data, error: "" });
    } catch (error) {
      setState({ range: `${from}|${to}`, data: null, error: error.message || "Couldn't load the calendar." });
    }
  }, [from, to]);

  useEffect(() => {
    // load() only sets state after the request settles.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const current = state.range === `${from}|${to}`;
  return {
    // Keep showing the last month's items while the next one loads.
    items: toItems(state.data),
    loading: !current,
    error: current ? state.error : "",
    reload: load,
  };
}

export default function CompanyCalendar({ user }) {
  const isAdmin = user?.role === "admin";
  const todayKey = toKey(new Date());
  const calendarRef = useRef(null);

  // The dates FullCalendar is showing (set by its datesSet callback).
  const [visible, setVisible] = useState({ from: null, to: null });
  const [selected, setSelected] = useState(todayKey);
  // null = closed; { event } = editing; { date, endDate } = adding.
  const [editing, setEditing] = useState(null);
  const [actionError, setActionError] = useState("");

  const grid = useCalendarRange(visible.from, visible.to);
  const upcoming = useCalendarRange(todayKey, toKey(addDays(new Date(), UPCOMING_DAYS)));

  const reloadAll = () => {
    grid.reload();
    upcoming.reload();
  };

  // Select a day and, if it's in another month, show that month.
  const selectDay = (key) => {
    setSelected(key);
    calendarRef.current?.getApi().gotoDate(key);
  };

  const handleDelete = async (event) => {
    const ok = await confirmAction({
      title: "Delete this event?",
      text: `"${event.title}" will be removed from everyone's calendar.`,
      confirmText: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    setActionError("");
    try {
      await deleteCalendarEvent(event.id);
      reloadAll();
    } catch (error) {
      setActionError(error.message || "Couldn't delete the event.");
    }
  };

  const selectedItems = onDay(grid.items, selected);
  const comingUp = upcoming.items
    .filter((item) => item.end >= todayKey)
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 5);

  return (
    <section
      className="dashq-content-panel dashq-overview-panel col-span-full"
      aria-label="Company calendar"
    >
      <div className="dashq-overview-panel-heading">
        <h2>Company calendar</h2>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setEditing({ date: selected })}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <i className="bi bi-plus-lg mr-1" aria-hidden="true" />
            Add event
          </button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* ---------- Left: FullCalendar month view ---------- */}
        <div className={`pd-fc min-w-0 ${grid.loading ? "is-loading" : ""}`}>
          <FullCalendar
            ref={calendarRef}
            plugins={[dayGridPlugin, interactionPlugin]}
            initialView="dayGridMonth"
            firstDay={1}
            height="auto"
            headerToolbar={{ left: "prev,next today", center: "title", right: "" }}
            buttonText={{ today: "Today" }}
            dayMaxEvents={2}
            events={toCalendarEvents(grid.items)}
            // Load whatever range FullCalendar shows (it includes the
            // greyed days of the previous/next month). `end` is exclusive.
            datesSet={(info) =>
              setVisible({ from: toKey(info.start), to: toKey(addDays(info.end, -1)) })
            }
            dateClick={(info) => setSelected(info.dateStr)}
            eventClick={(info) => setSelected(toKey(info.event.start))}
            // Admins drag across days to add an event over that range.
            selectable={isAdmin}
            selectMinDistance={5}
            select={(info) => {
              calendarRef.current?.getApi().unselect();
              setEditing({ date: info.startStr, endDate: toKey(addDays(info.end, -1)) });
            }}
            dayCellClassNames={(info) => (toKey(info.date) === selected ? ["pd-fc-selected"] : [])}
          />

          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
            {Object.entries(KIND_STYLE).map(([kind, style]) => (
              <span key={kind} className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${style.dot}`} aria-hidden="true" />
                {style.label}
              </span>
            ))}
            {isAdmin && <span>Tip: drag across days to add a longer event.</span>}
          </div>

          {grid.error && (
            <div role="alert" className="dashq-overview-error mt-3">
              <p>{grid.error}</p>
              <button type="button" className="dashq-text-link" onClick={grid.reload}>
                Try again
              </button>
            </div>
          )}
        </div>

        {/* ---------- Right: selected day + coming up ---------- */}
        <div className="min-w-0 lg:border-l lg:border-slate-200 lg:pl-6">
          <h3 className="text-sm font-semibold text-slate-900">{longDay(selected)}</h3>

          {actionError && (
            <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">
              {actionError}
            </p>
          )}

          {grid.loading && selectedItems.length === 0 ? (
            <p className="dashq-overview-muted mt-2">Loading…</p>
          ) : selectedItems.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              Nothing on this day.
              {isAdmin && (
                <>
                  {" "}
                  <button type="button" className="dashq-text-link" onClick={() => setEditing({ date: selected })}>
                    Add an event
                  </button>
                </>
              )}
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {selectedItems.map((item) => (
                <DayItem
                  key={item.key}
                  item={item}
                  canEdit={isAdmin && item.kind !== "public"}
                  onEdit={() => setEditing({ event: item.event })}
                  onDelete={() => handleDelete(item.event)}
                />
              ))}
            </ul>
          )}

          <h3 className="mt-6 text-sm font-semibold text-slate-900">Coming up</h3>
          {upcoming.loading ? (
            <p className="dashq-overview-muted mt-2">Loading…</p>
          ) : upcoming.error ? (
            <p className="mt-2 text-sm text-red-700">{upcoming.error}</p>
          ) : comingUp.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Nothing in the next {UPCOMING_DAYS} days.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-200">
              {comingUp.map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={() => selectDay(item.start < todayKey ? todayKey : item.start)}
                    className="flex w-full items-center gap-3 py-2 text-left text-sm hover:bg-slate-50"
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${KIND_STYLE[item.kind].dot}`} aria-hidden="true" />
                    <span className="w-32 shrink-0 whitespace-nowrap text-slate-500">{rangeLabel(item)}</span>
                    <span className="min-w-0 truncate font-medium text-slate-800">{item.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {isAdmin && (
        <Modal
          open={editing !== null}
          title={editing?.event ? "Edit event" : "Add event"}
          description="Everyone in your company will see it on their calendar."
          onClose={() => setEditing(null)}
        >
          {editing && (
            <EventForm
              // A fresh form for each event/date.
              key={editing.event?.id ?? `new-${editing.date}-${editing.endDate ?? ""}`}
              event={editing.event}
              date={editing.date}
              endDate={editing.endDate}
              onCancel={() => setEditing(null)}
              onSaved={(savedEvent) => {
                setEditing(null);
                selectDay(savedEvent.start_date);
                reloadAll();
              }}
            />
          )}
        </Modal>
      )}
    </section>
  );
}

function DayItem({ item, canEdit, onEdit, onDelete }) {
  const style = KIND_STYLE[item.kind];
  return (
    <li className="rounded-lg border border-slate-200 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-slate-900">{item.title}</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className={`rounded-full px-2 py-0.5 font-medium ${style.chip}`}>{style.label}</span>
            {item.end !== item.start && <span>{rangeLabel(item)}</span>}
          </p>
          {item.event?.description && (
            <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{item.event.description}</p>
          )}
        </div>
        {canEdit && (
          <div className="flex shrink-0 gap-1">
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Edit ${item.title}`}
              className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <i className="bi bi-pencil" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              aria-label={`Delete ${item.title}`}
              className="rounded-md px-2 py-1 text-slate-500 hover:bg-red-50 hover:text-red-700"
            >
              <i className="bi bi-trash" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

// date / endDate: pre-filled range for a new event (a clicked day or a dragged range).
function EventForm({ event, date, endDate: initialEnd, onCancel, onSaved }) {
  const [title, setTitle] = useState(event?.title ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [startDate, setStartDate] = useState(event?.start_date ?? date);
  const [endDate, setEndDate] = useState(event?.end_date ?? initialEnd ?? date);
  const [isHoliday, setIsHoliday] = useState(event?.is_holiday ?? false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!title.trim()) return setError("Give the event a title.");
    if (!startDate) return setError("Choose a start date.");
    if (endDate && endDate < startDate) return setError("The end date can't be before the start date.");

    const body = {
      title: title.trim(),
      description: description.trim(),
      start_date: startDate,
      end_date: endDate || startDate,
      is_holiday: isHoliday,
    };

    setSaving(true);
    try {
      const data = event ? await updateCalendarEvent(event.id, body) : await createCalendarEvent(body);
      onSaved(data.event);
    } catch (err) {
      setError(err.message || "Couldn't save the event.");
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="event-title" className="mb-1 block text-sm font-medium text-slate-700">
          Title
        </label>
        <input
          id="event-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={150}
          required
          placeholder="e.g. Annual offsite"
          className={inputClass}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="event-start" className="mb-1 block text-sm font-medium text-slate-700">
            Start date
          </label>
          <input
            id="event-start"
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              // Keep the end on or after the start.
              if (!endDate || endDate < e.target.value) setEndDate(e.target.value);
            }}
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="event-end" className="mb-1 block text-sm font-medium text-slate-700">
            End date
          </label>
          <input
            id="event-end"
            type="date"
            value={endDate}
            min={startDate}
            onChange={(e) => setEndDate(e.target.value)}
            className={inputClass}
          />
          <p className="mt-1 text-xs text-slate-500">Same as the start for a one-day event.</p>
        </div>
      </div>

      <div>
        <label htmlFor="event-description" className="mb-1 block text-sm font-medium text-slate-700">
          Description (optional)
        </label>
        <textarea
          id="event-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={1000}
          rows={3}
          placeholder="Where, what to bring…"
          className={inputClass}
        />
      </div>

      <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-sm">
        <input
          type="checkbox"
          checked={isHoliday}
          onChange={(e) => setIsHoliday(e.target.checked)}
          className="mt-0.5"
        />
        <span>
          <span className="font-medium text-slate-800">Company holiday</span>
          <span className="block text-slate-500">The office is closed on these days.</span>
        </span>
      </label>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? "Saving…" : event ? "Save changes" : "Add event"}
        </button>
      </div>
    </form>
  );
}