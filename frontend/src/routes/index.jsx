import { createBrowserRouter, Navigate } from "react-router-dom";
import LoginPage from "../pages/LoginPage";
import Dashboard from "../pages/Dashboard";
import NotFound from "../pages/NotFound";

import PublicRoute from "../routes/publicroute";
import ProtectedRoute from "../routes/protectedroute";
import MainLayout from "../layout/mainlayout";
import Employees from "../pages/Employees";


export const router = createBrowserRouter([
  {
    element: <PublicRoute />,
    children: [
      {
        path: "/",
        element: <LoginPage />,
      },
    ],
  },

  // Protected Routes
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
            element: <Employees />
          },

          {
            path: "/not-found",
            element: <NotFound />,
          }

          // Add these when you create the pages
          // {
          //   path: "/employees",
          //   element: <Employees />,
          // },
          // {
          //   path: "/history",
          //   element: <History />,
          // },
          // {
          //   path: "/settings",
          //   element: <Settings />,
          // },

          
        ],
      },
    ],
  },

  // Catch all unknown routes
  {
    path: "*",
    element: <Navigate to="/" replace />,
  },
]);