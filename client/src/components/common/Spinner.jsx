import React from 'react';

/**
 * Spinner component used for loading states.
 * Accepts a size prop to control the spinner dimensions.
 *
 * Usage:
 * <Spinner size="md" /> - medium
 * <Spinner size="sm" /> - small
 * <Spinner /> - default size
 */
const sizes = {
  sm: { width: '1rem', height: '1rem' },
  md: { width: '2rem', height: '2rem' },
  lg: { width: '3rem', height: '3rem' },
};

/* Named export for Spinner */
export const Spinner = ({ size = 'md' }) => {
  const spinnerSize = sizes[size] || sizes.md;
  return (
    <div
      className="spinner"
      style={{
        width: spinnerSize.width,
        height: spinnerSize.height,
        border: '2px solid #e2e8f0',
        borderTopColor: '#3b82f6',
        borderRadius: '50%',
        animation: 'spin 1s linear infinite',
        margin: 'auto',
      }}
    />
  );
};