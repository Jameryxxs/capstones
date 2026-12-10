import React, { useState, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Card from '../components/Card';
import api, { getWsUrl } from '../api';
import Table from '../components/Table';
import LoadingSpinner from '../components/LoadingSpinner';

const Prices = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const [prices, setPrices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

    // View mode: 'stalls' (Detailed Stall-by-Stall Offers) | 'summary' (Species Price Summary)
    const [viewMode, setViewMode] = useState('stalls');

    // Filter & sort states
    const [selectedDate, setSelectedDate] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('all');       // 'all' | 'freshwater' | 'saltwater'
    const [availabilityFilter, setAvailabilityFilter] = useState('all'); // 'all' | 'available'
    const [sortOrder, setSortOrder] = useState('price_asc');            // 'price_asc' | 'price_desc' | 'species_asc'
    const [retailerFilter, setRetailerFilter] = useState(location.state?.retailer_stall || '');
    const [retailerLabel, setRetailerLabel] = useState(location.state?.business_name || location.state?.retailer_stall || '');
    const [fishes, setFishes] = useState([]);
    const [minPrice, setMinPrice] = useState('');
    const [maxPrice, setMaxPrice] = useState('');
    const [newPriceIds, setNewPriceIds] = useState([]);
    const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
    const [mobileVisibleCount, setMobileVisibleCount] = useState(25);

    const fetchPrices = () => {
        setLoading(true);
        const params = new URLSearchParams();
        if (selectedDate) params.append('date', selectedDate);
        if (searchQuery) params.append('search', searchQuery);
        if (retailerFilter) params.append('retailer', retailerFilter);
        if (minPrice) params.append('min_price', minPrice);
        if (maxPrice) params.append('max_price', maxPrice);

        api.get(`fish-prices/?${params.toString()}`)
            .then(res => {
                setPrices(res.data);
                setLoading(false);
            })
            .catch(err => {
                console.error(err);
                setLoading(false);
            });
    };

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        window.addEventListener('resize', handleResize);

        api.get('fish/')
            .then(res => setFishes(res.data))
            .catch(err => console.error("Failed to fetch fishes", err));

        // WebSocket for Real-time Price Updates with auto-reconnect
        let socket = null;
        let reconnectTimeout = null;
        let isUnmounted = false;

        const connectWebSocket = () => {
            if (isUnmounted) return;
            socket = new WebSocket(getWsUrl());

            socket.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    if (data.type === 'PRICE_UPDATE') {
                        setLoading(true);
                        const params = new URLSearchParams();
                        if (selectedDate) params.append('date', selectedDate);
                        if (searchQuery) params.append('search', searchQuery);
                        if (retailerFilter) params.append('retailer', retailerFilter);
                        if (minPrice) params.append('min_price', minPrice);
                        if (maxPrice) params.append('max_price', maxPrice);

                        api.get(`fish-prices/?${params.toString()}`)
                            .then(res => {
                                setPrices(res.data);
                                setLoading(false);

                                if (res.data.length > 0) {
                                    const newId = Math.max(...res.data.map(p => p.id));
                                    setNewPriceIds(prev => [...prev, newId]);
                                    setTimeout(() => {
                                        setNewPriceIds(prev => prev.filter(id => id !== newId));
                                    }, 10000);
                                }
                            });
                    }
                } catch (err) {
                    console.error("WebSocket message error:", err);
                }
            };

            socket.onclose = () => {
                if (!isUnmounted) {
                    reconnectTimeout = setTimeout(connectWebSocket, 3000);
                }
            };

            socket.onerror = () => {
                if (socket && socket.readyState === 1) socket.close();
            };
        };

        connectWebSocket();

        return () => {
            isUnmounted = true;
            window.removeEventListener('resize', handleResize);
            if (reconnectTimeout) clearTimeout(reconnectTimeout);
            if (socket && (socket.readyState === 0 || socket.readyState === 1)) socket.close();
        };
    }, [selectedDate, searchQuery, minPrice, maxPrice, retailerFilter]);

    useEffect(() => {
        const delayDebounceFn = setTimeout(() => {
            fetchPrices();
        }, 250);

        return () => clearTimeout(delayDebounceFn);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchQuery, selectedDate, minPrice, maxPrice, retailerFilter]);

    // Apply client-side category, availability, and sorting filters
    const processedPrices = useMemo(() => {
        if (!prices || prices.length === 0) return [];

        let list = prices.filter(p => {
            if (categoryFilter !== 'all' && p.fish_category !== categoryFilter) return false;
            if (availabilityFilter === 'available' && Number(p.quantity_available || 0) <= 0) return false;
            return true;
        });

        list = [...list].sort((a, b) => {
            const pa = parseFloat(a.price_per_kilo || 0);
            const pb = parseFloat(b.price_per_kilo || 0);
            if (sortOrder === 'price_asc') return pa - pb;
            if (sortOrder === 'price_desc') return pb - pa;
            return (a.fish_name || '').localeCompare(b.fish_name || '');
        });

        return list;
    }, [prices, categoryFilter, availabilityFilter, sortOrder]);

    // Determine lowest price per species (among in-stock offers) so we can badge "🏆 BEST PRICE"
    const lowestPriceBySpecies = useMemo(() => {
        const map = {};
        processedPrices.forEach(p => {
            const qty = Number(p.quantity_available || 0);
            const val = parseFloat(p.price_per_kilo || 0);
            if (qty > 0 && val > 0) {
                if (map[p.fish_name] === undefined || val < map[p.fish_name]) {
                    map[p.fish_name] = val;
                }
            }
        });
        return map;
    }, [processedPrices]);

    // Build Species Summary rows for the "Species Price Summary" mode
    const speciesSummaryList = useMemo(() => {
        const groups = {};
        processedPrices.forEach(p => {
            const name = p.fish_name;
            if (!groups[name]) {
                groups[name] = {
                    fish_name: name,
                    fish_category: p.fish_category,
                    market_date: p.market_date,
                    prices: [],
                    bestOffer: null,
                    totalStalls: 0,
                    inStockStalls: 0
                };
            }
            const g = groups[name];
            const val = parseFloat(p.price_per_kilo || 0);
            const qty = Number(p.quantity_available || 0);
            g.prices.push(val);
            g.totalStalls += 1;
            if (qty > 0) {
                g.inStockStalls += 1;
                if (!g.bestOffer || val < parseFloat(g.bestOffer.price_per_kilo)) {
                    g.bestOffer = p;
                }
            }
        });

        return Object.values(groups)
            .map(g => {
                const avg = g.prices.reduce((a, b) => a + b, 0) / g.prices.length;
                const minP = Math.min(...g.prices);
                const maxP = Math.max(...g.prices);
                return {
                    ...g,
                    avg_price: avg,
                    min_price: minP,
                    max_price: maxP
                };
            })
            .sort((a, b) => {
                if (sortOrder === 'price_asc') return a.avg_price - b.avg_price;
                if (sortOrder === 'price_desc') return b.avg_price - a.avg_price;
                return a.fish_name.localeCompare(b.fish_name);
            });
    }, [processedPrices, sortOrder]);

    // 4-Card Market Price Intelligence Metrics
    const priceIntel = useMemo(() => {
        if (!processedPrices || processedPrices.length === 0) return null;

        const activeDate = processedPrices[0]?.market_date || selectedDate || 'Latest';
        const activeStallCount = new Set(
            processedPrices.filter(p => Number(p.quantity_available || 0) > 0).map(p => p.retailer)
        ).size;

        const inStockOffers = processedPrices.filter(p => Number(p.quantity_available || 0) > 0);
        const bestOverallOffer = (inStockOffers.length > 0 ? inStockOffers : processedPrices).reduce(
            (min, curr) => (parseFloat(curr.price_per_kilo) < parseFloat(min.price_per_kilo) ? curr : min),
            (inStockOffers.length > 0 ? inStockOffers : processedPrices)[0]
        );

        const avgAll =
            processedPrices.reduce((acc, p) => acc + parseFloat(p.price_per_kilo || 0), 0) /
            processedPrices.length;

        const bestValueSpecies =
            speciesSummaryList.length > 0
                ? [...speciesSummaryList].sort((a, b) => a.avg_price - b.avg_price)[0]
                : null;

        return {
            activeDate,
            totalOffers: processedPrices.length,
            activeStallCount,
            avgAll: avgAll.toFixed(2),
            bestOverallOffer,
            bestValueSpecies
        };
    }, [processedPrices, speciesSummaryList, selectedDate]);

    useEffect(() => {
        setMobileVisibleCount(25);
    }, [viewMode, searchQuery, selectedDate, categoryFilter, availabilityFilter, sortOrder, minPrice, maxPrice, retailerFilter]);

    const activeExtraFilterCount = (selectedDate ? 1 : 0) + (minPrice ? 1 : 0) + (maxPrice ? 1 : 0);
    const hasAnyActiveFilter = Boolean(
        searchQuery || selectedDate || minPrice || maxPrice || retailerFilter ||
        categoryFilter !== 'all' || availabilityFilter !== 'all' || sortOrder !== 'price_asc'
    );

    const handleResetFilters = () => {
        setSearchQuery('');
        setSelectedDate('');
        setCategoryFilter('all');
        setAvailabilityFilter('all');
        setSortOrder('price_asc');
        setMinPrice('');
        setMaxPrice('');
        setRetailerFilter('');
        setRetailerLabel('');
        setShowAdvancedFilters(false);
    };

    const stallColumns = [
        {
            header: 'Fish Species',
            accessor: 'fish_name',
            render: (row) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>{row.fish_name}</span>
                    {newPriceIds.includes(row.id) && (
                        <span style={{ fontSize: '0.6rem', background: 'var(--accent-cyan)', color: '#fff', padding: '2px 6px', borderRadius: '4px', fontWeight: '800' }}>
                            NEW UPDATE
                        </span>
                    )}
                </div>
            )
        },
        {
            header: 'Category',
            accessor: 'fish_category',
            render: (row) => (
                <span style={{
                    padding: '4px 10px',
                    borderRadius: '20px',
                    fontSize: '0.65rem',
                    fontWeight: '800',
                    background: row.fish_category === 'freshwater' ? 'rgba(14, 165, 233, 0.08)' : 'rgba(16, 185, 129, 0.08)',
                    color: row.fish_category === 'freshwater' ? 'var(--accent-cyan)' : 'var(--success-green)',
                    border: `1px solid ${row.fish_category === 'freshwater' ? 'rgba(14, 165, 233, 0.25)' : 'rgba(16, 185, 129, 0.25)'}`,
                    textTransform: 'uppercase'
                }}>
                    {row.fish_category}
                </span>
            )
        },
        {
            header: 'Retailer & Stall #',
            accessor: 'retailer_business_name',
            render: (row) => (
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        {row.retailer_stall_number && (
                            <span style={{
                                padding: '2px 7px',
                                background: 'var(--primary-navy)',
                                color: '#fff',
                                borderRadius: '4px',
                                fontSize: '0.65rem',
                                fontWeight: '800'
                            }}>
                                {row.retailer_stall_number}
                            </span>
                        )}
                        <span style={{ fontWeight: '700', color: 'var(--text-main)' }}>
                            {row.retailer_business_name}
                        </span>
                    </div>
                </div>
            )
        },
        {
            header: 'Retail Price (₱/kg)',
            accessor: 'price_per_kilo',
            render: (row) => {
                const priceVal = parseFloat(row.price_per_kilo || 0);
                const isBestPrice =
                    Number(row.quantity_available || 0) > 0 &&
                    lowestPriceBySpecies[row.fish_name] !== undefined &&
                    Math.abs(priceVal - lowestPriceBySpecies[row.fish_name]) < 0.005;

                return (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{
                            fontWeight: '900',
                            fontSize: '0.98rem',
                            color: isBestPrice ? 'var(--success-green)' : 'var(--accent-cyan)'
                        }}>
                            ₱{priceVal.toFixed(2)}
                        </span>
                        {isBestPrice && (
                            <span style={{
                                padding: '2px 7px',
                                borderRadius: '10px',
                                fontSize: '0.6rem',
                                fontWeight: '800',
                                background: 'rgba(16, 185, 129, 0.14)',
                                color: 'var(--success-green)',
                                border: '1px solid var(--success-green)'
                            }}>
                                BEST PRICE
                            </span>
                        )}
                    </div>
                );
            }
        },
        {
            header: 'Stall Availability',
            accessor: 'quantity_available',
            render: (row) => {
                const qty = Number(row.quantity_available || 0);
                const statusLabel = qty <= 0 ? 'OUT OF STOCK' : qty < 50 ? 'LOW STOCK' : 'AVAILABLE';
                const statusColor = qty <= 0 ? 'var(--fail-red)' : qty < 50 ? 'var(--safety-orange)' : 'var(--success-green)';
                const statusBg = qty <= 0 ? 'rgba(239, 68, 68, 0.1)' : qty < 50 ? 'rgba(245, 158, 11, 0.1)' : 'rgba(16, 185, 129, 0.1)';
                return (
                    <span style={{
                        padding: '4px 10px',
                        borderRadius: '14px',
                        fontSize: '0.68rem',
                        fontWeight: '800',
                        background: statusBg,
                        color: statusColor,
                        border: `1px solid ${statusColor}`
                    }}>
                        {statusLabel}
                    </span>
                );
            }
        },
        { header: 'Origin Ground', accessor: 'origin', render: (row) => row.origin || 'Local Catch' },
        { header: 'Date', accessor: 'market_date' },
        {
            header: 'Stall Map',
            accessor: 'id',
            render: (row) => (
                <button
                    type="button"
                    onClick={() =>
                        navigate('/market-map', {
                            state: {
                                highlightStall: row.retailer_stall_number || row.retailer_business_name,
                                businessName: row.retailer_business_name,
                                retailerId: row.retailer
                            }
                        })
                    }
                    style={{
                        padding: '5px 10px',
                        fontSize: '0.7rem',
                        fontWeight: '800',
                        borderRadius: '6px',
                        border: '1px solid var(--accent-cyan)',
                        background: 'rgba(14, 165, 233, 0.08)',
                        color: 'var(--accent-cyan)',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                    }}
                >
                    Locate Stall
                </button>
            )
        }
    ];

    const summaryColumns = [
        {
            header: 'Fish Species',
            accessor: 'fish_name',
            render: (row) => (
                <span style={{ fontWeight: '800', color: 'var(--primary-navy)', fontSize: '0.92rem' }}>
                    {row.fish_name}
                </span>
            )
        },
        {
            header: 'Category',
            accessor: 'fish_category',
            render: (row) => (
                <span style={{
                    padding: '4px 10px',
                    borderRadius: '20px',
                    fontSize: '0.65rem',
                    fontWeight: '800',
                    background: row.fish_category === 'freshwater' ? 'rgba(14, 165, 233, 0.08)' : 'rgba(16, 185, 129, 0.08)',
                    color: row.fish_category === 'freshwater' ? 'var(--accent-cyan)' : 'var(--success-green)',
                    border: `1px solid ${row.fish_category === 'freshwater' ? 'rgba(14, 165, 233, 0.25)' : 'rgba(16, 185, 129, 0.25)'}`,
                    textTransform: 'uppercase'
                }}>
                    {row.fish_category}
                </span>
            )
        },
        {
            header: 'Avg Market Price',
            accessor: 'avg_price',
            render: (row) => (
                <span style={{ fontWeight: '900', color: 'var(--accent-cyan)', fontSize: '0.95rem' }}>
                    ₱{row.avg_price.toFixed(2)} / kg
                </span>
            )
        },
        {
            header: 'Price Range (Min – Max)',
            accessor: 'min_price',
            render: (row) => (
                <span style={{ fontWeight: '700', color: 'var(--text-main)', fontSize: '0.84rem' }}>
                    ₱{row.min_price.toFixed(2)} – ₱{row.max_price.toFixed(2)}
                </span>
            )
        },
        {
            header: 'Best Deal Stall (Lowest Price)',
            accessor: 'bestOffer',
            render: (row) =>
                row.bestOffer ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span style={{
                            padding: '2px 7px',
                            borderRadius: '10px',
                            fontSize: '0.65rem',
                            fontWeight: '800',
                            background: 'rgba(16, 185, 129, 0.14)',
                            color: 'var(--success-green)',
                            border: '1px solid var(--success-green)'
                        }}>
                            ₱{parseFloat(row.bestOffer.price_per_kilo).toFixed(2)}/kg
                        </span>
                        <span style={{ fontWeight: '700', fontSize: '0.8rem', color: 'var(--primary-navy)' }}>
                            {row.bestOffer.retailer_business_name}
                            {row.bestOffer.retailer_stall_number ? ` (${row.bestOffer.retailer_stall_number})` : ''}
                        </span>
                    </div>
                ) : (
                    <span style={{ color: 'var(--fail-red)', fontSize: '0.78rem', fontWeight: '700' }}>Sold Out Today</span>
                )
        },
        {
            header: 'Stalls Carrying',
            accessor: 'inStockStalls',
            render: (row) => (
                <span style={{ fontWeight: '700', fontSize: '0.82rem', color: row.inStockStalls > 0 ? 'var(--success-green)' : 'var(--fail-red)' }}>
                    {row.inStockStalls} / {row.totalStalls} Stalls In Stock
                </span>
            )
        },
        {
            header: 'Actions',
            accessor: 'fish_name',
            render: (row) => (
                <button
                    type="button"
                    onClick={() => {
                        setSearchQuery(row.fish_name);
                        setViewMode('stalls');
                    }}
                    style={{
                        padding: '5px 10px',
                        fontSize: '0.7rem',
                        fontWeight: '800',
                        borderRadius: '6px',
                        border: 'none',
                        background: 'var(--primary-navy)',
                        color: '#fff',
                        cursor: 'pointer'
                    }}
                >
                    Compare {row.totalStalls} Stalls
                </button>
            )
        }
    ];

    return (
        <div className="page-fade-in">
            {/* =====================================================================
                HEADER & VIEW MODE SWITCHER
            ===================================================================== */}
            <div style={{
                marginBottom: isMobile ? '14px' : '22px',
                display: 'flex',
                flexDirection: isMobile ? 'column' : 'row',
                justifyContent: 'space-between',
                alignItems: isMobile ? 'stretch' : 'center',
                flexWrap: 'wrap',
                gap: isMobile ? '10px' : '15px'
            }}>
                <div>
                    <h1 style={{ margin: 0, color: 'var(--primary-navy)', fontSize: isMobile ? '1.35rem' : '2rem' }}>
                        Market Price List
                    </h1>
                    <p style={{ color: 'var(--text-muted)', margin: '4px 0 0', fontSize: isMobile ? '0.76rem' : '0.82rem', lineHeight: 1.35 }}>
                        Daily retail fish prices, stall availability, and price comparison at Lucena Fish Port Complex
                    </p>
                </div>

                <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', alignItems: isMobile ? 'stretch' : 'center', gap: '8px', width: isMobile ? '100%' : 'auto' }}>
                    {retailerFilter && (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '7px 12px', background: 'rgba(14, 165, 233, 0.1)', border: '1px solid var(--accent-cyan)', borderRadius: '10px', fontSize: '0.76rem', fontWeight: '800' }}>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Stall: {retailerLabel}</span>
                            <button
                                type="button"
                                onClick={() => { setRetailerFilter(''); setRetailerLabel(''); }}
                                style={{ background: 'transparent', border: 'none', color: 'var(--fail-red)', fontWeight: '900', cursor: 'pointer', flexShrink: 0 }}
                            >
                                Clear
                            </button>
                        </div>
                    )}

                    <div style={{ display: 'flex', width: isMobile ? '100%' : 'auto', background: 'var(--secondary-blue)', padding: '4px', borderRadius: '8px', border: '1px solid var(--border-industrial)', boxSizing: 'border-box' }}>
                        <button
                            type="button"
                            onClick={() => setViewMode('stalls')}
                            style={{
                                flex: isMobile ? 1 : '0 0 auto',
                                padding: isMobile ? '9px 8px' : '7px 14px',
                                fontSize: isMobile ? '0.72rem' : '0.73rem',
                                fontWeight: '800',
                                borderRadius: '6px',
                                border: 'none',
                                cursor: 'pointer',
                                background: viewMode === 'stalls' ? 'var(--primary-navy)' : 'transparent',
                                color: viewMode === 'stalls' ? '#fff' : 'var(--text-muted)',
                                whiteSpace: 'nowrap'
                            }}
                        >
                            All Stalls ({processedPrices.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('summary')}
                            style={{
                                flex: isMobile ? 1 : '0 0 auto',
                                padding: isMobile ? '9px 8px' : '7px 14px',
                                fontSize: isMobile ? '0.72rem' : '0.73rem',
                                fontWeight: '800',
                                borderRadius: '6px',
                                border: 'none',
                                cursor: 'pointer',
                                background: viewMode === 'summary' ? 'var(--primary-navy)' : 'transparent',
                                color: viewMode === 'summary' ? '#fff' : 'var(--text-muted)',
                                whiteSpace: 'nowrap'
                            }}
                        >
                            Species ({speciesSummaryList.length})
                        </button>
                    </div>
                </div>
            </div>

            {/* =====================================================================
                TIER 1: 4-CARD MARKET PRICE INTELLIGENCE STRIP
            ===================================================================== */}
            {priceIntel && (
                <div className="mobile-kpi-grid" style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: isMobile ? '8px' : '16px',
                    marginBottom: isMobile ? '14px' : '22px'
                }}>
                    <Card interactive style={{ borderTop: '4px solid var(--primary-navy)', padding: isMobile ? '11px' : undefined }}>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: isMobile ? '0.6rem' : '0.68rem', fontWeight: '800', letterSpacing: isMobile ? '0.4px' : '1px' }}>
                            {isMobile ? 'MARKET DATE' : 'ACTIVE MARKET DATE & OFFERS'}
                        </p>
                        <h2 style={{ margin: isMobile ? '4px 0' : '8px 0', fontSize: isMobile ? '1.02rem' : '1.55rem', color: 'var(--primary-navy)', lineHeight: 1.2 }}>
                            {priceIntel.activeDate}
                        </h2>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: isMobile ? '0.66rem' : '0.73rem', fontWeight: '700', lineHeight: 1.3 }}>
                            {priceIntel.totalOffers} Offers • Avg ₱{priceIntel.avgAll}/kg
                        </p>
                    </Card>

                    <Card interactive style={{ borderTop: '4px solid var(--success-green)', padding: isMobile ? '11px' : undefined }}>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: isMobile ? '0.6rem' : '0.68rem', fontWeight: '800', letterSpacing: isMobile ? '0.4px' : '1px' }}>
                            {searchQuery ? `LOWEST (${searchQuery.toUpperCase()})` : 'LOWEST OFFER TODAY'}
                        </p>
                        <h2 style={{ margin: isMobile ? '4px 0' : '8px 0', fontSize: isMobile ? '1.08rem' : '1.65rem', color: 'var(--success-green)', lineHeight: 1.2 }}>
                            ₱{parseFloat(priceIntel.bestOverallOffer.price_per_kilo).toFixed(2)}<span style={{ fontSize: isMobile ? '0.68rem' : '0.9rem' }}>/kg</span>
                        </h2>
                        <p style={{ margin: 0, color: 'var(--text-main)', fontSize: isMobile ? '0.66rem' : '0.74rem', fontWeight: '800', lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                            {priceIntel.bestOverallOffer.fish_name} @ {priceIntel.bestOverallOffer.retailer_stall_number || priceIntel.bestOverallOffer.retailer_business_name}
                        </p>
                    </Card>

                    <Card interactive style={{ borderTop: '4px solid var(--accent-cyan)', padding: isMobile ? '11px' : undefined }}>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: isMobile ? '0.6rem' : '0.68rem', fontWeight: '800', letterSpacing: isMobile ? '0.4px' : '1px' }}>
                            {isMobile ? 'BEST VALUE SPECIES' : 'BEST VALUE SPECIES (AVG PRICE)'}
                        </p>
                        <h2 style={{ margin: isMobile ? '4px 0' : '8px 0', fontSize: isMobile ? '1.02rem' : '1.55rem', color: 'var(--accent-cyan)', lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {priceIntel.bestValueSpecies ? priceIntel.bestValueSpecies.fish_name : '—'}
                        </h2>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: isMobile ? '0.66rem' : '0.74rem', fontWeight: '700', lineHeight: 1.3 }}>
                            {priceIntel.bestValueSpecies
                                ? `Avg ₱${priceIntel.bestValueSpecies.avg_price.toFixed(2)}/kg (${priceIntel.bestValueSpecies.inStockStalls} Stalls)`
                                : 'Filtered Market View'}
                        </p>
                    </Card>

                    <Card interactive style={{ borderTop: '4px solid var(--safety-orange)', padding: isMobile ? '11px' : undefined }}>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: isMobile ? '0.6rem' : '0.68rem', fontWeight: '800', letterSpacing: isMobile ? '0.4px' : '1px' }}>
                            {isMobile ? 'STALLS IN STOCK' : 'ACTIVE STALLS WITH STOCK'}
                        </p>
                        <h2 style={{ margin: isMobile ? '4px 0' : '8px 0', fontSize: isMobile ? '1.08rem' : '1.65rem', color: 'var(--primary-navy)', lineHeight: 1.2 }}>
                            {priceIntel.activeStallCount} <span style={{ fontSize: isMobile ? '0.68rem' : '0.85rem', color: 'var(--text-muted)' }}>STALLS</span>
                        </h2>
                        <p style={{ margin: 0, color: 'var(--success-green)', fontSize: isMobile ? '0.66rem' : '0.73rem', fontWeight: '800', lineHeight: 1.3 }}>
                            Reporting Stock Today
                        </p>
                    </Card>
                </div>
            )}

            {/* =====================================================================
                TIER 2: SMART FILTER & SORT BAR
            ===================================================================== */}
            <Card style={{ padding: isMobile ? '12px' : '22px', marginBottom: isMobile ? '14px' : '20px' }}>
                {/* Quick Category & Availability Pills */}
                <div style={{
                    display: 'flex',
                    flexDirection: isMobile ? 'column' : 'row',
                    justifyContent: 'space-between',
                    alignItems: isMobile ? 'stretch' : 'center',
                    flexWrap: 'wrap',
                    gap: isMobile ? '10px' : '12px',
                    marginBottom: isMobile ? '12px' : '16px',
                    paddingBottom: isMobile ? '10px' : '14px',
                    borderBottom: '1px solid var(--border-industrial)'
                }}>
                    <div className="mobile-scroll-tabs" style={{ alignItems: 'center' }}>
                        {!isMobile && (
                            <span style={{ fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', marginRight: '4px' }}>CATEGORY:</span>
                        )}
                        {[
                            { id: 'all', label: isMobile ? 'All Fish' : 'All Categories' },
                            { id: 'saltwater', label: 'Saltwater' },
                            { id: 'freshwater', label: 'Freshwater' }
                        ].map(cat => (
                            <button
                                key={cat.id}
                                type="button"
                                onClick={() => setCategoryFilter(cat.id)}
                                style={{
                                    padding: isMobile ? '7px 12px' : '5px 12px',
                                    fontSize: '0.72rem',
                                    fontWeight: '800',
                                    borderRadius: '16px',
                                    cursor: 'pointer',
                                    border: categoryFilter === cat.id ? 'none' : '1px solid var(--border-industrial)',
                                    background: categoryFilter === cat.id ? 'var(--accent-cyan)' : 'var(--secondary-blue)',
                                    color: categoryFilter === cat.id ? '#fff' : 'var(--text-muted)',
                                    whiteSpace: 'nowrap'
                                }}
                            >
                                {cat.label}
                            </button>
                        ))}
                        {isMobile && (
                            <button
                                type="button"
                                onClick={() => setAvailabilityFilter(availabilityFilter === 'available' ? 'all' : 'available')}
                                style={{
                                    padding: '7px 12px',
                                    fontSize: '0.72rem',
                                    fontWeight: '800',
                                    borderRadius: '16px',
                                    cursor: 'pointer',
                                    border: availabilityFilter === 'available' ? '1px solid var(--success-green)' : '1px solid var(--border-industrial)',
                                    background: availabilityFilter === 'available' ? 'rgba(16, 185, 129, 0.14)' : 'var(--secondary-blue)',
                                    color: availabilityFilter === 'available' ? 'var(--success-green)' : 'var(--text-muted)',
                                    whiteSpace: 'nowrap'
                                }}
                            >
                                {availabilityFilter === 'available' ? 'In-Stock Only ✓' : 'In-Stock Only'}
                            </button>
                        )}
                    </div>

                    {!isMobile && (
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                            <button
                                type="button"
                                onClick={() => setAvailabilityFilter(availabilityFilter === 'available' ? 'all' : 'available')}
                                style={{
                                    padding: '5px 12px',
                                    fontSize: '0.72rem',
                                    fontWeight: '800',
                                    borderRadius: '16px',
                                    cursor: 'pointer',
                                    border: availabilityFilter === 'available' ? '1px solid var(--success-green)' : '1px solid var(--border-industrial)',
                                    background: availabilityFilter === 'available' ? 'rgba(16, 185, 129, 0.14)' : 'var(--secondary-blue)',
                                    color: availabilityFilter === 'available' ? 'var(--success-green)' : 'var(--text-muted)'
                                }}
                            >
                                {availabilityFilter === 'available' ? 'Showing In-Stock Stalls Only' : 'Hide Sold-Out Stalls'}
                            </button>

                            <button
                                type="button"
                                onClick={handleResetFilters}
                                style={{
                                    padding: '5px 12px',
                                    fontSize: '0.72rem',
                                    fontWeight: '800',
                                    borderRadius: '16px',
                                    cursor: 'pointer',
                                    border: '1px solid var(--border-industrial)',
                                    background: 'white',
                                    color: 'var(--text-muted)'
                                }}
                            >
                                Reset Filters
                            </button>
                        </div>
                    )}
                </div>

                {/* Detailed Filter Inputs (Clean CSS Grid — No Broken Flex-Column Basis) */}
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : '1.4fr 1.2fr 1.1fr 0.85fr 0.85fr',
                    gap: isMobile ? '10px' : '14px',
                    alignItems: 'end'
                }}>
                    <div style={{ minWidth: 0 }}>
                        <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: '800', display: 'block', marginBottom: '4px' }}>
                            FISH SPECIES
                        </label>
                        <select
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            style={{ width: '100%', padding: isMobile ? '9px 8px' : '10px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)', outline: 'none' }}
                        >
                            <option value="">All ({fishes.length})</option>
                            {fishes.map(f => (
                                <option key={f.id} value={f.fish_name}>{f.fish_name}</option>
                            ))}
                        </select>
                    </div>

                    <div style={{ minWidth: 0 }}>
                        <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: '800', display: 'block', marginBottom: '4px' }}>
                            SORT BY
                        </label>
                        <select
                            value={sortOrder}
                            onChange={(e) => setSortOrder(e.target.value)}
                            style={{ width: '100%', padding: isMobile ? '9px 8px' : '10px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)', outline: 'none' }}
                        >
                            <option value="price_asc">Lowest Price (₱ ↑)</option>
                            <option value="price_desc">Highest Price (₱ ↓)</option>
                            <option value="species_asc">Species (A–Z)</option>
                        </select>
                    </div>

                    {isMobile && (
                        <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '8px', alignItems: 'center' }}>
                            <button
                                type="button"
                                onClick={() => setShowAdvancedFilters(prev => !prev)}
                                style={{
                                    flex: 1,
                                    padding: '8px 10px',
                                    fontSize: '0.73rem',
                                    fontWeight: '800',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    border: (showAdvancedFilters || activeExtraFilterCount > 0) ? '1px solid var(--accent-cyan)' : '1px solid var(--border-industrial)',
                                    background: (showAdvancedFilters || activeExtraFilterCount > 0) ? 'rgba(14, 165, 233, 0.08)' : '#f8fafc',
                                    color: (showAdvancedFilters || activeExtraFilterCount > 0) ? 'var(--primary-navy)' : 'var(--text-muted)',
                                    textAlign: 'center'
                                }}
                            >
                                {showAdvancedFilters ? 'Hide Date & Price Range ▲' : `Date & Price Range${activeExtraFilterCount > 0 ? ` (${activeExtraFilterCount})` : ''} ▼`}
                            </button>
                            {hasAnyActiveFilter && (
                                <button
                                    type="button"
                                    onClick={handleResetFilters}
                                    style={{
                                        padding: '8px 12px',
                                        fontSize: '0.73rem',
                                        fontWeight: '800',
                                        borderRadius: '6px',
                                        cursor: 'pointer',
                                        border: '1px solid #fecaca',
                                        background: '#fef2f2',
                                        color: '#dc2626',
                                        whiteSpace: 'nowrap'
                                    }}
                                >
                                    Reset
                                </button>
                            )}
                        </div>
                    )}

                    {(!isMobile || showAdvancedFilters) && (
                        <>
                            <div style={{ minWidth: 0, gridColumn: isMobile ? '1 / -1' : 'auto' }}>
                                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: '800', display: 'block', marginBottom: '4px' }}>
                                    MARKET DATE
                                </label>
                                <input
                                    type="date"
                                    value={selectedDate}
                                    onChange={(e) => setSelectedDate(e.target.value)}
                                    style={{ width: '100%', padding: isMobile ? '9px 10px' : '10px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)', outline: 'none' }}
                                />
                            </div>

                            <div style={{ minWidth: 0 }}>
                                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: '800', display: 'block', marginBottom: '4px' }}>
                                    MIN PRICE (₱)
                                </label>
                                <input
                                    type="number"
                                    placeholder="Min ₱"
                                    value={minPrice}
                                    onChange={(e) => setMinPrice(e.target.value)}
                                    style={{ width: '100%', padding: isMobile ? '9px 10px' : '10px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)', outline: 'none' }}
                                />
                            </div>

                            <div style={{ minWidth: 0 }}>
                                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: '800', display: 'block', marginBottom: '4px' }}>
                                    MAX PRICE (₱)
                                </label>
                                <input
                                    type="number"
                                    placeholder="Max ₱"
                                    value={maxPrice}
                                    onChange={(e) => setMaxPrice(e.target.value)}
                                    style={{ width: '100%', padding: isMobile ? '9px 10px' : '10px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)', outline: 'none' }}
                                />
                            </div>
                        </>
                    )}
                </div>
            </Card>

            {/* =====================================================================
                TIER 3: DATA VIEW (MOBILE PRICE CARDS / DESKTOP TABLE)
            ===================================================================== */}
            <Card style={{ padding: isMobile ? '12px' : '25px', minHeight: '260px' }}>
                {loading ? (
                    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '200px' }}>
                        <LoadingSpinner size="50px" />
                    </div>
                ) : processedPrices.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-muted)' }}>
                        <h3 style={{ margin: '0 0 6px', color: 'var(--primary-navy)' }}>No matching fish prices found.</h3>
                        <p style={{ margin: '0 0 14px', fontSize: '0.82rem' }}>Try resetting your filters or clearing the date selector to view the latest market prices.</p>
                        <button
                            type="button"
                            onClick={handleResetFilters}
                            style={{
                                padding: '9px 16px',
                                borderRadius: '6px',
                                border: 'none',
                                background: 'var(--primary-navy)',
                                color: '#fff',
                                fontSize: '0.78rem',
                                fontWeight: '800',
                                cursor: 'pointer'
                            }}
                        >
                            Reset All Filters
                        </button>
                    </div>
                ) : isMobile ? (
                    /* ================= MOBILE NATIVE CARD LIST VIEW ================= */
                    <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', fontSize: '0.72rem', fontWeight: '700', color: 'var(--text-muted)' }}>
                            <span>
                                {viewMode === 'summary'
                                    ? `Showing ${Math.min(mobileVisibleCount, speciesSummaryList.length)} of ${speciesSummaryList.length} species`
                                    : `Showing ${Math.min(mobileVisibleCount, processedPrices.length)} of ${processedPrices.length} stall offers`}
                            </span>
                            <span style={{ color: 'var(--success-green)', fontWeight: '800' }}>● Best Price</span>
                        </div>

                        {viewMode === 'summary' ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                {speciesSummaryList.slice(0, mobileVisibleCount).map((row) => (
                                    <div
                                        key={row.fish_name}
                                        style={{
                                            background: '#ffffff',
                                            border: '1px solid var(--border-industrial)',
                                            borderLeft: '4px solid var(--accent-cyan)',
                                            borderRadius: '10px',
                                            padding: '12px',
                                            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)'
                                        }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                                            <div style={{ minWidth: 0 }}>
                                                <div style={{ fontWeight: '800', fontSize: '0.96rem', color: 'var(--primary-navy)', lineHeight: 1.2 }}>
                                                    {row.fish_name}
                                                </div>
                                                <span style={{
                                                    display: 'inline-block',
                                                    marginTop: '4px',
                                                    padding: '2px 8px',
                                                    borderRadius: '12px',
                                                    fontSize: '0.62rem',
                                                    fontWeight: '800',
                                                    background: row.fish_category === 'freshwater' ? 'rgba(14, 165, 233, 0.08)' : 'rgba(16, 185, 129, 0.08)',
                                                    color: row.fish_category === 'freshwater' ? 'var(--accent-cyan)' : 'var(--success-green)',
                                                    border: `1px solid ${row.fish_category === 'freshwater' ? 'rgba(14, 165, 233, 0.25)' : 'rgba(16, 185, 129, 0.25)'}`,
                                                    textTransform: 'uppercase'
                                                }}>
                                                    {row.fish_category}
                                                </span>
                                            </div>
                                            <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                                <div style={{ fontSize: '0.62rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Avg Price</div>
                                                <div style={{ fontWeight: '900', fontSize: '1.08rem', color: 'var(--accent-cyan)', lineHeight: 1.15 }}>
                                                    ₱{row.avg_price.toFixed(2)}<span style={{ fontSize: '0.7rem', fontWeight: '700' }}>/kg</span>
                                                </div>
                                            </div>
                                        </div>

                                        <div style={{
                                            background: '#f8fafc',
                                            borderRadius: '7px',
                                            padding: '8px 10px',
                                            border: '1px solid #e2e8f0',
                                            marginBottom: '10px',
                                            fontSize: '0.75rem'
                                        }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', gap: '8px' }}>
                                                <span style={{ color: 'var(--text-muted)', fontWeight: '700' }}>Price Range:</span>
                                                <span style={{ fontWeight: '800', color: 'var(--text-main)' }}>
                                                    ₱{row.min_price.toFixed(2)} – ₱{row.max_price.toFixed(2)}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                                                <span style={{ color: 'var(--text-muted)', fontWeight: '700', flexShrink: 0 }}>Best Deal:</span>
                                                {row.bestOffer ? (
                                                    <span style={{ fontWeight: '800', color: 'var(--success-green)', textAlign: 'right' }}>
                                                        ₱{parseFloat(row.bestOffer.price_per_kilo).toFixed(2)}/kg • {row.bestOffer.retailer_stall_number || row.bestOffer.retailer_business_name}
                                                    </span>
                                                ) : (
                                                    <span style={{ fontWeight: '800', color: 'var(--fail-red)' }}>Sold Out Today</span>
                                                )}
                                            </div>
                                        </div>

                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                                            <span style={{ fontWeight: '800', fontSize: '0.74rem', color: row.inStockStalls > 0 ? 'var(--success-green)' : 'var(--fail-red)' }}>
                                                {row.inStockStalls} / {row.totalStalls} Stalls In Stock
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setSearchQuery(row.fish_name);
                                                    setViewMode('stalls');
                                                }}
                                                style={{
                                                    padding: '7px 12px',
                                                    fontSize: '0.72rem',
                                                    fontWeight: '800',
                                                    borderRadius: '6px',
                                                    border: 'none',
                                                    background: 'var(--primary-navy)',
                                                    color: '#fff',
                                                    cursor: 'pointer'
                                                }}
                                            >
                                                Compare {row.totalStalls} Stalls
                                            </button>
                                        </div>
                                    </div>
                                ))}

                                {speciesSummaryList.length > mobileVisibleCount && (
                                    <button
                                        type="button"
                                        onClick={() => setMobileVisibleCount(prev => prev + 25)}
                                        style={{
                                            width: '100%',
                                            padding: '11px',
                                            borderRadius: '8px',
                                            border: '1px solid var(--border-industrial)',
                                            background: '#f8fafc',
                                            color: 'var(--primary-navy)',
                                            fontWeight: '800',
                                            fontSize: '0.78rem',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        Load More Species ({speciesSummaryList.length - mobileVisibleCount} remaining)
                                    </button>
                                )}
                            </div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                {processedPrices.slice(0, mobileVisibleCount).map((row) => {
                                    const priceVal = parseFloat(row.price_per_kilo || 0);
                                    const qty = Number(row.quantity_available || 0);
                                    const isBestPrice =
                                        qty > 0 &&
                                        lowestPriceBySpecies[row.fish_name] !== undefined &&
                                        Math.abs(priceVal - lowestPriceBySpecies[row.fish_name]) < 0.005;
                                    const statusLabel = qty <= 0 ? 'OUT OF STOCK' : qty < 50 ? 'LOW STOCK' : 'AVAILABLE';
                                    const statusColor = qty <= 0 ? 'var(--fail-red)' : qty < 50 ? 'var(--safety-orange)' : 'var(--success-green)';
                                    const statusBg = qty <= 0 ? 'rgba(239, 68, 68, 0.1)' : qty < 50 ? 'rgba(245, 158, 11, 0.1)' : 'rgba(16, 185, 129, 0.1)';

                                    return (
                                        <div
                                            key={row.id}
                                            style={{
                                                background: newPriceIds.includes(row.id) ? 'rgba(14, 165, 233, 0.06)' : '#ffffff',
                                                border: '1px solid var(--border-industrial)',
                                                borderLeft: `4px solid ${isBestPrice ? 'var(--success-green)' : 'var(--primary-navy)'}`,
                                                borderRadius: '10px',
                                                padding: '12px',
                                                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
                                                animation: newPriceIds.includes(row.id) ? 'pulseGlow 2s infinite' : 'none'
                                            }}
                                        >
                                            {/* Row 1: Fish Name & Price */}
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', marginBottom: '8px' }}>
                                                <div style={{ minWidth: 0 }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                        <span style={{ fontWeight: '800', fontSize: '0.95rem', color: 'var(--primary-navy)', lineHeight: 1.2 }}>
                                                            {row.fish_name}
                                                        </span>
                                                        {newPriceIds.includes(row.id) && (
                                                            <span style={{ fontSize: '0.58rem', background: 'var(--accent-cyan)', color: '#fff', padding: '2px 5px', borderRadius: '4px', fontWeight: '800' }}>
                                                                NEW
                                                            </span>
                                                        )}
                                                    </div>
                                                    <span style={{
                                                        display: 'inline-block',
                                                        marginTop: '4px',
                                                        padding: '2px 8px',
                                                        borderRadius: '12px',
                                                        fontSize: '0.6rem',
                                                        fontWeight: '800',
                                                        background: row.fish_category === 'freshwater' ? 'rgba(14, 165, 233, 0.08)' : 'rgba(16, 185, 129, 0.08)',
                                                        color: row.fish_category === 'freshwater' ? 'var(--accent-cyan)' : 'var(--success-green)',
                                                        border: `1px solid ${row.fish_category === 'freshwater' ? 'rgba(14, 165, 233, 0.25)' : 'rgba(16, 185, 129, 0.25)'}`,
                                                        textTransform: 'uppercase'
                                                    }}>
                                                        {row.fish_category}
                                                    </span>
                                                </div>

                                                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                                    <div style={{
                                                        fontWeight: '900',
                                                        fontSize: '1.12rem',
                                                        color: isBestPrice ? 'var(--success-green)' : 'var(--accent-cyan)',
                                                        lineHeight: 1.15
                                                    }}>
                                                        ₱{priceVal.toFixed(2)}<span style={{ fontSize: '0.7rem', fontWeight: '700' }}>/kg</span>
                                                    </div>
                                                    {isBestPrice && (
                                                        <span style={{
                                                            display: 'inline-block',
                                                            marginTop: '3px',
                                                            padding: '2px 6px',
                                                            borderRadius: '8px',
                                                            fontSize: '0.58rem',
                                                            fontWeight: '800',
                                                            background: 'rgba(16, 185, 129, 0.14)',
                                                            color: 'var(--success-green)',
                                                            border: '1px solid var(--success-green)'
                                                        }}>
                                                            BEST PRICE
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Row 2: Stall Info & Availability Badge */}
                                            <div style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                gap: '8px',
                                                padding: '8px 10px',
                                                background: '#f8fafc',
                                                borderRadius: '7px',
                                                border: '1px solid #e2e8f0',
                                                marginBottom: '9px'
                                            }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                                                    {row.retailer_stall_number && (
                                                        <span style={{
                                                            padding: '2px 7px',
                                                            background: 'var(--primary-navy)',
                                                            color: '#fff',
                                                            borderRadius: '4px',
                                                            fontSize: '0.66rem',
                                                            fontWeight: '800',
                                                            flexShrink: 0
                                                        }}>
                                                            {row.retailer_stall_number}
                                                        </span>
                                                    )}
                                                    <span style={{ fontWeight: '700', fontSize: '0.8rem', color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                        {row.retailer_business_name}
                                                    </span>
                                                </div>
                                                <span style={{
                                                    padding: '3px 8px',
                                                    borderRadius: '12px',
                                                    fontSize: '0.62rem',
                                                    fontWeight: '800',
                                                    background: statusBg,
                                                    color: statusColor,
                                                    border: `1px solid ${statusColor}`,
                                                    flexShrink: 0,
                                                    whiteSpace: 'nowrap'
                                                }}>
                                                    {statusLabel}
                                                </span>
                                            </div>

                                            {/* Row 3: Origin, Date & Locate Stall CTA */}
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: '600', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                    {row.origin || 'Local Catch'} • {row.market_date}
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        navigate('/market-map', {
                                                            state: {
                                                                highlightStall: row.retailer_stall_number || row.retailer_business_name,
                                                                businessName: row.retailer_business_name,
                                                                retailerId: row.retailer
                                                            }
                                                        })
                                                    }
                                                    style={{
                                                        padding: '6px 11px',
                                                        fontSize: '0.7rem',
                                                        fontWeight: '800',
                                                        borderRadius: '6px',
                                                        border: '1px solid var(--accent-cyan)',
                                                        background: 'rgba(14, 165, 233, 0.08)',
                                                        color: 'var(--accent-cyan)',
                                                        cursor: 'pointer',
                                                        whiteSpace: 'nowrap',
                                                        flexShrink: 0
                                                    }}
                                                >
                                                    Locate Stall →
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}

                                {processedPrices.length > mobileVisibleCount && (
                                    <button
                                        type="button"
                                        onClick={() => setMobileVisibleCount(prev => prev + 25)}
                                        style={{
                                            width: '100%',
                                            padding: '11px',
                                            borderRadius: '8px',
                                            border: '1px solid var(--border-industrial)',
                                            background: '#f8fafc',
                                            color: 'var(--primary-navy)',
                                            fontWeight: '800',
                                            fontSize: '0.78rem',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        Load More Offers ({processedPrices.length - mobileVisibleCount} remaining)
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                ) : viewMode === 'summary' ? (
                    <div style={{ overflowX: 'auto' }}>
                        <Table columns={summaryColumns} data={speciesSummaryList} />
                    </div>
                ) : (
                    <div style={{ overflowX: 'auto' }}>
                        <Table
                            columns={stallColumns}
                            data={processedPrices}
                            rowStyle={(row) =>
                                newPriceIds.includes(row.id)
                                    ? { animation: 'pulseGlow 2s infinite', background: 'rgba(14, 165, 233, 0.08)' }
                                    : {}
                            }
                        />
                    </div>
                )}
            </Card>
        </div>
    );
};

export default Prices;
