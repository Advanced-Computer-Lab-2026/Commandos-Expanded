/* Shared inline styles for the advisor management modals and dialogs. */
export const overlay = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0, 0, 0, 0.45)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1000,
  padding: 16,
};

export const card = {
  background: 'var(--bg)',
  color: 'var(--text)',
  border: '1px solid var(--border)',
  borderRadius: 10,
  boxShadow: 'var(--shadow)',
  padding: 24,
  width: '100%',
  maxWidth: 460,
  textAlign: 'left',
};

export const title = { margin: '0 0 12px', color: 'var(--text-h)', fontSize: 20 };
export const input = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '8px 10px',
  border: '1px solid var(--border)',
  borderRadius: 6,
  background: 'var(--bg)',
  color: 'var(--text-h)',
  font: 'inherit',
};
export const actions = { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24, paddingTop:18, borderTop:'1px solid #e8edf4' };
export const button = {
  minHeight: 40,
  padding: '8px 16px',
  border: '1px solid var(--forest)',
  borderRadius: 8,
  background: 'var(--paper)',
  color: 'var(--forest-dark)',
  cursor: 'pointer',
  font: 'inherit',
  fontWeight: 700,
};
export const primaryButton = { ...button, background: 'var(--forest-dark)', borderColor: 'var(--forest-dark)', color: '#fff' };
export const dangerButton = { ...button, background: '#a83a2b', borderColor: '#a83a2b', color: '#fff' };
export const errorText = { color: '#c0392b', margin: '8px 0 0', fontSize: 14 };
export const hintText = { margin: '8px 0 0', fontSize: 14 };
