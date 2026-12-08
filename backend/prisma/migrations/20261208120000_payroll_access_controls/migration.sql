-- Payroll readers and operators use explicit permissions. Approval is kept
-- separate so an approver can be different from the person who reviewed a run.
INSERT INTO "permissions" ("permission_key", "description")
VALUES
  ('payroll.view.self', 'View own approved payslips'),
  ('payroll.view.all', 'View organization payroll runs and reports'),
  ('payroll.manage', 'Manage salary scales, adjustments, and payroll runs'),
  ('payroll.approve', 'Approve reviewed payroll runs')
ON CONFLICT ("permission_key") DO UPDATE
SET "description" = EXCLUDED."description";

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
JOIN "permissions" p ON (
  (r."name" = 'admin' AND p."permission_key" IN (
    'payroll.view.self', 'payroll.view.all', 'payroll.manage', 'payroll.approve'
  )) OR
  (r."name" = 'hr' AND p."permission_key" IN (
    'payroll.view.self', 'payroll.view.all', 'payroll.manage'
  )) OR
  (r."name" IN ('manager', 'employee') AND p."permission_key" = 'payroll.view.self')
)
ON CONFLICT DO NOTHING;
