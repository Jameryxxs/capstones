import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import api, { getUserRole, getWsUrl, supplyApi } from '../api';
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
    const location = useLocation();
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
    const [mapTileStyle, setMapTileStyle] = useState('street'); // 'street' | 'satellite'
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 900);
    const [wsConnected, setWsConnected] = useState(false);

    // Live Phone GPS Broadcaster State (Admin / Staff / Supplier)
    const userRole = getUserRole();
    const canBroadcastGps = ['admin', 'staff', 'supplier'].includes(userRole);
    const [gpsBoatId, setGpsBoatId] = useState('');
    const [gpsTracking, setGpsTracking] = useState(false);
    const [gpsStatus, setGpsStatus] = useState('');
    const [gpsError, setGpsError] = useState('');
    const [gpsCoords, setGpsCoords] = useState(null);
    const [gpsPings, setGpsPings] = useState(0);
    const gpsWatchRef = useRef(null);
    const gpsWakeLockRef = useRef(null);
    const gpsModeRef = useRef('high');
    const lastSentRef = useRef(0);
    const gpsFirstFixRef = useRef(true);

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
        let ws = null;
        let reconnectTimer = null;
        let unmounted = false;

        const connectWs = () => {
            if (unmounted) return;
            try {
                ws = new WebSocket(getWsUrl());
                ws.onopen = () => {
                    if (!unmounted) setWsConnected(true);
                };
                ws.onclose = () => {
                    if (!unmounted) {
                        setWsConnected(false);
                        reconnectTimer = setTimeout(connectWs, 3000);
                    }
                };
                ws.onerror = () => {
                    if (!unmounted) setWsConnected(false);
                };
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
                            setSelectedBoat(prev => (
                                prev && prev.id === data.id
                                    ? { ...prev, lat: data.lat, lng: data.lng, status: data.status }
                                    : prev
                            ));
                        } else if (data.type === 'WEATHER_UPDATE' && data.weather) {
                            setWeather(data.weather);
                        }
                    } catch (err) {
                        console.error("WebSocket message error:", err);
                    }
                };
            } catch (err) {
                console.error("WebSocket connect error:", err);
                reconnectTimer = setTimeout(connectWs, 4000);
            }
        };

        connectWs();

        return () => {
            unmounted = true;
            if (reconnectTimer) clearTimeout(reconnectTimer);
            if (ws && (ws.readyState === 0 || ws.readyState === 1)) ws.close();
        };
    }, []);

    // Auto-select default vessel for GPS broadcaster (or focus unit clicked from Dashboard banner)
    useEffect(() => {
        const boats = mapData.boats || [];
        const focusId = location.state?.focusBoatId;
        if (focusId && boats.length > 0) {
            const focused = boats.find(b => String(b.id) === String(focusId));
            if (focused) {
                setSelectedBoat(focused);
                setGpsBoatId(String(focused.id));
                if (focused.lat && focused.lng) {
                    setFlyTarget({ lat: focused.lat, lng: focused.lng, zoom: 13, ts: Date.now() });
                }
                return;
            }
        }
        if (!gpsBoatId && boats.length > 0) {
            const preferred = boats.find(b => b.status === 'in_transit') || boats[0];
            if (preferred) setGpsBoatId(String(preferred.id));
        }
    }, [mapData.boats, gpsBoatId, location.state]);

    // Clean up GPS watcher & screen wake lock on unmount
    useEffect(() => {
        return () => {
            if (gpsWatchRef.current !== null && navigator.geolocation) {
                navigator.geolocation.clearWatch(gpsWatchRef.current);
            }
            if (gpsWakeLockRef.current) {
                gpsWakeLockRef.current.release().catch(() => {});
                gpsWakeLockRef.current = null;
            }
        };
    }, []);

    const transmitGpsPosition = async (lat, lng, accuracy = null, forceStatus = null, shouldFly = false) => {
        if (!gpsBoatId) {
            setGpsError('Select a vessel or transport unit first.');
            return;
        }
        const roundedLat = Number(lat.toFixed(6));
        const roundedLng = Number(lng.toFixed(6));
        const { distanceKm } = computeHaversine(roundedLat, roundedLng);
        const nextStatus = forceStatus || (Number(distanceKm) < 0.6 ? 'docked' : 'in_transit');

        try {
            await supplyApi.updateLocation(gpsBoatId, {
                lat: roundedLat,
                lng: roundedLng,
                status: nextStatus,
                accuracy,
                is_live: true
            });
            const modeLabel = gpsModeRef.current === 'balanced' ? 'Wi-Fi/Network GPS' : 'Satellite GPS';
            setGpsCoords({ lat: roundedLat, lng: roundedLng, accuracy, at: new Date().toLocaleTimeString() });
            setGpsPings(prev => prev + 1);
            setGpsError('');
            setGpsStatus(`Live ${modeLabel} sent (${roundedLat.toFixed(4)}, ${roundedLng.toFixed(4)}) • ${distanceKm} km from Port`);
            if (shouldFly || gpsFirstFixRef.current) {
                gpsFirstFixRef.current = false;
                setFlyTarget({ lat: roundedLat, lng: roundedLng, zoom: 13, ts: Date.now() });
            }
        } catch (err) {
            setGpsError(err.response?.data?.detail || 'Failed to transmit GPS location. Check login permissions.');
        }
    };

    const startGpsWatcher = (highAccuracy) => {
        if (gpsWatchRef.current !== null && navigator.geolocation) {
            navigator.geolocation.clearWatch(gpsWatchRef.current);
            gpsWatchRef.current = null;
        }
        gpsModeRef.current = highAccuracy ? 'high' : 'balanced';

        gpsWatchRef.current = navigator.geolocation.watchPosition(
            (pos) => {
                const now = Date.now();
                if (now - lastSentRef.current < 3000) return; // Throttle to every 3s
                lastSentRef.current = now;
                transmitGpsPosition(pos.coords.latitude, pos.coords.longitude, Math.round(pos.coords.accuracy || 0));
            },
            (err) => {
                if (err.code === 1) {
                    // Permission denied is fatal — stop cleanly
                    if (gpsWatchRef.current !== null) {
                        navigator.geolocation.clearWatch(gpsWatchRef.current);
                        gpsWatchRef.current = null;
                    }
                    setGpsError('Location permission denied. Enable Location access for this site in your browser settings.');
                    setGpsTracking(false);
                    return;
                }
                // Error code 2 (POSITION_UNAVAILABLE) or 3 (TIMEOUT) — common indoors!
                // Never stop live tracking; seamlessly fall back to Balanced Wi-Fi/Cell GPS.
                if (highAccuracy) {
                    setGpsError('');
                    setGpsStatus('Indoor/weak satellite signal — switched to Balanced Wi-Fi/Cell GPS (staying live)...');
                    startGpsWatcher(false);
                } else {
                    setGpsError('');
                    setGpsStatus('Waiting for next movement fix (staying live — step outdoors for sharper GPS)...');
                }
            },
            highAccuracy
                ? { enableHighAccuracy: true, maximumAge: 10000, timeout: 25000 }
                : { enableHighAccuracy: false, maximumAge: 20000, timeout: 30000 }
        );
    };

    const startLiveGps = () => {
        setGpsError('');
        if (!navigator.geolocation) {
            setGpsError('Geolocation is not supported by this browser.');
            return;
        }
        if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
            setGpsError('Mobile GPS requires HTTPS. Open FishLedger via the public https:// link.');
            return;
        }
        setGpsTracking(true);
        setGpsStatus('Acquiring quick location lock...');
        lastSentRef.current = 0;
        gpsFirstFixRef.current = true;

        // Keep screen awake during active mobile GPS tracking when supported
        if (navigator.wakeLock && navigator.wakeLock.request) {
            navigator.wakeLock.request('screen')
                .then(lock => { gpsWakeLockRef.current = lock; })
                .catch(() => {});
        }

        // 1. Grab an instant low-power / network fix first so indoor phones lock in 1-2s
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const now = Date.now();
                if (now - lastSentRef.current >= 2000) {
                    lastSentRef.current = now;
                    gpsModeRef.current = 'balanced';
                    transmitGpsPosition(pos.coords.latitude, pos.coords.longitude, Math.round(pos.coords.accuracy || 0), null, true);
                }
            },
            () => { /* Silent — continuous watcher below will handle lock & fallback */ },
            { enableHighAccuracy: false, maximumAge: 60000, timeout: 8000 }
        );

        // 2. Start continuous high-accuracy GPS watcher with automatic indoor fallback
        startGpsWatcher(true);
    };

    const stopLiveGps = () => {
        if (gpsWatchRef.current !== null && navigator.geolocation) {
            navigator.geolocation.clearWatch(gpsWatchRef.current);
            gpsWatchRef.current = null;
        }
        if (gpsWakeLockRef.current) {
            gpsWakeLockRef.current.release().catch(() => {});
            gpsWakeLockRef.current = null;
        }
        if (gpsBoatId) {
            supplyApi.stopLocation(gpsBoatId).catch(() => {});
        }
        setGpsTracking(false);
        setGpsStatus('Live GPS broadcast paused.');
    };

    const sendSingleGpsPing = () => {
        setGpsError('');
        if (!navigator.geolocation) {
            setGpsError('Geolocation is not supported by this browser.');
            return;
        }
        setGpsStatus('Reading device location...');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                gpsModeRef.current = 'high';
                transmitGpsPosition(pos.coords.latitude, pos.coords.longitude, Math.round(pos.coords.accuracy || 0), null, true);
            },
            (err) => {
                if (err.code === 1) {
                    setGpsError('Location permission denied. Enable Location access in your browser settings.');
                    return;
                }
                // Automatic indoor fallback to Balanced Wi-Fi/Cell location
                setGpsStatus('Retrying with Balanced Wi-Fi/Network location...');
                navigator.geolocation.getCurrentPosition(
                    (pos) => {
                        gpsModeRef.current = 'balanced';
                        transmitGpsPosition(pos.coords.latitude, pos.coords.longitude, Math.round(pos.coords.accuracy || 0), null, true);
                    },
                    (fallbackErr) => setGpsError(`GPS Error (${fallbackErr.code}): ${fallbackErr.message}. Turn on phone Location/GPS and try again.`),
                    { enableHighAccuracy: false, maximumAge: 60000, timeout: 15000 }
                );
            },
            { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 }
        );
    };

    const simulateOneStepTowardPort = () => {
        const target = (mapData.boats || []).find(b => String(b.id) === String(gpsBoatId));
        if (!target || !target.lat || !target.lng) return;
        const step = 0.012;
        const dLat = LUCENA_PORT_COORDS[0] - Number(target.lat);
        const dLng = LUCENA_PORT_COORDS[1] - Number(target.lng);
        const dist = Math.hypot(dLat, dLng);
        if (dist < step) {
            transmitGpsPosition(LUCENA_PORT_COORDS[0], LUCENA_PORT_COORDS[1], 5, 'docked', true);
        } else {
            transmitGpsPosition(
                Number(target.lat) + (dLat / dist) * step,
                Number(target.lng) + (dLng / dist) * step,
                10,
                'in_transit',
                true
            );
        }
    };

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
            <div className="mobile-kpi-grid" style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                gap: isMobile ? '10px' : '18px',
                marginBottom: isMobile ? '16px' : '24px'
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
                LIVE PHONE GPS & TELEMETRY BROADCASTER (Admin / Staff / Supplier)
            ===================================================================== */}
            {canBroadcastGps && (
                <div style={{
                    marginBottom: '20px',
                    padding: '14px 18px',
                    borderRadius: '10px',
                    background: gpsTracking ? '#ecfdf5' : '#f0f9ff',
                    border: `1.5px solid ${gpsTracking ? '#10b981' : '#bae6fd'}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                            <span style={{
                                padding: '3px 9px',
                                borderRadius: '999px',
                                fontSize: '0.67rem',
                                fontWeight: '800',
                                background: wsConnected ? '#059669' : '#d97706',
                                color: '#ffffff'
                            }}>
                                {wsConnected ? 'WS LIVE' : 'WS RECONNECTING'}
                            </span>
                            <strong style={{ fontSize: '0.86rem', color: 'var(--primary-navy)' }}>
                                Live Device GPS &amp; Vessel Telemetry Broadcaster
                            </strong>
                            {gpsTracking && (
                                <span style={{ fontSize: '0.72rem', fontWeight: '800', color: '#047857' }}>
                                    • TRANSMITTING LIVE ({gpsPings} pings)
                                </span>
                            )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', width: isMobile ? '100%' : 'auto' }}>
                            <select
                                value={gpsBoatId}
                                onChange={(e) => setGpsBoatId(e.target.value)}
                                disabled={gpsTracking}
                                style={{
                                    padding: '8px 10px',
                                    borderRadius: '6px',
                                    border: '1px solid #cbd5e1',
                                    fontSize: isMobile ? '0.88rem' : '0.76rem',
                                    fontWeight: '700',
                                    background: '#ffffff',
                                    color: '#0f172a',
                                    width: isMobile ? '100%' : 'auto'
                                }}
                            >
                                {(mapData.boats || []).map(b => (
                                    <option key={b.id} value={b.id}>
                                        {b.name} ({b.type === 'external' ? 'Truck' : 'Vessel'})
                                    </option>
                                ))}
                            </select>

                            {!gpsTracking ? (
                                <button
                                    type="button"
                                    onClick={startLiveGps}
                                    style={{
                                        padding: '8px 14px',
                                        borderRadius: '6px',
                                        border: 'none',
                                        background: '#059669',
                                        color: '#ffffff',
                                        fontSize: '0.74rem',
                                        fontWeight: '800',
                                        cursor: 'pointer',
                                        flex: isMobile ? '1 1 100%' : '0 0 auto'
                                    }}
                                >
                                    Start Live Phone GPS
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={stopLiveGps}
                                    style={{
                                        padding: '8px 14px',
                                        borderRadius: '6px',
                                        border: 'none',
                                        background: '#dc2626',
                                        color: '#ffffff',
                                        fontSize: '0.74rem',
                                        fontWeight: '800',
                                        cursor: 'pointer',
                                        flex: isMobile ? '1 1 100%' : '0 0 auto'
                                    }}
                                >
                                    Stop GPS Broadcast
                                </button>
                            )}

                            <button
                                type="button"
                                onClick={sendSingleGpsPing}
                                style={{
                                    padding: '8px 12px',
                                    borderRadius: '6px',
                                    border: '1px solid #0284c7',
                                    background: '#ffffff',
                                    color: '#0369a1',
                                    fontSize: '0.73rem',
                                    fontWeight: '800',
                                    cursor: 'pointer',
                                    flex: isMobile ? '1 1 45%' : '0 0 auto'
                                }}
                            >
                                Ping GPS Once
                            </button>

                            <button
                                type="button"
                                onClick={simulateOneStepTowardPort}
                                style={{
                                    padding: '8px 12px',
                                    borderRadius: '6px',
                                    border: '1px solid #cbd5e1',
                                    background: '#ffffff',
                                    color: '#334155',
                                    fontSize: '0.73rem',
                                    fontWeight: '800',
                                    cursor: 'pointer',
                                    flex: isMobile ? '1 1 45%' : '0 0 auto'
                                }}
                            >
                                Test Move → Port
                            </button>
                        </div>
                    </div>

                    {(gpsStatus || gpsError || gpsCoords) && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '0.74rem' }}>
                            <span style={{ color: gpsError ? '#b91c1c' : '#0f766e', fontWeight: '700' }}>
                                {gpsError || gpsStatus}
                            </span>
                            {gpsCoords && (
                                <span style={{ color: '#475569', fontWeight: '600' }}>
                                    Last fix: {gpsCoords.lat.toFixed(5)}, {gpsCoords.lng.toFixed(5)}
                                    {gpsCoords.accuracy ? ` (±${gpsCoords.accuracy}m)` : ''} at {gpsCoords.at}
                                </span>
                            )}
                        </div>
                    )}
                </div>
            )}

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
                        <div style={{ width: '100%' }}>
                            <span style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>LIVE GEOGRAPHIC SUPPLY & VESSEL RADAR</span>
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: '600', marginTop: '2px' }}>
                                Tap any fishing ground, vessel, or port hub to inspect supply volume and ETA trajectory
                            </div>
                        </div>
                    }
                >
                    <div className="mobile-scroll-tabs" style={{ marginBottom: '10px', paddingBottom: '2px' }}>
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
                                    padding: '6px 11px',
                                    fontSize: '0.7rem',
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
                            onClick={() => setMapTileStyle(prev => (prev === 'street' ? 'satellite' : 'street'))}
                            style={{
                                padding: '6px 11px',
                                fontSize: '0.7rem',
                                fontWeight: '800',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                border: '1px solid var(--border-industrial)',
                                background: mapTileStyle === 'satellite' ? '#0f172a' : 'white',
                                color: mapTileStyle === 'satellite' ? 'white' : 'var(--text-main)'
                            }}
                        >
                            {mapTileStyle === 'satellite' ? 'Street Map' : 'Satellite'}
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setSelectedBoat(null);
                                setFlyTarget({ lat: 13.92, lng: 121.72, zoom: 9, ts: Date.now() });
                            }}
                            style={{
                                padding: '6px 11px',
                                fontSize: '0.7rem',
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
                    <div style={{ height: isMobile ? '360px' : '500px', borderRadius: '10px', overflow: 'hidden', position: 'relative', zIndex: 1, border: '1px solid var(--border-industrial)' }}>
                        <MapContainer center={[13.92, 121.72]} zoom={9} style={{ height: '100%', width: '100%' }}>
                            {mapTileStyle === 'satellite' ? (
                                <TileLayer
                                    key="esri-sat"
                                    url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                                    attribution="&copy; Esri, Maxar, Earthstar Geographics"
                                    maxZoom={18}
                                />
                            ) : (
                                <TileLayer
                                    key="esri-street"
                                    url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
                                    attribution="&copy; Esri, HERE, Garmin, OpenStreetMap contributors"
                                    maxZoom={19}
                                />
                            )}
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
