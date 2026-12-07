import { Outlet } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { NotificationProvider } from "../../context/NotificationContext.jsx";
import Sidebar from "./Sidebar.jsx";
import Topbar from "./Topbar.jsx";
import "./DashboardLayout.css";

export default function DashboardLayout() {
  const { token } = useAuth();

  return (
    <NotificationProvider key={token} token={token}>
      <div className="shell">
        <div className="frame">
          <Sidebar />
          <div className="main-col">
            <Topbar />
            <main className="content">
              <Outlet />
            </main>
          </div>
        </div>
      </div>
    </NotificationProvider>
  );
}