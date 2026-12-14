import React from 'react';
import type { AutoLayoutMode } from '../utils/autoLayout';

export const LayoutStyleMiniIcon: React.FC<{ mode: AutoLayoutMode }> = ({ mode }) => {
  if (mode === 'grid') {
    return (
      <svg viewBox="0 0 64 42" className="layout-mini-svg" aria-hidden="true">
        <rect x="4" y="4" width="17" height="15" rx="2" fill="currentColor" opacity="0.82" />
        <rect x="23.5" y="4" width="17" height="15" rx="2" fill="currentColor" opacity="0.6" />
        <rect x="43" y="4" width="17" height="15" rx="2" fill="currentColor" opacity="0.72" />
        <rect x="4" y="22" width="17" height="16" rx="2" fill="currentColor" opacity="0.62" />
        <rect x="23.5" y="22" width="17" height="16" rx="2" fill="currentColor" opacity="0.82" />
        <rect x="43" y="22" width="17" height="16" rx="2" fill="currentColor" opacity="0.54" />
      </svg>
    );
  }
  if (mode === 'scrapbook') {
    return (
      <svg viewBox="0 0 64 42" className="layout-mini-svg" aria-hidden="true">
        <g transform="rotate(-5 14 14)">
          <rect x="5" y="5" width="18" height="15" rx="2" fill="currentColor" opacity="0.78" />
          <rect x="10" y="3" width="8" height="3" rx="1" fill="#C9A277" />
        </g>
        <g transform="rotate(4 33 15)">
          <rect x="24" y="6" width="18" height="14" rx="2" fill="currentColor" opacity="0.58" />
        </g>
        <g transform="rotate(-3 51 14)">
          <rect x="42" y="5" width="17" height="15" rx="2" fill="currentColor" opacity="0.74" />
          <rect x="47" y="3" width="7" height="3" rx="1" fill="#C9A277" />
        </g>
        <g transform="rotate(3 20 31)">
          <rect x="10" y="22" width="19" height="15" rx="2" fill="currentColor" opacity="0.66" />
        </g>
        <g transform="rotate(-4 45 31)">
          <rect x="35" y="22" width="19" height="15" rx="2" fill="currentColor" opacity="0.85" />
        </g>
      </svg>
    );
  }
  if (mode === 'polaroid') {
    return (
      <svg viewBox="0 0 64 42" className="layout-mini-svg" aria-hidden="true">
        <g transform="rotate(-4 16 21)">
          <rect x="5" y="5" width="18" height="24" rx="1.5" fill="#FFFFFF" stroke="currentColor" strokeWidth="1" opacity="0.95" />
          <rect x="7" y="7" width="14" height="14" rx="1" fill="currentColor" opacity="0.72" />
        </g>
        <g transform="rotate(3 33 22)">
          <rect x="23" y="8" width="18" height="24" rx="1.5" fill="#FFFFFF" stroke="currentColor" strokeWidth="1" opacity="0.95" />
          <rect x="25" y="10" width="14" height="14" rx="1" fill="currentColor" opacity="0.84" />
        </g>
        <g transform="rotate(-3 50 20)">
          <rect x="41" y="5" width="18" height="24" rx="1.5" fill="#FFFFFF" stroke="currentColor" strokeWidth="1" opacity="0.95" />
          <rect x="43" y="7" width="14" height="14" rx="1" fill="currentColor" opacity="0.62" />
        </g>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 42" className="layout-mini-svg" aria-hidden="true">
      <rect x="5" y="5" width="15" height="13" rx="2" fill="currentColor" opacity="0.56" />
      <rect x="5" y="22" width="15" height="15" rx="2" fill="currentColor" opacity="0.68" />
      <g transform="rotate(-2 32 21)">
        <rect x="22" y="4" width="20" height="33" rx="2.5" fill="currentColor" opacity="0.9" />
      </g>
      <rect x="45" y="6" width="14" height="16" rx="2" fill="currentColor" opacity="0.62" />
      <rect x="45" y="25" width="14" height="12" rx="2" fill="currentColor" opacity="0.74" />
    </svg>
  );
};
