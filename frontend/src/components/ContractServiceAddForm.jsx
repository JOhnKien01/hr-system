import { useState } from "react";
import { X, AlertCircle } from "lucide-react";

import "../styles/components/ContractServiceAddForm.css";

export default function ContractServiceAddForm({
    onClose,
    onSubmit,
}) {
    const [formData, setFormData] = useState({
        first_name: "",
        middle_name: "",
        last_name: "",

        sex: "",
        civil_status: "",
        date_of_birth: "",
        place_of_birth: "",

        tin_id: "",

        email: "",
        contact_number: "",

        contract_no: "",
        contract_start: "",
        contract_end: "",
        employment_status_name: "Active",
    });

    const [error, setError] = useState("");

    const handleChange = (event) => {
        const { name, value } = event.target;

        setFormData((previous) => ({
            ...previous,
            [name]: value,
        }));
    };

    const handleSubmit = (event) => {
        event.preventDefault();

        if (
            !formData.first_name.trim() ||
            !formData.last_name.trim() ||
            !formData.sex ||
            !formData.civil_status ||
            !formData.date_of_birth ||
            !formData.tin_id.trim() ||
            !formData.contract_no.trim() ||
            !formData.contract_start ||
            !formData.contract_end
        ) {
            setError("Please fill in all required fields.");
            return;
        }

        const fullName = [
            formData.first_name,
            formData.middle_name,
            formData.last_name,
        ]
            .filter(Boolean)
            .join(" ");

        const newContract = {
            employee_id: Date.now(),

            ...formData,

            full_name: fullName,
        };

        onSubmit(newContract);
    };

    return (
        <div
            className="contract-service-form-overlay"
            onMouseDown={(event) => {
                if (
                    event.target === event.currentTarget
                ) {
                    onClose();
                }
            }}
        >
            <div className="contract-service-form-modal">

                {/* HEADER */}
                <div className="contract-service-form-header">

                    <button
                        type="button"
                        className="contract-service-form-close"
                        onClick={onClose}
                        aria-label="Close"
                    >
                        <X size={20} />
                    </button>

                    <h2>
                        Add Contract of Service
                    </h2>

                </div>


                {/* FORM */}
                <form
                    onSubmit={handleSubmit}
                    className="contract-service-form"
                >

                    {/* ERROR */}
                    {error && (
                        <div className="contract-service-form-error">
                            <AlertCircle size={18} />

                            <span>
                                {error}
                            </span>
                        </div>
                    )}


                    {/* =================================================
                        PERSONAL INFORMATION
                    ================================================= */}

                    <section className="contract-service-form-section">

                        <h3>
                            Personal Information
                        </h3>


                        <div className="contract-service-form-subheading">
                            Full Name
                        </div>


                        <div className="contract-service-form-row">

                            <div className="contract-service-field">
                                <input
                                    type="text"
                                    name="first_name"
                                    value={formData.first_name}
                                    onChange={handleChange}
                                    placeholder=" "
                                />

                                <label>
                                    First Name
                                </label>
                            </div>


                            <div className="contract-service-field">
                                <input
                                    type="text"
                                    name="middle_name"
                                    value={formData.middle_name}
                                    onChange={handleChange}
                                    placeholder=" "
                                />

                                <label>
                                    Middle Name
                                </label>
                            </div>


                            <div className="contract-service-field">
                                <input
                                    type="text"
                                    name="last_name"
                                    value={formData.last_name}
                                    onChange={handleChange}
                                    placeholder=" "
                                />

                                <label>
                                    Last Name
                                </label>
                            </div>

                        </div>


                        <div className="contract-service-form-row">

                            <div className="contract-service-field">
                                <select
                                    name="sex"
                                    value={formData.sex}
                                    onChange={handleChange}
                                >
                                    <option value="">
                                        Select Sex
                                    </option>

                                    <option value="Male">
                                        Male
                                    </option>

                                    <option value="Female">
                                        Female
                                    </option>
                                </select>

                                <label className="select-label">
                                    Sex
                                </label>
                            </div>


                            <div className="contract-service-field">
                                <select
                                    name="civil_status"
                                    value={formData.civil_status}
                                    onChange={handleChange}
                                >
                                    <option value="">
                                        Select Civil Status
                                    </option>

                                    <option value="Single">
                                        Single
                                    </option>

                                    <option value="Married">
                                        Married
                                    </option>

                                    <option value="Widowed">
                                        Widowed
                                    </option>

                                    <option value="Separated">
                                        Separated
                                    </option>
                                </select>

                                <label className="select-label">
                                    Civil Status
                                </label>
                            </div>

                        </div>


                        <div className="contract-service-form-row">

                            <div className="contract-service-field">
                                <input
                                    type="date"
                                    name="date_of_birth"
                                    value={formData.date_of_birth}
                                    onChange={handleChange}
                                />

                                <label className="date-label">
                                    Date of Birth
                                </label>
                            </div>


                            <div className="contract-service-field">
                                <input
                                    type="text"
                                    name="place_of_birth"
                                    value={formData.place_of_birth}
                                    onChange={handleChange}
                                    placeholder=" "
                                />

                                <label>
                                    Place of Birth
                                </label>
                            </div>

                        </div>

                    </section>


                    {/* =================================================
                        IDENTIFICATION
                    ================================================= */}

                    <section className="contract-service-form-section">

                        <h3>
                            Identification
                        </h3>


                        <div className="contract-service-form-row">

                            <div className="contract-service-field">
                                <input
                                    type="text"
                                    name="tin_id"
                                    value={formData.tin_id}
                                    onChange={handleChange}
                                    placeholder=" "
                                />

                                <label>
                                    TIN ID
                                </label>
                            </div>

                        </div>

                    </section>


                    {/* =================================================
                        CONTACT INFORMATION
                    ================================================= */}

                    <section className="contract-service-form-section">

                        <h3>
                            Contact Information
                        </h3>


                        <div className="contract-service-form-row">

                            <div className="contract-service-field">
                                <input
                                    type="email"
                                    name="email"
                                    value={formData.email}
                                    onChange={handleChange}
                                    placeholder=" "
                                />

                                <label>
                                    Email
                                </label>
                            </div>


                            <div className="contract-service-field">
                                <input
                                    type="text"
                                    name="contact_number"
                                    value={formData.contact_number}
                                    onChange={handleChange}
                                    placeholder=" "
                                />

                                <label>
                                    Contact Number
                                </label>
                            </div>

                        </div>

                    </section>


                    {/* =================================================
                        CONTRACT INFORMATION
                    ================================================= */}

                    <section className="contract-service-form-section">

                        <h3>
                            Contract Information
                        </h3>


                        <div className="contract-service-form-row">

                            <div className="contract-service-field">
                                <input
                                    type="text"
                                    name="contract_no"
                                    value={formData.contract_no}
                                    onChange={handleChange}
                                    placeholder=" "
                                />

                                <label>
                                    Contract No.
                                </label>
                            </div>


                            <div className="contract-service-field">
                                <select
                                    name="employment_status_name"
                                    value={
                                        formData.employment_status_name
                                    }
                                    onChange={handleChange}
                                >
                                    <option value="Active">
                                        Active
                                    </option>

                                    <option value="Expired">
                                        Expired
                                    </option>
                                </select>

                                <label className="select-label">
                                    Status
                                </label>
                            </div>

                        </div>


                        <div className="contract-service-form-row">

                            <div className="contract-service-field">
                                <input
                                    type="date"
                                    name="contract_start"
                                    value={formData.contract_start}
                                    onChange={handleChange}
                                />

                                <label className="date-label">
                                    Contract Start
                                </label>
                            </div>


                            <div className="contract-service-field">
                                <input
                                    type="date"
                                    name="contract_end"
                                    value={formData.contract_end}
                                    onChange={handleChange}
                                />

                                <label className="date-label">
                                    Contract End
                                </label>
                            </div>

                        </div>

                    </section>


                    {/* =================================================
                        ACTIONS
                    ================================================= */}

                    <div className="contract-service-form-actions">

                        <button
                            type="button"
                            className="contract-service-cancel-btn"
                            onClick={onClose}
                        >
                            Cancel
                        </button>

                        <button
                            type="submit"
                            className="contract-service-submit-btn"
                        >
                            Add Contract
                        </button>

                    </div>

                </form>

            </div>
        </div>
    );
}