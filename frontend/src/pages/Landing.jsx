import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, {
    getUserRole,
    getRoleHomePath,
    authApi,
    retailerApi,
    priceApi,
    supplyApi,
    deliveryApi
} from '../api';
import mainLogo from '../logo.svg';
import heroBackground from '../Gemini_Generated_Image_qjmdcgqjmdcgqjmd.png';

const Landing = () => {
    const navigate = useNavigate();
    const isAuthenticated = Boolean(localStorage.getItem('access_token'));
    const userRole = (isAuthenticated ? getUserRole() : null) || 'guest';

    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
    const [publicData, setPublicData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [currentSlide, setCurrentSlide] = useState(0);
    const [categoryFilter, setCategoryFilter] = useState('all'); // 'all' | 'saltwater' | 'freshwater'
    const [searchQuery, setSearchQuery] = useState('');
    const [showAllSpecies, setShowAllSpecies] = useState(false);
    const [selectedSpecies, setSelectedSpecies] = useState(null);

    // Role-specific live context state
    const [roleData, setRoleData] = useState({
        displayName: '',
        pendingApps: 0,
        occupiedStalls: 0,
        vacantStalls: 0,
        totalStalls: 30,
        retailerProfile: null,
        retailerListings: 0,
        retailerLowOrOut: 0,
        supplierProfile: null,
        supplierDeliveries: 0
    });

    const slides = [
        '/carousell/slide1.png',
        '/carousell/slide2.png',
        '/carousell/slide3.png',
        '/carousell/slide4.png',
        '/carousell/slide5.png'
    ];

    useEffect(() => {
        if (userRole !== 'guest') return undefined;
        const timer = setInterval(() => {
            setCurrentSlide(prev => (prev + 1) % slides.length);
        }, 4000);
        return () => clearInterval(timer);
    }, [slides.length, userRole]);

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        window.addEventListener('resize', handleResize);
        
        api.get('public-market/')
            .then(res => {
                setPublicData(res.data);
                setLoading(false);
            })
            .catch(err => {
                console.error("Failed to load public market data", err);
                setLoading(false);
            });

        // Fetch lightweight role-specific context when signed in
        const loadRoleContext = async () => {
            if (userRole === 'admin') {
                const [meRes, appsRes, availRes] = await Promise.all([
                    authApi.getMe().catch(() => ({ data: {} })),
                    api.get('applications/').catch(() => ({ data: [] })),
                    api.get('applications/stall_availability/').catch(() => ({ data: {} }))
                ]);
                const me = meRes.data || {};
                const fullName = `${me.first_name || ''} ${me.last_name || ''}`.trim() || me.username || 'Port Administrator';
                const pendingCount = Array.isArray(appsRes.data)
                    ? appsRes.data.filter(a => a.status === 'pending').length
                    : 0;
                const avail = availRes.data || {};
                setRoleData(prev => ({
                    ...prev,
                    displayName: fullName,
                    pendingApps: pendingCount,
                    occupiedStalls: avail.occupied_count ?? 0,
                    vacantStalls: avail.vacant_count ?? 0,
                    totalStalls: avail.total_stalls ?? 30
                }));
            } else if (userRole === 'staff') {
                const [meRes, availRes] = await Promise.all([
                    authApi.getMe().catch(() => ({ data: {} })),
                    api.get('applications/stall_availability/').catch(() => ({ data: {} }))
                ]);
                const me = meRes.data || {};
                const fullName = `${me.first_name || ''} ${me.last_name || ''}`.trim() || me.username || 'Port Staff';
                const avail = availRes.data || {};
                setRoleData(prev => ({
                    ...prev,
                    displayName: fullName,
                    occupiedStalls: avail.occupied_count ?? 0,
                    vacantStalls: avail.vacant_count ?? 0,
                    totalStalls: avail.total_stalls ?? 30
                }));
            } else if (userRole === 'retailer') {
                const [retRes, pricesRes] = await Promise.all([
                    retailerApi.getMe().catch(() => ({ data: null })),
                    priceApi.getMine().catch(() => ({ data: [] }))
                ]);
                const ret = retRes.data;
                const prices = Array.isArray(pricesRes.data) ? pricesRes.data : [];
                // Deduplicate latest listing per fish species for clean count
                const latestByFish = new Map();
                prices.forEach(p => {
                    if (!latestByFish.has(p.fish)) latestByFish.set(p.fish, p);
                });
                const uniqueListings = Array.from(latestByFish.values());
                const lowOrOut = uniqueListings.filter(p => Number(p.quantity_available || 0) < 50).length;
                setRoleData(prev => ({
                    ...prev,
                    displayName: ret?.business_name || ret?.owner_name || 'Stall Retailer',
                    retailerProfile: ret,
                    retailerListings: uniqueListings.length,
                    retailerLowOrOut: lowOrOut
                }));
            } else if (userRole === 'supplier') {
                const [supRes, delivRes] = await Promise.all([
                    supplyApi.getMe().catch(() => ({ data: null })),
                    deliveryApi.getAll().catch(() => ({ data: [] }))
                ]);
                const sup = supRes.data;
                const allDelivs = Array.isArray(delivRes.data) ? delivRes.data : [];
                const myDelivs = sup ? allDelivs.filter(d => d.supply_source === sup.id).length : 0;
                setRoleData(prev => ({
                    ...prev,
                    displayName: sup?.boat_name || sup?.supplier_name || 'Port Supplier',
                    supplierProfile: sup,
                    supplierDeliveries: myDelivs
                }));
            }
        };

        if (userRole !== 'guest') {
            loadRoleContext();
        }

        return () => window.removeEventListener('resize', handleResize);
    }, [userRole]);

    const allPrices = useMemo(() => publicData?.prices || [], [publicData]);
    const summary = publicData?.summary || {};

    const filteredPrices = useMemo(() => {
        return allPrices.filter(fish => {
            const matchesCat = categoryFilter === 'all' || (fish.category || '').toLowerCase() === categoryFilter;
            const matchesSearch = !searchQuery.trim() || (fish.fish_name || '').toLowerCase().includes(searchQuery.trim().toLowerCase());
            return matchesCat && matchesSearch;
        });
    }, [allPrices, categoryFilter, searchQuery]);

    const visiblePrices = useMemo(() => {
        if (showAllSpecies || searchQuery.trim() || categoryFilter !== 'all') {
            return filteredPrices;
        }
        return filteredPrices.slice(0, 10);
    }, [filteredPrices, showAllSpecies, searchQuery, categoryFilter]);

    const capabilities = useMemo(() => {
        if (userRole === 'admin') {
            return [
                {
                    title: 'Account Applications & Stall Approval',
                    desc: 'Review pending retailer and supplier applications, enforce vacant-stall assignment (F01–F30), and issue temporary login credentials.',
                    icon: '01',
                    path: '/applications',
                    actionLabel: roleData.pendingApps > 0 ? `Review ${roleData.pendingApps} Pending` : 'Open Applications'
                },
                {
                    title: 'Interactive Stall Map & Vacate Controls',
                    desc: 'Monitor real-time stall occupancy across Sections Alpha, Bravo, and Charlie, inspect vendor stock, or vacate inactive stalls in one click.',
                    icon: '02',
                    path: '/market-map',
                    actionLabel: 'Open Stall Map'
                },
                {
                    title: 'Assisted Retailer Stall Manager',
                    desc: 'Add, update, or restock fish listings on behalf of any active market stall with instant Stall Map sync and automatic owner notifications.',
                    icon: '03',
                    path: '/my-stall',
                    actionLabel: 'Manage Stalls'
                },
                {
                    title: '7-Day AI Forecasting & Analytics',
                    desc: 'Analyze Random Forest 7-day retail price predictions, seasonal volume trends, and Lucena City population supply sufficiency.',
                    icon: '04',
                    path: '/analytics',
                    actionLabel: 'Open Analytics'
                },
                {
                    title: 'User Accounts & Credential Vault',
                    desc: 'Manage admin, staff, retailer, and supplier accounts with passcode-protected credential recovery and role governance.',
                    icon: '05',
                    path: '/staff-management',
                    actionLabel: 'Manage Users'
                },
                {
                    title: 'Automated Bantay Presyo Reports',
                    desc: 'Generate official PFDA daily price bulletins in PDF format and publish live WebSocket advisories across all port users.',
                    icon: '06',
                    path: '/reports',
                    actionLabel: 'Open Reports'
                }
            ];
        }
        if (userRole === 'staff') {
            return [
                {
                    title: 'Official Port Supply Data Entry',
                    desc: 'Record verified landed fish volumes (kg), fishing ground origins, and vessel arrivals with offline IndexedDB queuing on the pier.',
                    icon: '01',
                    path: '/data-entry',
                    actionLabel: 'Open Supply Entry'
                },
                {
                    title: 'Assisted Retailer Stall Manager',
                    desc: 'Select any active stall (F01–F30) to add fish species, adjust retail prices (₱/kg), or update table stock on behalf of busy retailers.',
                    icon: '02',
                    path: '/my-stall',
                    actionLabel: 'Manage Stalls'
                },
                {
                    title: 'Publish Port Advisories & Bulletins',
                    desc: 'Post urgent weather warnings, port unloading schedules, and market notices with instant WebSocket broadcast to all users.',
                    icon: '03',
                    path: '/bulletin-management',
                    actionLabel: 'Manage Bulletins'
                },
                {
                    title: 'Live GIS Vessel & Origin Monitoring',
                    desc: 'Track incoming fishing vessels and cold-chain trucks with real-time GPS positioning, distance, and port arrival ETAs.',
                    icon: '04',
                    path: '/monitoring',
                    actionLabel: 'Open Live Map'
                },
                {
                    title: 'Interactive Stall Floor Plan',
                    desc: 'Inspect all 30 market stalls, check stock alerts, jump directly to edit stall fish listings, or mark surrendered stalls vacant.',
                    icon: '05',
                    path: '/market-map',
                    actionLabel: 'Explore Stall Map'
                },
                {
                    title: 'Market Reports & Price Analytics',
                    desc: 'Export daily PFDA Bantay Presyo PDF bulletins and monitor 7-day AI price trends and supply sufficiency benchmarks.',
                    icon: '06',
                    path: '/reports',
                    actionLabel: 'View Reports'
                }
            ];
        }
        if (userRole === 'retailer') {
            return [
                {
                    title: 'My Stall Fish Prices & Table Stock',
                    desc: 'Post available fish species, update daily retail prices (₱/kg), use 1-tap quick deduct (-10 kg / Sold Out), and queue entries offline.',
                    icon: '01',
                    path: '/my-stall',
                    actionLabel: 'Open My Stall'
                },
                {
                    title: 'Interactive Stall Map & Floor Position',
                    desc: 'See how buyers view your stall on the 30-stall market floor plan and check surrounding stall availability in real time.',
                    icon: '02',
                    path: '/market-map',
                    actionLabel: 'Locate My Stall'
                },
                {
                    title: 'Live Port Price Comparison',
                    desc: 'Compare daily retail offers across stalls to stay competitive and spot the current Best Price per fish species.',
                    icon: '03',
                    path: '/prices',
                    actionLabel: 'Compare Prices'
                },
                {
                    title: 'Incoming Supply & Live Vessel Radar',
                    desc: 'Watch incoming fishing vessels and delivery trucks heading to Lucena Fish Port so you can plan your morning restocking.',
                    icon: '04',
                    path: '/monitoring',
                    actionLabel: 'Track Incoming Supply'
                },
                {
                    title: 'Market Dashboard & Port Bulletins',
                    desc: 'Review daily landed port volume, coastal weather conditions, and official PFDA market advisories in one place.',
                    icon: '05',
                    path: '/dashboard',
                    actionLabel: 'Open Dashboard'
                },
                {
                    title: 'Daily Bantay Presyo Bulletins',
                    desc: 'View and download official PFDA Lucena Fish Port daily price monitoring reports for your stall records.',
                    icon: '06',
                    path: '/reports',
                    actionLabel: 'View Reports'
                }
            ];
        }
        if (userRole === 'supplier') {
            return [
                {
                    title: 'My Vessel & Live Phone GPS Tracker',
                    desc: 'Update your vessel or truck operational status (At Sea, In Transit, Docked) and stream live smartphone GPS directly to the port.',
                    icon: '01',
                    path: '/my-stall',
                    actionLabel: 'Open My Vessel & GPS'
                },
                {
                    title: 'Live Geographic Fleet & ETA Map',
                    desc: 'Monitor your live GPS position, remaining nautical distance, and estimated time of arrival into Dalahican Fish Port.',
                    icon: '02',
                    path: '/monitoring',
                    actionLabel: 'Open Live GIS Map'
                },
                {
                    title: 'Today’s Retail Fish Prices',
                    desc: 'Check prevailing port retail prices per species across active market stalls before landing and negotiating wholesale catch.',
                    icon: '03',
                    path: '/prices',
                    actionLabel: 'View Live Prices'
                },
                {
                    title: 'Port Weather & Market Demand',
                    desc: 'Monitor Dalahican marine wind speeds, daily landed port supply sufficiency, and active market advisories.',
                    icon: '04',
                    path: '/dashboard',
                    actionLabel: 'Open Dashboard'
                },
                {
                    title: 'Verified Retailers & Port Directory',
                    desc: 'Browse active stall operators (F01–F30) and registered fishing fleet contacts within the Lucena Fish Port Complex.',
                    icon: '05',
                    path: '/retailers',
                    actionLabel: 'Open Port Directory'
                },
                {
                    title: 'Official Port Bulletins & Reports',
                    desc: 'Download daily PFDA Bantay Presyo summaries and stay updated on unloading guidelines and coastal advisories.',
                    icon: '06',
                    path: '/reports',
                    actionLabel: 'View Reports'
                }
            ];
        }
        return [
            {
                title: 'Daily Fish Market Overview',
                desc: 'View today’s best-value fish species, open market stalls, live Lucena port weather, and daily supply availability at a glance.',
                icon: '01',
                path: '/dashboard',
                actionLabel: 'Open Market Dashboard'
            },
            {
                title: 'Compare Fish Prices by Stall',
                desc: 'Search and compare daily retail prices (₱/kg) across active stalls, filter by saltwater or freshwater, and spot the lowest offer today.',
                icon: '02',
                path: '/prices',
                actionLabel: 'Compare Today’s Prices'
            },
            {
                title: 'Interactive 30-Stall Floor Plan',
                desc: 'Browse Sections Alpha, Bravo, and Charlie (F01–F30) to locate which stall sells your preferred fish at the best price and check live stock.',
                icon: '03',
                path: '/market-map',
                actionLabel: 'Explore Stall Map'
            },
            {
                title: 'Live Incoming Vessels & Catch Origins',
                desc: 'Track fishing boats and cold-chain trucks arriving at Lucena Fish Port and see which Quezon fishing grounds supplied today’s fresh catch.',
                icon: '04',
                path: '/monitoring',
                actionLabel: 'Open Live Supply Map'
            },
            {
                title: 'Verified Port Directory',
                desc: 'Look up accredited market stall owners, stall numbers, contact details, and registered fishing vessels operating inside the port complex.',
                icon: '05',
                path: '/retailers',
                actionLabel: 'Browse Port Directory'
            },
            {
                title: 'Apply for a Vacant Market Stall',
                desc: 'Prospective fish retailers and suppliers can view live vacant stalls (F01–F30), submit an online application, and track approval status.',
                icon: '06',
                path: '/register',
                actionLabel: 'Apply Online'
            }
        ];
    }, [userRole, roleData.pendingApps]);

    const roleHeroConfig = useMemo(() => {
        if (userRole === 'admin') {
            return {
                badge: 'PORT ADMINISTRATOR PORTAL',
                badgeBg: '#0f172a',
                badgeColor: '#ffffff',
                title: `Welcome, ${roleData.displayName || 'Port Admin'}`,
                subtitle: 'Oversee Lucena Fish Port Complex operations, approve vacant stall applications, monitor supply sufficiency, and govern user accounts.',
                primaryBtn: { label: 'OPEN ADMIN DASHBOARD', to: '/dashboard' },
                secondaryBtn: {
                    label: roleData.pendingApps > 0 ? `REVIEW APPLICATIONS (${roleData.pendingApps})` : 'MANAGE STALL MAP',
                    to: roleData.pendingApps > 0 ? '/applications' : '/market-map'
                },
                quickLinks: [
                    { label: 'Manage Stalls & Fish →', to: '/my-stall' },
                    { label: 'User Accounts & Vault →', to: '/staff-management' },
                    { label: 'AI Analytics →', to: '/analytics' },
                    { label: 'Bantay Presyo Reports →', to: '/reports' }
                ],
                stats: [
                    { label: 'Pending Applications', value: String(roleData.pendingApps), accent: roleData.pendingApps > 0 ? '#d97706' : '#059669', to: '/applications' },
                    { label: 'Stall Occupancy', value: `${roleData.occupiedStalls}/${roleData.totalStalls} (${roleData.vacantStalls} Vacant)`, accent: '#0284c7', to: '/market-map' },
                    { label: 'Species Monitored', value: `${summary.total_species || allPrices.length} Species`, accent: '#0f172a', to: '/prices' }
                ],
                sectionTitle: 'Administrator Workspace Modules'
            };
        }
        if (userRole === 'staff') {
            return {
                badge: 'PORT STAFF OPERATIONS DESK',
                badgeBg: '#0284c7',
                badgeColor: '#ffffff',
                title: `Welcome, ${roleData.displayName || 'Port Staff'}`,
                subtitle: 'Encode official port fish landings on the wharf, assist retailers with stall fish and prices, and broadcast daily port bulletins.',
                primaryBtn: { label: 'OPEN OFFICIAL SUPPLY ENTRY', to: '/data-entry' },
                secondaryBtn: { label: 'MANAGE RETAILER STALLS', to: '/my-stall' },
                quickLinks: [
                    { label: 'Market Dashboard →', to: '/dashboard' },
                    { label: 'Post Port Bulletin →', to: '/bulletin-management' },
                    { label: 'Interactive Stall Map →', to: '/market-map' },
                    { label: 'Live Vessel Map →', to: '/monitoring' }
                ],
                stats: [
                    { label: 'Active Stalls to Assist', value: `${roleData.occupiedStalls}/${roleData.totalStalls} Active`, accent: '#0284c7', to: '/my-stall' },
                    { label: 'Vacant Stalls', value: `${roleData.vacantStalls} Vacant`, accent: '#059669', to: '/market-map' },
                    { label: 'Field Sync Mode', value: 'Offline PWA Ready', accent: '#0f172a', to: '/data-entry' }
                ],
                sectionTitle: 'Port Staff Quick Modules'
            };
        }
        if (userRole === 'retailer') {
            const stallCode = roleData.retailerProfile?.stall_number || 'Active';
            return {
                badge: `RETAILER PORTAL • STALL ${stallCode}`,
                badgeBg: '#059669',
                badgeColor: '#ffffff',
                title: `Welcome, ${roleData.displayName || 'Stall Owner'}`,
                subtitle: 'Update your daily fish prices and table stock in real time, monitor competing stall offers, and watch incoming vessels arriving at port.',
                primaryBtn: { label: `MANAGE MY STALL (${stallCode})`, to: '/my-stall' },
                secondaryBtn: { label: 'VIEW MY STALL ON MAP', to: '/market-map' },
                quickLinks: [
                    { label: 'Compare Competitor Prices →', to: '/prices' },
                    { label: 'Incoming Supply Vessels →', to: '/monitoring' },
                    { label: 'Market Dashboard →', to: '/dashboard' },
                    { label: 'Daily Reports →', to: '/reports' }
                ],
                stats: [
                    { label: 'My Assigned Stall', value: `${stallCode} • ${roleData.retailerProfile?.status || 'Active'}`, accent: '#059669', to: '/market-map' },
                    { label: 'My Listed Species', value: `${roleData.retailerListings} Fish Listed`, accent: '#0284c7', to: '/my-stall' },
                    { label: 'Low / Sold-Out Alerts', value: roleData.retailerLowOrOut > 0 ? `${roleData.retailerLowOrOut} Needs Restock` : 'All Well Stocked', accent: roleData.retailerLowOrOut > 0 ? '#dc2626' : '#059669', to: '/my-stall' }
                ],
                sectionTitle: 'Retailer Stall Tools & Market Access'
            };
        }
        if (userRole === 'supplier') {
            const unitStatus = (roleData.supplierProfile?.status || 'docked').replace('_', ' ').toUpperCase();
            return {
                badge: 'SUPPLIER VESSEL & GPS PORTAL',
                badgeBg: '#d97706',
                badgeColor: '#ffffff',
                title: `Welcome, ${roleData.displayName || 'Port Supplier'}`,
                subtitle: 'Broadcast live smartphone GPS telemetry to the Lucena Fish Port radar, update vessel arrival status, and check today’s port fish prices.',
                primaryBtn: { label: 'MY VESSEL & LIVE PHONE GPS', to: '/my-stall' },
                secondaryBtn: { label: 'OPEN LIVE FLEET MAP', to: '/monitoring' },
                quickLinks: [
                    { label: 'Today’s Fish Prices →', to: '/prices' },
                    { label: 'Port Dashboard & Weather →', to: '/dashboard' },
                    { label: 'Port Directory →', to: '/retailers' },
                    { label: 'Market Reports →', to: '/reports' }
                ],
                stats: [
                    { label: 'Unit Status', value: unitStatus, accent: unitStatus === 'IN TRANSIT' ? '#0284c7' : '#059669', to: '/my-stall' },
                    { label: 'Fishing Ground / Origin', value: roleData.supplierProfile?.location_name || 'Tayabas Bay', accent: '#0f172a', to: '/monitoring' },
                    { label: 'Verified Landings', value: `${roleData.supplierDeliveries} Deliveries`, accent: '#d97706', to: '/my-stall' }
                ],
                sectionTitle: 'Supplier Voyage & Port Tools'
            };
        }
        return null;
    }, [userRole, roleData, summary.total_species, allPrices.length]);

    return (
        <div
            style={{
                minHeight: 'calc(100vh - 80px)',
                background: 'var(--bg-main)',
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                overflowX: 'hidden',
                fontFamily: "'Plus Jakarta Sans', sans-serif"
            }}
            className="page-fade-in"
        >
            {/* Hero Section */}
            <section
                style={{
                    textAlign: 'center',
                    padding: isMobile ? '50px 15px 45px' : '85px 20px 70px',
                    backgroundImage: `linear-gradient(rgba(255, 255, 255, 0.88), rgba(240, 249, 255, 0.96)), url(${heroBackground})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    color: 'var(--text-main)',
                    position: 'relative',
                    borderBottom: '1px solid var(--border-industrial)'
                }}
            >
                <div
                    style={{
                        maxWidth: '1040px',
                        margin: '0 auto',
                        padding: isMobile ? '0' : '10px 20px'
                    }}
                >
                    {/* Logo & Title Section */}
                    <div
                        style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            marginBottom: roleHeroConfig ? '18px' : '24px'
                        }}
                    >
                        <img
                            src={mainLogo}
                            alt="FishLedger Logo"
                            style={{
                                width: roleHeroConfig ? (isMobile ? '78px' : '96px') : (isMobile ? '110px' : '145px'),
                                height: 'auto',
                                marginBottom: roleHeroConfig ? '12px' : '16px'
                            }}
                        />

                        {roleHeroConfig ? (
                            <>
                                <div
                                    style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '7px',
                                        padding: '5px 14px',
                                        borderRadius: '999px',
                                        background: roleHeroConfig.badgeBg,
                                        color: roleHeroConfig.badgeColor,
                                        fontSize: '0.72rem',
                                        fontWeight: '800',
                                        letterSpacing: '1.2px',
                                        textTransform: 'uppercase',
                                        marginBottom: '12px'
                                    }}
                                >
                                    <span>●</span>
                                    <span>{roleHeroConfig.badge}</span>
                                </div>

                                <h1
                                    style={{
                                        fontSize: isMobile ? '2rem' : '3.1rem',
                                        margin: '0 0 10px 0',
                                        letterSpacing: '-1px',
                                        lineHeight: '1.12',
                                        fontWeight: '900',
                                        color: 'var(--primary-navy)'
                                    }}
                                >
                                    {roleHeroConfig.title}
                                </h1>
                            </>
                        ) : (
                            <>
                                <div
                                    style={{
                                        fontSize: isMobile ? '0.82rem' : '1rem',
                                        fontWeight: '800',
                                        letterSpacing: '3px',
                                        color: 'var(--accent-cyan)',
                                        textTransform: 'uppercase',
                                        marginBottom: '8px'
                                    }}
                                >
                                    PFDA Lucena Fish Port Complex • Brgy. Dalahican
                                </div>

                                <h1
                                    style={{
                                        fontSize: isMobile ? '2.8rem' : '4.8rem',
                                        margin: '0 0 12px 0',
                                        letterSpacing: '-2px',
                                        lineHeight: '1.08',
                                        fontWeight: '900',
                                        color: 'var(--primary-navy)'
                                    }}
                                >
                                    FISHLEDGER
                                </h1>
                            </>
                        )}
                    </div>

                    <h2
                        style={{
                            fontSize: isMobile ? '0.95rem' : '1.1rem',
                            color: 'var(--text-muted)',
                            fontWeight: '500',
                            lineHeight: '1.6',
                            maxWidth: '760px',
                            margin: roleHeroConfig ? '0 auto 24px' : '0 auto 32px',
                            textTransform: 'none',
                            letterSpacing: 'normal'
                        }}
                    >
                        {roleHeroConfig
                            ? roleHeroConfig.subtitle
                            : 'A Progressive Web App Fish Market Monitoring System with Retailer Information, Supply Source Identification, Automated Report Generation, and Predictive Analytics for Lucena Fish Port Complex.'}
                    </h2>

                    {/* Role-Specific Live Quick Metrics Strip (Authenticated Users) */}
                    {roleHeroConfig && (
                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)',
                                gap: '12px',
                                maxWidth: '820px',
                                margin: '0 auto 24px'
                            }}
                        >
                            {roleHeroConfig.stats.map((st, idx) => (
                                <div
                                    key={idx}
                                    onClick={() => navigate(st.to)}
                                    style={{
                                        background: '#ffffff',
                                        border: '1px solid var(--border-industrial)',
                                        borderRadius: '10px',
                                        padding: '13px 16px',
                                        textAlign: 'left',
                                        cursor: 'pointer',
                                        boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)'
                                    }}
                                >
                                    <div style={{ fontSize: '0.68rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                        {st.label}
                                    </div>
                                    <div style={{ fontSize: '1.05rem', fontWeight: '900', color: st.accent, marginTop: '4px' }}>
                                        {st.value}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Primary & Secondary Action Buttons */}
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '14px',
                            marginBottom: '18px'
                        }}
                    >
                        <Link
                            to={roleHeroConfig ? roleHeroConfig.primaryBtn.to : getRoleHomePath(userRole)}
                            className="btn-primary"
                            style={{
                                textDecoration: 'none',
                                padding: '15px 32px',
                                fontSize: '0.84rem',
                                fontWeight: '800',
                                width: isMobile ? '100%' : 'auto',
                                textAlign: 'center',
                                display: 'inline-block',
                                boxSizing: 'border-box'
                            }}
                        >
                            {roleHeroConfig ? roleHeroConfig.primaryBtn.label : 'VIEW MARKET DASHBOARD'}
                        </Link>
                        <Link
                            to={roleHeroConfig ? roleHeroConfig.secondaryBtn.to : '/market-map'}
                            style={{
                                textDecoration: 'none',
                                padding: '14px 28px',
                                fontSize: '0.84rem',
                                fontWeight: '800',
                                width: isMobile ? '100%' : 'auto',
                                textAlign: 'center',
                                display: 'inline-block',
                                boxSizing: 'border-box',
                                borderRadius: 'var(--radius-sm)',
                                background: '#ffffff',
                                color: 'var(--primary-navy)',
                                border: '1.5px solid var(--primary-navy)',
                                boxShadow: '0 2px 6px rgba(15, 23, 42, 0.06)'
                            }}
                        >
                            {roleHeroConfig ? roleHeroConfig.secondaryBtn.label : 'FIND LOWEST STALL PRICES (MAP)'}
                        </Link>
                    </div>

                    {/* Quick Role Entry Links */}
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '16px',
                            fontSize: '0.78rem',
                            fontWeight: '600',
                            color: 'var(--text-muted)',
                            marginBottom: roleHeroConfig ? '8px' : '44px'
                        }}
                    >
                        {roleHeroConfig ? (
                            roleHeroConfig.quickLinks.map((ql, idx) => (
                                <React.Fragment key={ql.to + idx}>
                                    {idx > 0 && <span>•</span>}
                                    <Link to={ql.to} style={{ color: 'var(--primary-navy)', textDecoration: 'none', fontWeight: '700' }}>
                                        {ql.label}
                                    </Link>
                                </React.Fragment>
                            ))
                        ) : (
                            <>
                                <Link to="/prices" style={{ color: 'var(--primary-navy)', textDecoration: 'none', fontWeight: '700' }}>
                                    Compare Today’s Fish Prices →
                                </Link>
                                <span>•</span>
                                <Link to="/monitoring" style={{ color: 'var(--primary-navy)', textDecoration: 'none', fontWeight: '700' }}>
                                    Live Incoming Vessels →
                                </Link>
                                <span>•</span>
                                <Link to="/retailers" style={{ color: 'var(--primary-navy)', textDecoration: 'none', fontWeight: '700' }}>
                                    Port Directory (Stalls &amp; Vessels) →
                                </Link>
                                <span>•</span>
                                <Link to="/login" style={{ color: 'var(--accent-cyan)', textDecoration: 'none', fontWeight: '700' }}>
                                    Retailer / Staff Portal Sign In →
                                </Link>
                            </>
                        )}
                    </div>

                    {/* Auto-Swiping Carousel (Shown for Public / Guest Visitors) */}
                    {!roleHeroConfig && (
                    <div
                        style={{
                            width: '100%',
                            maxWidth: '1000px',
                            margin: '0 auto',
                            position: 'relative',
                            borderRadius: 'var(--radius-lg)',
                            overflow: 'hidden',
                            aspectRatio: '16/9',
                            cursor: 'pointer',
                            background: 'var(--bg-main)',
                            border: '1px solid var(--border-industrial)',
                            boxShadow: 'var(--shadow-command)'
                        }}
                        onClick={() => setCurrentSlide((currentSlide + 1) % slides.length)}
                    >
                        {slides.map((slide, index) => (
                            <div
                                key={index}
                                style={{
                                    position: 'absolute',
                                    top: 0,
                                    left: 0,
                                    width: '100%',
                                    height: '100%',
                                    opacity: index === currentSlide ? 1 : 0,
                                    transition: 'opacity 0.8s ease-in-out',
                                    backgroundImage: `url(${slide})`,
                                    backgroundSize: 'cover',
                                    backgroundPosition: 'center'
                                }}
                            />
                        ))}

                        {/* Carousel Indicators */}
                        <div
                            style={{
                                position: 'absolute',
                                bottom: '18px',
                                left: '50%',
                                transform: 'translateX(-50%)',
                                display: 'flex',
                                gap: '10px',
                                background: 'rgba(255, 255, 255, 0.75)',
                                padding: '6px 12px',
                                borderRadius: '999px'
                            }}
                        >
                            {slides.map((_, index) => (
                                <div
                                    key={index}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setCurrentSlide(index);
                                    }}
                                    style={{
                                        width: index === currentSlide ? '28px' : '9px',
                                        height: '9px',
                                        borderRadius: '5px',
                                        background: index === currentSlide ? 'var(--primary-navy)' : 'rgba(15, 23, 42, 0.25)',
                                        transition: 'all 0.3s ease',
                                        cursor: 'pointer'
                                    }}
                                />
                            ))}
                        </div>
                    </div>
                    )}
                </div>
            </section>

            {/* Live Port Snapshot & Public Market Price Board */}
            <section
                style={{
                    maxWidth: '1120px',
                    margin: '50px auto 30px',
                    padding: '0 20px',
                    width: '100%',
                    boxSizing: 'border-box'
                }}
            >
                {/* 4-Card Live Port Snapshot Strip */}
                {!loading && publicData && (
                    <div
                        className="mobile-kpi-grid"
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                            gap: isMobile ? '10px' : '16px',
                            marginBottom: isMobile ? '28px' : '40px'
                        }}
                    >
                        <div
                            style={{
                                background: '#ffffff',
                                border: '1px solid var(--border-industrial)',
                                borderTop: '3px solid var(--primary-navy)',
                                borderRadius: 'var(--radius-md)',
                                padding: '16px 18px'
                            }}
                        >
                            <div style={{ fontSize: '0.7rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                Monitored Fish Species
                            </div>
                            <div style={{ fontSize: '1.55rem', fontWeight: '900', color: 'var(--primary-navy)', marginTop: '4px' }}>
                                {summary.total_species || allPrices.length || 22} Species
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '600', marginTop: '2px' }}>
                                {summary.saltwater_count || 19} Saltwater • {summary.freshwater_count || 3} Freshwater
                            </div>
                        </div>

                        <div
                            style={{
                                background: '#ffffff',
                                border: '1px solid var(--border-industrial)',
                                borderTop: '3px solid var(--accent-cyan)',
                                borderRadius: 'var(--radius-md)',
                                padding: '16px 18px'
                            }}
                        >
                            <div style={{ fontSize: '0.7rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                Active Market Stalls
                            </div>
                            <div style={{ fontSize: '1.55rem', fontWeight: '900', color: 'var(--primary-navy)', marginTop: '4px' }}>
                                {summary.active_retailers || 30} Stalls
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '600', marginTop: '2px' }}>
                                Sections Alpha, Bravo & Charlie (F01–F30)
                            </div>
                        </div>

                        <div
                            style={{
                                background: '#ffffff',
                                border: '1px solid var(--border-industrial)',
                                borderTop: '3px solid #10b981',
                                borderRadius: 'var(--radius-md)',
                                padding: '16px 18px'
                            }}
                        >
                            <div style={{ fontSize: '0.7rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                Official Port Supply
                            </div>
                            <div style={{ fontSize: '1.55rem', fontWeight: '900', color: 'var(--primary-navy)', marginTop: '4px' }}>
                                {Number(summary.today_landed_mt || 28.5).toLocaleString()} M.T.
                                <span style={{ fontSize: '0.76rem', fontWeight: '700', color: '#059669', marginLeft: '6px' }}>Today</span>
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '600', marginTop: '2px' }}>
                                7-Day Landings: {Number(summary.volume_7d_mt || 199.5).toLocaleString()} M.T.
                            </div>
                        </div>

                        <div
                            onClick={() => navigate('/market-map', {
                                state: { highlightStall: summary.most_affordable_stall || 'F01' }
                            })}
                            style={{
                                background: '#ffffff',
                                border: '1px solid var(--border-industrial)',
                                borderTop: '3px solid #f59e0b',
                                borderRadius: 'var(--radius-md)',
                                padding: '16px 18px',
                                cursor: 'pointer'
                            }}
                            title="Click to locate stall on the Interactive Floor Plan"
                        >
                            <div style={{ fontSize: '0.7rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                Lowest Retail Price Today
                            </div>
                            <div style={{ fontSize: '1.35rem', fontWeight: '900', color: '#059669', marginTop: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                ₱{Number(summary.most_affordable_price || 115).toFixed(2)}/kg
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--primary-navy)', fontWeight: '700', marginTop: '2px' }}>
                                {(summary.most_affordable_name || 'Tilapia').split(' (')[0]} • Stall {summary.most_affordable_stall || 'F01'} ↗
                            </div>
                        </div>
                    </div>
                )}

                {/* Public Market Header */}
                <div style={{ textAlign: 'center', marginBottom: '24px' }}>
                    <h2 style={{ fontSize: '1.75rem', fontWeight: '800', letterSpacing: '-0.5px', color: 'var(--primary-navy)', margin: '0 0 6px 0' }}>
                        PUBLIC MARKET PRICE & SUPPLY BOARD
                    </h2>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', fontWeight: '600', margin: 0 }}>
                        Official Prevailing Retail Prices & Lowest Stall Locations as of {publicData ? publicData.date : 'Today'}
                    </p>
                </div>

                {/* Filter & Search Bar */}
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '12px',
                        marginBottom: '16px',
                        background: '#ffffff',
                        padding: '12px 16px',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-industrial)'
                    }}
                >
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {[
                            { id: 'all', label: `All Species (${allPrices.length || 22})` },
                            { id: 'saltwater', label: `Saltwater (${summary.saltwater_count || 19})` },
                            { id: 'freshwater', label: `Freshwater (${summary.freshwater_count || 3})` }
                        ].map(tab => (
                            <button
                                key={tab.id}
                                onClick={() => setCategoryFilter(tab.id)}
                                style={{
                                    padding: '6px 13px',
                                    borderRadius: '6px',
                                    fontSize: '0.76rem',
                                    fontWeight: '700',
                                    cursor: 'pointer',
                                    border: categoryFilter === tab.id ? '1px solid var(--primary-navy)' : '1px solid var(--border-industrial)',
                                    background: categoryFilter === tab.id ? 'var(--primary-navy)' : 'var(--secondary-blue)',
                                    color: categoryFilter === tab.id ? '#ffffff' : 'var(--text-main)'
                                }}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', flex: isMobile ? '1 1 100%' : '0 1 auto' }}>
                        <input
                            type="text"
                            placeholder="Search fish species (e.g., Galunggong, Bangus)..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            style={{
                                padding: '7px 12px',
                                borderRadius: '6px',
                                border: '1px solid var(--border-industrial)',
                                fontSize: '0.78rem',
                                minWidth: isMobile ? '100%' : '250px',
                                outline: 'none'
                            }}
                        />
                        {categoryFilter === 'all' && !searchQuery.trim() && allPrices.length > 10 && (
                            <button
                                onClick={() => setShowAllSpecies(prev => !prev)}
                                style={{
                                    padding: '7px 12px',
                                    borderRadius: '6px',
                                    border: '1px solid var(--border-industrial)',
                                    background: '#ffffff',
                                    color: 'var(--primary-navy)',
                                    fontSize: '0.76rem',
                                    fontWeight: '700',
                                    cursor: 'pointer'
                                }}
                            >
                                {showAllSpecies ? 'Show Top 10 Staples' : `View All ${allPrices.length} Species`}
                            </button>
                        )}
                    </div>
                </div>

                {loading ? (
                    <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>Loading live market board...</div>
                ) : visiblePrices.length > 0 ? (
                    <div
                        style={{
                            background: 'var(--bg-card)',
                            border: '1px solid var(--border-industrial)',
                            borderRadius: 'var(--radius-lg)',
                            overflow: 'hidden',
                            boxShadow: 'var(--shadow-command)'
                        }}
                    >
                        <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '760px' }}>
                                <thead
                                    style={{
                                        background: 'var(--secondary-blue)',
                                        color: 'var(--text-muted)',
                                        fontSize: '0.72rem',
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.6px'
                                    }}
                                >
                                    <tr>
                                        <th style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-industrial)' }}>Species & Visual Preview</th>
                                        <th style={{ padding: '14px 14px', borderBottom: '1px solid var(--border-industrial)' }}>Habitat</th>
                                        <th style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-industrial)' }}>Lowest Stall Price Today</th>
                                        <th style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-industrial)' }}>Market Average</th>
                                        <th style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-industrial)' }}>7-Day Port Supply</th>
                                        <th style={{ padding: '14px 14px', borderBottom: '1px solid var(--border-industrial)' }}>24h Trend</th>
                                        <th style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-industrial)', textAlign: 'right' }}>Species Guide</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visiblePrices.map((fish) => {
                                        const isFresh = (fish.category || '').toLowerCase() === 'freshwater';
                                        const lowPrice = fish.lowest_price ?? fish.current_price;
                                        return (
                                            <tr key={fish.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                                                <td style={{ padding: '11px 18px' }}>
                                                    <div
                                                        onClick={() => setSelectedSpecies(fish)}
                                                        style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}
                                                        title="Click to view species photo and identification guide"
                                                    >
                                                        {fish.image_url && (
                                                            <img
                                                                src={fish.image_url}
                                                                alt={fish.fish_name}
                                                                style={{
                                                                    width: '56px',
                                                                    height: '34px',
                                                                    objectFit: 'cover',
                                                                    borderRadius: '6px',
                                                                    border: '1px solid var(--border-industrial)',
                                                                    background: '#f8fafc',
                                                                    flexShrink: 0
                                                                }}
                                                            />
                                                        )}
                                                        <div>
                                                            <div style={{ fontWeight: '800', color: 'var(--primary-navy)', fontSize: '0.88rem' }}>
                                                                {fish.fish_name}
                                                            </div>
                                                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                                                                {fish.english_name ? `${fish.english_name}` : ''}
                                                                {fish.scientific_name ? ` (${fish.scientific_name})` : ''}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td style={{ padding: '13px 14px' }}>
                                                    <span
                                                        style={{
                                                            fontSize: '0.7rem',
                                                            fontWeight: '700',
                                                            padding: '3px 8px',
                                                            borderRadius: '4px',
                                                            background: isFresh ? '#ecfdf5' : '#eff6ff',
                                                            color: isFresh ? '#047857' : '#1d4ed8'
                                                        }}
                                                    >
                                                        {isFresh ? 'Freshwater' : 'Saltwater'}
                                                    </span>
                                                </td>
                                                <td style={{ padding: '13px 16px' }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                                        <span style={{ fontWeight: '800', color: '#059669', fontSize: '0.9rem' }}>
                                                            ₱{Number(lowPrice).toFixed(2)}/kg
                                                        </span>
                                                        {fish.lowest_stall_number && (
                                                            <Link
                                                                to="/market-map"
                                                                state={{
                                                                    highlightStall: fish.lowest_stall_number,
                                                                    businessName: fish.lowest_retailer_name
                                                                }}
                                                                title={`Locate ${fish.lowest_retailer_name || 'Stall'} on Floor Plan`}
                                                                style={{
                                                                    fontSize: '0.68rem',
                                                                    fontWeight: '800',
                                                                    padding: '2px 7px',
                                                                    borderRadius: '4px',
                                                                    background: 'var(--secondary-blue)',
                                                                    color: 'var(--primary-navy)',
                                                                    border: '1px solid var(--border-industrial)',
                                                                    textDecoration: 'none'
                                                                }}
                                                            >
                                                                Stall {fish.lowest_stall_number} ↗
                                                            </Link>
                                                        )}
                                                    </div>
                                                </td>
                                                <td style={{ padding: '13px 16px', color: 'var(--text-main)', fontWeight: '700' }}>
                                                    ₱{Number(fish.current_price).toFixed(2)} / kg
                                                </td>
                                                <td style={{ padding: '13px 16px' }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                                                        <span style={{ fontWeight: '700', fontSize: '0.82rem', color: 'var(--text-main)' }}>
                                                            {Number(fish.supply_7d_kg || 0).toLocaleString()} kg
                                                        </span>
                                                        <span
                                                            style={{
                                                                fontSize: '0.65rem',
                                                                fontWeight: '700',
                                                                padding: '2px 6px',
                                                                borderRadius: '4px',
                                                                background: fish.supply_status === 'Abundant' ? '#dcfce7' : '#f1f5f9',
                                                                color: fish.supply_status === 'Abundant' ? '#15803d' : '#475569'
                                                            }}
                                                        >
                                                            {fish.supply_status || 'Available'}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td style={{ padding: '13px 14px', fontSize: '0.82rem' }}>
                                                    {fish.trend === 'Increase' ? (
                                                        <span style={{ color: 'var(--danger-red)', fontWeight: '700' }}>
                                                            ↑ +₱{Number(fish.trend_value).toFixed(2)}
                                                        </span>
                                                    ) : fish.trend === 'Decrease' ? (
                                                        <span style={{ color: 'var(--success-green)', fontWeight: '700' }}>
                                                            ↓ -₱{Math.abs(Number(fish.trend_value)).toFixed(2)}
                                                        </span>
                                                    ) : (
                                                        <span style={{ color: 'var(--text-muted)', fontWeight: '600' }}>— Stable</span>
                                                    )}
                                                </td>
                                                <td style={{ padding: '13px 18px', textAlign: 'right' }}>
                                                    <button
                                                        onClick={() => setSelectedSpecies(fish)}
                                                        style={{
                                                            padding: '6px 11px',
                                                            fontSize: '0.73rem',
                                                            fontWeight: '700',
                                                            borderRadius: '6px',
                                                            border: '1px solid var(--border-industrial)',
                                                            background: '#ffffff',
                                                            color: 'var(--primary-navy)',
                                                            cursor: 'pointer',
                                                            whiteSpace: 'nowrap'
                                                        }}
                                                    >
                                                        View Details
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* Table Footer with Expand / Stall Map CTA */}
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: '10px',
                                padding: '12px 18px',
                                background: 'var(--secondary-blue)',
                                borderTop: '1px solid var(--border-industrial)',
                                fontSize: '0.76rem',
                                color: 'var(--text-muted)',
                                fontWeight: '600'
                            }}
                        >
                            <span>
                                Showing {visiblePrices.length} of {filteredPrices.length} monitored species (sorted by 7-day port supply volume)
                            </span>
                            <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
                                {categoryFilter === 'all' && !searchQuery.trim() && allPrices.length > 10 && (
                                    <button
                                        onClick={() => setShowAllSpecies(prev => !prev)}
                                        style={{
                                            background: 'none',
                                            border: 'none',
                                            color: 'var(--primary-navy)',
                                            fontWeight: '800',
                                            fontSize: '0.76rem',
                                            cursor: 'pointer',
                                            padding: 0
                                        }}
                                    >
                                        {showAllSpecies ? 'Collapse to Top 10 ↑' : `Show All ${allPrices.length} Species ↓`}
                                    </button>
                                )}
                                <Link to="/market-map" style={{ color: 'var(--accent-cyan)', fontWeight: '800', textDecoration: 'none' }}>
                                    Open Interactive Stall Map →
                                </Link>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)' }}>
                        No species matched your search filter.
                    </div>
                )}
            </section>

            {/* Core Capstone Functional Modules */}
            <section
                style={{
                    maxWidth: '1120px',
                    margin: '55px auto 50px',
                    padding: '0 20px',
                    width: '100%',
                    boxSizing: 'border-box'
                }}
            >
                <div style={{ textAlign: 'center', marginBottom: '36px' }}>
                    <h2 style={{ fontSize: '1.75rem', fontWeight: '800', letterSpacing: '-0.5px', color: 'var(--primary-navy)', margin: '0 0 6px 0' }}>
                        {roleHeroConfig ? 'ROLE WORKSPACE MODULES' : 'WHAT YOU CAN DO ON FISHLEDGER'}
                    </h2>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', fontWeight: '600', margin: 0 }}>
                        {roleHeroConfig ? roleHeroConfig.sectionTitle : 'Public Tools for Lucena Fish Port Buyers, Visitors, and New Applicants'}
                    </p>
                </div>

                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
                        gap: isMobile ? '14px' : '20px'
                    }}
                >
                    {capabilities.map((pillar, i) => (
                        <div
                            key={i}
                            onClick={() => navigate(pillar.path)}
                            style={{
                                padding: isMobile ? '18px' : '26px',
                                textAlign: 'left',
                                position: 'relative',
                                borderRadius: 'var(--radius-md)',
                                cursor: 'pointer',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between'
                            }}
                            className="interactive-card"
                        >
                            <div>
                                <div
                                    style={{
                                        position: 'absolute',
                                        right: '20px',
                                        top: '18px',
                                        fontSize: '2.2rem',
                                        fontWeight: '900',
                                        color: 'rgba(14, 165, 233, 0.18)',
                                        userSelect: 'none',
                                        pointerEvents: 'none'
                                    }}
                                >
                                    {pillar.icon}
                                </div>
                                <h3
                                    style={{
                                        marginBottom: '10px',
                                        fontSize: '1.02rem',
                                        color: 'var(--primary-navy)',
                                        fontWeight: '800',
                                        paddingRight: '40px'
                                    }}
                                >
                                    {pillar.title}
                                </h3>
                                <p
                                    style={{
                                        color: 'var(--text-muted)',
                                        lineHeight: '1.58',
                                        fontSize: '0.84rem',
                                        textTransform: 'none',
                                        letterSpacing: 'normal',
                                        fontWeight: '400',
                                        margin: '0 0 16px 0'
                                    }}
                                >
                                    {pillar.desc}
                                </p>
                            </div>
                            <div
                                style={{
                                    fontSize: '0.76rem',
                                    fontWeight: '800',
                                    color: 'var(--accent-cyan)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px'
                                }}
                            >
                                {pillar.actionLabel} →
                            </div>
                        </div>
                    ))}
                </div>
            </section>

            {/* Academic Developers Section */}
            <section
                style={{
                    background: 'var(--secondary-blue)',
                    borderTop: '1px solid var(--border-industrial)',
                    borderBottom: '1px solid var(--border-industrial)',
                    padding: '50px 20px',
                    textAlign: 'center'
                }}
            >
                <div style={{ maxWidth: '820px', margin: '0 auto' }}>
                    <h3
                        style={{
                            fontSize: '0.92rem',
                            fontWeight: '800',
                            letterSpacing: '1px',
                            textTransform: 'uppercase',
                            color: 'var(--accent-cyan)',
                            marginBottom: '10px'
                        }}
                    >
                        Capstone Research Proponents • Dalubhasaan ng Lungsod ng Lucena
                    </h3>
                    <p style={{ fontSize: '0.88rem', color: 'var(--text-main)', fontWeight: '600', marginBottom: '22px' }}>
                        Presented in partial fulfillment of the requirements for the degree of Bachelor of Science in Information Technology (BSIT).
                    </p>
                    <div
                        style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'center',
                            gap: '28px',
                            fontSize: '0.86rem',
                            fontWeight: '800',
                            color: 'var(--primary-navy)'
                        }}
                    >
                        <div>Martin Ryan Garay</div>
                        <div>Jhun Albert M. Mora</div>
                        <div>Edwin R. Viñas</div>
                    </div>
                </div>
            </section>

            {/* Consumer Species Identification & Market Guide Modal */}
            {selectedSpecies && (
                <div
                    onClick={() => setSelectedSpecies(null)}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        background: 'rgba(15, 23, 42, 0.58)',
                        zIndex: 2000,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '16px',
                        overflowY: 'auto'
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            background: '#ffffff',
                            borderRadius: '12px',
                            border: '1px solid var(--border-industrial)',
                            maxWidth: '720px',
                            width: '100%',
                            maxHeight: '90vh',
                            overflowY: 'auto',
                            boxShadow: '0 20px 45px rgba(15, 23, 42, 0.25)'
                        }}
                    >
                        {/* Modal Header */}
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'flex-start',
                                padding: '18px 22px',
                                borderBottom: '1px solid var(--border-industrial)',
                                background: 'var(--secondary-blue)'
                            }}
                        >
                            <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                    <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '900', color: 'var(--primary-navy)' }}>
                                        {selectedSpecies.fish_name}
                                    </h3>
                                    <span
                                        style={{
                                            fontSize: '0.7rem',
                                            fontWeight: '800',
                                            padding: '3px 9px',
                                            borderRadius: '4px',
                                            background: (selectedSpecies.category || '').toLowerCase() === 'freshwater' ? '#ecfdf5' : '#eff6ff',
                                            color: (selectedSpecies.category || '').toLowerCase() === 'freshwater' ? '#047857' : '#1d4ed8'
                                        }}
                                    >
                                        {(selectedSpecies.category || '').toLowerCase() === 'freshwater' ? 'Freshwater (Aquaculture)' : 'Saltwater (Marine Capture)'}
                                    </span>
                                </div>
                                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: '600', marginTop: '4px' }}>
                                    English Name: <strong style={{ color: 'var(--text-main)' }}>{selectedSpecies.english_name || 'Philippine Market Fish'}</strong>
                                    {selectedSpecies.scientific_name && (
                                        <span> • Scientific Name: <em>{selectedSpecies.scientific_name}</em></span>
                                    )}
                                </div>
                            </div>
                            <button
                                onClick={() => setSelectedSpecies(null)}
                                style={{
                                    background: '#ffffff',
                                    border: '1px solid var(--border-industrial)',
                                    borderRadius: '6px',
                                    padding: '5px 11px',
                                    fontSize: '0.78rem',
                                    fontWeight: '800',
                                    color: 'var(--text-main)',
                                    cursor: 'pointer'
                                }}
                            >
                                ✕ Close
                            </button>
                        </div>

                        {/* Modal Body */}
                        <div style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            {/* Species Visual Diagram / Photo */}
                            {selectedSpecies.image_url && (
                                <div
                                    style={{
                                        border: '1px solid var(--border-industrial)',
                                        borderRadius: '10px',
                                        overflow: 'hidden',
                                        background: '#f8fafc'
                                    }}
                                >
                                    <img
                                        src={selectedSpecies.image_url}
                                        alt={selectedSpecies.fish_name}
                                        style={{
                                            width: '100%',
                                            maxHeight: '250px',
                                            objectFit: 'contain',
                                            display: 'block'
                                        }}
                                    />
                                </div>
                            )}

                            {/* Section 1: Visual Appearance & How to Identify at the Port */}
                            <div
                                style={{
                                    background: '#f8fafc',
                                    border: '1px solid var(--border-industrial)',
                                    borderRadius: '8px',
                                    padding: '14px 16px'
                                }}
                            >
                                <div style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--primary-navy)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px' }}>
                                    How Does This Fish Look? (Visual Appearance)
                                </div>
                                <p style={{ margin: '0 0 10px 0', fontSize: '0.84rem', color: 'var(--text-main)', lineHeight: '1.55' }}>
                                    {selectedSpecies.appearance}
                                </p>
                                {selectedSpecies.how_to_distinguish && (
                                    <div style={{ fontSize: '0.8rem', color: '#0369a1', background: '#e0f2fe', padding: '8px 11px', borderRadius: '6px', fontWeight: '600', marginBottom: '10px' }}>
                                        <strong>How to Tell It Apart:</strong> {selectedSpecies.how_to_distinguish}
                                    </div>
                                )}
                                {Array.isArray(selectedSpecies.distinguishing_features) && selectedSpecies.distinguishing_features.length > 0 && (
                                    <div>
                                        <div style={{ fontSize: '0.71rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>
                                            3 Key Physical Traits to Look For:
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                                            {selectedSpecies.distinguishing_features.map((trait, idx) => (
                                                <div key={idx} style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--primary-navy)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                    <span style={{ background: 'var(--primary-navy)', color: '#ffffff', fontSize: '0.66rem', fontWeight: '800', padding: '1px 6px', borderRadius: '4px' }}>
                                                        {idx + 1}
                                                    </span>
                                                    <span>{trait}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Section 2: Consumer Freshness Check & Culinary Guide */}
                            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' }}>
                                <div style={{ border: '1px solid var(--border-industrial)', borderRadius: '8px', padding: '13px 15px' }}>
                                    <div style={{ fontSize: '0.73rem', fontWeight: '800', color: '#047857', textTransform: 'uppercase', marginBottom: '6px' }}>
                                        Consumer Freshness Check
                                    </div>
                                    <p style={{ margin: '0 0 10px 0', fontSize: '0.8rem', color: 'var(--text-main)', lineHeight: '1.5' }}>
                                        {selectedSpecies.freshness_tips}
                                    </p>
                                    <div style={{ fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '3px' }}>
                                        Flesh Texture & Flavor
                                    </div>
                                    <div style={{ fontSize: '0.79rem', color: 'var(--text-main)', fontWeight: '600' }}>
                                        {selectedSpecies.texture_taste}
                                    </div>
                                </div>

                                <div style={{ border: '1px solid var(--border-industrial)', borderRadius: '8px', padding: '13px 15px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                                    <div>
                                        <div style={{ fontSize: '0.73rem', fontWeight: '800', color: 'var(--primary-navy)', textTransform: 'uppercase', marginBottom: '8px' }}>
                                            Best Filipino Dishes
                                        </div>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
                                            {(selectedSpecies.best_dishes || []).map((dish, idx) => (
                                                <span
                                                    key={idx}
                                                    style={{
                                                        fontSize: '0.74rem',
                                                        fontWeight: '700',
                                                        padding: '4px 9px',
                                                        borderRadius: '6px',
                                                        background: 'var(--secondary-blue)',
                                                        color: 'var(--primary-navy)',
                                                        border: '1px solid var(--border-industrial)'
                                                    }}
                                                >
                                                    {dish}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                    <div>
                                        <div style={{ fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '2px' }}>
                                            Primary LFPC Supply Origin
                                        </div>
                                        <div style={{ fontSize: '0.81rem', fontWeight: '700', color: 'var(--primary-navy)' }}>
                                            {selectedSpecies.primary_origin || 'Tayabas Bay & Quezon Fishing Grounds'}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Section 3: Live Price & Where to Buy Today */}
                            <div
                                style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    gap: '12px',
                                    background: 'var(--secondary-blue)',
                                    border: '1px solid var(--border-industrial)',
                                    borderRadius: '8px',
                                    padding: '14px 16px'
                                }}
                            >
                                <div style={{ display: 'flex', gap: '22px', flexWrap: 'wrap' }}>
                                    <div>
                                        <div style={{ fontSize: '0.68rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                                            Lowest Stall Price Today
                                        </div>
                                        <div style={{ fontSize: '1.15rem', fontWeight: '900', color: '#059669' }}>
                                            ₱{Number(selectedSpecies.lowest_price ?? selectedSpecies.current_price).toFixed(2)}/kg
                                        </div>
                                        <div style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--primary-navy)' }}>
                                            Stall {selectedSpecies.lowest_stall_number} ({selectedSpecies.lowest_retailer_name})
                                        </div>
                                    </div>
                                    <div>
                                        <div style={{ fontSize: '0.68rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                                            Market Average
                                        </div>
                                        <div style={{ fontSize: '1.1rem', fontWeight: '800', color: 'var(--primary-navy)' }}>
                                            ₱{Number(selectedSpecies.current_price).toFixed(2)}/kg
                                        </div>
                                        <div style={{ fontSize: '0.72rem', fontWeight: '600', color: 'var(--text-muted)' }}>
                                            7-Day Port Supply: {Number(selectedSpecies.supply_7d_kg || 0).toLocaleString()} kg
                                        </div>
                                    </div>
                                </div>

                                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                    <button
                                        onClick={() => navigate('/market-map', {
                                            state: {
                                                highlightStall: selectedSpecies.lowest_stall_number,
                                                businessName: selectedSpecies.lowest_retailer_name
                                            }
                                        })}
                                        className="btn-primary"
                                        style={{
                                            padding: '10px 16px',
                                            fontSize: '0.76rem',
                                            fontWeight: '800',
                                            border: 'none',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        Locate Stall {selectedSpecies.lowest_stall_number} on Floor Plan →
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Clean Institutional Footer */}
            <footer
                style={{
                    marginTop: 'auto',
                    padding: '32px 20px',
                    textAlign: 'center',
                    color: 'var(--text-muted)',
                    fontSize: '0.75rem',
                    fontWeight: '600',
                    background: 'var(--bg-main)'
                }}
            >
                &copy; 2026 <strong>FishLedger</strong> • PFDA Lucena Fish Port Complex (Brgy. Dalahican, Lucena City) • BSIT Capstone Project
            </footer>
        </div>
    );
};

export default Landing;
