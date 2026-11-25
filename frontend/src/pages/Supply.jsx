import React, { useState, useEffect } from 'react';
import Card from '../components/Card';
import api, { supplyApi } from '../api';
import Table from '../components/Table';
import LoadingSpinner from '../components/LoadingSpinner';

const QUEZON_LOCATION_PRESETS = [
    { name: 'Tayabas Bay', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.8200, lng: 121.6400 },
    { name: 'Lucena City (Dalahican)', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.9038, lng: 121.6214 },
    { name: 'Pagbilao', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.9350, lng: 121.7150 },
    { name: 'Sariaya', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.8950, lng: 121.5450 },
    { name: 'Padre Burgos', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.9167, lng: 121.8167 },
    { name: 'Unisan', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.8389, lng: 121.9772 },
    { name: 'Pitogo', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.7833, lng: 122.0833 },
    { name: 'General Luna', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.6833, lng: 122.1667 },
    { name: 'Catanauan', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.5917, lng: 122.3222 },
    { name: 'Mulanay', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.5222, lng: 122.4028 },
    { name: 'San Narciso', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.5667, lng: 122.5667 },
    { name: 'San Andres', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.3225, lng: 122.6775 },
    { name: 'Mauban', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 14.1833, lng: 121.7333 },
    { name: 'Atimonan', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 14.0150, lng: 121.9250 },
    { name: 'Gumaca', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.9214, lng: 122.1003 },
    { name: 'Calauag', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.9575, lng: 122.2875 },
    { name: 'Guinayangan', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 13.8972, lng: 122.4539 },
    { name: 'Alabat', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 14.1031, lng: 122.0122 },
    { name: 'Perez', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 14.1950, lng: 121.9267 },
    { name: 'Polillo', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 14.7167, lng: 121.9150 },
    { name: 'Panukulan', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 14.8850, lng: 121.8450 },
    { name: 'Burdeos', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 14.8417, lng: 121.9708 },
    { name: 'Infanta', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 14.7450, lng: 121.6850 },
    { name: 'Real', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 14.6450, lng: 121.6250 },
    { name: 'Dolores', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 14.0167, lng: 121.4333 },
    { name: 'Lamon Bay', region: 'CALABARZON (Region IV-A)', province: 'Quezon', lat: 14.2200, lng: 122.0500 },
    { name: 'Ragay Gulf', region: 'Bicol (Region V)', province: 'Camarines Sur', lat: 13.6800, lng: 122.5800 },
];

const Supply = () => {
    const [locations, setLocations] = useState([]);
    const [suppliers, setSuppliers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [showLocForm, setShowLocForm] = useState(false);

    const [locFormData, setLocFormData] = useState({
        location_name: '',
        region: 'CALABARZON (Region IV-A)',
        province: 'Quezon',
        latitude: '13.8500',
        longitude: '121.6400',
        description: ''
    });

    const [formData, setFormData] = useState({
        supplier_type: 'vessel',
        supplier_name: '',
        boat_name: '',
        fishing_location: '',
        contact_number: '',
        status: 'at_sea',
        arrival_date: new Date().toISOString().split('T')[0]
    });

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        window.addEventListener('resize', handleResize);

        Promise.all([
            api.get('locations/'),
            supplyApi.getAll()
        ]).then(([locRes, supRes]) => {
            setLocations(locRes.data);
            setSuppliers(supRes.data);
            setLoading(false);
        }).catch(err => {
            console.error(err);
            setLoading(false);
        });

        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const handleAddSupplier = async (e) => {
        e.preventDefault();
        try {
            const payload = {
                ...formData,
                fishing_location: parseInt(formData.fishing_location)
            };
            const res = await supplyApi.create(payload);
            setSuppliers([res.data, ...suppliers]);
            setFormData({
                supplier_type: 'vessel',
                supplier_name: '',
                boat_name: '',
                fishing_location: '',
                contact_number: '',
                status: 'at_sea',
                arrival_date: new Date().toISOString().split('T')[0]
            });
            alert('Supplier added successfully!');
        } catch (err) {
            console.error(err);
            alert('Failed to add supplier. Check your inputs.');
        }
    };

    const handleDeleteSupplier = async (id) => {
        if (!window.confirm('Are you sure you want to delete this supplier?')) return;
        try {
            await supplyApi.delete(id);
            setSuppliers(suppliers.filter(s => s.id !== id));
        } catch (err) {
            console.error(err);
            alert('Failed to delete supplier.');
        }
    };

    const handleUpdateStatus = async (id, newStatus) => {
        try {
            await supplyApi.update(id, { status: newStatus });
            setSuppliers(suppliers.map(s => s.id === id ? { ...s, status: newStatus } : s));
        } catch (err) {
            console.error(err);
            alert('Failed to update status.');
        }
    };

    const handleAddLocation = async (e) => {
        e.preventDefault();
        try {
            const payload = {
                location_name: locFormData.location_name.trim(),
                region: locFormData.region.trim() || 'CALABARZON (Region IV-A)',
                province: locFormData.province.trim() || 'Quezon',
                latitude: parseFloat(locFormData.latitude) || 13.8500,
                longitude: parseFloat(locFormData.longitude) || 121.6400,
                description: locFormData.description
            };
            const res = await api.post('locations/', payload);
            setLocations([res.data, ...locations]);
            setLocFormData({
                location_name: '',
                region: 'CALABARZON (Region IV-A)',
                province: 'Quezon',
                latitude: '13.8500',
                longitude: '121.6400',
                description: ''
            });
            setShowLocForm(false);
            alert(`Fishing Location "${res.data.location_name}" added successfully!`);
        } catch (err) {
            console.error(err);
            alert('Failed to add fishing location. Please check your inputs.');
        }
    };

    const handleDeleteLocation = async (id, name) => {
        if (!window.confirm(`Are you sure you want to delete "${name}" from Fishing Locations Reference?`)) return;
        try {
            await api.delete(`locations/${id}/`);
            setLocations(locations.filter(l => l.id !== id));
        } catch (err) {
            console.error(err);
            alert('Failed to delete fishing location.');
        }
    };

    const handlePresetSelect = (presetName) => {
        const preset = QUEZON_LOCATION_PRESETS.find(p => p.name === presetName);
        if (preset) {
            setLocFormData({
                location_name: preset.name,
                region: preset.region,
                province: preset.province,
                latitude: String(preset.lat),
                longitude: String(preset.lng),
                description: `Fishing ground and supply origin in ${preset.name}, ${preset.province}`
            });
        }
    };

    const locationColumns = [
        {
            header: 'Fishing Ground / Municipality',
            accessor: 'location_name',
            render: (row) => (
                <span style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>
                    {row.location_name}
                </span>
            )
        },
        { header: 'Region', accessor: 'region' },
        { header: 'Province', accessor: 'province' },
        {
            header: 'Coordinates (Lat, Lng)',
            accessor: 'latitude',
            render: (row) => (
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                    {Number(row.latitude || 0).toFixed(4)}° N, {Number(row.longitude || 0).toFixed(4)}° E
                </span>
            )
        },
        {
            header: 'Actions',
            accessor: 'id',
            render: (row) => (
                <button
                    onClick={() => handleDeleteLocation(row.id, row.location_name)}
                    style={{
                        padding: '4px 10px',
                        backgroundColor: 'var(--fail-red)',
                        color: 'white',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        fontSize: '0.75rem',
                        fontWeight: 'bold'
                    }}
                >
                    Delete
                </button>
            )
        }
    ];

    const supplierColumns = [
        { 
            header: 'Type', 
            accessor: 'supplier_type',
            render: (row) => (
                <span style={{ 
                    padding: '4px 8px', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 'bold',
                    background: row.supplier_type === 'vessel' ? 'rgba(14, 165, 233, 0.12)' : 'rgba(16, 185, 129, 0.12)',
                    color: row.supplier_type === 'vessel' ? 'var(--accent-cyan)' : 'var(--success-green)'
                }}>
                    {row.supplier_type === 'vessel' ? 'VESSEL' : 'EXTERNAL'}
                </span>
            )
        },
        { header: 'Supplier Name', accessor: 'supplier_name' },
        { 
            header: 'Vehicle / Boat', 
            accessor: 'boat_name',
            render: (row) => row.boat_name ? row.boat_name : <span style={{ color: 'var(--text-muted)' }}>N/A</span>
        },
        {
            header: 'Fishing Ground / Origin',
            accessor: 'location_name',
            render: (row) => (
                <span style={{ fontWeight: '700', color: 'var(--primary-navy)' }}>
                    {row.location_name || 'Tayabas Bay'}
                </span>
            )
        },
        { 
            header: 'Status', 
            accessor: 'status',
            render: (row) => (
                <select 
                    value={row.status}
                    onChange={(e) => handleUpdateStatus(row.id, e.target.value)}
                    style={{
                        width: 'auto',
                        minWidth: '125px',
                        padding: '5px 10px',
                        borderRadius: '20px',
                        fontSize: '0.72rem',
                        textTransform: 'uppercase',
                        fontWeight: 'bold',
                        border: `1px solid ${(row.status === 'docked' || row.status === 'arrived') ? 'var(--success-green)' : row.status === 'in_transit' ? 'var(--accent-cyan)' : 'var(--safety-orange)'}`,
                        background: (row.status === 'docked' || row.status === 'arrived') ? 'rgba(16, 185, 129, 0.1)' : row.status === 'in_transit' ? 'rgba(14, 165, 233, 0.1)' : 'rgba(245, 158, 11, 0.1)',
                        color: (row.status === 'docked' || row.status === 'arrived') ? 'var(--success-green)' : row.status === 'in_transit' ? 'var(--accent-cyan)' : 'var(--safety-orange)',
                        outline: 'none',
                        cursor: 'pointer'
                    }}
                >
                    <option value="at_sea">AT SEA</option>
                    <option value="in_transit">IN TRANSIT</option>
                    <option value="docked">DOCKED</option>
                    <option value="arrived">ARRIVED</option>
                </select>
            )
        },
        { header: 'Arrival Date', accessor: 'arrival_date' },
        { 
            header: 'Actions', 
            accessor: 'id',
            render: (row) => (
                <button 
                    onClick={() => handleDeleteSupplier(row.id)}
                    style={{
                        padding: '4px 10px',
                        backgroundColor: 'var(--fail-red)',
                        color: 'white',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        fontSize: '0.75rem',
                        fontWeight: 'bold'
                    }}
                >
                    Delete
                </button>
            )
        }
    ];

    const filteredSuppliers = suppliers.filter(s => {
        const matchesSearch = s.supplier_name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                              (s.boat_name && s.boat_name.toLowerCase().includes(searchQuery.toLowerCase()));
        const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
        return matchesSearch && matchesStatus;
    });

    if (loading) return <LoadingSpinner size="60px" />;

    return (
        <div className="page-fade-in">
            <div style={{ marginBottom: '30px' }}>
                <h1 style={{ margin: 0, color: 'var(--primary-navy)', fontSize: isMobile ? '1.5rem' : '2rem' }}>Supply Sources</h1>
                <p style={{ color: 'var(--text-muted)' }}>Manage suppliers, vessels, and active fishing locations</p>
            </div>

            <Card title="Add New Supplier" style={{ marginBottom: '30px', padding: isMobile ? '15px' : '25px' }}>
                <form onSubmit={handleAddSupplier} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(220px, 1fr))', gap: '15px' }}>
                    <div style={{ gridColumn: '1 / -1' }}>
                        <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '5px', fontWeight: 'bold', color: 'var(--text-muted)' }}>Supplier Type *</label>
                        <select 
                            required 
                            value={formData.supplier_type} 
                            onChange={e => {
                                const t = e.target.value;
                                setFormData({
                                    ...formData, 
                                    supplier_type: t, 
                                    status: t === 'vessel' ? 'at_sea' : 'in_transit',
                                    boat_name: ''
                                });
                            }}
                            style={{ padding: '10px', width: '100%', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-industrial)' }}
                        >
                            <option value="vessel">Fishing Vessel</option>
                            <option value="external">External Supplier (Land Transport)</option>
                        </select>
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '5px', fontWeight: 'bold', color: 'var(--text-muted)' }}>Supplier Name *</label>
                        <input required type="text" value={formData.supplier_name} onChange={e => setFormData({...formData, supplier_name: e.target.value})} />
                    </div>
                    {formData.supplier_type === 'vessel' && (
                        <div>
                            <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '5px', fontWeight: 'bold', color: 'var(--text-muted)' }}>Boat Name *</label>
                            <input required type="text" value={formData.boat_name} onChange={e => setFormData({...formData, boat_name: e.target.value})} />
                        </div>
                    )}
                    <div>
                        <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '5px', fontWeight: 'bold', color: 'var(--text-muted)' }}>Contact Number *</label>
                        <input required type="text" value={formData.contact_number} onChange={e => setFormData({...formData, contact_number: e.target.value})} />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '5px', fontWeight: 'bold', color: 'var(--text-muted)' }}>{formData.supplier_type === 'vessel' ? 'Fishing Location' : 'Origin Place / Municipality'} *</label>
                        <select required value={formData.fishing_location} onChange={e => setFormData({...formData, fishing_location: e.target.value})}>
                            <option value="">Select a location...</option>
                            {locations.map(loc => (
                                <option key={loc.id} value={loc.id}>{loc.location_name} ({loc.province})</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '5px', fontWeight: 'bold', color: 'var(--text-muted)' }}>Status *</label>
                        <select required value={formData.status} onChange={e => setFormData({...formData, status: e.target.value})}>
                            {formData.supplier_type === 'vessel' && <option value="at_sea">At Sea</option>}
                            <option value="in_transit">In Transit</option>
                            {formData.supplier_type === 'vessel' && <option value="docked">Docked</option>}
                            {formData.supplier_type === 'external' && <option value="arrived">Arrived</option>}
                        </select>
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '5px', fontWeight: 'bold', color: 'var(--text-muted)' }}>Arrival Date *</label>
                        <input required type="date" value={formData.arrival_date} onChange={e => setFormData({...formData, arrival_date: e.target.value})} />
                    </div>
                    <div style={{ gridColumn: '1 / -1', marginTop: '10px' }}>
                        <button type="submit" className="btn-primary" style={{ padding: '12px 28px', width: isMobile ? '100%' : 'auto' }}>
                            Add Supplier
                        </button>
                    </div>
                </form>
            </Card>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '30px' }}>
                <Card title="Active Suppliers">
                    <div style={{ display: 'flex', gap: '15px', marginBottom: '20px', flexWrap: 'wrap' }}>
                        <input 
                            type="text" 
                            placeholder="Search by supplier or boat name..." 
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            style={{ flex: '1', padding: '10px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)' }}
                        />
                        <select 
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            style={{ padding: '10px', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)' }}
                        >
                            <option value="all">All Status</option>
                            <option value="at_sea">At Sea</option>
                            <option value="in_transit">In Transit</option>
                            <option value="docked">Docked</option>
                            <option value="arrived">Arrived</option>
                        </select>
                    </div>
                    {filteredSuppliers.length === 0 ? (
                        <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)' }}>No suppliers match your filters.</div>
                    ) : (
                        <div style={{ overflowX: 'auto' }}>
                            <Table columns={supplierColumns} data={filteredSuppliers} />
                        </div>
                    )}
                </Card>

                <Card
                    title={
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', width: '100%' }}>
                            <span>FISHING LOCATIONS REFERENCE ({locations.length})</span>
                            <button
                                type="button"
                                onClick={() => setShowLocForm(!showLocForm)}
                                className="btn-primary"
                                style={{ padding: '7px 14px', fontSize: '0.75rem' }}
                            >
                                {showLocForm ? 'Cancel' : '+ Add Fishing Location'}
                            </button>
                        </div>
                    }
                >
                    {showLocForm && (
                        <form
                            onSubmit={handleAddLocation}
                            style={{
                                marginBottom: '22px',
                                padding: '18px',
                                background: 'var(--secondary-blue)',
                                borderRadius: '8px',
                                border: '1px solid var(--border-industrial)',
                                display: 'grid',
                                gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(200px, 1fr))',
                                gap: '14px'
                            }}
                        >
                            <div style={{ gridColumn: '1 / -1' }}>
                                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '800', color: 'var(--primary-navy)', marginBottom: '5px' }}>
                                    Quick-Fill Quezon / Regional Municipality Preset (Optional)
                                </label>
                                <select
                                    defaultValue=""
                                    onChange={(e) => handlePresetSelect(e.target.value)}
                                    style={{ width: '100%', padding: '9px', borderRadius: '6px', border: '1px solid var(--border-industrial)' }}
                                >
                                    <option value="">--- Choose a Municipality to Auto-Fill Coordinates or Type Below ---</option>
                                    {QUEZON_LOCATION_PRESETS.map(p => (
                                        <option key={p.name} value={p.name}>
                                            {p.name} ({p.province} — {p.lat}° N, {p.lng}° E)
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>
                                    Fishing Ground / Municipality *
                                </label>
                                <input
                                    required
                                    type="text"
                                    placeholder="e.g., Mauban or Padre Burgos"
                                    value={locFormData.location_name}
                                    onChange={(e) => setLocFormData({ ...locFormData, location_name: e.target.value })}
                                />
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>
                                    Region *
                                </label>
                                <input
                                    required
                                    type="text"
                                    placeholder="e.g., CALABARZON (Region IV-A)"
                                    value={locFormData.region}
                                    onChange={(e) => setLocFormData({ ...locFormData, region: e.target.value })}
                                />
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>
                                    Province *
                                </label>
                                <input
                                    required
                                    type="text"
                                    placeholder="e.g., Quezon"
                                    value={locFormData.province}
                                    onChange={(e) => setLocFormData({ ...locFormData, province: e.target.value })}
                                />
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>
                                    Latitude (°N) *
                                </label>
                                <input
                                    required
                                    type="number"
                                    step="any"
                                    value={locFormData.latitude}
                                    onChange={(e) => setLocFormData({ ...locFormData, latitude: e.target.value })}
                                />
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '4px' }}>
                                    Longitude (°E) *
                                </label>
                                <input
                                    required
                                    type="number"
                                    step="any"
                                    value={locFormData.longitude}
                                    onChange={(e) => setLocFormData({ ...locFormData, longitude: e.target.value })}
                                />
                            </div>

                            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
                                <button
                                    type="button"
                                    onClick={() => setShowLocForm(false)}
                                    style={{ padding: '10px 18px', background: 'white', border: '1px solid var(--border-industrial)', borderRadius: '6px', cursor: 'pointer', fontWeight: '700' }}
                                >
                                    Cancel
                                </button>
                                <button type="submit" className="btn-primary" style={{ padding: '10px 22px' }}>
                                    Save Fishing Location
                                </button>
                            </div>
                        </form>
                    )}

                    <div style={{ overflowX: 'auto' }}>
                        <Table columns={locationColumns} data={locations} />
                    </div>
                </Card>
            </div>
        </div>
    );
};

export default Supply;

