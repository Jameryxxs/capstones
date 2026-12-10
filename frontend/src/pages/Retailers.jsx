import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Card from '../components/Card';
import api, { getUserRole, getWsUrl } from '../api';
import Table from '../components/Table';
import LoadingSpinner from '../components/LoadingSpinner';

const ALL_STALL_CODES = Array.from({ length: 30 }, (_, i) => `F${(i + 1).toString().padStart(2, '0')}`);

const Retailers = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const role = getUserRole() || 'guest';
    const canEdit = role === 'admin' || role === 'staff';
    const [retailers, setRetailers] = useState([]);
    const [suppliers, setSuppliers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('suppliers'); // 'suppliers' or 'retailers'
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'inactive'
    const [editingRetailer, setEditingRetailer] = useState(null);
    const [editError, setEditError] = useState('');
    const [historyRetailer, setHistoryRetailer] = useState(null);
    const [vacatingRetailer, setVacatingRetailer] = useState(null);
    const [vacateReason, setVacateReason] = useState('Lease Permit Expired');
    const [vacateBusy, setVacateBusy] = useState(false);
    const [actionBanner, setActionBanner] = useState('');
    const [editFormData, setEditFormData] = useState({
        business_name: '',
        owner_name: '',
        stall_number: '',
        contact_number: '',
        status: 'Active',
        record_transfer: false,
        transfer_reason: 'Voluntary Turn-over to New Operator'
    });

    const refreshRetailers = useCallback(async () => {
        try {
            const res = await api.get('retailers/');
            setRetailers(res.data || []);
        } catch (err) {
            console.error('Error refreshing retailers:', err);
        }
    }, []);

    const handleEditClick = (retailer) => {
        setEditError('');
        setEditingRetailer(retailer);
        setEditFormData({
            business_name: retailer.business_name || '',
            owner_name: retailer.owner_name || '',
            stall_number: retailer.stall_number || '',
            contact_number: retailer.contact_number || '',
            status: retailer.status || 'Active',
            record_transfer: false,
            transfer_reason: 'Voluntary Turn-over to New Operator'
        });
    };

    const handleUpdateRetailer = async (e) => {
        e.preventDefault();
        setEditError('');
        try {
            await api.patch(`retailers/${editingRetailer.id}/`, editFormData);
            await refreshRetailers();
            setEditingRetailer(null);
        } catch (error) {
            console.error("Error updating retailer:", error);
            setEditError(
                error.response?.data?.error ||
                error.response?.data?.detail ||
                "Failed to update retailer profile."
            );
        }
    };

    const handleConfirmVacate = async () => {
        if (!vacatingRetailer) return;
        setVacateBusy(true);
        try {
            const res = await api.post(`retailers/${vacatingRetailer.id}/vacate/`, {
                reason: vacateReason
            });
            setVacatingRetailer(null);
            setActionBanner(res.data?.message || `Stall ${vacatingRetailer.stall_number} is now vacant.`);
            setTimeout(() => setActionBanner(''), 6000);
            await refreshRetailers();
        } catch (error) {
            console.error("Error vacating stall:", error);
            alert(error.response?.data?.error || "Failed to make stall vacant.");
        } finally {
            setVacateBusy(false);
        }
    };

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        window.addEventListener('resize', handleResize);

        const fetchData = async () => {
            try {
                const [retailerRes, supplierRes] = await Promise.all([
                    api.get('retailers/'),
                    api.get('supply-sources/')
                ]);
                setRetailers(retailerRes.data);
                setSuppliers(supplierRes.data);
                if (location.state?.editStall && (role === 'admin' || role === 'staff')) {
                    setActiveTab('retailers');
                    const target = retailerRes.data.find(
                        r => r.stall_number === location.state.editStall || r.id === location.state.editStall
                    );
                    if (target) {
                        handleEditClick(target);
                    }
                }
                setLoading(false);
            } catch (err) {
                console.error(err);
                setLoading(false);
            }
        };

        fetchData();

        let socket;
        try {
            socket = new WebSocket(getWsUrl());
            socket.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    if (data.type === 'STALL_UPDATE') {
                        refreshRetailers();
                    }
                } catch (e) {
                    console.error('Directory WS parse error:', e);
                }
            };
        } catch (wsErr) {
            console.error('Directory WS error:', wsErr);
        }

        return () => {
            window.removeEventListener('resize', handleResize);
            if (socket && socket.readyState === 1) socket.close();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const stallSummary = useMemo(() => {
        const occupiedMap = {};
        retailers.forEach((r) => {
            if ((r.status || '').toLowerCase() === 'active') {
                const code = (r.stall_number || '').trim().toUpperCase();
                if (ALL_STALL_CODES.includes(code) && !occupiedMap[code]) {
                    occupiedMap[code] = r;
                }
            }
        });
        const vacantCodes = ALL_STALL_CODES.filter((code) => !occupiedMap[code]);
        return {
            occupiedMap,
            occupiedCount: ALL_STALL_CODES.length - vacantCodes.length,
            vacantCodes
        };
    }, [retailers]);

    const retailerColumns = [
        {
            header: 'Stall #',
            accessor: 'stall_number',
            render: (row) => (
                <button
                    type="button"
                    title="Click to locate this stall on the Floor Plan Map"
                    onClick={() => navigate('/market-map', { state: { highlightStall: row.stall_number, businessName: row.business_name, retailerId: row.id } })}
                    style={{
                        fontWeight: '800',
                        color: '#0369a1',
                        background: '#f0f9ff',
                        border: '1px solid #bae6fd',
                        padding: '3px 9px',
                        borderRadius: '4px',
                        fontSize: '0.78rem',
                        cursor: 'pointer'
                    }}
                >
                    {row.stall_number} ↗
                </button>
            )
        },
        { header: 'Business Name', accessor: 'business_name' },
        {
            header: 'Current Owner',
            accessor: 'owner_name',
            render: (row) => (
                <div>
                    <div style={{ fontWeight: '700', color: '#0f172a' }}>{row.owner_name || 'Verified Operator'}</div>
                    <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                        Since {row.registration_date || '2024'}
                    </div>
                </div>
            )
        },
        { header: 'Contact', accessor: 'contact_number' },
        { 
            header: 'Status', 
            accessor: 'status',
            render: (row) => (
                <span style={{ 
                    color: row.status === 'Active' ? 'var(--success-green)' : '#64748b',
                    fontWeight: 'bold',
                    fontSize: '0.75rem'
                }}>
                    {row.status === 'Active' ? 'ACTIVE' : row.status === 'Inactive' ? 'VACATED / INACTIVE' : row.status.toUpperCase()}
                </span>
            )
        },
        {
            header: 'Stall History & Actions',
            render: (row) => {
                const pastCount = Array.isArray(row.ownership_history) ? row.ownership_history.length : 0;
                const isActiveRow = (row.status || '').toLowerCase() === 'active';
                return (
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            onClick={() => setHistoryRetailer(row)}
                            style={{
                                padding: '5px 10px',
                                background: '#f8fafc',
                                border: '1px solid #cbd5e1',
                                color: '#1e293b',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontSize: '0.74rem',
                                fontWeight: '700'
                            }}
                        >
                            View History ({pastCount})
                        </button>
                        {canEdit && (
                            <button 
                                type="button"
                                onClick={() => handleEditClick(row)}
                                style={{
                                    padding: '5px 10px',
                                    background: 'transparent',
                                    border: '1px solid var(--accent-cyan)',
                                    color: 'var(--accent-cyan)',
                                    borderRadius: '4px',
                                    cursor: 'pointer',
                                    fontSize: '0.74rem',
                                    fontWeight: '700'
                                }}
                            >
                                {isActiveRow ? 'Edit' : 'Reactivate / Edit'}
                            </button>
                        )}
                        {canEdit && isActiveRow && (
                            <button
                                type="button"
                                onClick={() => navigate('/my-stall', {
                                    state: {
                                        retailerId: row.id,
                                        stallNumber: row.stall_number
                                    }
                                })}
                                style={{
                                    padding: '5px 10px',
                                    background: 'var(--primary-navy)',
                                    border: '1px solid var(--primary-navy)',
                                    color: '#ffffff',
                                    borderRadius: '4px',
                                    cursor: 'pointer',
                                    fontSize: '0.74rem',
                                    fontWeight: '700'
                                }}
                            >
                                Manage Fish
                            </button>
                        )}
                        {canEdit && isActiveRow && (
                            <button
                                type="button"
                                onClick={() => {
                                    setVacateReason('Lease Permit Expired');
                                    setVacatingRetailer(row);
                                }}
                                style={{
                                    padding: '5px 10px',
                                    background: '#fef2f2',
                                    border: '1px solid #fca5a5',
                                    color: '#b91c1c',
                                    borderRadius: '4px',
                                    cursor: 'pointer',
                                    fontSize: '0.74rem',
                                    fontWeight: '700'
                                }}
                            >
                                Make Vacant
                            </button>
                        )}
                    </div>
                );
            }
        }
    ];

    const supplierColumns = [
        { header: 'Vessel/Boat Name', accessor: 'boat_name' },
        { header: 'Supplier Name', accessor: 'supplier_name' },
        { 
            header: 'Status', 
            accessor: 'status',
            render: (row) => (
                <span style={{ 
                    padding: '4px 8px',
                    borderRadius: '12px',
                    fontSize: '0.7rem',
                    fontWeight: 'bold',
                    background: row.status === 'docked' ? 'rgba(46, 204, 113, 0.2)' : 'rgba(52, 152, 219, 0.2)',
                    color: row.status === 'docked' ? '#2ecc71' : '#3498db',
                    border: `1px solid ${row.status === 'docked' ? '#2ecc71' : '#3498db'}`
                }}>
                    {row.status.replace('_', ' ').toUpperCase()}
                </span>
            )
        },
        { header: 'Contact', accessor: 'contact_number' },
    ];

    const filteredRetailers = retailers.filter(r => {
        const isActive = (r.status || '').toLowerCase() === 'active';
        if (statusFilter === 'active' && !isActive) return false;
        if (statusFilter === 'inactive' && isActive) return false;
        const q = searchQuery.toLowerCase();
        const matchesCurrent =
            (r.business_name || '').toLowerCase().includes(q) ||
            (r.stall_number || '').toLowerCase().includes(q) ||
            (r.owner_name || '').toLowerCase().includes(q);
        const matchesHistory = Array.isArray(r.ownership_history) && r.ownership_history.some(
            h =>
                (h.previous_owner_name || '').toLowerCase().includes(q) ||
                (h.previous_business_name || '').toLowerCase().includes(q)
        );
        return matchesCurrent || matchesHistory;
    });

    const filteredSuppliers = suppliers.filter(s => 
        (s.supplier_name || '').toLowerCase().includes(searchQuery.toLowerCase()) || 
        (s.boat_name || '').toLowerCase().includes(searchQuery.toLowerCase())
    );

    if (loading) return <LoadingSpinner size="60px" />;

    return (
        <div className="page-fade-in">
            <div style={{ marginBottom: '30px' }}>
                <h1 style={{ margin: 0, color: 'var(--primary-navy)', fontSize: isMobile ? '1.5rem' : '2.2rem' }}>
                    Port Directory
                </h1>
                <p style={{ color: 'var(--text-muted)' }}>Verified registry of fishing vessels, market stalls, and stall ownership history</p>
            </div>

            {/* TAB SELECTOR & SEARCH */}
            <div style={{ 
                display: 'flex', 
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '15px', 
                marginBottom: '20px',
                borderBottom: '1px solid var(--border-industrial)',
                paddingBottom: '10px'
            }}>
                <div style={{ display: 'flex', gap: '10px' }}>
                    <button 
                        onClick={() => setActiveTab('suppliers')}
                        style={{
                            padding: '10px 20px',
                            background: activeTab === 'suppliers' ? 'var(--accent-cyan)' : 'transparent',
                            color: activeTab === 'suppliers' ? 'var(--bg-main)' : 'var(--text-muted)',
                            border: activeTab === 'suppliers' ? 'none' : '1px solid var(--border-industrial)',
                            borderRadius: 'var(--radius-sm)',
                            fontWeight: 'bold',
                            cursor: 'pointer',
                            transition: 'all 0.3s ease'
                        }}
                    >
                        SUPPLIERS (VESSELS)
                    </button>
                    <button 
                        onClick={() => setActiveTab('retailers')}
                        style={{
                            padding: '10px 20px',
                            background: activeTab === 'retailers' ? 'var(--accent-cyan)' : 'transparent',
                            color: activeTab === 'retailers' ? 'var(--bg-main)' : 'var(--text-muted)',
                            border: activeTab === 'retailers' ? 'none' : '1px solid var(--border-industrial)',
                            borderRadius: 'var(--radius-sm)',
                            fontWeight: 'bold',
                            cursor: 'pointer',
                            transition: 'all 0.3s ease'
                        }}
                    >
                        RETAILERS (STALLS)
                    </button>
                </div>
                
                <div style={{ flex: '1 1 220px', maxWidth: '340px' }}>
                    <input 
                        type="text" 
                        placeholder={activeTab === 'suppliers' ? "Search vessels or suppliers..." : "Search stall #, current or past owner..."}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        style={{ width: '100%', padding: '10px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)' }}
                    />
                </div>
            </div>

            {actionBanner && (
                <div style={{
                    marginBottom: '16px',
                    padding: '10px 14px',
                    background: '#ecfdf5',
                    border: '1px solid #86efac',
                    borderRadius: '6px',
                    color: '#166534',
                    fontSize: '0.82rem',
                    fontWeight: '700',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px'
                }}>
                    <span>✓ {actionBanner}</span>
                    <button
                        type="button"
                        onClick={() => setActionBanner('')}
                        style={{ background: 'none', border: 'none', color: '#166534', fontWeight: '800', cursor: 'pointer' }}
                    >
                        ✕
                    </button>
                </div>
            )}

            <Card title={activeTab === 'suppliers' ? "ACTIVE SUPPLY VESSELS" : "REGISTERED MARKET STALLS & OWNERSHIP DIRECTORY"}>
                {activeTab === 'suppliers' ? (
                    <Table 
                        columns={supplierColumns} 
                        data={filteredSuppliers} 
                    />
                ) : (
                    <>
                        <div style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '12px',
                            padding: '10px 12px',
                            marginBottom: '14px',
                            background: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            borderRadius: '6px'
                        }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', fontSize: '0.78rem' }}>
                                <span style={{ fontWeight: '800', color: '#0f172a' }}>
                                    Occupied: {stallSummary.occupiedCount} / 30
                                </span>
                                <span style={{ color: '#cbd5e1' }}>|</span>
                                <span style={{ fontWeight: '800', color: stallSummary.vacantCodes.length > 0 ? '#15803d' : '#b91c1c' }}>
                                    Vacant: {stallSummary.vacantCodes.length} / 30
                                </span>
                                {stallSummary.vacantCodes.length > 0 && (
                                    <span style={{ color: '#475569', fontSize: '0.75rem' }}>
                                        ({stallSummary.vacantCodes.join(', ')})
                                    </span>
                                )}
                            </div>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                {[
                                    { key: 'all', label: `All (${retailers.length})` },
                                    { key: 'active', label: `Active (${retailers.filter(r => (r.status || '').toLowerCase() === 'active').length})` },
                                    { key: 'inactive', label: `Vacated (${retailers.filter(r => (r.status || '').toLowerCase() !== 'active').length})` }
                                ].map((f) => (
                                    <button
                                        key={f.key}
                                        type="button"
                                        onClick={() => setStatusFilter(f.key)}
                                        style={{
                                            padding: '4px 10px',
                                            borderRadius: '4px',
                                            fontSize: '0.73rem',
                                            fontWeight: '700',
                                            cursor: 'pointer',
                                            border: statusFilter === f.key ? '1px solid var(--primary-navy)' : '1px solid #cbd5e1',
                                            background: statusFilter === f.key ? 'var(--primary-navy)' : '#ffffff',
                                            color: statusFilter === f.key ? '#ffffff' : '#475569'
                                        }}
                                    >
                                        {f.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <Table 
                            columns={retailerColumns} 
                            data={filteredRetailers} 
                        />
                    </>
                )}
            </Card>

            {/* STALL OWNERSHIP HISTORY MODAL */}
            {historyRetailer && (
                <div
                    onClick={() => setHistoryRetailer(null)}
                    style={{
                        position: 'fixed',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        background: 'rgba(15, 23, 42, 0.5)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '16px',
                        boxSizing: 'border-box',
                        zIndex: 1100
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            borderRadius: '8px',
                            width: '100%',
                            maxWidth: '720px',
                            maxHeight: '85vh',
                            overflowY: 'auto',
                            padding: '22px'
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px', marginBottom: '16px' }}>
                            <div>
                                <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#0f172a', fontWeight: '800' }}>
                                    Stall {historyRetailer.stall_number} — Ownership &amp; Occupancy History
                                </h3>
                                <p style={{ margin: '3px 0 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                                    Complete registry of the current stall holder and previous operators assigned to Stall {historyRetailer.stall_number}.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setHistoryRetailer(null)}
                                style={{
                                    padding: '6px 12px',
                                    fontSize: '0.75rem',
                                    fontWeight: '700',
                                    background: '#f1f5f9',
                                    color: '#334155',
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '4px',
                                    cursor: 'pointer'
                                }}
                            >
                                Close
                            </button>
                        </div>

                        {/* CURRENT STALL OWNER SECTION */}
                        <div style={{
                            padding: '14px 16px',
                            background: '#f8fafc',
                            border: '1px solid #cbd5e1',
                            borderRadius: '6px',
                            marginBottom: '18px'
                        }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                                <span style={{
                                    fontSize: '0.7rem',
                                    fontWeight: '800',
                                    textTransform: 'uppercase',
                                    color: '#15803d',
                                    background: '#dcfce7',
                                    padding: '2px 8px',
                                    borderRadius: '4px',
                                    border: '1px solid #bbf7d0'
                                }}>
                                    Current Stall Holder ({historyRetailer.status})
                                </span>
                                <span style={{ fontSize: '0.75rem', color: '#475569', fontWeight: '600' }}>
                                    Occupied Since: <strong>{historyRetailer.registration_date || '2024'} – Present</strong>
                                </span>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)', gap: '12px', fontSize: '0.82rem' }}>
                                <div>
                                    <div style={{ fontSize: '0.68rem', color: '#64748b', textTransform: 'uppercase', fontWeight: '700' }}>Current Owner Name</div>
                                    <div style={{ fontWeight: '800', color: '#0f172a', marginTop: '2px' }}>{historyRetailer.owner_name || 'Verified Operator'}</div>
                                </div>
                                <div>
                                    <div style={{ fontSize: '0.68rem', color: '#64748b', textTransform: 'uppercase', fontWeight: '700' }}>Business / Stall Name</div>
                                    <div style={{ fontWeight: '700', color: '#0f172a', marginTop: '2px' }}>{historyRetailer.business_name}</div>
                                </div>
                                <div>
                                    <div style={{ fontSize: '0.68rem', color: '#64748b', textTransform: 'uppercase', fontWeight: '700' }}>Contact Number</div>
                                    <div style={{ fontWeight: '600', color: '#334155', marginTop: '2px' }}>{historyRetailer.contact_number}</div>
                                </div>
                            </div>
                        </div>

                        {/* PREVIOUS STALL OWNERS TABLE */}
                        <div>
                            <div style={{ marginBottom: '8px', fontSize: '0.82rem', fontWeight: '700', color: '#1e293b' }}>
                                Previous Stall Owners / Past Occupants ({Array.isArray(historyRetailer.ownership_history) ? historyRetailer.ownership_history.length : 0})
                            </div>

                            {Array.isArray(historyRetailer.ownership_history) && historyRetailer.ownership_history.length > 0 ? (
                                <div style={{ overflowX: 'auto' }}>
                                    <table className="table" style={{ width: '100%', background: '#fff', border: '1px solid #e2e8f0', fontSize: '0.8rem', minWidth: '580px' }}>
                                        <thead style={{ background: '#1e293b', color: '#fff' }}>
                                            <tr>
                                                <th>Previous Owner Name</th>
                                                <th>Previous Business Name</th>
                                                <th>Term Occupied</th>
                                                <th>Contact</th>
                                                <th>Reason for Transfer / Exit</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {historyRetailer.ownership_history.map((h, idx) => (
                                                <tr key={h.id || idx}>
                                                    <td style={{ fontWeight: '700', color: '#0f172a' }}>{h.previous_owner_name}</td>
                                                    <td style={{ color: '#334155', fontWeight: '600' }}>{h.previous_business_name}</td>
                                                    <td style={{ whiteSpace: 'nowrap', color: '#475569' }}>
                                                        {h.start_date} to {h.end_date}
                                                    </td>
                                                    <td style={{ color: '#64748b' }}>{h.contact_number}</td>
                                                    <td>
                                                        <span style={{
                                                            display: 'inline-block',
                                                            padding: '2px 8px',
                                                            background: '#f1f5f9',
                                                            border: '1px solid #e2e8f0',
                                                            borderRadius: '4px',
                                                            fontSize: '0.73rem',
                                                            color: '#334155'
                                                        }}>
                                                            {h.transfer_reason}
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <div style={{ padding: '24px', textAlign: 'center', background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '6px', color: '#64748b', fontSize: '0.8rem' }}>
                                    No previous owners recorded for this stall unit.
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* EDIT / TRANSFER RETAILER MODAL */}
            {editingRetailer && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', boxSizing: 'border-box', zIndex: 1000 }}>
                    <Card style={{ width: '460px', maxWidth: '100%', borderTop: '4px solid var(--accent-cyan)' }}>
                        <h3 style={{ marginTop: 0, color: 'var(--primary-navy)' }}>Edit Stall &amp; Retailer Profile ({editingRetailer.stall_number})</h3>
                        {editError && (
                            <div style={{
                                marginBottom: '12px',
                                padding: '9px 12px',
                                background: '#fef2f2',
                                border: '1px solid #fca5a5',
                                borderRadius: '6px',
                                color: '#b91c1c',
                                fontSize: '0.78rem',
                                fontWeight: '700'
                            }}>
                                {editError}
                            </div>
                        )}
                        <form onSubmit={handleUpdateRetailer}>
                            <div style={{ marginBottom: '12px' }}>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>Current Owner / Operator Name</label>
                                <input 
                                    type="text" 
                                    value={editFormData.owner_name}
                                    onChange={(e) => setEditFormData({...editFormData, owner_name: e.target.value})}
                                    style={{ width: '100%', padding: '8px', border: '1px solid var(--border-industrial)', borderRadius: '4px' }}
                                    required
                                />
                            </div>
                            <div style={{ marginBottom: '12px' }}>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>Business / Stall Name</label>
                                <input 
                                    type="text" 
                                    value={editFormData.business_name}
                                    onChange={(e) => setEditFormData({...editFormData, business_name: e.target.value})}
                                    style={{ width: '100%', padding: '8px', border: '1px solid var(--border-industrial)', borderRadius: '4px' }}
                                    required
                                />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>Stall Number</label>
                                    <select 
                                        value={editFormData.stall_number}
                                        onChange={(e) => setEditFormData({...editFormData, stall_number: e.target.value})}
                                        style={{ width: '100%', padding: '8px', border: '1px solid var(--border-industrial)', borderRadius: '4px' }}
                                        required
                                    >
                                        {editFormData.stall_number && !/^F(0[1-9]|[12]\d|30)$/.test(editFormData.stall_number) && (
                                            <option value={editFormData.stall_number}>{editFormData.stall_number}</option>
                                        )}
                                        {ALL_STALL_CODES.map((code) => {
                                            const occ = stallSummary.occupiedMap[code];
                                            const takenByOther = Boolean(occ && occ.id !== editingRetailer.id);
                                            const disableOption = takenByOther && editFormData.status === 'Active';
                                            return (
                                                <option key={code} value={code} disabled={disableOption}>
                                                    {takenByOther ? `${code} — Occupied (${occ.business_name})` : `${code}${occ ? ' (Current)' : ' — Vacant'}`}
                                                </option>
                                            );
                                        })}
                                    </select>
                                </div>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>Status</label>
                                    <select 
                                        value={editFormData.status}
                                        onChange={(e) => setEditFormData({...editFormData, status: e.target.value})}
                                        style={{ width: '100%', padding: '8px', border: '1px solid var(--border-industrial)', borderRadius: '4px' }}
                                    >
                                        <option value="Active">Active (Occupied)</option>
                                        <option value="Inactive">Inactive (Make Stall Vacant)</option>
                                        <option value="Suspended">Suspended</option>
                                    </select>
                                </div>
                            </div>
                            <div style={{ marginBottom: '12px' }}>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>Contact Number</label>
                                <input 
                                    type="text" 
                                    value={editFormData.contact_number}
                                    onChange={(e) => setEditFormData({...editFormData, contact_number: e.target.value})}
                                    style={{ width: '100%', padding: '8px', border: '1px solid var(--border-industrial)', borderRadius: '4px' }}
                                    required
                                />
                            </div>

                            <div style={{ marginBottom: '16px', padding: '10px 12px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', fontWeight: '700', color: '#0f172a', cursor: 'pointer' }}>
                                    <input
                                        type="checkbox"
                                        checked={editFormData.record_transfer}
                                        onChange={(e) => setEditFormData({...editFormData, record_transfer: e.target.checked})}
                                    />
                                    Record previous owner ({editingRetailer.owner_name || editingRetailer.business_name}) into Stall History
                                </label>
                                {editFormData.record_transfer && (
                                    <div style={{ marginTop: '8px' }}>
                                        <label style={{ display: 'block', fontSize: '0.72rem', color: '#64748b', marginBottom: '3px' }}>Reason for Ownership Transfer:</label>
                                        <select
                                            value={editFormData.transfer_reason}
                                            onChange={(e) => setEditFormData({...editFormData, transfer_reason: e.target.value})}
                                            style={{ width: '100%', padding: '6px 8px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.76rem' }}
                                        >
                                            <option value="Voluntary Turn-over to New Operator">Voluntary Turn-over to New Operator</option>
                                            <option value="Lease Permit Expired">Lease Permit Expired</option>
                                            <option value="Retirement / Voluntary Stall Surrender">Retirement / Voluntary Stall Surrender</option>
                                            <option value="Transferred to Another Market Stall">Transferred to Another Market Stall</option>
                                            <option value="Reassigned by Port Admin">Reassigned by Port Admin</option>
                                        </select>
                                    </div>
                                )}
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                                <button type="button" onClick={() => setEditingRetailer(null)} style={{ padding: '8px 16px', background: 'transparent', border: '1px solid var(--text-muted)', borderRadius: '4px', cursor: 'pointer' }}>Cancel</button>
                                <button type="submit" className="btn-primary" style={{ padding: '8px 16px' }}>Save Changes</button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            {/* VACATE STALL CONFIRMATION MODAL */}
            {vacatingRetailer && (
                <div
                    onClick={() => !vacateBusy && setVacatingRetailer(null)}
                    style={{
                        position: 'fixed',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        background: 'rgba(15, 23, 42, 0.6)',
                        backdropFilter: 'blur(4px)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '16px',
                        boxSizing: 'border-box',
                        zIndex: 1100
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            background: '#ffffff',
                            border: '1px solid #e2e8f0',
                            borderTop: '4px solid #dc2626',
                            borderRadius: '8px',
                            width: '100%',
                            maxWidth: '440px',
                            padding: '22px',
                            boxShadow: '0 20px 35px rgba(15, 23, 42, 0.2)'
                        }}
                    >
                        <h3 style={{ margin: '0 0 6px', color: '#0f172a', fontSize: '1.05rem', fontWeight: '800' }}>
                            Make Stall {vacatingRetailer.stall_number} Vacant?
                        </h3>
                        <p style={{ margin: '0 0 14px', color: '#475569', fontSize: '0.82rem', lineHeight: '1.5' }}>
                            This will record <strong>{vacatingRetailer.business_name}</strong> ({vacatingRetailer.owner_name || 'Current Operator'}) in Stall Ownership History, clear active fish inventory, and mark <strong>Stall {vacatingRetailer.stall_number}</strong> as <strong>Vacant</strong> across the Stall Map and Retailer Registration page.
                        </p>
                        <div style={{ marginBottom: '16px' }}>
                            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: '700', color: '#475569', marginBottom: '5px' }}>
                                Reason for Vacating Stall
                            </label>
                            <select
                                value={vacateReason}
                                onChange={(e) => setVacateReason(e.target.value)}
                                style={{
                                    width: '100%',
                                    padding: '8px 10px',
                                    borderRadius: '5px',
                                    border: '1px solid #cbd5e1',
                                    fontSize: '0.82rem',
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
                                onClick={() => setVacatingRetailer(null)}
                                style={{
                                    padding: '8px 16px',
                                    background: '#f8fafc',
                                    border: '1px solid #cbd5e1',
                                    color: '#334155',
                                    borderRadius: '4px',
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
                                    borderRadius: '4px',
                                    cursor: vacateBusy ? 'wait' : 'pointer',
                                    fontWeight: '700',
                                    fontSize: '0.8rem'
                                }}
                            >
                                {vacateBusy ? 'Vacating...' : `Confirm — Make ${vacatingRetailer.stall_number} Vacant`}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Retailers;
