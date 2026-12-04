-- Admins can see leave across the organization but cannot approve, reject,
-- or cancel requests. HR and department managers retain their decision rights.

INSERT INTO "permissions" ("permission_key", "description")
VALUES ('leave.view.all', 'View all organization leave requests')
ON CONFLICT ("permission_key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."name" IN ('admin', 'hr')
  AND p."permission_key" = 'leave.view.all'
ON CONFLICT DO NOTHING;

DELETE FROM "role_permissions" rp
USING "roles" r, "permissions" p
WHERE rp."role_id" = r."id"
  AND rp."permission_id" = p."id"
  AND r."name" = 'admin'
  AND p."permission_key" IN ('leave.manage', 'leave.approve.team');
