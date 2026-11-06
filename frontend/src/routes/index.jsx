import { createBrowserRouter, Navigate } from "react-router-dom";

import LoginPage from "../pages/LoginPage";
import Dashboard from "../pages/Dashboard";
import Employees from "../pages/Employees";
import EmployeeProfile from "../pages/EmployeeProfile";
import History from "../pages/History";
import UnderMaintenance from "../pages/UnderMaintenance";
import ResetPassword from "../pages/ResetPassword";
import ProfileSetting from "../pages/ProfileSetting";
import SettingsPage from "../pages/SettingsPage";
import SettingsComingSoon from "../pages/SettingsComingSoon";
import SettingsAbout from "../pages/SettingsAbout";
import SettingsRetirement from "../pages/SettingsRetirement";
import DisplaySettings from "../components/DisplaySettings";
import BackupRecoveryPage from "../pages/BackupRecoveryPage";
import ContactItSupport from "../pages/ContactItSupport";
import NotFound from "../pages/NotFound";
import ContractOfService from "../pages/ContractofService";
import ContractServiceProfile from "../pages/ContractServiceProfile";
import ArchivePage from "../pages/Archive";
import TrashBin from "../pages/TrashBin";
import Register from "../pages/Register";
import VerifyEmail from "../pages/VerifyEmail";

import PublicRoute from "../routes/publicroute";
import ProtectedRoute from "../routes/protectedroute";
import MainLayout from "../layout/mainlayout";

export const router = createBrowserRouter([

  // PUBLIC ROUTES

  {
    element: <PublicRoute />,
    children: [
      {
        path: "/",
        element: <LoginPage />,
      },
      
      {
        path: "/register",
        element: <Register />
      },

      {
        path: "/reset-password",
        element: <ResetPassword />,
      },

      // Landing page for the verification links inside account/verification emails
      {
        path: "/verify",
        element: <VerifyEmail />,
      },

      {
        path: "/contact-it-support",
        element: <ContactItSupport />,
      },

      {
        path: "/not-found",
        element: <NotFound />,
      },
    ],
  },

  // PROTECTED ROUTES

  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <MainLayout />,
        children: [
          // DASHBOARD
          {
            path: "/dashboard",
            element: <Dashboard />,
          },

          // EMPLOYEES
          {
            path: "/employees",
            element: <Employees />,
          },

          // EMPLOYEE PROFILE
          {
            path: "/employee/:id",
            element: <EmployeeProfile />,
          },


          // CONTRACT OF SERVICE
          
          {
            path: "/contract-of-service",
            element: <ContractOfService />,
         },

         {
            path: "contract-of-service/profile/:employeeId",
            element: <ContractServiceProfile />,
          },

          // ARCHIVE
          {
            path: "/archive",
            element: <ArchivePage />,
          },

          // TRASH BIN
          {
            path: "/trash-bin",
            element: <TrashBin />,
          },

          // HISTORY
          {
            path: "/history",
            element: <History />,
          },

          // SETTINGS — centralized settings page with a left-side category
          // navigation and a right-side content area. Nested routes keep
          // browser refresh and back/forward working for every category.
          {
            path: "/settings",
            element: <SettingsPage />,
            children: [
              {
                index: true,
                element: <Navigate to="backup-recovery" replace />,
              },
              {
                path: "backup-recovery",
                element: <BackupRecoveryPage />,
              },
              {
                path: "display",
                element: <DisplaySettings />,
              },
              {
                path: "security",
                element: (
                  <SettingsComingSoon
                    title="Security Settings"
                    description="Security-related configuration and access protection settings will be available here in a future update."
                    items={["Password Policy", "Session Management", "Login Security", "Access Control"]}
                  />
                ),
              },
              {
                path: "privacy",
                element: (
                  <SettingsComingSoon
                    title="Privacy Settings"
                    description="Privacy controls and personal information protection settings will be available here in a future update."
                    items={["Personal Data Protection", "Data Retention", "Privacy Controls", "Data Access Information"]}
                  />
                ),
              },
              {
                path: "system",
                element: (
                  <SettingsComingSoon
                    title="System Configuration"
                    description="General system configuration and administrative options will be available here in a future update."
                    items={["General System Settings", "Regional and Date Settings", "Application Configuration", "Maintenance Options"]}
                  />
                ),
              },
              {
                path: "retirement",
                element: <SettingsRetirement />,
              },
              {
                path: "notifications",
                element: (
                  <SettingsComingSoon
                    title="Notification Settings"
                    description="Notification preferences and automated notification configuration will be available here in a future update."
                    items={["Notification Preferences", "Automated Notifications", "Reminder Configuration", "Notification Delivery Settings"]}
                  />
                ),
              },
              {
                path: "about",
                element: <SettingsAbout />,
              },
            ],
          },

          // MY PROFILE (kept separate from Settings)
          {
            path: "/settings/profile-settings",
            element: <ProfileSetting />,
          },

          // UNDER MAINTENANCE
          {
            path: "/under-maintenance",
            element: <UnderMaintenance />,
          },

          // CATCH-ALL UNKNOWN ROUTES (logged in)
          // Rendered inside the layout so authenticated users
          // still get the 404 page instead of being bounced to
          // /dashboard by PublicRoute.
          {
            path: "*",
            element: <NotFound />,
          },
        ],
      },
    ],
  },

  // CATCH-ALL UNKNOWN ROUTES

  {
    path: "*",
    element: <Navigate to="/not-found" replace />,
  },
]);