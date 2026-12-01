import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../lib/api';
import { CommandPageHeader, OperationalKpiCell } from '../components/CommandUI';
import { DEFAULT_DELHI_LAYERS, DelhiMapCanvas } from '../components/DelhiMapCanvas';
import { ErrorState, LoadingState } from '../components/StatusBadges';

export function PublicDashboardPage() {
  const { activeCityId } = useAppStore();
  const extQuery = useQuery({
    queryKey: ['public-external-aq', activeCityId],
    queryFn: () => apiFetch<any>(`/cities/${activeCityId}/live-external-aq`),
  });
  const overviewQuery = useQuery({
    queryKey: ['public-city-overview', activeCityId],
    queryFn: () => apiFetch<any>(`/cities/${activeCityId}/overview?hours=24`),
  });

  if (overviewQuery.isLoading) return <LoadingState label="Loading approved public air quality view..." />;
  if (overviewQuery.isError) return <ErrorState message={(overviewQuery.error as Error).message} />;

  const s = overviewQuery.data.summary;
  const extPoints = extQuery.data?.points ?? [];

  return (
    <div className="space-y-4">
      <CommandPageHeader
        title="Delhi Public Environmental Portal"
        subtitle="Approved public air quality indicators & public GIS map (restricted operator notes and private facilities hidden)"
        status={overviewQuery.data.dataStatus}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <OperationalKpiCell label="City AQI" value={s.aqi?.aqiValue ?? '—'} unit={s.aqi?.category ?? ''} freshness="24h outdoor" />
        <OperationalKpiCell label="Outdoor PM2.5" value={s.outdoorPm25 ?? '—'} unit="µg/m³" freshness="3h mean" />
        <OperationalKpiCell label="Outdoor PM10" value={s.outdoorPm10 ?? '—'} unit="µg/m³" freshness="3h mean" />
        <OperationalKpiCell label="External CAMS Grid" value={extPoints.length} unit="anchors" freshness="Copernicus" tone="teal" />
      </div>

      <div className="kulo-panel overflow-hidden">
        <div className="kulo-panel-header">
          <span className="text-xs font-bold text-[#0B2239] uppercase">Public Delhi Air Quality Map</span>
        </div>
        <DelhiMapCanvas
          mode="operations"
          heightClass="h-[480px]"
          externalAqPoints={extPoints}
          layers={{ ...DEFAULT_DELHI_LAYERS, indoorBuildings: false, outdoorSensors: false }}
        />
      </div>
    </div>
  );
}
