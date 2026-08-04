import { useEffect, useState } from "react";
import DropdownCard from "../components/DropdownCard";
import { getDropdownOptions } from "../api/employeeApi";
import {
  createLookupEntry,
  updateLookupEntry,
  deleteLookupEntry,
} from "../api/lookupApi";
import "../styles/pages/DropdownOptions.css";

// key = matches the response key from getDropdownOptions AND the :key
// segment lookupController.js expects
const CARD_DEFS = [
  {
    key: "positions",
    title: "Position Titles",
    idKey: "position_id",
    fields: [
      { name: "position_code", label: "Code" },
      { name: "position_title", label: "Title" },
    ],
    display: (p) => `${p.position_code} — ${p.position_title}`,
  },
  {
    key: "operatingUnits",
    title: "Operating Units",
    idKey: "operating_unit_id",
    fields: [{ name: "operating_unit_name", label: "Name" }],
    display: (o) => o.operating_unit_name,
  },
  {
    key: "placesOfAssignment",
    title: "Place of Assignment",
    idKey: "place_id",
    fields: [{ name: "place_name", label: "Name" }],
    display: (p) => p.place_name,
  },
  {
    key: "areaCodes",
    title: "Area Codes",
    idKey: "area_code",
    fields: [
      { name: "area_code", label: "Code (number)" },
      { name: "area_name", label: "Name" },
    ],
    display: (a) => `${a.area_code} — ${a.area_name}`,
  },
  {
    key: "areaTypes",
    title: "Area Types",
    idKey: "area_type_code",
    fields: [
      { name: "area_type_code", label: "Code" },
      { name: "area_type_name", label: "Name" },
    ],
    display: (a) => `${a.area_type_code} — ${a.area_type_name}`,
  },
  {
    key: "positionLevels",
    title: "Position Levels",
    idKey: "position_level_code",
    fields: [
      { name: "position_level_code", label: "Code" },
      { name: "position_level_name", label: "Name" },
    ],
    display: (p) => `${p.position_level_code} — ${p.position_level_name}`,
  },
  {
    key: "employmentStatuses",
    title: "Employment Statuses",
    idKey: "employment_status_code",
    fields: [
      { name: "employment_status_code", label: "Code" },
      { name: "employment_status_name", label: "Name" },
    ],
    display: (s) => `${s.employment_status_code} — ${s.employment_status_name}`,
  },
];

export default function DropdownOptionsPage() {
  const [dropdowns, setDropdowns] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadDropdowns = () => {
    setLoading(true);
    getDropdownOptions()
      .then(setDropdowns)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDropdowns();
  }, []);

  if (loading) return <p style={{ padding: 24 }}>Loading dropdown options…</p>;
  if (error) return <p style={{ padding: 24 }}>Failed to load: {error}</p>;

  return (
    <div className="dropdown-grid">
      {CARD_DEFS.map((def) => {
        const rawItems = dropdowns[def.key] || [];
        const items = rawItems.map(def.display);

        return (
          <DropdownCard
            key={def.key}
            title={def.title}
            items={items}
            rawItems={rawItems}
            fields={def.fields}
            idKey={def.idKey}
            onAdd={async (values) => {
              await createLookupEntry(def.key, values);
              loadDropdowns(); // re-fetch so the new row (and its real ID) shows up
            }}
            onEdit={async (id, values) => {
              await updateLookupEntry(def.key, id, values);
              loadDropdowns();
            }}
            onDelete={async (id) => {
              await deleteLookupEntry(def.key, id);
              loadDropdowns();
            }}
          />
        );
      })}
    </div>
  );
}