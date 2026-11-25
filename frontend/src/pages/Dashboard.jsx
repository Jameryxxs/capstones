import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import Card from '../components/Card';
import {
    LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
    ResponsiveContainer, BarChart, Bar, Cell, PieChart, Pie, Legend
} from 'recharts';
import LoadingSpinner from '../components/LoadingSpinner';
import BulletinBoard from '../components/BulletinBoard';

const PIE_COLORS = ['#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#6366f1'];
const LUCENA_PSA_POPULATION = 278924; // PSA 2020 Census of Population and Housing (Lucena City)

const Dashboard = () => {
    const navigate = useNavigate();
    const [stats, setStats] = useState({
        total_fish: 0,
        active_retailers: 0,
        category_breakdown: { freshwater: 0, saltwater: 0 },
        price_trends: [],
        supply_trends: [],
        category_dist: [],
        top_species_by_volume: [],
        alerts: [],
        sentiment: 'Stable',
        supply_sufficiency: null
    });
    const [bulletins, setBulletins] = useState([]);
    const [weather, setWeather] = useState(null);
    const [publicData, setPublicData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
    const [realtimeUpdates, setRealtimeUpdates] = useState([]);
    const [activityFilter, setActivityFilter] = useState('all'); // 'all' | 'delivery' | 'price'
    const [isOnline, setIsOnline] = useState(navigator.onLine);
    const [sufficiencyView, setSufficiencyView] = useState('comparison'); // 'comparison' | 'period'
    const [sufficiencyPeriod, setSufficiencyPeriod] = useState('30d'); // '1d' | '7d' | '30d' | 'all'

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        const handleOnline = () => setIsOnline(true);
        const handleOffline = () => setIsOnline(false);

        window.addEventListener('resize', handleResize);
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        const fetchData = async () => {
            try {
                const [statsRes, weatherRes, bulletinRes, publicRes] = await Promise.all([
                    api.get('dashboard-stats/'),
                    api.get('weather/'),
                    api.get('bulletins/'),
                    api.get('public-dashboard/')
                ]);
                setStats(statsRes.data);
                setWeather(weatherRes.data);
                setBulletins(bulletinRes.data);
                setPublicData(publicRes.data);
                if (statsRes.data.latest_activities) {
                    setRealtimeUpdates(statsRes.data.latest_activities);
                }
            } catch (err) {
                console.error(err);
            } finally {
                setLoading(false);
            }
        };
        fetchData();

        const weatherInterval = setInterval(async () => {
            try {
                const res = await api.get('weather/');
                setWeather(res.data);
            } catch (err) {
                console.error("Weather poll error:", err);
            }
        }, 300000);

        const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
        const wsUrl = `${protocol}://${window.location.hostname}:8000/ws/updates/`;
        const socket = new WebSocket(wsUrl);

        socket.onmessage = (event) => {
            const data = JSON.parse(event.data);

            if (data.type === 'WEATHER_UPDATE') {
                setWeather(data.weather);
                return;
            }

            // Only push valid port activity events into the Live Port Activity feed
            if (
                data.type === 'PRICE_UPDATE' ||
                data.type === 'DELIVERY_UPDATE' ||
                data.type === 'BULLETIN_UPDATE' ||
                (data.type === 'VESSEL_LOCATION_UPDATE' && (data.status === 'docked' || data.status === 'arrived'))
            ) {
                setRealtimeUpdates(prev => [
                    { ...data, timestamp: new Date().toLocaleTimeString() },
                    ...prev
                ].slice(0, 20));
            }

            if (data.type === 'PRICE_UPDATE' || data.type === 'DELIVERY_UPDATE') {
                api.get('dashboard-stats/').then(res => setStats(res.data));
            }
        };

        return () => {
            window.removeEventListener('resize', handleResize);
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
            clearInterval(weatherInterval);
            socket.close();
        };
    }, []);

    // Compute Lucena City Population (PSA: 278,924) vs. Registered Fish Volume Sufficiency metrics
    // Uses DOST-FNRI / BFAR Per Capita Fish Consumption Benchmark: 36.85 kg/person/year (~0.10096 kg/person/day)
    const sufficiencyMetrics = useMemo(() => {
        const population = stats.supply_sufficiency?.lucena_population || LUCENA_PSA_POPULATION;
        const perCapitaAnnualKg = 36.85;
        const perCapitaDailyKg = perCapitaAnnualKg / 365; // ~0.10096 kg/person/day

        const dailyTargetKg = Math.round(population * perCapitaDailyKg); // 28,160 kg/day
        const target7dKg = dailyTargetKg * 7;                            // 197,120 kg / 7 days
        const target30dKg = dailyTargetKg * 30;                          // 844,800 kg / 30 days
        const targetAnnualKg = Math.round(population * perCapitaAnnualKg); // 10,278,349 kg / year

        const volumeToday = stats.supply_sufficiency?.current_stock || 0;
        const volume7d = stats.supply_sufficiency?.volume_7d ??
            (stats.supply_trends || []).reduce((acc, s) => acc + (Number(s.volume) || 0), 0);
        const volume30d = stats.supply_sufficiency?.volume_30d ??
            (stats.top_species_by_volume || []).reduce((acc, s) => acc + (Number(s.volume) || 0), 0);
        const totalRegisteredKg = stats.supply_sufficiency?.total_registered_volume ||
            Math.max(volume30d, volume7d);

        const periodMap = {
            '1d': { label: 'Today (Daily)', registeredKg: volumeToday, targetKg: dailyTargetKg, days: 1 },
            '7d': { label: 'Last 7 Days', registeredKg: volume7d, targetKg: target7dKg, days: 7 },
            '30d': { label: 'Last 30 Days', registeredKg: volume30d, targetKg: target30dKg, days: 30 },
            'all': { label: '1-Year Total', registeredKg: totalRegisteredKg, targetKg: targetAnnualKg, days: 365 }
        };

        const activePeriod = periodMap[sufficiencyPeriod] || periodMap['30d'];
        const activeRegisteredKg = activePeriod.registeredKg;
        const targetSupplyKg = activePeriod.targetKg;
        const perPersonPeriodRequirement = perCapitaDailyKg * activePeriod.days;

        const estimatedPeopleServed = perPersonPeriodRequirement > 0
            ? Math.round(activeRegisteredKg / perPersonPeriodRequirement)
            : 0;
        const sufficiencyPct = targetSupplyKg > 0
            ? Math.round((activeRegisteredKg / targetSupplyKg) * 1000) / 10
            : 0;
        const populationCoveragePct = population > 0
            ? Math.min(100, Math.round((estimatedPeopleServed / population) * 1000) / 10)
            : 0;

        let statusLabel = 'SUFFICIENT SUPPLY';
        let statusColor = 'var(--success-green)';
        if (sufficiencyPct < 70) {
            statusLabel = 'SUPPLY DEFICIT (BELOW DEMAND)';
            statusColor = 'var(--fail-red)';
        } else if (sufficiencyPct < 100) {
            statusLabel = 'MODERATE COVERAGE';
            statusColor = 'var(--safety-orange)';
        }

        const directComparisonData = [
            {
                metric: 'Lucena Population (PSA)',
                value: population,
                unit: 'People',
                color: '#1e3a8a',
                description: 'PSA 2020 Census of Population and Housing (Lucena City)'
            },
            {
                metric: `Target Demand (${activePeriod.label})`,
                value: targetSupplyKg,
                unit: 'kg',
                color: '#f59e0b',
                description: `Required fish volume for 278,924 residents over ${activePeriod.label} (FNRI 36.85 kg/yr benchmark)`
            },
            {
                metric: `Port Supply (${activePeriod.label})`,
                value: activeRegisteredKg,
                unit: 'kg',
                color: '#0ea5e9',
                description: `Official Port Fish Supply (FishDelivery) recorded by Admin/Staff over ${activePeriod.label}`
            },
            {
                metric: 'Est. Residents Served',
                value: estimatedPeopleServed,
                unit: 'People',
                color: '#10b981',
                description: 'Estimated Lucena residents whose fish requirement is met by the registered supply'
            }
        ];

        const periodComparisonData = [
            {
                period: 'Today (1d)',
                registered_kg: volumeToday,
                target_demand_kg: dailyTargetKg
            },
            {
                period: '7-Day Supply',
                registered_kg: volume7d,
                target_demand_kg: target7dKg
            },
            {
                period: '30-Day Supply',
                registered_kg: volume30d,
                target_demand_kg: target30dKg
            },
            {
                period: '1-Year (div 12)',
                registered_kg: Math.round(totalRegisteredKg / 12),
                target_demand_kg: Math.round(targetAnnualKg / 12)
            }
        ];

        return {
            population,
            activeLabel: activePeriod.label,
            activeRegisteredKg,
            totalRegisteredKg,
            volume30d,
            volume7d,
            currentStockKg: volumeToday,
            targetSupplyKg,
            estimatedPeopleServed,
            sufficiencyPct,
            populationCoveragePct,
            statusLabel,
            statusColor,
            directComparisonData,
            periodComparisonData
        };
    }, [stats, sufficiencyPeriod]);

    const latestAvgPrice = useMemo(() => {
        if (stats.price_trends && stats.price_trends.length > 0) {
            return stats.price_trends[stats.price_trends.length - 1].price;
        }
        return null;
    }, [stats.price_trends]);

    const bestFish = useMemo(() => {
        if (!publicData || !publicData.seasonal_fish || publicData.seasonal_fish.length === 0) return null;
        return publicData.seasonal_fish.find(f => f.trend === 'Decrease') || publicData.seasonal_fish[0];
    }, [publicData]);

    if (loading) return <LoadingSpinner size="60px" />;

    return (
        <div className="page-fade-in">
            {/* =====================================================================
                TIER 1: COMMAND CENTER HEADER, BEST VALUE PILL & ACTIVE ALERTS
            ===================================================================== */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '15px' }}>
                <div>
                    <h1 style={{ margin: 0, color: 'var(--text-main)', fontSize: isMobile ? '1.5rem' : '2rem' }}>
                        Dashboard Overview
                    </h1>
                    <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                        Lucena Fish Port Complex Operational Status & Supply Sufficiency
                    </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    {bestFish && (
                        <div style={{
                            padding: '8px 14px',
                            borderRadius: '6px',
                            background: 'rgba(16, 185, 129, 0.1)',
                            border: '1px solid var(--success-green)',
                            fontSize: '0.75rem',
                            color: 'var(--text-main)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px'
                        }}>
                            <span>
                                Best Value Today: <strong style={{ color: 'var(--success-green)' }}>{bestFish.fish_name}</strong> (₱{bestFish.current_price.toFixed(2)}/kg)
                            </span>
                        </div>
                    )}
                    <div style={{
                        padding: '8px 15px',
                        borderRadius: '6px',
                        background: isOnline ? 'rgba(46, 213, 115, 0.1)' : 'rgba(255, 71, 87, 0.1)',
                        color: isOnline ? 'var(--success-green)' : 'var(--fail-red)',
                        fontSize: '0.7rem',
                        fontWeight: 'bold',
                        border: `1px solid ${isOnline ? 'var(--success-green)' : 'var(--fail-red)'}`,
                        textTransform: 'uppercase'
                    }}>
                        {isOnline ? 'Online' : 'Offline Mode'}
                    </div>
                </div>
            </div>

            {/* Weather & Operational Alerts */}
            {stats.alerts && stats.alerts.length > 0 && (
                <div className="animate-fade-in-up" style={{ marginBottom: '24px' }}>
                    {stats.alerts.map((alert, i) => (
                        <div key={i} style={{
                            padding: '14px 20px',
                            background: alert.severity === 'high' ? 'rgba(255, 71, 87, 0.1)' : 'rgba(255, 159, 67, 0.1)',
                            borderLeft: `5px solid ${alert.severity === 'high' ? 'var(--fail-red)' : 'var(--safety-orange)'}`,
                            color: 'var(--text-main)',
                            borderRadius: 'var(--radius-sm)',
                            marginBottom: '10px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '15px'
                        }}>
                            <div>
                                <strong style={{ textTransform: 'uppercase', fontSize: '0.75rem', color: alert.severity === 'high' ? 'var(--fail-red)' : 'var(--safety-orange)' }}>
                                    {alert.type} Alert ({alert.severity})
                                </strong>
                                <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>{alert.message}</p>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* =====================================================================
                TIER 2: 4 BALANCED, EQUAL-HEIGHT KPI CARDS
            ===================================================================== */}
            <div className="animate-fade-in-up delay-1" style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                gap: '20px',
                marginBottom: '28px',
                alignItems: 'stretch'
            }}>
                {/* KPI 1: Total Species */}
                <Card interactive style={{ borderTop: '4px solid var(--accent-cyan)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>REGISTERED SPECIES</p>
                        <h2 style={{ margin: '8px 0', fontSize: '2.3rem', color: 'var(--text-main)' }}>{stats.total_fish}</h2>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                        <span>{stats.category_breakdown?.saltwater || 0} Saltwater</span>
                        <span>{stats.category_breakdown?.freshwater || 0} Freshwater</span>
                    </div>
                </Card>

                {/* KPI 2: Port Activity */}
                <Card interactive style={{ borderTop: '4px solid var(--success-green)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                        <div>
                            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>PORT ACTIVITY</p>
                            <h2 style={{ margin: '8px 0', fontSize: '1.75rem', color: stats.active_retailers > 20 ? 'var(--success-green)' : stats.active_retailers > 10 ? 'var(--safety-orange)' : 'var(--fail-red)' }}>
                                {stats.active_retailers > 20 ? 'HIGH ACTIVITY' : stats.active_retailers > 10 ? 'MODERATE' : 'LOW ACTIVITY'}
                            </h2>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/market-map')}
                            style={{
                                padding: '8px 12px',
                                background: 'var(--accent-cyan)',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: 'var(--radius-sm)',
                                fontWeight: '800',
                                fontSize: '0.68rem',
                                cursor: 'pointer',
                                whiteSpace: 'nowrap'
                            }}
                        >
                            View Stall Map
                        </button>
                    </div>
                    <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.75rem', fontWeight: '700' }}>
                        {stats.active_retailers} / 30 Market Stalls Active
                    </p>
                </Card>

                {/* KPI 3: Market Pulse & Price Index */}
                <Card interactive style={{ borderTop: '4px solid #6366f1', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>AVERAGE MARKET PRICE</p>
                        <h2 style={{ margin: '8px 0', fontSize: '1.85rem', color: 'var(--accent-cyan)' }}>
                            {latestAvgPrice ? `₱${Number(latestAvgPrice).toFixed(2)}/kg` : '---'}
                        </h2>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-main)' }}>
                        Trend: <span style={{ color: 'var(--accent-cyan)' }}>{stats.sentiment || 'Stable'}</span>
                    </p>
                </Card>

                {/* KPI 4: Weather Data */}
                <Card interactive style={{ background: 'var(--secondary-blue)', border: '1px solid var(--border-industrial)', borderTop: '4px solid var(--accent-cyan)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    {weather ? (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div>
                                <p style={{ margin: 0, fontSize: '0.7rem', fontWeight: '800', color: 'var(--text-muted)' }}>PORT WEATHER</p>
                                <h2 style={{ margin: '6px 0', fontSize: '2rem', color: 'var(--accent-cyan)' }}>{weather.temp}°C</h2>
                                <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-main)', textTransform: 'uppercase', fontWeight: 'bold' }}>{weather.description}</p>
                                <p style={{ margin: '4px 0 0', fontSize: '0.7rem', color: 'var(--accent-cyan)', fontWeight: '700' }}>
                                    Rain: {weather.rain_chance || 0}% | Wind: {weather.wind_speed || 0} m/s
                                </p>
                            </div>
                            <div style={{ background: 'rgba(14, 165, 233, 0.15)', borderRadius: '50%', padding: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                <img
                                    src={`https://openweathermap.org/img/wn/${weather.icon}@2x.png`}
                                    alt={weather.description || 'weather'}
                                    style={{ width: '48px', height: '48px', filter: 'drop-shadow(0 2px 4px rgba(15, 23, 42, 0.25))' }}
                                />
                            </div>
                        </div>
                    ) : (
                        <div>
                            <p style={{ margin: 0, fontSize: '0.7rem', fontWeight: '800', color: 'var(--text-muted)' }}>METEOROLOGICAL DATA</p>
                            <p style={{ margin: '12px 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Syncing weather telemetry...</p>
                        </div>
                    )}
                </Card>
            </div>

            {/* =====================================================================
                TIER 3: PRIMARY ANALYTICS CHARTS (1.45fr / 1fr Side-by-Side)
            ===================================================================== */}
            <div className="animate-fade-in-up delay-2" style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : '1.45fr 1fr',
                gap: '20px',
                marginBottom: '28px'
            }}>
                <Card title={<div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>Market Price Index (7-Day Trend) <span title="Average price per kilogram of fish recorded over the past 7 days." style={{ cursor: 'help', fontSize: '0.8rem', color: 'var(--accent-cyan)' }}>(?)</span></div>}>
                    <div style={{ height: isMobile ? '250px' : '300px', width: '100%' }}>
                        <ResponsiveContainer>
                            <LineChart data={stats.price_trends} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-industrial)" />
                                <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={{ stroke: 'var(--border-industrial)' }} />
                                <YAxis tickFormatter={(v) => `₱${v}`} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={{ stroke: 'var(--border-industrial)' }} />
                                <Tooltip
                                    formatter={(value) => [`₱${Number(value).toFixed(2)}/kg`, 'Avg Price']}
                                    contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-industrial)', color: 'var(--text-main)', borderRadius: '8px' }}
                                />
                                <Line type="monotone" dataKey="price" stroke="var(--accent-cyan)" strokeWidth={3} dot={{ r: 4, fill: 'var(--accent-cyan)' }} activeDot={{ r: 6 }} />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                </Card>

                <Card title={<div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>Species Volume Distribution <span title="Share of top fish species by volume in the port." style={{ cursor: 'help', fontSize: '0.8rem', color: 'var(--accent-cyan)' }}>(?)</span></div>}>
                    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%' }}>
                        <div style={{ height: isMobile ? '210px' : '215px', width: '100%' }}>
                            <ResponsiveContainer>
                                <PieChart>
                                    <Tooltip
                                        formatter={(value, name, props) => [`${Number(value).toFixed(1)}% (${Number(props.payload.volume || 0).toLocaleString()} kg)`, name]}
                                        contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-industrial)', color: 'var(--text-main)', borderRadius: 'var(--radius-sm)' }}
                                    />
                                    <Pie
                                        data={stats.top_species_by_volume}
                                        dataKey="percentage"
                                        nameKey="name"
                                        cx="50%"
                                        cy="50%"
                                        innerRadius={isMobile ? 45 : 55}
                                        outerRadius={isMobile ? 75 : 85}
                                        paddingAngle={4}
                                    >
                                        {(stats.top_species_by_volume || []).map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                                        ))}
                                    </Pie>
                                </PieChart>
                            </ResponsiveContainer>
                        </div>

                        {/* Clean Non-Clipping Legend List */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '8px', marginTop: '8px', paddingTop: '10px', borderTop: '1px solid var(--border-industrial)' }}>
                            {(stats.top_species_by_volume || []).map((item, idx) => (
                                <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.75rem', background: 'var(--secondary-blue)', padding: '5px 10px', borderRadius: '6px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                                        <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: PIE_COLORS[idx % PIE_COLORS.length], flexShrink: 0 }} />
                                        <span style={{ fontWeight: '700', color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.name}</span>
                                    </div>
                                    <span style={{ fontWeight: '800', color: 'var(--accent-cyan)', marginLeft: '6px' }}>{Number(item.percentage).toFixed(0)}%</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </Card>
            </div>

            {/* =====================================================================
                TIER 4: LUCENA CITY POPULATION (PSA) vs. REGISTERED FISH SUPPLY SUFFICIENCY
            ===================================================================== */}
            <div className="animate-fade-in-up delay-3" style={{ marginBottom: '28px' }}>
                <Card
                    style={{ borderTop: '4px solid var(--accent-cyan)' }}
                    title={
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', width: '100%' }}>
                            <div>
                                <div style={{ fontSize: '0.95rem', fontWeight: '800', color: 'var(--primary-navy)' }}>
                                    Fish Supply Sufficiency vs. Lucena City Population (PSA Census)
                                </div>
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: '600', marginTop: '2px' }}>
                                    Evaluates whether the total volume of fish registered in FishLedger is sufficient for the residents of Lucena City (PSA Census: 278,924)
                                </div>
                            </div>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                                <div style={{ display: 'flex', background: 'var(--secondary-blue)', padding: '3px', borderRadius: '6px', border: '1px solid var(--border-industrial)' }}>
                                    {[
                                        { id: '1d', label: 'Today' },
                                        { id: '7d', label: '7-Day' },
                                        { id: '30d', label: '30-Day' },
                                        { id: 'all', label: '1-Year' }
                                    ].map(p => (
                                        <button
                                            key={p.id}
                                            type="button"
                                            onClick={() => setSufficiencyPeriod(p.id)}
                                            style={{
                                                padding: '4px 10px',
                                                fontSize: '0.68rem',
                                                fontWeight: '800',
                                                borderRadius: '4px',
                                                border: 'none',
                                                cursor: 'pointer',
                                                background: sufficiencyPeriod === p.id ? 'var(--accent-cyan)' : 'transparent',
                                                color: sufficiencyPeriod === p.id ? '#fff' : 'var(--text-muted)'
                                            }}
                                        >
                                            {p.label}
                                        </button>
                                    ))}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setSufficiencyView('comparison')}
                                    style={{
                                        padding: '6px 12px',
                                        fontSize: '0.72rem',
                                        fontWeight: '800',
                                        borderRadius: '6px',
                                        cursor: 'pointer',
                                        border: sufficiencyView === 'comparison' ? 'none' : '1px solid var(--border-industrial)',
                                        background: sufficiencyView === 'comparison' ? 'var(--primary-navy)' : 'white',
                                        color: sufficiencyView === 'comparison' ? 'white' : 'var(--text-main)'
                                    }}
                                >
                                    Population vs. Fish Volume
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSufficiencyView('period')}
                                    style={{
                                        padding: '6px 12px',
                                        fontSize: '0.72rem',
                                        fontWeight: '800',
                                        borderRadius: '6px',
                                        cursor: 'pointer',
                                        border: sufficiencyView === 'period' ? 'none' : '1px solid var(--border-industrial)',
                                        background: sufficiencyView === 'period' ? 'var(--primary-navy)' : 'white',
                                        color: sufficiencyView === 'period' ? 'white' : 'var(--text-main)'
                                    }}
                                >
                                    Supply vs. Target by Period
                                </button>
                            </div>
                        </div>
                    }
                >
                    {/* 4 Summary Metrics Strip */}
                    <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                        gap: '15px',
                        marginBottom: '20px'
                    }}>
                        <div style={{ padding: '14px 16px', background: 'var(--secondary-blue)', borderRadius: '10px', borderLeft: '4px solid #1e3a8a' }}>
                            <div style={{ fontSize: '0.68rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                                Lucena City Population (PSA)
                            </div>
                            <div style={{ fontSize: '1.55rem', fontWeight: '900', color: 'var(--primary-navy)', margin: '4px 0' }}>
                                {sufficiencyMetrics.population.toLocaleString()}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                Official PSA Census • FNRI 36.85 kg/yr benchmark
                            </div>
                        </div>

                        <div style={{ padding: '14px 16px', background: 'var(--secondary-blue)', borderRadius: '10px', borderLeft: '4px solid #0ea5e9' }}>
                            <div style={{ fontSize: '0.68rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                                Port Supply ({sufficiencyMetrics.activeLabel})
                            </div>
                            <div style={{ fontSize: '1.55rem', fontWeight: '900', color: 'var(--accent-cyan)', margin: '4px 0' }}>
                                {sufficiencyMetrics.activeRegisteredKg.toLocaleString()} kg
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                Today: {sufficiencyMetrics.currentStockKg.toLocaleString()} kg • 7d: {sufficiencyMetrics.volume7d.toLocaleString()} kg
                            </div>
                        </div>

                        <div style={{ padding: '14px 16px', background: 'var(--secondary-blue)', borderRadius: '10px', borderLeft: '4px solid #f59e0b' }}>
                            <div style={{ fontSize: '0.68rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                                Target Demand ({sufficiencyMetrics.activeLabel})
                            </div>
                            <div style={{ fontSize: '1.55rem', fontWeight: '900', color: '#d97706', margin: '4px 0' }}>
                                {sufficiencyMetrics.targetSupplyKg.toLocaleString()} kg
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                Est. Residents Served: {sufficiencyMetrics.estimatedPeopleServed.toLocaleString()} people
                            </div>
                        </div>

                        <div style={{ padding: '14px 16px', background: 'var(--secondary-blue)', borderRadius: '10px', borderLeft: `4px solid ${sufficiencyMetrics.statusColor}` }}>
                            <div style={{ fontSize: '0.68rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                                Supply Sufficiency Status
                            </div>
                            <div style={{ fontSize: '1.4rem', fontWeight: '900', color: sufficiencyMetrics.statusColor, margin: '4px 0' }}>
                                {sufficiencyMetrics.sufficiencyPct}% ({sufficiencyMetrics.sufficiencyPct >= 100 ? 'ENOUGH' : 'SHORTFALL'})
                            </div>
                            <div style={{ fontSize: '0.7rem', fontWeight: '800', color: sufficiencyMetrics.statusColor }}>
                                ● {sufficiencyMetrics.statusLabel}
                            </div>
                        </div>
                    </div>

                    {/* Sufficiency Progress Bar */}
                    <div style={{ marginBottom: '22px', background: '#f8fafc', padding: '12px 16px', borderRadius: '10px', border: '1px solid var(--border-industrial)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', fontSize: '0.75rem', fontWeight: '800' }}>
                            <span style={{ color: 'var(--primary-navy)' }}>
                                POPULATION DEMAND COVERAGE ({sufficiencyMetrics.populationCoveragePct}% OF LUCENA CITY RESIDENTS COVERED)
                            </span>
                            <span style={{ color: sufficiencyMetrics.statusColor }}>
                                {sufficiencyMetrics.activeRegisteredKg.toLocaleString()} kg Registered / {sufficiencyMetrics.targetSupplyKg.toLocaleString()} kg Target
                            </span>
                        </div>
                        <div style={{ width: '100%', height: '10px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden' }}>
                            <div style={{
                                width: `${Math.min(100, sufficiencyMetrics.sufficiencyPct)}%`,
                                height: '100%',
                                background: sufficiencyMetrics.statusColor,
                                transition: 'width 0.5s ease'
                            }} />
                        </div>
                    </div>

                    {/* Interactive Comparison Graph */}
                    <div style={{ height: isMobile ? '270px' : '320px', width: '100%' }}>
                        <ResponsiveContainer>
                            {sufficiencyView === 'comparison' ? (
                                <BarChart data={sufficiencyMetrics.directComparisonData} margin={{ top: 15, right: 25, left: 15, bottom: 10 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-industrial)" />
                                    <XAxis dataKey="metric" tick={{ fontSize: 11, fontWeight: 700, fill: 'var(--text-main)' }} axisLine={{ stroke: 'var(--border-industrial)' }} />
                                    <YAxis tickFormatter={(v) => v.toLocaleString()} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={{ stroke: 'var(--border-industrial)' }} />
                                    <Tooltip
                                        formatter={(value, name, props) => [
                                            `${Number(value).toLocaleString()} ${props.payload.unit}`,
                                            props.payload.description
                                        ]}
                                        contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-industrial)', color: 'var(--text-main)', borderRadius: '8px' }}
                                    />
                                    <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={75}>
                                        {sufficiencyMetrics.directComparisonData.map((entry, idx) => (
                                            <Cell key={`bar-${idx}`} fill={entry.color} />
                                        ))}
                                    </Bar>
                                </BarChart>
                            ) : (
                                <BarChart data={sufficiencyMetrics.periodComparisonData} margin={{ top: 15, right: 25, left: 15, bottom: 10 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-industrial)" />
                                    <XAxis dataKey="period" tick={{ fontSize: 11, fontWeight: 700, fill: 'var(--text-main)' }} axisLine={{ stroke: 'var(--border-industrial)' }} />
                                    <YAxis tickFormatter={(v) => `${v.toLocaleString()} kg`} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={{ stroke: 'var(--border-industrial)' }} />
                                    <Tooltip
                                        formatter={(value, name) => [`${Number(value).toLocaleString()} kg`, name]}
                                        contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-industrial)', color: 'var(--text-main)', borderRadius: '8px' }}
                                    />
                                    <Legend />
                                    <Bar dataKey="registered_kg" name="Registered Fish Supply (kg)" fill="#0ea5e9" radius={[6, 6, 0, 0]} maxBarSize={55} />
                                    <Bar dataKey="target_demand_kg" name="Target Population Demand (kg)" fill="#f59e0b" radius={[6, 6, 0, 0]} maxBarSize={55} />
                                </BarChart>
                            )}
                        </ResponsiveContainer>
                    </div>
                </Card>
            </div>

            {/* =====================================================================
                TIER 5: LIVE OPERATIONS & ADVISORIES (1fr / 1fr Side-by-Side)
            ===================================================================== */}
            <div className="animate-fade-in-up delay-4" style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
                gap: '20px',
                marginBottom: '28px'
            }}>
                {/* Live Port Activity Feed */}
                <Card
                    title={
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', width: '100%' }}>
                            <span>Recent Port Activity</span>
                            <div style={{ display: 'flex', gap: '4px', background: 'var(--secondary-blue)', padding: '3px', borderRadius: '6px', border: '1px solid var(--border-industrial)' }}>
                                {[
                                    { id: 'all', label: 'All' },
                                    { id: 'delivery', label: 'Unloadings' },
                                    { id: 'price', label: 'Stall Prices' }
                                ].map(tab => (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setActivityFilter(tab.id)}
                                        style={{
                                            padding: '3px 8px',
                                            fontSize: '0.65rem',
                                            fontWeight: '800',
                                            borderRadius: '4px',
                                            border: 'none',
                                            cursor: 'pointer',
                                            background: activityFilter === tab.id ? 'var(--primary-navy)' : 'transparent',
                                            color: activityFilter === tab.id ? '#fff' : 'var(--text-muted)'
                                        }}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    }
                >
                    <div style={{ maxHeight: '360px', overflowY: 'auto', paddingRight: '6px' }}>
                        {(() => {
                            const filteredActivities = realtimeUpdates.filter(u => {
                                if (activityFilter === 'delivery') return u.type === 'DELIVERY_UPDATE';
                                if (activityFilter === 'price') return u.type === 'PRICE_UPDATE';
                                return true;
                            });
                            if (filteredActivities.length === 0) {
                                return <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontStyle: 'italic' }}>No recent port activity logged for this filter.</p>;
                            }
                            return filteredActivities.map((update, i) => {
                                const isDelivery = update.type === 'DELIVERY_UPDATE';
                                const isPrice = update.type === 'PRICE_UPDATE';
                                const isBulletin = update.type === 'BULLETIN_UPDATE';
                                const isVessel = update.type === 'VESSEL_LOCATION_UPDATE';

                                const borderColor = isDelivery
                                    ? 'var(--success-green)'
                                    : isPrice
                                        ? 'var(--accent-cyan)'
                                        : 'var(--safety-orange)';

                                return (
                                    <div key={i} style={{
                                        padding: '12px',
                                        marginBottom: '8px',
                                        borderRadius: 'var(--radius-sm)',
                                        background: 'var(--secondary-blue)',
                                        borderLeft: `4px solid ${borderColor}`,
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: '10px'
                                    }}>
                                        <div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', fontWeight: '800', fontSize: '0.84rem', color: 'var(--text-main)' }}>
                                                <span style={{
                                                    fontSize: '0.6rem',
                                                    padding: '2px 7px',
                                                    borderRadius: '4px',
                                                    fontWeight: '800',
                                                    background: isDelivery ? 'rgba(16, 185, 129, 0.12)' : isPrice ? 'rgba(14, 165, 233, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                                                    color: borderColor
                                                }}>
                                                    {isDelivery ? 'PORT UNLOADING' : isPrice ? 'STALL PRICE' : isBulletin ? 'ADVISORY' : 'VESSEL ARRIVAL'}
                                                </span>
                                                <span>{update.fish_name || update.title || update.name || 'Port Event'}</span>
                                                {update.category && (
                                                    <span style={{
                                                        fontSize: '0.58rem',
                                                        padding: '2px 6px',
                                                        borderRadius: '10px',
                                                        border: `1px solid ${update.category === 'freshwater' ? 'var(--accent-cyan)' : 'var(--border-industrial)'}`,
                                                        color: update.category === 'freshwater' ? 'var(--accent-cyan)' : 'var(--text-muted)',
                                                        background: 'white',
                                                        textTransform: 'uppercase'
                                                    }}>
                                                        {update.category}
                                                    </span>
                                                )}
                                                {isPrice && update.availability && (
                                                    <span style={{
                                                        fontSize: '0.58rem',
                                                        padding: '2px 6px',
                                                        borderRadius: '10px',
                                                        fontWeight: '800',
                                                        background: update.availability === 'Available' ? 'rgba(16, 185, 129, 0.12)' : update.availability === 'Low Stock' ? 'rgba(245, 158, 11, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                                                        color: update.availability === 'Available' ? 'var(--success-green)' : update.availability === 'Low Stock' ? 'var(--safety-orange)' : 'var(--fail-red)'
                                                    }}>
                                                        {update.availability}
                                                    </span>
                                                )}
                                            </div>
                                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                                {isDelivery
                                                    ? `${update.source || 'Fishing Vessel'} • Origin: ${update.origin || 'Tayabas Bay'} • ${update.timestamp}`
                                                    : isPrice
                                                        ? `${update.retailer || 'Market Stall'}${update.stall_number ? ` (${update.stall_number})` : ''} • Origin: ${update.origin || 'Local Catch'} • ${update.timestamp}`
                                                        : `${update.supplier || update.category || 'Port Control'} • ${update.timestamp}`}
                                            </div>
                                        </div>
                                        <div style={{ fontWeight: '900', fontSize: '0.92rem', color: borderColor, whiteSpace: 'nowrap', textAlign: 'right' }}>
                                            {isPrice
                                                ? `₱${Number(update.price || 0).toFixed(2)}/kg`
                                                : isDelivery
                                                    ? `+${Number(update.quantity || 0).toLocaleString()} kg`
                                                    : isVessel
                                                        ? (update.status || 'DOCKED').toUpperCase()
                                                        : 'NEW'}
                                        </div>
                                    </div>
                                );
                            });
                        })()}
                    </div>
                </Card>

                {/* Official Port Bulletin Board */}
                <BulletinBoard bulletins={bulletins} />
            </div>

            {/* =====================================================================
                TIER 6: SEASONAL INSIGHTS & TOP SUPPLYING MUNICIPALITIES (2-Column Grid)
            ===================================================================== */}
            {publicData && (
                <div className="animate-fade-in-up delay-5" style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? '1fr' : '1.2fr 1fr',
                    gap: '20px',
                    marginBottom: '30px'
                }}>
                    <Card title={`Seasonal Outlook & Catch (${publicData.month || ''})`}>
                        <p style={{ margin: '0 0 16px 0', fontSize: '0.88rem', lineHeight: '1.6', color: 'var(--text-main)', background: 'rgba(14, 165, 233, 0.05)', padding: '12px 15px', borderRadius: '8px', borderLeft: '3px solid var(--accent-cyan)' }}>
                            {publicData.outlook}
                        </p>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px' }}>
                            {(publicData.seasonal_fish || []).map((fish, index) => (
                                <div key={index} style={{
                                    padding: '12px',
                                    borderRadius: '10px',
                                    background: 'var(--secondary-blue)',
                                    border: '1px solid var(--border-industrial)',
                                    textAlign: 'center'
                                }}>
                                    {fish.image && (
                                        <img
                                            src={`${window.location.protocol}//${window.location.hostname}:8000${fish.image}`}
                                            alt={fish.fish_name}
                                            style={{ width: '100%', height: '90px', objectFit: 'cover', borderRadius: '6px', marginBottom: '8px' }}
                                        />
                                    )}
                                    <div style={{ fontWeight: '800', fontSize: '0.9rem', color: 'var(--text-main)' }}>{fish.fish_name}</div>
                                    <div style={{ fontWeight: '800', fontSize: '0.95rem', color: 'var(--accent-cyan)', margin: '4px 0' }}>
                                        ₱{fish.current_price.toFixed(2)}/kg
                                    </div>
                                    <div style={{
                                        fontSize: '0.72rem',
                                        fontWeight: '700',
                                        color: fish.trend === 'Increase' ? 'var(--fail-red)' : fish.trend === 'Decrease' ? 'var(--success-green)' : 'var(--text-muted)'
                                    }}>
                                        Trend: {fish.trend}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>

                    <Card title="TOP SUPPLYING MUNICIPALITIES">
                        <div className="table-responsive" style={{ border: 'none', maxHeight: '380px', overflowY: 'auto' }}>
                            <table className="table" style={{ minWidth: '100%' }}>
                                <thead>
                                    <tr>
                                        <th>Rank</th>
                                        <th>Municipality</th>
                                        <th>Volume (kg)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(publicData.top_suppliers || []).map((supplier, index) => (
                                        <tr key={index}>
                                            <td style={{ fontWeight: 'bold', color: 'var(--accent-cyan)' }}>#{index + 1}</td>
                                            <td style={{ fontWeight: '600' }}>{supplier.location}</td>
                                            <td>{Number(supplier.volume).toLocaleString()} kg</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                </div>
            )}

            <style>
                {`
                @keyframes pulse-alert {
                    0% { box-shadow: 0 0 0 0 rgba(255, 71, 87, 0.4); }
                    70% { box-shadow: 0 0 0 10px rgba(255, 71, 87, 0); }
                    100% { box-shadow: 0 0 0 0 rgba(255, 71, 87, 0); }
                }
                `}
            </style>
        </div>
    );
};

export default Dashboard;
