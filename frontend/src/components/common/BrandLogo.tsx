import React from 'react';

export const BrandLogo: React.FC = () => (
  <div className="flex items-center select-none" aria-label="ONG / ReachInbox">
    <svg width="56" height="22" viewBox="0 0 68 26" fill="none" xmlns="http://www.w3.org/2000/svg">
      {/* Stylized segmented/pixelated wordmark matching Figma */}
      <path
        d="M3 4H17V8H7V18H17V22H3V4ZM17 8H21V18H17V8Z"
        fill="#111827"
      />
      <path
        d="M26 4H30V10H34V14H38V4H42V22H38V16H34V12H30V22H26V4Z"
        fill="#111827"
      />
      <path
        d="M47 4H63V8H51V18H59V14H55V11H63V22H47V4Z"
        fill="#111827"
      />
    </svg>
  </div>
);
