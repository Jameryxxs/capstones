import React, { useState, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Card from '../components/Card';
import api from '../api';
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
            const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            const wsPort = process.env.REACT_APP_BACKEND_PORT || '8000';
            const wsUrl = `${wsProtocol}//${window.location.hostname}:${wsPort}/ws/updates/`;
            socket = new WebSocket(wsUrl);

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
            <div style={{ marginBottom: '22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '15px' }}>
                <div>
                    <h1 style={{ margin: 0, color: 'var(--primary-navy)', fontSize: isMobile ? '1.5rem' : '2rem' }}>
                        Market Price List
                    </h1>
                    <p style={{ color: 'var(--text-muted)', margin: '4px 0 0', fontSize: '0.82rem' }}>
                        Daily retail fish prices, stall availability, and price comparison at Lucena Fish Port Complex
                    </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    {retailerFilter && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '7px 14px', background: 'rgba(14, 165, 233, 0.1)', border: '1px solid var(--accent-cyan)', borderRadius: '20px', fontSize: '0.78rem', fontWeight: '800' }}>
                            <span>Showing Stall: {retailerLabel}</span>
                            <button
                                onClick={() => { setRetailerFilter(''); setRetailerLabel(''); }}
                                style={{ background: 'transparent', border: 'none', color: 'var(--fail-red)', fontWeight: '900', cursor: 'pointer' }}
                            >
                                Clear
                            </button>
                        </div>
                    )}

                    <div style={{ display: 'flex', background: 'var(--secondary-blue)', padding: '4px', borderRadius: '8px', border: '1px solid var(--border-industrial)' }}>
                        <button
                            type="button"
                            onClick={() => setViewMode('stalls')}
                            style={{
                                padding: '7px 14px',
                                fontSize: '0.73rem',
                                fontWeight: '800',
                                borderRadius: '6px',
                                border: 'none',
                                cursor: 'pointer',
                                background: viewMode === 'stalls' ? 'var(--primary-navy)' : 'transparent',
                                color: viewMode === 'stalls' ? '#fff' : 'var(--text-muted)'
                            }}
                        >
                            All Stall Offers ({processedPrices.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('summary')}
                            style={{
                                padding: '7px 14px',
                                fontSize: '0.73rem',
                                fontWeight: '800',
                                borderRadius: '6px',
                                border: 'none',
                                cursor: 'pointer',
                                background: viewMode === 'summary' ? 'var(--primary-navy)' : 'transparent',
                                color: viewMode === 'summary' ? '#fff' : 'var(--text-muted)'
                            }}
                        >
                            Species Price Summary ({speciesSummaryList.length})
                        </button>
                    </div>
                </div>
            </div>

            {/* =====================================================================
                TIER 1: 4-CARD MARKET PRICE INTELLIGENCE STRIP
            ===================================================================== */}
            {priceIntel && (
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: '16px',
                    marginBottom: '22px'
                }}>
                    <Card interactive style={{ borderTop: '4px solid var(--primary-navy)' }}>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.68rem', fontWeight: '800', letterSpacing: '1px' }}>
                            ACTIVE MARKET DATE & OFFERS
                        </p>
                        <h2 style={{ margin: '8px 0', fontSize: '1.55rem', color: 'var(--primary-navy)' }}>
                            {priceIntel.activeDate}
                        </h2>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.73rem', fontWeight: '700' }}>
                            {priceIntel.totalOffers} Stall Price Entries • Avg: ₱{priceIntel.avgAll}/kg
                        </p>
                    </Card>

                    <Card interactive style={{ borderTop: '4px solid var(--success-green)' }}>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.68rem', fontWeight: '800', letterSpacing: '1px' }}>
                            {searchQuery ? `LOWEST STALL OFFER (${searchQuery.toUpperCase()})` : 'LOWEST STALL OFFER TODAY'}
                        </p>
                        <h2 style={{ margin: '8px 0', fontSize: '1.65rem', color: 'var(--success-green)' }}>
                            ₱{parseFloat(priceIntel.bestOverallOffer.price_per_kilo).toFixed(2)} / kg
                        </h2>
                        <p style={{ margin: 0, color: 'var(--text-main)', fontSize: '0.74rem', fontWeight: '800' }}>
                            {priceIntel.bestOverallOffer.fish_name} @ {priceIntel.bestOverallOffer.retailer_business_name}
                            {priceIntel.bestOverallOffer.retailer_stall_number ? ` (${priceIntel.bestOverallOffer.retailer_stall_number})` : ''}
                        </p>
                    </Card>

                    <Card interactive style={{ borderTop: '4px solid var(--accent-cyan)' }}>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.68rem', fontWeight: '800', letterSpacing: '1px' }}>
                            BEST VALUE SPECIES (AVG PRICE)
                        </p>
                        <h2 style={{ margin: '8px 0', fontSize: '1.55rem', color: 'var(--accent-cyan)' }}>
                            {priceIntel.bestValueSpecies ? priceIntel.bestValueSpecies.fish_name : '—'}
                        </h2>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.74rem', fontWeight: '700' }}>
                            {priceIntel.bestValueSpecies
                                ? `Market Avg: ₱${priceIntel.bestValueSpecies.avg_price.toFixed(2)}/kg (${priceIntel.bestValueSpecies.inStockStalls} Stalls)`
                                : 'Filtered Market View'}
                        </p>
                    </Card>

                    <Card interactive style={{ borderTop: '4px solid var(--safety-orange)' }}>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.68rem', fontWeight: '800', letterSpacing: '1px' }}>
                            ACTIVE STALLS WITH STOCK
                        </p>
                        <h2 style={{ margin: '8px 0', fontSize: '1.65rem', color: 'var(--primary-navy)' }}>
                            {priceIntel.activeStallCount} <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>STALLS</span>
                        </h2>
                        <p style={{ margin: 0, color: 'var(--success-green)', fontSize: '0.73rem', fontWeight: '800' }}>
                            Reporting Available / Low Stock Today
                        </p>
                    </Card>
                </div>
            )}

            {/* =====================================================================
                TIER 2: SMART FILTER & SORT BAR
            ===================================================================== */}
            <Card style={{ padding: isMobile ? '15px' : '22px', marginBottom: '20px' }}>
                {/* Quick Category & Availability Pills */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px', paddingBottom: '14px', borderBottom: '1px solid var(--border-industrial)' }}>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', marginRight: '4px' }}>CATEGORY:</span>
                        {[
                            { id: 'all', label: 'All Categories' },
                            { id: 'saltwater', label: 'Saltwater' },
                            { id: 'freshwater', label: 'Freshwater' }
                        ].map(cat => (
                            <button
                                key={cat.id}
                                type="button"
                                onClick={() => setCategoryFilter(cat.id)}
                                style={{
                                    padding: '5px 12px',
                                    fontSize: '0.72rem',
                                    fontWeight: '800',
                                    borderRadius: '16px',
                                    cursor: 'pointer',
                                    border: categoryFilter === cat.id ? 'none' : '1px solid var(--border-industrial)',
                                    background: categoryFilter === cat.id ? 'var(--accent-cyan)' : 'var(--secondary-blue)',
                                    color: categoryFilter === cat.id ? '#fff' : 'var(--text-muted)'
                                }}
                            >
                                {cat.label}
                            </button>
                        ))}
                    </div>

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
                </div>

                {/* Detailed Filter Inputs */}
                <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '14px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <div style={{ flex: '1 1 190px' }}>
                        <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '800', display: 'block', marginBottom: '5px' }}>
                            FISH SPECIES:
                        </label>
                        <select
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            style={{ width: '100%', padding: '10px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)', outline: 'none' }}
                        >
                            <option value="">All Species ({fishes.length})</option>
                            {fishes.map(f => (
                                <option key={f.id} value={f.fish_name}>{f.fish_name}</option>
                            ))}
                        </select>
                    </div>

                    <div style={{ flex: '1 1 170px' }}>
                        <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '800', display: 'block', marginBottom: '5px' }}>
                            SORT BY:
                        </label>
                        <select
                            value={sortOrder}
                            onChange={(e) => setSortOrder(e.target.value)}
                            style={{ width: '100%', padding: '10px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)', outline: 'none' }}
                        >
                            <option value="price_asc">Lowest Price First (₱ ↑)</option>
                            <option value="price_desc">Highest Price First (₱ ↓)</option>
                            <option value="species_asc">Species Name (A–Z)</option>
                        </select>
                    </div>

                    <div style={{ flex: '1 1 150px' }}>
                        <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '800', display: 'block', marginBottom: '5px' }}>
                            MARKET DATE:
                        </label>
                        <input
                            type="date"
                            value={selectedDate}
                            onChange={(e) => setSelectedDate(e.target.value)}
                            style={{ width: '100%', padding: '10px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)', outline: 'none' }}
                        />
                    </div>

                    <div style={{ flex: '1 1 110px' }}>
                        <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '800', display: 'block', marginBottom: '5px' }}>
                            MIN PRICE (₱):
                        </label>
                        <input
                            type="number"
                            placeholder="Min ₱"
                            value={minPrice}
                            onChange={(e) => setMinPrice(e.target.value)}
                            style={{ width: '100%', padding: '10px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)', outline: 'none' }}
                        />
                    </div>

                    <div style={{ flex: '1 1 110px' }}>
                        <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '800', display: 'block', marginBottom: '5px' }}>
                            MAX PRICE (₱):
                        </label>
                        <input
                            type="number"
                            placeholder="Max ₱"
                            value={maxPrice}
                            onChange={(e) => setMaxPrice(e.target.value)}
                            style={{ width: '100%', padding: '10px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)', outline: 'none' }}
                        />
                    </div>
                </div>
            </Card>

            {/* =====================================================================
                TIER 3: DATA TABLE (STALL-BY-STALL OFFERS OR SPECIES SUMMARY)
            ===================================================================== */}
            <Card style={{ padding: isMobile ? '10px' : '25px', minHeight: '300px' }}>
                {loading ? (
                    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '200px' }}>
                        <LoadingSpinner size="50px" />
                    </div>
                ) : processedPrices.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
                        <h3>No matching fish prices found.</h3>
                        <p>Try resetting your filters or clearing the date selector to view the latest market prices.</p>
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
