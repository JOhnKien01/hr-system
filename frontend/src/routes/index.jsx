import { createBrowserRouter, Navigate } from "react-router-dom";
import LoginPage from "../pages/LoginPage";
import Dashboard from "../pages/Dashboard";
import Employees from "../pages/Employees";
import History from "../pages/History";
import Settings from "../pages/Settings";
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
<<<<<<< HEAD
            element: <Employees />,
          },
          {
            path: "/history",
            element: <History />,
          },
          {
            path: "/settings",
            element: <Settings />,
          },
=======
            element: <Employees />
          },

>>>>>>> 760bb81cb11613483013349a169ab6701e695019
          {
            path: "/not-found",
            element: <NotFound />,
          }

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