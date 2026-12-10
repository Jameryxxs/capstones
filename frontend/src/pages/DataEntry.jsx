import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Card from '../components/Card';
import api from '../api';
import { db } from '../db';
import LoadingSpinner from '../components/LoadingSpinner';

const QUICK_SELECT_SPECIES = ['Galunggong', 'Bangus', 'Tilapia', 'Tuna', 'Tambakol', 'Sapsap'];

const DataEntry = () => {
    const navigate = useNavigate();
    const [fishes, setFishes] = useState([]);
    const [retailers, setRetailers] = useState([]);
    const [suppliers, setSuppliers] = useState([]);
    const [recentDeliveries, setRecentDeliveries] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isOnline, setIsOnline] = useState(navigator.onLine);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 900);
    const [syncing, setSyncing] = useState(false);
    const [pendingCount, setPendingCount] = useState(0);
    const [showFishModal, setShowFishModal] = useState(false);

    const [formData, setFormData] = useState({
        fish: '',
        supply_source: '',
        retailer: '',
        quantity: '',
        delivery_date: new Date().toISOString().split('T')[0],
        remarks: ''
    });

    const [newFishData, setNewFishData] = useState({
        fish_name: '',
        category: 'saltwater',
        average_price: '',
        description: ''
    });

    const [entityDetails, setEntityDetails] = useState({ name: '', boat: '', origin: '' });

    const cleanInt = (val) => {
        if (!val) return null;
        const parsed = parseInt(val, 10);
        return isNaN(parsed) ? null : parsed;
    };

    const updatePendingCount = useCallback(async () => {
        try {
            const dCount = await db.pendingDeliveries.count();
            setPendingCount(dCount);
        } catch (err) {
            console.error(err);
        }
    }, []);

    const fetchData = useCallback(async () => {
        try {
            const [fishRes, retailerRes, supplierRes, deliveryRes] = await Promise.all([
                api.get('fish/'),
                api.get('retailers/'),
                api.get('supply-sources/'),
                api.get('deliveries/')
            ]);
            setFishes(fishRes.data);
            setRetailers(retailerRes.data);
            setSuppliers(supplierRes.data);
            setRecentDeliveries((deliveryRes.data || []).slice(0, 12));
        } catch (err) {
            console.error('Failed to load supply entry data:', err);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 900);
        const handleOnline = () => setIsOnline(true);
        const handleOffline = () => setIsOnline(false);
        window.addEventListener('resize', handleResize);
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        fetchData();
        updatePendingCount();

        return () => {
            window.removeEventListener('resize', handleResize);
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, [fetchData, updatePendingCount]);

    const handleQuickSelect = (name) => {
        const found = fishes.find(f => f.fish_name.toLowerCase() === name.toLowerCase());
        if (found) {
            setFormData(prev => ({ ...prev, fish: found.id }));
        }
    };

    const handleSupplierSelect = (supplierId) => {
        const found = suppliers.find(s => s.id === parseInt(supplierId, 10));
        if (found) {
            setFormData(prev => ({ ...prev, supply_source: found.id }));
            setEntityDetails({
                name: found.supplier_name,
                boat: found.boat_name || 'External Truck / Carrier',
                origin: found.fishing_location ? `Fishing Ground ID #${found.fishing_location}` : ''
            });
        } else {
            setFormData(prev => ({ ...prev, supply_source: '' }));
            setEntityDetails({ name: '', boat: '', origin: '' });
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        const fishId = cleanInt(formData.fish);
        const supplySourceId = cleanInt(formData.supply_source);
        const retailerId = cleanInt(formData.retailer);
        const qty = cleanInt(formData.quantity) || 0;

        if (!fishId || qty <= 0) {
            alert('Please select a fish species and enter a valid supply volume (kg).');
            return;
        }

        const payload = {
            fish: fishId,
            quantity: qty,
            delivery_date: formData.delivery_date || new Date().toISOString().split('T')[0],
            delivery_status: 'delivered',
            remarks: formData.remarks || 'Official Port Unloading (Tayabas Bay)'
        };
        if (supplySourceId) {
            payload.supply_source = supplySourceId;
        }
        if (retailerId) {
            payload.retailer = retailerId;
        }

        if (isOnline) {
            try {
                const res = await api.post('deliveries/', payload);
                setRecentDeliveries(prev => [res.data, ...prev].slice(0, 12));
                setFormData(prev => ({ ...prev, quantity: '', remarks: '' }));
                alert('Official fish supply entry recorded successfully!');
            } catch (err) {
                console.error(err);
                alert('Failed to reach server. Saving supply log locally for offline sync.');
                await db.pendingDeliveries.add(payload);
                updatePendingCount();
            }
        } else {
            await db.pendingDeliveries.add(payload);
            updatePendingCount();
            setFormData(prev => ({ ...prev, quantity: '', remarks: '' }));
            alert('Saved offline! This supply entry will sync when your internet connection returns.');
        }
    };

    const handleAddFish = async (e) => {
        e.preventDefault();
        try {
            const res = await api.post('fish/', newFishData);
            setFishes(prev => [...prev, res.data]);
            setFormData(prev => ({ ...prev, fish: res.data.id }));
            setShowFishModal(false);
            setNewFishData({
                fish_name: '',
                category: 'saltwater',
                average_price: '',
                description: ''
            });
            alert('New fish species registered successfully!');
        } catch (err) {
            console.error(err);
            alert('Failed to add species. Please check your inputs.');
        }
    };

    const handleSync = async () => {
        if (!isOnline) return;
        setSyncing(true);

        let allSuccess = true;
        const pendingDeliveries = await db.pendingDeliveries.toArray();

        for (const item of pendingDeliveries) {
            try {
                const { id, ...rest } = item;
                const data = item.payload ? { ...item.payload } : { ...rest };
                data.fish = cleanInt(data.fish);
                data.supply_source = cleanInt(data.supply_source);
                const retailerId = cleanInt(data.retailer);
                if (retailerId) {
                    data.retailer = retailerId;
                } else {
                    delete data.retailer;
                }
                data.quantity = cleanInt(data.quantity) || 0;

                await api.post('deliveries/', data);
                await db.pendingDeliveries.delete(id);
            } catch (err) {
                console.error('Sync failed for delivery log', item, err);
                allSuccess = false;
            }
        }

        await updatePendingCount();
        await fetchData();
        setSyncing(false);

        if (allSuccess && pendingDeliveries.length > 0) {
            alert('Offline fish supply logs synced successfully!');
        } else if (!allSuccess) {
            alert('Some offline records could not be synced yet and remain safely stored in your pending queue.');
        }
    };

    if (loading) return <LoadingSpinner size="60px" />;

    return (
        <div className="page-fade-in">
            {/* HEADER */}
            <div style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '15px' }}>
                <div>
                    <h1 style={{ margin: 0, color: 'var(--text-main)', fontSize: isMobile ? '1.5rem' : '2rem' }}>
                        Fish Supply Data Entry
                    </h1>
                    <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                        Admin & Staff Console — Official Port Fish Supply Volume Registration
                    </p>
                </div>

                {pendingCount > 0 && (
                    <button
                        onClick={handleSync}
                        disabled={syncing || !isOnline}
                        style={{
                            padding: '10px 20px',
                            background: isOnline ? 'var(--accent-cyan)' : 'var(--text-muted)',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: 'var(--radius-sm)',
                            fontWeight: '800',
                            cursor: isOnline ? 'pointer' : 'not-allowed',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px'
                        }}
                    >
                        {syncing ? 'SYNCING...' : `SYNC ${pendingCount} PENDING SUPPLY LOG(S)`}
                    </button>
                )}
            </div>

            {/* ROLE SEPARATION INFO BANNER */}
            <div style={{
                marginBottom: '24px',
                padding: '12px 18px',
                background: 'rgba(14, 165, 233, 0.08)',
                borderLeft: '4px solid var(--accent-cyan)',
                borderRadius: 'var(--radius-sm)',
                fontSize: '0.82rem',
                color: 'var(--text-main)'
            }}>
                <strong>Official Port Supply Control:</strong> Only <strong>Admin & Staff</strong> can record incoming fish supply volumes here. These records directly update the port's total fish supply, species volume distribution, and Lucena City population sufficiency analytics. (Retailers log their individual stall availability and retail prices in <em>My Stall</em> without altering port supply.)
            </div>

            <div style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : '1.05fr 1fr',
                gap: '25px',
                alignItems: 'start'
            }}>
                {/* LEFT: OFFICIAL FISH SUPPLY ENTRY FORM */}
                <Card title="RECORD INCOMING FISH SUPPLY (ADMIN / STAFF)">
                    <form onSubmit={handleSubmit}>
                        {/* 1. FISH SPECIES */}
                        <div style={{ marginBottom: '20px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                <label style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--text-muted)' }}>1. FISH SPECIES LANDED</label>
                                <button
                                    type="button"
                                    onClick={() => setShowFishModal(true)}
                                    style={{
                                        background: 'transparent',
                                        border: 'none',
                                        color: 'var(--accent-cyan)',
                                        fontSize: '0.72rem',
                                        fontWeight: '800',
                                        cursor: 'pointer',
                                        padding: 0
                                    }}
                                >
                                    + ADD NEW SPECIES
                                </button>
                            </div>

                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                                {QUICK_SELECT_SPECIES.map(name => (
                                    <button
                                        key={name}
                                        type="button"
                                        onClick={() => handleQuickSelect(name)}
                                        style={{
                                            padding: '4px 10px',
                                            fontSize: '0.68rem',
                                            background: 'rgba(14, 165, 233, 0.08)',
                                            border: '1px solid rgba(14, 165, 233, 0.3)',
                                            color: 'var(--accent-cyan)',
                                            borderRadius: '15px',
                                            fontWeight: '700',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        {name.toUpperCase()}
                                    </button>
                                ))}
                            </div>

                            <select
                                value={formData.fish}
                                onChange={(e) => setFormData({ ...formData, fish: e.target.value })}
                                required
                            >
                                <option value="">--- Select Fish Species ---</option>
                                {fishes.map(f => (
                                    <option key={f.id} value={f.id}>
                                        {f.fish_name.toUpperCase()} ({f.category.toUpperCase()})
                                    </option>
                                ))}
                            </select>
                        </div>

                        {/* 2. SUPPLY SOURCE / VESSEL / SUPPLIER */}
                        <div style={{ marginBottom: '20px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '800' }}>
                                    2. SUPPLY SOURCE (REGISTERED VESSEL / SUPPLIER)
                                </label>
                                <a
                                    href="/supply"
                                    style={{
                                        color: 'var(--accent-cyan)',
                                        fontSize: '0.72rem',
                                        fontWeight: '800',
                                        textDecoration: 'none'
                                    }}
                                >
                                    + REGISTER VESSEL IN SUPPLY SOURCES
                                </a>
                            </div>
                            <select
                                value={formData.supply_source}
                                onChange={(e) => handleSupplierSelect(e.target.value)}
                            >
                                <option value="">--- General Port Unloading / Direct Walk-in Arrival ---</option>
                                {suppliers.map(s => (
                                    <option key={s.id} value={s.id}>
                                        {s.supplier_name} — {s.boat_name || 'External Truck'} ({s.supplier_type === 'external' ? 'Truck/External' : 'Fishing Vessel'})
                                    </option>
                                ))}
                            </select>
                            {entityDetails.boat && (
                                <div style={{ marginTop: '8px', padding: '8px 12px', background: 'var(--secondary-blue)', borderRadius: '6px', fontSize: '0.75rem', color: 'var(--text-main)' }}>
                                    <strong>Carrier / Vessel:</strong> {entityDetails.boat} | <strong>Operator:</strong> {entityDetails.name}
                                </div>
                            )}
                        </div>

                        {/* 3. VOLUME & UNLOADING DATE */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px', marginBottom: '20px' }}>
                            <div>
                                <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '800' }}>
                                    3. SUPPLY VOLUME LANDED (KG)
                                </label>
                                <input
                                    type="number"
                                    min="1"
                                    placeholder="e.g. 500"
                                    value={formData.quantity}
                                    onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                                    required
                                />
                            </div>
                            <div>
                                <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '800' }}>
                                    4. UNLOADING / ARRIVAL DATE
                                </label>
                                <input
                                    type="date"
                                    value={formData.delivery_date}
                                    onChange={(e) => setFormData({ ...formData, delivery_date: e.target.value })}
                                    required
                                />
                            </div>
                        </div>

                        {/* 5. OPTIONAL TARGET STALL ALLOCATION */}
                        <div style={{ marginBottom: '20px' }}>
                            <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '800' }}>
                                5. DESTINATION STALL ALLOCATION (OPTIONAL)
                            </label>
                            <select
                                value={formData.retailer}
                                onChange={(e) => setFormData({ ...formData, retailer: e.target.value })}
                            >
                                <option value="">General Port Supply (Unassigned / Wholesale)</option>
                                {retailers.map(r => (
                                    <option key={r.id} value={r.id}>
                                        {r.business_name} (Stall {r.stall_number})
                                    </option>
                                ))}
                            </select>
                        </div>

                        {/* 6. REMARKS */}
                        <div style={{ marginBottom: '20px' }}>
                            <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: '800' }}>
                                6. UNLOADING NOTES / REMARKS (OPTIONAL)
                            </label>
                            <input
                                type="text"
                                placeholder="e.g. Morning unloading bay #2, Grade A catch..."
                                value={formData.remarks}
                                onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                            />
                        </div>

                        <button
                            type="submit"
                            className="btn-primary"
                            style={{
                                width: '100%',
                                padding: '14px',
                                fontWeight: '800',
                                letterSpacing: '1.5px'
                            }}
                        >
                            {isOnline ? 'RECORD OFFICIAL FISH SUPPLY' : 'SAVE SUPPLY LOG OFFLINE'}
                        </button>
                    </form>
                </Card>

                {/* RIGHT: RECENT PORT SUPPLY LOGS */}
                <Card
                    title={
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: '10px', flexWrap: 'wrap' }}>
                            <span>RECENT PORT FISH SUPPLY LOGS</span>
                            <button
                                type="button"
                                onClick={() => navigate('/supply-records')}
                                style={{
                                    padding: '5px 11px',
                                    borderRadius: '6px',
                                    border: '1px solid var(--accent-cyan)',
                                    background: 'rgba(14, 165, 233, 0.08)',
                                    color: '#0369a1',
                                    fontSize: '0.7rem',
                                    fontWeight: '800',
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap'
                                }}
                            >
                                View All Daily Supply Records →
                            </button>
                        </div>
                    }
                >
                    <div className="table-responsive" style={{ maxHeight: '540px', overflowY: 'auto', border: 'none' }}>
                        <table className="table" style={{ minWidth: '100%' }}>
                            <thead>
                                <tr>
                                    <th>Species</th>
                                    <th>Vessel / Supplier</th>
                                    <th>Origin</th>
                                    <th>Supply (kg)</th>
                                    <th>Logged By (Staff)</th>
                                    <th>Date</th>
                                </tr>
                            </thead>
                            <tbody>
                                {recentDeliveries.length > 0 ? (
                                    recentDeliveries.map((item, idx) => (
                                        <tr key={item.id || idx}>
                                            <td style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>
                                                {item.fish_name || fishes.find(f => f.id === item.fish)?.fish_name || `Fish #${item.fish}`}
                                            </td>
                                            <td>
                                                <div style={{ fontWeight: '700', fontSize: '0.8rem' }}>{item.boat_name || item.supplier_name || 'Port Carrier'}</div>
                                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{item.supplier_name || ''}</div>
                                            </td>
                                            <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                                {item.origin || 'Local Waters'}
                                            </td>
                                            <td style={{ fontWeight: '800', color: 'var(--success-green)', whiteSpace: 'nowrap' }}>
                                                +{Number(item.quantity).toLocaleString()} kg
                                            </td>
                                            <td>
                                                <div style={{ fontWeight: '700', fontSize: '0.78rem', color: '#0f172a' }}>
                                                    {item.recorded_by_name || 'Port Staff'}
                                                </div>
                                                <span style={{
                                                    display: 'inline-block',
                                                    marginTop: '2px',
                                                    padding: '1px 6px',
                                                    borderRadius: '4px',
                                                    fontSize: '0.64rem',
                                                    fontWeight: '700',
                                                    textTransform: 'uppercase',
                                                    background: (item.recorded_by_role || '').toLowerCase() === 'admin' ? '#e0f2fe' : '#f1f5f9',
                                                    color: (item.recorded_by_role || '').toLowerCase() === 'admin' ? '#0369a1' : '#475569',
                                                    border: '1px solid #cbd5e1'
                                                }}>
                                                    {item.recorded_by_role || 'Staff'}
                                                </span>
                                            </td>
                                            <td style={{ fontSize: '0.75rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                                {item.delivery_date}
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan={6} style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)' }}>
                                            No fish supply deliveries recorded yet.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </Card>
            </div>

            {/* NEW FISH MODAL */}
            {showFishModal && (
                <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '100%',
                    background: 'rgba(15, 23, 42, 0.6)',
                    backdropFilter: 'blur(4px)',
                    zIndex: 1000,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '20px',
                    boxSizing: 'border-box'
                }}>
                    <Card style={{ maxWidth: '500px', width: '100%', borderTop: '4px solid var(--accent-cyan)' }}>
                        <h3 style={{ margin: '0 0 20px 0', color: 'var(--accent-cyan)', fontSize: '1.2rem', letterSpacing: '1px' }}>REGISTER NEW SPECIES</h3>
                        <form onSubmit={handleAddFish}>
                            <div style={{ marginBottom: '15px' }}>
                                <label style={{ display: 'block', marginBottom: '5px', fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>SPECIES NAME</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Yellowfin Tuna"
                                    value={newFishData.fish_name}
                                    onChange={(e) => setNewFishData({ ...newFishData, fish_name: e.target.value })}
                                    required
                                />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '15px', marginBottom: '15px' }}>
                                <div>
                                    <label style={{ display: 'block', marginBottom: '5px', fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>CATEGORY</label>
                                    <select
                                        value={newFishData.category}
                                        onChange={(e) => setNewFishData({ ...newFishData, category: e.target.value })}
                                    >
                                        <option value="saltwater">Saltwater</option>
                                        <option value="freshwater">Freshwater</option>
                                    </select>
                                </div>
                                <div>
                                    <label style={{ display: 'block', marginBottom: '5px', fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>BASELINE AVG PRICE (₱/KG)</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        placeholder="0.00"
                                        value={newFishData.average_price}
                                        onChange={(e) => setNewFishData({ ...newFishData, average_price: e.target.value })}
                                        required
                                    />
                                </div>
                            </div>
                            <div style={{ marginBottom: '20px' }}>
                                <label style={{ display: 'block', marginBottom: '5px', fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>DESCRIPTION</label>
                                <textarea
                                    placeholder="Enter species description or common notes..."
                                    style={{ width: '100%', minHeight: '80px', padding: '10px', background: '#ffffff', border: '1px solid var(--border-industrial)', color: 'var(--text-main)', borderRadius: 'var(--radius-sm)' }}
                                    value={newFishData.description}
                                    onChange={(e) => setNewFishData({ ...newFishData, description: e.target.value })}
                                />
                            </div>
                            <div style={{ display: 'flex', gap: '10px' }}>
                                <button type="submit" className="btn-primary" style={{ flex: 1, padding: '12px' }}>ADD SPECIES</button>
                                <button
                                    type="button"
                                    onClick={() => setShowFishModal(false)}
                                    style={{ flex: 1, padding: '12px', background: 'transparent', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)', color: 'var(--text-muted)', fontWeight: '700', cursor: 'pointer' }}
                                >
                                    CANCEL
                                </button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            {!isOnline && (
                <div style={{
                    marginTop: '20px',
                    padding: '15px',
                    background: 'rgba(255, 71, 87, 0.1)',
                    color: 'var(--fail-red)',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '0.8rem',
                    textAlign: 'center',
                    fontWeight: 'bold',
                    border: '1px solid var(--fail-red)'
                }}>
                    CONNECTION LOST // FISH SUPPLY ENTRIES WILL BE SAVED LOCALLY FOR SYNC
                </div>
            )}
        </div>
    );
};

export default DataEntry;
