import React from 'react';

const TruckIcon = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="1" y="3" width="15" height="13" rx="2" />
        <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
        <circle cx="5.5" cy="18.5" r="2.5" />
        <circle cx="18.5" cy="18.5" r="2.5" />
    </svg>
);

const VesselIcon = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 .6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
        <path d="M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.9.94 5.34 2.81 7.76" />
        <path d="M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6" />
        <path d="M12 10v4" />
        <path d="M12 2v3" />
    </svg>
);

const LiveSupplierTrackerBanner = ({ sessions = [], onTrack, onDismiss, isMobile }) => {
    if (!sessions || sessions.length === 0) return null;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
            {sessions.map((unit) => {
                const isTruck = unit.supplier_type === 'external';
                const pct = Math.max(5, Math.min(100, Number(unit.progress_pct ?? 12)));
                const isArrived = pct >= 99.5 || unit.status === 'docked';
                const distKm = unit.distance_km !== undefined ? Number(unit.distance_km).toFixed(2) : '—';
                const etaMins = unit.eta_mins !== undefined ? Number(unit.eta_mins) : null;
                const etaText = isArrived
                    ? 'Arrived'
                    : etaMins !== null
                        ? (etaMins >= 60 ? `${Math.floor(etaMins / 60)}h ${etaMins % 60}m` : `~${etaMins} min`)
                        : 'Calculating';

                return (
                    <div
                        key={unit.id}
                        className="fl-live-banner-enter"
                        style={{
                            width: '100%',
                            borderRadius: '12px',
                            background: '#ffffff',
                            border: '1px solid #e4e4e7',
                            padding: isMobile ? '14px' : '16px 20px',
                            color: '#18181b',
                            boxSizing: 'border-box'
                        }}
                    >
                        {/* Top Row: Minimal Supplier Identity & Actions */}
                        <div style={{
                            display: 'flex',
                            flexDirection: isMobile ? 'column' : 'row',
                            justifyContent: 'space-between',
                            alignItems: isMobile ? 'flex-start' : 'center',
                            gap: isMobile ? '10px' : '14px',
                            marginBottom: '12px'
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, width: isMobile ? '100%' : 'auto' }}>
                                <div style={{
                                    width: '38px',
                                    height: '38px',
                                    borderRadius: '9px',
                                    background: '#f4f4f5',
                                    border: '1px solid #e4e4e7',
                                    color: '#18181b',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0
                                }}>
                                    {isTruck ? <TruckIcon /> : <VesselIcon />}
                                </div>

                                <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                        <span style={{
                                            fontSize: isMobile ? '0.92rem' : '0.98rem',
                                            fontWeight: '700',
                                            color: '#18181b',
                                            letterSpacing: '-0.015em',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap'
                                        }}>
                                            {unit.name}
                                        </span>

                                        <span style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '5px',
                                            padding: '2px 8px',
                                            borderRadius: '999px',
                                            fontSize: '0.66rem',
                                            fontWeight: '600',
                                            background: isArrived ? '#ecfdf5' : '#f4f4f5',
                                            color: isArrived ? '#15803d' : '#18181b',
                                            border: `1px solid ${isArrived ? '#bbf7d0' : '#e4e4e7'}`
                                        }}>
                                            <span
                                                className={isArrived ? '' : 'fl-live-beacon'}
                                                style={{
                                                    width: '6px',
                                                    height: '6px',
                                                    borderRadius: '50%',
                                                    background: isArrived ? '#16a34a' : '#18181b',
                                                    display: 'inline-block'
                                                }}
                                            />
                                            {isArrived ? 'Arrived' : 'Live GPS'}
                                        </span>
                                    </div>

                                    <div style={{
                                        fontSize: '0.76rem',
                                        color: '#71717a',
                                        display: 'flex',
                                        flexWrap: 'wrap',
                                        gap: '4px 8px',
                                        marginTop: '2px'
                                    }}>
                                        <span>{unit.supplier || 'Registered Supplier'}</span>
                                        <span>·</span>
                                        <span>{isTruck ? 'Truck' : 'Vessel'}</span>
                                        <span>·</span>
                                        <span>From {unit.origin || 'Quezon Waters'}</span>
                                        {unit.contact_number && (
                                            <>
                                                <span>·</span>
                                                <span>{unit.contact_number}</span>
                                            </>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                width: isMobile ? '100%' : 'auto',
                                flexShrink: 0
                            }}>
                                <button
                                    type="button"
                                    onClick={() => onTrack && onTrack(unit)}
                                    style={{
                                        flex: isMobile ? 1 : '0 0 auto',
                                        padding: '7px 13px',
                                        borderRadius: '8px',
                                        border: '1px solid #18181b',
                                        background: '#18181b',
                                        color: '#ffffff',
                                        fontSize: '0.75rem',
                                        fontWeight: '600',
                                        cursor: 'pointer',
                                        whiteSpace: 'nowrap'
                                    }}
                                >
                                    Track on Map →
                                </button>
                                {onDismiss && (
                                    <button
                                        type="button"
                                        onClick={() => onDismiss(unit.id)}
                                        aria-label="Hide live tracker"
                                        title="Hide"
                                        style={{
                                            width: '32px',
                                            height: '32px',
                                            borderRadius: '8px',
                                            border: '1px solid #e4e4e7',
                                            background: '#ffffff',
                                            color: '#71717a',
                                            fontWeight: '600',
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            flexShrink: 0
                                        }}
                                    >
                                        ✕
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Minimal Progress Bar */}
                        <div>
                            <div style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                fontSize: '0.74rem',
                                marginBottom: '6px',
                                gap: '8px'
                            }}>
                                <span style={{ color: '#52525b', fontWeight: '500' }}>
                                    {isArrived
                                        ? 'Arrived at PFDA Lucena Fish Port'
                                        : `${distKm} km remaining · ETA ${etaText}`}
                                </span>
                                <span style={{
                                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                                    fontSize: '0.78rem',
                                    fontWeight: '700',
                                    color: isArrived ? '#15803d' : '#18181b'
                                }}>
                                    {Math.round(pct)}%
                                </span>
                            </div>

                            {/* Clean Recessed Minimalist Track */}
                            <div style={{
                                width: '100%',
                                height: '10px',
                                borderRadius: '999px',
                                background: '#f4f4f5',
                                overflow: 'hidden',
                                position: 'relative'
                            }}>
                                <div
                                    className={isArrived ? '' : 'fl-live-bar-stripes'}
                                    style={{
                                        width: `${pct}%`,
                                        height: '100%',
                                        borderRadius: '999px',
                                        background: isArrived ? '#16a34a' : '#18181b',
                                        transition: 'width 0.8s cubic-bezier(0.22, 1, 0.36, 1)',
                                        position: 'relative',
                                        overflow: 'hidden'
                                    }}
                                >
                                    {!isArrived && <div className="fl-live-bar-sheen" />}
                                </div>
                            </div>

                            {/* Clean Endpoint Labels */}
                            <div style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                marginTop: '6px',
                                fontSize: '0.7rem',
                                color: '#71717a'
                            }}>
                                <span>{unit.origin || 'Start'}</span>
                                <span>PFDA Lucena Fish Port</span>
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    );
};

export default LiveSupplierTrackerBanner;
