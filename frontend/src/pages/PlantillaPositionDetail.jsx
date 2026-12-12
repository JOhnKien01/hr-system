import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import usePermission from "../hooks/usePermission";
import { Helmet } from "react-helmet-async";
import {
  useBlocker,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ArrowLeft, BriefcaseBusiness, Pencil, Save, X } from "lucide-react";

import ConfirmDialog from "../components/ui/ConfirmDialog";
import ServiceRecordAuthDialog from "../components/service-records/ServiceRecordAuthDialog";
import useServiceRecordAuth from "../hooks/useServiceRecordAuth";
import { ComboField } from "../components/ui/FormFields";
import LoadStateMessage from "../components/ui/LoadStateMessage";
import PageLoader from "../components/ui/PageLoader";
import { getPositionForEdit, updatePosition } from "../api/positionHistoryApi";
import {
  buildPositionEditPayload,
  validatePositionEdit,
} from "../utils/positionEdit";
import { showError, showSuccess } from "../utils/toast";

import "../styles/pages/PlantillaPositionDetail.css";

const LIST_URL = "/positions?section=positions";

// These are the real plantilla_information columns exposed by the edit
// endpoint; the display and edit forms deliberately cover the same 11 fields.
const SECTIONS = [
  {
    title: "Basic Information",
    grid: "four",
    fields: [
      { key: "itemNumber", label: "Plantilla Item Number" },
      { key: "plantillaYear", label: "Plantilla Year" },
      { key: "positionId", label: "Position Title" },
      { key: "salaryGrade", label: "Salary Grade" },
    ],
  },
  {
    title: "Organizational Assignment",
    grid: "three",
    fields: [
      { key: "operatingUnitId", label: "Operating Unit" },
      { key: "organizationalUnitId", label: "Organizational Unit" },
      { key: "placeAssignmentId", label: "Place of Assignment" },
    ],
  },
  {
    title: "Position Classification",
    grid: "four",
    fields: [
      { key: "ppaAttributionId", label: "P/P/A Attribution" },
      { key: "areaId", label: "Area Code" },
      { key: "areaTypeId", label: "Area Type" },
      { key: "positionLevelId", label: "Position Level" },
    ],
  },
];

const DROPDOWNS = {
  positionId: "positions",
  operatingUnitId: "operatingUnits",
  organizationalUnitId: "organizationalUnits",
  placeAssignmentId: "placeAssignments",
  ppaAttributionId: "ppaAttributions",
  areaId: "areaCodes",
  areaTypeId: "areaTypes",
  positionLevelId: "positionLevels",
};

const TEXT_FALLBACKS = {
  itemNumber: "itemNumber",
  plantillaYear: "plantillaYear",
  salaryGrade: "salaryGrade",
  positionId: "positionTitle",
  operatingUnitId: "operatingUnit",
  organizationalUnitId: "organizationalUnit",
  placeAssignmentId: "placeName",
  ppaAttributionId: "ppaAttribution",
  positionLevelId: "positionLevelName",
};

function toValues(position = {}) {
  return {
    itemNumber: position.itemNumber || "",
    plantillaYear: position.plantillaYear ?? "",
    positionId: position.positionId || "",
    salaryGrade: position.salaryGrade ?? "",
    ppaAttributionId: position.ppaAttributionId ?? "",
    operatingUnitId: position.operatingUnitId ?? "",
    areaId: position.areaId ?? "",
    areaTypeId: position.areaTypeId ?? "",
    placeAssignmentId: position.placeAssignmentId ?? "",
    positionLevelId: position.positionLevelId ?? "",
    organizationalUnitId: position.organizationalUnitId ?? "",
  };
}

function displayValue(key, position, options) {
  const optionKey = DROPDOWNS[key];
  if (optionKey) {
    const match = options?.[optionKey]?.find(
      (option) => String(option.value) === String(position[key]),
    );
    if (match) return match.label;
  }

  if (key === "areaId") {
    if (position.areaCode === null || position.areaCode === undefined) return "";
    return position.areaName
      ? `${position.areaCode} — ${position.areaName}`
      : String(position.areaCode);
  }
  if (key === "areaTypeId") {
    if (position.areaTypeCode === null || position.areaTypeCode === undefined) return "";
    return position.areaTypeName
      ? `${position.areaTypeCode} — ${position.areaTypeName}`
      : String(position.areaTypeCode);
  }

  const fallback = position[TEXT_FALLBACKS[key]];
  return fallback === null || fallback === undefined ? "" : String(fallback);
}

function DetailField({ label, value }) {
  return (
    <div className="ppd-detail-field">
      <dt>{label}</dt>
      <dd className={value ? undefined : "is-empty"}>{value || "Not recorded"}</dd>
    </div>
  );
}

function TextField({ label, name, value, error, onChange }) {
  return (
    <div className="ppd-field">
      <label htmlFor={`ppd-${name}`}>{label}</label>
      <input
        id={`ppd-${name}`}
        className={error ? "is-invalid" : undefined}
        value={value}
        onChange={(event) => onChange(name, event.target.value)}
        autoComplete="off"
      />
      {error && <p className="ppd-error">{error}</p>}
    </div>
  );
}

function DropdownField({ label, name, value, error, options, onChange }) {
  return (
    <div className="ppd-field">
      <span className="ppd-field-label">{label}</span>
      <ComboField
        name={name}
        label={label}
        value={value}
        options={options || []}
        onSelect={onChange}
        error={error}
        readOnly={false}
        placeholder="Search and select"
      />
      {error && <p className="ppd-error">{error}</p>}
    </div>
  );
}

export default function PlantillaPositionDetail() {
  const { plantillaId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [editingSections, setEditingSections] = useState(new Set());
  const [modalSection, setModalSection] = useState(null);
  const editing = searchParams.get("edit") === "1" || editingSections.size > 0;

  const [data, setData] = useState(null);
  const [values, setValues] = useState(null);
  const [baseline, setBaseline] = useState("");
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
  const canEditPosition = usePermission("plantilla", "edit");
  const [savingSection, setSavingSection] = useState(null);
  const { authPrompt, requireAuth, finishAuth } = useServiceRecordAuth();
  const bypassBlockerRef = useRef(false);

  const listUrl =
    location.state?.listUrl ||
    (location.state?.section === "positions" ? LIST_URL : null) ||
    LIST_URL;
  const dirty = editing && values !== null && JSON.stringify(values) !== baseline;

  // Router-level guard: the sidebar, browser back/forward and in-page links all
  // go through the same blocker, so no navigation can silently drop edits.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !bypassBlockerRef.current &&
      dirty &&
      `${currentLocation.pathname}${currentLocation.search}` !==
        `${nextLocation.pathname}${nextLocation.search}`,
  );

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await getPositionForEdit(plantillaId);
      const nextValues = toValues(result.position);
      setData(result);
      setValues(nextValues);
      setBaseline(JSON.stringify(nextValues));
    } catch (err) {
      setLoadError(err.message || "Could not load this position.");
    } finally {
      setLoading(false);
    }
  }, [plantillaId]);

  useEffect(() => {
    // The loader owns the loading/error state; this is the mount/fetch trigger.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  useEffect(() => {
    if (!dirty || saving) return undefined;
    const warnBeforeLeaving = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty, saving]);

  const setField = (key, value) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const startEditing = () => {
    // Re-enter from the saved record so a discarded draft cannot linger.
    bypassBlockerRef.current = false;
    const saved = toValues(data?.position);
    setValues(saved);
    setBaseline(JSON.stringify(saved));
    setErrors({});
    setEditingSections(new Set(SECTIONS.map((section) => section.title)));
    setSearchParams({ edit: "1" });
  };

  const startSectionEdit = (title) => {
    bypassBlockerRef.current = false;
    const saved = toValues(data?.position);
    setValues(saved);
    setBaseline(JSON.stringify(saved));
    setErrors({});
    setEditingSections((previous) => new Set(previous).add(title));
  };

  const stopSectionEdit = (title) => {
    setEditingSections((previous) => {
      const next = new Set(previous);
      next.delete(title);
      return next;
    });
  };

  const stopEditing = () => {
    setEditingSections(new Set());
    setSearchParams({}, { replace: true });
  };

  const handleSave = async () => {
    if (!values || saving) return;
    const nextErrors = validatePositionEdit(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const passcode = await requireAuth("save this position");
    if (!passcode) return;

    setSaving(true);
    try {
      const result = await updatePosition(
        plantillaId,
        { ...buildPositionEditPayload(values), passcode },
      );
      const saved = toValues(result.position);
      setData((previous) => ({ ...previous, position: result.position }));
      setValues(saved);
      setBaseline(JSON.stringify(saved));
      setErrors({});
      showSuccess("Position updated successfully.", { key: "position-edit" });
      bypassBlockerRef.current = true;
      stopEditing();
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      showError(
        err.message || "Could not save this position. Please try again.",
        { key: "position-edit" },
      );
    } finally {
      setSaving(false);
    }
  };

  const SECTION_FIELDS = {
    "Basic Information": ["itemNumber", "plantillaYear", "positionId", "salaryGrade"],
    "Organizational Assignment": [
      "operatingUnitId",
      "organizationalUnitId",
      "placeAssignmentId",
    ],
    "Position Classification": [
      "ppaAttributionId",
      "areaId",
      "areaTypeId",
      "positionLevelId",
    ],
  };

  const handleSaveSection = async (sectionTitle) => {
    if (!values || saving) return;
    const keys = SECTION_FIELDS[sectionTitle] || [];
    const sectionErrors = {};
    const allErrors = validatePositionEdit(values);
    for (const key of keys) {
      if (allErrors[key]) sectionErrors[key] = allErrors[key];
    }
    if (Object.keys(sectionErrors).length > 0) {
      setErrors((previous) => ({ ...previous, ...sectionErrors }));
      return;
    }

    const passcode = await requireAuth(`save the ${sectionTitle} section`);
    if (!passcode) return;

    setSaving(true);
    setSavingSection(sectionTitle);
    try {
      const fullPayload = buildPositionEditPayload(values);
      const partial = {};
      for (const key of keys) {
        // map camelCase to payload keys (same names in build output)
        if (Object.prototype.hasOwnProperty.call(fullPayload, key)) {
          partial[key] = fullPayload[key];
        }
      }
      const result = await updatePosition(plantillaId, { ...partial, passcode });
      const saved = toValues(result.position);
      setData((previous) => ({ ...previous, position: result.position }));
      setValues(saved);
      setBaseline(JSON.stringify(saved));
      setErrors({});
      showSuccess(`${sectionTitle} updated successfully.`, { key: "position-edit" });
      bypassBlockerRef.current = true;
      stopSectionEdit(sectionTitle);
      setModalSection(null);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      showError(
        err.message || "Could not save this position. Please try again.",
        { key: "position-edit" },
      );
    } finally {
      setSaving(false);
      setSavingSection(null);
    }
  };

  const position = data?.position || {};
  const options = data?.options || {};

  return (
    <>
      <Helmet>
        <title>{`${position.positionTitle || "Position Details"} — Plantilla Position | DOTr Human Resource Information System`}</title>
      </Helmet>

      {loading ? (
        <PageLoader message="Loading position details..." />
      ) : loadError ? (
        <LoadStateMessage
          variant="error"
          title="Couldn't load this position"
          detail={loadError}
        />
      ) : (
        <div className={`ppd-page${editing ? " ppd-page--editing" : ""}`}>
          <header className="ppd-header">
            <div className="ppd-header-main">
              <span className="ppd-header-icon" aria-hidden="true">
                <BriefcaseBusiness size={22} />
              </span>
              <div className="ppd-header-text">
                <h1>{position.positionTitle || "Plantilla Position"}</h1>
                <p>
                  Plantilla item {position.itemNumber || "—"}
                  {position.plantillaYear ? ` · ${position.plantillaYear}` : ""}
                </p>
              </div>

              {editingSections.size > 0 ? (
                <span className="ppd-edit-badge">Editing</span>
              ) : null}
            </div>

            <button
              type="button"
              className="ppd-back"
              onClick={() => navigate(listUrl)}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Back to Positions
            </button>
          </header>

          {SECTIONS.map((section) => {
            const sectionEditing = editingSections.has(section.title);
            return (
            <section
              key={section.title}
              className="ppd-section"
              aria-labelledby={`ppd-${section.title.replace(/\s+/g, "-").toLowerCase()}`}
            >
              <div className="ppd-section-head">
                <h2 id={`ppd-${section.title.replace(/\s+/g, "-").toLowerCase()}`}>
                  {section.title}
                </h2>
                {canEditPosition && (
                  <button
                    type="button"
                    className="ppd-edit-btn"
                    onClick={() => {
                      startSectionEdit(section.title);
                      setModalSection(section.title);
                    }}
                    disabled={!canEditPosition}
                  >
                    <Pencil size={15} aria-hidden="true" />
                    Edit
                  </button>
                )}
              </div>

              <dl className={`ppd-grid ppd-grid--${section.grid}`}>
                {section.fields.map(({ key, label }) => (
                  <DetailField
                    key={key}
                    label={label}
                    value={displayValue(key, position, options)}
                  />
                ))}
              </dl>
            </section>
            );
          })}


        </div>
      )}

      {modalSection && (() => {
        const activeSection = SECTIONS.find((s) => s.title === modalSection);
        if (!activeSection) return null;
        return createPortal(
          <div
            className="phd-modal-overlay force-light-theme"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !saving) {
                stopSectionEdit(modalSection);
                setModalSection(null);
              }
            }}
          >
            <aside
              className="phd-modal pm-edit-modal"
              style={{ width: "min(520px, 96vw)" }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="position-section-edit-title"
            >
              <header className="phd-modal-head">
                <div className="phd-modal-heading">
                  <h2 id="position-section-edit-title">Edit {modalSection}</h2>
                  <p className="phd-modal-sub">
                    Update the fields in this section. Changes are saved directly to the
                    existing plantilla record.
                  </p>
                </div>
                <button
                  type="button"
                  className="phd-modal-close"
                  aria-label="Close editor"
                  onClick={() => {
                    stopSectionEdit(modalSection);
                    setModalSection(null);
                  }}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </header>

              <div className="phd-modal-body">
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  {activeSection.fields.map(({ key, label }) =>
                    DROPDOWNS[key] ? (
                      <div className="phd-field" key={key}>
                        <ComboField
                          name={key}
                          label={label}
                          value={values?.[key] ?? ""}
                          options={options[DROPDOWNS[key]]}
                          onSelect={setField}
                          error={errors[key]}
                        />
                        {errors[key] && <span className="phd-field-error">{errors[key]}</span>}
                      </div>
                    ) : (
                      <label className="phd-field" key={key} htmlFor={`ppd-edit-${key}`}>
                        <span>{label}</span>
                        <input
                          id={`ppd-edit-${key}`}
                          className={`phd-input${errors[key] ? " is-invalid" : ""}`}
                          type={key === "salaryGrade" || key === "plantillaYear" ? "number" : "text"}
                          value={values?.[key] ?? ""}
                          onChange={(event) => setField(key, event.target.value)}
                        />
                        {errors[key] && <span className="phd-field-error">{errors[key]}</span>}
                      </label>
                    ),
                  )}
                </div>
              </div>

              <footer className="phd-modal-foot">
                <button
                  type="button"
                  className="confirm-cancel-btn"
                  onClick={() => {
                    stopSectionEdit(modalSection);
                    setModalSection(null);
                  }}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="confirm-primary-btn"
                  disabled={saving}
                  onClick={() => handleSaveSection(modalSection)}
                >
                  {savingSection === modalSection ? "Saving..." : "Save Changes"}
                </button>
              </footer>
            </aside>
          </div>,
          document.body,
        );
      })()}

      <ServiceRecordAuthDialog
        open={Boolean(authPrompt)}
        action={authPrompt?.action || "save this position"}
        onVerified={(passcode) => finishAuth(passcode)}
        onCancel={() => finishAuth(null)}
      />

      <ConfirmDialog
        open={blocker.state === "blocked"}
        title="Discard unsaved changes?"
        message="You have edits to this plantilla record that have not been saved. Leaving this page will discard them."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        onConfirm={() => {
          bypassBlockerRef.current = true;
          blocker.proceed?.();
        }}
        onCancel={() => blocker.reset?.()}
      />
    </>
  );
}
