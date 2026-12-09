// Domain contracts derived from grocy/grocy.openapi.json + Whisper & REA provenance layers

export type StockTransactionType =
  | 'purchase'
  | 'consume'
  | 'inventory-correction'
  | 'product-opened'
  | 'self-production'
  | 'transfer_from'
  | 'transfer_to';

export interface Location {
  id: number;
  name: string;
  description?: string | null;
  is_freezer: number;
  row_created_timestamp?: string;
}

export interface ShoppingLocation {
  id: number;
  name: string;
  description?: string | null;
  row_created_timestamp?: string;
}

export interface QuantityUnit {
  id: number;
  name: string;
  name_plural?: string | null;
  description?: string | null;
  row_created_timestamp?: string;
}

export interface ProductGroup {
  id: number;
  name: string;
  description?: string | null;
  row_created_timestamp?: string;
}

export interface Product {
  id: number;
  name: string;
  description?: string | null;
  location_id: number;
  qu_id_purchase: number;
  qu_id_stock: number;
  product_group_id?: number | null;
  shopping_location_id?: number | null;
  min_stock_amount: number;
  default_best_before_days: number;
  default_best_before_days_after_open: number;
  enable_tare_weight_handling?: number;
  tare_weight?: number;
  treat_opened_as_out_of_stock?: number;
  should_not_be_frozen?: number;
  calories?: number | null;
  picture_file_name?: string | null;
  active?: number;
  row_created_timestamp?: string;
}

export interface ProductBarcode {
  id: number;
  product_id: number;
  barcode: string;
  qu_id?: number | null;
  amount?: number | null;
  shopping_location_id?: number | null;
  last_price?: number | null;
  note?: string | null;
}

export interface StockEntry {
  id: number;
  product_id: number;
  location_id: number;
  shopping_location_id?: number | null;
  amount: number;
  best_before_date?: string | null;
  purchased_date: string;
  stock_id: string;
  price?: number | null;
  open: number;
  opened_date?: string | null;
  note?: string | null;
  row_created_timestamp?: string;
  location_name?: string;
}

export interface CurrentStockResponse {
  product_id: number;
  amount: number;
  amount_aggregated: number;
  amount_opened: number;
  amount_opened_aggregated: number;
  best_before_date: string | null;
  is_aggregated_amount: boolean;
  product: Product;
  location?: Location | null;
  quantity_unit_stock?: QuantityUnit | null;
  product_group?: ProductGroup | null;
  status?: 'fresh' | 'due_soon' | 'overdue' | 'expired' | 'out_of_stock';
  days_until_best_before?: number | null;
}

export interface MissingProductItem {
  id: number;
  name: string;
  amount_missing: number;
  is_partly_in_stock: boolean;
}

export interface CurrentVolatilStockResponse {
  due_products: CurrentStockResponse[];
  overdue_products: CurrentStockResponse[];
  expired_products: CurrentStockResponse[];
  missing_products: MissingProductItem[];
}

export interface ProductDetailsResponse {
  product: Product;
  product_barcodes: ProductBarcode[];
  last_purchased?: string | null;
  last_used?: string | null;
  stock_amount: number;
  stock_amount_opened: number;
  stock_value: number;
  default_quantity_unit_purchase?: QuantityUnit | null;
  quantity_unit_stock?: QuantityUnit | null;
  location?: Location | null;
  next_due_date?: string | null;
  last_price?: number | null;
  avg_price?: number | null;
  stock_entries: StockEntry[];
}

export interface StockLogEntry {
  id: number;
  product_id: number;
  product_name?: string;
  amount: number;
  best_before_date?: string | null;
  purchased_date?: string | null;
  used_date?: string | null;
  spoiled: number;
  stock_id: string;
  transaction_id: string;
  transaction_type: StockTransactionType;
  price?: number | null;
  undone: number;
  undone_timestamp?: string | null;
  location_id?: number | null;
  note?: string | null;
  row_created_timestamp: string;
}

export interface ShoppingList {
  id: number;
  name: string;
  description?: string | null;
}

export interface ShoppingListItem {
  id: number;
  shopping_list_id: number;
  product_id?: number | null;
  product_name?: string | null;
  note?: string | null;
  amount: number;
  qu_id?: number | null;
  qu_name?: string | null;
  done: number;
  row_created_timestamp?: string;
}

export interface Recipe {
  id: number;
  name: string;
  description?: string | null;
  base_servings: number;
  desired_servings: number;
  picture_file_name?: string | null;
  type?: string;
}

export interface RecipeIngredient {
  id: number;
  recipe_id: number;
  product_id: number;
  product_name?: string;
  amount: number;
  qu_id?: number | null;
  qu_name?: string | null;
  note?: string | null;
  stock_amount?: number;
  missing_amount?: number;
  need_fulfilled?: boolean;
}

export interface RecipeFulfillmentResponse {
  recipe_id: number;
  recipe?: Recipe;
  need_fulfilled: boolean;
  need_fulfilled_with_shopping_list: boolean;
  missing_products_count: number;
  total_ingredients_count?: number;
  costs: number;
  ingredients?: RecipeIngredient[];
}

export interface MealPlanEntry {
  id: number;
  day: string;
  type: 'recipe' | 'note' | 'product';
  recipe_id?: number | null;
  recipe_name?: string | null;
  product_id?: number | null;
  product_name?: string | null;
  note?: string | null;
  recipe_servings?: number;
  section_id?: number | null;
}

export interface Chore {
  id: number;
  name: string;
  description?: string | null;
  period_type: 'manually' | 'dynamic-regular' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  period_days: number;
  rollover: number;
  next_execution_assigned_to_user_id?: number | null;
}

export interface CurrentChoreResponse {
  chore_id: number;
  chore_name: string;
  description?: string | null;
  period_type: string;
  period_days: number;
  last_tracked_time?: string | null;
  track_date_only: boolean;
  next_estimated_execution_time?: string | null;
  is_due?: boolean;
  is_overdue?: boolean;
}

export interface Battery {
  id: number;
  name: string;
  description?: string | null;
  used_in?: string | null;
  charge_interval_days: number;
}

export interface CurrentBatteryResponse {
  battery_id: number;
  battery_name?: string;
  used_in?: string | null;
  charge_interval_days?: number;
  last_tracked_time?: string | null;
  next_estimated_charge_time?: string | null;
  is_due?: boolean;
}

export interface TaskCategory {
  id: number;
  name: string;
  description?: string | null;
}

export interface Task {
  id: number;
  name: string;
  description?: string | null;
  due_date?: string | null;
  done: number;
  done_timestamp?: string | null;
  category_id?: number | null;
  category_name?: string | null;
  assigned_to_user_id?: number | null;
}

export interface Equipment {
  id: number;
  name: string;
  description?: string | null;
  instruction_manual_file_name?: string | null;
  row_created_timestamp?: string;
}

// --- Whisper + REA Evidence-Provenance Contracts ---

export interface ReaObservation {
  source: 'whisper_local' | 'web_speech' | 'text_command' | 'barcode_scan';
  raw_transcript: string;
  language: string;
  duration_ms?: number | null;
  whisper_model?: string | null;
  segments?: Array<{ start: number; end: number; text: string }>;
}

export interface ReaDerivation {
  normalized_text: string;
  action_tokens: string[];
  quantity?: number | null;
  unit_match?: { id: number; name: string; score: number } | null;
  date_match?: { raw: string; iso_date: string } | null;
  location_match?: { id: number; name: string; score: number } | null;
  entity_candidates: Array<{
    entity_type: 'product' | 'chore' | 'battery' | 'task' | 'recipe';
    id: number;
    name: string;
    score: number;
  }>;
}

export interface ReaInference {
  intent:
    | 'stock.add'
    | 'stock.consume'
    | 'stock.open'
    | 'stock.transfer'
    | 'stock.inventory'
    | 'product.create_and_add'
    | 'shopping.add'
    | 'shopping.remove'
    | 'chore.execute'
    | 'battery.charge'
    | 'task.complete'
    | 'task.create'
    | 'query.volatile'
    | 'query.stock'
    | 'unknown';
  confidence: number;
  summary: string;
  grocy_endpoint: string;
  http_method: 'GET' | 'POST';
  payload: Record<string, unknown>;
  requires_confirmation: boolean;
  ambiguities: string[];
}

export interface ReaVoiceAnalysis {
  command_id: string;
  observation: ReaObservation;
  derivation: ReaDerivation;
  inference: ReaInference;
  executed?: boolean;
  execution_result?: Record<string, unknown> | null;
  transaction_id?: string | null;
  undo_endpoint?: string | null;
  created_at: string;
}

export interface WhisperStatus {
  whisper_repo_found: boolean;
  whisper_importable: boolean;
  faster_whisper_available?: boolean;
  torch_available: boolean;
  ffmpeg_available: boolean;
  ffmpeg_path?: string | null;
  groq_api_configured?: boolean;
  openai_api_configured?: boolean;
  server_transcribe_ready?: boolean;
  available_models: string[];
  cached_models: string[];
  active_mode:
    | 'whisper_local'
    | 'faster_whisper'
    | 'groq_whisper_api'
    | 'openai_whisper_api'
    | 'hybrid_web_speech_fallback';
}

export interface ReaSystemMap {
  app_name: string;
  grocy_openapi_version: string;
  grocy_openapi_total_paths: number;
  implemented_endpoints_count: number;
  implemented_endpoints: string[];
  whisper: WhisperStatus;
  database_counts: Record<string, number>;
  recent_provenance_logs: ReaVoiceAnalysis[];
}
