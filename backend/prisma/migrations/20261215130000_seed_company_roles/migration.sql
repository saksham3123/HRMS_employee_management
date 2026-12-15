BEGIN;

-- Initial roles 

INSERT INTO roles (name, description)
VALUES
    ('admin', 'System administrator'),
    ('hr', 'Human resources'),
    ('manager', 'Team manager'),
    ('employee', 'Regular employee')
ON CONFLICT (name) DO NOTHING;



INSERT INTO permissions (permission_key, description)
VALUES
    ('users.view', 'View user accounts'),
    ('users.create', 'Create user accounts'),
    ('users.update', 'Update user accounts'),
    ('users.deactivate', 'Deactivate user accounts'),

    ('employees.view', 'View employee records'),
    ('employees.create', 'Create employee records'),
    ('employees.update', 'Update employee records'),
    ('employees.delete', 'Delete employee records'),

    ('departments.manage', 'Manage departments'),
    ('designations.manage', 'Manage designations'),

    ('attendance.view.self', 'View own attendance'),
    ('attendance.view.team', 'View team attendance'),
    ('attendance.view.all', 'View organization attendance'),
    ('attendance.clock', 'Clock in and clock out'),

    ('leave.apply', 'Apply for leave'),
    ('leave.view.all', 'View all organization leave requests'),
    ('leave.approve.team', 'Approve team leave'),
    ('leave.manage', 'Manage all leave requests'),

    ('payroll.view.self', 'View own payslips'),
    ('payroll.view.all', 'View organization payroll'),
    ('payroll.manage', 'Process and manage payroll'),
    ('payroll.approve', 'Approve reviewed payroll runs'),

    ('roles.manage', 'Manage roles and permissions')
ON CONFLICT (permission_key) DO NOTHING;


--Initial role-permission mappings

--admin recieves all the currently defined permissions
INSERT INTO role_permissions (role_id , permission_id)
SELECT r.id , p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'admin'
ON CONFLICT DO NOTHING;

-- Admins can view leave requests, but HR and department managers make decisions.
DELETE FROM role_permissions rp
USING roles r, permissions p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND r.name = 'admin'
  AND p.permission_key IN ('leave.manage', 'leave.approve.team');

-- HR permission
INSERT INTO role_permissions(role_id , permission_id)
SELECT r.id , p.id
FROM roles r
JOIN permissions  p ON p.permission_key IN (
    'users.view',
    'users.update',
    'employees.view',
    'employees.create',
    'employees.update',
    'departments.manage',
    'designations.manage',
    'attendance.view.all',
    'attendance.view.self',
    'attendance.clock',
    'leave.view.all',
    'leave.manage',
    'leave.apply',
    'payroll.view.self',
    'payroll.view.all',
    'payroll.manage'
)
WHERE r.name = 'hr' ON CONFLICT DO NOTHING;

DELETE FROM role_permissions rp
USING roles r, permissions p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND r.name = 'hr'
  AND p.permission_key = 'users.create';

--MANAGER PERMISSIONS
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key IN (
    'employees.view',
    'attendance.view.team',
    'attendance.view.self',
    'attendance.clock',
    'leave.approve.team',
    'leave.apply',
    'payroll.view.self'
)
WHERE r.name = 'manager'
ON CONFLICT DO NOTHING;


-- Employee permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key IN (
    'attendance.view.self',
    'attendance.clock',
    'leave.apply',
    'payroll.view.self'
)
WHERE r.name = 'employee'
ON CONFLICT DO NOTHING;

COMMIT;
