const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' });
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' });

export const chatTime = value => time.format(new Date(value));
export const chatDate = value => date.format(new Date(value));
export const chatInitials = name => name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('');
export const chatError = (error, fallback) => error.response?.data?.message || fallback;
export const refreshNotifications = () => window.dispatchEvent(new CustomEvent('notifications:changed'));
