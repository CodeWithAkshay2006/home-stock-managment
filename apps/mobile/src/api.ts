import { Platform } from 'react-native';
import { GrocyStudioClient } from '@home-stock/shared';

const defaultBaseUrl =
  Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://127.0.0.1:8000';

export const mobileApi = new GrocyStudioClient({
  baseUrl: defaultBaseUrl,
});
