import { lazy, Suspense, useState } from "react";
import EmployeeList from "../admin/EmployeeList";
import Modal from "../common/Modal";
import CreateEmployeeForm from "../admin/CreateEmployeeForm";
import AdminAttendanceOverview from "../attendance/AdminAttendanceOverview";
import PayrollManagement from "../admin/PayrollManagement";
import EmployeePayslip from "../payroll/EmployeePayslip";
import MonthlyReport from "../admin/MonthlyReport";
import TodaySummary from "../attendance/TodaySummary";
import AttendanceActions from "../attendance/AttendanceActions";
import AttendanceTable from "../attendance/AttendanceTable";
import LeaveManagement from "../../pages/LeaveManagement";
import Departments from "../admin/departments/Departments";
import Designations from "../admin/designations/Designations";
import ManagerTeam from "./ManagerTeam";
import { exportEmployeesExcel } from "../../services/adminService";
import ImportEmployees from "../admin/ImportEmployees";
import EmailSettings from "../admin/settings/EmailSettings";
import PlanBilling from "../admin/settings/PlanBilling";
import DeviceActivity from "./DeviceActivity";

const CompanyCalendar = lazy(() => import("./CompanyCalendar"));

export default function DashboardModuleContent({
  activeModule,
  user,
  hasPermission,
  onCreateEmployee,
  onEmployeesImported,
  creatingEmployee,
  employeeError,
  employeeSuccess,
  employees,
  employeesLoading,
  onDeleteEmployee,
  deletingEmployeeId,
  onRoleChange,
  updatingRoleId,
  todayAttendance,
  todayAttendanceLoading,
  attendanceError,
  myAttendanceError,
  myAttendanceLoading,
  myAttendance,
  fetchMyAttendance,
  attendanceHistory,
}) {
  const [showCreateEmployee, setShowCreateEmployee] = useState(false);
    const [showImport, setShowImport] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const canCreateEmployee = user?.role === "admin" && hasPermission("users.create");

  if (activeModule === "deviceActivity") return <DeviceActivity />;

  // Access to each module is checked once, in pages/Dashboard.jsx, using
  // dashboardModules.js. Checks below only decide what's inside a module.
  if (activeModule === "team") {
    return <ManagerTeam />;
  }

  if (activeModule === "calendar" || activeModule === "planner") {
    return (
      <Suspense fallback={<p role="status">Loading calendar…</p>}>
        <CompanyCalendar key={activeModule} user={user} planner={activeModule === "planner"} />
      </Suspense>
    );
  }

  if (activeModule === "employees") {
    return (
      <div className="space-y-8">
        {canCreateEmployee && (
          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Import from Excel
            </button>
            <button
              type="button"
              onClick={() => exportEmployeesExcel().catch((err) => alert(err.message))}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Export to Excel
            </button>
            <button
              type="button"
              onClick={() => setShowCreateEmployee(true)}
              className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
            >
              + Add employee
            </button>
          </div>
        )}
        {employeeError && !showCreateEmployee && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-4 text-sm text-red-700"
          >
            {employeeError}
          </p>
        )}
        {employeeSuccess && (
          <p
            role="status"
            className="rounded-lg bg-green-50 p-4 text-sm text-green-700"
          >
            {employeeSuccess}
          </p>
        )}
        <Modal
          open={showCreateEmployee}
          title="Add employee"
          description="Creates their login and employee record. Share the temporary password with them securely."
          onClose={() => setShowCreateEmployee(false)}
          busy={creatingEmployee}
        >
          <CreateEmployeeForm
            onCreate={onCreateEmployee}
            onCreated={() => setShowCreateEmployee(false)}
            onCancel={() => setShowCreateEmployee(false)}
            creating={creatingEmployee}
          />
        </Modal>

                <Modal
          open={showImport}
          title="Import employees from Excel"
          description="Match the columns in your sheet to PeopleDesk fields, then import."
          onClose={() => setShowImport(false)}
          busy={importBusy}
          size="lg"
        >
          <ImportEmployees
            onImported={onEmployeesImported}
            onClose={() => setShowImport(false)}
            onBusyChange={setImportBusy}
          />
        </Modal>
        
        <EmployeeList
          employees={employees}
          loading={employeesLoading}
          onDelete={
            hasPermission("users.deactivate") ? onDeleteEmployee : undefined
          }
          deletingId={deletingEmployeeId}
          onRoleChange={user?.role === "admin" ? onRoleChange : undefined}
          updatingRoleId={updatingRoleId}
        />
      </div>
    );
  }

  if (activeModule === "departments") {
    const canManageDepartments = hasPermission("departments.manage");
    return (
      <Departments
        canView={canManageDepartments}
        canCreate={canManageDepartments}
        canEdit={canManageDepartments}
        canDelete={canManageDepartments}
      />
    );
  }

  if (activeModule === "emailSettings") return <EmailSettings />;

  if (activeModule === "plan") return <PlanBilling />;

  if (activeModule === "designations") {
    const canManageDesignations = hasPermission("designations.manage");
    return (
      <Designations
        canView={canManageDesignations}
        canCreate={canManageDesignations}
        canEdit={canManageDesignations}
        canDelete={canManageDesignations}
      />
    );
  }

  if (activeModule === "attendance") {
    return (
      <AdminAttendanceOverview
        records={todayAttendance}
        loading={todayAttendanceLoading}
        error={attendanceError}
      />
    );
  }

  if (activeModule === "leaves") {
    return <LeaveManagement />;
  }

  if (activeModule === "payroll") {
    return (
      <div className="space-y-8">
        <PayrollManagement
          employees={employees}
          employeesLoading={employeesLoading}
          canManage={hasPermission("payroll.manage")}
          canApprove={hasPermission("payroll.approve")}
        />
        {hasPermission("users.view") ? (
          <section className="space-y-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Attendance reports</h2>
              <p className="text-sm text-slate-500">Attendance hours and history are reported separately from salary-based payroll.</p>
            </div>
            <MonthlyReport employees={employees} />
          </section>
        ) : (
          null
        )}
      </div>
    );
  }

  if (activeModule === "myPayslip") {
    return <EmployeePayslip />;
  }

  if (activeModule === "myAttendance") {
    return (
      <div className="space-y-8">
        {myAttendanceError && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-4 text-sm text-red-700"
          >
            {myAttendanceError}
          </p>
        )}
        {myAttendanceLoading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-500 shadow-sm">
            Loading today's attendance...
          </div>
        ) : (
          <>
            <TodaySummary attendance={myAttendance} />
            {hasPermission("attendance.clock") && (
              <AttendanceActions
                attendance={myAttendance}
                onAttendanceUpdated={fetchMyAttendance}
              />
            )}
          </>
        )}
        <AttendanceTable
          records={attendanceHistory}
          loading={myAttendanceLoading}
        />
      </div>
    );
  }

  return null;
}
