import React from 'react';

/**
 * Card component used across the application for consistent card layout.
 * Composed of CardHeader, CardTitle, and CardContent sub-components.
 *
 * Usage:
 * <Card>
 *   <CardHeader>
 *     <CardTitle>Card Title</CardTitle>
 *   </CardHeader>
 *   <CardContent>
 *     Card content
 *   </CardContent>
 * </Card>
 */

/* Named exports that the pages expect - all of these */
export const CardHeader = ({ children }) => (
  <div className="card-header">{children}</div>
);

export const CardTitle = ({ children }) => (
  <h3 className="card-title">{children}</h3>
);

export const CardContent = ({ children }) => (
  <div className="card-content">{children}</div>
);

export const Card = ({ children }) => {
  return <div className="card">{children}</div>;
};