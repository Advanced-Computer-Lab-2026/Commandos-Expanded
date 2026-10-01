/* Human-readable message from a failed API call, preferring the server's own message. */
export const errorMessage = (err, fallback = 'Something went wrong') => err.response?.data?.message || fallback;
