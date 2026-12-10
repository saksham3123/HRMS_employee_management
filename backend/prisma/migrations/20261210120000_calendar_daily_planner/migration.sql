ALTER TABLE "calendar_events"
ADD COLUMN "event_type" VARCHAR(20) NOT NULL DEFAULT 'event',
ADD COLUMN "start_time" VARCHAR(5),
ADD COLUMN "end_time" VARCHAR(5);

ALTER TABLE "calendar_events"
ADD CONSTRAINT "calendar_events_event_type_check"
CHECK ("event_type" IN ('event', 'meeting', 'reminder'));

ALTER TABLE "calendar_events"
ADD CONSTRAINT "calendar_events_time_pair_check"
CHECK (("start_time" IS NULL AND "end_time" IS NULL) OR ("start_time" IS NOT NULL AND "end_time" IS NOT NULL));

ALTER TABLE "calendar_events"
ADD CONSTRAINT "calendar_events_time_format_check"
CHECK (
  ("start_time" IS NULL OR "start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') AND
  ("end_time" IS NULL OR "end_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);

ALTER TABLE "calendar_events"
ADD CONSTRAINT "calendar_events_timed_event_same_day_check"
CHECK ("start_time" IS NULL OR "start_date" = "end_date");

ALTER TABLE "calendar_events"
ADD CONSTRAINT "calendar_events_time_order_check"
CHECK ("start_time" IS NULL OR "end_time" > "start_time");

ALTER TABLE "calendar_events"
ADD CONSTRAINT "calendar_events_holiday_all_day_check"
CHECK (NOT "is_holiday" OR "start_time" IS NULL);
