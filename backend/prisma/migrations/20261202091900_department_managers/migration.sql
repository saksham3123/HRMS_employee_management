-- AlterTable
ALTER TABLE "departments" ADD COLUMN     "manager_employee_id" INTEGER;

-- CreateIndex
CREATE INDEX "departments_manager_employee_id_idx" ON "departments"("manager_employee_id");

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "departments_manager_employee_id_fkey" FOREIGN KEY ("manager_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- Data (added by hand): each department's manager = the manager most of its
-- employees currently report to (employee_reporting, effective_to IS NULL).
-- Only set when one manager clearly has the most, and only to an active user
-- with the manager role in the same company (the only people who can approve
-- team leave). Ties and departments with nobody reporting stay NULL, to be
-- picked by hand on the Departments page. employee_reporting is not changed.
WITH counts AS (
    SELECT e.department_id, er.manager_employee_id, COUNT(*) AS reports
    FROM employee_reporting er
    JOIN employees e ON e.id = er.employee_id
    WHERE er.effective_to IS NULL
      AND e.department_id IS NOT NULL
    GROUP BY e.department_id, er.manager_employee_id
),
ranked AS (
    SELECT department_id, manager_employee_id,
           RANK() OVER (PARTITION BY department_id ORDER BY reports DESC) AS place
    FROM counts
),
winners AS (
    SELECT department_id, MIN(manager_employee_id) AS manager_employee_id
    FROM ranked
    WHERE place = 1
    GROUP BY department_id
    HAVING COUNT(*) = 1
)
UPDATE "departments" d
SET "manager_employee_id" = w.manager_employee_id
FROM winners w
JOIN employees m ON m.id = w.manager_employee_id
JOIN users mu ON mu.id = m.user_id AND mu.is_active
WHERE d.id = w.department_id
  AND m.organization_id = d.organization_id
  AND EXISTS (
      SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = mu.id AND r.name = 'manager'
  );
