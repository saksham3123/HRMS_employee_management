-- Calendar: Indian public holidays (shared) and each company's own events.

-- CreateTable
CREATE TABLE "public_holidays" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "name" VARCHAR(150) NOT NULL,

    CONSTRAINT "public_holidays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendar_events" (
    "id" SERIAL NOT NULL,
    "organization_id" INTEGER NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" VARCHAR(1000),
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "is_holiday" BOOLEAN NOT NULL DEFAULT false,
    "created_by" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "calendar_events_pkey" PRIMARY KEY ("id"),
    -- Added by hand (Prisma can't express it): an event can't end before it starts.
    CONSTRAINT "calendar_events_dates_check" CHECK ("end_date" >= "start_date")
);

-- CreateIndex
CREATE INDEX "public_holidays_date_idx" ON "public_holidays"("date");

-- CreateIndex
CREATE UNIQUE INDEX "public_holidays_date_name_key" ON "public_holidays"("date", "name");

-- CreateIndex
CREATE INDEX "calendar_events_organization_id_start_date_idx" ON "calendar_events"("organization_id", "start_date");

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Gazetted holidays, central government offices in Delhi / New Delhi.
-- 2026: DoPT O.M. F.No.12/2/2023-JCA dated 03.07.2025
-- 2027: DoPT O.M. F.No.12/2/2023-JCA dated 16.07.2026
INSERT INTO "public_holidays" ("date", "name") VALUES
    ('2026-01-26', 'Republic Day'),
    ('2026-03-04', 'Holi'),
    ('2026-03-21', 'Id-ul-Fitr'),
    ('2026-03-26', 'Ram Navami'),
    ('2026-03-31', 'Mahavir Jayanti'),
    ('2026-04-03', 'Good Friday'),
    ('2026-05-01', 'Buddha Purnima'),
    ('2026-05-27', 'Id-ul-Zuha (Bakrid)'),
    ('2026-06-26', 'Muharram'),
    ('2026-08-15', 'Independence Day'),
    ('2026-08-26', 'Milad-un-Nabi (Prophet Mohammad''s Birthday)'),
    ('2026-09-04', 'Janmashtami'),
    ('2026-10-02', 'Mahatma Gandhi''s Birthday'),
    ('2026-10-20', 'Dussehra'),
    ('2026-11-08', 'Diwali (Deepavali)'),
    ('2026-11-24', 'Guru Nanak''s Birthday'),
    ('2026-12-25', 'Christmas Day'),
    ('2027-01-26', 'Republic Day'),
    ('2027-03-10', 'Id-ul-Fitr'),
    ('2027-03-23', 'Holi'),
    ('2027-03-26', 'Good Friday'),
    ('2027-04-15', 'Ram Navami'),
    ('2027-04-19', 'Mahavir Jayanti'),
    ('2027-05-17', 'Id-ul-Zuha (Bakrid)'),
    ('2027-05-20', 'Buddha Purnima'),
    ('2027-06-16', 'Muharram'),
    ('2027-08-15', 'Independence Day'),
    ('2027-08-15', 'Milad-un-Nabi (Prophet Mohammad''s Birthday)'),
    ('2027-08-25', 'Janmashtami'),
    ('2027-10-02', 'Mahatma Gandhi''s Birthday'),
    ('2027-10-09', 'Dussehra'),
    ('2027-10-29', 'Diwali (Deepavali)'),
    ('2027-11-14', 'Guru Nanak''s Birthday'),
    ('2027-12-25', 'Christmas Day')
ON CONFLICT ("date", "name") DO NOTHING;
