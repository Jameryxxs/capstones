import React, { useState, useEffect } from 'react';
import Card from '../components/Card';
import api from '../api';
import LoadingSpinner from '../components/LoadingSpinner';

const BulletinManagement = () => {
    const [bulletins, setBulletins] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 900);
    const [editingId, setEditingId] = useState(null);
    const [formData, setFormData] = useState({
        title: '',
        content: '',
        category: 'info',
        is_active: true
    });

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 900);
        window.addEventListener('resize', handleResize);
        fetchBulletins();
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const fetchBulletins = async () => {
        try {
            const res = await api.get('bulletins/');
            // Handle both array and paginated response
            const data = Array.isArray(res.data) ? res.data : (res.data.results || []);
            setBulletins(data);
            setLoading(false);
        } catch (err) {
            console.error('Failed to fetch_bulletins:', err);
            setBulletins([]); // Default to empty array on error
            setLoading(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            if (editingId) {
                await api.put(`bulletins/${editingId}/`, formData);
                alert('Bulletin updated successfully!');
            } else {
                await api.post('bulletins/', formData);
                alert('Bulletin posted successfully!');
            }
            setFormData({ title: '', content: '', category: 'info', is_active: true });
            setEditingId(null);
            fetchBulletins();
        } catch (err) {
            console.error('Failed to save_bulletin:', err);
            alert('Error saving bulletin.');
        }
    };

    const handleEdit = (bulletin) => {
        setFormData({
            title: bulletin.title,
            content: bulletin.content,
            category: bulletin.category,
            is_active: bulletin.is_active
        });
        setEditingId(bulletin.id);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Are you sure you want to delete this bulletin?')) return;
        try {
            await api.delete(`bulletins/${id}/`);
            fetchBulletins();
        } catch (err) {
            console.error('Failed to delete_bulletin:', err);
        }
    };

    if (loading) return <LoadingSpinner size="60px" />;

    return (
        <div className="page-fade-in">
            <div style={{ marginBottom: '30px' }}>
                <h1 style={{ margin: 0, color: 'var(--text-main)', fontSize: '2rem' }}>
                    Bulletin Management
                </h1>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                    Post and Edit Market Advisories
                </p>
            </div>

            <div style={{ 
                display: 'grid', 
                gridTemplateColumns: isMobile ? '1fr' : '380px 1fr', 
                gap: '30px', 
                alignItems: 'start' 
            }}>
                <Card title={editingId ? 'EDIT BULLETIN' : 'POST NEW BULLETIN'}>
                    <form onSubmit={handleSubmit}>
                        <div style={{ marginBottom: '15px' }}>
                            <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>TITLE</label>
                            <input 
                                type="text" 
                                value={formData.title}
                                onChange={(e) => setFormData({...formData, title: e.target.value})}
                                required
                                placeholder="e.g., Weather Advisory: Strong Gale Warning"
                            />
                        </div>

                        <div style={{ marginBottom: '15px' }}>
                            <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>CATEGORY</label>
                            <select 
                                value={formData.category}
                                onChange={(e) => setFormData({...formData, category: e.target.value})}
                            >
                                <option value="info">Information</option>
                                <option value="urgent">Urgent Advisory</option>
                                <option value="weather">Weather Warning</option>
                            </select>
                        </div>

                        <div style={{ marginBottom: '20px' }}>
                            <label style={{ display: 'block', marginBottom: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>CONTENT</label>
                            <textarea 
                                value={formData.content}
                                onChange={(e) => setFormData({...formData, content: e.target.value})}
                                required
                                rows="6"
                                placeholder="Write the full advisory announcement for port stakeholders..."
                                style={{ width: '100%', padding: '12px', background: 'var(--bg-main)', border: '1px solid var(--border-industrial)', color: 'var(--text-main)', borderRadius: 'var(--radius-sm)' }}
                            />
                        </div>

                        <div style={{ display: 'flex', gap: '10px' }}>
                            <button type="submit" className="btn-primary" style={{ flex: 1, padding: '12px' }}>
                                {editingId ? 'UPDATE BULLETIN' : 'POST BULLETIN'}
                            </button>
                            {editingId && (
                                <button 
                                    type="button" 
                                    onClick={() => { setEditingId(null); setFormData({ title: '', content: '', category: 'info', is_active: true }); }}
                                    style={{ padding: '12px 16px', background: 'transparent', border: '1px solid var(--border-industrial)', borderRadius: 'var(--radius-sm)', color: 'var(--text-muted)', fontWeight: 'bold', cursor: 'pointer' }}
                                >
                                    CANCEL
                                </button>
                            )}
                        </div>
                    </form>
                </Card>

                <div>
                    <h3 style={{ margin: '0 0 16px 0', color: 'var(--text-main)', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '1px' }}>
                        ACTIVE BULLETINS ({bulletins.length})
                    </h3>
                    <div style={{ display: 'grid', gap: '15px' }}>
                        {bulletins.length === 0 ? (
                            <Card style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                                No bulletins posted yet.
                            </Card>
                        ) : (
                            bulletins.map(bulletin => (
                                <Card key={bulletin.id} style={{ borderLeft: `4px solid ${bulletin.category === 'weather' ? 'var(--fail-red)' : bulletin.category === 'urgent' ? 'var(--safety-orange)' : 'var(--accent-cyan)'}` }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '15px', flexWrap: 'wrap' }}>
                                        <div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                                                <h4 style={{ margin: 0, color: 'var(--text-main)', fontSize: '1rem' }}>{bulletin.title}</h4>
                                                <span style={{
                                                    padding: '2px 8px',
                                                    borderRadius: '12px',
                                                    fontSize: '0.65rem',
                                                    fontWeight: '800',
                                                    textTransform: 'uppercase',
                                                    background: bulletin.category === 'weather' ? 'rgba(239, 68, 68, 0.1)' : bulletin.category === 'urgent' ? 'rgba(245, 158, 11, 0.1)' : 'rgba(14, 165, 233, 0.1)',
                                                    color: bulletin.category === 'weather' ? 'var(--fail-red)' : bulletin.category === 'urgent' ? 'var(--safety-orange)' : 'var(--accent-cyan)'
                                                }}>
                                                    {bulletin.category}
                                                </span>
                                            </div>
                                            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '0 0 12px 0' }}>
                                                Posted: {new Date(bulletin.created_at).toLocaleString()}
                                            </p>
                                        </div>
                                        <div style={{ display: 'flex', gap: '8px' }}>
                                            <button onClick={() => handleEdit(bulletin)} style={{ padding: '5px 12px', background: 'transparent', border: '1px solid var(--accent-cyan)', borderRadius: '4px', color: 'var(--accent-cyan)', cursor: 'pointer', fontSize: '0.72rem', fontWeight: '700' }}>EDIT</button>
                                            <button onClick={() => handleDelete(bulletin.id)} style={{ padding: '5px 12px', background: 'transparent', border: '1px solid var(--fail-red)', borderRadius: '4px', color: 'var(--fail-red)', cursor: 'pointer', fontSize: '0.72rem', fontWeight: '700' }}>DELETE</button>
                                        </div>
                                    </div>
                                    <p style={{ margin: 0, color: 'var(--text-main)', fontSize: '0.9rem', lineHeight: '1.6', whiteSpace: 'pre-wrap' }}>{bulletin.content}</p>
                                </Card>
                            ))
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default BulletinManagement;



