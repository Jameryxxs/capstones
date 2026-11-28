import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Card from '../components/Card';
import api, { getUserRole } from '../api';
import Table from '../components/Table';
import LoadingSpinner from '../components/LoadingSpinner';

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
    const [editingRetailer, setEditingRetailer] = useState(null);
    const [historyRetailer, setHistoryRetailer] = useState(null);
    const [editFormData, setEditFormData] = useState({
        business_name: '',
        owner_name: '',
        stall_number: '',
        contact_number: '',
        status: 'Active',
        record_transfer: false,
        transfer_reason: 'Voluntary Turn-over to New Operator'
    });

    const handleEditClick = (retailer) => {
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
        try {
            await api.patch(`retailers/${editingRetailer.id}/`, editFormData);

            // Refresh the retailers list
            const res = await api.get('retailers/');
            setRetailers(res.data);

            setEditingRetailer(null);
        } catch (error) {
            console.error("Error updating retailer:", error);
            alert("Failed to update retailer.");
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

        return () => window.removeEventListener('resize', handleResize);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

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
                    color: row.status === 'Active' ? 'var(--success-green)' : 'var(--fail-red)',
                    fontWeight: 'bold',
                    fontSize: '0.75rem'
                }}>
                    {row.status.toUpperCase()}
                </span>
            )
        },
        {
            header: 'Stall History & Actions',
            render: (row) => {
                const pastCount = Array.isArray(row.ownership_history) ? row.ownership_history.length : 0;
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
                                Edit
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

            <Card title={activeTab === 'suppliers' ? "ACTIVE SUPPLY VESSELS" : "REGISTERED MARKET STALLS & OWNERSHIP DIRECTORY"}>
                {activeTab === 'suppliers' ? (
                    <Table 
                        columns={supplierColumns} 
                        data={filteredSuppliers} 
                    />
                ) : (
                    <Table 
                        columns={retailerColumns} 
                        data={filteredRetailers} 
                    />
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
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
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
                                        {Array.from({ length: 30 }, (_, i) => {
                                            const code = `F${(i + 1).toString().padStart(2, '0')}`;
                                            return <option key={code} value={code}>{code}</option>;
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
                                        <option value="Active">Active</option>
                                        <option value="Inactive">Inactive</option>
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
        </div>
    );
};

export default Retailers;
