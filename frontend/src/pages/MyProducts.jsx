import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import Card from '../components/Card';
import api, { priceApi, fishApi, retailerApi, supplyApi, deliveryApi, getUserRole } from '../api';
import { db } from '../db';
import LoadingSpinner from '../components/LoadingSpinner';

const MyProducts = () => {
    const location = useLocation();
    const role = getUserRole() || 'retailer';
    const isSupplier = role === 'supplier';
    const isAssistedMode = role === 'staff' || role === 'admin';

    // Retailer & Assisted Stall State
    const [myPrices, setMyPrices] = useState([]);
    const [allFish, setAllFish] = useState([]);
    const [locations, setLocations] = useState([]);
    const [retailer, setRetailer] = useState(null);
    const [activeRetailers, setActiveRetailers] = useState([]);
    const [selectedRetailerId, setSelectedRetailerId] = useState('');
    const [loadingStallPrices, setLoadingStallPrices] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [successToast, setSuccessToast] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [availabilityMode, setAvailabilityMode] = useState('available'); // 'available' | 'low_stock' | 'out_of_stock'
    const [autoDeplete, setAutoDeplete] = useState(false);

    // Offline / Sync State
    const [isOnline, setIsOnline] = useState(navigator.onLine);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
    const [pendingCount, setPendingCount] = useState(0);
    const [syncing, setSyncing] = useState(false);

    // Supplier State
    const [myVessel, setMyVessel] = useState(null);
    const [myDeliveries, setMyDeliveries] = useState([]);
    const [gpsActive, setGpsActive] = useState(false);
    const [gpsMessage, setGpsMessage] = useState('');
    const [gpsPings, setGpsPings] = useState(0);
    const gpsWatchRef = useRef(null);
    const gpsWakeLockRef = useRef(null);
    const lastGpsSentRef = useRef(0);

    useEffect(() => {
        return () => {
            if (gpsWatchRef.current !== null && navigator.geolocation) {
                navigator.geolocation.clearWatch(gpsWatchRef.current);
            }
            if (gpsWakeLockRef.current) {
                gpsWakeLockRef.current.release().catch(() => {});
                gpsWakeLockRef.current = null;
            }
        };
    }, []);

    const pushVesselCoords = async (pos, modeLabel = 'GPS') => {
        if (!myVessel) return;
        const now = Date.now();
        if (now - lastGpsSentRef.current < 3000) return;
        lastGpsSentRef.current = now;
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const accuracy = Math.round(pos.coords.accuracy || 0);
        try {
            await supplyApi.updateLocation(myVessel.id, { lat, lng, status: 'in_transit', accuracy, is_live: true });
            setMyVessel(prev => prev ? { ...prev, current_lat: lat, current_lng: lng, status: 'in_transit' } : prev);
            setGpsPings(p => p + 1);
            setGpsMessage(`Live ${modeLabel} sent: ${lat.toFixed(5)}, ${lng.toFixed(5)} (±${accuracy}m)`);
        } catch (e) {
            setGpsMessage('Failed to broadcast GPS position.');
        }
    };

    const beginVesselWatch = (highAccuracy) => {
        if (gpsWatchRef.current !== null && navigator.geolocation) {
            navigator.geolocation.clearWatch(gpsWatchRef.current);
            gpsWatchRef.current = null;
        }
        gpsWatchRef.current = navigator.geolocation.watchPosition(
            (pos) => pushVesselCoords(pos, highAccuracy ? 'Satellite GPS' : 'Wi-Fi/Network GPS'),
            (err) => {
                if (err.code === 1) {
                    if (gpsWatchRef.current !== null) {
                        navigator.geolocation.clearWatch(gpsWatchRef.current);
                        gpsWatchRef.current = null;
                    }
                    setGpsMessage('Location permission denied. Enable Location in browser settings.');
                    setGpsActive(false);
                    return;
                }
                if (highAccuracy) {
                    setGpsMessage('Weak satellite signal indoors — switched to Balanced Wi-Fi/Cell GPS (staying live)...');
                    beginVesselWatch(false);
                } else {
                    setGpsMessage('Waiting for next movement fix (staying live)...');
                }
            },
            highAccuracy
                ? { enableHighAccuracy: true, maximumAge: 10000, timeout: 25000 }
                : { enableHighAccuracy: false, maximumAge: 20000, timeout: 30000 }
        );
    };

    const startVesselGps = () => {
        if (!myVessel) return;
        if (!navigator.geolocation) {
            setGpsMessage('GPS is not supported by this browser.');
            return;
        }
        setGpsActive(true);
        setGpsMessage('Acquiring quick location lock...');
        lastGpsSentRef.current = 0;

        if (navigator.wakeLock && navigator.wakeLock.request) {
            navigator.wakeLock.request('screen')
                .then(lock => { gpsWakeLockRef.current = lock; })
                .catch(() => {});
        }

        // Instant indoor/network lock first
        navigator.geolocation.getCurrentPosition(
            (pos) => pushVesselCoords(pos, 'Wi-Fi/Network GPS'),
            () => {},
            { enableHighAccuracy: false, maximumAge: 60000, timeout: 8000 }
        );

        beginVesselWatch(true);
    };

    const stopVesselGps = () => {
        if (gpsWatchRef.current !== null && navigator.geolocation) {
            navigator.geolocation.clearWatch(gpsWatchRef.current);
            gpsWatchRef.current = null;
        }
        if (gpsWakeLockRef.current) {
            gpsWakeLockRef.current.release().catch(() => {});
            gpsWakeLockRef.current = null;
        }
        if (myVessel?.id) {
            supplyApi.stopLocation(myVessel.id).catch(() => {});
        }
        setGpsActive(false);
        setGpsMessage('GPS broadcasting stopped.');
    };

    // Retailer Form State
    const [formData, setFormData] = useState({
        fish: '',
        origin: '',
        price_per_kilo: '',
        quantity_available: '100',
        market_date: new Date().toISOString().split('T')[0],
        remarks: ''
    });

    const updatePendingCount = useCallback(async () => {
        try {
            const pCount = await db.pendingPrices.count();
            setPendingCount(pCount);
        } catch (e) {
            console.error(e);
        }
    }, []);

    const handleSync = useCallback(async () => {
        if (!navigator.onLine) return;
        const pendingPrices = await db.pendingPrices.toArray();
        if (pendingPrices.length === 0) return;

        setSyncing(true);
        let syncedAny = false;
        let failedCount = 0;

        for (const item of pendingPrices) {
            try {
                const { id, ...payload } = item;
                await priceApi.create(payload);
                await db.pendingPrices.delete(id);
                syncedAny = true;
            } catch (err) {
                console.error('Failed to sync offline price entry:', err);
                failedCount += 1;
            }
        }

        await updatePendingCount();
        setSyncing(false);

        if (syncedAny) {
            try {
                const res = isAssistedMode && retailer?.id
                    ? await priceApi.getByRetailer(retailer.id)
                    : await priceApi.getMine();
                setMyPrices(res.data);
            } catch (e) {
                console.error(e);
            }
        }
        if (failedCount > 0) {
            setError(`${failedCount} offline record(s) could not be synced yet and remain safely stored on your device.`);
        }
    }, [updatePendingCount, isAssistedMode, retailer]);

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        const handleOnline = () => {
            setIsOnline(true);
            handleSync();
        };
        const handleOffline = () => setIsOnline(false);

        window.addEventListener('resize', handleResize);
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        updatePendingCount();

        return () => {
            window.removeEventListener('resize', handleResize);
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, [handleSync, updatePendingCount]);

    useEffect(() => {
        const fetchData = async () => {
            try {
                const [fishRes, locRes] = await Promise.all([
                    fishApi.getAll(),
                    api.get('locations/')
                ]);
                setAllFish(fishRes.data);
                setLocations(locRes.data);

                if (isSupplier) {
                    const [vesselRes, delivRes] = await Promise.all([
                        supplyApi.getMe(),
                        deliveryApi.getAll()
                    ]);
                    setMyVessel(vesselRes.data);
                    setMyDeliveries(
                        delivRes.data.filter(d => d.supply_source === vesselRes.data.id)
                    );
                } else if (isAssistedMode) {
                    const retailersRes = await retailerApi.getAll();
                    const activeList = (retailersRes.data || [])
                        .filter(r => (r.status || '').toLowerCase() === 'active')
                        .sort((a, b) => (a.stall_number || '').localeCompare(b.stall_number || '', undefined, { numeric: true }));
                    setActiveRetailers(activeList);

                    const reqRetailerId = location.state?.retailerId;
                    const reqStallNum = (location.state?.stallNumber || '').toUpperCase();
                    const initialTarget =
                        activeList.find(r => reqRetailerId && Number(r.id) === Number(reqRetailerId)) ||
                        activeList.find(r => reqStallNum && (r.stall_number || '').toUpperCase() === reqStallNum) ||
                        activeList[0] ||
                        null;

                    if (initialTarget) {
                        setRetailer(initialTarget);
                        setSelectedRetailerId(String(initialTarget.id));
                        const pricesRes = await priceApi.getByRetailer(initialTarget.id);
                        setMyPrices(pricesRes.data || []);
                    } else {
                        setRetailer(null);
                        setSelectedRetailerId('');
                        setMyPrices([]);
                    }
                } else {
                    const [pricesRes, meRes] = await Promise.all([
                        priceApi.getMine(),
                        retailerApi.getMe()
                    ]);
                    setMyPrices(pricesRes.data);
                    setRetailer(meRes.data);
                }
                setLoading(false);
            } catch (err) {
                console.error(err);
                setError(
                    isSupplier
                        ? 'Failed to load supplier profile. Make sure your vessel profile is registered.'
                        : isAssistedMode
                            ? 'Failed to load active market stalls. Please refresh or check your connection.'
                            : 'Failed to load stall data. If you are offline, you can still record stall availability below and sync when reconnected.'
                );
                setLoading(false);
            }
        };

        fetchData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isSupplier, isAssistedMode, location.state?.retailerId, location.state?.stallNumber]);

    const handleSelectAssistedStall = async (nextId) => {
        setSelectedRetailerId(nextId);
        setError('');
        setSuccessToast('');
        handleCancelEdit();
        const found = activeRetailers.find(r => String(r.id) === String(nextId)) || null;
        setRetailer(found);
        if (!found) {
            setMyPrices([]);
            return;
        }
        setLoadingStallPrices(true);
        try {
            const res = await priceApi.getByRetailer(found.id);
            setMyPrices(res.data || []);
        } catch (err) {
            console.error('Failed to fetch stall listings:', err);
            setError(`Failed to load fish listings for Stall ${found.stall_number}.`);
        } finally {
            setLoadingStallPrices(false);
        }
    };

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleAvailabilityChange = (mode) => {
        setAvailabilityMode(mode);
        if (mode === 'out_of_stock') {
            setFormData(prev => ({ ...prev, quantity_available: '0' }));
        } else if (mode === 'low_stock') {
            setFormData(prev => ({
                ...prev,
                quantity_available: (!prev.quantity_available || Number(prev.quantity_available) === 0 || Number(prev.quantity_available) >= 50)
                    ? '25'
                    : prev.quantity_available
            }));
        } else {
            setFormData(prev => ({
                ...prev,
                quantity_available: (!prev.quantity_available || Number(prev.quantity_available) < 50)
                    ? '100'
                    : prev.quantity_available
            }));
        }
    };

    const handleEdit = (price) => {
        setEditingId(price.id);
        const qty = Number(price.quantity_available || 0);
        if (qty === 0) setAvailabilityMode('out_of_stock');
        else if (qty < 50) setAvailabilityMode('low_stock');
        else setAvailabilityMode('available');

        setFormData({
            fish: price.fish,
            origin: price.origin || '',
            price_per_kilo: price.price_per_kilo,
            quantity_available: String(price.quantity_available),
            market_date: price.market_date,
            remarks: price.remarks || ''
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleCancelEdit = () => {
        setEditingId(null);
        setAvailabilityMode('available');
        setFormData({
            fish: '',
            origin: '',
            price_per_kilo: '',
            quantity_available: '100',
            market_date: new Date().toISOString().split('T')[0],
            remarks: ''
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setSuccessToast('');

        if (isAssistedMode && !retailer?.id) {
            setError('Please select an active retailer stall first.');
            return;
        }

        setSubmitting(true);

        const qty = availabilityMode === 'out_of_stock'
            ? 0
            : (parseInt(formData.quantity_available, 10) || (availabilityMode === 'low_stock' ? 25 : 100));

        const payload = {
            ...formData,
            fish: parseInt(formData.fish, 10),
            price_per_kilo: parseFloat(formData.price_per_kilo),
            quantity_available: qty,
            origin: formData.origin || 'Local Catch',
            ...(isAssistedMode && retailer?.id ? { retailer: retailer.id } : {})
        };

        if (!isOnline && !editingId) {
            try {
                await db.pendingPrices.add({
                    ...payload,
                    retailer: retailer?.id || null,
                    timestamp: new Date().toISOString()
                });
                await updatePendingCount();
                handleCancelEdit();
                alert('You are currently offline. Your stall availability entry has been saved on this device and will automatically sync when internet returns.');
            } catch (dbErr) {
                console.error(dbErr);
                setError('Failed to save offline entry.');
            } finally {
                setSubmitting(false);
            }
            return;
        }

        try {
            if (editingId) {
                await priceApi.update(editingId, payload);
                setSuccessToast(
                    isAssistedMode
                        ? `Updated Stall ${retailer?.stall_number} (${retailer?.business_name}) listing — retailer notified.`
                        : 'Stall availability & price updated successfully!'
                );
            } else {
                await priceApi.create(payload);
                setSuccessToast(
                    isAssistedMode
                        ? `Fish added to Stall ${retailer?.stall_number} (${retailer?.business_name}) — Stall Map updated & retailer notified.`
                        : 'Fish availability & price posted to your stall!'
                );
            }
            setTimeout(() => setSuccessToast(''), 6000);

            const res = isAssistedMode && retailer?.id
                ? await priceApi.getByRetailer(retailer.id)
                : await priceApi.getMine();
            setMyPrices(res.data || []);
            handleCancelEdit();
        } catch (err) {
            console.error(err);
            if (!err.response && !editingId) {
                await db.pendingPrices.add({
                    ...payload,
                    retailer: retailer?.id || null,
                    timestamp: new Date().toISOString()
                });
                await updatePendingCount();
                handleCancelEdit();
                alert('Connection lost. Your stall entry was saved offline on this device and will sync automatically when online.');
            } else {
                const backendErr = err.response?.data;
                const msg = typeof backendErr === 'string'
                    ? backendErr
                    : (backendErr?.detail || backendErr?.error || (backendErr && typeof backendErr === 'object' ? Object.values(backendErr).flat().join(' ') : null));
                setError(msg || 'Failed to save stall product. Please check your inputs.');
            }
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (id) => {
        const targetLabel = isAssistedMode
            ? `Stall ${retailer?.stall_number} (${retailer?.business_name})`
            : 'your stall';
        if (!window.confirm(`Are you sure you want to remove this fish listing from ${targetLabel}?`)) return;

        try {
            await priceApi.delete(id);
            setMyPrices(myPrices.filter(p => p.id !== id));
            if (isAssistedMode) {
                setSuccessToast(`Removed fish listing from Stall ${retailer?.stall_number} — retailer notified.`);
                setTimeout(() => setSuccessToast(''), 5000);
            }
        } catch (err) {
            console.error(err);
            alert('Failed to delete product.');
        }
    };

    const handleQuickStockAdjust = useCallback(async (priceItem, nextQty) => {
        const clampedQty = Math.max(0, Number(nextQty) || 0);
        // Optimistic update
        setMyPrices(prev =>
            prev.map(item => (item.id === priceItem.id ? { ...item, quantity_available: clampedQty } : item))
        );
        try {
            await api.patch(`fish-prices/${priceItem.id}/`, {
                quantity_available: clampedQty,
                remarks: clampedQty === 0 ? 'Out of Stock' : clampedQty < 50 ? 'Low Stock on Table' : 'Available at Stall'
            });
        } catch (err) {
            console.error('Quick stock update failed:', err);
        }
    }, []);

    // Hands-Free Smart Auto-Depletion Mode (simulates gradual customer purchases during market hours)
    useEffect(() => {
        if (!autoDeplete || isSupplier) return;
        const timer = setInterval(() => {
            setMyPrices(prev => {
                const inStockIdx = prev.findIndex(item => Number(item.quantity_available || 0) > 0);
                if (inStockIdx === -1) return prev;
                const target = prev[inStockIdx];
                const nextQty = Math.max(0, Number(target.quantity_available || 0) - 10);
                api.patch(`fish-prices/${target.id}/`, {
                    quantity_available: nextQty,
                    remarks: nextQty === 0 ? 'Out of Stock' : nextQty < 50 ? 'Low Stock on Table' : 'Available at Stall'
                }).catch(err => console.error('Auto-deplete patch error:', err));

                const updated = [...prev];
                updated[inStockIdx] = { ...target, quantity_available: nextQty };
                return updated;
            });
        }, 4500);

        return () => clearInterval(timer);
    }, [autoDeplete, isSupplier]);

    const handleUpdateVesselStatus = async (e) => {
        e.preventDefault();
        if (!myVessel) return;
        setSubmitting(true);
        try {
            const res = await supplyApi.updateMe({
                boat_name: myVessel.boat_name,
                status: myVessel.status,
                arrival_date: myVessel.arrival_date,
                contact_number: myVessel.contact_number
            });
            setMyVessel(res.data);
            alert('Vessel status updated successfully!');
        } catch (err) {
            console.error(err);
            alert('Failed to update vessel status.');
        } finally {
            setSubmitting(false);
        }
    };

    const filteredPrices = myPrices.filter(p => {
        const query = searchQuery.toLowerCase();
        return (
            (p.fish_name || '').toLowerCase().includes(query) ||
            (p.fish_category || '').toLowerCase().includes(query) ||
            (p.origin || '').toLowerCase().includes(query) ||
            (p.market_date || '').includes(query)
        );
    });

    const getAvailabilityBadge = (qty) => {
        const num = Number(qty || 0);
        if (num === 0) {
            return { label: 'OUT OF STOCK', color: 'var(--fail-red)', bg: 'rgba(239, 68, 68, 0.1)' };
        }
        if (num < 50) {
            return { label: `LOW STOCK (${num} kg)`, color: 'var(--safety-orange)', bg: 'rgba(245, 158, 11, 0.1)' };
        }
        return { label: `AVAILABLE (${num} kg)`, color: 'var(--success-green)', bg: 'rgba(16, 185, 129, 0.1)' };
    };

    if (loading) return <LoadingSpinner size="60px" />;

    if (isSupplier) {
        return (
            <div className="page-fade-in">
                <div style={{ marginBottom: '24px' }}>
                    <h1 style={{ margin: 0, color: 'var(--text-main)', fontSize: '2rem' }}>
                        My Vessel — {myVessel?.boat_name || 'Supplier Portal'}
                    </h1>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                        Supplier: {myVessel?.supplier_name} | Status: {myVessel?.status?.replace('_', ' ').toUpperCase()}
                    </p>
                </div>

                {error && (
                    <div style={{ padding: '15px', background: 'rgba(255, 71, 87, 0.1)', border: '1px solid var(--fail-red)', color: 'var(--fail-red)', borderRadius: '4px', marginBottom: '20px' }}>
                        {error}
                    </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1.4fr', gap: '25px', alignItems: 'start', marginBottom: '30px' }}>
                    <Card title="VESSEL STATUS & ARRIVAL SCHEDULE">
                        {myVessel && (
                            <form onSubmit={handleUpdateVesselStatus}>
                                <div style={{ marginBottom: '15px' }}>
                                    <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: '800' }}>BOAT / VESSEL NAME</label>
                                    <input
                                        type="text"
                                        value={myVessel.boat_name || ''}
                                        onChange={e => setMyVessel({ ...myVessel, boat_name: e.target.value })}
                                        required
                                    />
                                </div>
                                <div style={{ marginBottom: '15px' }}>
                                    <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: '800' }}>CURRENT STATUS</label>
                                    <select
                                        value={myVessel.status}
                                        onChange={e => setMyVessel({ ...myVessel, status: e.target.value })}
                                    >
                                        <option value="at_sea">At Sea</option>
                                        <option value="in_transit">In Transit</option>
                                        <option value="docked">Docked at Port</option>
                                    </select>
                                </div>
                                <div style={{ marginBottom: '20px' }}>
                                    <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: '800' }}>ESTIMATED / ACTUAL ARRIVAL DATE</label>
                                    <input
                                        type="date"
                                        value={myVessel.arrival_date || ''}
                                        onChange={e => setMyVessel({ ...myVessel, arrival_date: e.target.value })}
                                        required
                                    />
                                </div>
                                <button type="submit" disabled={submitting} className="btn-primary" style={{ width: '100%', padding: '12px' }}>
                                    {submitting ? 'SAVING...' : 'UPDATE VESSEL STATUS'}
                                </button>
                            </form>
                        )}
                        {myVessel && (
                            <div style={{ marginTop: '16px', padding: '14px', borderRadius: '8px', background: gpsActive ? '#ecfdf5' : '#f0f9ff', border: `1px solid ${gpsActive ? '#10b981' : '#bae6fd'}` }}>
                                <div style={{ fontWeight: '800', fontSize: '0.76rem', color: 'var(--primary-navy)', marginBottom: '6px' }}>
                                    LIVE VESSEL GPS TRANSMITTER {gpsActive ? `• ACTIVE (${gpsPings} pings)` : ''}
                                </div>
                                <div style={{ fontSize: '0.73rem', color: '#475569', marginBottom: '10px' }}>
                                    Broadcast your mobile device&apos;s real-time GPS directly to the PFDA Lucena Live Monitoring Radar.
                                </div>
                                {!gpsActive ? (
                                    <button type="button" onClick={startVesselGps} style={{ width: '100%', padding: '10px', borderRadius: '6px', border: 'none', background: '#059669', color: '#fff', fontWeight: '800', fontSize: '0.76rem', cursor: 'pointer' }}>
                                        START LIVE PHONE GPS TRACKING
                                    </button>
                                ) : (
                                    <button type="button" onClick={stopVesselGps} style={{ width: '100%', padding: '10px', borderRadius: '6px', border: 'none', background: '#dc2626', color: '#fff', fontWeight: '800', fontSize: '0.76rem', cursor: 'pointer' }}>
                                        STOP LIVE GPS TRACKING
                                    </button>
                                )}
                                {gpsMessage && (
                                    <div style={{ marginTop: '8px', fontSize: '0.72rem', fontWeight: '700', color: '#0f766e' }}>
                                        {gpsMessage}
                                    </div>
                                )}
                            </div>
                        )}
                        <div style={{ marginTop: '18px', padding: '12px', background: 'var(--secondary-blue)', borderRadius: '8px', fontSize: '0.75rem', color: 'var(--text-muted)', borderLeft: '3px solid var(--accent-cyan)' }}>
                            <strong>Port Supply Verification:</strong> Official unloaded fish supply volumes (kg) are inspected and recorded by <strong>Port Admin & Staff</strong> upon vessel arrival at the unloading bay.
                        </div>
                    </Card>

                    <Card title="VERIFIED FISH SUPPLY DELIVERIES (RECORDED BY PORT STAFF)">
                        <div className="table-responsive" style={{ border: 'none' }}>
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Species</th>
                                        <th>Allocation</th>
                                        <th>Volume Landed</th>
                                        <th>Arrival Date</th>
                                        <th>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {myDeliveries.length > 0 ? myDeliveries.map((d) => (
                                        <tr key={d.id}>
                                            <td style={{ fontWeight: '700' }}>{d.fish_name || `Species #${d.fish}`}</td>
                                            <td>{d.retailer_name || 'General Port Supply'}</td>
                                            <td style={{ fontWeight: '700', color: 'var(--accent-cyan)' }}>{Number(d.quantity).toLocaleString()} kg</td>
                                            <td>{d.delivery_date}</td>
                                            <td>
                                                <span style={{
                                                    padding: '4px 10px',
                                                    borderRadius: '12px',
                                                    fontSize: '0.7rem',
                                                    fontWeight: '800',
                                                    textTransform: 'uppercase',
                                                    background: 'rgba(16, 185, 129, 0.1)',
                                                    color: 'var(--success-green)',
                                                    border: '1px solid rgba(16, 185, 129, 0.3)'
                                                }}>
                                                    {d.delivery_status || 'Delivered'}
                                                </span>
                                            </td>
                                        </tr>
                                    )) : (
                                        <tr>
                                            <td colSpan={5} style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)' }}>
                                                No fish supply deliveries recorded for this vessel yet.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                </div>
            </div>
        );
    }

    return (
        <div className="page-fade-in">
            <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '15px' }}>
                <div>
                    <h1 style={{ margin: 0, color: 'var(--text-main)', fontSize: isMobile ? '1.5rem' : '2rem' }}>
                        {isAssistedMode
                            ? `Manage Stalls — ${retailer?.business_name || 'Select a Stall'}`
                            : `My Stall — ${retailer?.business_name || 'Stall Management'}`}
                    </h1>
                    <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                        {isAssistedMode
                            ? `Stall #${retailer?.stall_number || 'N/A'} | Owner: ${retailer?.owner_name || 'Verified Operator'} | ${role === 'staff' ? 'Port Staff' : 'Port Admin'} Assisted Encoding`
                            : `Stall #${retailer?.stall_number || 'N/A'} | Retailer Stall Availability & Price Console`}
                    </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    {pendingCount > 0 && (
                        <button
                            onClick={handleSync}
                            disabled={syncing || !isOnline}
                            style={{
                                padding: '8px 16px',
                                background: isOnline ? 'var(--accent-cyan)' : 'var(--text-muted)',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '20px',
                                fontWeight: '800',
                                fontSize: '0.75rem',
                                cursor: isOnline ? 'pointer' : 'not-allowed'
                            }}
                        >
                            {syncing ? 'SYNCING...' : `SYNC ${pendingCount} OFFLINE RECORD(S)`}
                        </button>
                    )}
                    <div style={{
                        padding: '8px 15px',
                        borderRadius: '20px',
                        background: isOnline ? 'rgba(46, 213, 115, 0.1)' : 'rgba(255, 71, 87, 0.1)',
                        color: isOnline ? 'var(--success-green)' : 'var(--fail-red)',
                        fontSize: '0.7rem',
                        fontWeight: 'bold',
                        border: `1px solid ${isOnline ? 'var(--success-green)' : 'var(--fail-red)'}`,
                        textTransform: 'uppercase',
                        letterSpacing: '1px'
                    }}>
                        {isOnline ? '● ONLINE' : '○ OFFLINE MODE (SAVES LOCALLY)'}
                    </div>
                </div>
            </div>

            {/* ASSISTED STALL PICKER FOR PORT STAFF & ADMIN */}
            {isAssistedMode ? (
                <div style={{
                    marginBottom: '20px',
                    padding: '16px 18px',
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    borderLeft: '4px solid var(--primary-navy)',
                    borderRadius: 'var(--radius-sm)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '14px'
                }}>
                    <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                            <span style={{
                                padding: '2px 8px',
                                borderRadius: '4px',
                                background: 'var(--primary-navy)',
                                color: '#ffffff',
                                fontSize: '0.68rem',
                                fontWeight: '800',
                                letterSpacing: '0.6px'
                            }}>
                                {role === 'staff' ? 'STAFF ASSISTED MODE' : 'ADMIN ASSISTED MODE'}
                            </span>
                            {retailer && (
                                <span style={{ fontSize: '0.78rem', fontWeight: '700', color: '#0f172a' }}>
                                    Editing Stall {retailer.stall_number} ({retailer.business_name})
                                </span>
                            )}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                            Add, edit, or adjust fish stock and retail prices on behalf of a stall retailer. Every change syncs immediately to the <strong>Stall Map</strong> and sends a notification to the stall owner.
                        </div>
                    </div>

                    <div style={{ flex: '0 1 340px', width: isMobile ? '100%' : '340px' }}>
                        <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: '800', color: '#475569', marginBottom: '5px', textTransform: 'uppercase' }}>
                            Select Active Retailer Stall ({activeRetailers.length} occupied)
                        </label>
                        <select
                            value={selectedRetailerId}
                            onChange={(e) => handleSelectAssistedStall(e.target.value)}
                            disabled={activeRetailers.length === 0}
                            style={{
                                width: '100%',
                                padding: '9px 10px',
                                border: '1px solid #94a3b8',
                                borderRadius: '6px',
                                fontSize: '0.84rem',
                                fontWeight: '700',
                                background: '#ffffff',
                                color: '#0f172a'
                            }}
                        >
                            {activeRetailers.length === 0 ? (
                                <option value="">No active occupied stalls available</option>
                            ) : (
                                activeRetailers.map((r) => (
                                    <option key={r.id} value={r.id}>
                                        {r.stall_number} — {r.business_name} ({r.owner_name || 'Operator'})
                                    </option>
                                ))
                            )}
                        </select>
                    </div>
                </div>
            ) : (
                <div style={{
                    marginBottom: '24px',
                    padding: '12px 18px',
                    background: 'rgba(16, 185, 129, 0.08)',
                    borderLeft: '4px solid var(--success-green)',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '0.82rem',
                    color: 'var(--text-main)'
                }}>
                    <strong>Stall Availability &amp; Price Listing:</strong> Post which fish species are currently available at your stall and your retail price (₱/kg). Your entries update your stall on the <strong>Interactive Stall Map</strong> and <strong>Live Fish Prices</strong> table without altering the port's official wholesale supply statistics.
                </div>
            )}

            {successToast && (
                <div style={{
                    padding: '12px 16px',
                    background: '#ecfdf5',
                    border: '1px solid #86efac',
                    color: '#166534',
                    borderRadius: '6px',
                    marginBottom: '18px',
                    fontSize: '0.82rem',
                    fontWeight: '700',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px'
                }}>
                    <span>✓ {successToast}</span>
                    <button
                        type="button"
                        onClick={() => setSuccessToast('')}
                        style={{ background: 'none', border: 'none', color: '#166534', fontWeight: '800', cursor: 'pointer' }}
                    >
                        ✕
                    </button>
                </div>
            )}

            {error && (
                <div style={{ padding: '16px', background: 'rgba(255, 71, 87, 0.1)', border: '1px solid var(--fail-red)', color: 'var(--fail-red)', borderRadius: '4px', marginBottom: '20px' }}>
                    {error}
                </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1.85fr', gap: '25px', alignItems: 'start' }}>
                {/* ADD/EDIT AVAILABLE FISH FORM */}
                <Card title={
                    editingId
                        ? (isAssistedMode ? `UPDATE STALL ${retailer?.stall_number || ''} LISTING` : "UPDATE STALL FISH LISTING")
                        : (isAssistedMode ? `ADD FISH TO STALL ${retailer?.stall_number || ''}` : "POST AVAILABLE FISH AT MY STALL")
                }>
                    <form onSubmit={handleSubmit}>
                        <div style={{ marginBottom: '15px' }}>
                            <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: '800' }}>AVAILABLE FISH SPECIES</label>
                            <select
                                name="fish"
                                value={formData.fish}
                                onChange={handleInputChange}
                                required
                                style={{ width: '100%' }}
                            >
                                <option value="">--- SELECT SPECIES ---</option>
                                {allFish.map(f => (
                                    <option key={f.id} value={f.id}>{f.fish_name}</option>
                                ))}
                            </select>
                        </div>

                        <div style={{ marginBottom: '15px' }}>
                            <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: '800' }}>RETAIL PRICE PER KILO (₱/KG)</label>
                            <input
                                type="number"
                                name="price_per_kilo"
                                step="0.01"
                                placeholder="e.g. 180.00"
                                value={formData.price_per_kilo}
                                onChange={handleInputChange}
                                required
                                style={{ width: '100%' }}
                            />
                        </div>

                        <div style={{ marginBottom: '15px' }}>
                            <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: '800' }}>STALL AVAILABILITY STATUS</label>
                            <select
                                value={availabilityMode}
                                onChange={(e) => handleAvailabilityChange(e.target.value)}
                                style={{ width: '100%' }}
                            >
                                <option value="available">Available at Stall (In Stock)</option>
                                <option value="low_stock">Low Stock on Table (&lt; 50 kg)</option>
                                <option value="out_of_stock">Out of Stock (Sold Out)</option>
                            </select>
                        </div>

                        {availabilityMode !== 'out_of_stock' && (
                            <div style={{ marginBottom: '15px' }}>
                                <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: '800' }}>
                                    ESTIMATED STALL DISPLAY STOCK (KG ON TABLE)
                                </label>
                                <input
                                    type="number"
                                    name="quantity_available"
                                    min="1"
                                    placeholder="e.g. 50"
                                    value={formData.quantity_available}
                                    onChange={handleInputChange}
                                    required
                                    style={{ width: '100%' }}
                                />
                            </div>
                        )}

                        <div style={{ marginBottom: '15px' }}>
                            <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: '800' }}>ORIGIN / SOURCE</label>
                            <input
                                type="text"
                                name="origin"
                                list="retailer-locations-datalist"
                                placeholder="e.g. Lucena Bay, Dalahican, Palawan..."
                                value={formData.origin}
                                onChange={handleInputChange}
                                required
                                style={{ width: '100%' }}
                            />
                            <datalist id="retailer-locations-datalist">
                                {locations.map(loc => (
                                    <option key={loc.id} value={loc.location_name} />
                                ))}
                            </datalist>
                        </div>

                        <div style={{ marginBottom: '15px' }}>
                            <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: '800' }}>MARKET DATE</label>
                            <input
                                type="date"
                                name="market_date"
                                value={formData.market_date}
                                onChange={handleInputChange}
                                required
                                style={{ width: '100%' }}
                            />
                        </div>

                        <div style={{ marginBottom: '20px' }}>
                            <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: '800' }}>NOTES FOR BUYERS (OPTIONAL)</label>
                            <textarea
                                name="remarks"
                                value={formData.remarks}
                                onChange={handleInputChange}
                                placeholder="e.g. Freshly landed this morning, medium-to-large size..."
                                style={{
                                    width: '100%',
                                    minHeight: '70px',
                                    padding: '10px',
                                    background: 'var(--bg-card)',
                                    border: '1px solid var(--border-industrial)',
                                    color: 'var(--text-main)',
                                    borderRadius: 'var(--radius-sm)',
                                    fontFamily: 'inherit'
                                }}
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={submitting || (isAssistedMode && !retailer)}
                            className="btn-primary"
                            style={{
                                width: '100%',
                                padding: '12px',
                                fontWeight: '800',
                                textTransform: 'uppercase',
                                letterSpacing: '1.5px'
                            }}
                        >
                            {submitting
                                ? 'SAVING...'
                                : (editingId
                                    ? `UPDATE STALL ${retailer?.stall_number || ''} LISTING`
                                    : (isOnline
                                        ? (isAssistedMode ? `ADD FISH TO STALL ${retailer?.stall_number || ''}` : 'POST AVAILABLE FISH')
                                        : 'SAVE OFFLINE TO DEVICE'))}
                        </button>

                        {editingId && (
                            <button
                                type="button"
                                onClick={handleCancelEdit}
                                style={{
                                    width: '100%',
                                    marginTop: '10px',
                                    padding: '12px',
                                    background: 'transparent',
                                    color: 'var(--fail-red)',
                                    border: '1px solid var(--fail-red)',
                                    borderRadius: '4px',
                                    fontWeight: '800',
                                    cursor: 'pointer',
                                    textTransform: 'uppercase'
                                }}
                            >
                                CANCEL EDIT
                            </button>
                        )}
                    </form>
                </Card>

                {/* AVAILABLE FISH LIST */}
                <Card
                    title={
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', width: '100%' }}>
                            <div>
                                <span>
                                    {isAssistedMode
                                        ? `FISH CURRENTLY LISTED AT STALL ${retailer?.stall_number || ''}`
                                        : 'FISH CURRENTLY AVAILABLE AT MY STALL'}
                                </span>
                                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                                    {isAssistedMode
                                        ? `Showing ${filteredPrices.length} fish listing(s) for ${retailer?.business_name || 'selected stall'}`
                                        : 'Turn on Hands-Free Auto-Deplete or use 1-Tap buttons as fish sells down on your table'}
                                </div>
                            </div>
                            {!isAssistedMode && (
                                <button
                                    type="button"
                                    onClick={() => setAutoDeplete(!autoDeplete)}
                                    style={{
                                        padding: '7px 14px',
                                        borderRadius: '6px',
                                        border: autoDeplete ? '1px solid var(--success-green)' : '1px solid var(--border-industrial)',
                                        background: autoDeplete ? 'rgba(16, 185, 129, 0.14)' : 'var(--secondary-blue)',
                                        color: autoDeplete ? 'var(--success-green)' : 'var(--text-main)',
                                        fontSize: '0.72rem',
                                        fontWeight: '800',
                                        cursor: 'pointer'
                                    }}
                                >
                                    {autoDeplete ? 'Auto-Deplete: ON (-10kg / cycle)' : 'Auto-Deplete: OFF'}
                                </button>
                            )}
                        </div>
                    }
                >
                    <div style={{ marginBottom: '16px' }}>
                        <input
                            type="text"
                            placeholder="Search available fish by species, category, origin, or date..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            style={{ width: '100%', padding: '12px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)', outline: 'none', background: 'var(--bg-card)', color: 'var(--text-main)' }}
                        />
                    </div>
                    <div className="table-responsive" style={{ border: 'none' }}>
                        <table className="table">
                            <thead>
                                <tr>
                                    <th>Species</th>
                                    <th>Retail Price</th>
                                    <th>Stall Availability &amp; Volume</th>
                                    <th>1-Tap Quick Deduct</th>
                                    <th>Origin / Date</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loadingStallPrices ? (
                                    <tr>
                                        <td colSpan={6} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                                            Loading stall fish listings...
                                        </td>
                                    </tr>
                                ) : filteredPrices.length > 0 ? filteredPrices.map((p) => {
                                    const badge = getAvailabilityBadge(p.quantity_available);
                                    const curQty = Number(p.quantity_available || 0);
                                    return (
                                        <tr key={p.id}>
                                            <td style={{ fontWeight: '800' }}>{p.fish_name}</td>
                                            <td style={{ color: 'var(--accent-cyan)', fontWeight: '800' }}>₱{parseFloat(p.price_per_kilo).toFixed(2)}/kg</td>
                                            <td>
                                                <span style={{
                                                    padding: '4px 10px',
                                                    borderRadius: '12px',
                                                    fontSize: '0.7rem',
                                                    fontWeight: '800',
                                                    color: badge.color,
                                                    background: badge.bg
                                                }}>
                                                    {badge.label}
                                                </span>
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                                                    {curQty > 0 ? (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleQuickStockAdjust(p, curQty - 10)}
                                                                style={{
                                                                    padding: '4px 8px',
                                                                    fontSize: '0.68rem',
                                                                    fontWeight: '800',
                                                                    borderRadius: '6px',
                                                                    border: '1px solid var(--accent-cyan)',
                                                                    background: 'rgba(14, 165, 233, 0.08)',
                                                                    color: 'var(--accent-cyan)',
                                                                    cursor: 'pointer'
                                                                }}
                                                                title="Deduct 10 kg sold"
                                                            >
                                                                -10 kg
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleQuickStockAdjust(p, 25)}
                                                                style={{
                                                                    padding: '4px 8px',
                                                                    fontSize: '0.68rem',
                                                                    fontWeight: '800',
                                                                    borderRadius: '6px',
                                                                    border: '1px solid var(--safety-orange)',
                                                                    background: 'rgba(245, 158, 11, 0.1)',
                                                                    color: 'var(--safety-orange)',
                                                                    cursor: 'pointer'
                                                                }}
                                                                title="Mark as Low Stock (25 kg)"
                                                            >
                                                                Low Stock
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleQuickStockAdjust(p, 0)}
                                                                style={{
                                                                    padding: '4px 8px',
                                                                    fontSize: '0.68rem',
                                                                    fontWeight: '800',
                                                                    borderRadius: '6px',
                                                                    border: '1px solid var(--fail-red)',
                                                                    background: 'rgba(239, 68, 68, 0.1)',
                                                                    color: 'var(--fail-red)',
                                                                    cursor: 'pointer'
                                                                }}
                                                                title="Mark Sold Out (0 kg)"
                                                            >
                                                                Sold Out
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleQuickStockAdjust(p, 100)}
                                                            style={{
                                                                padding: '4px 10px',
                                                                fontSize: '0.68rem',
                                                                fontWeight: '800',
                                                                borderRadius: '6px',
                                                                border: '1px solid var(--success-green)',
                                                                background: 'rgba(16, 185, 129, 0.1)',
                                                                color: 'var(--success-green)',
                                                                cursor: 'pointer'
                                                            }}
                                                            title="Restock (100 kg)"
                                                        >
                                                            Restock (100 kg)
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                            <td style={{ fontSize: '0.76rem' }}>
                                                <div style={{ fontWeight: '700' }}>{p.origin || 'Local Catch'}</div>
                                                <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>{p.market_date}</div>
                                                {p.created_by_role && (
                                                    <div style={{ marginTop: '3px' }}>
                                                        <span style={{
                                                            display: 'inline-block',
                                                            padding: '1px 6px',
                                                            borderRadius: '4px',
                                                            fontSize: '0.64rem',
                                                            fontWeight: '700',
                                                            background: p.created_by_role === 'staff'
                                                                ? '#e0f2fe'
                                                                : p.created_by_role === 'admin'
                                                                    ? '#ede9fe'
                                                                    : '#f1f5f9',
                                                            color: p.created_by_role === 'staff'
                                                                ? '#0369a1'
                                                                : p.created_by_role === 'admin'
                                                                    ? '#6d28d9'
                                                                    : '#475569'
                                                        }}>
                                                            {p.created_by_role === 'staff'
                                                                ? `Staff: ${p.created_by_name}`
                                                                : p.created_by_role === 'admin'
                                                                    ? `Admin: ${p.created_by_name}`
                                                                    : 'Stall Owner'}
                                                        </span>
                                                    </div>
                                                )}
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', gap: '8px' }}>
                                                    <button
                                                        onClick={() => handleEdit(p)}
                                                        style={{
                                                            background: 'transparent',
                                                            border: '1px solid var(--accent-cyan)',
                                                            color: 'var(--accent-cyan)',
                                                            padding: '5px 10px',
                                                            borderRadius: '4px',
                                                            cursor: 'pointer',
                                                            fontSize: '0.7rem',
                                                            fontWeight: '700'
                                                        }}
                                                    >
                                                        EDIT
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(p.id)}
                                                        style={{
                                                            background: 'transparent',
                                                            border: '1px solid var(--fail-red)',
                                                            color: 'var(--fail-red)',
                                                            padding: '5px 10px',
                                                            borderRadius: '4px',
                                                            cursor: 'pointer',
                                                            fontSize: '0.7rem',
                                                            fontWeight: '700'
                                                        }}
                                                    >
                                                        REMOVE
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                }) : (
                                    <tr>
                                        <td colSpan={6} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                                            NO AVAILABLE FISH LISTINGS MATCH YOUR SEARCH
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </Card>
            </div>
        </div>
    );
};

export default MyProducts;
