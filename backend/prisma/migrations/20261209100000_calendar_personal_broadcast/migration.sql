ALTER TABLE "calendar_events"
ADD COLUMN "visibility" VARCHAR(20) NOT NULL DEFAULT 'personal';

-- Keep existing events visible to the company.
UPDATE "calendar_events"
SET "visibility" = 'company';

ALTER TABLE "calendar_events"
ADD CONSTRAINT "calendar_events_visibility_check"
CHECK ("visibility" IN ('personal', 'company'));

CREATE INDEX "calendar_events_org_visibility_start_idx"
ON "calendar_events"("organization_id", "visibility", "start_date");
