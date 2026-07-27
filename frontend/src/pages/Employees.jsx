import { useState } from "react";
import AddForm from "../components/Addform";

export default function EmployeesPage() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div>
      <h1>Employees</h1>
      <button onClick={() => setIsOpen(true)}>Add</button>

      {/* employee list here */}

      {isOpen && <AddForm onClose={() => setIsOpen(false)} />}
    </div>
  );
}