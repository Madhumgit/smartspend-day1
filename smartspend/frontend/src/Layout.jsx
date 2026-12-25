import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { getProfile, updateProfile } from "./entries";
import { applyTheme, currentTheme, getStoredTheme } from "./theme";
import { initialsOf, setCurrency, todayISO, prettyDate } from "./format.js";
import { pageKeyFromPath } from "./AssistantContext.jsx";
import {
  ChartIcon,
  CloseIcon,
  DashboardIcon,
  LogoutIcon,
  MenuIcon,
  MoonIcon,
  SparkIcon,
  SunIcon,
  UserIcon,
  WalletIcon,
} from "./icons.jsx";

const NAV = [
  { to: "/dashboard", key: "dashboard", label: "Dashboard", hint: "Overview", Icon: DashboardIcon },
  { to: "/expenses", key: "expenses", label: "Expenses & calculator", hint: "Calendar, entries, math", Icon: WalletIcon },
  { to: "/analysis", key: "analysis", label: "AI analysis", hint: "Weekly & monthly reports", Icon: ChartIcon },
  { to: "/profile", key: "profile", label: "Profile & memory", hint: "Goals and preferences", Icon: UserIcon },
];

const TITLES = {
  dashboard: { eyebrow: "Overview", title: "Dashboard" },
  expenses: { eyebrow: "Plan & calculate", title: "Expenses & calculator" },
  analysis: { eyebrow: "Reports", title: "AI analysis" },
  profile: { eyebrow: "Account", title: "Profile & memory" },
};

export default function Layout() {
  const location = useLocation();
  const pageKey = pageKeyFromPath(location.pathname);
  const [theme, setThemeState] = useState(() => currentTheme());
  const [me, setMe] = useState(null);
  const [drawer, setDrawer] = useState(false);

  const loadProfile = useCallback(() => {
    getProfile()
      .then((profile) => {
        setMe(profile);
        setCurrency(profile.currency);
        if (!getStoredTheme() && profile.theme) {
          applyTheme(profile.theme);
          setThemeState(profile.theme);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadProfile();
    const onRefresh = () => loadProfile();
    const onProfile = (event) => {
      const profile = event.detail || {};
      if (profile.currency) setCurrency(profile.currency);
      setThemeState(currentTheme());
      setMe(profile);
    };
    window.addEventListener("smartspend:refresh", onRefresh);
    window.addEventListener("smartspend:profile", onProfile);
    return () => {
      window.removeEventListener("smartspend:refresh", onRefresh);
      window.removeEventListener("smartspend:profile", onProfile);
    };
  }, [loadProfile]);

  useEffect(() => {
    setDrawer(false);
  }, [location.pathname]);

  useEffect(() => {
    document.body.classList.toggle("drawer-open", drawer);
    return () => document.body.classList.remove("drawer-open");
  }, [drawer]);

  const toggleTheme = async () => {
    const next = theme === "dark" ? "light" : "dark";
    applyTheme(next);
    setThemeState(next);
    try {
      const updated = await updateProfile({ theme: next });
      if (updated && updated.id) setMe(updated);
    } catch {
      /* the choice is still saved locally */
    }
  };

  const logout = () => {
    localStorage.removeItem("token");
    window.location.href = "/";
  };

  const title = TITLES[pageKey] || TITLES.dashboard;
  const name = me ? me.name : "";
  const initials = me ? me.avatar?.initials || initialsOf(me.name) : "…";

  return (
    <div className="app-shell">
      <aside className={`sidebar${drawer ? " is-open" : ""}`} aria-label="Primary navigation">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="26" height="26" fill="none">
              <rect x="3" y="7" width="26" height="19" rx="5" fill="currentColor" opacity=".16" />
              <path d="M3 11.5C3 9 5 7 7.5 7h17C27 7 29 9 29 11.5v1.5H3v-1.5Z" fill="currentColor" />
              <circle cx="16" cy="18.5" r="4.2" fill="currentColor" />
              <path d="M16 16.2v4.6M14 17.4h4M14 19.6h4" stroke="var(--surface-solid)" strokeWidth="1.1" strokeLinecap="round" />
            </svg>
          </span>
          <span className="brand-text">
            <strong>SmartSpend</strong>
            <small>Money, made clear.</small>
          </span>
          <button type="button" className="icon-btn sidebar-close" onClick={() => setDrawer(false)} aria-label="Close navigation">
            <CloseIcon />
          </button>
        </div>

        <nav className="side-nav">
          <span className="side-label">Workspace</span>
          {NAV.map(({ to, label, hint, Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => `nav-item${isActive ? " is-active" : ""}`}>
              <span className="nav-icon">
                <Icon />
              </span>
              <span className="nav-text">
                <strong>{label}</strong>
                <small>{hint}</small>
              </span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-note">
          <span className="sidebar-note-icon">
            <SparkIcon width={18} height={18} />
          </span>
          <div>
            <strong>Money Buddy</strong>
            <p>Voice-first help powered by Sarvam AI. Recordings are never stored.</p>
          </div>
        </div>
        <p className="sidebar-disclaimer">Educational guidance only. No guaranteed returns.</p>
      </aside>

      {drawer && <button type="button" className="sidebar-scrim" aria-label="Close navigation" onClick={() => setDrawer(false)} />}

      <div className="app-main">
        <header className="topbar">
          <button type="button" className="icon-btn menu-btn" onClick={() => setDrawer(true)} aria-label="Open navigation">
            <MenuIcon />
          </button>
          <div className="topbar-title">
            <span className="eyebrow">{title.eyebrow}</span>
            <h1>{title.title}</h1>
          </div>
          <div className="topbar-actions">
            <span className="topbar-date">{prettyDate(todayISO(), { weekday: true, short: true })}</span>
            <button
              type="button"
              className="theme-toggle"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "dark" ? "day" : "night"} mode`}
              title={`Switch to ${theme === "dark" ? "day" : "night"} mode`}
            >
              {theme === "dark" ? <SunIcon width={18} height={18} /> : <MoonIcon width={18} height={18} />}
              <span>{theme === "dark" ? "Day" : "Night"}</span>
            </button>
            <NavLink to="/profile" className="user-chip" aria-label="Open your profile">
              <span className="avatar" style={{ background: me?.avatar?.color || "var(--accent)" }}>
                {initials}
              </span>
              <span className="user-chip-text">
                <strong>{name || "Loading…"}</strong>
                <small>View profile</small>
              </span>
            </NavLink>
            <button type="button" className="icon-btn logout-btn" onClick={logout} aria-label="Log out" title="Log out">
              <LogoutIcon />
            </button>
          </div>
        </header>

        <main className="page" id="main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
