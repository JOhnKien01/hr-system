import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Pencil } from "lucide-react";
import { Helmet } from "react-helmet-async";

import "../styles/pages/ContractServiceProfile.css";


export default function ContractServiceProfile() {

    const navigate = useNavigate();

    const { employeeId } = useParams();

    const location = useLocation();


    // =====================================================
    // GET EMPLOYEE DATA
    // =====================================================

    const employee = location.state?.employee;


    // =====================================================
    // IF DATA IS NOT AVAILABLE
    // =====================================================

    if (!employee) {
        return (
            <div className="contract-profile-page">

                <div className="contract-profile-not-found">

                    <h2>
                        Contract record not found
                    </h2>

                    <p>
                        The Contract of Service record
                        could not be loaded.
                    </p>

                    <button
                        type="button"
                        onClick={() =>
                            navigate("/contract-of-service")
                        }
                    >
                        Back to Contract of Service
                    </button>

                </div>

            </div>
        );
    }


    // =====================================================
    // EDIT
    // =====================================================

    const handleEdit = () => {
        console.log(
            "Edit Contract of Service:",
            employeeId
        );

        // Connect this later to your edit form.
    };


    return (
        <>
            <Helmet>

                <title>
                    {employee.full_name} | Contract of Service
                </title>

            </Helmet>


            <div className="contract-profile-page">

                {/* =================================================
                    BACK
                ================================================= */}

                <button
                    type="button"
                    className="contract-profile-back"
                    onClick={() =>
                        navigate("/contract-of-service")
                    }
                >
                    <ArrowLeft size={18} />

                    <span>
                        Contract of Service
                    </span>
                </button>


                {/* =================================================
                    PROFILE HEADER
                ================================================= */}

                <div className="contract-profile-header">

                    <div className="contract-profile-header-info">

                        <div className="contract-profile-avatar">
                            {employee.first_name
                                ?.charAt(0)
                                .toUpperCase()}
                        </div>


                        <div>

                            <div className="contract-profile-name-row">

                                <h1>
                                    {employee.full_name}
                                </h1>

                                <span
                                    className={`contract-profile-status ${
                                        employee.employment_status_name
                                            ?.toLowerCase()
                                    }`}
                                >
                                    {employee.employment_status_name}
                                </span>

                            </div>


                            <p>
                                Contract No.{" "}
                                <strong>
                                    {employee.contract_no}
                                </strong>
                            </p>

                        </div>

                    </div>


                    {/* EDIT BUTTON */}

                    <button
                        type="button"
                        className="contract-profile-edit-button"
                        onClick={handleEdit}
                    >
                        <Pencil size={16} />

                        <span>
                            Edit
                        </span>
                    </button>

                </div>


                {/* =================================================
                    PERSONAL INFORMATION
                ================================================= */}

                <section className="contract-profile-section">

                    <div className="contract-profile-section-header">

                        <h2>
                            Personal Information
                        </h2>

                    </div>


                    <div className="contract-profile-grid">

                        <ProfileField
                            label="First Name"
                            value={employee.first_name}
                        />

                        <ProfileField
                            label="Middle Name"
                            value={employee.middle_name}
                        />

                        <ProfileField
                            label="Last Name"
                            value={employee.last_name}
                        />

                        <ProfileField
                            label="Sex"
                            value={employee.sex}
                        />

                        <ProfileField
                            label="Civil Status"
                            value={employee.civil_status}
                        />

                        <ProfileField
                            label="Date of Birth"
                            value={employee.date_of_birth}
                        />

                        <ProfileField
                            label="Place of Birth"
                            value={employee.place_of_birth}
                        />

                    </div>

                </section>


                {/* =================================================
                    GOVERNMENT IDENTIFICATION
                ================================================= */}

                <section className="contract-profile-section">

                    <div className="contract-profile-section-header">

                        <h2>
                            Government Identification
                        </h2>

                    </div>


                    <div className="contract-profile-grid">

                        <ProfileField
                            label="TIN ID"
                            value={employee.tin_id}
                        />

                        <ProfileField
                            label="GSIS ID"
                            value={employee.gsis_id}
                        />

                        <ProfileField
                            label="PhilHealth ID"
                            value={employee.philhealth_id}
                        />

                        <ProfileField
                            label="Pag-IBIG ID"
                            value={employee.pagibig_id}
                        />

                    </div>

                </section>


                {/* =================================================
                    CONTACT INFORMATION
                ================================================= */}

                <section className="contract-profile-section">

                    <div className="contract-profile-section-header">

                        <h2>
                            Contact Information
                        </h2>

                    </div>


                    <div className="contract-profile-grid">

                        <ProfileField
                            label="Email"
                            value={employee.email}
                        />

                        <ProfileField
                            label="Contact Number"
                            value={employee.contact_number}
                        />

                    </div>

                </section>


                {/* =================================================
                    CONTRACT INFORMATION
                ================================================= */}

                <section className="contract-profile-section">

                    <div className="contract-profile-section-header">

                        <h2>
                            Contract Information
                        </h2>

                    </div>


                    <div className="contract-profile-grid">

                        <ProfileField
                            label="Contract Number"
                            value={employee.contract_no}
                        />

                        <ProfileField
                            label="Contract Start"
                            value={employee.contract_start}
                        />

                        <ProfileField
                            label="Contract End"
                            value={employee.contract_end}
                        />

                        <ProfileField
                            label="Employment Status"
                            value={
                                employee.employment_status_name
                            }
                        />

                    </div>

                </section>

            </div>
        </>
    );
}


// =========================================================
// PROFILE FIELD
// =========================================================

function ProfileField({
    label,
    value,
}) {

    return (
        <div className="contract-profile-field">

            <span className="contract-profile-field-label">
                {label}
            </span>

            <span className="contract-profile-field-value">
                {value || "—"}
            </span>

        </div>
    );
}