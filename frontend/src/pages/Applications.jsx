import React, { useState, useEffect, useMemo } from 'react';
import api, { getWsUrl, appointmentSlotApi, applicationInstructionsApi } from '../api';
import Card from '../components/Card';

const formatInstructionPreview = (text, ctx) => {
    if (!text) return '';
    return String(text)
        .replace(/\{role\}/gi, ctx.role)
        .replace(/\{stall\}/gi, ctx.stall)
        .replace(/\{stall_note\}/gi, ctx.stallNote)
        .replace(/\{date\}/gi, ctx.date)
        .replace(/\{time_window\}/gi, ctx.timeWindow)
        .replace(/\{email\}/gi, ctx.email);
};

const Applications = () => {
    const todayStr = new Date().toISOString().split('T')[0];
    const [activeSection, setActiveSection] = useState('queue'); // 'queue' | 'schedule' | 'instructions'
    const [applications, setApplications] = useState([]);
    const [stallInfo, setStallInfo] = useState({ total_stalls: 30, occupied_count: 0, vacant_count: 30, stalls: [] });
    const [locations, setLocations] = useState([]);
    const [slots, setSlots] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
    const [approvalData, setApprovalData] = useState(null);
    const [copiedCreds, setCopiedCreds] = useState(false);
    const [newAppIds, setNewAppIds] = useState([]);

    // Application Next Steps Editor State
    const [instrForm, setInstrForm] = useState({
        title: 'Application Submitted',
        subtitle: 'Your application for a {role} account{stall_note} has been forwarded to the PFDA Port Administration Office for review.',
        retailer_steps: [],
        supplier_steps: []
    });
    const [instrRoleTab, setInstrRoleTab] = useState('retailer'); // 'retailer' | 'supplier'
    const [instrBusy, setInstrBusy] = useState(false);
    const [instrFeedback, setInstrFeedback] = useState('');
    const [instrError, setInstrError] = useState('');

    // Appointment Schedule Manager form state
    const [slotForm, setSlotForm] = useState({
        date: '',
        time_window: '8:00 AM - 4:00 PM',
        max_slots: 5,
        notes: 'PFDA Port Administration Verification'
    });
    const [slotBusy, setSlotBusy] = useState(false);
    const [slotFeedback, setSlotFeedback] = useState('');
    const [slotError, setSlotError] = useState('');

    // Approval modal state (Retailer or Supplier)
    const [approvingApp, setApprovingApp] = useState(null);
    const [stallNumber, setStallNumber] = useState('');
    const [supplierType, setSupplierType] = useState('vessel');
    const [fishingLocationId, setFishingLocationId] = useState('');
    const [modalError, setModalError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // Reject modal state
    const [rejectingApp, setRejectingApp] = useState(null);
    const [rejectionReason, setRejectionReason] = useState('');

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        window.addEventListener('resize', handleResize);
        fetchAll();

        const socket = new WebSocket(getWsUrl());
        socket.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                if (data.type === 'NEW_APPLICATION_UPDATE') {
                    fetchAll().then(() => {
                        setNewAppIds(prev => [...prev, data.id]);
                        setTimeout(() => {
                            setNewAppIds(prev => prev.filter(id => id !== data.id));
                        }, 10000);
                    });
                } else if (data.type === 'STALL_UPDATE' || data.type === 'APPOINTMENT_SLOTS_UPDATE' || data.type === 'INSTRUCTIONS_UPDATE') {
                    fetchAll();
                }
            } catch (err) {
                console.error('WebSocket message error:', err);
            }
        };

        return () => {
            window.removeEventListener('resize', handleResize);
            if (socket.readyState === 1) socket.close();
        };
    }, []);

    const fetchAll = async () => {
        try {
            const [appsRes, stallsRes, locsRes, slotsRes, instrRes] = await Promise.all([
                api.get('applications/'),
                api.get('applications/stall_availability/'),
                api.get('locations/').catch(() => ({ data: [] })),
                appointmentSlotApi.getAll().catch(() => ({ data: [] })),
                applicationInstructionsApi.get().catch(() => ({ data: null }))
            ]);
            setApplications(appsRes.data || []);
            setStallInfo(stallsRes.data || { total_stalls: 30, occupied_count: 0, vacant_count: 0, stalls: [] });
            setLocations(locsRes.data || []);
            setSlots(Array.isArray(slotsRes.data) ? slotsRes.data : []);
            if (instrRes?.data) {
                setInstrForm({
                    title: instrRes.data.title || 'Application Submitted',
                    subtitle: instrRes.data.subtitle || '',
                    retailer_steps: Array.isArray(instrRes.data.retailer_steps) ? instrRes.data.retailer_steps : [],
                    supplier_steps: Array.isArray(instrRes.data.supplier_steps) ? instrRes.data.supplier_steps : []
                });
            }
        } catch (error) {
            console.error('Error fetching applications:', error);
        } finally {
            setLoading(false);
        }
    };

    const activeStepsKey = instrRoleTab === 'supplier' ? 'supplier_steps' : 'retailer_steps';

    const handleStepChange = (index, value) => {
        setInstrForm(prev => {
            const nextSteps = [...(prev[activeStepsKey] || [])];
            nextSteps[index] = value;
            return { ...prev, [activeStepsKey]: nextSteps };
        });
    };

    const handleAddStep = () => {
        setInstrForm(prev => ({
            ...prev,
            [activeStepsKey]: [...(prev[activeStepsKey] || []), '']
        }));
    };

    const handleRemoveStep = (index) => {
        setInstrForm(prev => {
            const nextSteps = (prev[activeStepsKey] || []).filter((_, i) => i !== index);
            return { ...prev, [activeStepsKey]: nextSteps.length > 0 ? nextSteps : [''] };
        });
    };

    const handleMoveStep = (index, dir) => {
        setInstrForm(prev => {
            const list = [...(prev[activeStepsKey] || [])];
            const swapIdx = index + dir;
            if (swapIdx < 0 || swapIdx >= list.length) return prev;
            [list[index], list[swapIdx]] = [list[swapIdx], list[index]];
            return { ...prev, [activeStepsKey]: list };
        });
    };

    const handleSaveInstructions = async (e) => {
        e.preventDefault();
        setInstrError('');
        setInstrFeedback('');
        const cleanRetailer = (instrForm.retailer_steps || []).map(s => s.trim()).filter(Boolean);
        const cleanSupplier = (instrForm.supplier_steps || []).map(s => s.trim()).filter(Boolean);
        if (!instrForm.title.trim()) {
            setInstrError('Please enter a confirmation heading.');
            return;
        }
        if (cleanRetailer.length === 0 || cleanSupplier.length === 0) {
            setInstrError('Please keep at least one non-empty step for both Retailers and Suppliers.');
            return;
        }
        setInstrBusy(true);
        try {
            const res = await applicationInstructionsApi.update({
                title: instrForm.title.trim(),
                subtitle: instrForm.subtitle.trim(),
                retailer_steps: cleanRetailer,
                supplier_steps: cleanSupplier
            });
            setInstrForm({
                title: res.data.title,
                subtitle: res.data.subtitle,
                retailer_steps: res.data.retailer_steps,
                supplier_steps: res.data.supplier_steps
            });
            setInstrFeedback('Saved! New applicants will immediately see these updated Next Steps.');
            setTimeout(() => setInstrFeedback(''), 6000);
        } catch (err) {
            setInstrError(err.response?.data?.error || 'Failed to save application instructions.');
        } finally {
            setInstrBusy(false);
        }
    };

    const handleResetInstructions = async () => {
        if (!window.confirm('Reset Application Next Steps back to the default PFDA template?')) return;
        setInstrBusy(true);
        setInstrError('');
        setInstrFeedback('');
        try {
            const res = await applicationInstructionsApi.reset();
            setInstrForm({
                title: res.data.title,
                subtitle: res.data.subtitle,
                retailer_steps: res.data.retailer_steps,
                supplier_steps: res.data.supplier_steps
            });
            setInstrFeedback('Restored default PFDA Application Next Steps.');
            setTimeout(() => setInstrFeedback(''), 5000);
        } catch (err) {
            setInstrError('Failed to reset instructions.');
        } finally {
            setInstrBusy(false);
        }
    };

    const handleAddSlot = async (e) => {
        e.preventDefault();
        setSlotError('');
        setSlotFeedback('');
        if (!slotForm.date) {
            setSlotError('Please pick a verification date.');
            return;
        }
        setSlotBusy(true);
        try {
            await appointmentSlotApi.create({
                date: slotForm.date,
                time_window: slotForm.time_window || '8:00 AM - 4:00 PM',
                max_slots: Number(slotForm.max_slots) || 5,
                is_open: true,
                notes: slotForm.notes || ''
            });
            setSlotFeedback(`Opened ${slotForm.date} (${slotForm.time_window}, max ${slotForm.max_slots} slots).`);
            setSlotForm(prev => ({ ...prev, date: '' }));
            await fetchAll();
        } catch (err) {
            const d = err.response?.data;
            const msg = d?.date?.[0] || d?.detail || d?.error || 'Could not add this date (it may already exist in the schedule).';
            setSlotError(msg);
        } finally {
            setSlotBusy(false);
        }
    };

    const handleOpenNextWeekdays = async () => {
        setSlotError('');
        setSlotFeedback('');
        setSlotBusy(true);
        try {
            const res = await appointmentSlotApi.openNextWeekdays({
                days: 5,
                time_window: slotForm.time_window || '8:00 AM - 4:00 PM',
                max_slots: Number(slotForm.max_slots) || 5,
                notes: slotForm.notes || 'PFDA Port Administration Verification'
            });
            const created = res.data?.created_count || 0;
            setSlotFeedback(
                created > 0
                    ? `Opened ${created} new upcoming weekday date(s) for verification appointments.`
                    : 'The next 5 upcoming weekdays are already configured in your schedule.'
            );
            await fetchAll();
        } catch (err) {
            setSlotError('Failed to bulk-open weekdays.');
        } finally {
            setSlotBusy(false);
        }
    };

    const handleToggleSlot = async (slot) => {
        setSlotError('');
        try {
            await appointmentSlotApi.toggle(slot.id);
            await fetchAll();
        } catch (err) {
            setSlotError('Failed to toggle appointment date status.');
        }
    };

    const handleAdjustSlotCapacity = async (slot, delta) => {
        const nextMax = Math.max(Math.max(1, slot.booked_count || 0), (slot.max_slots || 1) + delta);
        if (nextMax === slot.max_slots) return;
        try {
            await appointmentSlotApi.update(slot.id, { max_slots: nextMax });
            await fetchAll();
        } catch (err) {
            setSlotError('Failed to update slot capacity.');
        }
    };

    const handleDeleteSlot = async (slot) => {
        if (!window.confirm(`Remove ${slot.day_label || slot.date} from available appointment dates?`)) return;
        try {
            await appointmentSlotApi.delete(slot.id);
            await fetchAll();
        } catch (err) {
            setSlotError('Failed to delete appointment date.');
        }
    };

    const vacantStalls = useMemo(
        () => (stallInfo.stalls || []).filter(s => !s.occupied),
        [stallInfo.stalls]
    );

    const handleApproveClick = (app) => {
        setModalError('');
        setApprovingApp(app);

        if (app.requested_role === 'retailer') {
            const pref = (app.preferred_stall || '').toUpperCase();
            const fallbackMatch = (app.business_name || '').toUpperCase().match(/F(0[1-9]|[12]\d|30)/);
            const candidate = pref || (fallbackMatch ? fallbackMatch[0] : '');
            const isCandidateVacant = candidate && vacantStalls.some(s => s.code === candidate);
            setStallNumber(isCandidateVacant ? candidate : (vacantStalls[0]?.code || ''));
        } else {
            const bname = (app.business_name || '').toLowerCase();
            setSupplierType(bname.includes('truck') || bname.includes('van') || bname.includes('reefer') ? 'external' : 'vessel');
            setFishingLocationId(locations[0]?.id ? String(locations[0].id) : '');
        }
    };

    const submitApprove = async () => {
        if (!approvingApp) return;
        setModalError('');

        if (approvingApp.requested_role === 'retailer') {
            const chosen = (stallInfo.stalls || []).find(s => s.code === stallNumber);
            if (!chosen || chosen.occupied) {
                setModalError('Occupied stalls cannot be chosen. Please select a vacant stall.');
                return;
            }
        }

        setSubmitting(true);
        try {
            const payload =
                approvingApp.requested_role === 'retailer'
                    ? { stall_number: stallNumber }
                    : { supplier_type: supplierType, fishing_location: fishingLocationId || null };

            const res = await api.post(`applications/${approvingApp.id}/approve/`, payload);
            setApprovalData(res.data);
            setCopiedCreds(false);
            setApprovingApp(null);
            await fetchAll();
        } catch (error) {
            console.error('Error approving application:', error);
            setModalError(error.response?.data?.error || 'Approval failed. Please verify stall availability.');
        } finally {
            setSubmitting(false);
        }
    };

    const submitReject = async () => {
        if (!rejectingApp) return;
        setSubmitting(true);
        try {
            await api.post(`applications/${rejectingApp.id}/reject/`, { reason: rejectionReason });
            setRejectingApp(null);
            setRejectionReason('');
            await fetchAll();
        } catch (error) {
            console.error('Error rejecting application:', error);
            alert(error.response?.data?.error || 'Failed to reject application.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleCopyCredentials = () => {
        if (!approvalData) return;
        const text = `FishLedger Credentials\nUsername: ${approvalData.username}\nTemporary Password: ${approvalData.temporary_password}${approvalData.stall_number ? `\nAssigned Stall: ${approvalData.stall_number}` : ''}`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => {
                setCopiedCreds(true);
                setTimeout(() => setCopiedCreds(false), 2500);
            }).catch(() => {});
        }
    };

    if (loading) return <div style={{ padding: '20px' }}>Loading applications...</div>;

    const pendingApps = applications.filter(a => a.status === 'pending');
    const processedApps = applications.filter(a => a.status !== 'pending');
    const openSlotsCount = slots.filter(s => s.is_available).length;

    return (
        <div className="page-fade-in">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '18px' }}>
                <div>
                    <h1 style={{ margin: 0, color: 'var(--primary-navy)', fontSize: isMobile ? '1.45rem' : '2rem', letterSpacing: '0.5px' }}>
                        Account Applications
                    </h1>
                    <p style={{ color: 'var(--text-muted)', margin: '4px 0 0', fontSize: '0.84rem' }}>
                        Review port applications and customize available verification appointment dates
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <div style={{
                        padding: '8px 14px',
                        borderRadius: '8px',
                        background: vacantStalls.length > 0 ? '#ecfdf5' : '#fef2f2',
                        border: `1px solid ${vacantStalls.length > 0 ? '#86efac' : '#fecaca'}`,
                        fontSize: '0.76rem',
                        fontWeight: '800',
                        color: vacantStalls.length > 0 ? '#15803d' : '#dc2626'
                    }}>
                        Market Stalls: {stallInfo.vacant_count} Vacant / {stallInfo.occupied_count} Occupied
                    </div>
                    <button
                        type="button"
                        onClick={() => setActiveSection(prev => (prev === 'schedule' ? 'queue' : 'schedule'))}
                        style={{
                            padding: '8px 14px',
                            borderRadius: '8px',
                            border: activeSection === 'schedule' ? '1px solid var(--primary-navy)' : '1px solid #cbd5e1',
                            background: activeSection === 'schedule' ? 'var(--primary-navy)' : '#ffffff',
                            color: activeSection === 'schedule' ? '#ffffff' : 'var(--primary-navy)',
                            fontSize: '0.76rem',
                            fontWeight: '800',
                            cursor: 'pointer'
                        }}
                    >
                        {activeSection === 'schedule'
                            ? '← Applications Queue'
                            : `Appointment Dates (${openSlotsCount} Open)`}
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveSection(prev => (prev === 'instructions' ? 'queue' : 'instructions'))}
                        style={{
                            padding: '8px 14px',
                            borderRadius: '8px',
                            border: activeSection === 'instructions' ? '1px solid #059669' : '1px solid #cbd5e1',
                            background: activeSection === 'instructions' ? '#059669' : '#ffffff',
                            color: activeSection === 'instructions' ? '#ffffff' : 'var(--primary-navy)',
                            fontSize: '0.76rem',
                            fontWeight: '800',
                            cursor: 'pointer'
                        }}
                    >
                        {activeSection === 'instructions' ? '← Applications Queue' : 'Edit Next Steps'}
                    </button>
                </div>
            </div>

            {/* =====================================================================
                ADMIN EDIT APPLICATION NEXT STEPS + LIVE PREVIEW
            ===================================================================== */}
            {activeSection === 'instructions' && (
                <div style={{ marginBottom: '26px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.2fr 1fr', gap: '20px', alignItems: 'start' }}>
                        <Card
                            title="EDIT APPLICATION SUBMITTED & NEXT STEPS"
                            extra={
                                <button
                                    type="button"
                                    disabled={instrBusy}
                                    onClick={handleResetInstructions}
                                    style={{
                                        padding: '5px 11px',
                                        borderRadius: '5px',
                                        border: '1px solid #cbd5e1',
                                        background: '#f8fafc',
                                        color: '#475569',
                                        fontSize: '0.72rem',
                                        fontWeight: '700',
                                        cursor: 'pointer'
                                    }}
                                >
                                    Reset Defaults
                                </button>
                            }
                        >
                            <form onSubmit={handleSaveInstructions}>
                                <div style={{ marginBottom: '12px' }}>
                                    <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: '800', color: '#475569', marginBottom: '4px' }}>
                                        CONFIRMATION HEADING
                                    </label>
                                    <input
                                        type="text"
                                        value={instrForm.title}
                                        onChange={(e) => setInstrForm({ ...instrForm, title: e.target.value })}
                                        style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                        required
                                    />
                                </div>

                                <div style={{ marginBottom: '14px' }}>
                                    <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: '800', color: '#475569', marginBottom: '4px' }}>
                                        CONFIRMATION MESSAGE
                                    </label>
                                    <textarea
                                        rows={2}
                                        value={instrForm.subtitle}
                                        onChange={(e) => setInstrForm({ ...instrForm, subtitle: e.target.value })}
                                        style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontFamily: 'inherit', fontSize: '0.82rem' }}
                                    />
                                    <div style={{ marginTop: '5px', fontSize: '0.7rem', color: '#64748b' }}>
                                        Dynamic placeholders: <code>{'{role}'}</code>, <code>{'{stall_note}'}</code>, <code>{'{stall}'}</code>, <code>{'{date}'}</code>, <code>{'{time_window}'}</code>, <code>{'{email}'}</code>
                                    </div>
                                </div>

                                {/* Role Tabs for Separate Retailer vs Supplier Next Steps */}
                                <div style={{ display: 'flex', gap: '6px', marginBottom: '12px', background: '#f1f5f9', padding: '4px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                                    {[
                                        { id: 'retailer', label: `Retailer Next Steps (${(instrForm.retailer_steps || []).length})` },
                                        { id: 'supplier', label: `Supplier Next Steps (${(instrForm.supplier_steps || []).length})` }
                                    ].map(t => (
                                        <button
                                            key={t.id}
                                            type="button"
                                            onClick={() => setInstrRoleTab(t.id)}
                                            style={{
                                                flex: 1,
                                                padding: '7px 10px',
                                                borderRadius: '6px',
                                                border: 'none',
                                                cursor: 'pointer',
                                                fontSize: '0.75rem',
                                                fontWeight: '800',
                                                background: instrRoleTab === t.id ? '#ffffff' : 'transparent',
                                                color: instrRoleTab === t.id ? '#0f172a' : '#64748b',
                                                boxShadow: instrRoleTab === t.id ? '0 1px 3px rgba(15, 23, 42, 0.1)' : 'none'
                                            }}
                                        >
                                            {t.label}
                                        </button>
                                    ))}
                                </div>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
                                    {(instrForm[activeStepsKey] || []).map((stepText, idx) => (
                                        <div key={idx} style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                            <span style={{
                                                width: '24px',
                                                height: '24px',
                                                borderRadius: '6px',
                                                background: '#e0f2fe',
                                                color: '#0369a1',
                                                fontWeight: '800',
                                                fontSize: '0.72rem',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                flexShrink: 0
                                            }}>
                                                {idx + 1}
                                            </span>
                                            <input
                                                type="text"
                                                value={stepText}
                                                onChange={(e) => handleStepChange(idx, e.target.value)}
                                                placeholder={`Step ${idx + 1} instruction...`}
                                                style={{ flex: 1, padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => handleMoveStep(idx, -1)}
                                                disabled={idx === 0}
                                                title="Move up"
                                                style={{ padding: '6px 7px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#fff', cursor: idx === 0 ? 'not-allowed' : 'pointer', fontSize: '0.72rem', opacity: idx === 0 ? 0.4 : 1 }}
                                            >
                                                ↑
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleMoveStep(idx, 1)}
                                                disabled={idx === (instrForm[activeStepsKey] || []).length - 1}
                                                title="Move down"
                                                style={{ padding: '6px 7px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#fff', cursor: idx === (instrForm[activeStepsKey] || []).length - 1 ? 'not-allowed' : 'pointer', fontSize: '0.72rem', opacity: idx === (instrForm[activeStepsKey] || []).length - 1 ? 0.4 : 1 }}
                                            >
                                                ↓
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveStep(idx)}
                                                title="Remove step"
                                                style={{ padding: '6px 8px', borderRadius: '5px', border: '1px solid #fca5a5', background: '#fef2f2', color: '#b91c1c', cursor: 'pointer', fontWeight: '800', fontSize: '0.72rem' }}
                                            >
                                                ✕
                                            </button>
                                        </div>
                                    ))}
                                </div>

                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                                    <button
                                        type="button"
                                        onClick={handleAddStep}
                                        style={{
                                            padding: '7px 12px',
                                            borderRadius: '6px',
                                            border: '1px dashed #0284c7',
                                            background: '#f0f9ff',
                                            color: '#0369a1',
                                            fontWeight: '800',
                                            fontSize: '0.75rem',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        + Add Step
                                    </button>

                                    <button
                                        type="submit"
                                        disabled={instrBusy}
                                        className="btn-primary"
                                        style={{ padding: '9px 20px', fontWeight: '800', fontSize: '0.8rem' }}
                                    >
                                        {instrBusy ? 'Saving...' : 'Save Next Steps'}
                                    </button>
                                </div>

                                {instrFeedback && (
                                    <div style={{ padding: '10px 12px', borderRadius: '6px', background: '#ecfdf5', border: '1px solid #86efac', color: '#166534', fontSize: '0.8rem', fontWeight: '700' }}>
                                        ✓ {instrFeedback}
                                    </div>
                                )}
                                {instrError && (
                                    <div style={{ padding: '10px 12px', borderRadius: '6px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '0.8rem', fontWeight: '700' }}>
                                        {instrError}
                                    </div>
                                )}
                            </form>
                        </Card>

                        {/* LIVE PREVIEW OF THE APPLICANT CONFIRMATION CARD */}
                        <div style={{
                            background: '#ffffff',
                            borderRadius: '14px',
                            border: '1px solid #e2e8f0',
                            borderTop: '4px solid #16a34a',
                            boxShadow: '0 10px 26px rgba(15, 23, 42, 0.06)',
                            padding: '24px 22px',
                            textAlign: 'center'
                        }}>
                            <div style={{ fontSize: '0.66rem', fontWeight: '800', color: '#0284c7', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '12px' }}>
                                Live Preview ({instrRoleTab === 'supplier' ? 'Supplier Applicant View' : 'Retailer Applicant View'})
                            </div>
                            <div style={{
                                width: '48px',
                                height: '48px',
                                borderRadius: '50%',
                                background: '#ecfdf5',
                                border: '1px solid #86efac',
                                color: '#16a34a',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                marginBottom: '12px'
                            }}>
                                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="20 6 9 17 4 12"></polyline>
                                </svg>
                            </div>
                            <h3 style={{ margin: '0 0 8px', color: '#0f172a', fontSize: '1.25rem', fontWeight: '800' }}>
                                {instrForm.title || 'Application Submitted'}
                            </h3>
                            <p style={{ margin: '0 0 18px', color: '#475569', fontSize: '0.82rem', lineHeight: 1.55 }}>
                                {formatInstructionPreview(instrForm.subtitle, {
                                    role: instrRoleTab.toUpperCase(),
                                    stall: 'F30',
                                    stallNote: instrRoleTab === 'retailer' ? ' (Preferred Stall: F30)' : '',
                                    date: slots[0]?.date || '2026-12-15',
                                    timeWindow: slots[0]?.time_window || '8:00 AM - 4:00 PM',
                                    email: 'applicant@example.com'
                                })}
                            </p>
                            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '14px 16px', borderRadius: '10px', textAlign: 'left' }}>
                                <div style={{ fontSize: '0.7rem', fontWeight: '800', color: '#0f172a', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: '8px' }}>
                                    NEXT STEPS
                                </div>
                                <ol style={{ margin: 0, paddingLeft: '18px', color: '#475569', fontSize: '0.8rem', lineHeight: '1.7' }}>
                                    {(instrForm[activeStepsKey] || []).filter(s => s.trim()).map((stepText, idx) => (
                                        <li key={idx}>
                                            {formatInstructionPreview(stepText, {
                                                role: instrRoleTab.toUpperCase(),
                                                stall: 'F30',
                                                stallNote: instrRoleTab === 'retailer' ? ' (Preferred Stall: F30)' : '',
                                                date: slots[0]?.date || '2026-12-15',
                                                timeWindow: slots[0]?.time_window || '8:00 AM - 4:00 PM',
                                                email: 'applicant@example.com'
                                            })}
                                        </li>
                                    ))}
                                </ol>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* =====================================================================
                ADMIN APPOINTMENT SCHEDULE MANAGER (CUSTOMIZE AVAILABLE DATES)
            ===================================================================== */}
            {activeSection === 'schedule' && (
                <div style={{ marginBottom: '26px' }}>
                    <Card
                        title="CUSTOMIZE AVAILABLE VERIFICATION APPOINTMENT DATES"
                        extra={
                            <button
                                type="button"
                                disabled={slotBusy}
                                onClick={handleOpenNextWeekdays}
                                style={{
                                    padding: '6px 12px',
                                    borderRadius: '6px',
                                    border: 'none',
                                    background: '#059669',
                                    color: '#ffffff',
                                    fontSize: '0.74rem',
                                    fontWeight: '800',
                                    cursor: slotBusy ? 'wait' : 'pointer'
                                }}
                            >
                                + Open Next 5 Weekdays
                            </button>
                        }
                    >
                        <p style={{ marginTop: 0, marginBottom: '16px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                            Only dates marked <strong>OPEN</strong> with remaining slots below can be chosen by Retailer &amp; Supplier applicants on the Registration page. Close holidays, weekends, or busy office days anytime.
                        </p>

                        <form
                            onSubmit={handleAddSlot}
                            style={{
                                display: 'grid',
                                gridTemplateColumns: isMobile ? '1fr' : '1.1fr 1.2fr 0.7fr 1.5fr auto',
                                gap: '10px',
                                alignItems: 'end',
                                padding: '14px',
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0',
                                borderRadius: '8px',
                                marginBottom: '16px'
                            }}
                        >
                            <div>
                                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: '800', color: '#475569', marginBottom: '4px' }}>
                                    DATE *
                                </label>
                                <input
                                    type="date"
                                    min={todayStr}
                                    value={slotForm.date}
                                    onChange={(e) => setSlotForm({ ...slotForm, date: e.target.value })}
                                    required
                                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: '800', color: '#475569', marginBottom: '4px' }}>
                                    OFFICE HOURS / TIME WINDOW
                                </label>
                                <select
                                    value={slotForm.time_window}
                                    onChange={(e) => setSlotForm({ ...slotForm, time_window: e.target.value })}
                                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                >
                                    <option value="8:00 AM - 4:00 PM">8:00 AM - 4:00 PM (Full Day)</option>
                                    <option value="8:00 AM - 12:00 PM">8:00 AM - 12:00 PM (Morning)</option>
                                    <option value="1:00 PM - 5:00 PM">1:00 PM - 5:00 PM (Afternoon)</option>
                                    <option value="9:00 AM - 3:00 PM">9:00 AM - 3:00 PM</option>
                                </select>
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: '800', color: '#475569', marginBottom: '4px' }}>
                                    MAX SLOTS
                                </label>
                                <input
                                    type="number"
                                    min="1"
                                    max="50"
                                    value={slotForm.max_slots}
                                    onChange={(e) => setSlotForm({ ...slotForm, max_slots: e.target.value })}
                                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: '800', color: '#475569', marginBottom: '4px' }}>
                                    OFFICE NOTE (OPTIONAL)
                                </label>
                                <input
                                    type="text"
                                    placeholder="e.g., Bring valid ID & PFDA permit"
                                    value={slotForm.notes}
                                    onChange={(e) => setSlotForm({ ...slotForm, notes: e.target.value })}
                                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={slotBusy}
                                className="btn-primary"
                                style={{ padding: '9px 16px', fontSize: '0.78rem', fontWeight: '800', whiteSpace: 'nowrap' }}
                            >
                                {slotBusy ? 'Saving...' : '+ Add Date'}
                            </button>
                        </form>

                        {slotFeedback && (
                            <div style={{ marginBottom: '12px', padding: '10px 12px', borderRadius: '6px', background: '#ecfdf5', border: '1px solid #86efac', color: '#166534', fontSize: '0.8rem', fontWeight: '700' }}>
                                ✓ {slotFeedback}
                            </div>
                        )}
                        {slotError && (
                            <div style={{ marginBottom: '12px', padding: '10px 12px', borderRadius: '6px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '0.8rem', fontWeight: '700' }}>
                                {slotError}
                            </div>
                        )}

                        {slots.length === 0 ? (
                            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)', background: '#f8fafc', borderRadius: '8px', border: '1px dashed #cbd5e1' }}>
                                No upcoming appointment dates configured yet. Click <strong>+ Open Next 5 Weekdays</strong> or add a date above.
                            </div>
                        ) : (
                            <div className="table-responsive" style={{ border: 'none' }}>
                                <table className="table" style={{ minWidth: isMobile ? '580px' : '100%' }}>
                                    <thead>
                                        <tr>
                                            <th>Verification Date</th>
                                            <th>Time Window</th>
                                            <th>Bookings / Max Slots</th>
                                            <th>Status</th>
                                            <th>Notes</th>
                                            <th>Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {slots.map((s) => {
                                            const isFull = s.is_open && s.remaining_slots <= 0;
                                            const badgeColor = !s.is_open ? '#64748b' : isFull ? '#b45309' : '#15803d';
                                            const badgeBg = !s.is_open ? '#f1f5f9' : isFull ? '#fffbeb' : '#ecfdf5';
                                            return (
                                                <tr key={s.id}>
                                                    <td style={{ fontWeight: '800', color: 'var(--primary-navy)' }}>
                                                        {s.day_label || s.date}
                                                    </td>
                                                    <td style={{ fontSize: '0.8rem', color: '#334155', fontWeight: '600' }}>
                                                        {s.time_window}
                                                    </td>
                                                    <td>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                            <span style={{ fontWeight: '800', fontSize: '0.82rem', color: isFull ? '#b45309' : '#0f172a' }}>
                                                                {s.booked_count} / {s.max_slots}
                                                            </span>
                                                            <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                                                                ({s.remaining_slots} left)
                                                            </span>
                                                            <div style={{ display: 'inline-flex', gap: '4px' }}>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleAdjustSlotCapacity(s, -1)}
                                                                    disabled={s.max_slots <= Math.max(1, s.booked_count)}
                                                                    title="Decrease max slots"
                                                                    style={{ width: '22px', height: '22px', borderRadius: '4px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: '800', fontSize: '0.75rem' }}
                                                                >
                                                                    -
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleAdjustSlotCapacity(s, 1)}
                                                                    title="Increase max slots"
                                                                    style={{ width: '22px', height: '22px', borderRadius: '4px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: '800', fontSize: '0.75rem' }}
                                                                >
                                                                    +
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <span style={{
                                                            padding: '3px 9px',
                                                            borderRadius: '10px',
                                                            fontSize: '0.68rem',
                                                            fontWeight: '800',
                                                            background: badgeBg,
                                                            color: badgeColor
                                                        }}>
                                                            {!s.is_open ? 'CLOSED' : isFull ? 'FULL' : 'OPEN'}
                                                        </span>
                                                    </td>
                                                    <td style={{ fontSize: '0.76rem', color: '#64748b' }}>
                                                        {s.notes || '—'}
                                                    </td>
                                                    <td>
                                                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleToggleSlot(s)}
                                                                style={{
                                                                    padding: '4px 10px',
                                                                    borderRadius: '4px',
                                                                    border: `1px solid ${s.is_open ? '#f59e0b' : '#16a34a'}`,
                                                                    background: s.is_open ? '#fffbeb' : '#ecfdf5',
                                                                    color: s.is_open ? '#b45309' : '#15803d',
                                                                    fontSize: '0.72rem',
                                                                    fontWeight: '800',
                                                                    cursor: 'pointer'
                                                                }}
                                                            >
                                                                {s.is_open ? 'Close Date' : 'Reopen'}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteSlot(s)}
                                                                style={{
                                                                    padding: '4px 9px',
                                                                    borderRadius: '4px',
                                                                    border: '1px solid #fca5a5',
                                                                    background: '#fef2f2',
                                                                    color: '#b91c1c',
                                                                    fontSize: '0.72rem',
                                                                    fontWeight: '700',
                                                                    cursor: 'pointer'
                                                                }}
                                                            >
                                                                Remove
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </Card>
                </div>
            )}

            {/* =====================================================================
                APPROVAL MODAL (RETAILER VACANT-ONLY STALL LOCK / SUPPLIER CONFIG)
            ===================================================================== */}
            {approvingApp && (
                <div
                    onClick={() => !submitting && setApprovingApp(null)}
                    style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', boxSizing: 'border-box', zIndex: 1200 }}
                >
                    <Card
                        style={{ width: '480px', maxWidth: '100%', borderTop: '4px solid var(--accent-cyan)', maxHeight: '90vh', overflowY: 'auto' }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div onClick={(e) => e.stopPropagation()}>
                            <h3 style={{ marginTop: 0, marginBottom: '6px', color: 'var(--primary-navy)' }}>
                                {approvingApp.requested_role === 'retailer' ? 'Assign Vacant Stall & Approve' : 'Configure Supplier & Approve'}
                            </h3>
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', marginTop: 0, marginBottom: '14px' }}>
                                Approving <strong>{approvingApp.full_name}</strong> ({approvingApp.business_name || approvingApp.requested_role}).
                            </p>

                            {modalError && (
                                <div style={{ padding: '10px 12px', borderRadius: '6px', background: '#fef2f2', border: '1px solid #fecaca', color: 'var(--danger-red)', fontSize: '0.78rem', fontWeight: '700', marginBottom: '12px' }}>
                                    {modalError}
                                </div>
                            )}

                            {approvingApp.requested_role === 'retailer' ? (
                                <div>
                                    {approvingApp.preferred_stall && (
                                        <div style={{ fontSize: '0.78rem', marginBottom: '10px', padding: '8px 10px', borderRadius: '6px', background: '#f0f9ff', border: '1px solid #bae6fd', color: '#0369a1', fontWeight: '700' }}>
                                            Applicant Requested Stall: <strong>{approvingApp.preferred_stall}</strong>
                                            {!vacantStalls.some(s => s.code === approvingApp.preferred_stall.toUpperCase()) && (
                                                <span style={{ color: '#dc2626', marginLeft: '6px' }}>(Already Occupied — choose another vacant stall)</span>
                                            )}
                                        </div>
                                    )}

                                    {vacantStalls.length === 0 ? (
                                        <div style={{ padding: '12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', fontSize: '0.82rem', fontWeight: '700', marginBottom: '16px' }}>
                                            All 30 market stalls (F01–F30) are currently occupied. Deactivate or free a stall before approving another retailer.
                                        </div>
                                    ) : (
                                        <>
                                            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '6px' }}>
                                                SELECT VACANT STALL ({vacantStalls.length} AVAILABLE — OCCUPIED STALLS LOCKED):
                                            </label>
                                            <select
                                                value={stallNumber}
                                                onChange={(e) => setStallNumber(e.target.value)}
                                                style={{ width: '100%', padding: '10px', marginBottom: '12px', border: '1px solid var(--border-industrial)', borderRadius: '6px', fontWeight: '700' }}
                                            >
                                                {(stallInfo.stalls || []).map((st) => (
                                                    <option key={st.code} value={st.code} disabled={st.occupied}>
                                                        {st.occupied
                                                            ? `${st.code} — Occupied (${st.business_name}) [Cannot Choose]`
                                                            : `${st.code} — Vacant (Available)`}
                                                    </option>
                                                ))}
                                            </select>

                                            {/* Visual Stall Picker for Quick 1-Tap Selection */}
                                            <div style={{
                                                display: 'grid',
                                                gridTemplateColumns: 'repeat(6, 1fr)',
                                                gap: '5px',
                                                marginBottom: '16px',
                                                padding: '10px',
                                                background: '#f8fafc',
                                                borderRadius: '8px',
                                                border: '1px solid #e2e8f0'
                                            }}>
                                                {(stallInfo.stalls || []).map((st) => {
                                                    const isSelected = !st.occupied && stallNumber === st.code;
                                                    return (
                                                        <button
                                                            key={st.code}
                                                            type="button"
                                                            disabled={st.occupied}
                                                            onClick={() => !st.occupied && setStallNumber(st.code)}
                                                            title={st.occupied ? `${st.code} — Occupied by ${st.business_name}` : `${st.code} — Vacant`}
                                                            style={{
                                                                padding: '6px 2px',
                                                                borderRadius: '5px',
                                                                fontSize: '0.68rem',
                                                                fontWeight: '800',
                                                                cursor: st.occupied ? 'not-allowed' : 'pointer',
                                                                border: isSelected ? '2px solid var(--primary-navy)' : st.occupied ? '1px solid #e2e8f0' : '1px solid #86efac',
                                                                background: isSelected ? 'var(--primary-navy)' : st.occupied ? '#e2e8f0' : '#ecfdf5',
                                                                color: isSelected ? '#fff' : st.occupied ? '#94a3b8' : '#15803d',
                                                                textDecoration: st.occupied ? 'line-through' : 'none',
                                                                opacity: st.occupied ? 0.6 : 1
                                                            }}
                                                        >
                                                            {st.code}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </>
                                    )}
                                </div>
                            ) : (
                                <div style={{ marginBottom: '16px' }}>
                                    <div style={{ marginBottom: '12px' }}>
                                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '5px' }}>
                                            SUPPLIER TRANSPORT TYPE:
                                        </label>
                                        <select
                                            value={supplierType}
                                            onChange={(e) => setSupplierType(e.target.value)}
                                            style={{ width: '100%', padding: '10px', border: '1px solid var(--border-industrial)', borderRadius: '6px' }}
                                        >
                                            <option value="vessel">Fishing Vessel / Boat</option>
                                            <option value="external">Land Delivery Truck / Reefer Van (External)</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '5px' }}>
                                            PRIMARY ORIGIN / FISHING GROUND:
                                        </label>
                                        <select
                                            value={fishingLocationId}
                                            onChange={(e) => setFishingLocationId(e.target.value)}
                                            style={{ width: '100%', padding: '10px', border: '1px solid var(--border-industrial)', borderRadius: '6px' }}
                                        >
                                            {locations.map(loc => (
                                                <option key={loc.id} value={loc.id}>{loc.location_name} ({loc.province})</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            )}

                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                                <button
                                    type="button"
                                    onClick={() => setApprovingApp(null)}
                                    disabled={submitting}
                                    style={{ padding: '9px 16px', background: 'transparent', border: '1px solid var(--border-industrial)', borderRadius: '6px', cursor: 'pointer', fontWeight: '700' }}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={submitApprove}
                                    disabled={submitting || (approvingApp.requested_role === 'retailer' && (vacantStalls.length === 0 || !stallNumber))}
                                    className="btn-primary"
                                    style={{ padding: '9px 18px', opacity: (submitting || (approvingApp.requested_role === 'retailer' && vacantStalls.length === 0)) ? 0.55 : 1 }}
                                >
                                    {submitting ? 'Approving...' : 'Confirm Approval'}
                                </button>
                            </div>
                        </div>
                    </Card>
                </div>
            )}

            {/* =====================================================================
                REJECTION REASON MODAL
            ===================================================================== */}
            {rejectingApp && (
                <div
                    onClick={() => !submitting && setRejectingApp(null)}
                    style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', boxSizing: 'border-box', zIndex: 1200 }}
                >
                    <Card style={{ width: '440px', maxWidth: '100%', borderTop: '4px solid var(--danger-red)' }}>
                        <div onClick={(e) => e.stopPropagation()}>
                            <h3 style={{ marginTop: 0, color: 'var(--danger-red)' }}>Reject Application</h3>
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', marginTop: 0 }}>
                                Provide an optional reason for rejecting <strong>{rejectingApp.full_name}</strong>&apos;s request (visible when they check their application status):
                            </p>
                            <textarea
                                rows={3}
                                placeholder="e.g., Incomplete port permit, missed appointment date, or no vacant stalls..."
                                value={rejectionReason}
                                onChange={(e) => setRejectionReason(e.target.value)}
                                style={{ width: '100%', marginBottom: '16px' }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                                <button
                                    type="button"
                                    onClick={() => setRejectingApp(null)}
                                    disabled={submitting}
                                    style={{ padding: '8px 16px', background: 'transparent', border: '1px solid var(--border-industrial)', borderRadius: '6px', cursor: 'pointer', fontWeight: '700' }}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={submitReject}
                                    disabled={submitting}
                                    style={{ padding: '8px 16px', background: 'var(--danger-red)', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: '800' }}
                                >
                                    {submitting ? 'Rejecting...' : 'Confirm Reject'}
                                </button>
                            </div>
                        </div>
                    </Card>
                </div>
            )}

            {/* =====================================================================
                APPROVED CREDENTIALS BANNER (WITH 1-TAP COPY)
            ===================================================================== */}
            {approvalData && (
                <Card style={{ marginBottom: '24px', border: '2px solid var(--success-green)', background: '#ecfdf5' }}>
                    <div style={{ padding: isMobile ? '6px' : '12px' }}>
                        <h3 style={{ color: 'var(--success-green)', marginTop: 0, display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1.05rem' }}>
                            <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                            APPLICATION APPROVED!
                        </h3>
                        <p style={{ color: 'var(--text-main)', marginBottom: '12px', fontSize: '0.84rem' }}>
                            Provide these temporary credentials to the user (also securely encrypted in <strong>User Accounts</strong> under your Admin Passcode):
                        </p>
                        <div style={{ background: 'white', padding: '14px', borderRadius: '8px', border: '1px solid #d1d5db', display: 'flex', flexWrap: 'wrap', gap: '14px 28px', alignItems: 'center' }}>
                            <div>
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: '800' }}>USERNAME:</span>
                                <div style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--primary-navy)' }}>{approvalData.username}</div>
                            </div>
                            <div>
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: '800' }}>TEMPORARY PASSWORD:</span>
                                <div style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--accent-cyan)', fontFamily: 'monospace' }}>{approvalData.temporary_password}</div>
                            </div>
                            {approvalData.stall_number && (
                                <div>
                                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: '800' }}>ASSIGNED STALL:</span>
                                    <div style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--success-green)' }}>{approvalData.stall_number}</div>
                                </div>
                            )}
                        </div>
                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '14px' }}>
                            <button
                                type="button"
                                onClick={handleCopyCredentials}
                                className="btn-primary"
                                style={{ padding: '8px 16px', fontSize: '0.76rem' }}
                            >
                                {copiedCreds ? 'Copied Credentials ✓' : 'Copy Credentials'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setApprovalData(null)}
                                style={{ padding: '8px 16px', background: 'transparent', border: '1px solid var(--text-muted)', borderRadius: '6px', cursor: 'pointer', fontSize: '0.76rem', fontWeight: '700' }}
                            >
                                Dismiss
                            </button>
                        </div>
                    </div>
                </Card>
            )}

            {/* =====================================================================
                PENDING APPLICATIONS
            ===================================================================== */}
            <Card title={`PENDING APPLICATIONS (${pendingApps.length})`} style={{ marginBottom: '24px' }}>
                {pendingApps.length === 0 ? (
                    <p style={{ margin: 0, color: 'var(--text-muted)' }}>No pending applications at this time.</p>
                ) : isMobile ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        {pendingApps.map(app => (
                            <div
                                key={app.id}
                                style={{
                                    padding: '12px',
                                    borderRadius: '10px',
                                    border: '1px solid var(--border-industrial)',
                                    background: newAppIds.includes(app.id) ? 'rgba(14, 165, 233, 0.06)' : '#ffffff'
                                }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '6px' }}>
                                    <div>
                                        <div style={{ fontWeight: '800', color: 'var(--primary-navy)', fontSize: '0.92rem' }}>
                                            {app.full_name}
                                            {newAppIds.includes(app.id) && (
                                                <span style={{ fontSize: '0.6rem', background: 'var(--accent-cyan)', color: '#fff', padding: '2px 5px', borderRadius: '4px', marginLeft: '6px' }}>NEW</span>
                                            )}
                                        </div>
                                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{app.business_name || 'N/A'} • {app.contact_number}</div>
                                    </div>
                                    <span style={{ padding: '3px 8px', borderRadius: '6px', fontSize: '0.68rem', fontWeight: '800', background: 'var(--secondary-blue)', flexShrink: 0 }}>
                                        {app.requested_role.toUpperCase()}
                                    </span>
                                </div>
                                <div style={{ fontSize: '0.76rem', color: 'var(--text-main)', marginBottom: '10px', display: 'flex', flexWrap: 'wrap', gap: '6px 14px' }}>
                                    <span>Appt: <strong style={{ color: 'var(--accent-cyan)' }}>{app.appointment_date}</strong></span>
                                    {app.preferred_stall && <span>Stall: <strong>{app.preferred_stall}</strong></span>}
                                </div>
                                <div style={{ display: 'flex', gap: '8px' }}>
                                    <button onClick={() => handleApproveClick(app)} className="btn-primary" style={{ flex: 1, padding: '8px 10px', fontSize: '0.74rem' }}>
                                        Approve
                                    </button>
                                    <button
                                        onClick={() => { setRejectingApp(app); setRejectionReason(''); }}
                                        style={{ flex: 1, padding: '8px 10px', fontSize: '0.74rem', background: 'transparent', color: 'var(--danger-red)', border: '1px solid var(--danger-red)', borderRadius: '6px', cursor: 'pointer', fontWeight: '800' }}
                                    >
                                        Reject
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="table-responsive">
                        <table className="table">
                            <thead style={{ background: '#1b4471', color: '#fff' }}>
                                <tr>
                                    <th>Name</th>
                                    <th>Contact</th>
                                    <th>Business/Boat</th>
                                    <th>Role / Stall</th>
                                    <th>Appointment</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {pendingApps.map(app => (
                                    <tr
                                        key={app.id}
                                        style={newAppIds.includes(app.id) ? { animation: 'pulseGlow 2s infinite', background: 'rgba(14, 165, 233, 0.08)' } : {}}
                                    >
                                        <td style={{ fontWeight: '600' }}>
                                            {app.full_name}
                                            {newAppIds.includes(app.id) && <span style={{ fontSize: '0.6rem', background: 'var(--accent-cyan)', color: '#fff', padding: '2px 5px', borderRadius: '4px', marginLeft: '5px' }}>NEW</span>}
                                        </td>
                                        <td>{app.contact_number}</td>
                                        <td>{app.business_name || 'N/A'}</td>
                                        <td>
                                            <span style={{ padding: '4px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: '800', background: 'var(--secondary-blue)' }}>
                                                {app.requested_role.toUpperCase()}
                                            </span>
                                            {app.preferred_stall && (
                                                <span style={{ marginLeft: '6px', padding: '3px 7px', borderRadius: '4px', fontSize: '0.7rem', fontWeight: '800', background: '#ecfdf5', color: '#15803d', border: '1px solid #86efac' }}>
                                                    {app.preferred_stall}
                                                </span>
                                            )}
                                        </td>
                                        <td style={{ color: 'var(--accent-cyan)', fontWeight: '600' }}>{app.appointment_date}</td>
                                        <td>
                                            <button onClick={() => handleApproveClick(app)} className="btn-primary" style={{ padding: '6px 12px', fontSize: '0.74rem', marginRight: '8px' }}>Approve</button>
                                            <button
                                                onClick={() => { setRejectingApp(app); setRejectionReason(''); }}
                                                style={{ padding: '6px 12px', fontSize: '0.74rem', background: 'transparent', color: 'var(--danger-red)', border: '1px solid var(--danger-red)', borderRadius: '4px', cursor: 'pointer', fontWeight: '700' }}
                                            >
                                                Reject
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            {/* =====================================================================
                PROCESSED APPLICATIONS
            ===================================================================== */}
            <Card title={`PROCESSED APPLICATIONS (${processedApps.length})`}>
                {processedApps.length === 0 ? (
                    <p style={{ margin: 0, color: 'var(--text-muted)' }}>No processed applications yet.</p>
                ) : isMobile ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {processedApps.slice(0, 15).map(app => (
                            <div key={app.id} style={{ padding: '11px', borderRadius: '8px', border: '1px solid var(--border-industrial)', background: '#fff' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                                    <span style={{ fontWeight: '700', color: 'var(--primary-navy)', fontSize: '0.88rem' }}>{app.full_name}</span>
                                    <span style={{
                                        padding: '3px 8px',
                                        borderRadius: '4px',
                                        fontSize: '0.68rem',
                                        fontWeight: '800',
                                        color: app.status === 'approved' ? 'var(--success-green)' : 'var(--danger-red)',
                                        background: app.status === 'approved' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)'
                                    }}>
                                        {app.status.toUpperCase()}
                                    </span>
                                </div>
                                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                    {app.requested_role.toUpperCase()}{app.preferred_stall ? ` • Stall ${app.preferred_stall}` : ''} • {new Date(app.created_at).toLocaleDateString()}
                                </div>
                                {app.rejection_reason && (
                                    <div style={{ fontSize: '0.74rem', color: 'var(--danger-red)', marginTop: '4px' }}>
                                        Reason: {app.rejection_reason}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="table-responsive">
                        <table className="table">
                            <thead style={{ background: '#1b4471', color: '#fff' }}>
                                <tr>
                                    <th style={{ width: '28%', textAlign: 'left' }}>Name</th>
                                    <th style={{ width: '22%', textAlign: 'left' }}>Role / Stall</th>
                                    <th style={{ width: '18%', textAlign: 'left' }}>Date Applied</th>
                                    <th style={{ width: '12%', textAlign: 'left' }}>Status</th>
                                    <th style={{ width: '20%', textAlign: 'left' }}>Notes</th>
                                </tr>
                            </thead>
                            <tbody>
                                {processedApps.slice(0, 15).map(app => (
                                    <tr key={app.id}>
                                        <td style={{ fontWeight: '600' }}>{app.full_name}</td>
                                        <td>
                                            <span style={{ padding: '4px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: '800', background: 'var(--secondary-blue)', color: 'var(--text-main)' }}>
                                                {app.requested_role.toUpperCase()}
                                            </span>
                                            {app.preferred_stall && (
                                                <span style={{ marginLeft: '6px', fontSize: '0.74rem', fontWeight: '700', color: 'var(--primary-navy)' }}>
                                                    {app.preferred_stall}
                                                </span>
                                            )}
                                        </td>
                                        <td style={{ color: 'var(--text-muted)' }}>{new Date(app.created_at).toLocaleDateString()}</td>
                                        <td>
                                            <span style={{
                                                padding: '4px 8px',
                                                borderRadius: '4px',
                                                fontSize: '0.72rem',
                                                fontWeight: '800',
                                                color: app.status === 'approved' ? 'var(--success-green)' : 'var(--danger-red)',
                                                background: app.status === 'approved' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)'
                                            }}>
                                                {app.status.toUpperCase()}
                                            </span>
                                        </td>
                                        <td style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                            {app.rejection_reason || '—'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>
        </div>
    );
};

export default Applications;
