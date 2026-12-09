import type {
  Battery,
  Chore,
  CurrentBatteryResponse,
  CurrentChoreResponse,
  CurrentStockResponse,
  CurrentVolatilStockResponse,
  Equipment,
  Location,
  MealPlanEntry,
  Product,
  ProductBarcode,
  ProductDetailsResponse,
  ProductGroup,
  QuantityUnit,
  ReaSystemMap,
  ReaVoiceAnalysis,
  Recipe,
  RecipeFulfillmentResponse,
  ShoppingList,
  ShoppingListItem,
  ShoppingLocation,
  StockLogEntry,
  Task,
  TaskCategory,
  WhisperStatus,
} from './types';

export interface ClientOptions {
  baseUrl?: string;
  apiKey?: string;
}

export class GrocyStudioClient {
  private baseUrl: string;
  private apiKey?: string;

  constructor(options: ClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '');
    this.apiKey = options.apiKey;
  }

  setBaseUrl(url: string) {
    this.baseUrl = url.replace(/\/+$/, '');
  }

  getBaseUrl() {
    return this.baseUrl;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      ...(init.headers as Record<string, string> | undefined),
    };
    if (!(init.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (this.apiKey) {
      headers['GROCY-API-KEY'] = this.apiKey;
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });

    if (!res.ok) {
      let detail = `${res.status} ${res.statusText}`;
      try {
        const err = await res.json();
        detail = err.error_message || err.detail || detail;
      } catch {
        // ignore JSON parse failure on error body
      }
      throw new Error(detail);
    }

    if (res.status === 204) {
      return undefined as T;
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json') && !contentType.includes('text/plain')) {
      throw new Error(
        `Expected JSON from backend (${this.baseUrl || 'relative /api'}), got '${contentType}'. Configure your Render Backend URL.`
      );
    }
    return res.json() as Promise<T>;
  }

  // System
  getSystemInfo() {
    return this.request<Record<string, unknown>>('/api/system/info');
  }

  getReaSystemMap() {
    return this.request<ReaSystemMap>('/api/rea/system-map');
  }

  // Stock
  getStock() {
    return this.request<CurrentStockResponse[]>('/api/stock');
  }

  getVolatileStock(dueSoonDays = 5) {
    return this.request<CurrentVolatilStockResponse>(
      `/api/stock/volatile?due_soon_days=${dueSoonDays}`
    );
  }

  getProductDetails(productId: number) {
    return this.request<ProductDetailsResponse>(`/api/stock/products/${productId}`);
  }

  addProductStock(
    productId: number,
    body: {
      amount: number;
      best_before_date?: string | null;
      price?: number | null;
      location_id?: number | null;
      shopping_location_id?: number | null;
      note?: string | null;
    }
  ) {
    return this.request<{ transaction_id: string; stock_log: StockLogEntry }>(
      `/api/stock/products/${productId}/add`,
      { method: 'POST', body: JSON.stringify(body) }
    );
  }

  consumeProductStock(
    productId: number,
    body: {
      amount: number;
      spoiled?: boolean;
      location_id?: number | null;
      note?: string | null;
    }
  ) {
    return this.request<{ transaction_id: string; stock_log: StockLogEntry }>(
      `/api/stock/products/${productId}/consume`,
      { method: 'POST', body: JSON.stringify(body) }
    );
  }

  openProductStock(productId: number, body: { amount: number; note?: string | null }) {
    return this.request<{ transaction_id: string }>(
      `/api/stock/products/${productId}/open`,
      { method: 'POST', body: JSON.stringify(body) }
    );
  }

  transferProductStock(
    productId: number,
    body: { amount: number; location_id_from: number; location_id_to: number; note?: string | null }
  ) {
    return this.request<{ transaction_id: string }>(
      `/api/stock/products/${productId}/transfer`,
      { method: 'POST', body: JSON.stringify(body) }
    );
  }

  inventoryProductStock(
    productId: number,
    body: { new_amount: number; best_before_date?: string | null; location_id?: number | null; note?: string | null }
  ) {
    return this.request<{ transaction_id: string }>(
      `/api/stock/products/${productId}/inventory`,
      { method: 'POST', body: JSON.stringify(body) }
    );
  }

  lookupByBarcode(barcode: string) {
    return this.request<ProductDetailsResponse>(
      `/api/stock/products/by-barcode/${encodeURIComponent(barcode)}`
    );
  }

  undoStockTransaction(transactionId: string) {
    return this.request<{ undone: boolean; transaction_id: string }>(
      `/api/stock/transactions/${encodeURIComponent(transactionId)}/undo`,
      { method: 'POST' }
    );
  }

  // Generic Objects
  listEntity<T>(entity: string): Promise<T[]> {
    return this.request<T[]>(`/api/objects/${entity}`);
  }

  createEntity<T>(entity: string, body: Record<string, unknown>): Promise<T> {
    return this.request<T>(`/api/objects/${entity}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  updateEntity<T>(entity: string, id: number, body: Record<string, unknown>): Promise<T> {
    return this.request<T>(`/api/objects/${entity}/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  }

  deleteEntity(entity: string, id: number): Promise<void> {
    return this.request<void>(`/api/objects/${entity}/${id}`, { method: 'DELETE' });
  }

  // Master data convenience
  getLocations() {
    return this.listEntity<Location>('locations');
  }
  getShoppingLocations() {
    return this.listEntity<ShoppingLocation>('shopping_locations');
  }
  getQuantityUnits() {
    return this.listEntity<QuantityUnit>('quantity_units');
  }
  getProductGroups() {
    return this.listEntity<ProductGroup>('product_groups');
  }
  getProducts() {
    return this.listEntity<Product>('products');
  }
  getBarcodes() {
    return this.listEntity<ProductBarcode>('product_barcodes');
  }
  getStockJournal() {
    return this.listEntity<StockLogEntry>('stock_log');
  }
  getEquipment() {
    return this.listEntity<Equipment>('equipment');
  }
  getMealPlan() {
    return this.listEntity<MealPlanEntry>('meal_plan');
  }

  // Shopping List
  getShoppingLists() {
    return this.listEntity<ShoppingList>('shopping_lists');
  }
  getShoppingListItems() {
    return this.listEntity<ShoppingListItem>('shopping_list');
  }
  addMissingToShoppingList(listId = 1) {
    return this.request<{ added: number }>('/api/stock/shoppinglist/add-missing-products', {
      method: 'POST',
      body: JSON.stringify({ list_id: listId }),
    });
  }
  addOverdueToShoppingList(listId = 1) {
    return this.request<{ added: number }>('/api/stock/shoppinglist/add-overdue-products', {
      method: 'POST',
      body: JSON.stringify({ list_id: listId }),
    });
  }
  addExpiredToShoppingList(listId = 1) {
    return this.request<{ added: number }>('/api/stock/shoppinglist/add-expired-products', {
      method: 'POST',
      body: JSON.stringify({ list_id: listId }),
    });
  }
  clearShoppingList(listId = 1) {
    return this.request<{ cleared: boolean }>('/api/stock/shoppinglist/clear', {
      method: 'POST',
      body: JSON.stringify({ list_id: listId }),
    });
  }
  purchaseShoppingListItem(itemId: number) {
    return this.request<{ purchased: boolean; transaction_id?: string }>(
      `/api/stock/shoppinglist/items/${itemId}/purchase`,
      { method: 'POST' }
    );
  }

  // Recipes
  getRecipes() {
    return this.listEntity<Recipe>('recipes');
  }
  getRecipesFulfillment() {
    return this.request<RecipeFulfillmentResponse[]>('/api/recipes/fulfillment');
  }
  consumeRecipe(recipeId: number) {
    return this.request<{ consumed: boolean; transactions: string[] }>(
      `/api/recipes/${recipeId}/consume`,
      { method: 'POST' }
    );
  }
  addMissingRecipeProducts(recipeId: number) {
    return this.request<{ added: number }>(
      `/api/recipes/${recipeId}/add-not-fulfilled-products-to-shoppinglist`,
      { method: 'POST' }
    );
  }

  // Chores
  getChores() {
    return this.request<CurrentChoreResponse[]>('/api/chores');
  }
  createChore(body: Partial<Chore>) {
    return this.createEntity<Chore>('chores', body);
  }
  executeChore(choreId: number, note?: string) {
    return this.request<{ execution_id: number }>(`/api/chores/${choreId}/execute`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
  }

  // Batteries
  getBatteries() {
    return this.request<CurrentBatteryResponse[]>('/api/batteries');
  }
  createBattery(body: Partial<Battery>) {
    return this.createEntity<Battery>('batteries', body);
  }
  chargeBattery(batteryId: number) {
    return this.request<{ charge_cycle_id: number }>(`/api/batteries/${batteryId}/charge`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  // Tasks
  getTasks() {
    return this.request<Task[]>('/api/tasks');
  }
  getTaskCategories() {
    return this.listEntity<TaskCategory>('task_categories');
  }
  completeTask(taskId: number) {
    return this.request<{ completed: boolean }>(`/api/tasks/${taskId}/complete`, {
      method: 'POST',
    });
  }
  undoTask(taskId: number) {
    return this.request<{ undone: boolean }>(`/api/tasks/${taskId}/undo`, {
      method: 'POST',
    });
  }

  // Whisper + REA Voice Pipeline
  getWhisperStatus() {
    return this.request<WhisperStatus>('/api/voice/status');
  }

  transcribeAudio(
    audioBlob: Blob | { uri: string; name: string; type: string },
    model = 'base',
    language = 'auto'
  ) {
    const formData = new FormData();
    formData.append('file', audioBlob as Blob, 'recording.webm');
    formData.append('model', model);
    formData.append('language', language);
    return this.request<{
      transcript: string;
      language: string;
      engine: string;
      segments: Array<{ start: number; end: number; text: string }>;
      analysis: ReaVoiceAnalysis;
    }>('/api/voice/transcribe', {
      method: 'POST',
      body: formData,
    });
  }

  understandVoiceCommand(transcript: string, source: 'whisper_local' | 'web_speech' | 'text_command' = 'text_command') {
    return this.request<ReaVoiceAnalysis>('/api/voice/understand', {
      method: 'POST',
      body: JSON.stringify({ transcript, source }),
    });
  }

  executeVoiceCommand(transcript: string, source: 'whisper_local' | 'web_speech' | 'text_command' = 'text_command', force = false) {
    return this.request<ReaVoiceAnalysis>('/api/voice/execute', {
      method: 'POST',
      body: JSON.stringify({ transcript, source, force }),
    });
  }

  getVoiceHistory() {
    return this.request<ReaVoiceAnalysis[]>('/api/voice/history');
  }
}
