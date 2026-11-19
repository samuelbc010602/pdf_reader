import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  lazy,
  memo,
  Suspense,
} from "react";

import Toolbar from "./components/toolbar/toolbar";
import CustomDocument from "./components/document/document";
import { apiFetch } from "./api";
import { useI18n } from "./i18n";
import DocProvider from "./DocProvider";
import { AuthContext, NavigationContext } from "./contexts";

// Loaded on first use (keeps the editor's first load small).
const loadLogin = () => import("./components/auth/Login");
const Login = lazy(loadLogin);
// memo: App re-renders on login/navigation; these pages only need to
// re-render when their own props or contexts change.
const Dashboard = lazy(() =>
  import("./components/dashboard/dashboard").then((m) => ({ default: memo(m.default) }))
);
const Profile = lazy(() =>
  import("./components/profile/Profile").then((m) => ({ default: memo(m.default) }))
);

import {
  DEV_MODE,
  DEV_USER,
} from "@/config/devConfig";

import "./App.css";

// --------------------------------------------------
// App
// --------------------------------------------------

// Shown while a lazily loaded page (dashboard, profile) is fetched.
function PageLoading() {
  return <div className="page-loading" role="status" aria-live="polite" />;
}

function App() {
  // (Guest contract links, /contract-access/<token>, are routed in main.jsx.)

  // (Document state lives in DocProvider, so editing a document never
  // re-renders App.)

  // --------------------------------------------------
  // Navigation state
  // --------------------------------------------------

  const [requestedPage, setActivePage] = useState("editor");
  const [dashboardVisited, setDashboardVisited] = useState(false);

  // The login window is small and opened often: fetch its code once the
  // browser is idle so it opens instantly.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 1500));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const id = idle(() => loadLogin());
    return () => cancel(id);
  }, []);
  const [showLogin, setShowLogin] = useState(false);

  // --------------------------------------------------
  // Authentication state
  // --------------------------------------------------

  const [user, setUser] = useState(
    DEV_MODE ? DEV_USER : null
  );

  // False until we know whether the browser still has a valid login
  // (session or "remember me" cookie). Avoids flashing the login window.
  const [authChecked, setAuthChecked] = useState(DEV_MODE);

  // Restore the logged-in user when the app is opened again.
  useEffect(() => {
    if (DEV_MODE) return undefined;

    let active = true;

    apiFetch("/api/me")
      .then((me) => {
        if (active) setUser(me);
      })
      .catch(() => {
        // 401: not logged in (or the cookie expired).
      })
      .finally(() => {
        if (active) setAuthChecked(true);
      });

    return () => {
      active = false;
    };
  }, []);

  // Pages that need a user fall back to the editor when there is none
  // (logged out, session expired), so the screen is never blank.
  const activePage =
    !user && (requestedPage === "dashboard" || requestedPage === "profile")
      ? "editor"
      : requestedPage;

  if (activePage === "dashboard" && !dashboardVisited) {
    setDashboardVisited(true);
  }

  // Site language: the user's saved language, English when logged out.
  const { setLanguage } = useI18n();

  useEffect(() => {
    setLanguage(user?.language || "en");
  }, [user?.language, setLanguage]);

  // A page that needs a login (dashboard, profile) is only shown once the
  // user is logged in. Until then it waits here; cancelling the login
  // forgets it, so the user stays where they were (no blank page).
  const [pageAfterLogin, setPageAfterLogin] = useState(null);

  // A page that needs a login was opened before the login check finished.
  const [pendingAuthPage, setPendingAuthPage] = useState(false);

  useEffect(() => {
    if (authChecked && pendingAuthPage) {
      setPendingAuthPage(false);
      if (user) {
        if (pageAfterLogin) setActivePage(pageAfterLogin);
        setPageAfterLogin(null);
      } else {
        setShowLogin(true);
      }
    }
  }, [authChecked, pendingAuthPage, user, pageAfterLogin]);

  // --------------------------------------------------
  // Navigation helpers
  // --------------------------------------------------

  const navigateTo = useCallback(
    (page, options = {}) => {
      if (options.requiresAuth && !user) {
        // Show the page after a successful login, not before.
        setPageAfterLogin(page);
        if (authChecked) setShowLogin(true);
        else setPendingAuthPage(true);
        return;
      }

      setActivePage(page);
    },
    [user, authChecked]
  );

  const requestLogin = useCallback(() => {
    if (!user) {
      if (authChecked) setShowLogin(true);
      else setPendingAuthPage(true);
      return false;
    }

    return true;
  }, [user, authChecked]);

  const goToEditor = useCallback(() => navigateTo("editor"), [navigateTo]);

  // --------------------------------------------------
  // Login event listener
  // --------------------------------------------------

  useEffect(() => {
    const openLogin = () => {
      setShowLogin(true);
    };

    window.addEventListener("open-login", openLogin);

    return () => {
      window.removeEventListener("open-login", openLogin);
    };
  }, []);

  // --------------------------------------------------
  // Context providers
  // --------------------------------------------------

  const auth = useMemo(() => ({ user, setUser }), [user]);

  const navigation = useMemo(
    () => ({ activePage, navigateTo, showLogin, setShowLogin, requestLogin }),
    [activePage, navigateTo, showLogin, requestLogin]
  );

  return (
    <AuthContext.Provider value={auth}>
      <NavigationContext.Provider value={navigation}>
        {/* ------------------------------------------ */}
        {/* Editor */}
        {/* ------------------------------------------ */}

        <DocProvider>
          <EditorPage visible={activePage === "editor"} />
        </DocProvider>

        {/* ------------------------------------------ */}
        {/* Dashboard */}
        {/* ------------------------------------------ */}

        {/* Mounted on first visit, then kept (hidden) to preserve its state. */}
        {dashboardVisited && (
          <div
            style={{
              display: activePage === "dashboard" ? "block" : "none",
            }}
          >
            <Suspense fallback={<PageLoading />}>
              <Dashboard onCancel={goToEditor} />
            </Suspense>
          </div>
        )}

        {/* ------------------------------------------ */}
        {/* Profile */}
        {/* ------------------------------------------ */}

        {activePage === "profile" && user && (
          <Suspense fallback={<PageLoading />}>
            <Profile onClose={goToEditor} />
          </Suspense>
        )}

        {/* ------------------------------------------ */}
        {/* Login modal */}
        {/* ------------------------------------------ */}

        {/* Overlay and card inside one Suspense boundary, so they appear
            together (no empty backdrop while the code loads). */}
        {showLogin && (
          <Suspense fallback={null}>
            <div className="login-overlay">
              <Login
                onLogin={(loggedInUser) => {
                  setUser(loggedInUser);
                  setShowLogin(false);
                  if (pageAfterLogin) setActivePage(pageAfterLogin);
                  setPageAfterLogin(null);
                }}
                onCancel={() => {
                  setShowLogin(false);
                  setPageAfterLogin(null);
                }}
              />
            </div>
          </Suspense>
        )}
      </NavigationContext.Provider>
    </AuthContext.Provider>
  );
}

// The editor (toolbar + document). Memoized so App re-renders (login,
// navigation) don't reach it; its children re-render from their contexts.
const EditorPage = memo(function EditorPage({ visible }) {
  return (
    <div style={{ display: visible ? "block" : "none" }}>
      <div className="app-container">
        <div className="toolbar-container">
          <Toolbar />
        </div>

        <div className="content-container">
          <CustomDocument />
        </div>
      </div>
    </div>
  );
});

export default App;
