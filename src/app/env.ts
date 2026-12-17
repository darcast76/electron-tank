/** Client ID OAuth di Google (pubblico per natura, research R5). */
export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';

export const isGoogleConfigured = (): boolean => GOOGLE_CLIENT_ID.trim().length > 0;
