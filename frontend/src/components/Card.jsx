import React from 'react';

const Card = ({ title, extra, children, style, contentStyle, interactive, className = '' }) => {
  return (
    <div
      className={`fl-card ${interactive ? 'interactive-card' : ''} ${className}`.trim()}
      style={{
        background: 'var(--bg-card)',
        borderRadius: 'var(--radius-sm)',
        boxShadow: 'var(--shadow-command)',
        border: '1px solid var(--border-industrial)',
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
        ...style
      }}
    >
      {/* Decorative Corner Element */}
      <div style={{
        position: 'absolute',
        top: 0,
        right: 0,
        width: '12px',
        height: '12px',
        borderRight: '2px solid var(--accent-cyan)',
        borderTop: '2px solid var(--accent-cyan)',
        opacity: 0.4,
        pointerEvents: 'none'
      }}></div>

      {(title || extra) && (
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '8px',
          marginBottom: '14px',
          flexShrink: 0,
          minWidth: 0
        }}>
          {title && (
            <h3 style={{
              margin: 0,
              fontSize: '0.78rem',
              fontWeight: '700',
              color: 'var(--text-accent)',
              textTransform: 'uppercase',
              letterSpacing: '1.2px',
              borderLeft: '3px solid var(--accent-cyan)',
              paddingLeft: '10px',
              minWidth: 0,
              flex: '1 1 auto'
            }}>
              {title}
            </h3>
          )}
          {extra && <div style={{ flexShrink: 0, maxWidth: '100%' }}>{extra}</div>}
        </div>
      )}
      <div style={{ width: '100%', minWidth: 0, flex: 1, minHeight: 0, ...contentStyle }}>
        {children}
      </div>
    </div>
  );
};

export default Card;
