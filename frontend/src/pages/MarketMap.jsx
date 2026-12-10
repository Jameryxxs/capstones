import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import api, { getUserRole, getWsUrl } from '../api';
import LoadingSpinner from '../components/LoadingSpinner';
import Card from '../components/Card';

const normalizeStallId = (raw) => {
    if (!raw) return '';
    const str = String(raw).trim().toUpperCase();
    const match = str.match(/(\d+)/);
    if (match) {
        const num = parseInt(match[1], 10);
        if (num >= 1 && num <= 30) {
            return `F${num.toString().padStart(2, '0')}`;
        }
    }
    return str;
};

const MarketMap = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [retailers, setRetailers] = useState([]);
    const [myRetailer, setMyRetailer] = useState(null);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [stallSearch, setStallSearch] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [priceSort, setPriceSort] = useState('name'); // 'name' | 'price_asc' | 'price_desc'
    const [zoom, setZoom] = useState(1);
    const [selectedStall, setSelectedStall] = useState(null);
    const [highlightedFish, setHighlightedFish] = useState(null);
    const [hoveredStall, setHoveredStall] = useState(null);
    const [vacatingStall, setVacatingStall] = useState(null);
    const [vacateReason, setVacateReason] = useState('Lease Permit Expired');
    const [vacateBusy, setVacateBusy] = useState(false);
    const [vacateFeedback, setVacateFeedback] = useState('');
    const role = getUserRole();

    const handleZoomIn = () => setZoom(prev => Math.min(prev + 0.25, 2.5));
    const handleZoomOut = () => setZoom(prev => Math.max(prev - 0.25, 0.75));
    const handleResetZoom = () => setZoom(1);

    const generateStalls = useCallback((apiData = []) => {
        const totalStalls = 30;
        const slotMap = new Map();

        apiData.forEach((retailer) => {
            const normId = normalizeStallId(retailer.stall_number);
            if (/^F(0[1-9]|[12]\d|30)$/.test(normId) && !slotMap.has(normId)) {
                slotMap.set(normId, retailer);
            }
        });

        const stalls = [];
        const syncTimestamp = new Date().toLocaleString();

        for (let i = 1; i <= totalStalls; i++) {
            const stallId = `F${i.toString().padStart(2, '0')}`;
            const existingRetailer = slotMap.get(stallId);

            if (existingRetailer) {
                stalls.push({
                    ...existingRetailer,
                    retailer_id: existingRetailer.id,
                    raw_stall_number: existingRetailer.stall_number,
                    id: stallId,
                    stall_number: stallId,
                    lastUpdated: syncTimestamp,
                });
            } else {
                stalls.push({
                    id: stallId,
                    retailer_id: null,
                    stall_number: stallId,
                    business_name: 'VACANT STALL',
                    vendor_name: 'N/A',
                    status: 'inactive',
                    inventory: [],
                    contact_number: 'N/A',
                    lastUpdated: '---',
                });
            }
        }
        return stalls;
    }, []);

    const fetchMapData = useCallback(async (isSilent = false) => {
        try {
            const promises = [api.get('retailer-map-data/')];
            if (role === 'retailer') {
                promises.push(api.get('retailers/me/'));
            }

            const results = await Promise.all(promises);
            const generated = generateStalls(results[0].data);
            setRetailers(generated);
            if (results[1]) {
                setMyRetailer(results[1].data);
            }
            setSelectedStall(prev => {
                if (location.state?.highlightStall && !prev) {
                    const targetNorm = normalizeStallId(location.state.highlightStall);
                    const matched = generated.find(
                        s =>
                            s.id === targetNorm ||
                            s.raw_stall_number === location.state.highlightStall ||
                            s.business_name === location.state.businessName ||
                            s.retailer_id === location.state.retailerId
                    );
                    if (matched) return matched;
                }
                if (!prev) return null;
                return generated.find(s => s.id === prev.id) || prev;
            });
        } catch (err) {
            console.error("Failed to load map data", err);
            if (!isSilent) {
                setRetailers(generateStalls([]));
            }
        } finally {
            if (!isSilent) setLoading(false);
        }
    }, [role, generateStalls, location.state]);

    useEffect(() => {
        fetchMapData(false);

        let socket;
        try {
            socket = new WebSocket(getWsUrl());
            socket.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    if (data.type === 'PRICE_UPDATE' || data.type === 'SUPPLY_UPDATE' || data.type === 'STALL_UPDATE') {
                        fetchMapData(true);
                    }
                } catch (e) {
                    console.error("Map WS parse error:", e);
                }
            };
        } catch (wsErr) {
            console.error("Map WebSocket connection error:", wsErr);
        }

        return () => {
            if (socket) socket.close();
        };
    }, [fetchMapData]);

    const checkIsMyStall = useCallback((stall) => {
        if (!stall || !myRetailer) return false;
        if (stall.retailer_id && myRetailer.id && stall.retailer_id === myRetailer.id) return true;
        return stall.id === normalizeStallId(myRetailer.stall_number);
    }, [myRetailer]);

    const myStallObj = useMemo(() => {
        return retailers.find(s => checkIsMyStall(s)) || null;
    }, [retailers, checkIsMyStall]);

    const isMyStall = checkIsMyStall(selectedStall);

    const hasActiveFilter = Boolean(
        searchTerm.trim() !== '' ||
        stallSearch.trim() !== '' ||
        categoryFilter !== 'all' ||
        statusFilter !== 'all'
    );

    const filteredStalls = useMemo(() => {
        return retailers.filter(stall => {
            const matchesProduct = searchTerm.trim() === '' ||
                stall.business_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                stall.inventory.some(item => item.fish_name.toLowerCase().includes(searchTerm.toLowerCase()));
            const matchesStall = stallSearch.trim() === '' ||
                stall.id.toLowerCase().includes(stallSearch.toLowerCase()) ||
                (stall.raw_stall_number && stall.raw_stall_number.toLowerCase().includes(stallSearch.toLowerCase()));
            const matchesCategory = categoryFilter === 'all' ||
                stall.inventory.some(item => (item.category || '').toLowerCase() === categoryFilter.toLowerCase());
            const matchesStatus = statusFilter === 'all' || stall.status === statusFilter;

            return matchesProduct && matchesStall && matchesCategory && matchesStatus;
        });
    }, [retailers, searchTerm, stallSearch, categoryFilter, statusFilter]);

    const statusCounts = useMemo(() => {
        return {
            available: retailers.filter(s => s.status === 'available').length,
            lowStock: retailers.filter(s => s.status === 'low stock').length,
            outOfStock: retailers.filter(s => s.status === 'out of stock').length,
            inactive: retailers.filter(s => s.status === 'inactive').length,
        };
    }, [retailers]);

    const quickStats = useMemo(() => {
        const activeCount = retailers.filter(s => s.status !== 'inactive').length;
        const speciesVolume = {};
        retailers.forEach(s => {
            (s.inventory || []).forEach(item => {
                speciesVolume[item.fish_name] = (speciesVolume[item.fish_name] || 0) + (Number(item.stock) || 0);
            });
        });
        let leadProduct = 'N/A';
        let maxVol = 0;
        Object.entries(speciesVolume).forEach(([fishName, vol]) => {
            if (vol > maxVol) {
                maxVol = vol;
                leadProduct = fishName;
            }
        });
        return { activeCount, totalStalls: retailers.length || 30, leadProduct };
    }, [retailers]);

    // Compute the lowest available retail price for every fish species across all active stalls
    const lowestPricesBySpecies = useMemo(() => {
        const speciesMap = new Map();

        retailers.forEach(stall => {
            if (stall.status === 'inactive' || !Array.isArray(stall.inventory)) return;

            stall.inventory.forEach(item => {
                const priceNum = Number(item.price);
                const stockNum = Number(item.stock) || 0;
                if (!item.fish_name || !priceNum || priceNum <= 0 || stockNum <= 0) return;

                const existing = speciesMap.get(item.fish_name);
                if (!existing) {
                    speciesMap.set(item.fish_name, {
                        fish_name: item.fish_name,
                        category: item.category || 'Saltwater',
                        lowestPrice: priceNum,
                        highestPrice: priceNum,
                        sellerCount: 1,
                        bestStall: stall,
                        bestStock: stockNum,
                        bestUnit: item.unit || 'kg',
                        bestOrigin: item.origin || 'Local Catch',
                    });
                } else {
                    existing.sellerCount += 1;
                    if (priceNum > existing.highestPrice) {
                        existing.highestPrice = priceNum;
                    }
                    if (
                        priceNum < existing.lowestPrice ||
                        (priceNum === existing.lowestPrice && stockNum > existing.bestStock)
                    ) {
                        existing.lowestPrice = priceNum;
                        existing.bestStall = stall;
                        existing.bestStock = stockNum;
                        existing.bestUnit = item.unit || 'kg';
                        existing.bestOrigin = item.origin || 'Local Catch';
                    }
                }
            });
        });

        let list = Array.from(speciesMap.values());

        if (categoryFilter !== 'all') {
            list = list.filter(
                entry => (entry.category || '').toLowerCase() === categoryFilter.toLowerCase()
            );
        }
        if (searchTerm.trim() !== '') {
            const q = searchTerm.toLowerCase();
            list = list.filter(
                entry =>
                    entry.fish_name.toLowerCase().includes(q) ||
                    entry.bestStall.business_name.toLowerCase().includes(q) ||
                    entry.bestStall.id.toLowerCase().includes(q)
            );
        }

        if (priceSort === 'price_asc') {
            list.sort((a, b) => a.lowestPrice - b.lowestPrice);
        } else if (priceSort === 'price_desc') {
            list.sort((a, b) => b.lowestPrice - a.lowestPrice);
        } else {
            list.sort((a, b) => a.fish_name.localeCompare(b.fish_name));
        }

        return list;
    }, [retailers, categoryFilter, searchTerm, priceSort]);

    // Quick lookup of lowest price per species to badge items inside a selected stall
    const lowestPriceLookup = useMemo(() => {
        const lookup = {};
        lowestPricesBySpecies.forEach(entry => {
            lookup[entry.fish_name] = entry.lowestPrice;
        });
        return lookup;
    }, [lowestPricesBySpecies]);

    const getStatusColor = (status, isHighlighted) => {
        if (isHighlighted) return 'var(--accent-cyan)';
        switch (status) {
            case 'available': return '#22c55e';
            case 'low stock': return '#eab308';
            case 'out of stock': return '#ef4444';
            case 'inactive': return '#64748b';
            default: return '#e2e8f0';
        }
    };

    const toggleStatusFilter = (targetStatus) => {
        setStatusFilter(prev => (prev === targetStatus ? 'all' : targetStatus));
    };

    const handleSelectSpeciesLowestStall = (entry) => {
        if (!entry || !entry.bestStall) return;
        setHighlightedFish(entry.fish_name);
        setSelectedStall(entry.bestStall);
    };

    const handleConfirmVacate = async () => {
        if (!vacatingStall || !vacatingStall.retailer_id) return;
        setVacateBusy(true);
        try {
            const res = await api.post(`retailers/${vacatingStall.retailer_id}/vacate/`, {
                reason: vacateReason
            });
            setVacatingStall(null);
            setVacateFeedback(res.data?.message || `Stall ${vacatingStall.id} is now vacant.`);
            setTimeout(() => setVacateFeedback(''), 6000);
            await fetchMapData(true);
        } catch (err) {
            console.error('Failed to vacate stall:', err);
            alert(err.response?.data?.error || 'Failed to mark stall as vacant.');
        } finally {
            setVacateBusy(false);
        }
    };

    if (loading) return <LoadingSpinner />;

    return (
        <div className="page-fade-in map-page-container">
            {vacateFeedback && (
                <div style={{
                    marginBottom: '14px',
                    padding: '10px 14px',
                    background: '#ecfdf5',
                    border: '1px solid #86efac',
                    borderRadius: '8px',
                    color: '#166534',
                    fontSize: '0.82rem',
                    fontWeight: '700',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px'
                }}>
                    <span>✓ {vacateFeedback}</span>
                    <button
                        type="button"
                        onClick={() => setVacateFeedback('')}
                        style={{ background: 'none', border: 'none', color: '#166534', fontWeight: '800', cursor: 'pointer' }}
                    >
                        ✕
                    </button>
                </div>
            )}

            {/* SEARCH & FILTER SECTION */}
            <div className="map-search-section">
                <div>
                    <label style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '5px', display: 'block' }}>PRODUCT / VENDOR SEARCH</label>
                    <div style={{ position: 'relative' }}>
                        <input 
                            type="text" 
                            placeholder="Search Tuna, Bangus, Tilapia, Vendor..." 
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            style={{ paddingLeft: '14px', fontSize: '0.85rem' }}
                        />
                    </div>
                </div>
                <div>
                    <label style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '5px', display: 'block' }}>STALL LOCATOR</label>
                    <input 
                        type="text" 
                        placeholder="Enter Stall # (e.g. F01)" 
                        value={stallSearch}
                        onChange={(e) => setStallSearch(e.target.value)}
                        style={{ fontSize: '0.85rem' }}
                    />
                </div>
                <div>
                    <label style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '5px', display: 'block' }}>CATEGORY</label>
                    <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} style={{ fontSize: '0.85rem' }}>
                        <option value="all">All Species</option>
                        <option value="freshwater">Freshwater</option>
                        <option value="saltwater">Saltwater</option>
                    </select>
                </div>
                <div>
                    <label style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '5px', display: 'block' }}>STALL STATUS</label>
                    <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ fontSize: '0.85rem' }}>
                        <option value="all">All Statuses (30)</option>
                        <option value="available">Available ({statusCounts.available})</option>
                        <option value="low stock">Low Stock ({statusCounts.lowStock})</option>
                        <option value="out of stock">Out of Stock ({statusCounts.outOfStock})</option>
                        <option value="inactive">Vacant / Closed ({statusCounts.inactive})</option>
                    </select>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {myStallObj && (
                        <button
                            type="button"
                            onClick={() => {
                                setHighlightedFish(null);
                                setSelectedStall(myStallObj);
                            }}
                            style={{
                                padding: '10px 14px',
                                fontSize: '0.75rem',
                                fontWeight: '700',
                                background: 'var(--primary-navy)',
                                color: '#fff',
                                border: '1px solid var(--accent-cyan)',
                                borderRadius: 'var(--radius-sm)',
                                cursor: 'pointer',
                                whiteSpace: 'nowrap'
                            }}
                        >
                            My Stall ({myStallObj.id})
                        </button>
                    )}
                    <button 
                        className="btn-primary clear-filters-btn" 
                        onClick={() => {
                            setSearchTerm('');
                            setStallSearch('');
                            setCategoryFilter('all');
                            setStatusFilter('all');
                        }}
                    >
                        Reset Filters
                    </button>
                </div>
            </div>

            <div className="market-main-layout">

                {/* INTERACTIVE FLOOR PLAN MAP */}
                <div className="map-view-card">
                    <div className="map-card-header">
                        <div>
                            <h3 style={{ margin: 0, fontSize: '0.95rem', color: 'var(--primary-navy)', fontWeight: '800' }}>
                                Lucena Fish Port Market Hall — Stall Floor Plan
                            </h3>
                            <span className="map-subtitle">
                                Click any stall unit on the floor plan or select a fish species on the right to locate the stall
                            </span>
                        </div>
                        <div className="map-legend">
                            <button
                                type="button"
                                onClick={() => toggleStatusFilter('available')}
                                className={`legend-pill ${statusFilter === 'available' ? 'active' : ''}`}
                                title="Filter by Available stalls"
                            >
                                <span style={{ width: '10px', height: '10px', background: '#22c55e', borderRadius: '2px', display: 'inline-block' }}></span>
                                Available ({statusCounts.available})
                            </button>
                            <button
                                type="button"
                                onClick={() => toggleStatusFilter('low stock')}
                                className={`legend-pill ${statusFilter === 'low stock' ? 'active' : ''}`}
                                title="Filter by Low Stock stalls"
                            >
                                <span style={{ width: '10px', height: '10px', background: '#eab308', borderRadius: '2px', display: 'inline-block' }}></span>
                                Low Stock ({statusCounts.lowStock})
                            </button>
                            <button
                                type="button"
                                onClick={() => toggleStatusFilter('out of stock')}
                                className={`legend-pill ${statusFilter === 'out of stock' ? 'active' : ''}`}
                                title="Filter by Out of Stock stalls"
                            >
                                <span style={{ width: '10px', height: '10px', background: '#ef4444', borderRadius: '2px', display: 'inline-block' }}></span>
                                Out of Stock ({statusCounts.outOfStock})
                            </button>
                            <button
                                type="button"
                                onClick={() => toggleStatusFilter('inactive')}
                                className={`legend-pill ${statusFilter === 'inactive' ? 'active' : ''}`}
                                title="Filter by Vacant / Closed stalls"
                            >
                                <span style={{ width: '10px', height: '10px', background: '#64748b', borderRadius: '2px', display: 'inline-block' }}></span>
                                Vacant ({statusCounts.inactive})
                            </button>
                        </div>
                    </div>

                    <div className="map-canvas-container">
                        {/* ZOOM CONTROLS */}
                        <div className="zoom-controls">
                            <button onClick={handleZoomIn} title="Zoom In">+</button>
                            <button onClick={handleResetZoom} title="Reset Zoom">{Math.round(zoom * 100)}%</button>
                            <button onClick={handleZoomOut} title="Zoom Out">-</button>
                        </div>

                        <div className="map-scroll-wrapper">
                            <div className="map-svg-container" style={{ 
                                transform: `scale(${zoom})`,
                                transformOrigin: 'center top'
                            }}>
                                <svg viewBox="0 0 1000 580" className="map-svg-element">
                                    {/* OUTER WALLS */}
                                    <rect x="0" y="0" width="1000" height="580" fill="#f8fafc" />
                                    <rect x="24" y="24" width="952" height="532" fill="none" stroke="#1e293b" strokeWidth="6" rx="6" />
                                    <rect x="30" y="30" width="940" height="520" fill="#cbd5e1" rx="4" />

                                    {/* GRID LINES */}
                                    <defs>
                                        <pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse">
                                            <path d="M 50 0 L 0 0 0 50" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1"/>
                                        </pattern>
                                        <filter id="shadow">
                                            <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodOpacity="0.18"/>
                                        </filter>
                                    </defs>
                                    <rect x="30" y="30" width="940" height="520" fill="url(#grid)" />

                                    {/* VERTICAL & HORIZONTAL WALKWAYS */}
                                    <rect x="315" y="30" width="55" height="465" fill="#f1f5f9" />
                                    <rect x="630" y="30" width="55" height="465" fill="#f1f5f9" />
                                    <rect x="30" y="226" width="940" height="62" fill="#f1f5f9" />
                                    <text x="500" y="261" textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="700" letterSpacing="2">
                                        MAIN MARKET HALL WALKWAY
                                    </text>

                                    {/* SECTION LABELS */}
                                    <text x="175" y="58" textAnchor="middle" fill="#475569" fontSize="11" fontWeight="800">SECTION ALPHA (F01–F10)</text>
                                    <text x="500" y="58" textAnchor="middle" fill="#475569" fontSize="11" fontWeight="800">SECTION BRAVO (F11–F20)</text>
                                    <text x="825" y="58" textAnchor="middle" fill="#475569" fontSize="11" fontWeight="800">SECTION CHARLIE (F21–F30)</text>

                                    {/* ENTRANCES, EXIT & SERVICE FACILITIES (ALL CLEANLY INSIDE BUILDING WALLS) */}
                                    <g>
                                        {/* Entrance 1 */}
                                        <rect x="70" y="21" width="80" height="8" fill="white" stroke="#1e293b" strokeWidth="1" />
                                        <text x="110" y="16" textAnchor="middle" fill="#1e293b" fontSize="9.5" fontWeight="800">ENTRANCE 01</text>

                                        {/* Entrance 2 */}
                                        <rect x="850" y="21" width="80" height="8" fill="white" stroke="#1e293b" strokeWidth="1" />
                                        <text x="890" y="16" textAnchor="middle" fill="#1e293b" fontSize="9.5" fontWeight="800">ENTRANCE 02</text>

                                        {/* Emergency Fire Exit */}
                                        <rect x="971" y="237" width="7" height="40" fill="#ef4444" />
                                        <text x="988" y="257" textAnchor="middle" fill="#ef4444" fontSize="8" fontWeight="800" transform="rotate(90, 988, 257)">FIRE EXIT</text>

                                        {/* Bottom Facilities (Inside South Perimeter Wall y=498..540) */}
                                        <rect x="42" y="498" width="185" height="42" fill="#334155" rx="4" />
                                        <text x="134" y="523" textAnchor="middle" fill="white" fontSize="9.5" fontWeight="700">ADMIN OFFICE</text>

                                        <rect x="240" y="498" width="155" height="42" fill="#334155" rx="4" />
                                        <text x="317" y="523" textAnchor="middle" fill="white" fontSize="9.5" fontWeight="700">ICE STORAGE</text>

                                        <rect x="408" y="498" width="120" height="42" fill="#475569" rx="4" />
                                        <text x="468" y="523" textAnchor="middle" fill="white" fontSize="9.5" fontWeight="700">RESTROOM</text>

                                        <rect x="540" y="498" width="135" height="42" fill="#475569" rx="4" />
                                        <text x="607" y="523" textAnchor="middle" fill="white" fontSize="9.5" fontWeight="700">WASTE AREA</text>

                                        <rect x="765" y="498" width="193" height="42" fill="#1e293b" rx="4" />
                                        <text x="861" y="523" textAnchor="middle" fill="white" fontSize="9.5" fontWeight="800">LOADING DOCKS</text>
                                    </g>

                                    {/* STALL BLOCKS (F01 - F30) */}
                                    {retailers.map((stall, index) => {
                                        const block = Math.floor(index / 10);
                                        const subIndex = index % 10;
                                        const col = subIndex % 5;
                                        const row = Math.floor(subIndex / 5);

                                        const stallWidth = 46;
                                        const stallHeight = 128;
                                        const colSpacing = 52;

                                        const xOffset = 52 + (block * 320) + (col * colSpacing);
                                        const yOffset = row === 0 ? 78 : 312;

                                        const isMatched = filteredStalls.some(fs => fs.id === stall.id);
                                        const isHighlighted = hasActiveFilter && isMatched;
                                        const isDimmed = hasActiveFilter && !isMatched;
                                        const isSelected = selectedStall?.id === stall.id;
                                        const isHovered = hoveredStall?.id === stall.id;
                                        const isOwnStall = checkIsMyStall(stall);
                                        const itemCount = stall.inventory ? stall.inventory.length : 0;

                                        return (
                                            <g 
                                                key={stall.id} 
                                                style={{ 
                                                    cursor: 'pointer',
                                                    opacity: isDimmed ? 0.25 : 1,
                                                    transition: 'opacity 0.25s ease'
                                                }}
                                                onClick={() => {
                                                    setHighlightedFish(null);
                                                    setSelectedStall(stall);
                                                }}
                                                onMouseEnter={() => setHoveredStall(stall)}
                                                onMouseLeave={() => setHoveredStall(null)}
                                            >
                                                <rect 
                                                    x={xOffset} 
                                                    y={yOffset} 
                                                    width={stallWidth} 
                                                    height={stallHeight} 
                                                    className={isHighlighted ? "map-pulse" : ""}
                                                    fill={getStatusColor(stall.status, isHighlighted)}
                                                    stroke={isSelected || isHovered ? '#0f172a' : isOwnStall ? '#38bdf8' : 'white'}
                                                    strokeWidth={isSelected ? '3.5' : isHovered || isOwnStall ? '2.5' : '1.2'}
                                                    rx="6"
                                                    filter="url(#shadow)"
                                                    style={{ transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)' }}
                                                />
                                                {isOwnStall && (
                                                    <g style={{ pointerEvents: 'none' }}>
                                                        <rect
                                                            x={xOffset + 5}
                                                            y={yOffset + 7}
                                                            width={stallWidth - 10}
                                                            height={14}
                                                            rx="3"
                                                            fill="#0f172a"
                                                        />
                                                        <text
                                                            x={xOffset + stallWidth / 2}
                                                            y={yOffset + 14}
                                                            textAnchor="middle"
                                                            dominantBaseline="central"
                                                            fill="#38bdf8"
                                                            fontSize="7"
                                                            fontWeight="800"
                                                        >
                                                            YOU
                                                        </text>
                                                    </g>
                                                )}
                                                <text 
                                                    x={xOffset + stallWidth / 2} 
                                                    y={stall.status !== 'inactive' ? yOffset + 52 : yOffset + stallHeight / 2} 
                                                    textAnchor="middle" 
                                                    dominantBaseline="central"
                                                    fill="white" 
                                                    fontSize="13" 
                                                    fontWeight="800"
                                                    style={{ pointerEvents: 'none' }}
                                                >
                                                    {stall.id}
                                                </text>
                                                {stall.status !== 'inactive' && (
                                                    <g style={{ pointerEvents: 'none' }}>
                                                        <rect
                                                            x={xOffset + 4}
                                                            y={yOffset + 84}
                                                            width={stallWidth - 8}
                                                            height={22}
                                                            rx="4"
                                                            fill="rgba(15, 23, 42, 0.35)"
                                                        />
                                                        <text
                                                            x={xOffset + stallWidth / 2}
                                                            y={yOffset + 95}
                                                            textAnchor="middle"
                                                            dominantBaseline="central"
                                                            fill="white"
                                                            fontSize="7.5"
                                                            fontWeight="700"
                                                        >
                                                            {itemCount} {itemCount === 1 ? 'ITEM' : 'ITEMS'}
                                                        </text>
                                                    </g>
                                                )}
                                            </g>
                                        );
                                    })}
                                </svg>
                            </div>
                        </div>

                        {/* HOVER TOOLTIP */}
                        {hoveredStall && (
                            <div style={{
                                position: 'absolute',
                                top: '12px',
                                left: '50%',
                                transform: 'translateX(-50%)',
                                background: '#1e293b',
                                color: 'white',
                                padding: '6px 16px',
                                borderRadius: '20px',
                                fontSize: '0.75rem',
                                zIndex: 30,
                                boxShadow: '0 8px 14px rgba(0,0,0,0.12)',
                                border: '1px solid rgba(255,255,255,0.12)',
                                whiteSpace: 'nowrap'
                            }}>
                                <span style={{ fontWeight: '800', marginRight: '8px', color: '#38bdf8' }}>{hoveredStall.id}</span>
                                <span>{hoveredStall.business_name}</span>
                                {hoveredStall.status !== 'inactive' && (
                                    <span style={{ marginLeft: '8px', opacity: 0.8 }}>
                                        • {(hoveredStall.inventory || []).length} species
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* RIGHT SIDE INFORMATION PANEL */}
                <div className="info-panel-container">
                    {selectedStall ? (
                        <div style={{ 
                            display: 'flex', 
                            flexDirection: 'column', 
                            height: '100%',
                            gap: '14px'
                        }}>
                            <Card 
                                title={`Stall ${selectedStall.id} Details${isMyStall ? ' (Your Stall)' : ''}`}
                                extra={
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedStall(null);
                                            setHighlightedFish(null);
                                        }}
                                        style={{
                                            padding: '5px 10px',
                                            fontSize: '0.72rem',
                                            fontWeight: '700',
                                            color: '#1e293b',
                                            background: '#f1f5f9',
                                            border: '1px solid #cbd5e1',
                                            borderRadius: '6px',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        ← Lowest Prices
                                    </button>
                                }
                                style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
                                contentStyle={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}
                            >
                                <div style={{ overflowY: 'auto', flex: 1, paddingRight: '6px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '16px' }}>
                                        <div style={{ 
                                            width: '48px', 
                                            height: '48px', 
                                            background: getStatusColor(selectedStall.status, false), 
                                            borderRadius: '10px',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            color: 'white',
                                            fontSize: '1.05rem',
                                            fontWeight: '800',
                                            flexShrink: 0
                                        }}>
                                            {selectedStall.id}
                                        </div>
                                        <div style={{ minWidth: 0 }}>
                                            <h2 style={{ margin: '0 0 4px 0', fontSize: '1.05rem', color: 'var(--primary-navy)' }}>
                                                {selectedStall.business_name}
                                            </h2>
                                            <span style={{ 
                                                fontSize: '0.65rem', 
                                                padding: '2px 8px', 
                                                borderRadius: '12px', 
                                                background: getStatusColor(selectedStall.status, false) + '15',
                                                color: getStatusColor(selectedStall.status, false),
                                                fontWeight: '700',
                                                textTransform: 'uppercase',
                                                border: `1px solid ${getStatusColor(selectedStall.status, false)}35`
                                            }}>
                                                ● {selectedStall.status === 'inactive' ? 'vacant' : selectedStall.status.replace('_', ' ')}
                                            </span>
                                        </div>
                                    </div>

                                    <div style={{ 
                                        display: 'grid', 
                                        gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', 
                                        gap: '12px', 
                                        marginBottom: '16px', 
                                        padding: '10px 12px',
                                        background: '#f8fafc',
                                        borderRadius: '8px',
                                        border: '1px solid #e2e8f0',
                                        fontSize: '0.8rem' 
                                    }}>
                                        <div>
                                            <label style={{ fontSize: '0.62rem', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase' }}>Vendor</label>
                                            <p style={{ margin: '2px 0 0 0', fontWeight: '600', color: '#0f172a' }}>{selectedStall.vendor_name || 'N/A'}</p>
                                        </div>
                                        <div>
                                            <label style={{ fontSize: '0.62rem', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase' }}>Contact</label>
                                            <p style={{ margin: '2px 0 0 0', fontWeight: '600', color: '#0f172a' }}>{selectedStall.contact_number}</p>
                                        </div>
                                    </div>

                                    <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                                            <h4 style={{ margin: 0, fontSize: '0.75rem', fontWeight: '700', color: '#475569', textTransform: 'uppercase' }}>
                                                Stall Fish Inventory ({selectedStall.inventory.length})
                                            </h4>
                                            {highlightedFish && (
                                                <span style={{ fontSize: '0.68rem', color: '#16a34a', fontWeight: '700' }}>
                                                    Selected: {highlightedFish}
                                                </span>
                                            )}
                                        </div>

                                        {selectedStall.inventory.length > 0 ? (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                                {[...selectedStall.inventory]
                                                    .sort((a, b) => {
                                                        if (a.fish_name === highlightedFish) return -1;
                                                        if (b.fish_name === highlightedFish) return 1;
                                                        return a.fish_name.localeCompare(b.fish_name);
                                                    })
                                                    .map((item, idx) => {
                                                        const isLowestInMarket =
                                                            item.price &&
                                                            lowestPriceLookup[item.fish_name] &&
                                                            Number(item.price) <= lowestPriceLookup[item.fish_name];
                                                        const isClickedFish = item.fish_name === highlightedFish;

                                                        return (
                                                            <div
                                                                key={idx}
                                                                style={{ 
                                                                    padding: '10px 12px', 
                                                                    borderRadius: '8px', 
                                                                    background: isClickedFish ? '#f0fdf4' : '#f8fafc',
                                                                    border: isClickedFish
                                                                        ? '1.5px solid #16a34a'
                                                                        : '1px solid #e2e8f0'
                                                                }}
                                                            >
                                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px', gap: '8px' }}>
                                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                                        <span style={{ fontWeight: '700', fontSize: '0.85rem', color: '#0f172a' }}>
                                                                            {item.fish_name}
                                                                        </span>
                                                                        {isLowestInMarket && (
                                                                            <span style={{
                                                                                fontSize: '0.62rem',
                                                                                fontWeight: '700',
                                                                                padding: '1px 6px',
                                                                                borderRadius: '4px',
                                                                                background: '#dcfce7',
                                                                                color: '#15803d',
                                                                                border: '1px solid #bbf7d0'
                                                                            }}>
                                                                                Lowest Price
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <span style={{ color: '#0f172a', fontWeight: '800', fontSize: '0.88rem' }}>
                                                                        {item.price ? `₱${Number(item.price).toFixed(2)}/kg` : 'Price TBD'}
                                                                    </span>
                                                                </div>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', color: '#64748b' }}>
                                                                    <span style={{ color: item.stock < 50 ? '#dc2626' : '#16a34a', fontWeight: '700' }}>
                                                                        {item.stock} {item.unit || 'kg'} available
                                                                    </span>
                                                                    <span>
                                                                        {item.category} • {item.origin || 'Local Catch'}
                                                                    </span>
                                                                </div>
                                                                {item.remarks && (
                                                                    <div style={{ 
                                                                        marginTop: '6px', 
                                                                        fontSize: '0.7rem', 
                                                                        color: '#64748b', 
                                                                        fontStyle: 'italic'
                                                                    }}>
                                                                        Note: {item.remarks}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                            </div>
                                        ) : (
                                            <div style={{ textAlign: 'center', padding: '24px', background: '#f8fafc', borderRadius: '8px', border: '1px dashed #cbd5e1' }}>
                                                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.75rem' }}>No active fish inventory logged for this stall.</p>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div style={{ display: 'flex', gap: '8px', marginTop: '14px', flexWrap: 'wrap', paddingTop: '10px', borderTop: '1px solid #e2e8f0' }}>
                                    {selectedStall.status === 'inactive' ? (
                                        <button 
                                            className="btn-claim" 
                                            style={{ flex: 1 }}
                                            onClick={() => navigate('/register', { state: { stall_number: selectedStall.id } })}
                                        >
                                            Apply for This Stall
                                        </button>
                                    ) : (
                                        <>
                                            <button 
                                                className="btn-claim" 
                                                style={{ flex: 1 }}
                                                onClick={() => navigate('/prices', { state: { retailer_stall: selectedStall.id, business_name: selectedStall.business_name } })}
                                            >
                                                Compare All Prices
                                            </button>
                                            {isMyStall && (
                                                <button 
                                                    className="btn-claim" 
                                                    style={{ flex: 1, backgroundColor: 'var(--primary-navy)' }}
                                                    onClick={() => navigate('/my-products')}
                                                >
                                                    Manage My Stall
                                                </button>
                                            )}
                                        </>
                                    )}
                                    {(role === 'admin' || role === 'staff') && selectedStall.status !== 'inactive' && (
                                        <>
                                            {selectedStall.retailer_id && (
                                                <button
                                                    type="button"
                                                    onClick={() => navigate('/my-stall', {
                                                        state: {
                                                            retailerId: selectedStall.retailer_id,
                                                            stallNumber: selectedStall.id
                                                        }
                                                    })}
                                                    style={{
                                                        flex: 1,
                                                        padding: '10px',
                                                        background: 'var(--primary-navy)',
                                                        color: 'white',
                                                        border: 'none',
                                                        borderRadius: 'var(--radius-sm)',
                                                        cursor: 'pointer',
                                                        fontWeight: '700',
                                                        fontSize: '0.78rem'
                                                    }}
                                                >
                                                    Manage Fish
                                                </button>
                                            )}
                                            <button 
                                                onClick={() => navigate('/retailers', { state: { editStall: selectedStall.retailer_id || selectedStall.raw_stall_number || selectedStall.id } })}
                                                style={{ 
                                                    flex: 1, 
                                                    padding: '10px', 
                                                    background: '#1e293b', 
                                                    color: 'white', 
                                                    border: 'none', 
                                                    borderRadius: 'var(--radius-sm)', 
                                                    cursor: 'pointer',
                                                    fontWeight: '700',
                                                    fontSize: '0.78rem'
                                                }}
                                            >
                                                Edit Retailer
                                            </button>
                                            {selectedStall.retailer_id && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setVacateReason('Lease Permit Expired');
                                                        setVacatingStall(selectedStall);
                                                    }}
                                                    style={{
                                                        flex: 1,
                                                        padding: '10px',
                                                        background: '#fef2f2',
                                                        color: '#b91c1c',
                                                        border: '1px solid #fca5a5',
                                                        borderRadius: 'var(--radius-sm)',
                                                        cursor: 'pointer',
                                                        fontWeight: '700',
                                                        fontSize: '0.78rem'
                                                    }}
                                                >
                                                    Make Vacant
                                                </button>
                                            )}
                                        </>
                                    )}
                                </div>
                            </Card>
                        </div>
                    ) : (
                        /* DEFAULT VIEW WHEN NO STALL IS SELECTED: LOWEST PRICE OF EVERY SPECIES DIRECTORY */
                        <Card
                            title="Lowest Price per Species Today"
                            extra={
                                <select
                                    value={priceSort}
                                    onChange={(e) => setPriceSort(e.target.value)}
                                    style={{
                                        padding: '4px 8px',
                                        fontSize: '0.72rem',
                                        borderRadius: '6px',
                                        border: '1px solid #cbd5e1',
                                        background: '#fff',
                                        color: '#1e293b',
                                        fontWeight: '600',
                                        cursor: 'pointer'
                                    }}
                                >
                                    <option value="name">Sort: A – Z</option>
                                    <option value="price_asc">Price: Low to High</option>
                                    <option value="price_desc">Price: High to Low</option>
                                </select>
                            }
                            style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', height: '100%' }}
                            contentStyle={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}
                        >
                            <div style={{
                                padding: '8px 12px',
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0',
                                borderRadius: '8px',
                                marginBottom: '12px',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '10px',
                                fontSize: '0.74rem',
                                color: '#475569'
                            }}>
                                <span>Click any fish below to view the stall selling the lowest price.</span>
                                <span style={{
                                    fontWeight: '700',
                                    color: '#0f172a',
                                    background: '#e2e8f0',
                                    padding: '2px 8px',
                                    borderRadius: '12px',
                                    whiteSpace: 'nowrap',
                                    fontSize: '0.68rem'
                                }}>
                                    {lowestPricesBySpecies.length} Species
                                </span>
                            </div>

                            <div style={{ overflowY: 'auto', flex: 1, paddingRight: '4px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                {lowestPricesBySpecies.length > 0 ? (
                                    lowestPricesBySpecies.map((entry) => (
                                        <div
                                            key={entry.fish_name}
                                            onClick={() => handleSelectSpeciesLowestStall(entry)}
                                            onMouseEnter={() => setHoveredStall(entry.bestStall)}
                                            onMouseLeave={() => setHoveredStall(null)}
                                            className="lowest-price-species-row"
                                        >
                                            <div style={{ minWidth: 0, flex: 1 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px', flexWrap: 'wrap' }}>
                                                    <span style={{ fontWeight: '700', fontSize: '0.88rem', color: '#0f172a' }}>
                                                        {entry.fish_name}
                                                    </span>
                                                    <span style={{
                                                        fontSize: '0.62rem',
                                                        fontWeight: '600',
                                                        padding: '1px 6px',
                                                        borderRadius: '4px',
                                                        background: entry.category === 'Freshwater' ? '#e0f2fe' : '#f1f5f9',
                                                        color: entry.category === 'Freshwater' ? '#0369a1' : '#475569'
                                                    }}>
                                                        {entry.category}
                                                    </span>
                                                </div>
                                                <div style={{ fontSize: '0.74rem', color: '#475569', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                    <span style={{
                                                        fontWeight: '700',
                                                        color: '#fff',
                                                        background: '#1e293b',
                                                        padding: '1px 6px',
                                                        borderRadius: '4px',
                                                        fontSize: '0.68rem'
                                                    }}>
                                                        Stall {entry.bestStall.id}
                                                    </span>
                                                    <span style={{ fontWeight: '600', color: '#1e293b' }}>
                                                        {entry.bestStall.business_name}
                                                    </span>
                                                    <span style={{ color: '#64748b' }}>
                                                        • {entry.bestStock} {entry.bestUnit} left
                                                    </span>
                                                </div>
                                            </div>

                                            <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                                <div style={{ fontSize: '0.95rem', fontWeight: '800', color: '#15803d' }}>
                                                    ₱{entry.lowestPrice.toFixed(2)}<span style={{ fontSize: '0.7rem', fontWeight: '600', color: '#64748b' }}>/kg</span>
                                                </div>
                                                <div style={{ fontSize: '0.66rem', color: '#64748b', marginTop: '2px' }}>
                                                    {entry.sellerCount > 1 && entry.highestPrice > entry.lowestPrice
                                                        ? `up to ₱${entry.highestPrice.toFixed(0)} (${entry.sellerCount} stalls)`
                                                        : 'View stall →'}
                                                </div>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <div style={{ textAlign: 'center', padding: '32px 16px', color: '#64748b', fontSize: '0.8rem' }}>
                                        No matching fish species found for the current search filter.
                                    </div>
                                )}
                            </div>

                            {/* COMPACT FOOTER SUMMARY */}
                            <div style={{
                                marginTop: '12px',
                                paddingTop: '10px',
                                borderTop: '1px solid #e2e8f0',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                fontSize: '0.73rem',
                                color: '#475569'
                            }}>
                                <span>Active Stalls: <strong style={{ color: '#0f172a' }}>{quickStats.activeCount}/{quickStats.totalStalls}</strong></span>
                                <span>Top Volume: <strong style={{ color: '#0f172a' }}>{quickStats.leadProduct}</strong></span>
                            </div>
                        </Card>
                    )}
                </div>
            </div>

            {vacatingStall && (
                <div
                    onClick={() => !vacateBusy && setVacatingStall(null)}
                    style={{
                        position: 'fixed',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        background: 'rgba(15, 23, 42, 0.58)',
                        backdropFilter: 'blur(3px)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '16px',
                        boxSizing: 'border-box',
                        zIndex: 1200
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            background: '#ffffff',
                            border: '1px solid #e2e8f0',
                            borderTop: '4px solid #dc2626',
                            borderRadius: '10px',
                            width: '100%',
                            maxWidth: '440px',
                            padding: '22px',
                            boxShadow: '0 20px 35px rgba(15, 23, 42, 0.2)'
                        }}
                    >
                        <h3 style={{ margin: '0 0 6px', color: '#0f172a', fontSize: '1.05rem', fontWeight: '800' }}>
                            Make Stall {vacatingStall.id} Vacant?
                        </h3>
                        <p style={{ margin: '0 0 14px', color: '#475569', fontSize: '0.82rem', lineHeight: '1.5' }}>
                            This will record <strong>{vacatingStall.business_name}</strong> ({vacatingStall.vendor_name}) in Stall Ownership History, clear active stall inventory, and open <strong>Stall {vacatingStall.id}</strong> as <strong>Vacant</strong> on the Floor Plan Map, Port Directory, and Retailer Registration page.
                        </p>
                        <div style={{ marginBottom: '16px' }}>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: '#475569', marginBottom: '5px' }}>
                                Reason for Vacating Stall
                            </label>
                            <select
                                value={vacateReason}
                                onChange={(e) => setVacateReason(e.target.value)}
                                style={{
                                    width: '100%',
                                    padding: '9px 10px',
                                    borderRadius: '6px',
                                    border: '1px solid #cbd5e1',
                                    fontSize: '0.82rem',
                                    color: '#0f172a',
                                    background: '#ffffff'
                                }}
                            >
                                <option value="Lease Permit Expired">Lease Permit Expired</option>
                                <option value="Voluntary Stall Surrender">Voluntary Stall Surrender</option>
                                <option value="Non-Renewal of Contract">Non-Renewal of Contract</option>
                                <option value="Transferred / Reassigned by Port Admin">Transferred / Reassigned by Port Admin</option>
                                <option value="Account Closed / Inactive">Account Closed / Inactive</option>
                            </select>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                            <button
                                type="button"
                                disabled={vacateBusy}
                                onClick={() => setVacatingStall(null)}
                                style={{
                                    padding: '8px 16px',
                                    background: '#f8fafc',
                                    border: '1px solid #cbd5e1',
                                    color: '#334155',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    fontWeight: '700',
                                    fontSize: '0.8rem'
                                }}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={vacateBusy}
                                onClick={handleConfirmVacate}
                                style={{
                                    padding: '8px 16px',
                                    background: '#dc2626',
                                    border: 'none',
                                    color: '#ffffff',
                                    borderRadius: '6px',
                                    cursor: vacateBusy ? 'wait' : 'pointer',
                                    fontWeight: '700',
                                    fontSize: '0.8rem'
                                }}
                            >
                                {vacateBusy ? 'Vacating...' : `Confirm — Make ${vacatingStall.id} Vacant`}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <style>
                {`
                .map-page-container {
                    display: flex;
                    flex-direction: column;
                    padding-bottom: 20px;
                }

                .map-search-section {
                    background: var(--bg-card);
                    padding: 14px 20px;
                    border-radius: var(--radius-lg);
                    margin-bottom: 18px;
                    box-shadow: var(--shadow-command);
                    border: 1px solid var(--border-industrial);
                    display: grid;
                    grid-template-columns: 1.4fr 0.9fr 0.9fr 1fr auto;
                    gap: 14px;
                    align-items: end;
                }

                .market-main-layout {
                    display: grid;
                    grid-template-columns: minmax(0, 1fr) 410px;
                    gap: 20px;
                    align-items: stretch;
                }

                .map-view-card {
                    background: var(--bg-card);
                    border-radius: var(--radius-lg);
                    border: 1px solid var(--border-industrial);
                    box-shadow: var(--shadow-command);
                    display: flex;
                    flex-direction: column;
                    overflow: hidden;
                    position: relative;
                    height: 650px;
                }

                .info-panel-container {
                    display: flex;
                    flex-direction: column;
                    height: 650px;
                    overflow: hidden;
                }

                .lowest-price-species-row {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: 12px;
                    padding: 10px 12px;
                    border-radius: 8px;
                    background: #ffffff;
                    border: 1px solid #e2e8f0;
                    cursor: pointer;
                    transition: all 0.15s ease;
                }

                .lowest-price-species-row:hover {
                    background: #f0fdf4;
                    border-color: #86efac;
                    transform: translateY(-1px);
                }

                .map-card-header {
                    padding: 14px 18px;
                    border-bottom: 1px solid var(--border-industrial);
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: 12px;
                    flex-wrap: wrap;
                    background: #f8fafc;
                }

                .map-subtitle {
                    font-size: 0.72rem;
                    color: var(--text-muted);
                    display: block;
                    margin-top: 2px;
                }

                .map-legend {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 6px;
                    font-size: 0.68rem;
                    font-weight: 700;
                }

                .legend-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    padding: 5px 10px;
                    border-radius: 6px;
                    border: 1px solid #cbd5e1;
                    background: white;
                    font-size: 0.68rem;
                    font-weight: 700;
                    color: var(--primary-navy);
                    cursor: pointer;
                    transition: all 0.2s ease;
                }

                .legend-pill:hover {
                    border-color: var(--accent-cyan);
                    background: #f0f9ff;
                }

                .legend-pill.active {
                    background: var(--primary-navy);
                    color: white;
                    border-color: var(--primary-navy);
                }

                .map-canvas-container {
                    flex: 1;
                    position: relative;
                    background: #f1f5f9;
                    overflow: hidden;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }

                .zoom-controls {
                    position: absolute;
                    right: 16px;
                    bottom: 16px;
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                    z-index: 20;
                }

                .zoom-controls button {
                    width: 38px;
                    height: 38px;
                    border-radius: 8px;
                    background: white;
                    border: 1px solid #cbd5e1;
                    box-shadow: 0 2px 5px rgba(0,0,0,0.06);
                    cursor: pointer;
                    font-weight: 800;
                    font-size: 0.75rem;
                    color: var(--primary-navy);
                    transition: all 0.2s;
                }

                .zoom-controls button:hover {
                    background: #f8fafc;
                }

                .map-scroll-wrapper {
                    width: 100%;
                    height: 100%;
                    overflow: auto;
                    padding: 16px;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    box-sizing: border-box;
                }

                .map-svg-container {
                    transition: transform 0.25s ease;
                    width: 100%;
                    max-width: 960px;
                    position: relative;
                    margin: 0 auto;
                }

                .map-svg-element {
                    width: 100%;
                    height: auto;
                    aspect-ratio: 1000 / 580;
                    display: block;
                    box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.12);
                    border-radius: 8px;
                    background: white;
                }

                .clear-filters-btn {
                    padding: 10px 16px;
                    font-size: 0.75rem;
                }

                .map-pulse {
                    animation: pulse-border 2s infinite;
                }

                @keyframes pulse-border {
                    0% { stroke: var(--accent-cyan); stroke-width: 3; filter: brightness(1.15); }
                    50% { stroke: white; stroke-width: 1; filter: brightness(1); }
                    100% { stroke: var(--accent-cyan); stroke-width: 3; filter: brightness(1.15); }
                }

                /* RESPONSIVE BREAKPOINTS */
                @media (max-width: 1200px) {
                    .market-main-layout {
                        grid-template-columns: 1fr;
                        height: auto;
                    }
                    .map-view-card {
                        height: auto;
                        min-height: 480px;
                    }
                    .info-panel-container {
                        height: 520px;
                    }
                }

                @media (max-width: 1024px) {
                    .map-search-section {
                        grid-template-columns: 1fr 1fr;
                    }
                }

                @media (max-width: 768px) {
                    .map-card-header {
                        flex-direction: column;
                        align-items: flex-start;
                        gap: 10px;
                    }
                }

                @media (max-width: 640px) {
                    .map-search-section {
                        grid-template-columns: 1fr;
                    }
                    .map-scroll-wrapper {
                        padding: 10px;
                        justify-content: flex-start;
                        align-items: flex-start;
                        -webkit-overflow-scrolling: touch;
                    }
                    .map-svg-container {
                        min-width: 680px;
                    }
                    .map-view-card {
                        min-height: 360px;
                    }
                    .info-panel-container {
                        height: auto;
                        max-height: 540px;
                    }
                }
                `}
            </style>
        </div>
    );
};

export default MarketMap;
