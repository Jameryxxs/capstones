import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Card from '../components/Card';
import LoadingSpinner from '../components/LoadingSpinner';
import api, { deliveryApi, getUserRole, getWsUrl } from '../api';
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ReferenceLine,
    Cell
} from 'recharts';

const DAILY_TARGET_KG = 28160;

const shiftIsoDate = (isoStr, deltaDays) => {
    if (!isoStr) return new Date().toISOString().split('T')[0];
    const [y, m, d] = isoStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + deltaDays);
    return dt.toISOString().split('T')[0];
};

const formatDisplayDate = (isoStr) => {
    if (!isoStr) return '';
    const [y, m, d] = isoStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const escapeCsv = (val) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
};

const SupplyRecords = () => {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const userRole = getUserRole() || 'guest';
    const canManage = ['admin', 'staff'].includes(userRole);

    const initialDateParam = searchParams.get('date');
    const [periodMode, setPeriodMode] = useState(initialDateParam ? 'single' : '7d'); // 'single' | '7d' | '30d' | 'custom'
    const [selectedDate, setSelectedDate] = useState(initialDateParam || '');
    const [customStart, setCustomStart] = useState('');
    const [customEnd, setCustomEnd] = useState('');

    // Filters
    const [fishFilter, setFishFilter] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('delivered');
    const [searchInput, setSearchInput] = useState('');
    const [searchQuery, setSearchQuery] = useState('');

    // View tabs: 'daily' | 'species' | 'entries'
    const [activeView, setActiveView] = useState(initialDateParam ? 'species' : 'daily');

    // Data states
    const [fishes, setFishes] = useState([]);
    const [suppliers, setSuppliers] = useState([]);
    const [retailers, setRetailers] = useState([]);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [downloadingPdf, setDownloadingPdf] = useState(false);
    const [error, setError] = useState('');
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 900);

    // Edit modal state (Admin / Staff)
    const [editingEntry, setEditingEntry] = useState(null);
    const [editForm, setEditForm] = useState({
        fish: '',
        supply_source: '',
        retailer: '',
        quantity: '',
        delivery_date: '',
        delivery_status: 'delivered',
        remarks: ''
    });
    const [savingEdit, setSavingEdit] = useState(false);

    // Debounce search input
    useEffect(() => {
        const timer = setTimeout(() => {
            setSearchQuery(searchInput.trim());
        }, 280);
        return () => clearTimeout(timer);
    }, [searchInput]);

    // Responsive listener & reference catalogs
    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 900);
        window.addEventListener('resize', handleResize);

        Promise.all([
            api.get('fish/').catch(() => ({ data: [] })),
            api.get('supply-sources/').catch(() => ({ data: [] })),
            api.get('retailers/').catch(() => ({ data: [] }))
        ]).then(([fRes, sRes, rRes]) => {
            setFishes(Array.isArray(fRes.data) ? fRes.data : []);
            setSuppliers(Array.isArray(sRes.data) ? sRes.data : []);
            setRetailers(Array.isArray(rRes.data) ? rRes.data : []);
        });

        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const effectiveSingleDate = periodMode === 'single' ? selectedDate : '';
    const effectiveCustomStart = periodMode === 'custom' ? customStart : '';
    const effectiveCustomEnd = periodMode === 'custom' ? customEnd : '';

    const buildQueryParams = useCallback(() => {
        const params = {
            status: canManage ? statusFilter : 'delivered',
            entry_limit: 300
        };
        if (periodMode === 'single') {
            params.mode = 'single';
            if (effectiveSingleDate) params.date = effectiveSingleDate;
        } else if (periodMode === '7d') {
            params.mode = 'range';
            params.days = 7;
        } else if (periodMode === '30d') {
            params.mode = 'range';
            params.days = 30;
        } else if (periodMode === 'custom') {
            params.mode = 'range';
            if (effectiveCustomStart) params.start_date = effectiveCustomStart;
            if (effectiveCustomEnd) params.end_date = effectiveCustomEnd;
        }

        if (fishFilter) params.fish = fishFilter;
        if (categoryFilter && categoryFilter !== 'all') params.category = categoryFilter;
        if (searchQuery) params.search = searchQuery;
        return params;
    }, [periodMode, effectiveSingleDate, effectiveCustomStart, effectiveCustomEnd, fishFilter, categoryFilter, statusFilter, searchQuery, canManage]);

    const fetchSummary = useCallback(async (isSilent = false) => {
        if (!isSilent) {
            setRefreshing(true);
        }
        setError('');
        try {
            const res = await deliveryApi.getDailySummary(buildQueryParams());
            setData(res.data);
        } catch (err) {
            console.error('Failed to load daily supply records:', err);
            setError('Failed to load daily supply records. Please check your connection and try again.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [buildQueryParams]);

    useEffect(() => {
        fetchSummary(false);
    }, [fetchSummary]);

    // Real-time WebSocket refresh on supply changes
    useEffect(() => {
        let ws = null;
        let unmounted = false;
        try {
            ws = new WebSocket(getWsUrl());
            ws.onmessage = (event) => {
                if (unmounted) return;
                try {
                    const msg = JSON.parse(event.data);
                    if (msg.type === 'DELIVERY_UPDATE' || msg.type === 'DELIVERY_SYNC') {
                        fetchSummary(true);
                    }
                } catch (_) {
                    // ignore malformed ws frames
                }
            };
        } catch (_) {
            // ignore ws init failure
        }
        return () => {
            unmounted = true;
            if (ws && (ws.readyState === 0 || ws.readyState === 1)) {
                ws.close();
            }
        };
    }, [fetchSummary]);

    const handleDrillIntoDate = (isoDate) => {
        setSelectedDate(isoDate);
        setPeriodMode('single');
        setActiveView('species');
        setSearchParams({ date: isoDate });
    };

    const handlePeriodSwitch = (nextMode) => {
        setPeriodMode(nextMode);
        if (nextMode === 'single') {
            const targetDate = selectedDate || data?.latest_available_date || new Date().toISOString().split('T')[0];
            setSelectedDate(targetDate);
            setSearchParams({ date: targetDate });
            if (activeView === 'daily') setActiveView('species');
        } else {
            setSearchParams({});
            if (nextMode === 'custom') {
                setCustomStart(data?.effective_start_date || shiftIsoDate(data?.latest_available_date, -6));
                setCustomEnd(data?.effective_end_date || data?.latest_available_date || new Date().toISOString().split('T')[0]);
            }
            if (activeView !== 'daily' && periodMode === 'single') {
                setActiveView('daily');
            }
        }
    };

    const handleStepDate = (delta) => {
        const base = selectedDate || data?.effective_end_date || new Date().toISOString().split('T')[0];
        const next = shiftIsoDate(base, delta);
        setSelectedDate(next);
        setPeriodMode('single');
        setSearchParams({ date: next });
    };

    const handleResetFilters = () => {
        setFishFilter('');
        setCategoryFilter('all');
        setStatusFilter('delivered');
        setSearchInput('');
        setSearchQuery('');
    };

    const hasActiveFilters = Boolean(
        fishFilter ||
        categoryFilter !== 'all' ||
        (canManage && statusFilter !== 'delivered') ||
        searchQuery
    );

    const handleDownloadPdf = async () => {
        setDownloadingPdf(true);
        try {
            const pdfParams = {};
            if (data?.effective_start_date && data?.effective_end_date) {
                if (data.effective_start_date === data.effective_end_date) {
                    pdfParams.date = data.effective_start_date;
                    pdfParams.period = 'daily';
                } else {
                    pdfParams.start_date = data.effective_start_date;
                    pdfParams.end_date = data.effective_end_date;
                    pdfParams.period = periodMode === '7d' ? 'weekly' : periodMode === '30d' ? 'monthly' : 'custom';
                }
            }
            if (fishFilter) pdfParams.fish = fishFilter;
            if (categoryFilter !== 'all') pdfParams.category = categoryFilter;

            const response = await deliveryApi.downloadReport(pdfParams);
            const url = window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
            const link = document.createElement('a');
            link.href = url;
            const fname = data?.is_single_day
                ? `FishLedger_Daily_Supply_${data.effective_start_date}.pdf`
                : `FishLedger_Supply_Report_${data?.effective_start_date || 'start'}_to_${data?.effective_end_date || 'end'}.pdf`;
            link.setAttribute('download', fname);
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
        } catch (err) {
            console.error('Supply PDF download failed:', err);
            alert('Failed to generate Supply Volume PDF report. Please try again.');
        } finally {
            setDownloadingPdf(false);
        }
    };

    const handleExportCsv = () => {
        if (!data) return;
        let headers = [];
        let rows = [];
        let suffix = 'daily';

        if (activeView === 'daily' && !data.is_single_day) {
            suffix = 'daily_totals';
            headers = ['Date', 'Day', 'Unloadings', 'Species Count', 'Total Supply (kg)', 'Total Supply (M.T.)', 'Daily Target (kg)', 'Coverage (%)', 'Status', 'Top Species'];
            rows = (data.daily_records || []).map(r => [
                r.date, r.day_name, r.unloadings_count, r.species_count,
                r.total_kg, r.total_mt, r.target_kg, r.sufficiency_pct, r.status, r.top_species
            ]);
        } else if (activeView === 'species') {
            suffix = 'species_breakdown';
            headers = ['Rank', 'Species', 'Habitat', 'Unloadings', 'Volume (kg)', 'Volume (M.T.)', 'Share (%)', 'Primary Origin'];
            rows = (data.species_breakdown || []).map(s => [
                s.rank, s.fish_name, s.category, s.unloadings_count,
                s.volume_kg, s.volume_mt, s.share_pct, s.top_origin
            ]);
        } else {
            suffix = 'unloading_entries';
            headers = ['Date', 'Species', 'Vessel / Carrier', 'Supplier', 'Origin', 'Volume (kg)', 'Destination Stall', 'Status', 'Logged By', 'Role', 'Remarks'];
            rows = (data.entries || []).map(e => [
                e.delivery_date, e.fish_name, e.boat_name, e.supplier_name,
                e.origin, e.quantity, e.retailer_name, e.delivery_status,
                e.recorded_by_name, e.recorded_by_role, e.remarks || ''
            ]);
        }

        const csvContent = [
            headers.map(escapeCsv).join(','),
            ...rows.map(r => r.map(escapeCsv).join(','))
        ].join('\n');

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `FishLedger_${suffix}_${data.effective_start_date}_to_${data.effective_end_date}.csv`);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
    };

    const openEditModal = (entry) => {
        setEditingEntry(entry);
        setEditForm({
            fish: entry.fish ? String(entry.fish) : '',
            supply_source: entry.supply_source ? String(entry.supply_source) : '',
            retailer: entry.retailer ? String(entry.retailer) : '',
            quantity: entry.quantity !== undefined ? String(entry.quantity) : '',
            delivery_date: entry.delivery_date || '',
            delivery_status: entry.delivery_status || 'delivered',
            remarks: entry.remarks || ''
        });
    };

    const handleSaveEdit = async (e) => {
        e.preventDefault();
        if (!editingEntry) return;
        const qty = parseInt(editForm.quantity, 10);
        if (!editForm.fish || isNaN(qty) || qty <= 0) {
            alert('Please choose a valid fish species and supply quantity (kg > 0).');
            return;
        }
        setSavingEdit(true);
        try {
            const payload = {
                fish: parseInt(editForm.fish, 10),
                supply_source: editForm.supply_source ? parseInt(editForm.supply_source, 10) : null,
                retailer: editForm.retailer ? parseInt(editForm.retailer, 10) : null,
                quantity: qty,
                delivery_date: editForm.delivery_date,
                delivery_status: editForm.delivery_status,
                remarks: editForm.remarks
            };
            await deliveryApi.update(editingEntry.id, payload);
            setEditingEntry(null);
            await fetchSummary(false);
        } catch (err) {
            console.error('Failed to update delivery:', err);
            alert('Failed to update supply record. Please verify your permissions and inputs.');
        } finally {
            setSavingEdit(false);
        }
    };

    const handleDeleteEntry = async (entry) => {
        if (!window.confirm(`Delete supply entry of ${Number(entry.quantity).toLocaleString()} kg of ${entry.fish_name} on ${entry.delivery_date}? This updates port supply totals immediately.`)) {
            return;
        }
        try {
            await deliveryApi.delete(entry.id);
            await fetchSummary(false);
        } catch (err) {
            console.error('Failed to delete delivery:', err);
            alert('Failed to delete supply record.');
        }
    };

    const summary = data?.summary || {};
    const dailyRecords = useMemo(() => data?.daily_records || [], [data]);
    const dailyChart = useMemo(() => data?.daily_chart || [], [data]);
    const speciesBreakdown = useMemo(() => data?.species_breakdown || [], [data]);
    const originBreakdown = useMemo(() => data?.origin_breakdown || [], [data]);
    const entries = useMemo(() => data?.entries || [], [data]);

    const coverageBadge = useMemo(() => {
        const pct = Number(summary.sufficiency_pct || 0);
        if (pct >= 100) return { label: 'SUFFICIENT', color: '#059669', bg: 'rgba(16, 185, 129, 0.12)' };
        if (pct >= 70) return { label: 'MODERATE', color: '#d97706', bg: 'rgba(245, 158, 11, 0.14)' };
        return { label: 'BELOW TARGET', color: '#dc2626', bg: 'rgba(239, 68, 68, 0.12)' };
    }, [summary.sufficiency_pct]);

    const periodHeadline = useMemo(() => {
        if (!data?.effective_start_date) return '';
        if (data.is_single_day) {
            return formatDisplayDate(data.effective_start_date);
        }
        return `${formatDisplayDate(data.effective_start_date)} – ${formatDisplayDate(data.effective_end_date)} (${data.span_days} days)`;
    }, [data]);

    if (loading) return <LoadingSpinner size="60px" />;

    return (
        <div className="page-fade-in">
            {/* HEADER */}
            <div style={{
                display: 'flex',
                flexDirection: isMobile ? 'column' : 'row',
                justifyContent: 'space-between',
                alignItems: isMobile ? 'flex-start' : 'center',
                gap: '14px',
                marginBottom: '20px'
            }}>
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <h1 style={{ margin: 0, color: 'var(--text-main)', fontSize: isMobile ? '1.45rem' : '1.95rem' }}>
                            Daily Supply Records
                        </h1>
                        {periodHeadline && (
                            <span style={{
                                padding: '4px 10px',
                                borderRadius: '999px',
                                background: 'rgba(14, 165, 233, 0.12)',
                                color: '#0369a1',
                                fontSize: '0.72rem',
                                fontWeight: '800'
                            }}>
                                {periodHeadline}
                            </span>
                        )}
                    </div>
                    <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                        Official PFDA Lucena Fish Port Complex daily landed volumes, species breakdown, and unloading ledger
                    </p>
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', width: isMobile ? '100%' : 'auto' }}>
                    <button
                        type="button"
                        onClick={handleExportCsv}
                        style={{
                            padding: '9px 14px',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid var(--border-industrial)',
                            background: '#ffffff',
                            color: 'var(--text-main)',
                            fontSize: '0.75rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                            flex: isMobile ? '1 1 auto' : 'none'
                        }}
                    >
                        Export CSV
                    </button>
                    <button
                        type="button"
                        onClick={handleDownloadPdf}
                        disabled={downloadingPdf}
                        style={{
                            padding: '9px 14px',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid var(--accent-cyan)',
                            background: 'rgba(14, 165, 233, 0.08)',
                            color: '#0369a1',
                            fontSize: '0.75rem',
                            fontWeight: '800',
                            cursor: downloadingPdf ? 'wait' : 'pointer',
                            flex: isMobile ? '1 1 auto' : 'none'
                        }}
                    >
                        {downloadingPdf ? 'Generating PDF...' : 'Download Supply PDF'}
                    </button>
                    {canManage && (
                        <button
                            type="button"
                            onClick={() => navigate('/data-entry')}
                            className="btn-primary"
                            style={{
                                padding: '9px 16px',
                                fontSize: '0.75rem',
                                fontWeight: '800',
                                flex: isMobile ? '1 1 100%' : 'none'
                            }}
                        >
                            + Encode New Supply
                        </button>
                    )}
                </div>
            </div>

            {/* FALLBACK DATE NOTICE */}
            {data?.is_fallback_date && (
                <div style={{
                    marginBottom: '16px',
                    padding: '10px 14px',
                    background: 'rgba(14, 165, 233, 0.08)',
                    borderLeft: '4px solid var(--accent-cyan)',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '0.78rem',
                    color: 'var(--text-main)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px'
                }}>
                    <span>
                        <strong>Latest Recorded Supply Window:</strong> No unloadings have been logged for today yet, so you are viewing records up to the most recent active port date (<strong>{formatDisplayDate(data.latest_available_date)}</strong>).
                    </span>
                    {canManage && (
                        <button
                            type="button"
                            onClick={() => navigate('/data-entry')}
                            style={{
                                padding: '4px 10px',
                                background: 'var(--accent-cyan)',
                                color: '#fff',
                                border: 'none',
                                borderRadius: '5px',
                                fontSize: '0.72rem',
                                fontWeight: '700',
                                cursor: 'pointer'
                            }}
                        >
                            Log Today's Supply →
                        </button>
                    )}
                </div>
            )}

            {/* FILTER & DATE CONTROLS */}
            <Card style={{ marginBottom: '20px', padding: isMobile ? '14px' : '18px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {/* Row 1: Period Mode & Date Controls */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                        <div className="mobile-scroll-tabs" style={{
                            display: 'flex',
                            background: 'var(--secondary-blue)',
                            padding: '4px',
                            borderRadius: '8px',
                            border: '1px solid var(--border-industrial)',
                            gap: '4px'
                        }}>
                            {[
                                { id: 'single', label: 'Single Day' },
                                { id: '7d', label: 'Last 7 Days' },
                                { id: '30d', label: 'Last 30 Days' },
                                { id: 'custom', label: 'Custom Range' }
                            ].map(tab => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => handlePeriodSwitch(tab.id)}
                                    style={{
                                        padding: '7px 13px',
                                        borderRadius: '6px',
                                        border: 'none',
                                        background: periodMode === tab.id ? 'var(--primary-navy)' : 'transparent',
                                        color: periodMode === tab.id ? '#ffffff' : 'var(--text-muted)',
                                        fontSize: '0.74rem',
                                        fontWeight: '800',
                                        cursor: 'pointer',
                                        whiteSpace: 'nowrap'
                                    }}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>

                        {/* Date Picker Controls */}
                        {periodMode === 'single' && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <button
                                    type="button"
                                    onClick={() => handleStepDate(-1)}
                                    style={{
                                        padding: '7px 11px',
                                        borderRadius: '6px',
                                        border: '1px solid var(--border-industrial)',
                                        background: '#fff',
                                        cursor: 'pointer',
                                        fontSize: '0.75rem',
                                        fontWeight: '700'
                                    }}
                                >
                                    ← Prev
                                </button>
                                <input
                                    type="date"
                                    value={selectedDate || data?.effective_start_date || ''}
                                    min={data?.earliest_available_date || undefined}
                                    onChange={(e) => {
                                        if (e.target.value) {
                                            setSelectedDate(e.target.value);
                                            setSearchParams({ date: e.target.value });
                                        }
                                    }}
                                    style={{
                                        padding: '7px 10px',
                                        borderRadius: '6px',
                                        border: '1px solid var(--border-industrial)',
                                        fontSize: '0.8rem',
                                        fontWeight: '700',
                                        width: 'auto'
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={() => handleStepDate(1)}
                                    style={{
                                        padding: '7px 11px',
                                        borderRadius: '6px',
                                        border: '1px solid var(--border-industrial)',
                                        background: '#fff',
                                        cursor: 'pointer',
                                        fontSize: '0.75rem',
                                        fontWeight: '700'
                                    }}
                                >
                                    Next →
                                </button>
                                {data?.latest_available_date && selectedDate !== data.latest_available_date && (
                                    <button
                                        type="button"
                                        onClick={() => handleDrillIntoDate(data.latest_available_date)}
                                        style={{
                                            padding: '7px 10px',
                                            borderRadius: '6px',
                                            border: '1px solid var(--accent-cyan)',
                                            background: 'rgba(14, 165, 233, 0.08)',
                                            color: '#0369a1',
                                            cursor: 'pointer',
                                            fontSize: '0.72rem',
                                            fontWeight: '800'
                                        }}
                                    >
                                        Latest ({data.latest_available_date})
                                    </button>
                                )}
                            </div>
                        )}

                        {periodMode === 'custom' && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <input
                                    type="date"
                                    value={customStart}
                                    onChange={(e) => setCustomStart(e.target.value)}
                                    style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid var(--border-industrial)', fontSize: '0.78rem', width: 'auto' }}
                                />
                                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: '700' }}>to</span>
                                <input
                                    type="date"
                                    value={customEnd}
                                    onChange={(e) => setCustomEnd(e.target.value)}
                                    style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid var(--border-industrial)', fontSize: '0.78rem', width: 'auto' }}
                                />
                            </div>
                        )}
                    </div>

                    {/* Row 2: Search & Attribute Filters */}
                    <div style={{
                        display: 'grid',
                        gridTemplateColumns: isMobile ? '1fr' : (canManage ? '1.6fr 1fr 0.9fr 0.9fr auto' : '1.8fr 1fr 1fr auto'),
                        gap: '10px',
                        alignItems: 'center'
                    }}>
                        <input
                            type="text"
                            placeholder="Search species, vessel, supplier, origin, or remarks..."
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            style={{ padding: '9px 12px', borderRadius: '6px', border: '1px solid var(--border-industrial)', fontSize: '0.82rem' }}
                        />
                        <select
                            value={fishFilter}
                            onChange={(e) => setFishFilter(e.target.value)}
                            style={{ padding: '9px 10px', borderRadius: '6px', border: '1px solid var(--border-industrial)', fontSize: '0.8rem' }}
                        >
                            <option value="">All Fish Species ({fishes.length})</option>
                            {fishes.map(f => (
                                <option key={f.id} value={f.id}>{f.fish_name}</option>
                            ))}
                        </select>
                        <select
                            value={categoryFilter}
                            onChange={(e) => setCategoryFilter(e.target.value)}
                            style={{ padding: '9px 10px', borderRadius: '6px', border: '1px solid var(--border-industrial)', fontSize: '0.8rem' }}
                        >
                            <option value="all">All Habitats</option>
                            <option value="saltwater">Saltwater</option>
                            <option value="freshwater">Freshwater</option>
                        </select>
                        {canManage && (
                            <select
                                value={statusFilter}
                                onChange={(e) => setStatusFilter(e.target.value)}
                                style={{ padding: '9px 10px', borderRadius: '6px', border: '1px solid var(--border-industrial)', fontSize: '0.8rem' }}
                            >
                                <option value="delivered">Delivered (Official)</option>
                                <option value="all">All Statuses</option>
                                <option value="pending">Pending Only</option>
                                <option value="cancelled">Cancelled Only</option>
                            </select>
                        )}
                        {hasActiveFilters && (
                            <button
                                type="button"
                                onClick={handleResetFilters}
                                style={{
                                    padding: '9px 12px',
                                    borderRadius: '6px',
                                    border: '1px solid #cbd5e1',
                                    background: '#f8fafc',
                                    color: '#334155',
                                    fontSize: '0.75rem',
                                    fontWeight: '700',
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap'
                                }}
                            >
                                Reset
                            </button>
                        )}
                    </div>
                </div>
            </Card>

            {error && (
                <div style={{
                    marginBottom: '18px',
                    padding: '12px 16px',
                    background: 'rgba(239, 68, 68, 0.08)',
                    borderLeft: '4px solid var(--danger-red)',
                    color: 'var(--danger-red)',
                    borderRadius: '6px',
                    fontSize: '0.82rem',
                    fontWeight: '700'
                }}>
                    {error}
                </div>
            )}

            {/* TIER 1: 4 EXECUTIVE KPI CARDS */}
            <div className="mobile-kpi-grid" style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(225px, 1fr))',
                gap: '16px',
                marginBottom: '22px',
                opacity: refreshing ? 0.72 : 1,
                transition: 'opacity 0.15s ease'
            }}>
                {/* KPI 1: Total Landed Supply */}
                <Card interactive style={{ borderTop: '4px solid var(--accent-cyan)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '0.69rem', fontWeight: '800', color: 'var(--text-muted)' }}>
                            {data?.is_single_day ? 'DAILY LANDED SUPPLY' : 'TOTAL LANDED SUPPLY'}
                        </span>
                        {summary.previous_period_kg > 0 && (
                            <span style={{
                                padding: '2px 7px',
                                borderRadius: '999px',
                                fontSize: '0.67rem',
                                fontWeight: '800',
                                background: summary.change_pct >= 0 ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                                color: summary.change_pct >= 0 ? '#059669' : '#dc2626'
                            }}>
                                {summary.change_pct >= 0 ? '+' : ''}{summary.change_pct}% vs prev
                            </span>
                        )}
                    </div>
                    <h2 style={{ margin: '8px 0 4px', fontSize: '1.85rem', color: 'var(--primary-navy)' }}>
                        {Number(summary.total_volume_mt || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span style={{ fontSize: '0.9rem', color: 'var(--accent-cyan)' }}>M.T.</span>
                    </h2>
                    <p style={{ margin: 0, fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                        {Number(summary.total_volume_kg || 0).toLocaleString()} kg
                        {!data?.is_single_day && summary.active_days > 0
                            ? ` • Avg ${Number(summary.avg_daily_kg || 0).toLocaleString()} kg/day`
                            : ''}
                    </p>
                </Card>

                {/* KPI 2: Lucena City Target Coverage */}
                <Card interactive style={{ borderTop: `4px solid ${coverageBadge.color}`, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '0.69rem', fontWeight: '800', color: 'var(--text-muted)' }}>
                            LUCENA TARGET COVERAGE
                        </span>
                        <span style={{
                            padding: '2px 7px',
                            borderRadius: '999px',
                            fontSize: '0.65rem',
                            fontWeight: '800',
                            background: coverageBadge.bg,
                            color: coverageBadge.color
                        }}>
                            {coverageBadge.label}
                        </span>
                    </div>
                    <h2 style={{ margin: '8px 0 4px', fontSize: '1.85rem', color: coverageBadge.color }}>
                        {Number(summary.sufficiency_pct || 0).toFixed(1)}%
                    </h2>
                    <p style={{ margin: 0, fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                        Target: {Number(summary.period_target_kg || DAILY_TARGET_KG).toLocaleString()} kg ({DAILY_TARGET_KG.toLocaleString()} kg/day)
                    </p>
                </Card>

                {/* KPI 3: Unloadings & Species */}
                <Card interactive style={{ borderTop: '4px solid #6366f1', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '0.69rem', fontWeight: '800', color: 'var(--text-muted)' }}>
                        OFFICIAL UNLOADINGS &amp; SPECIES
                    </span>
                    <h2 style={{ margin: '8px 0 4px', fontSize: '1.85rem', color: 'var(--text-main)' }}>
                        {Number(summary.total_unloadings || 0).toLocaleString()}{' '}
                        <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                            logs • {summary.unique_species_count || 0} species
                        </span>
                    </h2>
                    <p style={{ margin: 0, fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                        Saltwater {summary.saltwater_pct || 0}% • Freshwater {summary.freshwater_pct || 0}%
                        {(summary.cancelled_count > 0 || summary.pending_count > 0) && canManage
                            ? ` • ${summary.pending_count} pending / ${summary.cancelled_count} cancelled`
                            : ''}
                    </p>
                </Card>

                {/* KPI 4: Leading Species & Primary Origin */}
                <Card interactive style={{ borderTop: '4px solid var(--safety-orange)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '0.69rem', fontWeight: '800', color: 'var(--text-muted)' }}>
                        TOP SPECIES &amp; SUPPLY ORIGIN
                    </span>
                    <h2 style={{
                        margin: '8px 0 4px',
                        fontSize: '1.35rem',
                        color: 'var(--primary-navy)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                    }}>
                        {summary.top_species ? summary.top_species.name : 'No Landings Recorded'}
                    </h2>
                    <p style={{ margin: 0, fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                        {summary.top_species
                            ? `${Number(summary.top_species.volume_kg).toLocaleString()} kg (${summary.top_species.share_pct}%) • Top Ground: ${summary.top_origin?.name || 'Tayabas Bay'}`
                            : 'Select another date or encode supply'}
                    </p>
                </Card>
            </div>

            {/* VIEW SWITCHER TABS */}
            <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px',
                marginBottom: '16px'
            }}>
                <div className="mobile-scroll-tabs" style={{ display: 'flex', gap: '8px' }}>
                    {!data?.is_single_day && (
                        <button
                            type="button"
                            onClick={() => setActiveView('daily')}
                            style={{
                                padding: '9px 16px',
                                borderRadius: '8px',
                                border: activeView === 'daily' ? '1px solid var(--accent-cyan)' : '1px solid var(--border-industrial)',
                                background: activeView === 'daily' ? 'rgba(14, 165, 233, 0.1)' : '#ffffff',
                                color: activeView === 'daily' ? '#0369a1' : 'var(--text-muted)',
                                fontSize: '0.78rem',
                                fontWeight: '800',
                                cursor: 'pointer',
                                whiteSpace: 'nowrap'
                            }}
                        >
                            Day-by-Day Supply ({dailyRecords.length})
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setActiveView('species')}
                        style={{
                            padding: '9px 16px',
                            borderRadius: '8px',
                            border: activeView === 'species' ? '1px solid var(--accent-cyan)' : '1px solid var(--border-industrial)',
                            background: activeView === 'species' ? 'rgba(14, 165, 233, 0.1)' : '#ffffff',
                            color: activeView === 'species' ? '#0369a1' : 'var(--text-muted)',
                            fontSize: '0.78rem',
                            fontWeight: '800',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                        }}
                    >
                        Species &amp; Origin Breakdown ({speciesBreakdown.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveView('entries')}
                        style={{
                            padding: '9px 16px',
                            borderRadius: '8px',
                            border: activeView === 'entries' ? '1px solid var(--accent-cyan)' : '1px solid var(--border-industrial)',
                            background: activeView === 'entries' ? 'rgba(14, 165, 233, 0.1)' : '#ffffff',
                            color: activeView === 'entries' ? '#0369a1' : 'var(--text-muted)',
                            fontSize: '0.78rem',
                            fontWeight: '800',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                        }}
                    >
                        Unloading Ledger ({data?.entries_total_count || 0})
                    </button>
                </div>

                {!data?.is_single_day && activeView === 'daily' && (
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                        Tip: Click any date row or bar to inspect that single day's exact breakdown
                    </span>
                )}
            </div>

            {/* =================================================================
                VIEW 1: DAY-BY-DAY SUPPLY CHART + DAILY VOLUME TABLE
            ================================================================= */}
            {activeView === 'daily' && !data?.is_single_day && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    <Card title="DAILY PORT FISH SUPPLY VOLUME VS. LUCENA TARGET (28,160 KG/DAY)">
                        {dailyChart.length > 0 ? (
                            <div style={{ height: isMobile ? '240px' : '290px', width: '100%' }}>
                                <ResponsiveContainer>
                                    <BarChart
                                        data={dailyChart}
                                        margin={{ top: 12, right: 20, left: 4, bottom: 4 }}
                                        onClick={(state) => {
                                            if (state && state.activePayload && state.activePayload[0]?.payload?.date) {
                                                handleDrillIntoDate(state.activePayload[0].payload.date);
                                            }
                                        }}
                                    >
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-industrial)" />
                                        <XAxis dataKey="short_date" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                                        <YAxis tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                                        <Tooltip
                                            formatter={(value) => [`${Number(value).toLocaleString()} kg (${(Number(value) / 1000).toFixed(2)} M.T.)`, 'Daily Supply']}
                                            labelFormatter={(label, payload) => {
                                                const row = payload?.[0]?.payload;
                                                return row ? `${row.date} (${row.day_name}) — ${row.unloadings_count} unloadings` : label;
                                            }}
                                            contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-industrial)', borderRadius: '8px' }}
                                        />
                                        <ReferenceLine
                                            y={DAILY_TARGET_KG}
                                            stroke="#f59e0b"
                                            strokeDasharray="5 5"
                                            strokeWidth={2}
                                            label={{ value: '28.16 M.T. Daily Target', position: 'insideTopRight', fill: '#b45309', fontSize: 11, fontWeight: 700 }}
                                        />
                                        <Bar dataKey="total_kg" radius={[5, 5, 0, 0]} cursor="pointer">
                                            {dailyChart.map((entry, index) => (
                                                <Cell
                                                    key={`cell-${index}`}
                                                    fill={entry.sufficiency_pct >= 100 ? '#10b981' : entry.sufficiency_pct >= 70 ? '#0ea5e9' : '#f59e0b'}
                                                />
                                            ))}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        ) : (
                            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                                No daily supply records found in this date range.
                            </div>
                        )}
                    </Card>

                    <Card title="DAY-BY-DAY SUPPLY RECORDS TABLE">
                        <div className="table-responsive" style={{ border: 'none' }}>
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Date</th>
                                        <th>Unloadings</th>
                                        <th>Species</th>
                                        <th>Total Supply (kg)</th>
                                        <th>Metric Tons</th>
                                        <th>vs. Daily Target</th>
                                        <th>Day-over-Day</th>
                                        <th>Top Landed Species</th>
                                        <th>Inspect</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {dailyRecords.length > 0 ? dailyRecords.map(row => {
                                        const stColor = row.status === 'Sufficient' ? '#059669' : row.status === 'Moderate' ? '#d97706' : '#dc2626';
                                        const stBg = row.status === 'Sufficient' ? 'rgba(16, 185, 129, 0.12)' : row.status === 'Moderate' ? 'rgba(245, 158, 11, 0.14)' : 'rgba(239, 68, 68, 0.12)';
                                        return (
                                            <tr
                                                key={row.date}
                                                className="table-row-hover"
                                                onClick={() => handleDrillIntoDate(row.date)}
                                                style={{ cursor: 'pointer' }}
                                            >
                                                <td style={{ fontWeight: '800', color: 'var(--primary-navy)', whiteSpace: 'nowrap' }}>
                                                    {row.date}{' '}
                                                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                                                        ({row.day_name})
                                                    </span>
                                                </td>
                                                <td style={{ fontWeight: '700' }}>{row.unloadings_count.toLocaleString()}</td>
                                                <td>{row.species_count}</td>
                                                <td style={{ fontWeight: '800', color: 'var(--primary-navy)', whiteSpace: 'nowrap' }}>
                                                    {row.total_kg.toLocaleString()} kg
                                                </td>
                                                <td style={{ fontWeight: '700', color: '#0369a1', whiteSpace: 'nowrap' }}>
                                                    {row.total_mt.toFixed(2)} M.T.
                                                </td>
                                                <td style={{ whiteSpace: 'nowrap' }}>
                                                    <span style={{
                                                        padding: '3px 8px',
                                                        borderRadius: '999px',
                                                        fontSize: '0.7rem',
                                                        fontWeight: '800',
                                                        background: stBg,
                                                        color: stColor
                                                    }}>
                                                        {row.sufficiency_pct}% • {row.status}
                                                    </span>
                                                </td>
                                                <td style={{ whiteSpace: 'nowrap', fontWeight: '700', fontSize: '0.78rem' }}>
                                                    {row.vs_prev_day_pct === null || row.vs_prev_day_pct === undefined ? (
                                                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                                                    ) : (
                                                        <span style={{ color: row.vs_prev_day_pct >= 0 ? '#059669' : '#dc2626' }}>
                                                            {row.vs_prev_day_pct >= 0 ? '+' : ''}{row.vs_prev_day_pct}%
                                                        </span>
                                                    )}
                                                </td>
                                                <td>
                                                    <span style={{ fontWeight: '700', color: 'var(--text-main)' }}>{row.top_species}</span>{' '}
                                                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                                        ({Number(row.top_species_kg).toLocaleString()} kg)
                                                    </span>
                                                </td>
                                                <td>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleDrillIntoDate(row.date);
                                                        }}
                                                        style={{
                                                            padding: '5px 10px',
                                                            borderRadius: '6px',
                                                            border: '1px solid var(--accent-cyan)',
                                                            background: 'rgba(14, 165, 233, 0.08)',
                                                            color: '#0369a1',
                                                            fontSize: '0.72rem',
                                                            fontWeight: '800',
                                                            cursor: 'pointer'
                                                        }}
                                                    >
                                                        Details →
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    }) : (
                                        <tr>
                                            <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                                                No daily supply records found matching your filters.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                </div>
            )}

            {/* =================================================================
                VIEW 2: SPECIES & FISHING GROUND / ORIGIN BREAKDOWN
            ================================================================= */}
            {(activeView === 'species' || (activeView === 'daily' && data?.is_single_day)) && (
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? '1fr' : '1.45fr 1fr',
                    gap: '20px',
                    alignItems: 'start'
                }}>
                    <Card title={`SPECIES VOLUME BREAKDOWN (${speciesBreakdown.length} SPECIES)`}>
                        <div className="table-responsive" style={{ border: 'none' }}>
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>#</th>
                                        <th>Species</th>
                                        <th>Habitat</th>
                                        <th>Unloadings</th>
                                        <th>Volume (kg)</th>
                                        <th>Share</th>
                                        <th>Primary Origin</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {speciesBreakdown.length > 0 ? speciesBreakdown.map(sp => (
                                        <tr key={sp.fish_id} className="table-row-hover">
                                            <td style={{ fontWeight: '800', color: 'var(--text-muted)' }}>{sp.rank}</td>
                                            <td style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>
                                                <div>{sp.fish_name}</div>
                                                <div style={{
                                                    marginTop: '4px',
                                                    height: '5px',
                                                    width: '110px',
                                                    background: '#e2e8f0',
                                                    borderRadius: '999px',
                                                    overflow: 'hidden'
                                                }}>
                                                    <div style={{
                                                        width: `${Math.min(100, Math.max(4, sp.share_pct * 2.5))}%`,
                                                        height: '100%',
                                                        background: sp.category === 'freshwater' ? '#10b981' : '#0ea5e9',
                                                        borderRadius: '999px'
                                                    }} />
                                                </div>
                                            </td>
                                            <td>
                                                <span style={{
                                                    padding: '2px 7px',
                                                    borderRadius: '4px',
                                                    fontSize: '0.67rem',
                                                    fontWeight: '800',
                                                    textTransform: 'uppercase',
                                                    background: sp.category === 'freshwater' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(14, 165, 233, 0.12)',
                                                    color: sp.category === 'freshwater' ? '#059669' : '#0369a1'
                                                }}>
                                                    {sp.category}
                                                </span>
                                            </td>
                                            <td style={{ fontWeight: '700' }}>{sp.unloadings_count.toLocaleString()}</td>
                                            <td style={{ fontWeight: '800', color: 'var(--primary-navy)', whiteSpace: 'nowrap' }}>
                                                {sp.volume_kg.toLocaleString()} kg
                                                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                                                    {sp.volume_mt.toFixed(2)} M.T.
                                                </div>
                                            </td>
                                            <td style={{ fontWeight: '800', color: '#0369a1' }}>{sp.share_pct}%</td>
                                            <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                                                {sp.top_origin}
                                            </td>
                                        </tr>
                                    )) : (
                                        <tr>
                                            <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                                                No species landings recorded for this period.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Card>

                    <Card title={`SUPPLY BY FISHING GROUND / ORIGIN (${originBreakdown.length})`}>
                        {originBreakdown.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                {originBreakdown.map((orig, idx) => (
                                    <div key={orig.origin} style={{
                                        padding: '10px 12px',
                                        borderRadius: '8px',
                                        background: idx === 0 ? 'rgba(14, 165, 233, 0.06)' : '#f8fafc',
                                        border: `1px solid ${idx === 0 ? 'rgba(14, 165, 233, 0.35)' : 'var(--border-industrial)'}`
                                    }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px', gap: '8px' }}>
                                            <span style={{ fontWeight: '800', fontSize: '0.84rem', color: 'var(--primary-navy)' }}>
                                                {idx + 1}. {orig.origin}
                                            </span>
                                            <span style={{ fontWeight: '800', fontSize: '0.82rem', color: '#0369a1', whiteSpace: 'nowrap' }}>
                                                {orig.volume_kg.toLocaleString()} kg ({orig.share_pct}%)
                                            </span>
                                        </div>
                                        <div style={{ height: '6px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden', marginBottom: '5px' }}>
                                            <div style={{
                                                width: `${Math.min(100, Math.max(3, orig.share_pct))}%`,
                                                height: '100%',
                                                background: idx === 0 ? '#0ea5e9' : '#64748b',
                                                borderRadius: '999px'
                                            }} />
                                        </div>
                                        <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                                            {orig.volume_mt.toFixed(2)} M.T. • {orig.unloadings_count.toLocaleString()} unloading(s)
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                                No origin breakdown available for the selected date.
                            </div>
                        )}
                    </Card>
                </div>
            )}

            {/* =================================================================
                VIEW 3: INDIVIDUAL UNLOADING ENTRIES (AUDIT LEDGER + EDIT/DELETE)
            ================================================================= */}
            {activeView === 'entries' && (
                <Card
                    title={
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '8px' }}>
                            <span>INDIVIDUAL PORT UNLOADING ENTRIES ({data?.entries_total_count || 0})</span>
                            {data?.entries_truncated && (
                                <span style={{ fontSize: '0.71rem', color: '#b45309', fontWeight: '700' }}>
                                    Showing latest {entries.length} of {data.entries_total_count} entries (filter by date or species to narrow down)
                                </span>
                            )}
                        </div>
                    }
                >
                    <div className="table-responsive" style={{ border: 'none' }}>
                        <table className="table">
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Species</th>
                                    <th>Vessel / Supplier</th>
                                    <th>Origin</th>
                                    <th>Volume (kg)</th>
                                    <th>Allocation</th>
                                    <th>Status</th>
                                    <th>Logged By</th>
                                    {canManage && <th>Actions</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {entries.length > 0 ? entries.map(item => {
                                    const st = (item.delivery_status || 'delivered').toLowerCase();
                                    const badge = st === 'delivered'
                                        ? { bg: 'rgba(16, 185, 129, 0.12)', color: '#059669', label: 'DELIVERED' }
                                        : st === 'pending'
                                            ? { bg: 'rgba(245, 158, 11, 0.15)', color: '#d97706', label: 'PENDING' }
                                            : { bg: 'rgba(239, 68, 68, 0.12)', color: '#dc2626', label: 'CANCELLED' };

                                    return (
                                        <tr key={item.id} className="table-row-hover">
                                            <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)' }}>
                                                {item.delivery_date}
                                            </td>
                                            <td style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>
                                                {item.fish_name}
                                                {item.remarks && (
                                                    <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)', fontWeight: '500', maxWidth: '210px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={item.remarks}>
                                                        {item.remarks}
                                                    </div>
                                                )}
                                            </td>
                                            <td>
                                                <div style={{ fontWeight: '700', fontSize: '0.8rem' }}>{item.boat_name || 'Port Carrier'}</div>
                                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{item.supplier_name || ''}</div>
                                            </td>
                                            <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                                                {item.origin || 'Tayabas Bay'}
                                            </td>
                                            <td style={{
                                                fontWeight: '800',
                                                color: st === 'cancelled' ? 'var(--text-muted)' : 'var(--success-green)',
                                                textDecoration: st === 'cancelled' ? 'line-through' : 'none',
                                                whiteSpace: 'nowrap'
                                            }}>
                                                +{Number(item.quantity).toLocaleString()} kg
                                            </td>
                                            <td style={{ fontSize: '0.76rem', color: 'var(--text-main)' }}>
                                                {item.retailer_name || 'General Market Pool'}
                                            </td>
                                            <td>
                                                <span style={{
                                                    padding: '3px 8px',
                                                    borderRadius: '999px',
                                                    fontSize: '0.66rem',
                                                    fontWeight: '800',
                                                    background: badge.bg,
                                                    color: badge.color
                                                }}>
                                                    {badge.label}
                                                </span>
                                            </td>
                                            <td>
                                                <div style={{ fontWeight: '700', fontSize: '0.76rem', color: '#0f172a' }}>
                                                    {item.recorded_by_name || 'Port Staff'}
                                                </div>
                                                <span style={{
                                                    display: 'inline-block',
                                                    marginTop: '2px',
                                                    padding: '1px 6px',
                                                    borderRadius: '4px',
                                                    fontSize: '0.62rem',
                                                    fontWeight: '700',
                                                    textTransform: 'uppercase',
                                                    background: (item.recorded_by_role || '').toLowerCase() === 'admin' ? '#e0f2fe' : '#f1f5f9',
                                                    color: (item.recorded_by_role || '').toLowerCase() === 'admin' ? '#0369a1' : '#475569'
                                                }}>
                                                    {item.recorded_by_role || 'Staff'}
                                                </span>
                                            </td>
                                            {canManage && (
                                                <td style={{ whiteSpace: 'nowrap' }}>
                                                    <div style={{ display: 'flex', gap: '6px' }}>
                                                        <button
                                                            type="button"
                                                            onClick={() => openEditModal(item)}
                                                            style={{
                                                                padding: '4px 9px',
                                                                borderRadius: '5px',
                                                                border: '1px solid #cbd5e1',
                                                                background: '#ffffff',
                                                                color: '#0f172a',
                                                                fontSize: '0.72rem',
                                                                fontWeight: '700',
                                                                cursor: 'pointer'
                                                            }}
                                                        >
                                                            Edit
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteEntry(item)}
                                                            style={{
                                                                padding: '4px 9px',
                                                                borderRadius: '5px',
                                                                border: 'none',
                                                                background: 'rgba(239, 68, 68, 0.12)',
                                                                color: '#dc2626',
                                                                fontSize: '0.72rem',
                                                                fontWeight: '700',
                                                                cursor: 'pointer'
                                                            }}
                                                        >
                                                            Delete
                                                        </button>
                                                    </div>
                                                </td>
                                            )}
                                        </tr>
                                    );
                                }) : (
                                    <tr>
                                        <td colSpan={canManage ? 9 : 8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                                            No individual unloading records found for the selected filters.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </Card>
            )}

            {/* EDIT SUPPLY ENTRY MODAL (ADMIN / STAFF) */}
            {editingEntry && (
                <div style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(15, 23, 42, 0.6)',
                    backdropFilter: 'blur(4px)',
                    zIndex: 1100,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '18px'
                }}>
                    <Card style={{ maxWidth: '540px', width: '100%', borderTop: '4px solid var(--accent-cyan)', maxHeight: '92vh', overflowY: 'auto' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                            <h3 style={{ margin: 0, color: 'var(--primary-navy)', fontSize: '1.1rem' }}>
                                Edit Supply Entry #{editingEntry.id}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setEditingEntry(null)}
                                style={{ background: 'transparent', border: 'none', fontSize: '1.1rem', cursor: 'pointer', color: 'var(--text-muted)' }}
                            >
                                ✕
                            </button>
                        </div>

                        <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '5px' }}>
                                    FISH SPECIES *
                                </label>
                                <select
                                    required
                                    value={editForm.fish}
                                    onChange={(e) => setEditForm({ ...editForm, fish: e.target.value })}
                                >
                                    <option value="">Select species...</option>
                                    {fishes.map(f => (
                                        <option key={f.id} value={f.id}>{f.fish_name}</option>
                                    ))}
                                </select>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '5px' }}>
                                        SUPPLY VOLUME (KG) *
                                    </label>
                                    <input
                                        type="number"
                                        min="1"
                                        required
                                        value={editForm.quantity}
                                        onChange={(e) => setEditForm({ ...editForm, quantity: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '5px' }}>
                                        UNLOADING DATE *
                                    </label>
                                    <input
                                        type="date"
                                        required
                                        value={editForm.delivery_date}
                                        onChange={(e) => setEditForm({ ...editForm, delivery_date: e.target.value })}
                                    />
                                </div>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '5px' }}>
                                        VESSEL / SUPPLIER
                                    </label>
                                    <select
                                        value={editForm.supply_source}
                                        onChange={(e) => setEditForm({ ...editForm, supply_source: e.target.value })}
                                    >
                                        <option value="">General Port Unloading</option>
                                        {suppliers.map(s => (
                                            <option key={s.id} value={s.id}>{s.boat_name || s.supplier_name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '5px' }}>
                                        STATUS *
                                    </label>
                                    <select
                                        value={editForm.delivery_status}
                                        onChange={(e) => setEditForm({ ...editForm, delivery_status: e.target.value })}
                                    >
                                        <option value="delivered">Delivered (Counted in Port Supply)</option>
                                        <option value="pending">Pending</option>
                                        <option value="cancelled">Cancelled (Excluded from Supply)</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '5px' }}>
                                    DESTINATION STALL ALLOCATION
                                </label>
                                <select
                                    value={editForm.retailer}
                                    onChange={(e) => setEditForm({ ...editForm, retailer: e.target.value })}
                                >
                                    <option value="">General Market Pool (Wholesale / Unassigned)</option>
                                    {retailers.map(r => (
                                        <option key={r.id} value={r.id}>{r.business_name} (Stall {r.stall_number})</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '5px' }}>
                                    REMARKS / NOTES
                                </label>
                                <input
                                    type="text"
                                    value={editForm.remarks}
                                    onChange={(e) => setEditForm({ ...editForm, remarks: e.target.value })}
                                    placeholder="Optional unloading note..."
                                />
                            </div>

                            <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
                                <button
                                    type="submit"
                                    disabled={savingEdit}
                                    className="btn-primary"
                                    style={{ flex: 1, padding: '11px' }}
                                >
                                    {savingEdit ? 'Saving...' : 'Save Changes'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setEditingEntry(null)}
                                    style={{
                                        flex: 1,
                                        padding: '11px',
                                        background: '#ffffff',
                                        border: '1px solid var(--border-industrial)',
                                        borderRadius: 'var(--radius-sm)',
                                        color: 'var(--text-muted)',
                                        fontWeight: '700',
                                        cursor: 'pointer'
                                    }}
                                >
                                    Cancel
                                </button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}
        </div>
    );
};

export default SupplyRecords;
