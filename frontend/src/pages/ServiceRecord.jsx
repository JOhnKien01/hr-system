import { useState } from "react";
import { Plus, X } from "lucide-react";

import "../styles/pages/ServiceRecord.css";

import ServiceRecordTable from "../components/ServiceRecordTable";

export default function ServiceRecord() {
    // =====================================================
    // SERVICE RECORD DATA
    // =====================================================

    const [records, setRecords] = useState([]);

    // =====================================================
    // ADD FORM
    // =====================================================

    const [showAddForm, setShowAddForm] = useState(false);

    const [formData, setFormData] = useState({
        position_title: "",
        appointment_date: "",
        employment_status: "",
        remarks: "",
    });

    // =====================================================
    // HANDLE INPUT
    // =====================================================

    const handleChange = (e) => {
        const { name, value } = e.target;

        setFormData((previous) => ({
            ...previous,
            [name]: value,
        }));
    };

    // =====================================================
    // ADD RECORD
    // =====================================================

    const handleAddRecord = (e) => {
        e.preventDefault();

        // Simple validation
        if (
            !formData.position_title.trim() ||
            !formData.appointment_date ||
            !formData.employment_status
        ) {
            return;
        }

        const newRecord = {
            id: Date.now(),

            position_title: formData.position_title,

            appointment_date: formData.appointment_date,

            employment_status: formData.employment_status,

            remarks: formData.remarks,
        };

        setRecords((previous) => [
            ...previous,
            newRecord,
        ]);

        // Clear form
        setFormData({
            position_title: "",
            appointment_date: "",
            employment_status: "",
            remarks: "",
        });

        // Close form
        setShowAddForm(false);
    };

    // =====================================================
    // CANCEL FORM
    // =====================================================

    const handleCancel = () => {
        setFormData({
            position_title: "",
            appointment_date: "",
            employment_status: "",
            remarks: "",
        });

        setShowAddForm(false);
    };

    // =====================================================
    // PAGE
    // =====================================================

    return (
        <div className="page-shell">

            {/* =================================================
                PAGE HEADER
            ================================================= */}

            <div className="page-header">

                <div className="page-header-text">

                    <h1 className="page-title">
                        Service Record
                    </h1>

                    <p className="page-description">
                        Displays the complete employment history and appointment records of the employee.
                    </p>

                </div>

                {/* ADD BUTTON */}

                <button
                    type="button"
                    className="service-record-add-button"
                    onClick={() => setShowAddForm(true)}
                >
                    <Plus size={17} strokeWidth={2.5} />

                    <span>
                        Add Record
                    </span>
                </button>

            </div>


            {/* =================================================
                ADD FORM
            ================================================= */}

            {showAddForm && (
                <div className="service-record-form-card">

                    {/* FORM HEADER */}

                    <div className="service-record-form-header">

                        <div>
                            <h2>
                                Add Service Record
                            </h2>

                            <p>
                                Enter the employee's service record details.
                            </p>
                        </div>

                        <button
                            type="button"
                            className="service-record-close-button"
                            onClick={handleCancel}
                            title="Close"
                        >
                            <X size={19} />
                        </button>

                    </div>


                    {/* FORM */}

                    <form
                        className="service-record-form"
                        onSubmit={handleAddRecord}
                    >

                        {/* POSITION */}

                        <div className="service-record-form-field">

                            <label>
                                Position Title
                            </label>

                            <input
                                type="text"
                                name="position_title"
                                value={formData.position_title}
                                onChange={handleChange}
                                placeholder="Enter position title"
                                required
                            />

                        </div>


                        {/* APPOINTMENT DATE */}

                        <div className="service-record-form-field">

                            <label>
                                Appointment Date
                            </label>

                            <input
                                type="date"
                                name="appointment_date"
                                value={formData.appointment_date}
                                onChange={handleChange}
                                required
                            />

                        </div>


                        {/* EMPLOYMENT STATUS */}

                        <div className="service-record-form-field">

                            <label>
                                Employment Status
                            </label>

                            <select
                                name="employment_status"
                                value={formData.employment_status}
                                onChange={handleChange}
                                required
                            >
                                <option value="">
                                    Select status
                                </option>

                                <option value="Permanent">
                                    Permanent
                                </option>

                                <option value="Temporary">
                                    Temporary
                                </option>

                                <option value="Contract of Service">
                                    Contract of Service
                                </option>

                                <option value="Job Order">
                                    Job Order
                                </option>
                            </select>

                        </div>


                        {/* REMARKS */}

                        <div className="service-record-form-field service-record-form-full">

                            <label>
                                Remarks
                            </label>

                            <textarea
                                name="remarks"
                                value={formData.remarks}
                                onChange={handleChange}
                                placeholder="Enter remarks"
                                rows="3"
                            />

                        </div>


                        {/* FORM ACTIONS */}

                        <div className="service-record-form-actions">

                            <button
                                type="button"
                                className="service-record-cancel-button"
                                onClick={handleCancel}
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                className="service-record-save-button"
                            >
                                <Plus size={17} />

                                <span>
                                    Add Record
                                </span>
                            </button>

                        </div>

                    </form>

                </div>
            )}


            {/* =================================================
                SERVICE RECORD TABLE
            ================================================= */}

            <div className="service-record-card">

                <ServiceRecordTable
                    records={records}
                />

            </div>

        </div>
    );
}