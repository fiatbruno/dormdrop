
import {
  Navigate,
  Outlet,
  useLocation,
} from "react-router-dom";

import useAuth from "../hooks/useAuth";

export default function AdminProtectedRoute() {
  const location = useLocation();

  const {
    isAuthenticated,
    isAdmin,
    adminChecking,
  } = useAuth();

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        state={{
          from: `${location.pathname}${location.search}${location.hash}`,
        }}
        replace
      />
    );
  }

  if (adminChecking) {
    return (
      <main id="main-content" tabIndex={-1} className="admin-loading">
        <p role="status">Verifying administrator access...</p>
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <main id="main-content" tabIndex={-1} className="admin-loading">
        <h1>Access denied</h1>
        <p role="alert">Your account does not have administrator access.</p>
      </main>
    );
  }

  return <Outlet />;
}
