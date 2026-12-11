import { useCallback, useEffect, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { companyPath } from "../../utils/companyPath";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import Modal from "../common/Modal";
import { confirmAction } from "../../utils/confirmAction";
import { showToast } from "../../utils/showToast";
import { createAnnouncement } from "../../services/announcementService";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendar,
  updateCalendarEvent,
} from "../../services/calendarService";
import "./CompanyCalendar.css";

// Full-page planner: events stay private unless their author broadcasts them.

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
const shortDay = (key) => formatDay(key, { day: "numeric", month: "short" });
const rangeLabel = (item) =>
  item.end && item.end !== item.start ? `${shortDay(item.start)} – ${shortDay(item.end)}` : shortDay(item.start);

// Holidays and scheduled items in one shape: { key, kind, title, start, end, event? }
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
    kind: e.is_holiday ? "company-holiday" : e.visibility === "company" ? "broadcast" : "event",
    title: e.title,
    start: e.start_date,
    end: e.end_date,
    startTime: e.start_time,
    endTime: e.end_time,
    eventType: e.event_type,
    event: e,
  })),
];

function slotDraft(start, end, allDay) {
  const date = toKey(start);
  if (allDay) return { date, allDay, endDate: end ? toKey(addDays(end, -1)) : date };
  const minutes = start.getHours() * 60 + start.getMinutes();
  const finish = end ? Math.min(1439, minutes + Math.round((end - start) / 60000)) : Math.min(1439, minutes + 60);
  const clock = (m) => pad(Math.floor(m / 60)) + ":" + pad(m % 60);
  return { date, startTime: clock(minutes), endTime: clock(finish) };
}

const KIND_STYLE = {
  public: { dot: "bg-red-500", chip: "bg-red-50 text-red-700", label: "Public holiday" },
  "company-holiday": { dot: "bg-amber-500", chip: "bg-amber-50 text-amber-700", label: "Company holiday" },
  event: { dot: "bg-blue-600", chip: "bg-slate-100 text-slate-700", label: "Event" },
  broadcast: { dot: "bg-violet-500", chip: "bg-violet-50 text-violet-700", label: "Shared with everyone" },
};

// Our items -> FullCalendar events. FullCalendar's all-day `end` is
// exclusive (the day after the last day), hence the +1.
const toCalendarEvents = (items) =>
  items.map((item) => ({
    id: item.key,
    title: item.title,
    start: item.startTime ? `${item.start}T${item.startTime}:00` : item.start,
    end: item.endTime ? `${item.end}T${item.endTime}:00` : toKey(addDays(fromKey(item.end), 1)),
    allDay: !item.startTime,
    classNames: [`pd-fc-${item.kind}`, item.eventType ? `pd-fc-type-${item.eventType}` : ""],
  }));

// Loads a date range; returns { items, loading, error, reload }.
function useCalendarRange(from, to) {
  const [state, setState] = useState({ range: null, data: null, error: "" });
  const latestRequest = useRef(0);

  const load = useCallback(() => {
    if (!from || !to) return;
    const request = ++latestRequest.current;
    const range = `${from}|${to}`;
    return getCalendar(from, to).then(
      (data) => {
        if (request === latestRequest.current) setState({ range, data, error: "" });
      },
      (error) => {
        if (request === latestRequest.current) {
          setState({ range, data: null, error: error.message || "Couldn't load the calendar." });
        }
      }
    );
  }, [from, to]);

  useEffect(() => {
    load();
    return () => {
      latestRequest.current += 1;
    };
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

export default function CompanyCalendar({ user, planner = false }) {
  const canAnnounce = ["hr", "manager"].includes(user?.role);
  const todayKey = toKey(new Date());
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const openDayView = params.get("view") === "day" || window.innerWidth <= 640;
  const requested = params.get("date");
  const initialDate = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && toKey(fromKey(requested)) === requested ? requested : todayKey;
  const [detail, setDetail] = useState(null);
  const calendarRef = useRef(null);

  // The dates FullCalendar is showing (set by its datesSet callback).
  const [visible, setVisible] = useState({ from: null, to: null });
  const [selected, setSelected] = useState(initialDate);
  // null = closed; { event } = editing; { date, endDate } = adding.
  const [editing, setEditing] = useState(null);
  const [announcementOpen, setAnnouncementOpen] = useState(false);

  const grid = useCalendarRange(visible.from, visible.to);
  const upcoming = useCalendarRange(planner ? null : todayKey, toKey(addDays(new Date(), UPCOMING_DAYS)));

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
      text: event.visibility === "company" ? `"${event.title}" will be removed from everyone's calendar.` : `"${event.title}" will be removed from your planner.`,
      confirmText: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await deleteCalendarEvent(event.id);
      showToast({ title: "Event deleted" });
      reloadAll();
    } catch (error) {
      showToast({ tone: "error", title: "Couldn't delete the event", text: error.message });
    }
  };

  const comingUp = upcoming.items
    .filter((item) => item.end >= todayKey)
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 5);

  return (
    <section className="space-y-6" aria-label="Calendar and planner">
      <div className="pd-calendar-toolbar">
        <p><i className="bi bi-lock" aria-hidden="true" /> Your planner is private unless you broadcast an event.</p>
        <div className="pd-calendar-toolbar-actions">
        {canAnnounce && <button type="button" onClick={() => setAnnouncementOpen(true)} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"><i className="bi bi-megaphone mr-2" aria-hidden="true" />Post announcement</button>}
        {planner ? <button
          type="button"
          onClick={() => setEditing({ date: selected })}
          className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800"
        >
          <i className="bi bi-plus-lg mr-1" aria-hidden="true" />
          Add event
        </button> : (
          <Link className="pd-open-planner rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800" to={companyPath(user, "/dashboard/planner?date=" + selected)}>
            Open in Planner <i className="bi bi-arrow-right ms-1" aria-hidden="true" />
          </Link>
        )}
        </div>
      </div>

      <div className="min-w-0">
        {/* ---------- Left: FullCalendar month view ---------- */}
        <div className={`pd-fc pd-calendar-month-panel min-w-0 ${grid.loading ? "is-loading" : ""}`}>
          <FullCalendar
            ref={calendarRef}
            plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
            initialDate={initialDate}
            initialView={planner ? (openDayView ? "timeGridDay" : "timeGridWeek") : "dayGridMonth"}
            nowIndicator={planner}
            slotEventOverlap={false}
            scrollTime={pad(Math.max(0, new Date().getHours() - 1)) + ":00:00"}
            slotLabelFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
            eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
            firstDay={1}
            height={planner ? "clamp(430px, 68vh, 900px)" : "auto"}
            headerToolbar={{ left: "prev,next today", center: "title", right: planner ? "timeGridWeek,timeGridDay" : "" }}
            buttonText={{ today: "Today" }}
            dayMaxEvents={2}
            events={toCalendarEvents(grid.items)}
            // Load whatever range FullCalendar shows (it includes the
            // greyed days of the previous/next month). `end` is exclusive.
            datesSet={(info) => {
              setVisible({ from: toKey(info.start), to: toKey(addDays(info.end, -1)) });
              if (planner) setSelected(toKey(info.view.calendar.getDate()));
            }}
            dateClick={(info) => {
              if (!planner) {
                navigate(companyPath(user, "/dashboard/planner?view=day&date=" + toKey(info.date)));
                return;
              }
              setSelected(toKey(info.date));
              setEditing(slotDraft(info.date, null, info.allDay));
            }}
            eventInteractive
            eventClick={(info) => {
              setSelected(toKey(info.event.start));
              setDetail(grid.items.find((item) => item.key === info.event.id));
            }}
            selectable
            selectMinDistance={5}
            selectAllow={({ start, end, allDay }) => allDay || toKey(start) === toKey(new Date(end.getTime() - 1))}
            select={(info) => {
              calendarRef.current?.getApi().unselect();
              setEditing(slotDraft(info.start, info.end, info.allDay));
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
            <span>{planner ? "Select a time slot to add an event." : "Drag across days to add a longer event."}</span>
          </div>

          {grid.error && (
            <div role="alert" className="dashq-overview-error mt-3">
              <p>{grid.error}</p>
              <button type="button" className="dashq-text-link" onClick={grid.reload}>
                Try again
              </button>
            </div>
          )}

          {!planner && <section className="pd-calendar-upcoming" aria-labelledby="pd-calendar-upcoming-title">
            <h3 id="pd-calendar-upcoming-title">Upcoming events</h3>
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
          </section>}
        </div>

      </div>

      {detail && <Modal open title={detail.title} onClose={() => setDetail(null)}>
        <p>{rangeLabel(detail)} · {detail.startTime ? detail.startTime + "–" + detail.endTime : "All day"}</p>
        <ul className="list-none p-0"><DayItem item={detail} canEdit={detail.event?.is_mine} onEdit={() => { setEditing({ event: detail.event }); setDetail(null); }} onDelete={() => { setDetail(null); handleDelete(detail.event); }} /></ul>
      </Modal>}

      {editing !== null && (
        <Modal
          open={editing !== null}
          title={editing?.event ? "Edit event" : "Add event"}
          description="Events are private to you unless you choose to broadcast them."
          onClose={() => setEditing(null)}
          size="lg"
        >
          {editing && (
            <EventForm
              // A fresh form for each event/date.
              key={editing.event?.id ?? `new-${editing.date}-${editing.endDate ?? ""}`}
              event={editing.event}
              draft={editing}
              date={editing.date}
              endDate={editing.endDate}
              canAnnounce={canAnnounce}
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

      {canAnnounce && <Modal open={announcementOpen} title="Post an announcement" description="Everyone in your company will see this on their dashboard overview." onClose={() => setAnnouncementOpen(false)}><AnnouncementForm onCancel={() => setAnnouncementOpen(false)} onSaved={() => setAnnouncementOpen(false)} /></Modal>}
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
function EventForm({ event, draft, date, endDate: initialEnd, canAnnounce, onCancel, onSaved }) {
  const [title, setTitle] = useState(event?.title ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [startDate, setStartDate] = useState(event?.start_date ?? date);
  const [endDate, setEndDate] = useState(event?.end_date ?? initialEnd ?? date);
  const [isHoliday, setIsHoliday] = useState(event?.is_holiday ?? false);
  const [visibility, setVisibility] = useState(event?.visibility ?? "personal");
  const [eventType, setEventType] = useState(event?.event_type ?? "event");
  const [allDay, setAllDay] = useState(event ? !event.start_time : Boolean(draft.allDay || (initialEnd && initialEnd !== date)));
  const [startTime, setStartTime] = useState(event?.start_time ?? draft.startTime ?? "09:00");
  const [endTime, setEndTime] = useState(event?.end_time ?? draft.endTime ?? "10:00");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!title.trim()) return setError("Give the event a title.");
    if (!startDate) return setError("Choose a start date.");
    if (endDate && endDate < startDate) return setError("The end date can't be before the start date.");
    if (!allDay && endDate !== startDate) return setError("Timed entries must start and end on the same day. Choose all day for a date range.");
    if (!allDay && endTime <= startTime) return setError("End time must be later than start time.");

    const body = {
      title: title.trim(),
      description: description.trim(),
      start_date: startDate,
      end_date: endDate || startDate,
      is_holiday: isHoliday,
      visibility,
      event_type: eventType,
      start_time: allDay ? null : startTime,
      end_time: allDay ? null : endTime,
    };

    setSaving(true);
    try {
      const data = event ? await updateCalendarEvent(event.id, body) : await createCalendarEvent(body);
      showToast({ title: visibility === "company" ? "Event broadcast to everyone" : event ? "Event updated" : "Private event added" });
      onSaved(data.event);
    } catch (err) {
      showToast({ tone: "error", title: "Couldn't save the event", text: err.message });
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="pd-calendar-form">
      <div className="pd-calendar-form-title">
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

      <div className="pd-calendar-form-dates">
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

      <section className="pd-calendar-form-schedule" aria-label="Schedule details">
        <div className="pd-calendar-form-schedule-head">
          <div>
            <h3>Schedule</h3>
            <p>{allDay ? "This item will appear at the top of the selected day." : "Choose the hours for the 24-hour planner."}</p>
          </div>
          <label className="pd-calendar-all-day">
            <input type="checkbox" checked={allDay} disabled={isHoliday} onChange={(e) => setAllDay(e.target.checked)} />
            <span>All day</span>
          </label>
        </div>
        {!allDay && <div className="pd-calendar-form-times">
          <div><label htmlFor="event-start-time" className="mb-1 block text-sm font-medium text-slate-700">Start time</label><input id="event-start-time" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required className={inputClass} /></div>
          <div><label htmlFor="event-end-time" className="mb-1 block text-sm font-medium text-slate-700">End time</label><input id="event-end-time" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required className={inputClass} /></div>
        </div>}
      </section>

      <div className="pd-calendar-form-meta">
        <div>
          <label htmlFor="event-type" className="mb-1 block text-sm font-medium text-slate-700">Type</label>
          <select id="event-type" value={eventType} onChange={(e) => setEventType(e.target.value)} className={inputClass}>
            <option value="event">Event</option><option value="meeting">Meeting</option><option value="reminder">Reminder</option>
          </select>
        </div>
        <div className="pd-calendar-form-description">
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
      </div>

      <div className="pd-calendar-form-sharing">
      <label className="pd-calendar-choice">
        <input type="checkbox" checked={visibility === "company"} onChange={(e) => { setVisibility(e.target.checked ? "company" : "personal"); if (!e.target.checked) setIsHoliday(false); }} className="mt-0.5" />
        <span>
          <span className="pd-calendar-choice-title">Broadcast to everyone</span>
          <span className="pd-calendar-choice-note">Add this event to every calendar in your company.</span>
        </span>
      </label>

      {canAnnounce && visibility === "company" && <label className="pd-calendar-choice">
        <input
          type="checkbox"
          checked={isHoliday}
          onChange={(e) => {
            setIsHoliday(e.target.checked);
            if (e.target.checked) setAllDay(true);
          }}
          className="mt-0.5"
        />
        <span>
          <span className="pd-calendar-choice-title">Company holiday</span>
          <span className="pd-calendar-choice-note">The office is closed on these days.</span>
        </span>
      </label>}
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="pd-calendar-form-actions">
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

function AnnouncementForm({ onCancel, onSaved }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await createAnnouncement({ title, body });
      showToast({ title: "Announcement posted" });
      onSaved();
    } catch (err) {
      setError(err.message || "Couldn't post the announcement.");
      showToast({ tone: "error", title: "Couldn't post the announcement", text: err.message });
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="announcement-title" className="mb-1 block text-sm font-medium">Title</label>
        <input id="announcement-title" className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} required />
      </div>
      <div>
        <label htmlFor="announcement-body" className="mb-1 block text-sm font-medium">Message</label>
        <textarea id="announcement-body" className={inputClass} value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={3000} required />
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onCancel} disabled={saving} className="rounded-lg border px-4 py-2 font-semibold">Cancel</button>
        <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white disabled:opacity-60">{saving ? "Posting…" : "Post announcement"}</button>
      </div>
    </form>
  );
}
