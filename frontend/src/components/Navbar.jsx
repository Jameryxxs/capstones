import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { getUserRole, retailerApi, supplyApi, getWsUrl } from '../api';

const Navbar = ({ onToggleSidebar, isMobile, isAuthPage }) => {
    const navigate = useNavigate();
    const [unreadCount, setUnreadCount] = useState(0);
    const [notifications, setNotifications] = useState([]);
    const [showDropdown, setShowDropdown] = useState(false);
    const [showGuideModal, setShowGuideModal] = useState(false);
    const [guideTab, setGuideTab] = useState('overview');
    const [profileName, setProfileName] = useState('');

    const getStatusText = () => {
        const role = getUserRole();
        if (!role) return 'SYSTEM_ONLINE';
        
        const roleMap = {
            'admin': 'SYSTEM ONLINE',
            'retailer': profileName ? `${profileName.toUpperCase()} ONLINE` : 'RETAILER ONLINE',
            'supplier': profileName ? `${profileName.toUpperCase()} ONLINE` : 'SUPPLIER ONLINE',
            'guest': 'CONSUMER ONLINE',
            'staff': 'STAFF ONLINE'
        };
        
        return roleMap[role] || 'SYSTEM_ONLINE';
    };

    const fetchProfile = async () => {
        const role = getUserRole();
        if (role === 'retailer') {
            try {
                const res = await retailerApi.getMe();
                setProfileName(res.data.business_name);
            } catch (err) {
                console.error("Error fetching retailer profile:", err);
            }
        } else if (role === 'supplier') {
            try {
                const res = await supplyApi.getMe();
                setProfileName(res.data.boat_name || res.data.supplier_name);
            } catch (err) {
                console.error("Error fetching supplier profile:", err);
            }
        }
    };

    const fetchNotifications = () => {
        const token = localStorage.getItem('access_token');
        if (!token) return;

        api.get('notifications/')
        .then(res => {
            const sorted = res.data.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
            setNotifications(sorted);
            const unread = sorted.filter(n => !n.is_read).length;
            setUnreadCount(unread);
        })
        .catch(err => console.error("Notification error:", err));
    };

    useEffect(() => {
        fetchNotifications();
        fetchProfile();
        
        // WebSocket for Real-time Notifications
        let socket;
        try {
            socket = new WebSocket(getWsUrl());

            socket.onmessage = (event) => {
                const data = JSON.parse(event.data);
                if (data.type === 'BULLETIN_UPDATE' || data.type === 'WEATHER_ALERT' || data.type === 'SYSTEM_ALERT') {
                    fetchNotifications(); // Refresh list immediately when admin posts
                }
            };
        } catch (wsErr) {
            console.error("WS Notification Error:", wsErr);
        }

        const interval = setInterval(fetchNotifications, 30000);
        return () => {
            clearInterval(interval);
            if (socket) socket.close();
        };
    }, []);

    const markAsRead = async (id) => {
        // Optimistic UI update
        setNotifications(notifications.map(n => n.id === id ? { ...n, is_read: true } : n));
        setUnreadCount(prev => Math.max(0, prev - 1));

        try {
            await api.patch(`notifications/${id}/`, { is_read: true });
            // Re-fetch to ensure sync with server
            fetchNotifications();
        } catch (err) {
            console.error("Error marking notification as read:", err);
            // Revert on error
            fetchNotifications();
        }
    };

    const markAllAsRead = async () => {
        const unread = notifications.filter(n => !n.is_read);
        if (unread.length === 0) return;

        // Optimistic UI update
        setNotifications(notifications.map(n => ({ ...n, is_read: true })));
        setUnreadCount(0);

        try {
            await Promise.all(unread.map(n => api.patch(`notifications/${n.id}/`, { is_read: true })));
            fetchNotifications();
        } catch (err) {
            console.error("Error marking all as read:", err);
            fetchNotifications();
        }
    };

    const handleQuickLogout = () => {
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        localStorage.removeItem('username');
        localStorage.removeItem('user_role');
        navigate('/login');
        window.location.reload();
    };

    return (
        <nav style={{ 
            height: '60px', 
            background: 'var(--bg-sidebar)', 
            borderBottom: '1px solid var(--border-industrial)', 
            display: 'flex', 
            alignItems: 'center', 
            padding: isMobile ? '0 12px' : '0 30px',
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            zIndex: 1000,
            boxShadow: 'var(--shadow-command)',
            maxWidth: '100vw',
            boxSizing: 'border-box'
        }}>
            {/* Hamburger Menu */}
            {!isAuthPage && (
                <button 
                    onClick={onToggleSidebar}
                    aria-label="Open Navigation Menu"
                    style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--accent-cyan)',
                        cursor: 'pointer',
                        marginRight: isMobile ? '8px' : '15px',
                        padding: '6px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                    }}
                >
                    <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
                </button>
            )}

            <Link to="/" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                <h2 style={{ 
                    margin: 0, 
                    color: 'var(--text-main)', 
                    fontSize: isMobile ? '1rem' : '1.3rem', 
                    letterSpacing: isMobile ? '0.8px' : '2px',
                    fontWeight: '800',
                    textTransform: 'uppercase',
                    whiteSpace: 'nowrap'
                }}>
                    Fish<span style={{ color: 'var(--accent-cyan)' }}>Ledger</span>
                </h2>
            </Link>
            
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: isMobile ? '8px' : '16px', flexShrink: 0 }}>
                <button
                    type="button"
                    onClick={() => setShowGuideModal(true)}
                    style={{
                        padding: isMobile ? '5px 8px' : '6px 13px',
                        borderRadius: '6px',
                        border: '1px solid var(--border-industrial)',
                        background: 'var(--secondary-blue)',
                        color: 'var(--primary-navy)',
                        fontSize: isMobile ? '0.68rem' : '0.72rem',
                        fontWeight: '700',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        whiteSpace: 'nowrap'
                    }}
                >
                    <span>{isMobile ? 'Guide' : 'System Guide'}</span>
                </button>

                {!isAuthPage && (
                    <div style={{ position: 'relative' }}>
                        <div 
                            onClick={() => setShowDropdown(!showDropdown)}
                            style={{ cursor: 'pointer', opacity: showDropdown ? 1 : 0.8, transition: '0.3s', display: 'flex', alignItems: 'center' }}
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--primary-navy)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                                <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
                            </svg>
                            {unreadCount > 0 && (
                                <span style={{ 
                                    position: 'absolute', 
                                    top: '-5px', 
                                    right: '-5px', 
                                    background: 'var(--fail-red)', 
                                    color: 'white', 
                                    borderRadius: '50%', 
                                    width: '18px',
                                    height: '18px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: '0.6rem',
                                    fontWeight: '900',
                                    border: '2px solid var(--bg-sidebar)'
                                }}>
                                    {unreadCount}
                                </span>
                            )}
                        </div>

                        {showDropdown && (
                            <div style={{ 
                                position: isMobile ? 'fixed' : 'absolute', 
                                top: isMobile ? '66px' : '45px', 
                                left: isMobile ? '12px' : 'auto',
                                right: isMobile ? '12px' : '0', 
                                width: isMobile ? 'auto' : '350px',
                                background: 'var(--bg-card)',
                                border: '1px solid var(--border-industrial)',
                                borderRadius: 'var(--radius-md)',
                                boxShadow: '0 14px 32px rgba(15, 23, 42, 0.25)',
                                zIndex: 1001,
                                maxHeight: '72vh',
                                overflowY: 'auto'
                            }}>
                                <div style={{ padding: '15px', borderBottom: '1px solid var(--border-industrial)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <h4 style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-main)', textTransform: 'uppercase', letterSpacing: '1px' }}>SYSTEM NOTIFICATIONS</h4>
                                    {unreadCount > 0 && (
                                        <button 
                                            onClick={markAllAsRead}
                                            style={{ background: 'transparent', border: 'none', color: 'var(--accent-cyan)', fontSize: '0.65rem', cursor: 'pointer', textTransform: 'uppercase', fontWeight: '700' }}
                                        >
                                            Mark all read
                                        </button>
                                    )}
                                </div>
                                <div style={{ maxHeight: '350px', overflowY: 'auto' }}>
                                    {notifications.length === 0 ? (
                                        <div style={{ padding: '30px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                                            NO_RECENT_NOTIFICATIONS
                                        </div>
                                    ) : (
                                        notifications.map(notif => (
                                            <div 
                                                key={notif.id} 
                                                onClick={() => markAsRead(notif.id)}
                                                style={{ 
                                                    padding: '15px', 
                                                    borderBottom: '1px solid var(--border-industrial)', 
                                                    background: notif.is_read ? 'transparent' : 'rgba(14, 165, 233, 0.06)',
                                                    cursor: 'pointer',
                                                    borderLeft: notif.is_read ? 'none' : '3px solid var(--accent-cyan)',
                                                    transition: 'background 0.2s'
                                                }}
                                            >
                                                <div style={{ fontWeight: '800', fontSize: '0.75rem', color: notif.is_read ? 'var(--text-muted)' : 'var(--text-main)', marginBottom: '5px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                    {!notif.is_read && (
                                                        <span style={{ 
                                                            width: '6px', 
                                                            height: '6px', 
                                                            borderRadius: '50%', 
                                                            background: 'var(--fail-red)', 
                                                            display: 'inline-block',
                                                            flexShrink: 0
                                                        }} />
                                                    )}
                                                    {notif.title}
                                                </div>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                                                    {notif.message}
                                                </div>
                                                <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: '8px', textAlign: 'right', fontWeight: '600' }}>
                                                    {new Date(notif.created_at).toLocaleString()}
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {!localStorage.getItem('access_token') ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? '6px' : '16px' }}>
                        <Link to="/login" style={{ textDecoration: 'none', color: 'var(--text-muted)', fontWeight: '700', fontSize: isMobile ? '0.68rem' : '0.75rem', textTransform: 'uppercase', letterSpacing: '0.5px', whiteSpace: 'nowrap' }}>Login</Link>
                        <Link to="/register" style={{ 
                            textDecoration: 'none', 
                            color: '#ffffff', 
                            background: 'var(--accent-cyan)', 
                            padding: isMobile ? '5px 9px' : '8px 16px', 
                            borderRadius: 'var(--radius-sm)',
                            fontWeight: '800',
                            fontSize: isMobile ? '0.68rem' : '0.75rem',
                            textTransform: 'uppercase',
                            letterSpacing: '0.5px',
                            whiteSpace: 'nowrap'
                        }}>{isMobile ? 'Join' : 'Register'}</Link>
                    </div>
                ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? '6px' : '10px' }}>
                        <span style={{
                            width: '8px',
                            height: '8px',
                            borderRadius: '50%',
                            background: 'var(--success-green)',
                            boxShadow: '0 0 8px var(--success-green)',
                            display: 'inline-block',
                            flexShrink: 0
                        }} />
                        <div style={{ color: 'var(--accent-cyan)', fontSize: '0.7rem', fontWeight: '800', display: isMobile ? 'none' : 'block', textTransform: 'uppercase', letterSpacing: '1px' }}>
                            {getStatusText()}
                        </div>
                        {(isMobile || isAuthPage) && (
                            <button
                                type="button"
                                onClick={handleQuickLogout}
                                aria-label="Logout"
                                style={{
                                    padding: isMobile ? '5px 8px' : '6px 12px',
                                    borderRadius: '6px',
                                    border: '1px solid var(--danger-red)',
                                    background: '#fef2f2',
                                    color: 'var(--danger-red)',
                                    fontSize: isMobile ? '0.66rem' : '0.72rem',
                                    fontWeight: '800',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    textTransform: 'uppercase',
                                    whiteSpace: 'nowrap'
                                }}
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                                    <polyline points="16 17 21 12 16 7"></polyline>
                                    <line x1="21" y1="12" x2="9" y2="12"></line>
                                </svg>
                                <span>Logout</span>
                            </button>
                        )}
                    </div>
                )}
            </div>

            {/* INTERACTIVE SYSTEM GUIDE MODAL */}
            {showGuideModal && (
                <div
                    onClick={() => setShowGuideModal(false)}
                    style={{
                        position: 'fixed',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        background: 'rgba(15, 23, 42, 0.65)',
                        zIndex: 3000,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '15px'
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            width: '100%',
                            maxWidth: '780px',
                            maxHeight: '86vh',
                            background: 'var(--bg-card)',
                            borderRadius: '14px',
                            border: '1px solid var(--border-industrial)',
                            boxShadow: '0 20px 50px rgba(0,0,0,0.4)',
                            display: 'flex',
                            flexDirection: 'column',
                            overflow: 'hidden'
                        }}
                    >
                        {/* Modal Header */}
                        <div style={{
                            padding: '18px 24px',
                            background: 'var(--primary-navy)',
                            color: '#ffffff',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center'
                        }}>
                            <div>
                                <div style={{ fontSize: '0.68rem', fontWeight: '800', color: '#38bdf8', letterSpacing: '1.5px', textTransform: 'uppercase' }}>
                                    PFDA – LUCENA FISH PORT COMPLEX
                                </div>
                                <h3 style={{ margin: '2px 0 0', fontSize: '1.2rem', fontWeight: '900', color: '#ffffff' }}>
                                    FishLedger System Guide & Operational Architecture
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowGuideModal(false)}
                                style={{
                                    background: 'rgba(255,255,255,0.15)',
                                    border: 'none',
                                    color: '#fff',
                                    width: '32px',
                                    height: '32px',
                                    borderRadius: '50%',
                                    cursor: 'pointer',
                                    fontWeight: '900',
                                    fontSize: '0.9rem'
                                }}
                            >
                                ✕
                            </button>
                        </div>

                        {/* Modal Tabs */}
                        <div style={{
                            display: 'flex',
                            gap: '8px',
                            padding: '12px 24px',
                            background: 'var(--secondary-blue)',
                            borderBottom: '1px solid var(--border-industrial)',
                            overflowX: 'auto'
                        }}>
                            {[
                                { id: 'overview', label: 'Core Modules' },
                                { id: 'roles', label: 'User Roles' },
                                { id: 'sufficiency', label: 'Supply & Sufficiency Formula' },
                                { id: 'workflow', label: 'System Workflow' }
                            ].map(tab => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setGuideTab(tab.id)}
                                    style={{
                                        padding: '7px 14px',
                                        borderRadius: '8px',
                                        border: 'none',
                                        fontWeight: '800',
                                        fontSize: '0.75rem',
                                        cursor: 'pointer',
                                        whiteSpace: 'nowrap',
                                        background: guideTab === tab.id ? 'var(--primary-navy)' : 'white',
                                        color: guideTab === tab.id ? 'white' : 'var(--text-main)'
                                    }}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>

                        {/* Modal Content Body */}
                        <div style={{ padding: '22px 24px', overflowY: 'auto', fontSize: '0.86rem', lineHeight: '1.6', color: 'var(--text-main)' }}>
                            {guideTab === 'overview' && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                                    <p style={{ margin: 0, padding: '12px 15px', background: 'rgba(14, 165, 233, 0.08)', borderRadius: '8px', borderLeft: '4px solid var(--accent-cyan)' }}>
                                        <strong>What is FishLedger?</strong> FishLedger is an offline-capable <strong>Progressive Web Application (PWA)</strong> designed for the <strong>PFDA – Lucena Fish Port Complex (Brgy. Dalahican, Lucena City)</strong> to digitize fish market price monitoring, retailer stall mapping, supply origin tracking, automated PFDA bulletin generation, and predictive analytics.
                                    </p>

                                    {[
                                        {
                                            title: '1. Retailer Information & Interactive Stall Map',
                                            desc: 'Digital layout of the 30 Market Stalls (F01–F30) with color-coded availability badges (Available, Low Stock, Sold Out), species filter chips, and direct links to compare stall prices.'
                                        },
                                        {
                                            title: '2. Supply Source Identification & Live Map',
                                            desc: 'Tracks fish supply origins across Quezon Province & regional fishing grounds (Tayabas Bay, Pagbilao, Lamon Bay, Sariaya, Polillo, etc.) with a live map centered on PFDA Lucena Fish Port Complex (13.9038° N, 121.6214° E), Haversine distance/ETA, and weather data.'
                                        },
                                        {
                                            title: '3. Separated Port Supply vs. Retailer Stall Stock (Offline-First PWA)',
                                            desc: 'Only Port Admin & Staff record official unloaded Port Fish Supply (kg) in Data Entry. Retailers update their stall retail price (₱/kg) and table availability in My Stall (with auto-depletion) without inflating port supply.'
                                        },
                                        {
                                            title: '4. Predictive Analytics & Lucena City Population Sufficiency',
                                            desc: 'Compares registered port fish supply against the official PSA Lucena City Population (278,924 residents) consumption requirement (28,160 kg/day) and uses Machine Learning to forecast 7-day fish prices and supply.'
                                        },
                                        {
                                            title: '5. Automated PFDA "Bantay Presyo" PDF Report Generation',
                                            desc: 'Automatically generates and archives the official PFDA – Lucena Fish Port Complex "Bantay Presyo" Fish Price Monitoring Bulletin in PDF format for Daily, Weekly, Monthly, and Annual periods.'
                                        }
                                    ].map((item, idx) => (
                                        <div key={idx} style={{ padding: '12px 15px', background: 'var(--secondary-blue)', borderRadius: '8px', border: '1px solid var(--border-industrial)' }}>
                                            <div style={{ fontWeight: '800', color: 'var(--primary-navy)', marginBottom: '4px' }}>{item.title}</div>
                                            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{item.desc}</div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {guideTab === 'roles' && (
                                <div style={{ display: 'grid', gap: '12px' }}>
                                    {[
                                        {
                                            role: 'Port Administrator & Staff (PFDA Officers)',
                                            color: 'var(--primary-navy)',
                                            points: [
                                                'Log official Port Fish Supply unloadings (kg) in Data Entry (offline-capable).',
                                                'Manage Supply Sources (register fishing vessels, trucks, and fishing ground coordinates).',
                                                'Approve Retailer & Supplier account applications and assign market stall numbers (F01–F30).',
                                                'Post official market advisories/weather bulletins and download official Bantay Presyo PDF reports.'
                                            ]
                                        },
                                        {
                                            role: 'Fish Retailers (Market Hall Stall Owners)',
                                            color: 'var(--success-green)',
                                            points: [
                                                'Post daily retail prices (₱/kg) and stall availability status on My Stall.',
                                                'Enable Auto-Depletion Mode or use Quick-Sell buttons (-10 kg, Low Stock, Sold Out) so stall volume decreases automatically during market hours without typing.',
                                                'Automatically updates the Interactive Stall Map and Market Price List for consumers.'
                                            ]
                                        },
                                        {
                                            role: 'Suppliers / Vessel Operators',
                                            color: 'var(--accent-cyan)',
                                            points: [
                                                'Update vessel status (At Sea, In Transit, Docked at Port) and estimated arrival schedule.',
                                                'View verified fish delivery logs recorded by Port Staff.'
                                            ]
                                        },
                                        {
                                            role: 'Consumers / Public Guests',
                                            color: 'var(--safety-orange)',
                                            points: [
                                                'Browse the Market Price List to compare stall prices and find the Best Price badge for each species.',
                                                'Click Locate Stall to highlight the exact stall on the Interactive Stall Map.'
                                            ]
                                        }
                                    ].map((r, i) => (
                                        <div key={i} style={{ padding: '14px 16px', background: 'var(--secondary-blue)', borderRadius: '8px', borderLeft: `4px solid ${r.color}` }}>
                                            <div style={{ fontWeight: '900', color: r.color, marginBottom: '6px', fontSize: '0.92rem' }}>{r.role}</div>
                                            <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.82rem', color: 'var(--text-main)' }}>
                                                {r.points.map((pt, j) => <li key={j} style={{ marginBottom: '4px' }}>{pt}</li>)}
                                            </ul>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {guideTab === 'sufficiency' && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                                    <div style={{ padding: '14px 16px', background: 'var(--secondary-blue)', borderRadius: '8px', borderLeft: '4px solid #1e3a8a' }}>
                                        <div style={{ fontWeight: '900', color: 'var(--primary-navy)', marginBottom: '6px' }}>
                                            1. Why Port Supply and Retailer Stall Stock Are Separated
                                        </div>
                                        <div style={{ fontSize: '0.82rem' }}>
                                            • <strong>Official Port Supply (FishDelivery)</strong> is recorded strictly by <strong>Admin & Staff</strong> when catch is unloaded at the pier. This powers the Port Supply Trends, Top Species Volume, and Population Sufficiency.<br />
                                            • <strong>Retailer Stall Stock (FishPrice / Inventory)</strong> reflects what is currently left on a retailer&apos;s table (<code>Available</code>, <code>Low Stock</code>, <code>Sold Out</code>). As a retailer sells fish throughout the day, their table stock decreases to <code>0 kg</code> without deleting the port&apos;s historical landed supply.
                                        </div>
                                    </div>

                                    <div style={{ padding: '14px 16px', background: 'var(--secondary-blue)', borderRadius: '8px', borderLeft: '4px solid var(--accent-cyan)' }}>
                                        <div style={{ fontWeight: '900', color: 'var(--primary-navy)', marginBottom: '6px' }}>
                                            2. Lucena City Population vs. Fish Supply Sufficiency Formula
                                        </div>
                                        <div style={{ fontSize: '0.82rem' }}>
                                            • <strong>Lucena City Population (PSA Census)</strong>: <code>278,924 residents</code><br />
                                            • <strong>Per Capita Fish Consumption (DOST-FNRI / BFAR)</strong>: <code>36.85 kg / person / year</code> (<code>0.10096 kg / person / day</code>)<br />
                                            • <strong>Daily City Fish Requirement</strong>: <code>278,924 × 0.10096 = 28,160 kg / day</code> (<code>197,120 kg / 7 days</code> • <code>844,800 kg / 30 days</code> • <code>10,278,349 kg / year</code>)<br />
                                            • <strong>Sufficiency %</strong>: <code>(Registered Port Supply ÷ Target Requirement) × 100</code><br />
                                            • <strong>Thresholds</strong>: <code>≥ 100% Sufficient</code> | <code>70%–99% Moderate</code> | <code>&lt; 70% Deficit</code>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {guideTab === 'workflow' && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                    {[
                                        { step: 'STEP 1', title: 'Register Supply Sources & Vessels', detail: 'Admin/Staff add Fishing Locations (e.g., Tayabas Bay, Pagbilao, Mauban) and register Fishing Vessels in Supply Sources. Active vessels appear on the Live Supply Map.' },
                                        { step: 'STEP 2', title: 'Log Official Port Fish Supply (Admin / Staff)', detail: 'When catch is unloaded at Dalahican Port, Staff record the species and volume (kg) in Data Entry. Works offline and syncs automatically.' },
                                        { step: 'STEP 3', title: 'Post Stall Prices & Auto-Deplete Stock (Retailer)', detail: 'Retailers post their daily retail price (₱/kg) in My Stall and turn on Auto-Deplete Stock (or click -10 kg / Sold Out) as their fish sells down.' },
                                        { step: 'STEP 4', title: 'Consumer Price Comparison & Stall Locator', detail: 'Consumers open Market Price List to see the Best Price stall for each fish and click Locate Stall to view it on the Interactive Stall Map.' },
                                        { step: 'STEP 5', title: 'AI 7-Day Forecast & Official Bantay Presyo PDF', detail: 'Port authorities review the 7-day AI price/supply forecast in Analytics and download the official PFDA Bantay Presyo PDF bulletin in Reports.' }
                                    ].map((s, idx) => (
                                        <div key={idx} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', padding: '12px 14px', background: 'var(--secondary-blue)', borderRadius: '8px' }}>
                                            <span style={{ padding: '4px 10px', background: 'var(--primary-navy)', color: '#fff', borderRadius: '6px', fontSize: '0.7rem', fontWeight: '900', whiteSpace: 'nowrap' }}>
                                                {s.step}
                                            </span>
                                            <div>
                                                <div style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>{s.title}</div>
                                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{s.detail}</div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </nav>
    );
};

export default Navbar;
