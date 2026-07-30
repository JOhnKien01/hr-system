import DropdownCard from "../components/DropdownCard";
import "../styles/pages/DropdownOptions.css";

export default function DropdownOptionsPage() {

  const dropdowns = [
    {
      title: "Position Titles",
      placeholder: "New position title...",
      items: [
        "Administrative Officer II",
        "Engineer II",
        "Planning Officer II",
      ],
    },
    {
      title: "Operating Units",
      placeholder: "New operating unit...",
      items: [
        "Regional Office IV",
        "Central Office",
        "Provincial Office",
      ],
    },
    {
      title: "Eligibility Types",
      placeholder: "New eligibility type...",
      items: [
        "CS Professional",
        "CS Sub-Professional",
      ],
    },
    {
      title: "Place of Assignment",
      placeholder: "New place of assignment...",
      items: [
        "Regional Office",
        "OFFICE OF THE REGIONAL DIRECTOR",
        "FINANCE AND ADMINISTRATIVE DIVISION",
      ],
    },
  ];

  return (
    <div className="dropdown-grid">

      {dropdowns.map((dropdown) => (
        <DropdownCard
          key={dropdown.title}
          title={dropdown.title}
          items={dropdown.items}
          placeholder={dropdown.placeholder}
          onAdd={() => console.log("Add")}
          onEdit={(index) => console.log("Edit", index)}
          onDelete={(index) => console.log("Delete", index)}
        />
      ))}

    </div>
  );
}