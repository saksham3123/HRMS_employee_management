import { useState } from "react";

const initialForm = {
    name: "",
    description: "",
    managerId: "",
}

// managers: [{ employee_id, name, email, department_name }] who can be picked.
// The manager is optional and can be set when creating or any time later.
function DepartmentForm({
  department = null,
  managers = [],
  onSubmit,
  onCancel,
  loading = false,
}) {

  const [formData, setFormData] = useState({
    name: department?.name ?? initialForm.name,
    description: department?.description ?? initialForm.description,
    managerId: department?.manager?.employee_id ? String(department.manager.employee_id) : initialForm.managerId,
  });

  // The current manager may no longer be pickable (deactivated or role
  // changed): still show them so the form doesn't silently change it.
  const currentManager = department?.manager;
  const managerOptions =
    currentManager && !managers.some((manager) => manager.employee_id === currentManager.employee_id)
      ? [{ ...currentManager, unavailable: true }, ...managers]
      : managers;

  const handleChange = (event) =>{
    const {name , value} = event.target;

    setFormData((prev)=>({
      ...prev,
      [name]: value,
    }))
  }

  const handleSubmit = (event) => {
    event.preventDefault();

    if(!formData.name.trim()) return;

    onSubmit({
      name: formData.name.trim(),
      description: formData.description.trim(),
      manager_employee_id: formData.managerId ? Number(formData.managerId) : null,
    })
  }





  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="department-name" className="mb-1 block text-sm font-medium">
          Department Name
        </label>

        <input id="department-name" name="name" value={formData.name} onChange={handleChange} required placeholder="e.g. Engineering" className="w-full rounded-lg border px-3 py-2" />
      </div>


      <div>
        <label htmlFor="department-description" className="mb-1 block text-sm font-medium">
          Description
        </label>

        <textarea id="department-description" name="description" value={formData.description} onChange={handleChange} rows={3} placeholder="Department responsibilities" className="w-full rounded-lg border px-3 py-2"></textarea>
      </div>

      <div>
        <label htmlFor="department-manager" className="mb-1 block text-sm font-medium">
          Manager <span className="font-normal text-slate-500">(optional)</span>
        </label>

        <select id="department-manager" name="managerId" value={formData.managerId} onChange={handleChange} className="w-full rounded-lg border px-3 py-2">
          <option value="">No manager</option>
          {managerOptions.map((manager) => (
            <option key={manager.employee_id} value={manager.employee_id} disabled={manager.unavailable}>
              {manager.name}
              {manager.unavailable
                ? " (can't manage any more)"
                : manager.department_name ? ` · ${manager.department_name}` : ""}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-slate-500">
          {managers.length === 0
            ? "Nobody has the Manager role yet. Give someone that role on the Employees page, then pick them here."
            : "Approves leave for everyone in this department and sees them under My Team. Without a manager, HR alone approves. You can change this later."}
        </p>
      </div>

    <div className="flex gap-3">
      <button type="submit" disabled={loading} className="rounded-lg bg-blue-600 px-4 py-2 text-white disabled:opacity-50"> 
           {loading
            ? "Saving..."
            : department
              ? "Update Department"
              : "Create Department"}
              </button>
   

    {onCancel && (
      <button 
      type="button" onClick={onCancel} className="rounded-lg border px-4 py-2"> 
      Cancel
      </button>
    )}

     </div>


    </form>
  )
}

export default DepartmentForm;