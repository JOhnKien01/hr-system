import "../styles/pages/UnderMaintenance.css";
import { Wrench, ArrowLeft } from "lucide-react";
import { Helmet } from "react-helmet-async";
import { useNavigate } from "react-router-dom";

export default function UnderMaintenance() {
  const navigate = useNavigate();

  return (
    <>
      <Helmet>
        <title>Under Maintenance | DOTr Human Resource Information System</title>
      </Helmet>
      
    <div className="maintenance-page">
      <div className="maintenance-card">

        <div className="maintenance-icon">
          <Wrench size={70} />
        </div>

        <span className="maintenance-badge">
          UNDER MAINTENANCE
        </span>

        <h1 className="maintenance-title">
          We're Improving This Feature
        </h1>

        <p className="maintenance-text">
          This section is currently undergoing maintenance and enhancement.
          We're working hard to provide a better experience. Please check back
          again soon.
        </p>

        <button
          className="maintenance-btn"
          onClick={() => navigate("/dashboard")}
        >
          <ArrowLeft size={18} />
          Back to Dashboard
        </button>

      </div>
    </div>
    </>
  );
}