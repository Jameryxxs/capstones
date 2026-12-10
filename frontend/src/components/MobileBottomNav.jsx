import React from 'react';
import { NavLink } from 'react-router-dom';

const MobileBottomNav = ({ onOpenMenu }) => {
    const items = [
        {
            to: '/dashboard',
            label: 'Home',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" />
                    <rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" />
                </svg>
            )
        },
        {
            to: '/monitoring',
            label: 'Live Map',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="10" r="3" />
                    <path d="M12 21.7C17.3 17 20 13 20 10a8 8 0 1 0-16 0c0 3 2.7 7 8 11.7z" />
                </svg>
            )
        },
        {
            to: '/prices',
            label: 'Prices',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="12" y1="1" x2="12" y2="23" />
                    <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                </svg>
            )
        },
        {
            to: '/market-map',
            label: 'Stalls',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
                    <line x1="8" y1="2" x2="8" y2="18" /><line x1="16" y1="6" x2="16" y2="22" />
                </svg>
            )
        }
    ];

    return (
        <nav
            aria-label="Mobile Navigation"
            style={{
                position: 'fixed',
                bottom: 0,
                left: 0,
                right: 0,
                zIndex: 980,
                background: 'rgba(255, 255, 255, 0.96)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
                borderTop: '1px solid var(--border-industrial)',
                boxShadow: '0 -4px 16px rgba(15, 23, 42, 0.08)',
                display: 'grid',
                gridTemplateColumns: 'repeat(5, 1fr)',
                paddingBottom: 'env(safe-area-inset-bottom)',
                height: 'calc(60px + env(safe-area-inset-bottom))'
            }}
        >
            {items.map((item) => (
                <NavLink
                    key={item.to}
                    to={item.to}
                    style={({ isActive }) => ({
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '3px',
                        textDecoration: 'none',
                        color: isActive ? 'var(--accent-cyan)' : 'var(--text-muted)',
                        fontSize: '0.64rem',
                        fontWeight: isActive ? '800' : '600',
                        borderTop: isActive ? '2.5px solid var(--accent-cyan)' : '2.5px solid transparent',
                        paddingTop: '4px'
                    })}
                >
                    {item.icon}
                    <span>{item.label}</span>
                </NavLink>
            ))}

            <button
                type="button"
                onClick={onOpenMenu}
                style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '3px',
                    background: 'transparent',
                    border: 'none',
                    borderTop: '2.5px solid transparent',
                    paddingTop: '4px',
                    color: 'var(--text-muted)',
                    fontSize: '0.64rem',
                    fontWeight: '700',
                    cursor: 'pointer'
                }}
            >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="3" y1="12" x2="21" y2="12" />
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
                <span>Menu</span>
            </button>
        </nav>
    );
};

export default MobileBottomNav;
