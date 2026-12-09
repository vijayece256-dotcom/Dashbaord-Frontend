import { useMemo } from "react";
import {
  NavLink,
  useNavigate,
} from "react-router-dom";
import { API_BASE_URL } from "../../config/env.js";
import { EMPLOYEE_DETAILS_FEATURE, featureDisplayName } from "../../utils/featureNames.js";

import {
  LayoutDashboard,
  ListChecks,
  FolderKanban,
  Users,
  BarChart3,
  Settings,
  LogOut,
  Kanban,
  Megaphone,
  Bell,
} from "lucide-react";

import { useBoards } from "../../context/BoardsContext.jsx";
import { useAuth } from "../../context/AuthContext.jsx";

import { useNotifications } from "../../context/NotificationContext.jsx";
import "./Sidebar.css";

const menu = [
  {
    to: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    alwaysVisible: true,
  },
  {
    to: "/tasks",
    label: "Tasks",
    icon: ListChecks,
    feature: "tasks",
  },
  {
    to: "/projects",
    label: "Projects",
    icon: FolderKanban,
    feature: "projects",
  },
  {
    to: "/employee-details",
    label: EMPLOYEE_DETAILS_FEATURE,
    icon: Users,
    feature: "team",
  },
  {
    to: "/analytics",
    label: "Analytics",
    icon: BarChart3,
    feature: "analytics",
  },
];

const normalize = (value) =>
  String(value ?? "").trim().toLowerCase();

const getFeatureNames = (item) =>
  typeof item === "object"
    ? [item?.featureName, item?.name, item?.featureCode, item?.code, item?.key]
    : [item];

function hasFeatureAccess(user, feature) {
  if (!user) return false;

  const permissions = user.permissions ?? {};
  const featureAccess = Array.isArray(user.featureAccess)
    ? user.featureAccess
    : [];

  if (permissions[feature]?.view === true) {
    return true;
  }

  return featureAccess.some(
    (item) => getFeatureNames(item).some((name) => normalize(featureDisplayName(name)) === normalize(featureDisplayName(feature)))
  );
}

export default function Sidebar() {
  const { unread } = useNotifications();
  const navigate = useNavigate();

  const {
    boards = [],
    usesProjectBoards,
    boardTeamsLoading,
    boardTeamsError,
  } = useBoards();

  const auth = useAuth();

  const {
    logout,
    token,
    isAdmin,
  } = auth;

  const currentUser =
    auth.currentUser ??
    auth.user ??
    auth.employee ??
    auth.profile ??
    null;
  const isReportingManager =
    currentUser?.isReportingManager === true ||
    [currentUser?.role, currentUser?.userType].some(
      (role) => normalize(role).replace(/[\s_-]/g, "") === "reportingmanager"
    );
  const canViewEmployeeDetails = currentUser?.isReportingManager === true &&
    normalize(currentUser?.userType ?? currentUser?.role) === "employee";
  const totalTasks = useMemo(
    () =>
      boards.reduce(
        (total, board) =>
          total + (board.tasks?.length ?? 0),
        0
      ),
    [boards]
  );

  // Derive the links from the latest auth state on every render so a login
  // or restored session updates the menu without waiting for a side effect.
  const visibleMenu = isAdmin
    ? menu
    : !currentUser
      ? []
      : menu.filter((item) => item.alwaysVisible ||
        (item.feature === "team" && canViewEmployeeDetails) ||
        hasFeatureAccess(currentUser, item.feature));

  const boardViewAllowed =
    usesProjectBoards ||
    isAdmin || isReportingManager ||
    boards.length > 0 ||
    hasFeatureAccess(currentUser, "boards");

  const handleLogout = async () => {
    try {
      await fetch(`${API_BASE_URL}/v1/auth/logout`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
    } catch {
      // Sign out locally even if the API call fails.
    }

    logout();
    navigate("/login");
  };

  return (
    <aside className="sidebar">
      <div className="brand">Baluns Technologies</div>

      <p className="menu-label">MENU</p>

      <nav className="nav">
        {visibleMenu.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to}>
            <Icon size={20} />
            <span>{label}</span>

            {to === "/tasks" && (
              <span className="badge">{totalTasks}</span>
            )}
          </NavLink>
        ))}
      </nav>

      {boardViewAllowed && (
        <div className="boards-section">
          <div className="boards-head">
            <p className="menu-label">{usesProjectBoards ? "PROJECT BOARDS" : "TEAM BOARDS"}</p>

          </div>

          {boards.length === 0 ? (
            <p className="boards-empty">
              {boardTeamsLoading
                ? "Loading boards..."
                : boardTeamsError || (usesProjectBoards ? "No projects assigned." : "No team boards available.")}
            </p>
          ) : (
            <nav className="nav boards-list">
              {boards.map((board) => (
                <div
                  key={board.id}
                  className="sidebar-board-row"
                >
                  <NavLink to={`/boards/${board.id}`}>
                    <Kanban size={20} />
                    <span className="board-name" title={board.name}>
                      {board.name}
                    </span>
                  </NavLink>

                </div>
              ))}
            </nav>
          )}
        </div>
      )}

      <div className="sidebar-bottom">
        <p className="menu-label">GENERAL</p>

        <nav className="nav">
          <NavLink to="/announcements">
            <Megaphone size={20} />
            <span>Announcements</span>
          </NavLink>

          <NavLink to="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
            <Bell size={20} />
            <span>Notifications</span>
            {unread > 0 && <span className="sidebar-notification-count" aria-hidden="true">{unread}</span>}
          </NavLink>

          <NavLink to="/settings">
            <Settings size={20} />
            Settings
          </NavLink>

          <button
            type="button"
            className="nav-btn"
            onClick={handleLogout}
          >
            <LogOut size={20} />
            Logout
          </button>
        </nav>
      </div>

    </aside>
  );
}
