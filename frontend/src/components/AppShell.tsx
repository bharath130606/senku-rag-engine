import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { Brand } from "./Brand";
import "../shell.css";

export type Page = "home" | "analyzer" | "generator" | "tutor" | "courses" | "roadmaps" | "practice" | "assessments";

const destinations: { id: Page; name: string; upcoming?: boolean }[] = [
  { id: "home", name: "Home" },
  { id: "analyzer", name: "Skill Analyzer" },
  { id: "generator", name: "Course Generator" },
  { id: "tutor", name: "AI Tutor" },
  { id: "courses", name: "My Courses" },
  { id: "roadmaps", name: "Role Roadmaps" },
  { id: "practice", name: "Practice Arena", upcoming: true },
  { id: "assessments", name: "Assessments", upcoming: true },
];
const paths = {
  home: "m3 10 9-7 9 7M5.5 9v11h5v-6h3v6h5V9",
  analyzer: "M4 19v-6m5 6V8m5 11V4m5 15v-9",
  generator: "m3 8 9-5 9 5-9 5-9-5Zm0 4 9 5 9-5m-18 4 9 5 9-5",
  tutor: "M4 4h16v13H9l-5 4V4Zm4 6h1m3 0h1m3 0h1",
  courses: "M3 5.5q5.3-2 9 1 3.7-3 9-1V19q-5.3-2-9 1-3.7-3-9-1V5.5Zm9 1V20",
  roadmaps: "M6 7v9m1-4h8a3 3 0 0 0 3-3V7M8 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM8 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM20 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  practice: "m8.5 7-5 5 5 5m7-10 5 5-5 5M13.8 5l-3.6 14",
  assessments: "M8 5H5.5v15h13V5H16m-7-1h6v4H9V4Zm-1 10 2.5 2.5L16 11",
  collapse: "M4 4h16v16H4zM9 4v16m7-12-3.5 4 3.5 4",
  expand: "M4 4h16v16H4zM9 4v16m4-12 3.5 4-3.5 4",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "m6 6 12 12M18 6 6 18",
} as const;

function ShellIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={paths[name]} />
    </svg>
  );
}

function SidebarArt() {
  return (
    <svg className="sidebar-art" viewBox="0 0 240 170" fill="none" aria-hidden="true" focusable="false">
      <circle cx="140" cy="142" r="79" fill="var(--nav-planet)" />
      <g transform="rotate(-25 139 124)" stroke="var(--nav-orbit)">
        <ellipse cx="139" cy="124" rx="122" ry="24" strokeWidth="1.4" />
        <ellipse cx="139" cy="124" rx="135" ry="33" opacity=".32" strokeDasharray="3 5" />
      </g>
      <g fill="var(--nav-orbit)">
        <path d="m37 42 1.2 4.2 4.2 1.2-4.2 1.1-1.2 4.3-1.1-4.3-4.3-1.1 4.3-1.2Z" />
        <circle cx="75" cy="22" r="1.5" /><circle cx="222" cy="45" r="1.2" />
      </g>
      <circle cx="48" cy="147" r="3.3" fill="var(--lime)" />
    </svg>
  );
}

type Navigate = (next: Page) => void;

function followLink(event: MouseEvent<HTMLAnchorElement>, next: Page, navigate: Navigate) {
  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(next);
}

function Navigation({ page, onNavigate, id }: { page: Page; onNavigate: Navigate; id: string }) {
  return (
    <nav aria-label="Main navigation" id={id} className="orbit-nav">
      {destinations.map(({ id: destination, name, upcoming }) => (
        <a
          key={destination}
          href={`#${destination}`}
          className="orbit-link"
          aria-label={upcoming ? `${name} Coming Soon` : name}
          aria-current={destination === page ? "page" : undefined}
          onClick={(event) => followLink(event, destination, onNavigate)}
        >
          <ShellIcon name={destination} />
          <span className="orbit-link-copy">{name}{upcoming && <> <small>Coming Soon</small></>}</span>
          <span className="rail-tooltip" aria-hidden="true">{name}{upcoming && " · Coming Soon"}</span>
        </a>
      ))}
    </nav>
  );
}

function BrandLink({ onNavigate, inverse }: { onNavigate: Navigate; inverse?: boolean }) {
  return (
    <a className="orbit-brand-link" href="#home" aria-label="Arizon home"
      onClick={(event) => followLink(event, "home", onNavigate)}>
      <Brand inverse={inverse} />
    </a>
  );
}

const sidebarKey = "arizon:ui:sidebar:v1";
const wideQuery = "(min-width: 1280px)";
const readWide = () => window.matchMedia(wideQuery).matches;
function observeWide(onChange: () => void) {
  const query = window.matchMedia(wideQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
function readDesktopRail() {
  try { return localStorage.getItem(sidebarKey) === "collapsed"; }
  catch { return false; }
}

function containTab(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== "Tab") return;
  const controls = event.currentTarget.querySelectorAll<HTMLElement>("button, a[href]");
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

export function AppShell({ page, onNavigate, children, learning = false }: {
  page: Page;
  onNavigate: Navigate;
  children: ReactNode;
  learning?: boolean;
}) {
  const wide = useSyncExternalStore(observeWide, readWide);
  const [desktopRail, setDesktopRail] = useState(readDesktopRail);
  const [tabletRail, setTabletRail] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);
  const [workspaceRail, setWorkspaceRail] = useState(true);
  const rail = learning ? workspaceRail : wide ? desktopRail : tabletRail;

  useEffect(() => {
    const query = window.matchMedia("(min-width: 768px)");
    const closeOnResize = () => {
      if (query.matches && drawer.current?.open) {
        drawer.current.close();
        main.current?.focus({ preventScroll: true });
      }
    };
    query.addEventListener("change", closeOnResize);
    return () => query.removeEventListener("change", closeOnResize);
  }, []);

  function toggleRail() {
    if (learning) { setWorkspaceRail(!rail); return; }
    if (wide) {
      setDesktopRail(!rail);
      try { localStorage.setItem(sidebarKey, rail ? "expanded" : "collapsed"); }
      catch { /* The preference still applies to this session. */ }
    } else {
      setTabletRail(!rail);
    }
  }

  function navigate(next: Page) {
    onNavigate(next);
    if (drawer.current?.open) drawer.current.close();
    else main.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  return (
    <div className="orbit-shell" data-rail={rail}>
      <a className="skip-link" href="#dashboard" onClick={(event) => {
        event.preventDefault();
        main.current?.focus();
      }}>Skip to main content</a>
      <aside className="orbit-sidebar" aria-label="Workspace sidebar">
        <div className="orbit-sidebar-head"><BrandLink inverse onNavigate={navigate} /></div>
        <Navigation page={page} id="sidebar-navigation" onNavigate={navigate} />
        <div className="sidebar-signature">
          <SidebarArt />
          <span>Learn beyond limits</span>
        </div>
        <div className="sidebar-controls">
          <button type="button" className="orbit-rail-toggle" onClick={toggleRail}
            aria-expanded={!rail} aria-controls="sidebar-navigation"
            aria-label={rail ? "Expand sidebar" : "Collapse sidebar"}>
            <ShellIcon name={rail ? "expand" : "collapse"} />
            <span className="rail-toggle-copy">Collapse sidebar</span>
            <span className="rail-tooltip" aria-hidden="true">Expand sidebar</span>
          </button>
        </div>
      </aside>
      <header className="orbit-mobile-header">
        <BrandLink onNavigate={navigate} />
        <button className="orbit-menu-button" type="button" aria-label="Open navigation"
          aria-haspopup="dialog" aria-expanded={drawerOpen} aria-controls="mobile-navigation"
          ref={opener} onClick={() => {
            drawer.current?.showModal();
            setDrawerOpen(true);
            closer.current?.focus();
          }}>
          <ShellIcon name="menu" />
        </button>
      </header>
      <main id="dashboard" className="orbit-main" ref={main} tabIndex={-1}>{children}</main>
      <dialog id="mobile-navigation" className="orbit-drawer" aria-label="Navigation"
        ref={drawer} onKeyDown={containTab} onClose={() => {
          setDrawerOpen(false);
          if (opener.current?.getClientRects().length) opener.current.focus();
        }} onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const box = event.currentTarget.getBoundingClientRect();
          if (event.clientX > box.right || event.clientX < box.left) drawer.current?.close();
        }}>
        <div className="orbit-drawer-content">
          <div className="orbit-drawer-head">
            <BrandLink inverse onNavigate={navigate} />
            <button className="orbit-menu-button" ref={closer} type="button" aria-label="Close navigation"
              onClick={() => drawer.current?.close()}><ShellIcon name="close" /></button>
          </div>
          <Navigation page={page} id="drawer-navigation" onNavigate={navigate} />
          <div className="sidebar-signature"><SidebarArt /><span>Learn beyond limits</span></div>
        </div>
      </dialog>
    </div>
  );
}
