import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getDefaultRouteForRole, type UserRole } from '@kulo/shared';
import { Layout } from './components/Layout';
import { LoadingState } from './components/StatusBadges';
import { useAppStore } from './store/useAppStore';

const LandingPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const PlatformDashboardPage = lazy(() => import('./pages/PlatformDashboardPage').then((m) => ({ default: m.PlatformDashboardPage })));
const CityOverviewPage = lazy(() => import('./pages/CityOverviewPage').then((m) => ({ default: m.CityOverviewPage })));
const ZoneOverviewPage = lazy(() => import('./pages/ZoneOverviewPage').then((m) => ({ default: m.ZoneOverviewPage })));
const WardOverviewPage = lazy(() => import('./pages/WardOverviewPage').then((m) => ({ default: m.WardOverviewPage })));
const BuildingOverviewPage = lazy(() => import('./pages/BuildingOverviewPage').then((m) => ({ default: m.BuildingOverviewPage })));
const SensorOperationsPage = lazy(() => import('./pages/SensorOperationsPage').then((m) => ({ default: m.SensorOperationsPage })));
const PublicDashboardPage = lazy(() => import('./pages/PublicDashboardPage').then((m) => ({ default: m.PublicDashboardPage })));
const UsersManagementPage = lazy(() => import('./pages/UsersManagementPage').then((m) => ({ default: m.UsersManagementPage })));

const LiveMapPage = lazy(() => import('./pages/LiveMapPage').then((m) => ({ default: m.LiveMapPage })));
const WardIntelligencePage = lazy(() => import('./pages/WardIntelligencePage').then((m) => ({ default: m.WardIntelligencePage })));
const WardIntelligenceCenterPage = lazy(() =>
  import('./pages/WardIntelligenceCenterPage').then((m) => ({ default: m.WardIntelligenceCenterPage }))
);
const WardDetailPage = lazy(() => import('./pages/WardDetailPage').then((m) => ({ default: m.WardDetailPage })));
const IndoorEnvironmentsPage = lazy(() => import('./pages/IndoorEnvironmentsPage').then((m) => ({ default: m.IndoorEnvironmentsPage })));
const BuildingsPage = lazy(() => import('./pages/BuildingsPage').then((m) => ({ default: m.BuildingsPage })));
const Buildings3DPage = lazy(() => import('./pages/Buildings3DPage').then((m) => ({ default: m.Buildings3DPage })));
const FogMonitorPage = lazy(() => import('./pages/FogMonitorPage').then((m) => ({ default: m.FogMonitorPage })));
const Ward3DMapPage = lazy(() => import('./pages/Ward3DMapPage').then((m) => ({ default: m.Ward3DMapPage })));
const CfdVisualisationPage = lazy(() => import('./pages/CfdVisualisationPage').then((m) => ({ default: m.CfdVisualisationPage })));
const SensorsNetworkPage = lazy(() => import('./pages/SensorsNetworkPage').then((m) => ({ default: m.SensorsNetworkPage })));
const EventsAlertsPage = lazy(() => import('./pages/EventsAlertsPage').then((m) => ({ default: m.EventsAlertsPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const InterventionsPage = lazy(() => import('./pages/InterventionsPage').then((m) => ({ default: m.InterventionsPage })));
const DataSourcesPage = lazy(() => import('./pages/DataSourcesPage').then((m) => ({ default: m.DataSourcesPage })));
const AdminSettingsPage = lazy(() => import('./pages/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage })));
const AirQualityPage = lazy(() => import('./pages/AirQualityPage').then((m) => ({ default: m.AirQualityPage })));
const HeatmapsPage = lazy(() => import('./pages/HeatmapsPage').then((m) => ({ default: m.HeatmapsPage })));
const WindPage = lazy(() => import('./pages/WindPage').then((m) => ({ default: m.WindPage })));
const DispersionPage = lazy(() => import('./pages/DispersionPage').then((m) => ({ default: m.DispersionPage })));
const AlertsPage = lazy(() => import('./pages/AlertsPage').then((m) => ({ default: m.AlertsPage })));
const ForecastPage = lazy(() => import('./pages/ForecastPage').then((m) => ({ default: m.ForecastPage })));
const AirQualityHistoryPage = lazy(() => import('./pages/AirQualityHistoryPage').then((m) => ({ default: m.AirQualityHistoryPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

function RoleGuard({ allowed, children }: { allowed: UserRole[]; children: React.ReactElement }) {
  const activeRole = useAppStore((s) => s.activeRole);
  if (!allowed.includes(activeRole)) {
    return <Navigate to={getDefaultRouteForRole(activeRole)} replace />;
  }
  return children;
}

function AppIndexDispatcher() {
  const activeRole = useAppStore((s) => s.activeRole);
  if (activeRole === 'CITY_ADMIN' || activeRole === 'ENVIRONMENTAL_OFFICER') {
    return <CityOverviewPage />;
  }
  return <Navigate to={getDefaultRouteForRole(activeRole)} replace />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<LoadingState label="Loading module..." />}>
          <Routes>
            {/* Public Landing & Authentication */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />

            {/* Platform Super Admin Scope */}
            <Route path="/platform" element={<Layout />}>
              <Route
                path="dashboard"
                element={
                  <RoleGuard allowed={['PLATFORM_SUPER_ADMIN']}>
                    <PlatformDashboardPage />
                  </RoleGuard>
                }
              />
            </Route>

            {/* Public User Scoped Dashboard */}
            <Route path="/public" element={<Layout />}>
              <Route path="dashboard" element={<PublicDashboardPage />} />
            </Route>

            {/* Operational Application Shell */}
            <Route path="/app" element={<Layout />}>
              <Route index element={<AppIndexDispatcher />} />
              <Route
                path="city-overview"
                element={
                  <RoleGuard allowed={['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER']}>
                    <CityOverviewPage />
                  </RoleGuard>
                }
              />
              <Route
                path="zone-overview"
                element={
                  <RoleGuard allowed={['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ZONE_ADMIN']}>
                    <ZoneOverviewPage />
                  </RoleGuard>
                }
              />
              <Route
                path="ward-overview"
                element={
                  <RoleGuard allowed={['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ZONE_ADMIN', 'WARD_OFFICER']}>
                    <WardOverviewPage />
                  </RoleGuard>
                }
              />
              <Route
                path="building-overview"
                element={
                  <RoleGuard allowed={['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'SCHOOL_ADMIN', 'HOSPITAL_ADMIN', 'BUILDING_ADMIN']}>
                    <BuildingOverviewPage />
                  </RoleGuard>
                }
              />
              <Route
                path="sensor-operations"
                element={
                  <RoleGuard allowed={['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'SENSOR_OPERATOR']}>
                    <SensorOperationsPage />
                  </RoleGuard>
                }
              />
              <Route
                path="users"
                element={
                  <RoleGuard allowed={['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN']}>
                    <UsersManagementPage />
                  </RoleGuard>
                }
              />
              <Route path="map" element={<LiveMapPage />} />
              <Route path="air-quality" element={<AirQualityPage />} />
              <Route path="air-quality/history" element={<AirQualityHistoryPage />} />
              <Route path="heatmaps" element={<HeatmapsPage />} />
              <Route path="wind" element={<WindPage />} />
              <Route path="dispersion" element={<DispersionPage />} />
              <Route path="alerts" element={<AlertsPage />} />
              <Route path="forecast" element={<ForecastPage />} />
              <Route
                path="ward-intelligence"
                element={
                  <RoleGuard allowed={['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'RESEARCHER']}>
                    <WardIntelligenceCenterPage />
                  </RoleGuard>
                }
              />
              <Route
                path="wards"
                element={
                  <RoleGuard allowed={['PLATFORM_SUPER_ADMIN', 'CITY_ADMIN', 'ENVIRONMENTAL_OFFICER', 'ZONE_ADMIN', 'RESEARCHER']}>
                    <WardIntelligencePage />
                  </RoleGuard>
                }
              />
              <Route path="wards/:wardId" element={<WardDetailPage />} />
              <Route path="indoor" element={<IndoorEnvironmentsPage />} />
              <Route path="buildings" element={<BuildingsPage />} />
              <Route path="buildings/:buildingId" element={<BuildingsPage />} />
              <Route path="3d-buildings" element={<Buildings3DPage />} />
              <Route path="fog-monitor" element={<FogMonitorPage />} />
              <Route path="3d-wards" element={<Ward3DMapPage />} />
              <Route path="cfd" element={<CfdVisualisationPage />} />
              <Route path="sensors" element={<SensorsNetworkPage />} />
              <Route path="sensors/:sensorId" element={<SensorsNetworkPage />} />
              <Route path="events" element={<EventsAlertsPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="interventions" element={<InterventionsPage />} />
              <Route path="data-sources" element={<DataSourcesPage />} />
              <Route path="settings" element={<AdminSettingsPage />} />
            </Route>

            {/* Backward-compatible route redirects */}
            <Route path="/map" element={<Navigate to="/app/map" replace />} />
            <Route path="/wards" element={<Navigate to="/app/wards" replace />} />
            <Route path="/indoor" element={<Navigate to="/app/indoor" replace />} />
            <Route path="/buildings" element={<Navigate to="/app/buildings" replace />} />
            <Route path="/sensors" element={<Navigate to="/app/sensors" replace />} />
            <Route path="/events" element={<Navigate to="/app/events" replace />} />
            <Route path="/analytics" element={<Navigate to="/app/analytics" replace />} />
            <Route path="/reports" element={<Navigate to="/app/reports" replace />} />
            <Route path="/interventions" element={<Navigate to="/app/interventions" replace />} />
            <Route path="/admin" element={<Navigate to="/app/settings" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
