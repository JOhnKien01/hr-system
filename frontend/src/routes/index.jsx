import { createBrowserRouter, Navigate } from "react-router-dom";

import LoginPage from "../pages/LoginPage";
import Dashboard from "../pages/Dashboard";
import Employees from "../pages/Employees";
import EmployeeProfile from "../pages/EmployeeProfile";
import History from "../pages/History";
import UnderMaintenance from "../pages/UnderMaintenance";
import ResetPassword from "../pages/ResetPassword";
import ProfileSetting from "../pages/ProfileSetting";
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

          // SETTINGS — the standalone landing page is retired; appearance
          // preferences live at /settings/display, reached from the account
          // dropdown. The old URL redirects so existing links keep working.
          {
            path: "/settings",
            element: <Navigate to="/settings/display" replace />,
          },

          // BACKUP & RECOVERY
          {
            path: "/settings/profile-settings",
            element: <ProfileSetting />,
          },

          {
            path: "/settings/display",
            element: <DisplaySettings />,
          },

          {
            path: "/settings/backup-recovery",
            element: <BackupRecoveryPage />,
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