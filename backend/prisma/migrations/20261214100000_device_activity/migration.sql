CREATE TABLE "activity_devices" (
    "id" SERIAL PRIMARY KEY,
    "user_id" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "label" VARCHAR(80) NOT NULL,
    "pairing_hash" VARCHAR(64) UNIQUE,
    "pairing_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "token_hash" VARCHAR(64) UNIQUE,
    "status" VARCHAR(12) CHECK ("status" IN ('active', 'idle', 'locked', 'unknown')),
    "last_seen_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "activity_devices_user_id_idx" ON "activity_devices"("user_id");
