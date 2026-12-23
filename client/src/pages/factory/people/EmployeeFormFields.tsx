import { PersonField } from "./PersonField";
import { PersonFormSection } from "./PersonFormDialog";

export interface EmployeeFormValues {
  firstName: string;
  lastName: string;
  code?: string;
  department: string;
  phone: string;
  monthlySalary: string;
  joinDate?: string;
}

/**
 * Employee add/edit fields, laid out in the same sections as the worker form
 * (Identity, Contact, Employment). Fields missing from `values` are not shown,
 * so each caller keeps sending exactly the fields it sent before.
 */
export function EmployeeFormFields({
  values,
  onChange,
  testIdPrefix = "input",
}: {
  values: EmployeeFormValues;
  onChange: (key: keyof EmployeeFormValues, value: string) => void;
  /** "input" → `input-first-name`; "input-edit" → `input-edit-first-name`. */
  testIdPrefix?: string;
}) {
  const testId = (name: string) => `${testIdPrefix}-${name}`;
  return (
    <>
      <PersonFormSection title="Identity">
        <PersonField
          id={testId("first-name")}
          label="First Name *"
          value={values.firstName}
          onValueChange={(v) => onChange("firstName", v)}
          placeholder="First name"
          data-test
        />
        <PersonField
          id={testId("last-name")}
          label="Last Name *"
          value={values.lastName}
          onValueChange={(v) => onChange("lastName", v)}
          placeholder="Last name"
          data-test
        />
        {values.code !== undefined && (
          <PersonField
            id={testId("code")}
            label="Code (optional)"
            value={values.code}
            onValueChange={(v) => onChange("code", v)}
            placeholder="Auto-generated if blank"
            data-test
          />
        )}
      </PersonFormSection>
      <PersonFormSection title="Contact">
        <PersonField
          id={testId("phone")}
          label="Phone"
          value={values.phone}
          onValueChange={(v) => onChange("phone", v)}
          placeholder="+1 234 567 8900"
          data-test
        />
      </PersonFormSection>
      <PersonFormSection title="Employment">
        <PersonField
          id={testId("department")}
          label="Department"
          value={values.department}
          onValueChange={(v) => onChange("department", v)}
          placeholder="e.g. Operations"
          data-test
        />
        {values.joinDate !== undefined && (
          <PersonField
            id={testId("join-date")}
            label="Join Date *"
            type="date"
            value={values.joinDate}
            onValueChange={(v) => onChange("joinDate", v)}
            data-test
          />
        )}
        <PersonField
          id={testId("monthly-salary")}
          label="Monthly Salary"
          min="0"
          step="0.01"
          value={values.monthlySalary}
          onValueChange={(v) => onChange("monthlySalary", v)}
          placeholder="0.00"
          data-test
        />
      </PersonFormSection>
    </>
  );
}
