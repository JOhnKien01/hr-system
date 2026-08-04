import { createBrowserRouter, Navigate } from "react-router-dom";

import LoginPage from "../pages/LoginPage";
import Dashboard from "../pages/Dashboard";
import Employees from "../pages/Employees";
import EmployeeProfile from "../pages/EmployeeProfile";
import History from "../pages/History";
import Settings from "../pages/Settings";
import UnderMaintenance from "../pages/UnderMaintenance";
import ResetPassword from "../pages/Resetpassword";
import DropdownOptionsPage from "../pages/DropdownOptionPage";
import BackupRecoveryPage from "../pages/BackupRecoveryPage";
import ContactItSupport from "../pages/ContactItSupport";
import NotFound from "../pages/NotFound";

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
        path: "/reset-password",
        element: <ResetPassword />,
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

          {
            path: "/dashboard",
            element: <Dashboard />,
          },
          {
            path: "/employees",
            element: <Employees />,
          },
          {
            path: "/employee/:id",
            element: <EmployeeProfile />,
          },
          {
            path: "/history",
            element: <History />,
          },
          {
            path: "/settings",
            element: <Settings />,

            children: [

              {
                index: true,
                element: (
                  <Navigate
                    to="dropdown-options"
                    replace
                  />
                ),
              },

              {
                path: "dropdown-options",
                element: <DropdownOptionsPage />,
              },

              {
                path: "backup-recovery",
                element: <BackupRecoveryPage />,
              },

            ],
          },

          // UNDER MAINTENANCE
    
          {
            path: "/under-maintenance",
            element: <UnderMaintenance />,
          },

        ],
      },

    ],
  },

  {
    path: "*",
    element: <Navigate to="/not-found" replace />,
  },

]);