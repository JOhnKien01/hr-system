import { createBrowserRouter, Navigate } from "react-router-dom";

import LoginPage from "../pages/LoginPage";
import Dashboard from "../pages/Dashboard";
import Employees from "../pages/Employees";
import PositionManagement from "../pages/PositionManagement";
import PlantillaPositionDetail from "../pages/PlantillaPositionDetail";
import PositionHistory from "../pages/PositionHistory";
import PositionHistoryDetail from "../pages/PositionHistoryDetail";
import EmployeeProfile from "../pages/EmployeeProfile";
import History from "../pages/History";
import UnderMaintenance from "../pages/UnderMaintenance";
import ResetPassword from "../pages/ResetPassword";
import ProfileSetting from "../pages/ProfileSetting";
import SettingsPage from "../pages/SettingsPage";
import SettingsComingSoon from "../pages/SettingsComingSoon";
import NotificationCenterPage from "../pages/NotificationCenterPage";
import SettingsSecurity from "../pages/SettingsSecurity";
import SettingsAbout from "../pages/SettingsAbout";
import SettingsRetirement from "../pages/SettingsRetirement";
import SettingsLeaveEntitlements from "../pages/SettingsLeaveEntitlements";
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

  // Password reset is reachable BOTH signed out and signed in: the emailed
  // link must still open the Set New Password form on a browser that already
  // holds a session (PublicRoute would otherwise bounce it to /dashboard and
  // the new password could never be set).
  {
    path: "/reset-password",
    element: <ResetPassword />,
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

          // POSITION MANAGEMENT
          {
            path: "/positions",
            element: <PositionManagement />,
          },

          // Dedicated full-page detail/edit view for one plantilla item.
          // Replaces the cramped editor modal in the Positions listing.
          {
            path: "/positions/detail/:plantillaId",
            element: <PlantillaPositionDetail />,
          },

          // Legacy URL retained: the original Position Title History listing.
          {
            path: "/position-history",
            element: <PositionHistory />,
          },

          // One plantilla item's dedicated history page. Reachable from the
          // listing only — deliberately not a sidebar entry.
          {
            path: "/position-history/:plantillaId",
            element: <PositionHistoryDetail />,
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

          // NOTIFICATION CENTER (dedicated page, not a Settings category)
          {
            path: "/notifications",
            element: <NotificationCenterPage />,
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
                element: <Navigate to="display" replace />,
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
                element: <SettingsSecurity />,
              },
              {
                path: "privacy",
                element: (
                  <SettingsComingSoon
                    title="Privacy"
                    description="Privacy controls and personal information protection settings will be available here in a future update."
                    items={["Personal Data Protection", "Data Retention", "Privacy Controls", "Data Access Information"]}
                  />
                ),
              },
              {
                path: "general-system",
                element: (
                  <SettingsComingSoon
                    title="General System Settings"
                    description="Global application preferences will be available here in a future update."
                  />
                ),
              },
              {
                path: "regional-date",
                element: (
                  <SettingsComingSoon
                    title="Regional & Date Settings"
                    description="Time zone, date format and regional preferences will be available here in a future update."
                  />
                ),
              },
              {
                path: "application-config",
                element: (
                  <SettingsComingSoon
                    title="Application Configuration"
                    description="Application-level configuration will be available here in a future update."
                  />
                ),
              },
              {
                path: "maintenance",
                element: (
                  <SettingsComingSoon
                    title="Maintenance Options"
                    description="Maintenance and system administration controls will be available here in a future update."
                  />
                ),
              },
              {
                // Old bookmarked URL; there was never a real page behind it.
                path: "system",
                element: <Navigate to="general-system" replace />,
              },
              {
                path: "retirement",
                element: <SettingsRetirement />,
              },
              {
                path: "leave-entitlements",
                element: <SettingsLeaveEntitlements />,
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