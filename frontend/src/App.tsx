import { BrowserRouter, Routes, Route, Outlet, useLocation } from "react-router-dom";
import { Suspense, lazy, useEffect } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { Link } from "react-router-dom";
import { ArrowLeft, FolderSearch } from "lucide-react";
import classNames from "classnames";

import { Header } from "./components/Header";
import { Home } from "./pages/Home";
import { FlowList } from "./components/FlowList";
import { FlowView } from "./pages/FlowView";
import { DiffView } from "./pages/DiffView";
import { CommandPalette } from "./components/CommandPalette";
import { ShortcutsModal } from "./components/ShortcutsModal";
import { LotusMark } from "./components/Logo";
import { useAppDispatch, useAppSelector } from "./store";
import { setSidebarOpen } from "./store/ui";

const Corrie = lazy(() =>
  import("./components/Corrie").then((m) => ({ default: m.Corrie }))
);

function RouteFallback() {
  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-dim">
        <span className="status-dot" />
        loading module
      </div>
    </div>
  );
}

function App() {
  useHotkeys("esc", () => (document.activeElement as HTMLElement)?.blur(), {
    enableOnFormTags: true,
  });
  return (
    <BrowserRouter>
      <Shell>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<Home />} />
            <Route
              path="flow/:id"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <FlowView />
                </Suspense>
              }
            />
            <Route
              path="diff/:id?"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <DiffView />
                </Suspense>
              }
            />
            <Route
              path="corrie/"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <Corrie />
                </Suspense>
              }
            />
          </Route>
          <Route path="*" element={<PageNotFound />} />
        </Routes>
      </Shell>
    </BrowserRouter>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const theme = useAppSelector((s) => s.ui.theme);
  const sidebarOpen = useAppSelector((s) => s.ui.sidebarOpen);
  const dispatch = useAppDispatch();
  const location = useLocation();

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark", "light");
    root.classList.add(theme);
    window.localStorage.setItem("lotus.theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute("content", theme === "dark" ? "#070806" : "#edeef2");
  }, [theme]);

  useEffect(() => {
    if (location.pathname !== "/" && window.innerWidth < 1024) {
      dispatch(setSidebarOpen(false));
    }
  }, [location.pathname, dispatch]);

  return (
    <>
      <div className="grid h-full grid-rows-[56px_1fr] lg:grid-cols-[minmax(360px,420px)_1fr]">
        <Header />
        {children}
      </div>
      <CommandPalette />
      <ShortcutsModal />
    </>
  );
}

function Layout() {
  const sidebarOpen = useAppSelector((s) => s.ui.sidebarOpen);
  return (
    <>
      <aside
        className={classNames(
          "min-h-0 overflow-hidden border-r border-line bg-surface/40",
          sidebarOpen ? "block" : "hidden",
          "lg:col-start-1 lg:row-start-2 lg:block"
        )}
      >
        <Suspense fallback={<RouteFallback />}>
          <FlowList />
        </Suspense>
      </aside>
      <main
        className={classNames(
          "min-h-0 overflow-auto",
          sidebarOpen ? "hidden lg:block" : "block",
          "lg:col-start-2 lg:row-start-2"
        )}
      >
        <Outlet />
      </main>
    </>
  );
}

function PageNotFound() {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-5 bg-bg px-6 text-center">
      <LotusMark className="h-14 w-14 text-gold" />
      <div className="font-display text-6xl tracking-[0.2em] text-fg">404</div>
      <p className="max-w-sm text-sm leading-relaxed text-muted">
        This page drifted away. The traffic is still waiting in the analyzer.
      </p>
      <Link to="/" className="btn btn-accent">
        <ArrowLeft size={14} /> Back to the dashboard
      </Link>
      <div className="mt-2 flex items-center gap-2 text-dim">
        <FolderSearch size={14} />
        <span className="micro">Lotus / not found</span>
      </div>
    </div>
  );
}

export default App;
