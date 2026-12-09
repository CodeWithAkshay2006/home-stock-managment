import { GrocyStudioClient } from '@home-stock/shared';

const savedUrl = typeof window !== 'undefined' ? window.localStorage.getItem('grocy_studio_api_url') || '' : '';

export const api = new GrocyStudioClient({
  baseUrl: savedUrl,
});
