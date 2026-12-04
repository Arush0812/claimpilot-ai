export const accountUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
export const accountKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
export const accountsEnabled = Boolean(accountUrl && accountKey);
