import React, { useState, useEffect, useMemo } from 'react';
import api from '../api';
import Card from '../components/Card';
import LoadingSpinner from '../components/LoadingSpinner';
import { MapContainer, TileLayer, Marker, Popup, CircleMarker, Polyline, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// Fix Leaflet default icon issue
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
    iconRetinaUrl: require('leaflet/dist/images/marker-icon-2x.png'),
    iconUrl: require('leaflet/dist/images/marker-icon.png'),
    shadowUrl: require('leaflet/dist/images/marker-shadow.png'),
});

const LUCENA_PORT_COORDS = [13.9038, 121.6214]; // PFDA - Lucena Fish Port Complex (Brgy. Dalahican)

const MapFlyToController = ({ target }) => {
    const map = useMap();
    useEffect(() => {
        if (target && target.lat && target.lng) {
            map.flyTo([target.lat, target.lng], target.zoom || 11, {
                animate: true,
                duration: 1.1
            });
        }
    }, [target, map]);
    return null;
};

const computeHaversine = (lat1, lng1, lat2 = LUCENA_PORT_COORDS[0], lng2 = LUCENA_PORT_COORDS[1]) => {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lng2 - lng1) * Math.PI) / 180;
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) *
            Math.cos((lat2 * Math.PI) / 180) *
            Math.sin(dLon / 2) *
            Math.sin(dLon / 2);
    const distanceKm = R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
    const speedKmh = 22; // average vessel/transport speed
    const timeHours = distanceKm / speedKmh;
    const hrs = Math.floor(timeHours);
    const mins = Math.max(1, Math.round((timeHours - hrs) * 60));
    const etaLabel = distanceKm < 0.8 ? 'Docked at Port' : hrs === 0 ? `${mins}m` : `${hrs}h ${mins}m`;
    return { distanceKm: distanceKm.toFixed(1), etaLabel };
};

const LiveMonitoring = () => {
    const [stats, setStats] = useState({
        total_fish: 0,
        active_retailers: 0,
        price_trends: [],
        supply_trends: [],
        category_dist: [],
        top_species_by_volume: [],
        species_prices: [],
        alerts: [],
        sentiment: 'Stable'
    });
    const [weather, setWeather] = useState(null);
    const [mapData, setMapData] = useState({
        port: { name: 'Lucena Fish Port Complex (PFDA - Dalahican)', lat: LUCENA_PORT_COORDS[0], lng: LUCENA_PORT_COORDS[1] },
        locations: [],
        boats: []
    });
    const [loading, setLoading] = useState(true);
    const [category, setCategory] = useState('all');
    const [mapLayerFilter, setMapLayerFilter] = useState('all'); // 'all' | 'vessels' | 'external' | 'grounds'
    const [fleetFilter, setFleetFilter] = useState('all');       // 'all' | 'in_transit' | 'at_sea' | 'docked' | 'external'
    const [fleetSearch, setFleetSearch] = useState('');
    const [selectedBoat, setSelectedBoat] = useState(null);
    const [flyTarget, setFlyTarget] = useState(null);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 900);

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 900);
        window.addEventListener('resize', handleResize);

        const fetchData = async () => {
            setLoading(true);
            try {
                const [statsRes, weatherRes, mapRes] = await Promise.all([
                    api.get(`dashboard-stats/?category=${category}`),
                    api.get('weather/'),
                    api.get(`map-data/?category=${category}`)
                ]);
                setStats(statsRes.data);
                setWeather(weatherRes.data);
                setMapData(mapRes.data);
            } catch (err) {
                console.error(err);
            } finally {
                setLoading(false);
            }
        };
        fetchData();

        return () => window.removeEventListener('resize', handleResize);
    }, [category]);

    useEffect(() => {
        const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${wsProtocol}//${window.location.hostname}:8000/ws/updates/`;
        const ws = new WebSocket(wsUrl);

        ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                if (data.type === 'VESSEL_LOCATION_UPDATE') {
                    setMapData(prev => {
                        const boats = prev.boats || [];
                        const existingBoatIndex = boats.findIndex(b => b.id === data.id);
                        let newBoats = [...boats];

                        if (existingBoatIndex >= 0) {
                            newBoats[existingBoatIndex] = {
                                ...newBoats[existingBoatIndex],
                                lat: data.lat,
                                lng: data.lng,
                                status: data.status
                            };
                        } else if (data.lat && data.lng) {
                            newBoats.push({
                                id: data.id,
                                name: data.name,
                                supplier: data.supplier,
                                lat: data.lat,
                                lng: data.lng,
                                status: data.status,
                                origin: data.origin,
                                type: 'vessel'
                            });
                        }

                        return { ...prev, boats: newBoats };
                    });
                } else if (data.type === 'WEATHER_UPDATE' && data.weather) {
                    setWeather(data.weather);
                }
            } catch (err) {
                console.error("WebSocket message error:", err);
            }
        };

        return () => {
            if (ws.readyState === 1) ws.close();
        };
    }, []);

    // Compute live supply & fleet summary metrics
    const supplyTelemetry = useMemo(() => {
        const locations = mapData.locations || [];
        const boats = mapData.boats || [];

        const totalOriginVolumeKg = locations.reduce((acc, loc) => acc + (Number(loc.volume) || 0), 0);
        const topOrigin = locations.length > 0 ? locations[0] : null;

        const vesselsAtSea = boats.filter(b => b.type !== 'external' && b.status === 'at_sea').length;
        const vesselsInTransit = boats.filter(b => b.type !== 'external' && b.status === 'in_transit').length;
        const vesselsDocked = boats.filter(b => b.status === 'docked').length;
        const externalTrucks = boats.filter(b => b.type === 'external').length;

        return {
            totalOriginVolumeKg,
            topOrigin,
            totalFleet: boats.length,
            vesselsAtSea,
            vesselsInTransit,
            vesselsDocked,
            externalTrucks
        };
    }, [mapData]);

    const visibleBoatsOnMap = useMemo(() => {
        const boats = mapData.boats || [];
        if (mapLayerFilter === 'grounds') return [];
        if (mapLayerFilter === 'vessels') return boats.filter(b => b.type !== 'external');
        if (mapLayerFilter === 'external') return boats.filter(b => b.type === 'external');
        return boats;
    }, [mapData.boats, mapLayerFilter]);

    const visibleLocationsOnMap = useMemo(() => {
        if (mapLayerFilter === 'vessels' || mapLayerFilter === 'external') return [];
        return mapData.locations || [];
    }, [mapData.locations, mapLayerFilter]);

    const filteredRosterBoats = useMemo(() => {
        const boats = mapData.boats || [];
        return boats.filter(b => {
            const matchesSearch =
                !fleetSearch ||
                (b.name || '').toLowerCase().includes(fleetSearch.toLowerCase()) ||
                (b.supplier || '').toLowerCase().includes(fleetSearch.toLowerCase()) ||
                (b.origin || '').toLowerCase().includes(fleetSearch.toLowerCase());
            if (!matchesSearch) return false;
            if (fleetFilter === 'all') return true;
            if (fleetFilter === 'external') return b.type === 'external';
            return b.status === fleetFilter;
        });
    }, [mapData.boats, fleetSearch, fleetFilter]);

    if (loading && stats.total_fish === 0) return <LoadingSpinner size="60px" />;

    return (
        <div className="page-fade-in">
            {/* =====================================================================
                HEADER & CATEGORY FILTER (ALL | FRESHWATER | SALTWATER)
            ===================================================================== */}
            <div style={{
                display: 'flex',
                flexDirection: isMobile ? 'column' : 'row',
                justifyContent: 'space-between',
                alignItems: isMobile ? 'flex-start' : 'center',
                marginBottom: '24px',
                gap: '15px'
            }}>
                <div>
                    <h1 style={{ margin: 0, color: 'var(--text-main)', fontSize: isMobile ? '1.5rem' : '2rem' }}>
                        Live Supply & Vessel Monitoring
                    </h1>
                    <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                        Supply Source Identification, Weather Status, and Vessel Tracking for Lucena Fish Port Complex
                    </p>
                </div>

                <div style={{
                    display: 'flex',
                    background: 'var(--secondary-blue)',
                    padding: '4px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-industrial)',
                    width: isMobile ? '100%' : 'auto',
                    overflowX: 'auto'
                }}>
                    {['all', 'freshwater', 'saltwater'].map(cat => (
                        <button
                            key={cat}
                            onClick={() => setCategory(cat)}
                            style={{
                                flex: isMobile ? 1 : 'none',
                                padding: '8px 16px',
                                borderRadius: 'var(--radius-sm)',
                                border: 'none',
                                background: category === cat ? 'var(--accent-cyan)' : 'transparent',
                                color: category === cat ? '#ffffff' : 'var(--text-muted)',
                                cursor: 'pointer',
                                fontWeight: '800',
                                transition: 'all 0.2s ease',
                                textTransform: 'uppercase',
                                fontSize: '0.75rem',
                                letterSpacing: '1px',
                                whiteSpace: 'nowrap'
                            }}
                        >
                            {cat === 'all' ? 'All Supply' : cat}
                        </button>
                    ))}
                </div>
            </div>

            {/* =====================================================================
                TIER 1: 4 LIVE SUPPLY & MARITIME TELEMETRY KPI CARDS
            ===================================================================== */}
            <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                gap: '18px',
                marginBottom: '24px'
            }}>
                <Card interactive style={{ borderTop: '4px solid var(--accent-cyan)' }}>
                    <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800', letterSpacing: '1px' }}>
                        ACTIVE FLEET & SUPPLIERS TRACKED
                    </p>
                    <h2 style={{ margin: '8px 0', fontSize: '2rem', color: 'var(--primary-navy)' }}>
                        {supplyTelemetry.totalFleet} <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: '700' }}>UNITS</span>
                    </h2>
                    <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.72rem', fontWeight: '700' }}>
                        {supplyTelemetry.vesselsInTransit} In Transit • {supplyTelemetry.vesselsAtSea} At Sea • {supplyTelemetry.externalTrucks} Land
                    </p>
                </Card>

                <Card interactive style={{ borderTop: '4px solid var(--safety-orange)' }}>
                    <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800', letterSpacing: '1px' }}>
                        7-DAY REGIONAL SUPPLY LANDED
                    </p>
                    <h2 style={{ margin: '8px 0', fontSize: '2rem', color: 'var(--text-main)' }}>
                        {supplyTelemetry.totalOriginVolumeKg.toLocaleString()} <span style={{ fontSize: '0.9rem', color: 'var(--safety-orange)' }}>KG</span>
                    </h2>
                    <p style={{ margin: 0, color: 'var(--success-green)', fontSize: '0.72rem', fontWeight: '800' }}>
                        {(supplyTelemetry.totalOriginVolumeKg / 1000).toFixed(2)} M.T. across {mapData.locations?.length || 0} fishing grounds
                    </p>
                </Card>

                <Card interactive style={{ borderTop: '4px solid var(--success-green)' }}>
                    <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800', letterSpacing: '1px' }}>
                        TOP SUPPLY ORIGIN GROUND
                    </p>
                    <h2 style={{ margin: '8px 0', fontSize: '1.45rem', color: 'var(--primary-navy)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {supplyTelemetry.topOrigin ? supplyTelemetry.topOrigin.name : 'Tayabas Bay'}
                    </h2>
                    <p style={{ margin: 0, color: 'var(--success-green)', fontSize: '0.74rem', fontWeight: '800' }}>
                        {supplyTelemetry.topOrigin
                            ? `${supplyTelemetry.topOrigin.volume.toLocaleString()} kg (${supplyTelemetry.topOrigin.share_pct}% of Port Supply)`
                            : 'Active Primary Fishing Ground'}
                    </p>
                </Card>

                {weather && (
                    <Card interactive style={{ borderTop: `4px solid ${(weather.wind_speed || 0) > 10 ? 'var(--danger-red)' : 'var(--primary-navy)'}` }}>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800', letterSpacing: '1px' }}>
                            PORT WEATHER ({weather.city?.toUpperCase() || 'LUCENA PORT'})
                        </p>
                        <h2 style={{ margin: '8px 0', fontSize: '1.5rem', color: 'var(--text-main)' }}>
                            {weather.temp}°C • {weather.wind_speed} m/s
                        </h2>
                        <p style={{ margin: 0, color: (weather.wind_speed || 0) > 10 ? 'var(--danger-red)' : 'var(--success-green)', fontSize: '0.72rem', fontWeight: '800' }}>
                            {(weather.wind_speed || 0) > 10 ? 'Gale Warning • ' : 'Normal Sea Conditions • '}
                            {weather.description} ({weather.humidity}% RH)
                        </p>
                    </Card>
                )}
            </div>

            {/* =====================================================================
                TIER 2: FULL-HEIGHT LIVE SUPPLY MAP + INCOMING FLEET & ETA ROSTER
            ===================================================================== */}
            <div style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : '1.55fr 1fr',
                gap: '20px',
                marginBottom: '24px',
                alignItems: 'start'
            }}>
                {/* LEFT: Interactive Geographic Supply & Vessel Map */}
                <Card
                    title={
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', width: '100%' }}>
                            <div>
                                <span style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>LIVE GEOGRAPHIC SUPPLY & VESSEL RADAR</span>
                                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                                    Click any fishing ground, vessel, or port hub to inspect supply volume and ETA trajectory
                                </div>
                            </div>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                {[
                                    { id: 'all', label: 'All Layers' },
                                    { id: 'grounds', label: 'Fishing Grounds' },
                                    { id: 'vessels', label: 'Vessels' },
                                    { id: 'external', label: 'Land Trucks' }
                                ].map(btn => (
                                    <button
                                        key={btn.id}
                                        type="button"
                                        onClick={() => setMapLayerFilter(btn.id)}
                                        style={{
                                            padding: '5px 10px',
                                            fontSize: '0.68rem',
                                            fontWeight: '800',
                                            borderRadius: '6px',
                                            cursor: 'pointer',
                                            border: mapLayerFilter === btn.id ? 'none' : '1px solid var(--border-industrial)',
                                            background: mapLayerFilter === btn.id ? 'var(--primary-navy)' : 'white',
                                            color: mapLayerFilter === btn.id ? 'white' : 'var(--text-main)'
                                        }}
                                    >
                                        {btn.label}
                                    </button>
                                ))}
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedBoat(null);
                                        setFlyTarget({ lat: 13.92, lng: 121.72, zoom: 9, ts: Date.now() });
                                    }}
                                    style={{
                                        padding: '5px 10px',
                                        fontSize: '0.68rem',
                                        fontWeight: '800',
                                        borderRadius: '6px',
                                        cursor: 'pointer',
                                        border: '1px solid var(--accent-cyan)',
                                        background: 'rgba(14, 165, 233, 0.08)',
                                        color: 'var(--accent-cyan)'
                                    }}
                                >
                                    Reset View
                                </button>
                            </div>
                        </div>
                    }
                >
                    <div style={{ height: isMobile ? '380px' : '500px', borderRadius: '10px', overflow: 'hidden', position: 'relative', zIndex: 1, border: '1px solid var(--border-industrial)' }}>
                        <MapContainer center={[13.92, 121.72]} zoom={9} style={{ height: '100%', width: '100%' }}>
                            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                            <MapFlyToController target={flyTarget} />

                            {/* Trajectory Line from Selected Vessel to Lucena Fish Port Complex */}
                            {selectedBoat && selectedBoat.lat && selectedBoat.lng && (
                                <Polyline
                                    positions={[
                                        [selectedBoat.lat, selectedBoat.lng],
                                        LUCENA_PORT_COORDS
                                    ]}
                                    pathOptions={{
                                        color: selectedBoat.type === 'external' ? '#10b981' : '#0ea5e9',
                                        weight: 3,
                                        dashArray: '8, 8'
                                    }}
                                />
                            )}

                            {/* 1. DESTINATION HUB: LUCENA FISH PORT COMPLEX (DALAHICAN) */}
                            <CircleMarker
                                center={LUCENA_PORT_COORDS}
                                radius={22}
                                fillColor="#ef4444"
                                color="#ef4444"
                                weight={2}
                                fillOpacity={0.2}
                            />
                            <Marker
                                position={LUCENA_PORT_COORDS}
                                icon={L.divIcon({
                                    className: 'lfpc-hub-icon',
                                    html: `<div style="
                                        display: flex;
                                        justify-content: center;
                                        align-items: center;
                                        width: 36px;
                                        height: 36px;
                                        background: #1e3a8a;
                                        color: #ffffff;
                                        border: 3px solid #f59e0b;
                                        border-radius: 50%;
                                        box-shadow: 0 4px 14px rgba(0,0,0,0.45);
                                        font-size: 11px;
                                        font-weight: 900;
                                    ">PORT</div>`,
                                    iconSize: [36, 36],
                                    iconAnchor: [18, 18]
                                })}
                            >
                                <Popup>
                                    <div style={{ minWidth: '190px' }}>
                                        <div style={{ fontSize: '0.65rem', fontWeight: '800', color: '#f59e0b', textTransform: 'uppercase' }}>
                                            DESTINATION PORT HUB
                                        </div>
                                        <h4 style={{ margin: '2px 0 6px', color: '#1e3a8a' }}>
                                            Lucena Fish Port Complex (PFDA)
                                        </h4>
                                        <p style={{ margin: '0 0 4px', fontSize: '0.78rem' }}>
                                            <strong>Location:</strong> Brgy. Dalahican, Lucena City
                                        </p>
                                        <p style={{ margin: '0 0 4px', fontSize: '0.78rem' }}>
                                            <strong>7-Day Regional Supply:</strong> {supplyTelemetry.totalOriginVolumeKg.toLocaleString()} kg
                                        </p>
                                        <p style={{ margin: 0, fontSize: '0.78rem', color: '#10b981', fontWeight: '700' }}>
                                            <strong>Incoming Fleet:</strong> {supplyTelemetry.vesselsInTransit + supplyTelemetry.externalTrucks} units en route
                                        </p>
                                    </div>
                                </Popup>
                            </Marker>

                            {/* 2. SUPPLY ORIGIN FISHING GROUNDS */}
                            {visibleLocationsOnMap.map((loc, idx) => (
                                <React.Fragment key={`loc-frag-${loc.id}`}>
                                    <CircleMarker
                                        center={[loc.lat, loc.lng]}
                                        radius={Math.max(14, Math.min(36, Math.sqrt(loc.volume || 100) / 8))}
                                        fillColor="#f59e0b"
                                        color="#d97706"
                                        weight={1.5}
                                        fillOpacity={0.22}
                                    />
                                    <Marker
                                        position={[loc.lat, loc.lng]}
                                        icon={L.divIcon({
                                            className: 'supplier-icon',
                                            html: `<div style="
                                                display: flex;
                                                justify-content: center;
                                                align-items: center;
                                                width: 26px;
                                                height: 26px;
                                                background: #ffffff;
                                                border: 2px solid #f59e0b;
                                                border-radius: 6px;
                                                box-shadow: 0 3px 8px rgba(0,0,0,0.3);
                                                font-size: 11px;
                                                font-weight: 900;
                                                color: #b45309;
                                            ">#${idx + 1}</div>`,
                                            iconSize: [26, 26],
                                            iconAnchor: [13, 13]
                                        })}
                                    >
                                        <Popup>
                                            <div style={{ minWidth: '175px' }}>
                                                <div style={{ fontSize: '0.65rem', fontWeight: '800', color: '#d97706', textTransform: 'uppercase' }}>
                                                    SUPPLY SOURCE GROUND #{idx + 1}
                                                </div>
                                                <h4 style={{ margin: '2px 0 6px', color: 'var(--primary-navy)' }}>{loc.name}</h4>
                                                <p style={{ margin: '0 0 3px', fontSize: '0.78rem' }}>
                                                    <strong>7-Day Landed Volume:</strong> {Number(loc.volume || 0).toLocaleString()} kg
                                                </p>
                                                <p style={{ margin: '0 0 3px', fontSize: '0.78rem' }}>
                                                    <strong>Port Supply Share:</strong> {loc.share_pct || 0}%
                                                </p>
                                                <p style={{ margin: 0, fontSize: '0.78rem' }}>
                                                    <strong>Active Fleet Assigned:</strong> {loc.active_vessels || 0} units
                                                </p>
                                            </div>
                                        </Popup>
                                    </Marker>
                                </React.Fragment>
                            ))}

                            {/* 3. ACTIVE FISHING VESSELS (🚢) & LAND TRANSPORT (🚛) */}
                            {visibleBoatsOnMap.map(boat => {
                                const isExternal = boat.type === 'external';
                                const isSelected = selectedBoat && selectedBoat.id === boat.id;
                                const borderColor = isExternal
                                    ? '#10b981'
                                    : boat.status === 'docked'
                                        ? '#6366f1'
                                        : boat.status === 'in_transit'
                                            ? '#0ea5e9'
                                            : '#0284c7';
                                const { distanceKm, etaLabel } = computeHaversine(boat.lat, boat.lng);

                                return (
                                    <Marker
                                        key={`boat-${boat.id}`}
                                        position={[boat.lat, boat.lng]}
                                        eventHandlers={{
                                            click: () => setSelectedBoat(boat)
                                        }}
                                        icon={L.divIcon({
                                            className: 'boat-icon',
                                            html: `<div style="
                                                display: flex;
                                                justify-content: center;
                                                align-items: center;
                                                width: ${isSelected ? '36px' : '30px'};
                                                height: ${isSelected ? '36px' : '30px'};
                                                background: ${isSelected ? borderColor : '#ffffff'};
                                                color: ${isSelected ? '#ffffff' : borderColor};
                                                border: 2.5px solid ${borderColor};
                                                border-radius: ${isExternal ? '7px' : '50%'};
                                                box-shadow: 0 4px 10px rgba(0,0,0,0.35);
                                                font-size: 11px;
                                                font-weight: 900;
                                            ">${isExternal ? 'T' : 'V'}</div>`,
                                            iconSize: [isSelected ? 36 : 30, isSelected ? 36 : 30],
                                            iconAnchor: [isSelected ? 18 : 15, isSelected ? 18 : 15]
                                        })}
                                    >
                                        <Popup>
                                            <div style={{ minWidth: '175px' }}>
                                                <div style={{ fontSize: '0.65rem', fontWeight: '800', color: borderColor, textTransform: 'uppercase' }}>
                                                    {isExternal ? 'OVERLAND REEFER TRANSPORT' : 'MARINE FISHING VESSEL'}
                                                </div>
                                                <h4 style={{ margin: '2px 0 6px', color: 'var(--primary-navy)' }}>{boat.name}</h4>
                                                <p style={{ margin: '0 0 3px', fontSize: '0.78rem' }}>
                                                    <strong>Status:</strong>{' '}
                                                    <span style={{ color: borderColor, fontWeight: '800' }}>
                                                        {(boat.status || 'at_sea').replace('_', ' ').toUpperCase()}
                                                    </span>
                                                </p>
                                                <p style={{ margin: '0 0 3px', fontSize: '0.78rem' }}>
                                                    <strong>Operator:</strong> {boat.supplier}
                                                </p>
                                                <p style={{ margin: '0 0 6px', fontSize: '0.78rem' }}>
                                                    <strong>Origin Ground:</strong> {boat.origin}
                                                </p>
                                                <div style={{ padding: '6px 8px', background: '#f1f5f9', borderRadius: '6px', fontSize: '0.75rem' }}>
                                                    <div><strong>Distance to LFPC:</strong> {distanceKm} km</div>
                                                    <div style={{ color: '#0284c7', fontWeight: '800', marginTop: '2px' }}>
                                                        <strong>Est. Arrival (ETA):</strong> {etaLabel}
                                                    </div>
                                                </div>
                                            </div>
                                        </Popup>
                                    </Marker>
                                );
                            })}
                        </MapContainer>
                    </div>

                    {/* Map Legend Bar */}
                    <div style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '12px',
                        marginTop: '12px',
                        padding: '10px 14px',
                        background: 'var(--secondary-blue)',
                        borderRadius: '8px',
                        fontSize: '0.74rem',
                        fontWeight: '700'
                    }}>
                        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', alignItems: 'center' }}>
                            <span><strong style={{ color: '#1e3a8a' }}>PORT: Lucena Fish Port Complex (Destination)</strong></span>
                            <span><strong style={{ color: '#d97706' }}>#1–#{mapData.locations?.length || 0}: Supply Origin Ground</strong></span>
                            <span><strong style={{ color: '#0284c7' }}>V: Fishing Vessel</strong></span>
                            <span><strong style={{ color: '#10b981' }}>T: Land Supplier</strong></span>
                        </div>
                        {selectedBoat && (
                            <span style={{ color: 'var(--accent-cyan)', fontWeight: '800' }}>
                                Tracking Route: {selectedBoat.name} → LFPC ({computeHaversine(selectedBoat.lat, selectedBoat.lng).distanceKm} km)
                            </span>
                        )}
                    </div>
                </Card>

                {/* RIGHT: Live Incoming Fleet & ETA Telemetry Roster */}
                <Card
                    title={
                        <div>
                            <div style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>
                                LIVE FLEET & TRANSPORT ROSTER ({filteredRosterBoats.length})
                            </div>
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                                Click any vessel or transport unit to fly to its live GPS coordinates on the map
                            </div>
                        </div>
                    }
                >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '12px' }}>
                        <input
                            type="text"
                            placeholder="Search vessel, operator, or origin ground..."
                            value={fleetSearch}
                            onChange={(e) => setFleetSearch(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '9px 12px',
                                fontSize: '0.8rem',
                                borderRadius: '6px',
                                border: '1px solid var(--border-industrial)'
                            }}
                        />
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {[
                                { id: 'all', label: 'All' },
                                { id: 'in_transit', label: 'In Transit' },
                                { id: 'at_sea', label: 'At Sea' },
                                { id: 'external', label: 'Land' },
                                { id: 'docked', label: 'Docked' }
                            ].map(tab => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setFleetFilter(tab.id)}
                                    style={{
                                        padding: '4px 10px',
                                        fontSize: '0.68rem',
                                        fontWeight: '800',
                                        borderRadius: '14px',
                                        cursor: 'pointer',
                                        border: fleetFilter === tab.id ? 'none' : '1px solid var(--border-industrial)',
                                        background: fleetFilter === tab.id ? 'var(--accent-cyan)' : 'var(--secondary-blue)',
                                        color: fleetFilter === tab.id ? '#fff' : 'var(--text-muted)'
                                    }}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div style={{ maxHeight: '435px', overflowY: 'auto', paddingRight: '4px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {filteredRosterBoats.length === 0 ? (
                            <div style={{ textAlign: 'center', padding: '40px 15px', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                                No vessels or transport units match this filter.
                            </div>
                        ) : (
                            filteredRosterBoats.map(boat => {
                                const isExternal = boat.type === 'external';
                                const isSelected = selectedBoat && selectedBoat.id === boat.id;
                                const { distanceKm, etaLabel } = computeHaversine(boat.lat, boat.lng);
                                const statusColor =
                                    boat.status === 'docked'
                                        ? 'var(--success-green)'
                                        : boat.status === 'in_transit'
                                            ? 'var(--accent-cyan)'
                                            : 'var(--safety-orange)';

                                return (
                                    <div
                                        key={boat.id}
                                        onClick={() => {
                                            setSelectedBoat(boat);
                                            setFlyTarget({ lat: boat.lat, lng: boat.lng, zoom: 11, ts: Date.now() });
                                        }}
                                        style={{
                                            padding: '11px 13px',
                                            borderRadius: '8px',
                                            background: isSelected ? 'rgba(14, 165, 233, 0.1)' : 'var(--secondary-blue)',
                                            border: isSelected ? '1.5px solid var(--accent-cyan)' : '1px solid var(--border-industrial)',
                                            borderLeft: `4px solid ${isExternal ? 'var(--success-green)' : statusColor}`,
                                            cursor: 'pointer',
                                            transition: 'all 0.15s ease',
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            gap: '10px'
                                        }}
                                    >
                                        <div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                <span style={{ fontWeight: '800', fontSize: '0.85rem', color: 'var(--primary-navy)' }}>
                                                    {boat.name}
                                                </span>
                                                <span style={{
                                                    fontSize: '0.6rem',
                                                    padding: '2px 7px',
                                                    borderRadius: '10px',
                                                    fontWeight: '800',
                                                    textTransform: 'uppercase',
                                                    background: 'white',
                                                    color: statusColor,
                                                    border: `1px solid ${statusColor}`
                                                }}>
                                                    {(boat.status || 'at_sea').replace('_', ' ')}
                                                </span>
                                            </div>
                                            <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                                                Origin: <strong style={{ color: 'var(--text-main)' }}>{boat.origin}</strong> • {boat.supplier}
                                            </div>
                                        </div>

                                        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                            <div style={{ fontSize: '0.78rem', fontWeight: '900', color: 'var(--primary-navy)' }}>
                                                ETA: {etaLabel}
                                            </div>
                                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                                                {distanceKm} km to LFPC
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </Card>
            </div>

            {/* =====================================================================
                TIER 3: SUPPLY SOURCE VOLUME RANKING BY FISHING GROUND & ALERTS
            ===================================================================== */}
            <div style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : '1.55fr 1fr',
                gap: '20px',
                marginBottom: '24px',
                alignItems: 'start'
            }}>
                {/* LEFT: Supply Source Identification Table */}
                <Card
                    title={
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', width: '100%' }}>
                            <div>
                                <span style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>
                                    Supply Source Volume by Fishing Ground
                                </span>
                                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                                    Ranked by official Port Unloadings (FishDelivery) • Click any row to focus map on that fishing ground
                                </div>
                            </div>
                        </div>
                    }
                >
                    <div className="table-responsive" style={{ maxHeight: '420px', overflowY: 'auto' }}>
                        <table className="table" style={{ width: '100%' }}>
                            <thead>
                                <tr>
                                    <th>Rank</th>
                                    <th>Fishing Ground / Origin</th>
                                    <th>Active Fleet</th>
                                    <th>Landed Volume (kg)</th>
                                    <th>Supply Share (%)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(mapData.locations || []).map((loc, idx) => (
                                    <tr
                                        key={loc.id}
                                        onClick={() => setFlyTarget({ lat: loc.lat, lng: loc.lng, zoom: 11, ts: Date.now() })}
                                        style={{ cursor: 'pointer' }}
                                        title={`Click to focus map on ${loc.name}`}
                                    >
                                        <td style={{ fontWeight: '900', color: idx < 3 ? 'var(--safety-orange)' : 'var(--text-muted)' }}>
                                            #{idx + 1}
                                        </td>
                                        <td>
                                            <div style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>{loc.name}</div>
                                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                                                {loc.province || 'Quezon'} • {loc.deliveries || 0} unloadings logged
                                            </div>
                                        </td>
                                        <td style={{ fontWeight: '700' }}>
                                            {loc.active_vessels || 0} units
                                        </td>
                                        <td style={{ fontWeight: '800', color: 'var(--text-main)' }}>
                                            {Number(loc.volume || 0).toLocaleString()} kg
                                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                                                ({(Number(loc.volume || 0) / 1000).toFixed(2)} M.T.)
                                            </div>
                                        </td>
                                        <td style={{ minWidth: '130px' }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.73rem', fontWeight: '800', marginBottom: '4px' }}>
                                                <span style={{ color: 'var(--accent-cyan)' }}>{loc.share_pct || 0}%</span>
                                            </div>
                                            <div style={{ width: '100%', height: '7px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden' }}>
                                                <div style={{
                                                    width: `${Math.min(100, loc.share_pct || 0)}%`,
                                                    height: '100%',
                                                    background: idx === 0 ? 'var(--safety-orange)' : 'var(--accent-cyan)'
                                                }} />
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Card>

                {/* RIGHT: Active Supply Alerts & Top Species Landed */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    <Card title="SUPPLY & MARITIME ANOMALY ALERTS">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            {stats.alerts && stats.alerts.length > 0 ? stats.alerts.map((alert, i) => (
                                <div key={i} style={{
                                    padding: '12px 14px',
                                    borderRadius: '10px',
                                    background: alert.severity === 'high' ? 'rgba(231, 76, 60, 0.1)' : 'rgba(241, 196, 15, 0.1)',
                                    borderLeft: `4px solid ${alert.severity === 'high' ? 'var(--danger-red)' : '#f1c40f'}`
                                }}>
                                    <span style={{ fontSize: '0.68rem', fontWeight: '800', textTransform: 'uppercase', color: alert.severity === 'high' ? 'var(--danger-red)' : '#d4ac0d' }}>
                                        {alert.type} Alert
                                    </span>
                                    <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-main)', fontWeight: '600' }}>
                                        {alert.message}
                                    </p>
                                </div>
                            )) : (
                                <div style={{ padding: '16px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.08)', borderLeft: '4px solid var(--success-green)', color: 'var(--text-main)', fontSize: '0.82rem', fontWeight: '600' }}>
                                    All regional supply corridors and maritime routes to Lucena Fish Port Complex are operating normally.
                                </div>
                            )}
                        </div>
                    </Card>

                    <Card title="TOP SPECIES LANDED FROM GROUNDS (30-DAY)">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            {(stats.top_species_by_volume || []).map((s, i) => (
                                <div key={i} style={{
                                    padding: '10px 14px',
                                    background: 'var(--secondary-blue)',
                                    borderRadius: '8px',
                                    borderLeft: '4px solid var(--success-green)',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center'
                                }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <span style={{ fontWeight: '900', color: 'var(--text-muted)', fontSize: '0.78rem' }}>#{i + 1}</span>
                                        <span style={{ fontWeight: '800', color: 'var(--primary-navy)', fontSize: '0.88rem' }}>{s.name}</span>
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        <span style={{ fontWeight: '900', color: 'var(--success-green)', fontSize: '0.9rem' }}>
                                            {Number(s.volume || 0).toLocaleString()} kg
                                        </span>
                                        <span style={{ marginLeft: '8px', fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                                            ({s.percentage}%)
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>
                </div>
            </div>
        </div>
    );
};

export default LiveMonitoring;
