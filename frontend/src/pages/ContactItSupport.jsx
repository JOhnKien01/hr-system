import { useState } from "react";
import { Mail, User, MessageSquare, ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";

import dotrLogo from "../assets/Dotr_logo.png";
import AutoGrowTextarea from "../components/ui/AutoGrowTextarea";
import "../styles/pages/ContactItSupport.css";

export default function ContactItSupport() {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    subject: "",
    message: "",
  });

  const [submitted, setSubmitted] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    // Connect this to your backend/email API later
    console.log("Support Request:", formData);

    setSubmitted(true);
  };

  return (
    <>
    <Helmet>
        <title> Contact Administrator | DOTr- Department of Transportation</title>
    </Helmet>

    <main className="support-page">

      <div className="support-wrapper">

        <div className="support-card">

          {/* ==============================
              HEADER
          ============================== */}

          <div className="support-header">

            <img
              src={dotrLogo}
              alt="Department of Transportation Logo"
              className="support-logo"
            />

            <h1>Contact Administrator</h1>

            <p>
              Need help with the DOTr Human Resource Information System?
              Send us your concern and an administrator will assist you.
            </p>

          </div>


          {/* ==============================
              SUCCESS MESSAGE
          ============================== */}

          {submitted ? (

            <div className="support-success">

              <div className="success-icon">
                ✓
              </div>

              <h2>Request Submitted</h2>

              <p>
                Your concern has been submitted successfully.
                An administrator will review your request and
                contact you through your provided email address.
              </p>

              <button
                type="button"
                className="support-back-button"
                onClick={() => {
                  setSubmitted(false);
                  setFormData({
                    name: "",
                    email: "",
                    subject: "",
                    message: "",
                  });
                }}
              >
                Submit Another Request
              </button>

            </div>

          ) : (

            <form
              className="support-form"
              onSubmit={handleSubmit}
            >

              {/* ==============================
                  FULL NAME
              ============================== */}

              <div className="support-field">

                <label htmlFor="name">
                  Full Name
                </label>

                <div className="support-input-wrapper">

                  <User
                    size={19}
                    className="support-input-icon"
                  />

                  <input
                    id="name"
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="Enter your full name"
                    required
                  />

                </div>

              </div>


              {/* ==============================
                  EMAIL
              ============================== */}

              <div className="support-field">

                <label htmlFor="email">
                  Email Address
                </label>

                <div className="support-input-wrapper">

                  <Mail
                    size={19}
                    className="support-input-icon"
                  />

                  <input
                    id="email"
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="Enter your email address"
                    required
                  />

                </div>

              </div>


              {/* ==============================
                  SUBJECT
              ============================== */}

              <div className="support-field">

                <label htmlFor="subject">
                  Subject
                </label>

                <div className="support-input-wrapper">

                  <MessageSquare
                    size={19}
                    className="support-input-icon"
                  />

                  <input
                    id="subject"
                    type="text"
                    name="subject"
                    value={formData.subject}
                    onChange={handleChange}
                    placeholder="What can we help you with?"
                    required
                  />

                </div>

              </div>


              {/* ==============================
                  MESSAGE
              ============================== */}

              <div className="support-field">

                <label htmlFor="message">
                  Concern / Message
                </label>

                <AutoGrowTextarea
                  id="message"
                  name="message"
                  value={formData.message}
                  onChange={handleChange}
                  placeholder="Please describe your concern..."
                  rows="5"
                  required
                />

              </div>


              {/* ==============================
                  SUBMIT
              ============================== */}

              <button
                type="submit"
                className="support-submit-button"
              >
                Send Request
              </button>

            </form>

          )}


          {/* ==============================
              SUPPORT INFORMATION
          ============================== */}

          {!submitted && (

            <div className="support-information">

              <div className="support-information-line" />

              <p>
                For urgent system concerns, you may also contact
                an administrator through your official support
                channel.
              </p>

            </div>

          )}


          {/* ==============================
              BACK TO LOGIN
          ============================== */}

          <Link
            to="/"
            className="support-back-link"
          >
            <ArrowLeft size={16} />
            Back to Login
          </Link>

        </div>

      </div>
    
    </main>
    
    </>
  );
}