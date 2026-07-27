import { Search } from "lucide-react";
import dotrLogo from "../assets/Department_of_Transportation_(DOTr).png";
import menuicon from "../assets/menu-icon.png";
import "../styles/components/Navbar.css";


export default function Navbar({ toggleSidebar }) {
  return (
    <header className="navbar">

      {/* Left Side */}
      <div className="navbar-left">

        <button
          className="menu-button"
          onClick={toggleSidebar}
        >
      
          <img
          src={menuicon}
          alt="Menu"
          className="menu-icon"
        />
        </button>

        <img
          src={dotrLogo}
          alt="DOTr Logo"
          className="navbar-logo"
        />

        <h2 className="navbar-title">
          DOTr-Human Resource Information System
        </h2>

      </div>

      {/* Search */}

      <div className="navbar-center">

        
        <div className="search-box">

           <Search size={18} className="search-icon" />

            <input
              type="text"
              required
              placeholder=" "
            />
           

             <label>Search Employee</label>

        </div>

      </div>

      {/* Right Side */}

      <div className="navbar-right">

        <span className="admin-text">
           ADMIN
        </span>

      </div>
      

    </header>
  );
}