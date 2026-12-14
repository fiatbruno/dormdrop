
import { useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";

import { Flag, MessageSquareWarning, Users, LayoutGrid, Search, Menu, X } from "lucide-react";

import useMediaQuery from "../../hooks/useMediaQuery";
import useAuth from "../../hooks/useAuth";
import AdminLogout from "../AdminLogout";
import ProfileAvatar from "../ProfileAvatar/ProfileAvatar";
import "../../pages/Admin/AdminUserDetails.css";
import "./AdminLayout.css";

const navigation = [
  {
    label: "Overview",
    icon: LayoutGrid,
    to: "/admin/statistics",
    requiresAdmin: true,
  },
  {
    label: "Reports",
    icon: Flag,
    to: "/staff/reports",
  },
  {
    label: "Reported messages",
    icon: MessageSquareWarning,
    to: "/admin/message-reports",
  },
  {
    label: "Users",
    icon: Users,
    to: "/admin/users",
    requiresAdmin: true,
  },
];

export default function AdminLayout({
  children,
  breadcrumb = "Admin",
  search = "",
  onSearchChange,
  showSearch = true,
  showUsers = true,
}) {
  const { profilePictureUrl } = useAuth();
  const [sidebarOpen, setSidebarOpen] =
    useState(false);

  const isMobile = useMediaQuery("(max-width: 800px)");
  const openButton = useRef(null);
  const closeButton = useRef(null);

  const restoreFocus = useRef(false);

  useLayoutEffect(() => {
    if (isMobile && sidebarOpen) closeButton.current?.focus();
    if (isMobile && !sidebarOpen && restoreFocus.current) openButton.current?.focus();
    restoreFocus.current = false;
  }, [isMobile, sidebarOpen]);

  function closeSidebar() {
    restoreFocus.current = true;
    setSidebarOpen(false);
  }

  const memberSearch = showSearch && (
    <search className="admin-search">
      <Search size={17} aria-hidden="true" />
      <input
        type="search"
        placeholder="Search members by name or email"
        value={search}
        onChange={(event) => onSearchChange?.(event.target.value)}
        aria-label="Search members by name or email"
        readOnly={!onSearchChange}
      />
    </search>
  );

  return (
    <div className="admin-page">
      <aside
        id="admin-sidebar"
        aria-label="Administration"
        inert={isMobile && !sidebarOpen}
        onKeyDown={(event) => {
          if (isMobile && event.key === "Escape") closeSidebar();
        }}
        className={`admin-sidebar ${
          sidebarOpen ? "admin-sidebar-open" : ""
        }`}
      >
        <div className="admin-brand">
          <Link
            to={showUsers ? "/admin/statistics" : "/staff/reports"}
            className="admin-brand-link"
            aria-label="DormDrop administration"
          >
            <strong>DormDrop</strong>
          </Link>

          <button
            type="button"
            className="admin-mobile-close"
            ref={closeButton}
            onClick={closeSidebar}
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        <div className="admin-campus">
          <small>AUGUSTANA COLLEGE</small>
          <p>Campus administration</p>
          <span>Moderation workspace</span>
        </div>

        <p className="admin-nav-label">
          WORKSPACE
        </p>

        <nav
          className="admin-navigation"
          aria-label="Admin navigation"
        >
          {navigation
            .filter((item) => showUsers || !item.requiresAdmin)
            .map(({ label, icon: Icon, to }) => (
              <NavLink
                key={to}
                to={to}
                onClick={closeSidebar}
                className={({ isActive }) =>
                  `admin-nav-item ${
                    isActive ? "selected" : ""
                  }`
                }
              >
                <Icon size={17} />
                <span>{label}</span>
              </NavLink>
            ))}
        </nav>

        <div className="admin-sidebar-footer">
          <strong>Campus workspace</strong>
          <span>Keep your community safe.</span>
          <AdminLogout />
        </div>
      </aside>

      <div className="admin-main" inert={isMobile && sidebarOpen}>
        <header className="admin-topbar">
          <button
            type="button"
            className="admin-menu-button"
            ref={openButton}
            aria-controls="admin-sidebar"
            onClick={() =>
              setSidebarOpen(true)
            }
            aria-label="Open sidebar"
            aria-expanded={sidebarOpen}
          >
            <Menu size={22} />
          </button>

          <div className="admin-breadcrumb">
            {breadcrumb}
          </div>

          {!isMobile && memberSearch}

          <div className="admin-top-actions">
            <Link to="/home">
              View marketplace
            </Link>

            <Link to="/profile" aria-label="Your profile">
              <ProfileAvatar
                photoUrl={profilePictureUrl}
                className="admin-avatar"
                alt=""
                fallback={<span aria-hidden="true">AD</span>}
              />
            </Link>
          </div>

          {isMobile && memberSearch}
        </header>

        <main id="main-content" tabIndex={-1} className="admin-content">
          {children}
        </main>
      </div>
    </div>
  );
}
