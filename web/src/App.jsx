import { t } from './utils/i18n.js';
import { lazy, Suspense, useEffect, useRef } from 'react';
import { Routes, Route, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import FullscreenLoader from './shared/ui/FullscreenLoader.jsx';
import ErrorBoundary from './shared/ui/ErrorBoundary.jsx';
import { forgetChunkReload } from './shared/ui/chunkReload.js';
import VaultLockGate from './shared/vault/VaultLockGate.jsx';
import RequireAuth from './shared/ui/RequireAuth.jsx';
import { useAuth } from './features/auth/context/AuthContext.jsx';
import { useDemo } from './features/demo/index.js';
import MaintenancePage from './pages/MaintenancePage.jsx';
import { getToken } from './shared/api/httpClient.js';
import { isNativeApp } from './shared/native/nativeApp.js';
import { startBackExit } from './shared/native/backExit.js';
import { useFeedback } from './shared/ui/FeedbackProvider.jsx';
import { APP_BASE, LANDING_PATH, AUTH_PATHS, DEMO_PATH, DEMO_ENABLED } from './shared/routes.js';
// Direct file imports (not the feature barrels) so the pages below stay in their lazy chunks
import { PricingProvider } from './features/market/context/PricingContext.jsx';
import { LoansProvider } from './features/loans/context/LoansContext.jsx';
import { ChequesProvider } from './features/cheques/context/ChequesContext.jsx';
import { AccountsProvider } from './features/accounts/context/AccountsContext.jsx';
import { SubscriptionsProvider } from './features/subscriptions/context/SubscriptionsContext.jsx';
// ONE-TIME: past payments into the expenses (remove with shared/vault/spendingBackfill.js)
import SpendingBackfill from './shared/vault/SpendingBackfill.jsx';

// Route-level code splitting: a visitor only downloads the page they open
const MainPage = lazy(() => import('./pages/MainPage.jsx'));
const AdminApp = lazy(() => import('./pages/AdminApp.jsx'));
const LandingPage = lazy(() => import('./pages/LandingPage.jsx'));
const AuthPage = lazy(() => import('./features/auth/components/AuthPage.jsx'));
const SharedPortfolioPage = lazy(() => import('./pages/SharedPortfolioPage.jsx'));

function RouteLoader() {
  return (
    <div className="require-auth-loading" role="status" aria-label={t('در حال بارگذاری')}>
      <div className="spinner-glow" />
    </div>
  );
}

/**
 * Links from the short-lived period when every section lived under /app/... — redirect them
 * to the section's own top-level route so old bookmarks keep working.
 */
function LegacyAppRedirect() {
  const { pathname, search } = useLocation();
  return <Navigate to={`${pathname.slice(APP_BASE.length)}${search}`} replace />;
}

const AUTH_PATH_LIST = Object.values(AUTH_PATHS);

/**
 * Maintenance ("under development") mode: everyone but an admin sees the maintenance page. The
 * sign-in pages stay reachable so an admin can sign in (the server refuses anyone else).
 */
function MaintenanceGate({ children }) {
  const { user, maintenance } = useAuth();
  const { pathname } = useLocation();
  if (maintenance?.enabled && user?.role !== 'admin' && !AUTH_PATH_LIST.includes(pathname)) {
    return <MaintenancePage />;
  }
  return children;
}

/**
 * The landing page is for guests: a signed-in visitor opening `/` goes straight to the app home.
 * While a stored session is still being checked a loader is shown instead of flashing the
 * landing page; without a stored token there is no session to wait for. The Android app has no
 * landing page: a guest starts at sign-in.
 */
function GuestLanding() {
  const { user, loading } = useAuth();
  if (user) return <Navigate to={APP_BASE} replace />;
  if (loading && getToken()) return <RouteLoader />;
  if (isNativeApp()) return <Navigate to={AUTH_PATHS.login} replace />;
  return <LandingPage />;
}

/**
 * /demo: opens the read-only demo account (the static feature pages link here). A signed-in
 * visitor goes straight to the app; the demo login runs once, and a failure returns to /.
 */
function DemoRoute() {
  const { user, loading } = useAuth();
  const { enterDemo } = useDemo();
  const navigate = useNavigate();
  const started = useRef(false);
  // A stored session is still being checked: wait for it instead of replacing it with the demo
  const waiting = loading && Boolean(getToken());

  useEffect(() => {
    if (user || waiting || started.current) return;
    started.current = true;
    enterDemo().then((ok) => {
      if (!ok) navigate(LANDING_PATH, { replace: true });
    });
  }, [user, waiting, enterDemo, navigate]);

  if (user) return <Navigate to={APP_BASE} replace />;
  return <RouteLoader />;
}

/**
 * Wraps every route that needs live pricing (the authenticated app, plus the public shared-
 * portfolio view) — but never the landing page, which has no real prices on it at all. Scoping
 * the provider here instead of around the whole app means its fetch of the price book
 * (/api/prices/book) only ever fires once one of those routes actually mounts, never for a
 * logged-out visitor sitting on /.
 */
function PricingScope() {
  return (
    <PricingProvider>
      <Outlet />
    </PricingProvider>
  );
}

/**
 * Data with due dates (loan installments, cheques, subscription renewals), shared by its page and
 * the reminders
 */
function DueDataScope() {
  return (
    <VaultLockGate>
      <LoansProvider>
        <ChequesProvider>
          <SubscriptionsProvider>
            <AccountsProvider>
              <SpendingBackfill />
              <Outlet />
            </AccountsProvider>
          </SubscriptionsProvider>
        </ChequesProvider>
      </LoansProvider>
    </VaultLockGate>
  );
}

export default function App() {
  const { pathname } = useLocation();
  const { toast } = useFeedback();
  // Android app: Back steps through the pages, then needs two presses to close the app
  useEffect(() => startBackExit((message) => toast(message, { duration: 2000 })), [toast]);
  // Loaded fine: a missing chunk after a later deploy may reload the app once more
  useEffect(() => {
    const timer = setTimeout(forgetChunkReload, 30_000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      {/* A page that fails to render shows a message, not a blank app; another page tries again */}
      <ErrorBoundary resetKey={pathname}>
      <Suspense fallback={<RouteLoader />}>
      <MaintenanceGate>
      <Routes>
        {/* Public, no pricing data; signed-in users go to the app */}
        <Route path={LANDING_PATH} element={<GuestLanding />} />
        <Route path={DEMO_PATH} element={DEMO_ENABLED ? <DemoRoute /> : <Navigate to={LANDING_PATH} replace />} />
        {/* Sign in / sign up / email links (public, no pricing data) */}
        {Object.values(AUTH_PATHS).map((path) => (
          <Route key={path} path={path} element={<AuthPage />} />
        ))}

        <Route element={<PricingScope />}>
          <Route path="/p/:slug" element={<SharedPortfolioPage />} />

          {/* Authenticated application — home at /app, every section on its own route */}
          <Route element={<RequireAuth />}>
            {/* The admin area: its own page and navigation (pages/AdminApp.jsx) */}
            <Route path="/admin/*" element={<AdminApp />} />
            <Route element={<DueDataScope />}>
              <Route path={APP_BASE} element={<MainPage />} />
              <Route path="/rates" element={<MainPage />} />
              <Route path="/market" element={<Navigate to={APP_BASE} replace />} />
              <Route path="/portfolio" element={<MainPage />} />
              <Route path="/portfolio/:portfolioId" element={<MainPage />} />
              <Route path="/transactions" element={<MainPage />} />
              <Route path="/transactions/:portfolioId" element={<MainPage />} />
              <Route path="/loans" element={<MainPage />} />
              <Route path="/loans/:loanId" element={<MainPage />} />
              <Route path="/incomes" element={<MainPage />} />
              <Route path="/cheques" element={<MainPage />} />
              <Route path="/subscriptions" element={<MainPage />} />
              <Route path="/dues" element={<MainPage />} />
              <Route path="/cashflow" element={<MainPage />} />
              <Route path="/goals" element={<MainPage />} />
              <Route path="/expenses" element={<MainPage />} />
              <Route path="/expenses/:groupId" element={<MainPage />} />
              <Route path="/projects" element={<MainPage />} />
              <Route path="/projects/:groupId" element={<MainPage />} />
              <Route path="/accounts" element={<MainPage />} />
              <Route path="/settings" element={<MainPage />} />
              <Route path="/app-settings" element={<MainPage />} />
              <Route path="/sms" element={<MainPage />} />
              <Route path="/news" element={<MainPage />} />
              <Route path="/reports" element={<MainPage />} />
              <Route path="/explore" element={<MainPage />} />
              <Route path="/tools" element={<MainPage />} />
              <Route path="/pro" element={<MainPage />} />
              <Route path="/derived-assets" element={<Navigate to="/admin/sources" replace />} />
              <Route path="/sources" element={<Navigate to="/admin/sources" replace />} />
              <Route path={`${APP_BASE}/*`} element={<LegacyAppRedirect />} />
            </Route>
          </Route>
        </Route>

        <Route path="/landing" element={<Navigate to={LANDING_PATH} replace />} />
        <Route path="*" element={<Navigate to={LANDING_PATH} replace />} />
      </Routes>
      </MaintenanceGate>
      </Suspense>
      </ErrorBoundary>
      <FullscreenLoader />
    </>
  );
}
