import { useState } from "react";
import {
  X,
  UserRound,
  ArrowUp,
} from "lucide-react";

import "../styles/components/Promote.css";

export default function PromoteForm({
  employee,
  onClose,
  onSubmit,
}) {

  const [formData, setFormData] =
    useState({
      newPlantillaItemNo:
        employee.plantillaNo || "",

      newStep:
        employee.step || "",

      promotionDate:
        "",

      appointmentStatus:
        employee.status || "",
    });


  // =========================================================
  // HANDLE CHANGE
  // =========================================================

  const handleChange = (
    field,
    value
  ) => {

    setFormData((previous) => ({
      ...previous,
      [field]: value,
    }));

  };


  // =========================================================
  // SUBMIT
  // =========================================================

  const handleSubmit = (e) => {

    e.preventDefault();

    onSubmit({
      employeeId:
        employee.id,

      employeeName:
        employee.fullName,

      currentPlantillaItemNo:
        employee.plantillaNo,

      currentStep:
        employee.step,

      newPlantillaItemNo:
        formData.newPlantillaItemNo,

      newStep:
        formData.newStep,

      promotionDate:
        formData.promotionDate,

      appointmentStatus:
        formData.appointmentStatus,
    });

  };


  return (

    <div className="promote-overlay">

      <div className="promote-modal">


        {/* =================================================
            HEADER
        ================================================= */}

        <div className="promote-header">

          <div>

            <h2>
              Promote Employee
            </h2>

            <p>
              Update the employee's plantilla
              information and appointment details.
            </p>

          </div>


          <button
            type="button"
            className="promote-close-button"
            onClick={onClose}
          >

            <X size={20} />

          </button>

        </div>


        {/* =================================================
            EMPLOYEE INFORMATION
        ================================================= */}

        <div className="promote-employee">

          <div className="promote-employee-icon">

            <UserRound size={22} />

          </div>


          <div>

            <span>
              Employee
            </span>

            <strong>
              {employee.fullName}
            </strong>

          </div>

        </div>


        {/* =================================================
            CURRENT INFORMATION
        ================================================= */}

        <div className="promote-current">

          <div>

            <span>
              Current Plantilla Item No.
            </span>

            <strong>
              {employee.plantillaNo || "N/A"}
            </strong>

          </div>


          <div>

            <span>
              Current Step
            </span>

            <strong>
              {employee.step || "N/A"}
            </strong>

          </div>

        </div>


        {/* =================================================
            FORM
        ================================================= */}

        <form
          onSubmit={handleSubmit}
          className="promote-form"
        >


          {/* =================================================
              NEW PLANTILLA ITEM NUMBER
          ================================================= */}

          <div className="promote-field">

            <label>
              New Plantilla Item No.
            </label>

            <input
              type="text"
              value={
                formData.newPlantillaItemNo
              }
              onChange={(e) =>
                handleChange(
                  "newPlantillaItemNo",
                  e.target.value
                )
              }
              placeholder="Enter new plantilla item number"
            />

          </div>


          {/* =================================================
              NEW STEP
          ================================================= */}

          <div className="promote-field">

            <label>
              New Step
            </label>

            <input
              type="text"
              value={
                formData.newStep
              }
              onChange={(e) =>
                handleChange(
                  "newStep",
                  e.target.value
                )
              }
              placeholder="Enter new step"
            />

          </div>


          {/* =================================================
              PROMOTION DATE
          ================================================= */}

          <div className="promote-field">

            <label>
              Promotion Date
            </label>

            <input
              type="date"
              value={
                formData.promotionDate
              }
              onChange={(e) =>
                handleChange(
                  "promotionDate",
                  e.target.value
                )
              }
              required
            />

          </div>


          {/* =================================================
              APPOINTMENT STATUS
          ================================================= */}

          <div className="promote-field">

            <label>
              Appointment Status
            </label>

            <select
              value={
                formData.appointmentStatus
              }
              onChange={(e) =>
                handleChange(
                  "appointmentStatus",
                  e.target.value
                )
              }
            >

              <option value="">
                Select Appointment Status
              </option>

              <option value="Permanent">
                Permanent
              </option>

              <option value="Presidential Appointment">
                Presidential Appointment
              </option>

              <option value="Temporary">
                Temporary
              </option>

            </select>

          </div>


          {/* =================================================
              ACTIONS
          ================================================= */}

          <div className="promote-actions">

            <button
              type="button"
              className="promote-cancel"
              onClick={onClose}
            >
              Cancel
            </button>


            <button
              type="submit"
              className="promote-submit"
            >

              <ArrowUp size={18} />

              Promote Employee

            </button>

          </div>

        </form>

      </div>

    </div>

  );

}