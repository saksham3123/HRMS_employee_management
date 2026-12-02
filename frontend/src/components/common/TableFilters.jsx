import { useState } from "react";

// Filter bar: dropdowns (and optionally a date range) with a Clear button.
// FilterBar only draws the controls; TableFilters below connects it to a
// DataTables table, and the leave lists filter their cards with it directly.
//
//   fields: [{ key, label, options: [{ value, label }] }      dropdown, "" = All
//            { key, label, type: "dateRange" }]               value { from, to }
//   values: { [key]: value }, onChange(key, value), onClear()
export function FilterBar({ fields, values, onChange, onClear, label = "Filters" }) {
  const isSet = (field) => {
    const value = values[field.key];
    return field.type === "dateRange" ? Boolean(value?.from || value?.to) : (value ?? "") !== "";
  };
  const active = fields.filter(isSet).length;
  const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700";
  const labelClass = "mb-1 block text-xs font-medium text-slate-500";

  return (
    <div className="mb-4 flex flex-wrap items-end gap-3" role="group" aria-label={label}>
      {fields.map((field) => {
        const id = `filter-${label.replace(/\W+/g, "-").toLowerCase()}-${field.key}`;

        if (field.type === "dateRange") {
          const range = values[field.key] ?? {};
          const set = (part, value) => onChange(field.key, { ...range, [part]: value });
          return (
            <fieldset key={field.key} className="min-w-0">
              <legend className={labelClass}>{field.label}</legend>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  aria-label={`${field.label} from`}
                  value={range.from ?? ""}
                  max={range.to || undefined}
                  onChange={(event) => set("from", event.target.value)}
                  className={inputClass}
                />
                <span className="text-sm text-slate-500">to</span>
                <input
                  type="date"
                  aria-label={`${field.label} to`}
                  value={range.to ?? ""}
                  min={range.from || undefined}
                  onChange={(event) => set("to", event.target.value)}
                  className={inputClass}
                />
              </div>
            </fieldset>
          );
        }

        return (
          <div key={field.key} className="min-w-[10rem]">
            <label htmlFor={id} className={labelClass}>
              {field.label}
            </label>
            <select
              id={id}
              value={values[field.key] ?? ""}
              onChange={(event) => onChange(field.key, event.target.value)}
              className={inputClass}
            >
              <option value="">All</option>
              {field.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        );
      })}

      <button
        type="button"
        onClick={onClear}
        disabled={active === 0}
        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Clear filters{active > 0 ? ` (${active})` : ""}
      </button>
    </div>
  );
}

// Dropdown filters above a DataTables table (datatables.net-react).
//
//   const tableRef = useRef(null);
//   <TableFilters tableRef={tableRef} filters={[
//     { column: "department", label: "Department", options: [{ value, label }],
//       match: (row, value) => row.department_name === value },
//   ]} />
//   <DataTable ref={tableRef} ...>
//     <Column data="department_name" options={{ name: "department" }} />
//
// Each filter is a column().search() with a function, so it matches on the
// row's own data (exactly, not "contains") rather than on the drawn cell, which
// for some columns is a control (e.g. the role editor). The table's own search
// box is left alone and keeps working on top of these.
//
// Render this together with the table (both mount and unmount at the same
// time), so the dropdowns always show the filters the table actually has.
export default function TableFilters({ tableRef, filters }) {
  const [values, setValues] = useState({});

  const handleChange = (key, value) => {
    setValues((current) => ({ ...current, [key]: value }));

    const dt = tableRef.current?.dt();
    const filter = filters.find((option) => option.column === key);
    if (!dt || !filter) return;

    dt.column(`${key}:name`)
      .search(value === "" ? "" : (_cell, row) => filter.match(row, value))
      .draw();
  };

  const handleClear = () => {
    setValues({});
    const dt = tableRef.current?.dt();
    if (!dt) return;

    filters.forEach((filter) => dt.column(`${filter.column}:name`).search(""));
    dt.draw();
  };

  return (
    <FilterBar
      label="Filter the table"
      fields={filters.map((filter) => ({ key: filter.column, label: filter.label, options: filter.options }))}
      values={values}
      onChange={handleChange}
      onClear={handleClear}
    />
  );
}

// Sorted dropdown options from the values found in the rows. Empty values
// become one "None" option (value NONE), matched with matchesValue below.
export const NONE = "__none__";

// eslint-disable-next-line react-refresh/only-export-components
export function optionsFrom(rows, getValue, { noneLabel = "None", labelFor = (value) => value } = {}) {
  let hasNone = false;
  const values = new Set();

  rows.forEach((row) => {
    const value = getValue(row);
    if (value === null || value === undefined || value === "") hasNone = true;
    else values.add(String(value));
  });

  const options = [...values]
    .sort((a, b) => a.localeCompare(b))
    .map((value) => ({ value, label: labelFor(value) }));

  return hasNone ? [...options, { value: NONE, label: noneLabel }] : options;
}

// eslint-disable-next-line react-refresh/only-export-components
export const matchesValue = (rowValue, value) =>
  value === NONE
    ? rowValue === null || rowValue === undefined || rowValue === ""
    : String(rowValue ?? "") === value;
