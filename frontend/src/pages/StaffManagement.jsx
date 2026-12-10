import React, { useState, useEffect, useMemo } from 'react';
import { userApi } from '../api';

const ROLE_STYLES = {
    admin: { label: 'Admin', color: '#18181b', bg: '#f4f4f5' },
    staff: { label: 'Staff', color: '#3f3f46', bg: '#f4f4f5' },
    retailer: { label: 'Retailer', color: '#3f3f46', bg: '#f4f4f5' },
    supplier: { label: 'Supplier', color: '#3f3f46', bg: '#f4f4f5' },
    guest: { label: 'Guest', color: '#71717a', bg: '#fafafa' }
};

const StaffManagement = () => {
    const [usersList, setUsersList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showForm, setShowForm] = useState(false);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

    // Filter & Search states
    const [roleFilter, setRoleFilter] = useState('all'); // 'all' | 'staff' | 'retailer' | 'supplier' | 'admin'
    const [searchQuery, setSearchQuery] = useState('');

    // Create Staff Form state
    const [formData, setFormData] = useState({
        username: '',
        password: '',
        first_name: '',
        last_name: '',
        phone_number: '',
        email: '',
        role: 'staff'
    });
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [successMessage, setSuccessMessage] = useState('');

    // Passcode-Gated Password Reveal Modal State
    const [revealTarget, setRevealTarget] = useState(null);
    const [passcodeInput, setPasscodeInput] = useState('');
    const [passcodeError, setPasscodeError] = useState('');
    const [verifyingPasscode, setVerifyingPasscode] = useState(false);
    const [revealedData, setRevealedData] = useState(null);
    const [hideCountdown, setHideCountdown] = useState(0);
    const [copiedField, setCopiedField] = useState('');

    // Change Admin Passcode Modal State
    const [showPasscodeModal, setShowPasscodeModal] = useState(false);
    const [passcodeForm, setPasscodeForm] = useState({ current_passcode: '', new_passcode: '', confirm_passcode: '' });
    const [passcodeModalError, setPasscodeModalError] = useState('');
    const [savingPasscode, setSavingPasscode] = useState(false);

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        window.addEventListener('resize', handleResize);
        fetchUsers();
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    // Auto-hide revealed password after 30 seconds for security
    useEffect(() => {
        if (!revealedData || hideCountdown <= 0) return;
        const timer = setTimeout(() => {
            if (hideCountdown <= 1) {
                closeRevealModal();
            } else {
                setHideCountdown(prev => prev - 1);
            }
        }, 1000);
        return () => clearTimeout(timer);
    }, [revealedData, hideCountdown]);

    const fetchUsers = async () => {
        try {
            setLoading(true);
            const res = await userApi.getAll();
            setUsersList(res.data || []);
        } catch (err) {
            console.error('Error fetching users:', err);
            setError('Failed to load user accounts.');
        } finally {
            setLoading(false);
        }
    };

    const roleCounts = useMemo(() => {
        const counts = { all: usersList.length, staff: 0, retailer: 0, supplier: 0, admin: 0, guest: 0 };
        usersList.forEach(u => {
            if (counts[u.role] !== undefined) counts[u.role] += 1;
        });
        return counts;
    }, [usersList]);

    const filteredUsers = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return usersList.filter(u => {
            if (roleFilter !== 'all' && u.role !== roleFilter) return false;
            if (!q) return true;
            const fullName = `${u.first_name || ''} ${u.last_name || ''}`.toLowerCase();
            const stall = (u.retailer_details?.stall_number || '').toLowerCase();
            const business = (u.retailer_details?.business_name || '').toLowerCase();
            return (
                (u.username || '').toLowerCase().includes(q) ||
                fullName.includes(q) ||
                (u.email || '').toLowerCase().includes(q) ||
                stall.includes(q) ||
                business.includes(q)
            );
        });
    }, [usersList, roleFilter, searchQuery]);

    const handleGenerateUsername = () => {
        const randomNum = Math.floor(1000 + Math.random() * 9000);
        const prefix = formData.first_name ? formData.first_name.toLowerCase().replace(/[^a-z]/g, '').substring(0, 3) || 'stf' : 'stf';
        setFormData({ ...formData, username: `${prefix}${randomNum}` });
    };

    const handleGeneratePassword = () => {
        const chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$';
        let password = '';
        for (let i = 0; i < 10; i++) {
            password += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        setFormData({ ...formData, password });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSubmitting(true);
        setError('');
        setSuccessMessage('');

        try {
            await userApi.create(formData);
            setSuccessMessage(`Successfully created staff account @${formData.username} (${formData.first_name} ${formData.last_name}).`);
            setFormData({
                username: '', password: '', first_name: '', last_name: '', phone_number: '', email: '', role: 'staff'
            });
            setShowForm(false);
            fetchUsers();
        } catch (err) {
            console.error(err);
            if (err.response && err.response.data) {
                const messages = Object.entries(err.response.data)
                    .map(([key, val]) => `${key.toUpperCase()}: ${val}`)
                    .join(' | ');
                setError(messages);
            } else {
                setError('Failed to create staff account. Please check your connection.');
            }
        } finally {
            setSubmitting(false);
        }
    };

    const handleToggleActive = async (userObj) => {
        const nextState = userObj.is_active === false ? true : false;
        const actionLabel = nextState ? 'activate' : 'deactivate';
        if (!window.confirm(`Are you sure you want to ${actionLabel} @${userObj.username}?`)) return;
        try {
            await userApi.update(userObj.id, { is_active: nextState });
            setSuccessMessage(`Account @${userObj.username} has been ${nextState ? 'activated' : 'deactivated'}.`);
            fetchUsers();
        } catch (err) {
            console.error(err);
            setError('Failed to update account status.');
        }
    };

    const handleResetPassword = async (userObj) => {
        const prefix = (userObj.role || 'usr').substring(0, 3);
        const newPass = window.prompt(
            `Enter a new password for @${userObj.username}:`,
            `${prefix}${Math.floor(1000 + Math.random() * 9000)}!`
        );
        if (!newPass) return;
        try {
            await userApi.update(userObj.id, { password: newPass });
            setSuccessMessage(`Password for @${userObj.username} updated and encrypted in Admin Vault.`);
            fetchUsers();
            if (revealedData && revealedData.id === userObj.id) {
                setRevealedData({ ...revealedData, password: newPass, has_stored_password: true });
                setHideCountdown(30);
            }
        } catch (err) {
            console.error(err);
            setError('Failed to reset password.');
        }
    };

    const openRevealModal = (userObj) => {
        setRevealTarget(userObj);
        setPasscodeInput('');
        setPasscodeError('');
        setRevealedData(null);
        setHideCountdown(0);
        setCopiedField('');
    };

    const closeRevealModal = () => {
        setRevealTarget(null);
        setPasscodeInput('');
        setPasscodeError('');
        setRevealedData(null);
        setHideCountdown(0);
        setCopiedField('');
    };

    const handleVerifyPasscode = async (e) => {
        e.preventDefault();
        if (!revealTarget || !passcodeInput.trim()) {
            setPasscodeError('Please enter your Admin Passcode.');
            return;
        }
        setVerifyingPasscode(true);
        setPasscodeError('');
        try {
            const res = await userApi.revealPassword(revealTarget.id, passcodeInput.trim());
            setRevealedData(res.data);
            setHideCountdown(30);
            setPasscodeInput('');
        } catch (err) {
            setPasscodeError(err.response?.data?.error || 'Passcode verification failed.');
        } finally {
            setVerifyingPasscode(false);
        }
    };

    const handleCopyText = (text, label) => {
        if (!text) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => {
                setCopiedField(label);
                setTimeout(() => setCopiedField(''), 2000);
            }).catch(() => {});
        }
    };

    const handleSaveNewPasscode = async (e) => {
        e.preventDefault();
        setPasscodeModalError('');
        if (passcodeForm.new_passcode.length < 4) {
            setPasscodeModalError('New passcode must be at least 4 characters.');
            return;
        }
        if (passcodeForm.new_passcode !== passcodeForm.confirm_passcode) {
            setPasscodeModalError('New passcodes do not match.');
            return;
        }
        setSavingPasscode(true);
        try {
            const res = await userApi.updatePasscode({
                current_passcode: passcodeForm.current_passcode,
                new_passcode: passcodeForm.new_passcode
            });
            setSuccessMessage(res.data?.status || 'Admin security passcode updated successfully.');
            setPasscodeForm({ current_passcode: '', new_passcode: '', confirm_passcode: '' });
            setShowPasscodeModal(false);
        } catch (err) {
            setPasscodeModalError(err.response?.data?.error || 'Failed to update passcode.');
        } finally {
            setSavingPasscode(false);
        }
    };

    const minimalPanel = {
        background: '#ffffff',
        border: '1px solid #e4e4e7',
        borderRadius: '12px',
        padding: isMobile ? '14px' : '20px',
        boxSizing: 'border-box'
    };

    const inputStyle = {
        width: '100%',
        padding: '9px 12px',
        border: '1px solid #e4e4e7',
        borderRadius: '8px',
        background: '#ffffff',
        color: '#18181b',
        fontSize: '0.88rem',
        boxSizing: 'border-box'
    };

    const labelStyle = {
        display: 'block',
        fontSize: '0.72rem',
        fontWeight: '600',
        color: '#71717a',
        marginBottom: '5px'
    };

    const renderRoleBadge = (role) => {
        const cfg = ROLE_STYLES[role] || ROLE_STYLES.guest;
        return (
            <span style={{
                padding: '2px 8px',
                borderRadius: '6px',
                fontSize: '0.68rem',
                fontWeight: '600',
                color: cfg.color,
                background: cfg.bg,
                border: '1px solid #e4e4e7',
                whiteSpace: 'nowrap'
            }}>
                {cfg.label}
            </span>
        );
    };

    if (loading && usersList.length === 0) return <div style={{ padding: '20px', color: '#71717a', fontSize: '0.88rem' }}>Loading user accounts...</div>;

    return (
        <div className="page-fade-in" style={{ maxWidth: '1120px', margin: '0 auto' }}>
            {/* HEADER */}
            <div style={{
                display: 'flex',
                flexDirection: isMobile ? 'column' : 'row',
                justifyContent: 'space-between',
                alignItems: isMobile ? 'stretch' : 'center',
                flexWrap: 'wrap',
                gap: '12px',
                marginBottom: isMobile ? '16px' : '22px'
            }}>
                <div>
                    <h1 style={{ margin: '0 0 4px 0', color: '#18181b', fontSize: isMobile ? '1.3rem' : '1.65rem', fontWeight: '700', letterSpacing: '-0.025em' }}>
                        User Accounts
                    </h1>
                    <p style={{ margin: 0, color: '#71717a', fontSize: isMobile ? '0.78rem' : '0.84rem' }}>
                        Manage accounts and view credentials with your admin passcode.
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', width: isMobile ? '100%' : 'auto' }}>
                    <button
                        type="button"
                        onClick={() => { setShowPasscodeModal(true); setPasscodeModalError(''); }}
                        style={{
                            flex: isMobile ? 1 : '0 0 auto',
                            padding: '9px 14px',
                            fontWeight: '600',
                            fontSize: '0.8rem',
                            borderRadius: '8px',
                            border: '1px solid #e4e4e7',
                            background: '#ffffff',
                            color: '#18181b',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                        }}
                    >
                        Admin Passcode
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowForm(!showForm)}
                        style={{
                            flex: isMobile ? 1 : '0 0 auto',
                            padding: '9px 16px',
                            fontWeight: '600',
                            fontSize: '0.8rem',
                            borderRadius: '8px',
                            border: '1px solid #18181b',
                            background: '#18181b',
                            color: '#ffffff',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                        }}
                    >
                        {showForm ? 'Cancel' : '+ New Staff'}
                    </button>
                </div>
            </div>

            {successMessage && (
                <div style={{
                    padding: '12px 16px',
                    background: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid var(--success-green)',
                    color: '#047857',
                    borderRadius: '8px',
                    marginBottom: '16px',
                    fontWeight: '700',
                    fontSize: '0.82rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px'
                }}>
                    <span>{successMessage}</span>
                    <button type="button" onClick={() => setSuccessMessage('')} style={{ background: 'none', border: 'none', color: '#047857', fontWeight: '900', cursor: 'pointer' }}>✕</button>
                </div>
            )}

            {error && !showForm && (
                <div style={{
                    padding: '12px 16px',
                    background: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid var(--danger-red)',
                    color: 'var(--danger-red)',
                    borderRadius: '8px',
                    marginBottom: '16px',
                    fontWeight: '700',
                    fontSize: '0.82rem'
                }}>
                    {error}
                </div>
            )}

            {/* CREATE STAFF FORM */}
            {showForm && (
                <div style={{ ...minimalPanel, marginBottom: '16px' }}>
                    <h3 style={{ margin: '0 0 14px 0', fontSize: '0.96rem', fontWeight: '600', color: '#18181b' }}>New Staff Account</h3>

                    {error && (
                        <div style={{ padding: '10px 12px', background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', borderRadius: '8px', marginBottom: '14px', fontSize: '0.8rem' }}>
                            {error}
                        </div>
                    )}

                    <form onSubmit={handleSubmit}>
                        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, 1fr)', gap: '12px', marginBottom: '12px' }}>
                            <div>
                                <label style={labelStyle}>First Name</label>
                                <input type="text" style={inputStyle} value={formData.first_name} onChange={(e) => setFormData({ ...formData, first_name: e.target.value })} required />
                            </div>
                            <div>
                                <label style={labelStyle}>Last Name</label>
                                <input type="text" style={inputStyle} value={formData.last_name} onChange={(e) => setFormData({ ...formData, last_name: e.target.value })} required />
                            </div>
                            <div>
                                <label style={labelStyle}>Email</label>
                                <input type="email" style={inputStyle} value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} required />
                            </div>
                            <div>
                                <label style={labelStyle}>Phone</label>
                                <input type="text" style={inputStyle} value={formData.phone_number} onChange={(e) => setFormData({ ...formData, phone_number: e.target.value })} />
                            </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, 1fr)', gap: '12px', marginBottom: '16px', background: '#fafafa', padding: '12px', borderRadius: '8px', border: '1px solid #e4e4e7' }}>
                            <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <label style={labelStyle}>Username</label>
                                    <button type="button" onClick={handleGenerateUsername} style={{ background: 'none', border: 'none', color: '#52525b', fontSize: '0.72rem', cursor: 'pointer', fontWeight: '600', textDecoration: 'underline' }}>Generate</button>
                                </div>
                                <input type="text" style={{ ...inputStyle, fontWeight: '600' }} value={formData.username} onChange={(e) => setFormData({ ...formData, username: e.target.value })} required />
                            </div>
                            <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <label style={labelStyle}>Temporary Password</label>
                                    <button type="button" onClick={handleGeneratePassword} style={{ background: 'none', border: 'none', color: '#52525b', fontSize: '0.72rem', cursor: 'pointer', fontWeight: '600', textDecoration: 'underline' }}>Generate</button>
                                </div>
                                <input type="text" style={{ ...inputStyle, fontWeight: '600' }} value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} required />
                            </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                            <button type="button" onClick={() => setShowForm(false)} style={{ padding: '9px 16px', background: '#ffffff', border: '1px solid #e4e4e7', color: '#3f3f46', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '0.8rem' }}>
                                Cancel
                            </button>
                            <button type="submit" disabled={submitting} style={{ padding: '9px 18px', background: '#18181b', border: '1px solid #18181b', color: '#ffffff', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '0.8rem', opacity: submitting ? 0.7 : 1 }}>
                                {submitting ? 'Creating...' : 'Create Account'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* FILTER & SEARCH BAR */}
            <div style={{ ...minimalPanel, marginBottom: '14px', padding: isMobile ? '12px' : '14px 16px' }}>
                <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', justifyContent: 'space-between', alignItems: isMobile ? 'stretch' : 'center', gap: '10px' }}>
                    <div className="mobile-scroll-tabs" style={{ alignItems: 'center' }}>
                        {[
                            { id: 'all', label: `All (${roleCounts.all})` },
                            { id: 'staff', label: `Staff (${roleCounts.staff})` },
                            { id: 'retailer', label: `Retailers (${roleCounts.retailer})` },
                            { id: 'supplier', label: `Suppliers (${roleCounts.supplier})` },
                            { id: 'admin', label: `Admin (${roleCounts.admin})` }
                        ].map(tab => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setRoleFilter(tab.id)}
                                style={{
                                    padding: '6px 12px',
                                    borderRadius: '8px',
                                    fontSize: '0.76rem',
                                    fontWeight: roleFilter === tab.id ? '600' : '500',
                                    cursor: 'pointer',
                                    border: roleFilter === tab.id ? '1px solid #18181b' : '1px solid #e4e4e7',
                                    background: roleFilter === tab.id ? '#18181b' : '#ffffff',
                                    color: roleFilter === tab.id ? '#ffffff' : '#52525b',
                                    whiteSpace: 'nowrap'
                                }}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                    <div style={{ minWidth: isMobile ? '100%' : '260px' }}>
                        <input
                            type="text"
                            placeholder="Search name, @username, or stall..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            style={{ ...inputStyle, padding: '8px 12px', fontSize: '0.84rem' }}
                        />
                    </div>
                </div>
            </div>

            {/* USER DIRECTORY & CREDENTIALS LIST */}
            <div style={{ ...minimalPanel, padding: isMobile ? '12px' : '0' }}>
                {!isMobile && (
                    <div style={{ padding: '14px 18px', borderBottom: '1px solid #f4f4f5', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.84rem', fontWeight: '600', color: '#18181b' }}>Accounts ({filteredUsers.length})</span>
                        <span style={{ fontSize: '0.74rem', color: '#71717a' }}>Passwords are encrypted and require admin passcode</span>
                    </div>
                )}
                {filteredUsers.length === 0 ? (
                    <p style={{ color: '#71717a', margin: '16px', fontSize: '0.84rem' }}>No matching user accounts found.</p>
                ) : isMobile ? (
                    /* MOBILE NATIVE USER CARDS */
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        {filteredUsers.map(u => {
                            const displayName = `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.username;
                            return (
                                <div
                                    key={u.id}
                                    style={{
                                        border: '1px solid #e4e4e7',
                                        borderRadius: '10px',
                                        padding: '12px',
                                        background: '#ffffff'
                                    }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '10px' }}>
                                        <div style={{ minWidth: 0 }}>
                                            <div style={{ fontWeight: '600', fontSize: '0.9rem', color: '#18181b' }}>{displayName}</div>
                                            <div style={{ fontSize: '0.78rem', fontWeight: '500', color: '#71717a', marginTop: '2px' }}>
                                                @{u.username}
                                                {u.retailer_details?.stall_number ? ` · Stall ${u.retailer_details.stall_number}` : ''}
                                            </div>
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flexShrink: 0 }}>
                                            {renderRoleBadge(u.role)}
                                            <span style={{
                                                fontSize: '0.64rem',
                                                fontWeight: '600',
                                                color: u.is_active === false ? '#dc2626' : '#16a34a'
                                            }}>
                                                {u.is_active === false ? 'Inactive' : 'Active'}
                                            </span>
                                        </div>
                                    </div>

                                    <div style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: '8px',
                                        background: '#fafafa',
                                        border: '1px solid #f4f4f5',
                                        borderRadius: '8px',
                                        padding: '8px 10px',
                                        marginBottom: '10px'
                                    }}>
                                        <div>
                                            <div style={{ fontSize: '0.64rem', fontWeight: '600', color: '#71717a' }}>Password</div>
                                            <div style={{ fontFamily: 'monospace', fontSize: '0.86rem', fontWeight: '600', color: '#18181b', letterSpacing: '1.5px' }}>
                                                {u.has_stored_password ? '••••••••' : 'Not stored'}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => openRevealModal(u)}
                                            style={{
                                                padding: '6px 12px',
                                                borderRadius: '7px',
                                                border: '1px solid #18181b',
                                                background: '#18181b',
                                                color: '#ffffff',
                                                fontSize: '0.74rem',
                                                fontWeight: '600',
                                                cursor: 'pointer',
                                                whiteSpace: 'nowrap'
                                            }}
                                        >
                                            View Password
                                        </button>
                                    </div>

                                    <div style={{ display: 'flex', gap: '8px' }}>
                                        <button
                                            type="button"
                                            onClick={() => handleResetPassword(u)}
                                            style={{
                                                flex: 1,
                                                padding: '7px 10px',
                                                background: '#ffffff',
                                                border: '1px solid #e4e4e7',
                                                color: '#18181b',
                                                borderRadius: '7px',
                                                cursor: 'pointer',
                                                fontSize: '0.74rem',
                                                fontWeight: '600'
                                            }}
                                        >
                                            Reset Password
                                        </button>
                                        {u.role !== 'admin' && (
                                            <button
                                                type="button"
                                                onClick={() => handleToggleActive(u)}
                                                style={{
                                                    flex: 1,
                                                    padding: '7px 10px',
                                                    background: '#ffffff',
                                                    border: '1px solid #e4e4e7',
                                                    color: u.is_active === false ? '#16a34a' : '#dc2626',
                                                    borderRadius: '7px',
                                                    cursor: 'pointer',
                                                    fontSize: '0.74rem',
                                                    fontWeight: '600'
                                                }}
                                            >
                                                {u.is_active === false ? 'Activate' : 'Deactivate'}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    /* DESKTOP MINIMALIST TABLE VIEW */
                    <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.84rem' }}>
                            <thead>
                                <tr style={{ background: '#fafafa', borderBottom: '1px solid #f4f4f5' }}>
                                    <th style={{ padding: '10px 18px', fontSize: '0.72rem', fontWeight: '600', color: '#71717a' }}>User</th>
                                    <th style={{ padding: '10px 14px', fontSize: '0.72rem', fontWeight: '600', color: '#71717a' }}>Role</th>
                                    <th style={{ padding: '10px 14px', fontSize: '0.72rem', fontWeight: '600', color: '#71717a' }}>Username</th>
                                    <th style={{ padding: '10px 14px', fontSize: '0.72rem', fontWeight: '600', color: '#71717a' }}>Password</th>
                                    <th style={{ padding: '10px 14px', fontSize: '0.72rem', fontWeight: '600', color: '#71717a' }}>Status</th>
                                    <th style={{ padding: '10px 18px', fontSize: '0.72rem', fontWeight: '600', color: '#71717a', textAlign: 'right' }}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredUsers.map(u => {
                                    const displayName = `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.username;
                                    return (
                                        <tr key={u.id} style={{ borderBottom: '1px solid #f4f4f5' }}>
                                            <td style={{ padding: '12px 18px' }}>
                                                <div style={{ fontWeight: '600', color: '#18181b' }}>{displayName}</div>
                                                <div style={{ fontSize: '0.74rem', color: '#71717a' }}>
                                                    {u.retailer_details?.stall_number
                                                        ? `Stall ${u.retailer_details.stall_number} · ${u.retailer_details.business_name}`
                                                        : (u.email || u.phone_number || '—')}
                                                </div>
                                            </td>
                                            <td style={{ padding: '12px 14px' }}>{renderRoleBadge(u.role)}</td>
                                            <td style={{ padding: '12px 14px', color: '#18181b', fontWeight: '500' }}>@{u.username}</td>
                                            <td style={{ padding: '12px 14px' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                    <span style={{ fontFamily: 'monospace', color: '#71717a', letterSpacing: '1.5px' }}>
                                                        {u.has_stored_password ? '••••••••' : '—'}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => openRevealModal(u)}
                                                        style={{
                                                            padding: '4px 10px',
                                                            borderRadius: '6px',
                                                            border: '1px solid #e4e4e7',
                                                            background: '#ffffff',
                                                            color: '#18181b',
                                                            fontSize: '0.72rem',
                                                            fontWeight: '600',
                                                            cursor: 'pointer',
                                                            whiteSpace: 'nowrap'
                                                        }}
                                                    >
                                                        View
                                                    </button>
                                                </div>
                                            </td>
                                            <td style={{ padding: '12px 14px' }}>
                                                <span style={{
                                                    fontSize: '0.74rem',
                                                    fontWeight: '600',
                                                    color: u.is_active === false ? '#dc2626' : '#16a34a'
                                                }}>
                                                    {u.is_active === false ? 'Inactive' : 'Active'}
                                                </span>
                                            </td>
                                            <td style={{ padding: '12px 18px', textAlign: 'right' }}>
                                                <div style={{ display: 'inline-flex', gap: '6px' }}>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleResetPassword(u)}
                                                        style={{ padding: '5px 10px', background: '#ffffff', border: '1px solid #e4e4e7', color: '#18181b', borderRadius: '6px', cursor: 'pointer', fontSize: '0.72rem', fontWeight: '600', whiteSpace: 'nowrap' }}
                                                    >
                                                        Reset
                                                    </button>
                                                    {u.role !== 'admin' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleToggleActive(u)}
                                                            style={{
                                                                padding: '5px 10px',
                                                                background: '#ffffff',
                                                                border: '1px solid #e4e4e7',
                                                                color: u.is_active === false ? '#16a34a' : '#dc2626',
                                                                borderRadius: '6px',
                                                                cursor: 'pointer',
                                                                fontSize: '0.72rem',
                                                                fontWeight: '600',
                                                                whiteSpace: 'nowrap'
                                                            }}
                                                        >
                                                            {u.is_active === false ? 'Activate' : 'Deactivate'}
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* =====================================================================
                MODAL 1: ADMIN PASSCODE VERIFICATION & CREDENTIAL REVEAL
            ===================================================================== */}
            {revealTarget && (
                <div
                    onClick={closeRevealModal}
                    style={{
                        position: 'fixed',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        background: 'rgba(15, 23, 42, 0.65)',
                        backdropFilter: 'blur(3px)',
                        zIndex: 2500,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '16px'
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            width: '100%',
                            maxWidth: '420px',
                            background: '#ffffff',
                            borderRadius: '14px',
                            border: '1px solid var(--border-industrial)',
                            boxShadow: '0 20px 50px rgba(15, 23, 42, 0.35)',
                            overflow: 'hidden'
                        }}
                    >
                        <div style={{
                            padding: '16px 20px',
                            background: '#ffffff',
                            borderBottom: '1px solid var(--border-industrial)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center'
                        }}>
                            <div>
                                <div style={{ fontSize: '0.68rem', fontWeight: '600', color: 'var(--text-muted)' }}>
                                    Admin Security Verification
                                </div>
                                <h3 style={{ margin: '2px 0 0', fontSize: '1rem', color: 'var(--text-main)' }}>
                                    {revealedData ? 'User Credentials' : 'Enter Admin Passcode'}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={closeRevealModal}
                                style={{ background: 'transparent', border: '1px solid var(--border-industrial)', color: 'var(--text-muted)', width: '30px', height: '30px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600' }}
                            >
                                ✕
                            </button>
                        </div>

                        <div style={{ padding: '20px' }}>
                            {!revealedData ? (
                                <form onSubmit={handleVerifyPasscode}>
                                    <p style={{ margin: '0 0 14px', fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                                        Enter your <strong>Admin Security Passcode</strong> to decrypt and view the login credentials for{' '}
                                        <strong style={{ color: 'var(--primary-navy)' }}>@{revealTarget.username}</strong>.
                                    </p>

                                    {passcodeError && (
                                        <div style={{
                                            padding: '10px 12px',
                                            background: '#fef2f2',
                                            border: '1px solid #fecaca',
                                            color: '#dc2626',
                                            borderRadius: '7px',
                                            fontSize: '0.78rem',
                                            fontWeight: '700',
                                            marginBottom: '14px'
                                        }}>
                                            {passcodeError}
                                        </div>
                                    )}

                                    <div style={{ marginBottom: '16px' }}>
                                        <label style={labelStyle}>ADMIN PASSCODE</label>
                                        <input
                                            type="password"
                                            autoFocus
                                            placeholder="Enter passcode..."
                                            value={passcodeInput}
                                            onChange={(e) => setPasscodeInput(e.target.value)}
                                            style={{ ...inputStyle, letterSpacing: '3px', fontWeight: '800' }}
                                            required
                                        />
                                    </div>

                                    <div style={{ display: 'flex', gap: '10px' }}>
                                        <button
                                            type="button"
                                            onClick={closeRevealModal}
                                            style={{ flex: 1, padding: '10px', borderRadius: '7px', border: '1px solid var(--border-industrial)', background: '#fff', color: 'var(--text-main)', fontWeight: '700', cursor: 'pointer' }}
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={verifyingPasscode}
                                            style={{ flex: 1.4, padding: '10px', borderRadius: '7px', border: 'none', background: 'var(--accent-cyan)', color: '#fff', fontWeight: '800', cursor: 'pointer', opacity: verifyingPasscode ? 0.7 : 1 }}
                                        >
                                            {verifyingPasscode ? 'Verifying...' : 'Unlock Password'}
                                        </button>
                                    </div>
                                </form>
                            ) : (
                                <div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                                        <span style={{ fontSize: '0.78rem', fontWeight: '800', color: 'var(--primary-navy)' }}>
                                            {revealedData.full_name} ({revealedData.role?.toUpperCase()})
                                        </span>
                                        <span style={{ fontSize: '0.7rem', fontWeight: '800', color: '#d97706', background: '#fef3c7', padding: '3px 8px', borderRadius: '10px' }}>
                                            Auto-hides in {hideCountdown}s
                                        </span>
                                    </div>

                                    {/* Username Box */}
                                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px 12px', marginBottom: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                                        <div style={{ minWidth: 0 }}>
                                            <div style={{ fontSize: '0.64rem', fontWeight: '800', color: 'var(--text-muted)' }}>USERNAME</div>
                                            <div style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--primary-navy)', wordBreak: 'break-all' }}>{revealedData.username}</div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => handleCopyText(revealedData.username, 'username')}
                                            style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--border-industrial)', background: '#fff', color: 'var(--primary-navy)', fontSize: '0.7rem', fontWeight: '800', cursor: 'pointer', flexShrink: 0 }}
                                        >
                                            {copiedField === 'username' ? 'Copied ✓' : 'Copy'}
                                        </button>
                                    </div>

                                    {/* Password Box */}
                                    <div style={{ background: '#ecfdf5', border: '1px solid #6ee7b7', borderRadius: '8px', padding: '10px 12px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                                        <div style={{ minWidth: 0 }}>
                                            <div style={{ fontSize: '0.64rem', fontWeight: '800', color: '#047857' }}>PASSWORD</div>
                                            {revealedData.has_stored_password ? (
                                                <div style={{ fontSize: '1.05rem', fontWeight: '900', fontFamily: 'monospace', color: '#065f46', wordBreak: 'break-all' }}>
                                                    {revealedData.password}
                                                </div>
                                            ) : (
                                                <div style={{ fontSize: '0.78rem', fontWeight: '700', color: '#b45309' }}>
                                                    Created before Vault was enabled. Click Reset Pass below to set &amp; store a password.
                                                </div>
                                            )}
                                        </div>
                                        {revealedData.has_stored_password && (
                                            <button
                                                type="button"
                                                onClick={() => handleCopyText(revealedData.password, 'password')}
                                                style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #10b981', background: '#fff', color: '#047857', fontSize: '0.7rem', fontWeight: '800', cursor: 'pointer', flexShrink: 0 }}
                                            >
                                                {copiedField === 'password' ? 'Copied ✓' : 'Copy'}
                                            </button>
                                        )}
                                    </div>

                                    <div style={{ display: 'flex', gap: '10px' }}>
                                        {!revealedData.has_stored_password && (
                                            <button
                                                type="button"
                                                onClick={() => handleResetPassword(revealTarget)}
                                                style={{ flex: 1, padding: '10px', borderRadius: '7px', border: '1px solid var(--accent-cyan)', background: '#f0f9ff', color: 'var(--accent-cyan)', fontWeight: '800', cursor: 'pointer' }}
                                            >
                                                Reset &amp; Save Pass
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={closeRevealModal}
                                            style={{ flex: 1, padding: '10px', borderRadius: '7px', border: 'none', background: 'var(--primary-navy)', color: '#fff', fontWeight: '800', cursor: 'pointer' }}
                                        >
                                            Hide &amp; Lock Now
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* =====================================================================
                MODAL 2: CHANGE ADMIN PASSCODE
            ===================================================================== */}
            {showPasscodeModal && (
                <div
                    onClick={() => setShowPasscodeModal(false)}
                    style={{
                        position: 'fixed',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        background: 'rgba(15, 23, 42, 0.65)',
                        backdropFilter: 'blur(3px)',
                        zIndex: 2500,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '16px'
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            width: '100%',
                            maxWidth: '420px',
                            background: '#ffffff',
                            borderRadius: '14px',
                            border: '1px solid var(--border-industrial)',
                            boxShadow: '0 20px 50px rgba(15, 23, 42, 0.35)',
                            overflow: 'hidden'
                        }}
                    >
                        <div style={{
                            padding: '16px 20px',
                            background: '#ffffff',
                            borderBottom: '1px solid var(--border-industrial)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center'
                        }}>
                            <div>
                                <div style={{ fontSize: '0.68rem', fontWeight: '600', color: 'var(--text-muted)' }}>Security Settings</div>
                                <h3 style={{ margin: '2px 0 0', fontSize: '1rem', color: 'var(--text-main)' }}>Change Admin Passcode</h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowPasscodeModal(false)}
                                style={{ background: 'transparent', border: '1px solid var(--border-industrial)', color: 'var(--text-muted)', width: '30px', height: '30px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600' }}
                            >
                                ✕
                            </button>
                        </div>
                        <form onSubmit={handleSaveNewPasscode} style={{ padding: '20px' }}>
                            {passcodeModalError && (
                                <div style={{ padding: '10px 12px', background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', borderRadius: '7px', fontSize: '0.78rem', fontWeight: '700', marginBottom: '14px' }}>
                                    {passcodeModalError}
                                </div>
                            )}
                            <div style={{ marginBottom: '12px' }}>
                                <label style={labelStyle}>CURRENT PASSCODE</label>
                                <input
                                    type="password"
                                    value={passcodeForm.current_passcode}
                                    onChange={(e) => setPasscodeForm({ ...passcodeForm, current_passcode: e.target.value })}
                                    style={inputStyle}
                                    required
                                />
                            </div>
                            <div style={{ marginBottom: '12px' }}>
                                <label style={labelStyle}>NEW PASSCODE (MIN. 4 CHARACTERS)</label>
                                <input
                                    type="password"
                                    value={passcodeForm.new_passcode}
                                    onChange={(e) => setPasscodeForm({ ...passcodeForm, new_passcode: e.target.value })}
                                    style={inputStyle}
                                    required
                                />
                            </div>
                            <div style={{ marginBottom: '18px' }}>
                                <label style={labelStyle}>CONFIRM NEW PASSCODE</label>
                                <input
                                    type="password"
                                    value={passcodeForm.confirm_passcode}
                                    onChange={(e) => setPasscodeForm({ ...passcodeForm, confirm_passcode: e.target.value })}
                                    style={inputStyle}
                                    required
                                />
                            </div>
                            <div style={{ display: 'flex', gap: '10px' }}>
                                <button type="button" onClick={() => setShowPasscodeModal(false)} style={{ flex: 1, padding: '10px', borderRadius: '7px', border: '1px solid var(--border-industrial)', background: '#fff', fontWeight: '700', cursor: 'pointer' }}>
                                    Cancel
                                </button>
                                <button type="submit" disabled={savingPasscode} style={{ flex: 1.4, padding: '10px', borderRadius: '7px', border: 'none', background: 'var(--accent-cyan)', color: '#fff', fontWeight: '800', cursor: 'pointer' }}>
                                    {savingPasscode ? 'Saving...' : 'Save New Passcode'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default StaffManagement;
