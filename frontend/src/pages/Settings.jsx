import React, { useState, useEffect } from 'react';
import Card from '../components/Card';
import { authApi, retailerApi, userApi, getUserRole } from '../api';
import { db } from '../db';
import LoadingSpinner from '../components/LoadingSpinner';

const Settings = () => {
    const [user, setUser] = useState({ first_name: '', last_name: '', email: '', username: '' });
    const [retailer, setRetailer] = useState(null);
    const [loading, setLoading] = useState(true);
    const [updating, setUpdating] = useState(false);
    const [passwordData, setPasswordData] = useState({ old_password: '', new_password: '', confirm_password: '' });
    const [passcodeData, setPasscodeData] = useState({ current_passcode: '', new_passcode: '', confirm_passcode: '' });
    const [passcodeMsg, setPasscodeMsg] = useState({ type: '', text: '' });
    const [syncStats, setSyncStats] = useState({ prices: 0, deliveries: 0 });
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
    const role = getUserRole();

    const fetchData = async () => {
        try {
            const userRes = await authApi.getMe();
            setUser(userRes.data);
            
            if (role === 'retailer') {
                const retailerRes = await retailerApi.getMe();
                setRetailer(retailerRes.data);
            }

            const pCount = await db.pendingPrices.count();
            const dCount = await db.pendingDeliveries.count();
            setSyncStats({ prices: pCount, deliveries: dCount });

            setLoading(false);
        } catch (err) {
            console.error(err);
            setLoading(false);
        }
    };

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        window.addEventListener('resize', handleResize);
        fetchData();
        return () => window.removeEventListener('resize', handleResize);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleUserUpdate = async (e) => {
        e.preventDefault();
        setUpdating(true);
        try {
            await authApi.updateMe({
                first_name: user.first_name,
                last_name: user.last_name,
                email: user.email
            });
            alert("Profile updated successfully!");
        } catch (err) {
            alert("Failed to update profile.");
        } finally {
            setUpdating(false);
        }
    };

    const handleRetailerUpdate = async (e) => {
        e.preventDefault();
        setUpdating(true);
        try {
            await retailerApi.updateMe({
                business_name: retailer.business_name,
                contact_number: retailer.contact_number,
                address: retailer.address
            });
            alert("Business profile updated!");
        } catch (err) {
            alert("Failed to update business profile.");
        } finally {
            setUpdating(false);
        }
    };

    const handlePasswordChange = async (e) => {
        e.preventDefault();
        if (passwordData.new_password !== passwordData.confirm_password) {
            alert("New passwords do not match!");
            return;
        }
        setUpdating(true);
        try {
            await authApi.changePassword({
                old_password: passwordData.old_password,
                new_password: passwordData.new_password
            });
            alert("Password changed successfully!");
            setPasswordData({ old_password: '', new_password: '', confirm_password: '' });
        } catch (err) {
            alert(err.response?.data?.error || "Failed to change password.");
        } finally {
            setUpdating(false);
        }
    };

    const handlePasscodeChange = async (e) => {
        e.preventDefault();
        setPasscodeMsg({ type: '', text: '' });
        if (passcodeData.new_passcode.length < 4) {
            setPasscodeMsg({ type: 'error', text: 'New passcode must be at least 4 characters.' });
            return;
        }
        if (passcodeData.new_passcode !== passcodeData.confirm_passcode) {
            setPasscodeMsg({ type: 'error', text: 'New passcodes do not match.' });
            return;
        }
        setUpdating(true);
        try {
            const res = await userApi.updatePasscode({
                current_passcode: passcodeData.current_passcode,
                new_passcode: passcodeData.new_passcode
            });
            setPasscodeMsg({ type: 'success', text: res.data?.status || 'Admin security passcode updated!' });
            setPasscodeData({ current_passcode: '', new_passcode: '', confirm_passcode: '' });
        } catch (err) {
            setPasscodeMsg({ type: 'error', text: err.response?.data?.error || 'Failed to update admin passcode.' });
        } finally {
            setUpdating(false);
        }
    };

    if (loading) return <LoadingSpinner size="60px" />;

    return (
        <div className="page-fade-in">
            <div style={{ marginBottom: '30px' }}>
                <h1 style={{ margin: 0, color: 'var(--text-main)', fontSize: isMobile ? '1.5rem' : '2.2rem' }}>
                    Account & System Settings
                </h1>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                    Personal Profile & System Configurations
                </p>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '30px', alignItems: 'start' }}>
                
                {/* 1. PERSONAL PROFILE */}
                <Card title="USER IDENTITY PROFILE">
                    <form onSubmit={handleUserUpdate} style={{ padding: '6px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '15px', marginBottom: '20px' }}>
                            <div>
                                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>FIRST NAME</label>
                                <input 
                                    type="text" value={user.first_name} 
                                    onChange={e => setUser({...user, first_name: e.target.value})}
                                />
                            </div>
                            <div>
                                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>LAST NAME</label>
                                <input 
                                    type="text" value={user.last_name} 
                                    onChange={e => setUser({...user, last_name: e.target.value})}
                                />
                            </div>
                        </div>
                        <div style={{ marginBottom: '20px' }}>
                            <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>EMAIL ADDRESS</label>
                            <input 
                                type="email" value={user.email} 
                                onChange={e => setUser({...user, email: e.target.value})}
                            />
                        </div>
                        <button 
                            type="submit" disabled={updating}
                            className="btn-primary"
                            style={{ width: '100%', padding: '12px' }}
                        >
                            {updating ? 'SAVING...' : 'SAVE PROFILE CHANGES'}
                        </button>
                    </form>
                </Card>

                {/* 2. RETAILER BUSINESS PROFILE */}
                {role === 'retailer' && retailer && (
                    <Card title="BUSINESS OPERATIONS PROFILE">
                        <form onSubmit={handleRetailerUpdate} style={{ padding: '6px' }}>
                            <div style={{ marginBottom: '20px' }}>
                                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>BUSINESS NAME</label>
                                <input 
                                    type="text" value={retailer.business_name} 
                                    onChange={e => setRetailer({...retailer, business_name: e.target.value})}
                                />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '15px', marginBottom: '20px' }}>
                                <div>
                                    <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>STALL NUMBER</label>
                                    <input type="text" value={retailer.stall_number} readOnly style={{ background: 'var(--secondary-blue)', cursor: 'not-allowed' }} />
                                </div>
                                <div>
                                    <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>CONTACT #</label>
                                    <input 
                                        type="text" value={retailer.contact_number} 
                                        onChange={e => setRetailer({...retailer, contact_number: e.target.value})}
                                    />
                                </div>
                            </div>
                            <button 
                                type="submit" disabled={updating}
                                className="btn-primary"
                                style={{ width: '100%', padding: '12px' }}
                            >
                                {updating ? 'SAVING...' : 'UPDATE STALL INFORMATION'}
                            </button>
                        </form>
                    </Card>
                )}

                {/* 3. SECURITY & ACCESS */}
                <Card title="ACCOUNT SECURITY">
                    <form onSubmit={handlePasswordChange} style={{ padding: '6px' }}>
                        <div style={{ marginBottom: '15px' }}>
                            <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>CURRENT PASSWORD</label>
                            <input 
                                type="password" value={passwordData.old_password} 
                                onChange={e => setPasswordData({...passwordData, old_password: e.target.value})}
                            />
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '15px', marginBottom: '20px' }}>
                            <div>
                                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>NEW PASSWORD</label>
                                <input 
                                    type="password" value={passwordData.new_password} 
                                    onChange={e => setPasswordData({...passwordData, new_password: e.target.value})}
                                />
                            </div>
                            <div>
                                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>CONFIRM PASSWORD</label>
                                <input 
                                    type="password" value={passwordData.confirm_password} 
                                    onChange={e => setPasswordData({...passwordData, confirm_password: e.target.value})}
                                />
                            </div>
                        </div>
                        <button 
                            type="submit" disabled={updating}
                            style={{ 
                                width: '100%', padding: '12px', background: 'transparent', color: 'var(--fail-red)', 
                                border: '1px solid var(--fail-red)', fontWeight: '800', cursor: 'pointer', borderRadius: 'var(--radius-sm)' 
                            }}
                        >
                            UPDATE PASSWORD
                        </button>
                    </form>
                </Card>

                {/* 3B. ADMIN CREDENTIAL VAULT PASSCODE */}
                {role === 'admin' && (
                    <Card title="ADMIN CREDENTIAL REVEAL PASSCODE">
                        <form onSubmit={handlePasscodeChange} style={{ padding: '6px' }}>
                            <p style={{ margin: '0 0 14px', fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                                Required before viewing any user&apos;s stored password in <strong>User Accounts</strong>.
                            </p>
                            {passcodeMsg.text && (
                                <div style={{
                                    padding: '10px 12px',
                                    borderRadius: '6px',
                                    marginBottom: '14px',
                                    fontSize: '0.78rem',
                                    fontWeight: '700',
                                    background: passcodeMsg.type === 'success' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                                    color: passcodeMsg.type === 'success' ? 'var(--success-green)' : 'var(--danger-red)',
                                    border: `1px solid ${passcodeMsg.type === 'success' ? 'var(--success-green)' : 'var(--danger-red)'}`
                                }}>
                                    {passcodeMsg.text}
                                </div>
                            )}
                            <div style={{ marginBottom: '14px' }}>
                                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>CURRENT PASSCODE</label>
                                <input
                                    type="password"
                                    placeholder="Enter current passcode"
                                    value={passcodeData.current_passcode}
                                    onChange={e => setPasscodeData({ ...passcodeData, current_passcode: e.target.value })}
                                    required
                                />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '18px' }}>
                                <div>
                                    <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>NEW PASSCODE</label>
                                    <input
                                        type="password"
                                        placeholder="Min. 4 characters"
                                        value={passcodeData.new_passcode}
                                        onChange={e => setPasscodeData({ ...passcodeData, new_passcode: e.target.value })}
                                        required
                                    />
                                </div>
                                <div>
                                    <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 'bold' }}>CONFIRM PASSCODE</label>
                                    <input
                                        type="password"
                                        placeholder="Re-enter passcode"
                                        value={passcodeData.confirm_passcode}
                                        onChange={e => setPasscodeData({ ...passcodeData, confirm_passcode: e.target.value })}
                                        required
                                    />
                                </div>
                            </div>
                            <button
                                type="submit"
                                disabled={updating}
                                className="btn-primary"
                                style={{ width: '100%', padding: '12px' }}
                            >
                                UPDATE ADMIN PASSCODE
                            </button>
                        </form>
                    </Card>
                )}

                {/* 4. SYSTEM DIAGNOSTICS */}
                <Card title="OFFLINE STORAGE & SYSTEM STATUS">
                    <div style={{ padding: '6px' }}>
                        <div style={{ background: '#f8fafc', border: '1px solid var(--border-industrial)', padding: '16px', borderRadius: 'var(--radius-sm)', marginBottom: '15px' }}>
                            <h4 style={{ margin: '0 0 10px 0', fontSize: '0.75rem', color: 'var(--accent-cyan)', letterSpacing: '1px' }}>OFFLINE SYNC STATUS</h4>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '6px' }}>
                                <span>Pending Price Entries</span>
                                <span style={{ fontWeight: 'bold', color: syncStats.prices > 0 ? 'var(--fail-red)' : 'var(--success-green)' }}>{syncStats.prices}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                                <span>Pending Delivery Entries</span>
                                <span style={{ fontWeight: 'bold', color: syncStats.deliveries > 0 ? 'var(--fail-red)' : 'var(--success-green)' }}>{syncStats.deliveries}</span>
                            </div>
                            
                            <div style={{ height: '6px', background: '#e2e8f0', marginTop: '15px', borderRadius: '3px', overflow: 'hidden' }}>
                                <div style={{ width: syncStats.prices + syncStats.deliveries > 0 ? '40%' : '100%', height: '100%', background: syncStats.prices + syncStats.deliveries > 0 ? 'var(--safety-orange)' : 'var(--success-green)' }} />
                            </div>
                        </div>

                        <div style={{ background: '#f8fafc', border: '1px solid var(--border-industrial)', padding: '16px', borderRadius: 'var(--radius-sm)' }}>
                            <h4 style={{ margin: '0 0 10px 0', fontSize: '0.75rem', color: 'var(--text-muted)', letterSpacing: '1px' }}>APPLICATION INFORMATION</h4>
                            <p style={{ margin: '0 0 4px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>Version: <strong>2.1.0-Production</strong></p>
                            <p style={{ margin: '0 0 4px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>Real-Time Updates: <strong>Active</strong></p>
                            <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)' }}>Offline Storage: <strong>Enabled on Device</strong></p>
                        </div>
                    </div>
                </Card>

            </div>
        </div>
    );
};

export default Settings;

