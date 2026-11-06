/**
 * Base of the API as the browser sees it (already includes /api/v1). Without an explicit
 * value the app calls the API on its own address, so one image works on any domain.
 */
export const API_BASE = process.env.NEXT_PUBLIC_API_URL || '/api/v1';
