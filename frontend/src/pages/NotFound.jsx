import "../styles/pages/NotFound.css";
import { SearchX, ArrowLeft } from "lucide-react";
import { Helmet } from "react-helmet-async";
import { useNavigate } from "react-router-dom";

export default function NotFound() {
  const navigate = useNavigate();

  // Logged-in users go back to the dashboard; guests go to login.
  const isAuthenticated = Boolean(localStorage.getItem("token"));

  return (
    <>
      <Helmet>
        <title>Page Not Found | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="not-found-page">

        <div className="not-found-card">

          <div className="not-found-icon">
            <SearchX size={70} />
          </div>

          <span className="not-found-badge">
            ERROR 404
          </span>

          <h1 className="not-found-title">
            Page Not Found
          </h1>

          <p className="not-found-text">
            Sorry, the page you are looking for could not be found.
            It may have been moved, removed, or the URL may be incorrect.
          </p>

          <button
            className="not-found-btn"
            onClick={() => navigate(isAuthenticated ? "/dashboard" : "/")}
          >
            <ArrowLeft size={18} />
            {isAuthenticated ? "Back to Dashboard" : "Back to Login"}
          </button>

        </div>

      </div>
    </>
  );
}