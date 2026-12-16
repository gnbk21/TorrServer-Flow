import { pollingDelay } from "./api/client";
import {
  lazy,
  Suspense,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  Component,
  type ReactNode,
  type KeyboardEvent as KeyEvent,
} from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
  createHashRouter,
  RouterProvider,
  Outlet,
  NavLink,
  Link,
  useBlocker,
  useNavigate,
  useLocation,
} from "react-router-dom";
import { networkStatus } from "./lib/network";
import { useTranslation } from "react-i18next";
import {
  Waves,
  Ellipsis,
  Languages,
  Activity,
  Library,
  Search,
  Settings as SettingsIcon,
  Smartphone,
  Pause,
  Play,
  Command,
} from "lucide-react";
import i18n from "./i18n";
import "./index.css";
import {
  queryClient,
  useVersion,
  useNetwork,
  useVisible,
  useFlowEvents,
} from "./hooks/queries";
import { DirtyProvider, useDirty } from "./hooks/dirty";
import { flowApi } from "./api/flow";
import { ApiError } from "./api/client";
import { Button } from "./components/common/Button";
import { Appearance } from "./components/common/Appearance";
import { ObservedPlayback } from "./components/flow/ObservedPlayback";
import { immediateNavigation } from "./lib/navigation";
import { Loading, RequestError } from "./components/common/RequestState";
import Dashboard from "./pages/Dashboard";
import { libraryApi } from "./api/library";
import { recentApi } from "./api/recent";

// Let the first screen's two independent playback requests run alongside
// router initialization. Mounted observers share their in-flight queries.
if (!document.hidden && ["", "#", "#/"].includes(location.hash)) {
  void queryClient.prefetchQuery({
    queryKey: ["active"],
    queryFn: ({ signal }) => libraryApi.active(signal),
  });
  void queryClient.prefetchQuery({
    queryKey: ["recent"],
    queryFn: ({ signal }) => recentApi.get(signal),
    retry: false,
  });
}
const About = lazy(() => import("./pages/About"));
const Series = lazy(() => import("./pages/Series"));
const Television = lazy(() => import("./pages/Television"));
const loadLibrary = () => import("./pages/Torrents");
const loadAdd = () => import("./pages/Add");
const loadSettings = () => import("./pages/Settings");
const Torrents = lazy(loadLibrary);
const Add = lazy(loadAdd);
const Settings = lazy(loadSettings);
const Modal = lazy(() =>
  import("./components/common/Modal").then((m) => ({ default: m.Modal })),
);
const Pairing = lazy(() =>
  import("./components/pairing/PhonePairingModal").then((m) => ({
    default: m.PhonePairingModal,
  })),
);
const Commands = lazy(() =>
  import("./components/common/CommandPalette").then((m) => ({
    default: m.CommandPalette,
  })),
);
function moveFocus(event: KeyEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const items = Array.from(event.currentTarget.querySelectorAll("a"));
  const index = items.indexOf(event.target as HTMLAnchorElement);
  if (index < 0) return;
  const next = {
    ArrowRight: (index + 1) % items.length,
    ArrowDown: (index + 1) % items.length,
    ArrowLeft: (index + items.length - 1) % items.length,
    ArrowUp: (index + items.length - 1) % items.length,
    Home: 0,
    End: items.length - 1,
  }[event.key];
  if (typeof next === "number") {
    event.preventDefault();
    items[next]?.focus();
  }
}

function Shell() {
  const { pathname, search } = useLocation();
  const previous = useRef(pathname);
  const warmup = useRef<number | undefined>(undefined);
  const cancelWarmup = () => window.clearTimeout(warmup.current);
  useLayoutEffect(() => {
    if (pathname !== "/torrents") window.scrollTo(0, 0);
    if (previous.current !== pathname) {
      previous.current = pathname;
      if (!document.querySelector('[role="dialog"]'))
        document.getElementById("main")?.focus({ preventScroll: true });
    }
    setToolsOpen(false);
    return cancelWarmup;
  }, [pathname]);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [commandsOpen, setCommandsOpen] = useState(false);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.key === "Escape") {
        if (document.querySelector(".flow-dialog[data-state=open]")) return;
        const appearance = header.current?.querySelector<HTMLDetailsElement>(
          "[data-appearance][open]",
        );
        if (appearance) {
          appearance.open = false;
          appearance.querySelector("summary")?.focus({ preventScroll: true });
        } else if (
          header.current?.querySelector(".mobile-more[aria-expanded=true]")
        ) {
          setToolsOpen(false);
          header.current
            ?.querySelector<HTMLButtonElement>(".mobile-more")
            ?.focus({ preventScroll: true });
        }
      }
      if (
        !event.altKey &&
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setCommandsOpen((value) => !value);
      }
    };
    const dismiss = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest("[data-appearance]")) {
        const appearance = header.current?.querySelector<HTMLDetailsElement>(
          "[data-appearance][open]",
        );
        if (appearance) appearance.open = false;
      }
      if (
        !target.closest(".top-tools, .mobile-more") &&
        header.current?.querySelector(".mobile-more[aria-expanded=true]")
      )
        setToolsOpen(false);
    };
    // A native picker consumes its first Escape. Prevent parent menus
    // and the Radix focus scope from also closing on the same key.
    const guardPicker = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        CSS.supports("selector(select:open)") &&
        document.querySelector("select:open")
      )
        event.stopPropagation();
    };
    window.addEventListener("keydown", guardPicker, true);
    window.addEventListener("keydown", shortcut);
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss);
    return () => {
      window.removeEventListener("keydown", guardPicker, true);
      window.removeEventListener("keydown", shortcut);
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss);
    };
  }, []);
  const header = useRef<HTMLElement>(null);
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const update = () => {
      const headerHeight = header.current?.getBoundingClientRect().height ?? 0;
      const navigationBounds = navigation.current?.getBoundingClientRect();
      const navigationHeight =
        navigationBounds && navigationBounds.width > innerWidth / 2
          ? navigationBounds.height
          : 0;
      root.style.setProperty(
        "--flow-navigation-clearance",
        `${navigationHeight}px`,
      );
      // Enlarged text can make a sticky toolbar consume most of a phone screen.
      // Let it scroll away when it would leave too little usable content space.
      const sticky = headerHeight + navigationHeight < innerHeight / 2;
      header.current?.style.setProperty(
        "position",
        sticky ? "sticky" : "relative",
      );
      root.style.setProperty(
        "scroll-padding-top",
        `${sticky ? headerHeight + 16 : 16}px`,
      );
      root.style.setProperty(
        "scroll-padding-bottom",
        `${navigationHeight + 16}px`,
      );
    };
    const observer = new ResizeObserver(update);
    if (header.current) observer.observe(header.current);
    if (navigation.current) observer.observe(navigation.current);
    window.addEventListener("resize", update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      root.style.removeProperty("scroll-padding-top");
      root.style.removeProperty("scroll-padding-bottom");
      root.style.removeProperty("--flow-navigation-clearance");
    };
  }, []);
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const version = useVersion();
  const network = useNetwork();
  const visible = useVisible();
  const sseConnected = useFlowEvents([], visible);
  useEffect(() => {
    if (!visible)
      void queryClient.cancelQueries({
        predicate: (query) =>
          [
            "active",
            "library",
            "flow",
            "flow-diagnostics",
            "cache",
            "torrent",
            "runtime",
            "network",
            "tray",
          ].includes(String(query.queryKey[0])),
      });
  }, [visible]);
  const tray = useQuery({
    queryKey: ["tray"],
    queryFn: ({ signal }) => flowApi.getTray(signal),
    refetchInterval: visible && !sseConnected ? pollingDelay(5000) : false,
  });
  const [pairing, setPairing] = useState(false);
  const [controlling, setControlling] = useState(false);
  const [controlError, setControlError] = useState<unknown>();
  const paused = tray.data?.server_state === "PAUSED";
  const control = async () => {
    setControlling(true);
    setControlError(undefined);
    try {
      const result = await flowApi.control(paused ? "resume" : "pause");
      queryClient.setQueryData(["tray"], result);
      await queryClient.invalidateQueries({ queryKey: ["runtime"] });
    } catch (error) {
      setControlError(error);
    } finally {
      setControlling(false);
    }
  };
  const { dirty, setDirty } = useDirty();
  const blocker = useBlocker(dirty);
  useEffect(() => {
    document.documentElement.lang =
      i18n.resolvedLanguage === "ua" ? "uk" : i18n.resolvedLanguage || "en";
  }, [i18n.resolvedLanguage]);
  const error = tray.error || network.error || version.error;
  const status =
    error instanceof ApiError && error.status === 403
      ? "accessDenied"
      : error instanceof ApiError && error.status === 429
        ? "rateLimited"
        : error instanceof ApiError && error.isUnauthorized
          ? "authRequired"
          : (error instanceof ApiError && error.isStarting) ||
              (!error && tray.data?.server_state === "STARTING")
            ? "starting"
            : error
              ? "offline"
              : !tray.data
                ? "unknown"
                : paused
                  ? "paused"
                  : networkStatus(network.data);
  const links = [
    { to: "/", key: "dashboard", Icon: Activity },
    { to: "/torrents", key: "torrents", Icon: Library, load: loadLibrary },
    { to: "/add", key: "add", Icon: Search, load: loadAdd },
    {
      to: "/settings",
      key: "settings",
      Icon: SettingsIcon,
      load: loadSettings,
    },
  ];
  const destinations = links.map(({ to, key, Icon, load }) => {
    const current = pathname === to;
    const parent = to === "/torrents" && pathname.startsWith("/series/");
    const prepare = () => {
      cancelWarmup();
      const network = (
        navigator as Navigator & {
          connection?: { saveData?: boolean; effectiveType?: string };
        }
      ).connection;
      if (
        !load ||
        current ||
        network?.saveData ||
        network?.effectiveType?.includes("2g")
      )
        return;
      warmup.current = window.setTimeout(
        () => void load().catch(() => {}),
        125,
      );
    };
    return (
      <Link
        key={to}
        className="destination"
        to={to}
        aria-current={current ? "page" : parent ? "location" : undefined}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") prepare();
        }}
        onPointerLeave={cancelWarmup}
        onFocus={prepare}
        onBlur={cancelWarmup}
        onClick={(event) => {
          cancelWarmup();
          if (
            current &&
            !search &&
            !event.defaultPrevented &&
            event.button === 0 &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            !event.metaKey
          ) {
            event.preventDefault();
            window.scrollTo(0, 0);
            document.getElementById("main")?.focus({ preventScroll: true });
          } else immediateNavigation(event, to, navigate);
        }}
      >
        <Icon size={20} aria-hidden />
        <span>{t("nav." + key)}</span>
      </Link>
    );
  });
  return (
    <div className="flow-shell min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        {t("nav.skip")}
      </a>
      <aside className="hidden lg:flex fixed left-0 inset-y-0 w-60 p-5 bg-slate-900 border-r border-slate-800 flex-col gap-8">
        <div>
          <strong className="text-xl">
            <NavLink
              className="brand"
              to="/about"
              aria-label={t("aboutFlow.title")}
            >
              <Waves />
              Flow
            </NavLink>
          </strong>
          <p title={version.data} className="text-xs text-slate-400 mt-2">
            {version.data?.split(".Flow-").pop() || "—"}
          </p>
        </div>
        <nav
          className="space-y-2"
          aria-label={t("nav.main")}
          onKeyDown={moveFocus}
        >
          {destinations}
        </nav>
      </aside>
      <div className="lg:ml-60">
        <header
          ref={header}
          className="sticky top-0 z-20 bg-slate-950/95 border-b border-slate-800 p-3 flex flex-wrap gap-3 items-center"
        >
          <NavLink
            className="brand lg:hidden"
            to="/about"
            aria-label={t("aboutFlow.title")}
          >
            <Waves />
            Flow
          </NavLink>
          <strong
            className="server-state mr-auto min-h-6 truncate text-sm lg:text-base"
            data-status={status}
            title={t(`status.${status}`)}
          >
            {t(`status.${status}`)}
          </strong>
          <Button
            className="connect"
            aria-label={t("pairing.connect")}
            onClick={() => setPairing(true)}
            icon={<Smartphone size={18} />}
          >
            <span>{t("pairing.connect")}</span>
          </Button>
          <Button
            className="mobile-more"
            aria-label={t("Actions")}
            aria-controls="header-tools"
            aria-expanded={toolsOpen}
            onClick={() => setToolsOpen(!toolsOpen)}
          >
            <Ellipsis />
          </Button>
          <div id="header-tools" className="top-tools" data-open={toolsOpen}>
            <div className="language-control">
              <Languages size={18} aria-hidden="true" />
              <label className="sr-only" htmlFor="language">
                {t("Language")}
              </label>
              <select
                id="language"
                className="text-sm"
                value={i18n.resolvedLanguage || "en"}
                onChange={(e) => void i18n.changeLanguage(e.target.value)}
              >
                {Object.entries({
                  en: "English",
                  ru: "Русский",
                  ua: "Українська",
                  bg: "Български",
                  fr: "Français",
                  ro: "Română",
                  zh: "中文",
                }).map(([code, label]) => (
                  <option
                    key={code}
                    value={code}
                    lang={code === "ua" ? "uk" : code}
                  >
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <Appearance />
            <Button
              aria-keyshortcuts="Control+k Meta+k"
              icon={<Command size={16} aria-hidden />}
              onClick={() => {
                setToolsOpen(false);
                setCommandsOpen(true);
              }}
            >
              {t("app.expressive.commands")}
            </Button>
            <Button
              disabled={controlling || !tray.data || !!tray.error}
              isLoading={controlling}
              icon={
                paused ? (
                  <Play size={16} aria-hidden />
                ) : (
                  <Pause size={16} aria-hidden />
                )
              }
              onClick={() => void control()}
            >
              {t(paused ? "flow.resume" : "flow.pause")}
            </Button>
          </div>
        </header>
        <ObservedPlayback />
        <main
          id="main"
          tabIndex={-1}
          className="max-w-7xl mx-auto p-4 sm:p-6 pb-28 lg:pb-8"
        >
          {!!controlError && (
            <RequestError error={controlError} retry={() => void control()} />
          )}
          <Suspense
            fallback={
              <div className="min-h-[calc(100svh-12rem)]">
                <Loading />
              </div>
            }
          >
            <Outlet />
          </Suspense>
          <footer className="mt-8 text-xs text-slate-400">
            <NavLink className="about-link" to="/about">
              {t("aboutFlow.title")}
            </NavLink>{" "}
            {t("app.install")}
          </footer>
        </main>
      </div>
      <nav
        ref={navigation}
        onKeyDown={moveFocus}
        aria-label={t("nav.main")}
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-4 border-t border-slate-700 bg-slate-900 pb-[env(safe-area-inset-bottom)]"
      >
        {destinations}
      </nav>
      {pairing && (
        <Suspense fallback={<Loading />}>
          <Pairing
            isOpen
            onClose={() => setPairing(false)}
            reviewAccess={(origin) =>
              navigate(
                "/settings?tab=security&review=" + encodeURIComponent(origin),
              )
            }
            serverIps={network.data?.addresses ?? undefined}
          />
        </Suspense>
      )}
      {commandsOpen && (
        <Suspense fallback={<Loading />}>
          <Commands
            open
            onClose={() => setCommandsOpen(false)}
            commands={[
              {
                id: "about",
                label: t("aboutFlow.title"),
                run: () => {
                  void navigate("/about");
                },
              },
              ...links.map(({ to, key }) => ({
                id: key,
                label: t(`nav.${key}`),
                run: () => {
                  void navigate(to, { flushSync: true });
                },
              })),
              {
                id: "pair",
                label: t("pairing.connect"),
                run: () => setPairing(true),
              },
              {
                id: "diagnostics",
                label: t("flow.diagnostics"),
                run: () => {
                  void navigate("/?diagnostics=1", { flushSync: true });
                },
              },
              {
                id: "appearance",
                label: t("app.appearance"),
                run: () => {
                  const summary = document.querySelector<HTMLElement>(
                    "[data-appearance] summary",
                  );
                  const details = summary?.closest("details");
                  setToolsOpen(true);
                  if (details) details.open = true;
                  summary?.focus();
                },
              },
            ]}
          />
        </Suspense>
      )}
      {blocker.state === "blocked" && (
        <Suspense fallback={<Loading />}>
          <Modal
            isOpen
            onClose={() => blocker.reset?.()}
            title={t("settings.unsaved")}
          >
            <p>{t("settings.unsavedHint")}</p>
            <div className="actions mt-4">
              <Button onClick={() => blocker.reset?.()}>
                {t("settings.keepEditing")}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setDirty(false);
                  blocker.proceed?.();
                }}
              >
                {t("settings.discard")}
              </Button>
            </div>
          </Modal>
        </Suspense>
      )}
    </div>
  );
}
class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? (
      <div className="p-6">
        <h1>TorrServer-Flow</h1>
        <p>{i18n.t("app.error")}</p>
        <button onClick={() => window.location.reload()}>
          {i18n.t("app.reload")}
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
const router = createHashRouter([
  {
    path: "tv/:hash?",
    element: (
      <Suspense fallback={null}>
        <Television />
      </Suspense>
    ),
  },
  {
    element: (
      <DirtyProvider>
        <Shell />
      </DirtyProvider>
    ),
    children: [
      { index: true, element: <Dashboard /> },
      { path: "about", element: <About /> },
      { path: "series/:hash", element: <Series /> },
      { path: "torrents", element: <Torrents /> },
      { path: "add", element: <Add /> },
      { path: "settings", element: <Settings /> },
    ],
  },
]);
createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </ErrorBoundary>,
);

if (
  import.meta.env.PROD &&
  window.isSecureContext &&
  "serviceWorker" in navigator
) {
  window.addEventListener(
    "load",
    () => {
      void navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .catch(() => console.warn("Flow offline assets unavailable"));
    },
    { once: true },
  );
}
