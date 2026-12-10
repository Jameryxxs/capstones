import React from 'react';
import Card from './Card';

/* ============================================================================
   SHARED WEATHER CARD (reused cleanly across role dashboards)
============================================================================ */
export const WeatherKpiCard = ({ weather, title = 'PORT WEATHER', showSeaSafety = false }) => {
    const wind = Number(weather?.wind_speed || 0);
    const seaSafety = wind > 10
        ? { label: 'Rough Sea / Caution', color: '#dc2626', bg: '#fef2f2' }
        : wind >= 6
            ? { label: 'Moderate Wind', color: '#d97706', bg: '#fffbeb' }
            : { label: 'Calm / Favorable', color: '#059669', bg: '#ecfdf5' };

    return (
        <Card
            interactive
            style={{
                background: 'var(--secondary-blue)',
                border: '1px solid var(--border-industrial)',
                borderTop: '4px solid var(--accent-cyan)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between'
            }}
        >
            {weather ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                    <div>
                        <p style={{ margin: 0, fontSize: '0.7rem', fontWeight: '800', color: 'var(--text-muted)' }}>{title}</p>
                        <h2 style={{ margin: '6px 0', fontSize: '1.9rem', color: 'var(--accent-cyan)' }}>{weather.temp}°C</h2>
                        <p style={{ margin: 0, fontSize: '0.74rem', color: 'var(--text-main)', textTransform: 'uppercase', fontWeight: 'bold' }}>
                            {weather.description}
                        </p>
                        <p style={{ margin: '4px 0 0', fontSize: '0.7rem', color: 'var(--accent-cyan)', fontWeight: '700' }}>
                            Rain: {weather.rain_chance || 0}% | Wind: {weather.wind_speed || 0} m/s
                        </p>
                        {showSeaSafety && (
                            <span style={{
                                display: 'inline-block',
                                marginTop: '6px',
                                padding: '2px 8px',
                                borderRadius: '999px',
                                fontSize: '0.66rem',
                                fontWeight: '800',
                                background: seaSafety.bg,
                                color: seaSafety.color
                            }}>
                                {seaSafety.label}
                            </span>
                        )}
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
                    <p style={{ margin: 0, fontSize: '0.7rem', fontWeight: '800', color: 'var(--text-muted)' }}>{title}</p>
                    <p style={{ margin: '12px 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Syncing weather telemetry...</p>
                </div>
            )}
        </Card>
    );
};

/* ============================================================================
   1. ADMIN GOVERNANCE BAR (Added cleanly at top of Admin Dashboard)
============================================================================ */
export const AdminGovernanceStrip = ({ roleData, navigate }) => {
    const pendingApps = roleData.pendingApps || [];
    const vacantCodes = roleData.vacantStallCodes || [];

    return (
        <div
            className="animate-fade-in-up"
            style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '16px',
                marginBottom: '22px'
            }}
        >
            <div
                onClick={() => navigate('/applications')}
                style={{
                    background: pendingApps.length > 0 ? '#fffbeb' : '#ffffff',
                    border: `1px solid ${pendingApps.length > 0 ? '#fcd34d' : 'var(--border-industrial)'}`,
                    borderLeft: `4px solid ${pendingApps.length > 0 ? '#d97706' : '#059669'}`,
                    borderRadius: 'var(--radius-md)',
                    padding: '14px 16px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '6px'
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        Pending Applications
                    </span>
                    <span style={{ fontSize: '0.7rem', fontWeight: '800', color: pendingApps.length > 0 ? '#b45309' : '#059669' }}>
                        Review →
                    </span>
                </div>
                <div style={{ fontSize: '1.55rem', fontWeight: '900', color: pendingApps.length > 0 ? '#b45309' : 'var(--primary-navy)' }}>
                    {pendingApps.length}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                    {pendingApps.length > 0
                        ? `Latest: ${pendingApps[0].full_name} (${pendingApps[0].requested_role})`
                        : 'All registration applications reviewed'}
                </div>
            </div>

            <div
                onClick={() => navigate('/market-map')}
                style={{
                    background: '#ffffff',
                    border: '1px solid var(--border-industrial)',
                    borderLeft: '4px solid #0284c7',
                    borderRadius: 'var(--radius-md)',
                    padding: '14px 16px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '6px'
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        Vacant Stalls Available
                    </span>
                    <span style={{ fontSize: '0.7rem', fontWeight: '800', color: '#0284c7' }}>
                        Stall Map →
                    </span>
                </div>
                <div style={{ fontSize: '1.55rem', fontWeight: '900', color: '#059669' }}>
                    {vacantCodes.length} <span style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--text-muted)' }}>of 30 Stalls</span>
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                    {vacantCodes.length > 0
                        ? `Open: ${vacantCodes.slice(0, 5).join(', ')}${vacantCodes.length > 5 ? ` +${vacantCodes.length - 5}` : ''}`
                        : 'All 30 stalls currently occupied'}
                </div>
            </div>

            <div
                onClick={() => navigate('/my-stall')}
                style={{
                    background: '#ffffff',
                    border: '1px solid var(--border-industrial)',
                    borderLeft: '4px solid var(--primary-navy)',
                    borderRadius: 'var(--radius-md)',
                    padding: '14px 16px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '6px'
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        Assisted Stall Manager
                    </span>
                    <span style={{ fontSize: '0.7rem', fontWeight: '800', color: 'var(--primary-navy)' }}>
                        Manage Fish →
                    </span>
                </div>
                <div style={{ fontSize: '1.08rem', fontWeight: '800', color: 'var(--primary-navy)', marginTop: '2px' }}>
                    Edit Any Active Stall
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                    Add or adjust stall fish prices &amp; stock directly
                </div>
            </div>

            <div
                onClick={() => navigate('/staff-management')}
                style={{
                    background: '#ffffff',
                    border: '1px solid var(--border-industrial)',
                    borderLeft: '4px solid #6366f1',
                    borderRadius: 'var(--radius-md)',
                    padding: '14px 16px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '6px'
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        User Accounts &amp; Reports
                    </span>
                    <span style={{ fontSize: '0.7rem', fontWeight: '800', color: '#4f46e5' }}>
                        Accounts →
                    </span>
                </div>
                <div style={{ fontSize: '1.08rem', fontWeight: '800', color: 'var(--primary-navy)', marginTop: '2px' }}>
                    Passcode Vault &amp; PDFs
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                    Manage staff roles, credentials &amp; Bantay Presyo
                </div>
            </div>
        </div>
    );
};

/* ============================================================================
   2. PORT STAFF FIELD OPERATIONS WORKSPACE
============================================================================ */
export const StaffOperationsTop = ({ stats, sufficiencyMetrics, weather, roleData, navigate, isMobile }) => {
    const recentDeliveries = roleData.recentDeliveries || [];
    const todayStr = new Date().toISOString().split('T')[0];
    const todayDeliveries = recentDeliveries.filter(d => d.delivery_date === todayStr);
    const vacantCount = (roleData.vacantStallCodes || []).length;

    return (
        <>
            {/* Staff KPI Cards */}
            <div
                className="animate-fade-in-up delay-1 mobile-kpi-grid"
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                    gap: '18px',
                    marginBottom: '20px',
                    alignItems: 'stretch'
                }}
            >
                <Card interactive style={{ borderTop: '4px solid var(--accent-cyan)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div>
                            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>TODAY'S OFFICIAL LANDINGS</p>
                            <h2 style={{ margin: '8px 0', fontSize: '1.85rem', color: 'var(--text-main)' }}>
                                {(sufficiencyMetrics.currentStockKg / 1000).toFixed(2)} M.T.
                            </h2>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', alignItems: 'flex-end' }}>
                            <button
                                type="button"
                                onClick={() => navigate('/data-entry')}
                                style={{
                                    padding: '7px 11px',
                                    background: 'var(--primary-navy)',
                                    color: '#ffffff',
                                    border: 'none',
                                    borderRadius: 'var(--radius-sm)',
                                    fontWeight: '800',
                                    fontSize: '0.68rem',
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap'
                                }}
                            >
                                + Encode Supply
                            </button>
                            <button
                                type="button"
                                onClick={() => navigate('/supply-records')}
                                style={{
                                    padding: '4px 9px',
                                    background: '#f1f5f9',
                                    color: '#0f172a',
                                    border: '1px solid #cbd5e1',
                                    borderRadius: 'var(--radius-sm)',
                                    fontWeight: '700',
                                    fontSize: '0.65rem',
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap'
                                }}
                            >
                                Daily Records →
                            </button>
                        </div>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                        {sufficiencyMetrics.currentStockKg.toLocaleString()} kg logged ({todayDeliveries.length} unloading entries today)
                    </p>
                </Card>

                <Card interactive style={{ borderTop: '4px solid var(--success-green)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div>
                            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>STALLS TO MONITOR &amp; ASSIST</p>
                            <h2 style={{ margin: '8px 0', fontSize: '1.85rem', color: 'var(--success-green)' }}>
                                {stats.active_retailers} / 30
                            </h2>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/my-stall')}
                            style={{
                                padding: '7px 11px',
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
                            Manage Stalls
                        </button>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                        {vacantCount} Vacant Stalls • Tap to add or update retailer fish listings
                    </p>
                </Card>

                <Card interactive style={{ borderTop: '4px solid #6366f1', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div>
                            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>FIELD QUICK ACTIONS</p>
                            <h2 style={{ margin: '8px 0', fontSize: '1.25rem', color: 'var(--primary-navy)' }}>
                                Port Operations
                            </h2>
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            onClick={() => navigate('/bulletin-management')}
                            style={{ padding: '6px 10px', fontSize: '0.7rem', fontWeight: '700', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', cursor: 'pointer' }}
                        >
                            Post Bulletin
                        </button>
                        <button
                            type="button"
                            onClick={() => navigate('/market-map')}
                            style={{ padding: '6px 10px', fontSize: '0.7rem', fontWeight: '700', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', cursor: 'pointer' }}
                        >
                            Stall Map
                        </button>
                        <button
                            type="button"
                            onClick={() => navigate('/monitoring')}
                            style={{ padding: '6px 10px', fontSize: '0.7rem', fontWeight: '700', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', cursor: 'pointer' }}
                        >
                            Live Vessels
                        </button>
                    </div>
                </Card>

                <WeatherKpiCard weather={weather} title="WHARF WEATHER" />
            </div>

            {/* Staff Recent Unloadings Log Card */}
            <div style={{ marginBottom: '24px' }}>
                <Card
                    title="Recent Official Port Unloadings (Field Tally Log)"
                    extra={
                        <button
                            type="button"
                            onClick={() => navigate('/data-entry')}
                            style={{
                                padding: '5px 11px',
                                fontSize: '0.72rem',
                                fontWeight: '800',
                                background: 'var(--primary-navy)',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '5px',
                                cursor: 'pointer'
                            }}
                        >
                            + New Supply Entry
                        </button>
                    }
                >
                    <div className="table-responsive" style={{ border: 'none' }}>
                        <table className="table" style={{ minWidth: isMobile ? '540px' : '100%' }}>
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Species</th>
                                    <th>Vessel / Supplier</th>
                                    <th>Origin</th>
                                    <th>Landed Volume</th>
                                    <th>Recorded By</th>
                                </tr>
                            </thead>
                            <tbody>
                                {recentDeliveries.length > 0 ? recentDeliveries.slice(0, 6).map((d) => (
                                    <tr key={d.id}>
                                        <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: '600' }}>{d.delivery_date}</td>
                                        <td style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>{d.fish_name}</td>
                                        <td style={{ fontSize: '0.8rem' }}>{d.boat_name || d.supplier_name || 'Port Unloading'}</td>
                                        <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{d.origin || 'Tayabas Bay'}</td>
                                        <td style={{ fontWeight: '800', color: '#059669' }}>{Number(d.quantity || 0).toLocaleString()} kg</td>
                                        <td style={{ fontSize: '0.75rem', fontWeight: '700', color: '#0369a1' }}>{d.recorded_by_name || 'Port Staff'}</td>
                                    </tr>
                                )) : (
                                    <tr>
                                        <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                                            No official supply unloadings recorded yet.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </Card>
            </div>
        </>
    );
};

/* ============================================================================
   3. RETAILER STALL & PRICE COMPETITIVENESS DASHBOARD
============================================================================ */
export const RetailerDashboardView = ({ stats, latestAvgPrice, weather, bulletins, roleData, navigate, isMobile, BulletinBoard }) => {
    const profile = roleData.retailerProfile;
    const myListings = roleData.retailerListings || [];
    const stallCode = profile?.stall_number || 'N/A';

    // Lookup prevailing port averages by species name
    const portAvgBySpecies = {};
    (stats.species_prices || []).forEach(sp => {
        const key = (sp.name || sp.fish_name || '').toLowerCase();
        if (key) portAvgBySpecies[key] = Number(sp.price ?? sp.avg_price ?? 0);
    });

    const inStockCount = myListings.filter(item => Number(item.quantity_available || 0) >= 50).length;
    const lowStockCount = myListings.filter(item => {
        const q = Number(item.quantity_available || 0);
        return q > 0 && q < 50;
    }).length;
    const outStockCount = myListings.filter(item => Number(item.quantity_available || 0) <= 0).length;

    return (
        <>
            {/* Retailer 4 Personalized KPI Cards */}
            <div
                className="animate-fade-in-up delay-1 mobile-kpi-grid"
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                    gap: '18px',
                    marginBottom: '22px',
                    alignItems: 'stretch'
                }}
            >
                <Card interactive style={{ borderTop: '4px solid var(--success-green)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div>
                            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>MY ASSIGNED STALL</p>
                            <h2 style={{ margin: '8px 0 4px', fontSize: '1.85rem', color: 'var(--success-green)' }}>
                                Stall {stallCode}
                            </h2>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/my-stall')}
                            style={{
                                padding: '7px 11px',
                                background: 'var(--primary-navy)',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: 'var(--radius-sm)',
                                fontWeight: '800',
                                fontSize: '0.68rem',
                                cursor: 'pointer',
                                whiteSpace: 'nowrap'
                            }}
                        >
                            Update Prices
                        </button>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                        {profile?.business_name || 'Verified Stall'} • Status: <strong style={{ color: 'var(--success-green)' }}>{profile?.status || 'Active'}</strong>
                    </p>
                </Card>

                <Card interactive style={{ borderTop: '4px solid var(--accent-cyan)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>MY ACTIVE FISH LISTINGS</p>
                        <h2 style={{ margin: '8px 0', fontSize: '1.85rem', color: 'var(--text-main)' }}>
                            {myListings.length} Species
                        </h2>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.73rem', fontWeight: '700', color: 'var(--text-muted)' }}>
                        <span style={{ color: 'var(--success-green)' }}>{inStockCount} Well Stocked</span>
                        <button
                            type="button"
                            onClick={() => navigate('/market-map', { state: { highlightStall: stallCode } })}
                            style={{ background: 'none', border: 'none', color: 'var(--accent-cyan)', fontWeight: '800', cursor: 'pointer', padding: 0, fontSize: '0.73rem' }}
                        >
                            View on Map →
                        </button>
                    </div>
                </Card>

                <Card interactive style={{ borderTop: `4px solid ${(lowStockCount + outStockCount) > 0 ? '#f59e0b' : 'var(--success-green)'}`, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>STOCK ALERTS ON MY TABLE</p>
                        <h2 style={{ margin: '8px 0', fontSize: '1.75rem', color: (lowStockCount + outStockCount) > 0 ? '#d97706' : 'var(--success-green)' }}>
                            {(lowStockCount + outStockCount) > 0 ? `${lowStockCount + outStockCount} Needs Restock` : 'All Stocked'}
                        </h2>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.73rem', fontWeight: '700', color: 'var(--text-muted)' }}>
                        {lowStockCount} Low Stock (&lt;50 kg) • {outStockCount} Sold Out • Port Avg: {latestAvgPrice ? `₱${Number(latestAvgPrice).toFixed(2)}/kg` : '---'}
                    </p>
                </Card>

                <WeatherKpiCard weather={weather} title="PORT WEATHER" />
            </div>

            {/* Retailer Main 2-Column Workspace: My Prices vs Port Average + Bulletins */}
            <div
                className="animate-fade-in-up delay-2"
                style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? '1fr' : '1.45fr 1fr',
                    gap: '20px',
                    marginBottom: '26px'
                }}
            >
                <Card
                    title={`My Stall (${stallCode}) Prices vs. Port Market Average`}
                    extra={
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                onClick={() => navigate('/prices')}
                                style={{ padding: '5px 10px', fontSize: '0.72rem', fontWeight: '700', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', cursor: 'pointer' }}
                            >
                                Compare All Stalls
                            </button>
                            <button
                                type="button"
                                onClick={() => navigate('/my-stall')}
                                style={{ padding: '5px 10px', fontSize: '0.72rem', fontWeight: '800', borderRadius: '5px', border: 'none', background: 'var(--primary-navy)', color: '#ffffff', cursor: 'pointer' }}
                            >
                                + Add / Edit Fish
                            </button>
                        </div>
                    }
                >
                    <div className="table-responsive" style={{ border: 'none' }}>
                        <table className="table" style={{ minWidth: isMobile ? '520px' : '100%' }}>
                            <thead>
                                <tr>
                                    <th>Fish Species</th>
                                    <th>My Price</th>
                                    <th>Port Avg</th>
                                    <th>Competitiveness</th>
                                    <th>Table Stock</th>
                                </tr>
                            </thead>
                            <tbody>
                                {myListings.length > 0 ? myListings.map((item) => {
                                    const myPrice = Number(item.price_per_kilo || 0);
                                    const portAvg = portAvgBySpecies[(item.fish_name || '').toLowerCase()] || 0;
                                    const diff = portAvg > 0 ? myPrice - portAvg : 0;
                                    const qty = Number(item.quantity_available || 0);

                                    let compLabel = 'At Market Avg';
                                    let compColor = '#475569';
                                    let compBg = '#f1f5f9';
                                    if (portAvg > 0 && diff <= -2) {
                                        compLabel = `₱${Math.abs(diff).toFixed(0)} Below Avg`;
                                        compColor = '#15803d';
                                        compBg = '#dcfce7';
                                    } else if (portAvg > 0 && diff >= 2) {
                                        compLabel = `₱${diff.toFixed(0)} Above Avg`;
                                        compColor = '#b45309';
                                        compBg = '#fef3c7';
                                    }

                                    return (
                                        <tr key={item.id}>
                                            <td>
                                                <div style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>{item.fish_name}</div>
                                                {item.created_by_role === 'staff' && (
                                                    <div style={{ fontSize: '0.66rem', color: '#0369a1', fontWeight: '700' }}>
                                                        Updated by Staff: {item.created_by_name}
                                                    </div>
                                                )}
                                            </td>
                                            <td style={{ fontWeight: '800', color: 'var(--accent-cyan)' }}>₱{myPrice.toFixed(2)}/kg</td>
                                            <td style={{ fontWeight: '600', color: 'var(--text-muted)' }}>
                                                {portAvg > 0 ? `₱${portAvg.toFixed(2)}/kg` : '—'}
                                            </td>
                                            <td>
                                                <span style={{
                                                    padding: '3px 8px',
                                                    borderRadius: '10px',
                                                    fontSize: '0.68rem',
                                                    fontWeight: '800',
                                                    background: compBg,
                                                    color: compColor,
                                                    whiteSpace: 'nowrap'
                                                }}>
                                                    {compLabel}
                                                </span>
                                            </td>
                                            <td style={{ fontWeight: '800', color: qty <= 0 ? '#dc2626' : qty < 50 ? '#d97706' : '#059669' }}>
                                                {qty <= 0 ? 'Sold Out' : `${qty} kg`}
                                            </td>
                                        </tr>
                                    );
                                }) : (
                                    <tr>
                                        <td colSpan={5} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                                            No fish listings posted on Stall {stallCode} yet. Click <strong>+ Add / Edit Fish</strong> to list today's catch.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </Card>

                <BulletinBoard bulletins={bulletins} />
            </div>
        </>
    );
};

/* ============================================================================
   4. SUPPLIER VESSEL, LIVE GPS & PORT DEMAND DASHBOARD
============================================================================ */
export const SupplierDashboardView = ({ stats, weather, bulletins, roleData, navigate, isMobile, BulletinBoard }) => {
    const vessel = roleData.supplierProfile;
    const myDeliveries = roleData.supplierDeliveries || [];
    const totalDeliveredKg = myDeliveries.reduce((sum, d) => sum + Number(d.quantity || 0), 0);
    const statusText = (vessel?.status || 'docked').replace('_', ' ').toUpperCase();
    const statusColor = vessel?.status === 'in_transit' ? '#0284c7' : vessel?.status === 'at_sea' ? '#d97706' : '#059669';

    // Top species prices to help supplier see high-value market demand
    const demandSpecies = [...(stats.species_prices || [])]
        .sort((a, b) => Number(b.price ?? b.avg_price ?? 0) - Number(a.price ?? a.avg_price ?? 0))
        .slice(0, 7);

    return (
        <>
            {/* Supplier 4 Personalized KPI Cards */}
            <div
                className="animate-fade-in-up delay-1 mobile-kpi-grid"
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                    gap: '18px',
                    marginBottom: '22px',
                    alignItems: 'stretch'
                }}
            >
                <Card interactive style={{ borderTop: `4px solid ${statusColor}`, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div>
                            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>MY VESSEL / TRANSPORT STATUS</p>
                            <h2 style={{ margin: '8px 0 4px', fontSize: '1.65rem', color: statusColor }}>
                                {statusText}
                            </h2>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/my-stall')}
                            style={{
                                padding: '7px 11px',
                                background: '#059669',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: 'var(--radius-sm)',
                                fontWeight: '800',
                                fontSize: '0.68rem',
                                cursor: 'pointer',
                                whiteSpace: 'nowrap'
                            }}
                        >
                            Start Live GPS
                        </button>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                        {vessel?.boat_name || vessel?.supplier_name || 'Registered Unit'} • {vessel?.supplier_type === 'external' ? 'Cold-Chain Truck' : 'Fishing Vessel'}
                    </p>
                </Card>

                <Card interactive style={{ borderTop: '4px solid var(--accent-cyan)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>FISHING GROUND / ORIGIN</p>
                        <h2 style={{ margin: '8px 0', fontSize: '1.45rem', color: 'var(--primary-navy)' }}>
                            {vessel?.location_name || 'Tayabas Bay'}
                        </h2>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                        <span>ETA Date: {vessel?.arrival_date || 'Scheduled'}</span>
                        <button
                            type="button"
                            onClick={() => navigate('/monitoring')}
                            style={{ background: 'none', border: 'none', color: 'var(--accent-cyan)', fontWeight: '800', cursor: 'pointer', padding: 0, fontSize: '0.73rem' }}
                        >
                            Fleet Map →
                        </button>
                    </div>
                </Card>

                <Card interactive style={{ borderTop: '4px solid #6366f1', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>MY VERIFIED PORT LANDINGS</p>
                        <h2 style={{ margin: '8px 0', fontSize: '1.8rem', color: 'var(--primary-navy)' }}>
                            {(totalDeliveredKg / 1000).toFixed(2)} M.T.
                        </h2>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                        {totalDeliveredKg.toLocaleString()} kg across {myDeliveries.length} verified port deliveries
                    </p>
                </Card>

                <WeatherKpiCard weather={weather} title="MARINE WEATHER & WIND" showSeaSafety />
            </div>

            {/* Supplier 2-Column Workspace: My Verified Landings + High-Value Species Demand */}
            <div
                className="animate-fade-in-up delay-2"
                style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? '1fr' : '1.25fr 1fr',
                    gap: '20px',
                    marginBottom: '26px'
                }}
            >
                <Card
                    title="My Verified Port Catch Deliveries"
                    extra={
                        <button
                            type="button"
                            onClick={() => navigate('/my-stall')}
                            style={{ padding: '5px 10px', fontSize: '0.72rem', fontWeight: '800', borderRadius: '5px', border: 'none', background: 'var(--primary-navy)', color: '#ffffff', cursor: 'pointer' }}
                        >
                            Update Vessel / GPS
                        </button>
                    }
                >
                    <div className="table-responsive" style={{ border: 'none' }}>
                        <table className="table" style={{ minWidth: isMobile ? '460px' : '100%' }}>
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Species</th>
                                    <th>Landed Volume</th>
                                    <th>Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {myDeliveries.length > 0 ? myDeliveries.slice(0, 7).map((d) => (
                                    <tr key={d.id}>
                                        <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: '600' }}>{d.delivery_date}</td>
                                        <td style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>{d.fish_name}</td>
                                        <td style={{ fontWeight: '800', color: '#059669' }}>{Number(d.quantity || 0).toLocaleString()} kg</td>
                                        <td>
                                            <span style={{
                                                padding: '3px 8px',
                                                borderRadius: '10px',
                                                fontSize: '0.68rem',
                                                fontWeight: '800',
                                                background: '#dcfce7',
                                                color: '#15803d',
                                                textTransform: 'uppercase'
                                            }}>
                                                {d.delivery_status || 'Delivered'}
                                            </span>
                                        </td>
                                    </tr>
                                )) : (
                                    <tr>
                                        <td colSpan={4} style={{ textAlign: 'center', padding: '28px', color: 'var(--text-muted)' }}>
                                            No verified landings logged for your unit yet. Official unloading weights are recorded by PFDA Port Staff upon arrival.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </Card>

                <Card
                    title="Top Retail Fish Prices at Lucena Port Today"
                    extra={
                        <button
                            type="button"
                            onClick={() => navigate('/prices')}
                            style={{ padding: '5px 10px', fontSize: '0.72rem', fontWeight: '700', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', cursor: 'pointer' }}
                        >
                            Full Price List
                        </button>
                    }
                >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {demandSpecies.map((sp, i) => (
                            <div
                                key={sp.id || sp.fish_id || i}
                                style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    padding: '9px 12px',
                                    borderRadius: '8px',
                                    background: 'var(--secondary-blue)',
                                    border: '1px solid var(--border-industrial)'
                                }}
                            >
                                <div>
                                    <div style={{ fontWeight: '800', fontSize: '0.84rem', color: 'var(--primary-navy)' }}>{sp.name || sp.fish_name}</div>
                                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                                        7-Day Volume: {Number(sp.supply_7d_kg || 0).toLocaleString()} kg
                                    </div>
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                    <div style={{ fontWeight: '900', fontSize: '0.9rem', color: 'var(--accent-cyan)' }}>
                                        ₱{Number(sp.price ?? sp.avg_price ?? 0).toFixed(2)}/kg
                                    </div>
                                    <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                                        Prevailing Avg
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </Card>
            </div>

            <div style={{ marginBottom: '26px' }}>
                <BulletinBoard bulletins={bulletins} />
            </div>
        </>
    );
};

/* ============================================================================
   5. GUEST / PUBLIC BUYER SHOPPING GUIDE DASHBOARD
============================================================================ */
export const GuestConsumerTop = ({ stats, latestAvgPrice, bestFish, weather, bulletins, roleData, navigate, isMobile, BulletinBoard }) => {
    const vacantCodes = roleData.vacantStallCodes || [];
    const shopperDeals = [...(stats.species_prices || [])]
        .filter(sp => Number(sp.lowest_price ?? sp.price ?? 0) > 0)
        .sort((a, b) => Number(a.lowest_price ?? a.price) - Number(b.lowest_price ?? b.price))
        .slice(0, 8);

    return (
        <>
            {/* Consumer 4 Buyer-Focused KPI Cards */}
            <div
                className="animate-fade-in-up delay-1 mobile-kpi-grid"
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                    gap: '18px',
                    marginBottom: '22px',
                    alignItems: 'stretch'
                }}
            >
                <Card interactive style={{ borderTop: '4px solid var(--success-green)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>BEST VALUE FISH TODAY</p>
                        <h2 style={{ margin: '8px 0 4px', fontSize: '1.55rem', color: 'var(--success-green)' }}>
                            {bestFish ? bestFish.fish_name : 'Fresh Daily Catch'}
                        </h2>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--text-main)', fontWeight: '700' }}>
                        {bestFish ? `₱${Number(bestFish.current_price).toFixed(2)}/kg • Trend: ${bestFish.trend}` : 'Check live stall prices below'}
                    </p>
                </Card>

                <Card interactive style={{ borderTop: '4px solid var(--accent-cyan)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div>
                            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>OPEN MARKET STALLS</p>
                            <h2 style={{ margin: '8px 0', fontSize: '1.85rem', color: 'var(--primary-navy)' }}>
                                {stats.active_retailers} / 30
                            </h2>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/market-map')}
                            style={{
                                padding: '7px 11px',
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
                            Find Stalls
                        </button>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                        {stats.total_fish} Fish Species ({stats.category_breakdown?.saltwater || 0} Saltwater • {stats.category_breakdown?.freshwater || 0} Freshwater)
                    </p>
                </Card>

                <Card interactive style={{ borderTop: '4px solid #6366f1', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div>
                            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: '800' }}>MARKET PRICE PULSE</p>
                            <h2 style={{ margin: '8px 0', fontSize: '1.8rem', color: 'var(--accent-cyan)' }}>
                                {latestAvgPrice ? `₱${Number(latestAvgPrice).toFixed(2)}/kg` : '---'}
                            </h2>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/prices')}
                            style={{
                                padding: '7px 11px',
                                background: '#f1f5f9',
                                color: '#0f172a',
                                border: '1px solid #cbd5e1',
                                borderRadius: 'var(--radius-sm)',
                                fontWeight: '700',
                                fontSize: '0.68rem',
                                cursor: 'pointer',
                                whiteSpace: 'nowrap'
                            }}
                        >
                            Compare All
                        </button>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.73rem', fontWeight: '700', color: 'var(--text-main)' }}>
                        Overall Price Trend: <span style={{ color: 'var(--accent-cyan)' }}>{stats.sentiment || 'Stable'}</span>
                    </p>
                </Card>

                <WeatherKpiCard weather={weather} title="LUCENA PORT WEATHER" />
            </div>

            {/* Consumer 2-Column Workspace: Lowest-Priced Fish Deals + Bulletins & Vacant Stall CTA */}
            <div
                className="animate-fade-in-up delay-2"
                style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? '1fr' : '1.35fr 1fr',
                    gap: '20px',
                    marginBottom: '26px'
                }}
            >
                <Card
                    title="Most Affordable Fish Species Today (Click to Locate Stall)"
                    extra={
                        <button
                            type="button"
                            onClick={() => navigate('/market-map')}
                            style={{ padding: '5px 10px', fontSize: '0.72rem', fontWeight: '800', borderRadius: '5px', border: 'none', background: 'var(--primary-navy)', color: '#ffffff', cursor: 'pointer' }}
                        >
                            Open Stall Floor Plan
                        </button>
                    }
                >
                    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '10px' }}>
                        {shopperDeals.map((sp, idx) => (
                            <div
                                key={sp.id || idx}
                                onClick={() => navigate('/prices')}
                                style={{
                                    padding: '11px 13px',
                                    borderRadius: '8px',
                                    background: 'var(--secondary-blue)',
                                    border: '1px solid var(--border-industrial)',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    gap: '8px'
                                }}
                            >
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ fontWeight: '800', fontSize: '0.84rem', color: 'var(--primary-navy)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        {sp.name || sp.fish_name}
                                    </div>
                                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: '600', textTransform: 'capitalize' }}>
                                        {sp.category || 'Marine'} • Avg ₱{Number(sp.price ?? sp.avg_price ?? 0).toFixed(0)}/kg
                                    </div>
                                </div>
                                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                    <div style={{ fontWeight: '900', fontSize: '0.92rem', color: '#059669' }}>
                                        ₱{Number(sp.lowest_price ?? sp.price ?? 0).toFixed(2)}
                                    </div>
                                    <div style={{ fontSize: '0.64rem', color: '#0284c7', fontWeight: '700' }}>
                                        Lowest/kg →
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </Card>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <BulletinBoard bulletins={bulletins} />

                    {vacantCodes.length > 0 && (
                        <div style={{
                            padding: '15px 18px',
                            borderRadius: 'var(--radius-md)',
                            background: '#ecfdf5',
                            border: '1px solid #86efac',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '10px'
                        }}>
                            <div>
                                <div style={{ fontSize: '0.78rem', fontWeight: '800', color: '#065f46' }}>
                                    {vacantCodes.length} Vacant Market Stall{vacantCodes.length > 1 ? 's' : ''} Open ({vacantCodes.slice(0, 4).join(', ')})
                                </div>
                                <div style={{ fontSize: '0.72rem', color: '#047857', marginTop: '2px' }}>
                                    Are you a fish vendor or supplier? Apply online for official port access.
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => navigate('/register')}
                                style={{
                                    padding: '8px 14px',
                                    borderRadius: '6px',
                                    border: 'none',
                                    background: '#059669',
                                    color: '#ffffff',
                                    fontWeight: '800',
                                    fontSize: '0.74rem',
                                    cursor: 'pointer'
                                }}
                            >
                                Apply Now →
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </>
    );
};
