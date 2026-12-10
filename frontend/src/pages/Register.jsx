import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api, { getWsUrl, appointmentSlotApi, applicationInstructionsApi } from '../api';
import mainLogo from '../logo.svg';

const DEFAULT_INSTRUCTIONS = {
    title: 'Application Submitted',
    subtitle: 'Your application for a {role} account{stall_note} has been forwarded to the PFDA Port Administration Office for review.',
    retailer_steps: [
        'Visit the PFDA Port Administration Office on {date} ({time_window}).',
        'Present your valid government ID and required PFDA fish stall permits.',
        'Once approved by the Port Admin, receive your official login credentials and confirmed stall.',
        'Track your status anytime under Check Status using {email}.'
    ],
    supplier_steps: [
        'Visit the PFDA Port Administration Office on {date} ({time_window}).',
        'Present your valid government ID and BFAR vessel or cold-chain transport permits.',
        'Once approved by the Port Admin, receive your official login credentials and Live GPS vessel access.',
        'Track your status anytime under Check Status using {email}.'
    ]
};

const fillInstructionPlaceholders = (text, ctx) => {
    if (!text) return '';
    return String(text)
        .replace(/\{role\}/gi, ctx.role || '')
        .replace(/\{stall\}/gi, ctx.stall || 'Assigned Stall')
        .replace(/\{stall_note\}/gi, ctx.stallNote || '')
        .replace(/\{date\}/gi, ctx.date || '')
        .replace(/\{time_window\}/gi, ctx.timeWindow || '8:00 AM - 4:00 PM')
        .replace(/\{email\}/gi, ctx.email || '');
};

const Register = () => {
    const location = useLocation();
    const claimedStall = (location.state?.stall_number || '').toUpperCase();

    const [isCompact, setIsCompact] = useState(window.innerWidth <= 900);
    const [isPhone, setIsPhone] = useState(window.innerWidth <= 560);
    const [activeTab, setActiveTab] = useState('apply'); // 'apply' | 'status'
    const [stallInfo, setStallInfo] = useState({ total_stalls: 30, occupied_count: 0, vacant_count: 30, stalls: [] });
    const [loadingStalls, setLoadingStalls] = useState(true);
    const [slotInfo, setSlotInfo] = useState({ open_count: 0, total_configured: 0, slots: [] });
    const [loadingSlots, setLoadingSlots] = useState(true);
    const [instructions, setInstructions] = useState(DEFAULT_INSTRUCTIONS);

    const [formData, setFormData] = useState({
        full_name: '',
        email: '',
        contact_number: '',
        business_name: claimedStall ? `Stall ${claimedStall}` : '',
        preferred_stall: claimedStall || '',
        requested_role: 'retailer',
        appointment_date: ''
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [submitted, setSubmitted] = useState(false);

    // Status Check State
    const [statusEmail, setStatusEmail] = useState('');
    const [statusLoading, setStatusLoading] = useState(false);
    const [statusResult, setStatusResult] = useState(null);
    const [statusError, setStatusError] = useState('');

    useEffect(() => {
        const handleResize = () => {
            setIsCompact(window.innerWidth <= 900);
            setIsPhone(window.innerWidth <= 560);
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const fetchAvailability = useCallback(async (isInitial = false) => {
        try {
            const res = await api.get('applications/stall_availability/');
            const data = res.data;
            setStallInfo(data);

            const available = (data.stalls || []).filter(s => !s.occupied);
            setFormData(prev => {
                const currentStillVacant = prev.preferred_stall && available.some(s => s.code === prev.preferred_stall);
                if (!isInitial && currentStillVacant) return prev;
                const claimedIsVacant = claimedStall && available.some(s => s.code === claimedStall);
                const defaultStall = claimedIsVacant ? claimedStall : (available[0]?.code || '');
                return {
                    ...prev,
                    preferred_stall: defaultStall
                };
            });
        } catch (err) {
            console.error('Failed to load stall availability:', err);
        } finally {
            setLoadingStalls(false);
        }
    }, [claimedStall]);

    const fetchAppointmentSlots = useCallback(async (isInitial = false) => {
        try {
            const res = await appointmentSlotApi.getAvailable();
            const data = res.data || { open_count: 0, total_configured: 0, slots: [] };
            setSlotInfo(data);
            const openSlots = (data.slots || []).filter(s => s.is_available);
            setFormData(prev => {
                const currentStillOpen = prev.appointment_date && openSlots.some(s => s.date === prev.appointment_date);
                if (!isInitial && currentStillOpen) return prev;
                return {
                    ...prev,
                    appointment_date: openSlots[0]?.date || ''
                };
            });
        } catch (err) {
            console.error('Failed to load appointment schedule:', err);
        } finally {
            setLoadingSlots(false);
        }
    }, []);

    const fetchInstructions = useCallback(async () => {
        try {
            const res = await applicationInstructionsApi.get();
            if (res?.data) {
                setInstructions({
                    title: res.data.title || DEFAULT_INSTRUCTIONS.title,
                    subtitle: res.data.subtitle || DEFAULT_INSTRUCTIONS.subtitle,
                    retailer_steps: Array.isArray(res.data.retailer_steps) && res.data.retailer_steps.length > 0
                        ? res.data.retailer_steps
                        : DEFAULT_INSTRUCTIONS.retailer_steps,
                    supplier_steps: Array.isArray(res.data.supplier_steps) && res.data.supplier_steps.length > 0
                        ? res.data.supplier_steps
                        : DEFAULT_INSTRUCTIONS.supplier_steps
                });
            }
        } catch (err) {
            console.error('Failed to load application instructions:', err);
        }
    }, []);

    useEffect(() => {
        fetchAvailability(true);
        fetchAppointmentSlots(true);
        fetchInstructions();

        let socket;
        try {
            socket = new WebSocket(getWsUrl());
            socket.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    if (data.type === 'STALL_UPDATE' || data.type === 'NEW_APPLICATION_UPDATE') {
                        fetchAvailability(false);
                    }
                    if (data.type === 'APPOINTMENT_SLOTS_UPDATE' || data.type === 'NEW_APPLICATION_UPDATE') {
                        fetchAppointmentSlots(false);
                    }
                    if (data.type === 'INSTRUCTIONS_UPDATE') {
                        fetchInstructions();
                    }
                } catch (err) {
                    console.error('Register WS error:', err);
                }
            };
        } catch (wsErr) {
            console.error('Register WS connection error:', wsErr);
        }

        return () => {
            if (socket && socket.readyState === 1) socket.close();
        };
    }, [fetchAvailability, fetchAppointmentSlots, fetchInstructions]);

    const vacantStalls = useMemo(
        () => (stallInfo.stalls || []).filter(s => !s.occupied),
        [stallInfo.stalls]
    );

    const openAppointmentSlots = useMemo(
        () => (slotInfo.slots || []).filter(s => s.is_available),
        [slotInfo.slots]
    );

    const stallSections = useMemo(() => {
        const list = stallInfo.stalls || [];
        return [
            { label: 'Alpha', range: 'F01–F10', items: list.slice(0, 10) },
            { label: 'Bravo', range: 'F11–F20', items: list.slice(10, 20) },
            { label: 'Charlie', range: 'F21–F30', items: list.slice(20, 30) }
        ];
    }, [stallInfo.stalls]);

    const occupancyPct = stallInfo.total_stalls > 0
        ? Math.round((stallInfo.occupied_count / stallInfo.total_stalls) * 100)
        : 0;

    const handleApply = async (e) => {
        e.preventDefault();
        setError('');

        if (formData.requested_role === 'retailer') {
            if (!formData.business_name.trim()) {
                setError('Please enter your Business / Stall Name.');
                return;
            }
            if (vacantStalls.length === 0) {
                setError('All 30 market stalls are currently occupied. No vacant stalls available.');
                return;
            }
            const chosen = (stallInfo.stalls || []).find(s => s.code === formData.preferred_stall);
            if (!chosen || chosen.occupied) {
                setError('Occupied stalls cannot be chosen. Please select a vacant stall.');
                return;
            }
        }

        const selectedSlot = (slotInfo.slots || []).find(s => s.date === formData.appointment_date);
        if (!formData.appointment_date || !selectedSlot || !selectedSlot.is_available) {
            setError('Please choose an open verification appointment date set by Port Administration.');
            return;
        }

        setLoading(true);
        try {
            const payload = {
                ...formData,
                preferred_stall: formData.requested_role === 'retailer' ? formData.preferred_stall : null
            };
            await api.post('applications/', payload);
            setSubmitted(true);
        } catch (err) {
            const msg =
                err.response?.data?.detail ||
                err.response?.data?.error ||
                (typeof err.response?.data === 'object'
                    ? Object.values(err.response.data).flat().join(' ')
                    : null) ||
                'Application submission failed. Please try again.';
            setError(msg);
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleCheckStatus = async (e) => {
        e.preventDefault();
        setStatusError('');
        setStatusResult(null);
        if (!statusEmail.trim()) return;
        setStatusLoading(true);
        try {
            const res = await api.get(`applications/check_status/?email=${encodeURIComponent(statusEmail.trim())}`);
            setStatusResult(res.data);
        } catch (err) {
            setStatusError(err.response?.data?.error || 'Could not find an application with that email.');
        } finally {
            setStatusLoading(false);
        }
    };

    const labelStyle = {
        display: 'block',
        fontSize: '0.68rem',
        fontWeight: '700',
        color: '#475569',
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        marginBottom: '5px'
    };

    const inputStyle = {
        width: '100%',
        padding: '10px 12px',
        borderRadius: '8px',
        border: '1px solid #cbd5e1',
        background: '#ffffff',
        color: '#0f172a',
        fontSize: '0.86rem',
        outline: 'none',
        boxSizing: 'border-box'
    };

    if (submitted) {
        const chosenSlotObj = (slotInfo.slots || []).find(s => s.date === formData.appointment_date);
        const submitCtx = {
            role: (formData.requested_role || 'retailer').toUpperCase(),
            stall: formData.preferred_stall || 'Assigned Stall',
            stallNote: formData.requested_role === 'retailer' && formData.preferred_stall
                ? ` (Preferred Stall: ${formData.preferred_stall})`
                : '',
            date: chosenSlotObj?.day_label || formData.appointment_date,
            timeWindow: chosenSlotObj?.time_window || '8:00 AM - 4:00 PM',
            email: formData.email
        };
        const activeSteps = formData.requested_role === 'supplier'
            ? (instructions.supplier_steps || DEFAULT_INSTRUCTIONS.supplier_steps)
            : (instructions.retailer_steps || DEFAULT_INSTRUCTIONS.retailer_steps);

        return (
            <div style={{
                minHeight: 'calc(100vh - 140px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '24px 12px'
            }}>
                <div style={{
                    width: '100%',
                    maxWidth: '580px',
                    background: '#ffffff',
                    borderRadius: '14px',
                    border: '1px solid #e2e8f0',
                    borderTop: '4px solid #16a34a',
                    boxShadow: '0 14px 36px rgba(15, 23, 42, 0.08)',
                    padding: 'clamp(24px, 5vw, 42px)',
                    textAlign: 'center'
                }}>
                    <div style={{
                        width: '56px',
                        height: '56px',
                        borderRadius: '50%',
                        background: '#ecfdf5',
                        border: '1px solid #86efac',
                        color: '#16a34a',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: '16px'
                    }}>
                        <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                    </div>
                    <h2 style={{ color: '#0f172a', fontSize: '1.45rem', margin: '0 0 8px', fontWeight: '800' }}>
                        {instructions.title || 'Application Submitted'}
                    </h2>
                    <p style={{ color: '#475569', fontSize: '0.88rem', lineHeight: '1.6', margin: '0 0 22px' }}>
                        {fillInstructionPlaceholders(instructions.subtitle, submitCtx)}
                    </p>
                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '16px 18px', borderRadius: '10px', marginBottom: '22px', textAlign: 'left' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: '800', color: '#0f172a', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: '8px' }}>
                            Next Steps
                        </div>
                        <ol style={{ margin: 0, paddingLeft: '18px', color: '#475569', fontSize: '0.82rem', lineHeight: '1.75' }}>
                            {activeSteps.map((stepText, idx) => (
                                <li key={idx}>{fillInstructionPlaceholders(stepText, submitCtx)}</li>
                            ))}
                        </ol>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <Link
                            to="/login"
                            style={{
                                display: 'inline-block',
                                padding: '10px 22px',
                                borderRadius: '8px',
                                background: '#0f172a',
                                color: '#ffffff',
                                textDecoration: 'none',
                                fontWeight: '700',
                                fontSize: '0.82rem'
                            }}
                        >
                            Return to Login
                        </Link>
                        <button
                            type="button"
                            onClick={() => {
                                setSubmitted(false);
                                setActiveTab('status');
                                setStatusEmail(formData.email);
                            }}
                            style={{
                                padding: '10px 20px',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                background: '#ffffff',
                                color: '#0f172a',
                                fontWeight: '700',
                                cursor: 'pointer',
                                fontSize: '0.82rem'
                            }}
                        >
                            Check Application Status
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div style={{
            minHeight: 'calc(100vh - 120px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: isCompact ? '10px 2px 24px' : '12px 16px 24px'
        }}>
            <div style={{
                width: '100%',
                maxWidth: '1080px',
                background: '#ffffff',
                borderRadius: '16px',
                border: '1px solid #e2e8f0',
                boxShadow: '0 14px 40px rgba(15, 23, 42, 0.07)',
                overflow: 'hidden',
                display: 'grid',
                gridTemplateColumns: isCompact ? '1fr' : '340px 1fr'
            }}>
                {/* LEFT COLUMN: PFDA PORT ONBOARDING & LIVE STALL CAPACITY */}
                <aside style={{
                    background: 'linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%)',
                    borderRight: isCompact ? 'none' : '1px solid #e2e8f0',
                    borderBottom: isCompact ? '1px solid #e2e8f0' : 'none',
                    padding: isCompact ? '22px 20px' : '28px 26px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '20px'
                }}>
                    <div>
                        {/* PFDA Identity Header */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '18px' }}>
                            <div style={{
                                width: '48px',
                                height: '48px',
                                borderRadius: '50%',
                                background: '#ffffff',
                                border: '1.5px solid #cbd5e1',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                                overflow: 'hidden'
                            }}>
                                <img
                                    src={mainLogo}
                                    alt="PFDA Emblem"
                                    style={{ width: '40px', height: '40px', objectFit: 'contain' }}
                                />
                            </div>
                            <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: '0.64rem', fontWeight: '800', color: '#0284c7', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                                    PFDA • Lucena Fish Port
                                </div>
                                <div style={{ fontSize: '1.02rem', fontWeight: '800', color: '#0f172a', lineHeight: 1.2 }}>
                                    Stakeholder Onboarding
                                </div>
                            </div>
                        </div>

                        <p style={{ margin: '0 0 18px', fontSize: '0.8rem', color: '#475569', lineHeight: 1.55 }}>
                            Register as an accredited market stall retailer or fishing supply operator at the Lucena Fish Port Complex, Brgy. Dalahican.
                        </p>

                        {/* Live Stall Capacity Card */}
                        <div style={{
                            background: '#ffffff',
                            border: '1px solid #e2e8f0',
                            borderRadius: '10px',
                            padding: '14px',
                            marginBottom: '18px'
                        }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                <span style={{ fontSize: '0.68rem', fontWeight: '800', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                    Live Market Hall Capacity
                                </span>
                                <span style={{
                                    fontSize: '0.66rem',
                                    fontWeight: '800',
                                    padding: '2px 7px',
                                    borderRadius: '999px',
                                    background: vacantStalls.length > 0 ? '#ecfdf5' : '#fef2f2',
                                    color: vacantStalls.length > 0 ? '#15803d' : '#b91c1c',
                                    border: `1px solid ${vacantStalls.length > 0 ? '#86efac' : '#fecaca'}`
                                }}>
                                    {loadingStalls ? 'Syncing...' : `${stallInfo.vacant_count} Vacant`}
                                </span>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '6px' }}>
                                <div style={{ fontSize: '1.2rem', fontWeight: '800', color: '#0f172a' }}>
                                    {stallInfo.occupied_count}
                                    <span style={{ fontSize: '0.78rem', fontWeight: '600', color: '#64748b' }}> / {stallInfo.total_stalls} Stalls Occupied</span>
                                </div>
                                <span style={{ fontSize: '0.74rem', fontWeight: '700', color: '#64748b' }}>{occupancyPct}%</span>
                            </div>

                            <div style={{ width: '100%', height: '6px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden', marginBottom: '10px' }}>
                                <div style={{
                                    width: `${occupancyPct}%`,
                                    height: '100%',
                                    background: vacantStalls.length > 0 ? '#0284c7' : '#dc2626',
                                    borderRadius: '999px',
                                    transition: 'width 0.3s ease'
                                }} />
                            </div>

                            {!loadingStalls && vacantStalls.length > 0 && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                                    <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: '600' }}>Open:</span>
                                    {vacantStalls.slice(0, 6).map((st) => {
                                        const isPicked = formData.preferred_stall === st.code && formData.requested_role === 'retailer';
                                        return (
                                            <button
                                                key={st.code}
                                                type="button"
                                                onClick={() => {
                                                    setActiveTab('apply');
                                                    setFormData(prev => ({
                                                        ...prev,
                                                        requested_role: 'retailer',
                                                        preferred_stall: st.code
                                                    }));
                                                }}
                                                style={{
                                                    padding: '2px 7px',
                                                    borderRadius: '5px',
                                                    fontSize: '0.68rem',
                                                    fontWeight: '800',
                                                    cursor: 'pointer',
                                                    border: isPicked ? '1px solid #0f172a' : '1px solid #86efac',
                                                    background: isPicked ? '#0f172a' : '#ecfdf5',
                                                    color: isPicked ? '#ffffff' : '#15803d'
                                                }}
                                            >
                                                {st.code}
                                            </button>
                                        );
                                    })}
                                    {vacantStalls.length > 6 && (
                                        <span style={{ fontSize: '0.66rem', color: '#64748b', fontWeight: '700' }}>
                                            +{vacantStalls.length - 6} more
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* 3-Step Verification Guide */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <div style={{ fontSize: '0.68rem', fontWeight: '800', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                Verification Process
                            </div>
                            {[
                                { step: '01', title: 'Online Application', desc: 'Complete your details and pick an available vacant stall.' },
                                { step: '02', title: 'Port Office Visit', desc: 'Present valid IDs and permits on your scheduled date.' },
                                { step: '03', title: 'Admin Approval', desc: 'Receive your official credentials and live stall access.' }
                            ].map((item) => (
                                <div key={item.step} style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                                    <span style={{
                                        width: '24px',
                                        height: '24px',
                                        borderRadius: '6px',
                                        background: '#ffffff',
                                        border: '1px solid #cbd5e1',
                                        color: '#0284c7',
                                        fontSize: '0.68rem',
                                        fontWeight: '800',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        flexShrink: 0,
                                        marginTop: '1px'
                                    }}>
                                        {item.step}
                                    </span>
                                    <div>
                                        <div style={{ fontSize: '0.78rem', fontWeight: '700', color: '#0f172a' }}>{item.title}</div>
                                        <div style={{ fontSize: '0.72rem', color: '#64748b', lineHeight: 1.4 }}>{item.desc}</div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Footer Login Link */}
                    <div style={{
                        paddingTop: '14px',
                        borderTop: '1px solid #e2e8f0',
                        fontSize: '0.76rem',
                        color: '#64748b',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '6px'
                    }}>
                        <span>Already have an account?</span>
                        <Link to="/login" style={{ color: '#0284c7', fontWeight: '800', textDecoration: 'none' }}>
                            Sign In →
                        </Link>
                    </div>
                </aside>

                {/* RIGHT COLUMN: FORM OR STATUS WORKSPACE */}
                <section style={{ padding: isCompact ? '22px 18px' : '26px 32px' }}>
                    {/* Top Header + Segmented Tab Switcher */}
                    <div style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '12px',
                        paddingBottom: '16px',
                        marginBottom: '18px',
                        borderBottom: '1px solid #f1f5f9'
                    }}>
                        <div>
                            <h1 style={{ margin: 0, fontSize: isPhone ? '1.25rem' : '1.42rem', fontWeight: '800', color: '#0f172a', letterSpacing: '-0.01em' }}>
                                Account Application
                            </h1>
                            <p style={{ margin: '3px 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                                Apply for official access or track your submitted port application
                            </p>
                        </div>

                        <div style={{
                            display: 'inline-flex',
                            background: '#f1f5f9',
                            padding: '3px',
                            borderRadius: '8px',
                            border: '1px solid #e2e8f0'
                        }}>
                            <button
                                type="button"
                                onClick={() => setActiveTab('apply')}
                                style={{
                                    padding: '7px 14px',
                                    borderRadius: '6px',
                                    border: 'none',
                                    cursor: 'pointer',
                                    fontWeight: '700',
                                    fontSize: '0.74rem',
                                    background: activeTab === 'apply' ? '#ffffff' : 'transparent',
                                    color: activeTab === 'apply' ? '#0f172a' : '#64748b',
                                    boxShadow: activeTab === 'apply' ? '0 1px 3px rgba(15, 23, 42, 0.1)' : 'none'
                                }}
                            >
                                New Application
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('status')}
                                style={{
                                    padding: '7px 14px',
                                    borderRadius: '6px',
                                    border: 'none',
                                    cursor: 'pointer',
                                    fontWeight: '700',
                                    fontSize: '0.74rem',
                                    background: activeTab === 'status' ? '#ffffff' : 'transparent',
                                    color: activeTab === 'status' ? '#0f172a' : '#64748b',
                                    boxShadow: activeTab === 'status' ? '0 1px 3px rgba(15, 23, 42, 0.1)' : 'none'
                                }}
                            >
                                Check Status
                            </button>
                        </div>
                    </div>

                    {activeTab === 'status' ? (
                        <div>
                            <p style={{ color: '#475569', fontSize: '0.84rem', marginTop: 0, marginBottom: '16px', lineHeight: 1.55 }}>
                                Enter the email address you submitted during registration to view your current review status and assigned stall.
                            </p>
                            <form onSubmit={handleCheckStatus} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '18px' }}>
                                <input
                                    type="email"
                                    placeholder="Enter your registered email address..."
                                    value={statusEmail}
                                    onChange={(e) => setStatusEmail(e.target.value)}
                                    style={{ ...inputStyle, flex: '1 1 240px' }}
                                    required
                                />
                                <button
                                    type="submit"
                                    disabled={statusLoading}
                                    style={{
                                        padding: '10px 22px',
                                        borderRadius: '8px',
                                        border: 'none',
                                        background: '#0f172a',
                                        color: '#ffffff',
                                        fontWeight: '700',
                                        fontSize: '0.82rem',
                                        cursor: statusLoading ? 'wait' : 'pointer'
                                    }}
                                >
                                    {statusLoading ? 'Checking...' : 'Check Status'}
                                </button>
                            </form>

                            {statusError && (
                                <div style={{ padding: '12px 14px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '0.8rem', fontWeight: '700' }}>
                                    {statusError}
                                </div>
                            )}

                            {statusResult && (
                                <div style={{ padding: '18px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                                        <div>
                                            <div style={{ fontWeight: '800', fontSize: '1rem', color: '#0f172a' }}>{statusResult.full_name}</div>
                                            <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                                                {statusResult.requested_role?.toUpperCase()} • {statusResult.business_name || 'N/A'}
                                            </div>
                                        </div>
                                        <span style={{
                                            padding: '4px 12px',
                                            borderRadius: '999px',
                                            fontSize: '0.7rem',
                                            fontWeight: '800',
                                            textTransform: 'uppercase',
                                            background: statusResult.status === 'approved' ? '#ecfdf5' : statusResult.status === 'rejected' ? '#fef2f2' : '#fffbeb',
                                            color: statusResult.status === 'approved' ? '#15803d' : statusResult.status === 'rejected' ? '#b91c1c' : '#b45309',
                                            border: `1px solid ${statusResult.status === 'approved' ? '#86efac' : statusResult.status === 'rejected' ? '#fecaca' : '#fde68a'}`
                                        }}>
                                            {statusResult.status}
                                        </span>
                                    </div>
                                    <div style={{ fontSize: '0.82rem', color: '#334155', lineHeight: 1.6 }}>
                                        <div><strong>Appointment Date:</strong> {statusResult.appointment_date}</div>
                                        {statusResult.assigned_stall && (
                                            <div><strong>Assigned Market Stall:</strong> <span style={{ color: '#15803d', fontWeight: '800' }}>{statusResult.assigned_stall}</span></div>
                                        )}
                                        {!statusResult.assigned_stall && statusResult.preferred_stall && (
                                            <div><strong>Preferred Stall:</strong> {statusResult.preferred_stall}</div>
                                        )}
                                        {statusResult.status === 'approved' && (
                                            <p style={{ margin: '10px 0 0', padding: '10px 12px', borderRadius: '8px', background: '#ecfdf5', color: '#065f46', fontWeight: '600' }}>
                                                Your account has been approved! Please claim your username and temporary password from the PFDA Port Administration Office and sign in via Login.
                                            </p>
                                        )}
                                        {statusResult.status === 'pending' && (
                                            <div style={{ margin: '10px 0 0', padding: '11px 13px', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e' }}>
                                                <div style={{ fontWeight: '800', fontSize: '0.74rem', textTransform: 'uppercase', marginBottom: '6px' }}>
                                                    Pending Verification — Next Steps
                                                </div>
                                                <ol style={{ margin: 0, paddingLeft: '18px', fontSize: '0.78rem', lineHeight: 1.65 }}>
                                                    {(statusResult.requested_role === 'supplier'
                                                        ? (instructions.supplier_steps || DEFAULT_INSTRUCTIONS.supplier_steps)
                                                        : (instructions.retailer_steps || DEFAULT_INSTRUCTIONS.retailer_steps)
                                                    ).map((stepText, idx) => (
                                                        <li key={idx}>
                                                            {fillInstructionPlaceholders(stepText, {
                                                                role: (statusResult.requested_role || 'retailer').toUpperCase(),
                                                                stall: statusResult.preferred_stall || 'Assigned Stall',
                                                                stallNote: statusResult.preferred_stall ? ` (Preferred Stall: ${statusResult.preferred_stall})` : '',
                                                                date: statusResult.appointment_date,
                                                                timeWindow: statusResult.time_window || '8:00 AM - 4:00 PM',
                                                                email: statusResult.email
                                                            })}
                                                        </li>
                                                    ))}
                                                </ol>
                                            </div>
                                        )}
                                        {statusResult.status === 'rejected' && (
                                            <p style={{ margin: '10px 0 0', padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', color: '#991b1b', fontWeight: '600' }}>
                                                <strong>Reason:</strong> {statusResult.rejection_reason || 'Application did not meet port verification requirements. Please contact Port Administration.'}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <form onSubmit={handleApply}>
                            {/* Tactile Account Role Selector Cards */}
                            <div style={{ marginBottom: '14px' }}>
                                <label style={labelStyle}>Account Role *</label>
                                <div style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : '1fr 1fr', gap: '10px' }}>
                                    {[
                                        {
                                            value: 'retailer',
                                            title: 'Port Retailer / Stall Owner',
                                            subtitle: 'Apply for an active market stall (F01–F30)'
                                        },
                                        {
                                            value: 'supplier',
                                            title: 'Port Supplier / Vessel or Truck',
                                            subtitle: 'Register a fishing vessel or transport unit'
                                        }
                                    ].map((opt) => {
                                        const active = formData.requested_role === opt.value;
                                        return (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() => setFormData({ ...formData, requested_role: opt.value })}
                                                style={{
                                                    textAlign: 'left',
                                                    padding: '10px 12px',
                                                    borderRadius: '9px',
                                                    cursor: 'pointer',
                                                    border: active ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                                                    background: active ? '#f0f9ff' : '#ffffff',
                                                    display: 'flex',
                                                    alignItems: 'flex-start',
                                                    justifyContent: 'space-between',
                                                    gap: '8px',
                                                    transition: 'all 0.15s ease'
                                                }}
                                            >
                                                <div>
                                                    <div style={{ fontSize: '0.82rem', fontWeight: '800', color: active ? '#0369a1' : '#0f172a' }}>
                                                        {opt.title}
                                                    </div>
                                                    <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '2px' }}>
                                                        {opt.subtitle}
                                                    </div>
                                                </div>
                                                <span style={{
                                                    width: '16px',
                                                    height: '16px',
                                                    borderRadius: '50%',
                                                    border: active ? '5px solid #0284c7' : '1.5px solid #cbd5e1',
                                                    background: '#ffffff',
                                                    flexShrink: 0,
                                                    marginTop: '2px',
                                                    boxSizing: 'border-box'
                                                }} />
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Applicant Details Grid */}
                            <div style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                                <div>
                                    <label style={labelStyle}>Full Name *</label>
                                    <input
                                        type="text"
                                        placeholder="Juan Dela Cruz"
                                        value={formData.full_name}
                                        onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                                        style={inputStyle}
                                        required
                                    />
                                </div>
                                <div>
                                    <label style={labelStyle}>Contact Number *</label>
                                    <input
                                        type="text"
                                        placeholder="09XX-XXX-XXXX"
                                        value={formData.contact_number}
                                        onChange={(e) => setFormData({ ...formData, contact_number: e.target.value })}
                                        style={inputStyle}
                                        required
                                    />
                                </div>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
                                <div>
                                    <label style={labelStyle}>Email Address *</label>
                                    <input
                                        type="email"
                                        placeholder="juan@example.com"
                                        value={formData.email}
                                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                        style={inputStyle}
                                        required
                                    />
                                </div>
                                <div>
                                    <label style={labelStyle}>
                                        {formData.requested_role === 'retailer' ? 'Business / Stall Name *' : 'Vessel / Truck / Company Name'}
                                    </label>
                                    <input
                                        type="text"
                                        placeholder={formData.requested_role === 'retailer' ? 'e.g., Dalahican Fresh Fish Stall' : 'e.g., F/B Sta. Maria or Cold-Chain Truck'}
                                        value={formData.business_name}
                                        onChange={(e) => setFormData({ ...formData, business_name: e.target.value })}
                                        style={inputStyle}
                                        required={formData.requested_role === 'retailer'}
                                    />
                                </div>
                            </div>

                            {/* ARCHITECTURAL 30-STALL SELECTOR GRID (OCCUPIED STALLS LOCKED) */}
                            {formData.requested_role === 'retailer' && (
                                <div style={{
                                    marginBottom: '14px',
                                    padding: '13px 14px',
                                    borderRadius: '10px',
                                    background: '#f8fafc',
                                    border: '1px solid #e2e8f0'
                                }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                                        <span style={{ fontSize: '0.7rem', fontWeight: '800', color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                            Select Vacant Market Stall (F01–F30) *
                                        </span>
                                        <span style={{ fontSize: '0.7rem', fontWeight: '700', color: vacantStalls.length > 0 ? '#15803d' : '#b91c1c' }}>
                                            {loadingStalls
                                                ? 'Checking stalls...'
                                                : `${stallInfo.vacant_count} Vacant • ${stallInfo.occupied_count} Occupied (Locked)`}
                                        </span>
                                    </div>

                                    {!loadingStalls && vacantStalls.length === 0 ? (
                                        <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '0.78rem', fontWeight: '700' }}>
                                            All 30 market stalls (F01–F30) are currently occupied. Retailer applications are paused until a stall becomes vacant.
                                        </div>
                                    ) : (
                                        <>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', marginBottom: '10px' }}>
                                                {stallSections.map((sec) => (
                                                    <div
                                                        key={sec.label}
                                                        style={{
                                                            display: 'grid',
                                                            gridTemplateColumns: isPhone ? '1fr' : '58px 1fr',
                                                            gap: isPhone ? '4px' : '8px',
                                                            alignItems: 'center'
                                                        }}
                                                    >
                                                        <span style={{ fontSize: '0.64rem', fontWeight: '800', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                                            {sec.label}
                                                        </span>
                                                        <div style={{
                                                            display: 'grid',
                                                            gridTemplateColumns: isPhone ? 'repeat(5, 1fr)' : 'repeat(10, 1fr)',
                                                            gap: '5px'
                                                        }}>
                                                            {sec.items.map((st) => {
                                                                const isSelected = !st.occupied && formData.preferred_stall === st.code;
                                                                return (
                                                                    <button
                                                                        key={st.code}
                                                                        type="button"
                                                                        disabled={st.occupied}
                                                                        onClick={() => !st.occupied && setFormData({ ...formData, preferred_stall: st.code })}
                                                                        title={st.occupied ? `${st.code} — Occupied by ${st.business_name} (Cannot choose)` : `${st.code} — Vacant (Click to choose)`}
                                                                        style={{
                                                                            padding: '6px 2px',
                                                                            borderRadius: '6px',
                                                                            fontSize: '0.69rem',
                                                                            fontWeight: '800',
                                                                            cursor: st.occupied ? 'not-allowed' : 'pointer',
                                                                            border: isSelected
                                                                                ? '1.5px solid #0284c7'
                                                                                : st.occupied
                                                                                    ? '1px solid #e2e8f0'
                                                                                    : '1.5px solid #22c55e',
                                                                            background: isSelected
                                                                                ? '#0f172a'
                                                                                : st.occupied
                                                                                    ? '#edf2f7'
                                                                                    : '#ecfdf5',
                                                                            color: isSelected
                                                                                ? '#ffffff'
                                                                                : st.occupied
                                                                                    ? '#94a3b8'
                                                                                    : '#15803d',
                                                                            textDecoration: st.occupied ? 'line-through' : 'none',
                                                                            boxShadow: isSelected ? '0 0 0 2px rgba(2, 132, 199, 0.25)' : 'none',
                                                                            transition: 'all 0.12s ease'
                                                                        }}
                                                                    >
                                                                        {st.code}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>

                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingTop: '6px', borderTop: '1px solid #e2e8f0', fontSize: '0.69rem', color: '#64748b' }}>
                                                <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                                        <span style={{ width: '9px', height: '9px', borderRadius: '2px', background: '#ecfdf5', border: '1.5px solid #22c55e', display: 'inline-block' }} />
                                                        Vacant (Selectable)
                                                    </span>
                                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                                        <span style={{ width: '9px', height: '9px', borderRadius: '2px', background: '#0f172a', border: '1.5px solid #0284c7', display: 'inline-block' }} />
                                                        Selected
                                                    </span>
                                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                                        <span style={{ width: '9px', height: '9px', borderRadius: '2px', background: '#edf2f7', border: '1px solid #cbd5e1', display: 'inline-block' }} />
                                                        Occupied (Locked)
                                                    </span>
                                                </div>
                                                {formData.preferred_stall && (
                                                    <span style={{
                                                        padding: '2px 8px',
                                                        borderRadius: '999px',
                                                        background: '#0f172a',
                                                        color: '#ffffff',
                                                        fontWeight: '800',
                                                        fontSize: '0.68rem'
                                                    }}>
                                                        Selected: {formData.preferred_stall}
                                                    </span>
                                                )}
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}

                            {error && (
                                <div style={{
                                    padding: '10px 12px',
                                    borderRadius: '8px',
                                    background: '#fef2f2',
                                    border: '1px solid #fecaca',
                                    color: '#b91c1c',
                                    fontSize: '0.78rem',
                                    marginBottom: '12px',
                                    fontWeight: '700'
                                }}>
                                    {error}
                                </div>
                            )}

                            {/* Admin-Configured Verification Appointment Date Picker */}
                            <div style={{
                                marginBottom: '14px',
                                padding: '12px 14px',
                                borderRadius: '10px',
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0'
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px', marginBottom: '9px' }}>
                                    <span style={{ fontSize: '0.7rem', fontWeight: '800', color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                        Select Available Verification Date *
                                    </span>
                                    <span style={{ fontSize: '0.7rem', fontWeight: '700', color: openAppointmentSlots.length > 0 ? '#0369a1' : '#b91c1c' }}>
                                        {loadingSlots
                                            ? 'Loading office schedule...'
                                            : `${openAppointmentSlots.length} Open Date${openAppointmentSlots.length === 1 ? '' : 's'} (Set by Port Admin)`}
                                    </span>
                                </div>

                                {!loadingSlots && (slotInfo.slots || []).length === 0 ? (
                                    <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.78rem', fontWeight: '700' }}>
                                        No verification appointment dates are currently open. Please check back once PFDA Port Administration posts available schedules.
                                    </div>
                                ) : (
                                    <div style={{
                                        display: 'grid',
                                        gridTemplateColumns: isPhone ? '1fr 1fr' : 'repeat(auto-fill, minmax(145px, 1fr))',
                                        gap: '7px'
                                    }}>
                                        {(slotInfo.slots || []).map((slot) => {
                                            const available = Boolean(slot.is_available);
                                            const isSelected = available && formData.appointment_date === slot.date;
                                            const isFull = slot.is_open && slot.remaining_slots <= 0;
                                            return (
                                                <button
                                                    key={slot.id}
                                                    type="button"
                                                    disabled={!available}
                                                    onClick={() => available && setFormData({ ...formData, appointment_date: slot.date })}
                                                    title={slot.notes || slot.time_window}
                                                    style={{
                                                        textAlign: 'left',
                                                        padding: '8px 10px',
                                                        borderRadius: '8px',
                                                        cursor: available ? 'pointer' : 'not-allowed',
                                                        border: isSelected
                                                            ? '1.5px solid #0284c7'
                                                            : available
                                                                ? '1px solid #cbd5e1'
                                                                : '1px solid #e2e8f0',
                                                        background: isSelected
                                                            ? '#0f172a'
                                                            : available
                                                                ? '#ffffff'
                                                                : '#edf2f7',
                                                        color: isSelected
                                                            ? '#ffffff'
                                                            : available
                                                                ? '#0f172a'
                                                                : '#94a3b8',
                                                        opacity: available ? 1 : 0.7,
                                                        boxShadow: isSelected ? '0 0 0 2px rgba(2, 132, 199, 0.25)' : 'none',
                                                        transition: 'all 0.12s ease'
                                                    }}
                                                >
                                                    <div style={{ fontSize: '0.75rem', fontWeight: '800', textDecoration: available ? 'none' : 'line-through' }}>
                                                        {slot.day_label ? slot.day_label.replace(/,\s*\d{4}$/, '') : slot.date}
                                                    </div>
                                                    <div style={{ fontSize: '0.64rem', marginTop: '2px', opacity: isSelected ? 0.85 : 0.8 }}>
                                                        {slot.time_window}
                                                    </div>
                                                    <div style={{
                                                        fontSize: '0.64rem',
                                                        fontWeight: '800',
                                                        marginTop: '4px',
                                                        color: isSelected
                                                            ? '#38bdf8'
                                                            : !slot.is_open
                                                                ? '#94a3b8'
                                                                : isFull
                                                                    ? '#b45309'
                                                                    : '#15803d'
                                                    }}>
                                                        {!slot.is_open
                                                            ? 'Closed'
                                                            : isFull
                                                                ? 'Full (0 left)'
                                                                : `${slot.remaining_slots} slot${slot.remaining_slots === 1 ? '' : 's'} left`}
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {/* Submit Button */}
                            <button
                                type="submit"
                                disabled={
                                    loading ||
                                    (!loadingSlots && openAppointmentSlots.length === 0) ||
                                    (formData.requested_role === 'retailer' && !loadingStalls && vacantStalls.length === 0)
                                }
                                style={{
                                    width: '100%',
                                    padding: '12px 18px',
                                    borderRadius: '8px',
                                    border: 'none',
                                    background: 'linear-gradient(135deg, #0f172a 0%, #0369a1 100%)',
                                    color: '#ffffff',
                                    fontSize: '0.84rem',
                                    fontWeight: '800',
                                    letterSpacing: '0.03em',
                                    cursor: (
                                        loading ||
                                        (!loadingSlots && openAppointmentSlots.length === 0) ||
                                        (formData.requested_role === 'retailer' && !loadingStalls && vacantStalls.length === 0)
                                    ) ? 'not-allowed' : 'pointer',
                                    opacity: (
                                        loading ||
                                        (!loadingSlots && openAppointmentSlots.length === 0) ||
                                        (formData.requested_role === 'retailer' && !loadingStalls && vacantStalls.length === 0)
                                    ) ? 0.55 : 1,
                                    boxShadow: '0 4px 12px rgba(3, 105, 161, 0.22)'
                                }}
                            >
                                {loading
                                    ? 'Submitting Application...'
                                    : (formData.requested_role === 'retailer' && !loadingStalls && vacantStalls.length === 0)
                                        ? 'No Vacant Stalls Available'
                                        : (!loadingSlots && openAppointmentSlots.length === 0)
                                            ? 'No Open Appointment Dates Available'
                                            : 'Submit Application →'}
                            </button>
                        </form>
                    )}
                </section>
            </div>
        </div>
    );
};

export default Register;
