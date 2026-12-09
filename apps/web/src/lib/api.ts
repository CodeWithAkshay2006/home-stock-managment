import { GrocyStudioClient } from '@home-stock/shared';

const envUrl = import.meta.env.VITE_API_URL?.trim() || '';
const savedUrl =
  typeof window !== 'undefined' ? window.localStorage.getItem('grocy_studio_api_url') || '' : '';

export const api = new GrocyStudioClient({
  baseUrl: savedUrl || envUrl,
});
