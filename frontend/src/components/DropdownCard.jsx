import { Pencil, Trash2, Plus } from "lucide-react";

export default function DropdownCard({
  title,
  items,
  placeholder,
  onAdd,
  onEdit,
  onDelete,
}) {
  return (
    <div className="dropdown-card">

      <div className="dropdown-card-header">
        <h3>{title}</h3>
      </div>

      <div className="dropdown-card-body">

        {items.map((item, index) => (
          <div className="dropdown-item" key={index}>

            <span>{item}</span>

            <div className="dropdown-actions">

              <button
                className="icon-btn"
                onClick={() => onEdit(index)}
              >
                <Pencil size={16} />
              </button>

              <button
                className="icon-btn"
                onClick={() => onDelete(index)}
              >
                <Trash2 size={16} />
              </button>

            </div>

          </div>
        ))}

      </div>

      <div className="dropdown-card-footer">

        <input
          type="text"
          placeholder={placeholder}
        />

        <button
          className="add-button"
          onClick={onAdd}
        >
          <Plus size={15} />
          Add
        </button>

      </div>

    </div>
  );
}