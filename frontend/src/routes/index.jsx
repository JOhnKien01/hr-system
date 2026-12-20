import { createBrowserRouter, Navigate, Outlet } from "react-router-dom";
import RouteErrorFallback from "../components/RouteErrorFallback";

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
import SettingsConfiguration from "../pages/SettingsConfiguration";
import SettingsRetirement from "../pages/SettingsRetirement";
import SettingsAutoFill from "../pages/SettingsAutoFill";
import SettingsLeaveEntitlements from "../pages/SettingsLeaveEntitlements";
import DisplaySettings from "../components/account/DisplaySettings";
import BackupRecoveryPage from "../pages/BackupRecoveryPage";
import ContactItSupport from "../pages/ContactItSupport";
import NotFound from "../pages/NotFound";
import AdminUsersPage from "../pages/AdminUsersPage";
import UserPermissionsPage from "../pages/UserPermissionsPage";
import ContractOfService from "../pages/ContractofService";
import ContractServiceProfile from "../pages/ContractServiceProfile";
import ArchivePage from "../pages/Archive";
import TrashBin from "../pages/TrashBin";
import Register from "../pages/Register";
import VerifyEmail from "../pages/VerifyEmail";

import PublicRoute from "../routes/publicroute";
import ProtectedRoute from "../routes/protectedroute";
import AdminRoute from "../routes/adminroute";
import MainLayout from "../layout/mainlayout";
import RequirePermission from "../components/ui/RequirePermission";

export const router = createBrowserRouter([
  {
    element: <Outlet />,
    errorElement: <RouteErrorFallback />,
    children: [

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
            element: (
              <RequirePermission module="employees" action="view" pageName="Dashboard">
                <Dashboard />
              </RequirePermission>
            ),
          },

          // EMPLOYEES
          {
            path: "/employees",
            element: (
              <RequirePermission module="employees" action="view" pageName="Employee Records">
                <Employees />
              </RequirePermission>
            ),
          },

          // POSITION MANAGEMENT
          {
            path: "/positions",
            element: (
              <RequirePermission module="plantilla" action="view" pageName="Positions">
                <PositionManagement />
              </RequirePermission>
            ),
          },

          // Dedicated full-page detail/edit view for one plantilla item.
          // Replaces the cramped editor modal in the Positions listing.
          {
            path: "/positions/detail/:plantillaId",
            element: (
              <RequirePermission module="plantilla" action="view" pageName="Positions">
                <PlantillaPositionDetail />
              </RequirePermission>
            ),
          },

          // Legacy URL retained: the original Position Title History listing.
          {
            path: "/position-history",
            element: (
              <RequirePermission module="plantilla" action="view" pageName="Position History">
                <PositionHistory />
              </RequirePermission>
            ),
          },

          // One plantilla item's dedicated history page. Reachable from the
          // listing only — deliberately not a sidebar entry.
          {
            path: "/position-history/:plantillaId",
            element: (
              <RequirePermission module="plantilla" action="view" pageName="Position History">
                <PositionHistoryDetail />
              </RequirePermission>
            ),
          },

          // EMPLOYEE PROFILE
          {
            path: "/employee/:id",
            element: (
              <RequirePermission module="employees" action="view" pageName="Employee Profile">
                <EmployeeProfile />
              </RequirePermission>
            ),
          },


          // CONTRACT OF SERVICE
          
          {
            path: "/contract-of-service",
            element: (
              <RequirePermission module="contracts" action="view" pageName="Contract of Service">
                <ContractOfService />
              </RequirePermission>
            ),
         },

         {
            path: "contract-of-service/profile/:employeeId",
            element: (
              <RequirePermission module="contracts" action="view" pageName="Contract of Service Profile">
                <ContractServiceProfile />
              </RequirePermission>
            ),
          },

          // ARCHIVE
          {
            path: "/archive",
            element: (
              <RequirePermission
                checks={[
                  { module: "employees", action: "view" },
                  { module: "contracts", action: "view" },
                ]}
                pageName="Archive"
              >
                <ArchivePage />
              </RequirePermission>
            ),
          },

          // TRASH BIN
          {
            path: "/trash-bin",
            element: (
              <RequirePermission
                checks={[
                  { module: "employees", action: "view" },
                  { module: "contracts", action: "view" },
                ]}
                pageName="Trash Bin"
              >
                <TrashBin />
              </RequirePermission>
            ),
          },

          // HISTORY
          {
            path: "/history",
            element: (
              <RequirePermission module="system" action="historyView" pageName="History">
                <History />
              </RequirePermission>
            ),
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
              // Admin-only: the API answers 403 for everyone else, so send
              // non-admins away instead of rendering a dead page.
              {
                element: <AdminRoute />,
                children: [
                  {
                    path: "backup-recovery",
                    element: <BackupRecoveryPage />,
                  },
                  {
                    path: "configuration",
                    element: <SettingsConfiguration />,
                  },
                ],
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
                // Old bookmarked URL; redirect to the default Settings page.
                path: "system",
                element: <Navigate to="display" replace />,
              },
              {
                path: "retirement",
                                  element: (
                    <RequirePermission
                      module="settings"
                      action="retirementView"
                      pageName="Retirement & Archiving"
                      className="access-denied--settings"
                    >
                      <SettingsRetirement />
                    </RequirePermission>
                  ),
              },
              {
                path: "auto-fill",
                element: (
                  <RequirePermission
                    module="settings"
                    action="exportDefaultsView"
                    pageName="Export Auto Fill"
                    className="access-denied--settings"
                  >
                    <SettingsAutoFill />
                  </RequirePermission>
                ),
              },
              {
                path: "leave-entitlements",
                element: (
                  <RequirePermission
                    module="settings"
                    action="leaveEntitlementsView"
                    pageName="Leave Entitlements"
                    className="access-denied--settings"
                  >
                    <SettingsLeaveEntitlements />
                  </RequirePermission>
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

          // ADMIN-ONLY ROUTES (admins only; non-admins are redirected to /dashboard)
          {
            element: <AdminRoute />,
            children: [
              {
                path: "/admin",
                element: <AdminUsersPage />,
              },
              {
                path: "/admin/users/:id/permissions",
                element: <UserPermissionsPage />,
              },
            ],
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
    ],
  },
]);