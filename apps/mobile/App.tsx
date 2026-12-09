import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Audio } from 'expo-av';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import type {
  CurrentBatteryResponse,
  CurrentChoreResponse,
  CurrentStockResponse,
  CurrentVolatilStockResponse,
  ReaVoiceAnalysis,
  RecipeFulfillmentResponse,
  ShoppingListItem,
  WhisperStatus,
} from '@home-stock/shared';
import { mobileApi } from './api';

type MobileTab = 'pantry' | 'voice' | 'shop' | 'ops' | 'rea';

export default function App() {
  const [tab, setTab] = useState<MobileTab>('pantry');
  const [serverUrl, setServerUrl] = useState(mobileApi.getBaseUrl());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [stock, setStock] = useState<CurrentStockResponse[]>([]);
  const [volatile, setVolatile] = useState<CurrentVolatilStockResponse | null>(null);
  const [shopping, setShopping] = useState<ShoppingListItem[]>([]);
  const [recipes, setRecipes] = useState<RecipeFulfillmentResponse[]>([]);
  const [chores, setChores] = useState<CurrentChoreResponse[]>([]);
  const [batteries, setBatteries] = useState<CurrentBatteryResponse[]>([]);
  const [whisperStatus, setWhisperStatus] = useState<WhisperStatus | null>(null);

  // Voice + REA state
  const [commandText, setCommandText] = useState('');
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [voiceAnalysis, setVoiceAnalysis] = useState<ReaVoiceAnalysis | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);

  // Barcode Scanner modal
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [scannedBarcode, setScannedBarcode] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const [st, vol, shop, recs, chrs, bats, ws] = await Promise.all([
        mobileApi.getStock(),
        mobileApi.getVolatileStock(),
        mobileApi.getShoppingListItems(),
        mobileApi.getRecipesFulfillment(),
        mobileApi.getChores(),
        mobileApi.getBatteries(),
        mobileApi.getWhisperStatus(),
      ]);
      setStock(st);
      setVolatile(vol);
      setShopping(shop);
      setRecipes(recs);
      setChores(chrs);
      setBatteries(bats);
      setWhisperStatus(ws);
    } catch (err: any) {
      setError(err.message || 'Cannot reach Grocy Studio backend');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const haptic = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const toggleWhisperRecording = async () => {
    if (recording) {
      setVoiceBusy(true);
      try {
        await recording.stopAndUnloadAsync();
        const uri = recording.getURI();
        setRecording(null);
        if (uri) {
          const res = await mobileApi.transcribeAudio(
            { uri, name: 'voice.m4a', type: 'audio/m4a' },
            'base'
          );
          setCommandText(res.transcript);
          const executed = await mobileApi.executeVoiceCommand(res.transcript, 'whisper_local');
          setVoiceAnalysis(executed);
          if (executed.executed) await refresh();
        }
      } catch (err: any) {
        setError(err.message || 'Whisper audio transcription error');
      } finally {
        setVoiceBusy(false);
      }
      return;
    }

    const perm = await Audio.requestPermissionsAsync();
    if (!perm.granted) {
      setError('Microphone permission is required for Whisper voice control.');
      return;
    }
    await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
    const { recording: rec } = await Audio.Recording.createAsync(
      Audio.RecordingOptionsPresets.HIGH_QUALITY
    );
    setRecording(rec);
    haptic();
  };

  const runVoiceText = async (text: string, force = false) => {
    if (!text.trim()) return;
    setVoiceBusy(true);
    try {
      const res = await mobileApi.executeVoiceCommand(text, 'text_command', force);
      setVoiceAnalysis(res);
      if (res.executed) {
        setCommandText('');
        haptic();
        await refresh();
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setVoiceBusy(false);
    }
  };

  const openScanner = async () => {
    if (!cameraPermission?.granted) {
      await requestCameraPermission();
    }
    setScannedBarcode(null);
    setScannerOpen(true);
  };

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.brandTitle}>Grocy Studio</Text>
          <Text style={styles.brandSub}>Mobile Pantry · Whisper · REA</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable style={styles.pillBtn} onPress={openScanner}>
            <Text style={styles.pillBtnText}>Scan</Text>
          </Pressable>
          <Pressable style={styles.pillBtnPrimary} onPress={() => setTab('voice')}>
            <Text style={styles.pillBtnPrimaryText}>Voice</Text>
          </Pressable>
        </View>
      </View>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={refresh}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#34d399" />
        </View>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          {/* PANTRY TAB */}
          {tab === 'pantry' && (
            <View style={styles.section}>
              <View style={styles.kpiRow}>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiNum}>{stock.length}</Text>
                  <Text style={styles.kpiLabel}>In Stock</Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={[styles.kpiNum, { color: '#fbbf24' }]}>
                    {volatile?.due_products.length ?? 0}
                  </Text>
                  <Text style={styles.kpiLabel}>Due Soon</Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={[styles.kpiNum, { color: '#fb7185' }]}>
                    {volatile?.expired_products.length ?? 0}
                  </Text>
                  <Text style={styles.kpiLabel}>Expired</Text>
                </View>
              </View>

              {stock.map((item) => (
                <View key={item.product_id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{item.product.name}</Text>
                      <Text style={styles.cardMeta}>
                        {item.location?.name} · {item.best_before_date || 'No BBD'}
                      </Text>
                    </View>
                    <Text style={styles.amountText}>
                      {item.amount} {item.quantity_unit_stock?.name_plural}
                    </Text>
                  </View>
                  <View style={styles.stepperRow}>
                    <Pressable
                      style={styles.stepBtn}
                      onPress={async () => {
                        haptic();
                        await mobileApi.consumeProductStock(item.product_id, { amount: 1 });
                        await refresh();
                      }}
                    >
                      <Text style={styles.stepBtnText}>-1 Consume</Text>
                    </Pressable>
                    <Pressable
                      style={styles.stepBtnAdd}
                      onPress={async () => {
                        haptic();
                        await mobileApi.addProductStock(item.product_id, { amount: 1 });
                        await refresh();
                      }}
                    >
                      <Text style={styles.stepBtnAddText}>+1 Add</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* VOICE & REA TAB */}
          {tab === 'voice' && (
            <View style={styles.section}>
              <View style={styles.voiceHero}>
                <Pressable
                  style={[styles.micOrb, recording && styles.micOrbActive]}
                  onPress={toggleWhisperRecording}
                >
                  <Text style={styles.micOrbText}>{recording ? 'STOP' : 'SPEAK'}</Text>
                </Pressable>
                <Text style={styles.voiceHint}>
                  {recording
                    ? 'Recording audio for Whisper...'
                    : `Mode: ${whisperStatus?.active_mode ?? 'connecting...'}`}
                </Text>
              </View>

              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={commandText}
                  onChangeText={setCommandText}
                  placeholder="Bolo ya type karo: 2 litre doodh fridge mein add karo..."
                  placeholderTextColor="#71717a"
                />
                <Pressable
                  style={styles.runBtn}
                  onPress={() => runVoiceText(commandText)}
                  disabled={voiceBusy}
                >
                  <Text style={styles.runBtnText}>{voiceBusy ? '...' : 'Run'}</Text>
                </Pressable>
              </View>

              {voiceAnalysis && (
                <View style={styles.card}>
                  <Text style={styles.reaTag}>
                    REA PROVENANCE · {Math.round(voiceAnalysis.inference.confidence * 100)}%
                  </Text>
                  <Text style={styles.cardTitle}>{voiceAnalysis.inference.summary}</Text>
                  <Text style={styles.cardMeta}>
                    Obs: "{voiceAnalysis.observation.raw_transcript}"
                  </Text>
                  <Text style={styles.cardMeta}>
                    Route: {voiceAnalysis.inference.http_method} {voiceAnalysis.inference.grocy_endpoint}
                  </Text>
                  {!voiceAnalysis.executed && voiceAnalysis.inference.intent !== 'unknown' && (
                    <Pressable
                      style={[styles.stepBtnAdd, { marginTop: 10 }]}
                      onPress={() => runVoiceText(voiceAnalysis.observation.raw_transcript, true)}
                    >
                      <Text style={styles.stepBtnAddText}>Confirm & Execute</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          )}

          {/* SHOPPING TAB */}
          {tab === 'shop' && (
            <View style={styles.section}>
              <Pressable
                style={styles.stepBtnAdd}
                onPress={async () => {
                  await mobileApi.addMissingToShoppingList();
                  await refresh();
                }}
              >
                <Text style={styles.stepBtnAddText}>+ Auto-Fill Missing Stock</Text>
              </Pressable>

              {shopping.map((item) => (
                <View key={item.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View>
                      <Text style={styles.cardTitle}>{item.product_name || item.note}</Text>
                      <Text style={styles.cardMeta}>
                        Qty: {item.amount} {item.qu_name || ''}
                      </Text>
                    </View>
                    {!item.done && item.product_id && (
                      <Pressable
                        style={styles.pillBtnPrimary}
                        onPress={async () => {
                          haptic();
                          await mobileApi.purchaseShoppingListItem(item.id);
                          await refresh();
                        }}
                      >
                        <Text style={styles.pillBtnPrimaryText}>Buy</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* OPS & RECIPES TAB */}
          {tab === 'ops' && (
            <View style={styles.section}>
              <Text style={styles.sectionHeading}>Recipes</Text>
              {recipes.map((r) => (
                <View key={r.recipe_id} style={styles.card}>
                  <Text style={styles.cardTitle}>{r.recipe?.name}</Text>
                  <Text style={styles.cardMeta}>
                    {r.need_fulfilled ? 'All ingredients in stock' : `${r.missing_products_count} missing`}
                  </Text>
                </View>
              ))}

              <Text style={styles.sectionHeading}>Chores</Text>
              {chores.map((c) => (
                <View key={c.chore_id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <Text style={styles.cardTitle}>{c.chore_name}</Text>
                    <Pressable
                      style={styles.pillBtn}
                      onPress={async () => {
                        haptic();
                        await mobileApi.executeChore(c.chore_id);
                        await refresh();
                      }}
                    >
                      <Text style={styles.pillBtnText}>Done</Text>
                    </Pressable>
                  </View>
                </View>
              ))}

              <Text style={styles.sectionHeading}>Batteries</Text>
              {batteries.map((b) => (
                <View key={b.battery_id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <Text style={styles.cardTitle}>{b.battery_name}</Text>
                    <Pressable
                      style={styles.pillBtn}
                      onPress={async () => {
                        haptic();
                        await mobileApi.chargeBattery(b.battery_id);
                        await refresh();
                      }}
                    >
                      <Text style={styles.pillBtnText}>Charge</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* REA & SERVER SETTINGS TAB */}
          {tab === 'rea' && (
            <View style={styles.section}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Backend Server Connection</Text>
                <Text style={styles.cardMeta}>
                  Point this to your FastAPI host IP (e.g. http://192.168.1.25:8000 on a real device).
                </Text>
                <TextInput
                  style={[styles.input, { marginTop: 10 }]}
                  value={serverUrl}
                  onChangeText={setServerUrl}
                  autoCapitalize="none"
                />
                <Pressable
                  style={[styles.stepBtnAdd, { marginTop: 10 }]}
                  onPress={() => {
                    mobileApi.setBaseUrl(serverUrl);
                    refresh();
                  }}
                >
                  <Text style={styles.stepBtnAddText}>Save & Reconnect</Text>
                </Pressable>
              </View>
            </View>
          )}
        </ScrollView>
      )}

      {/* Bottom Tab Bar */}
      <View style={styles.tabBar}>
        {(
          [
            ['pantry', 'Pantry'],
            ['voice', 'Whisper'],
            ['shop', 'Shop'],
            ['ops', 'Ops'],
            ['rea', 'REA'],
          ] as Array<[MobileTab, string]>
        ).map(([id, label]) => (
          <Pressable key={id} style={styles.tabItem} onPress={() => setTab(id)}>
            <Text style={[styles.tabText, tab === id && styles.tabTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {/* Native Barcode Scanner Modal */}
      <Modal visible={scannerOpen} animationType="slide">
        <SafeAreaView style={styles.root}>
          <View style={styles.header}>
            <Text style={styles.brandTitle}>Barcode Scanner</Text>
            <Pressable style={styles.pillBtn} onPress={() => setScannerOpen(false)}>
              <Text style={styles.pillBtnText}>Close</Text>
            </Pressable>
          </View>
          {cameraPermission?.granted ? (
            <CameraView
              style={{ flex: 1 }}
              onBarcodeScanned={async ({ data }) => {
                if (scannedBarcode === data) return;
                setScannedBarcode(data);
                haptic();
                try {
                  const det = await mobileApi.lookupByBarcode(data);
                  await mobileApi.addProductStock(det.product.id, { amount: 1 });
                  setScannerOpen(false);
                  await refresh();
                } catch (err: any) {
                  setError(err.message);
                  setScannerOpen(false);
                }
              }}
            />
          ) : (
            <View style={styles.center}>
              <Text style={styles.cardMeta}>Camera permission needed to scan barcodes.</Text>
            </View>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d0b' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  brandTitle: { fontSize: 20, fontWeight: '700', color: '#ffffff' },
  brandSub: { fontSize: 11, color: '#9ca3af', marginTop: 2 },
  headerActions: { flexDirection: 'row', gap: 8 },
  pillBtn: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  pillBtnText: { color: '#e5e7eb', fontSize: 12, fontWeight: '600' },
  pillBtnPrimary: {
    borderRadius: 14,
    backgroundColor: '#10b981',
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  pillBtnPrimaryText: { color: '#052e16', fontSize: 12, fontWeight: '700' },
  errorBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(244,63,94,0.15)',
    padding: 12,
    margin: 12,
    borderRadius: 14,
  },
  errorText: { color: '#fecdd3', fontSize: 12, flex: 1 },
  retryText: { color: '#34d399', fontSize: 12, fontWeight: '700', marginLeft: 10 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 32 },
  section: { gap: 12 },
  sectionHeading: { color: '#a7f3d0', fontSize: 13, fontWeight: '700', marginTop: 8 },
  kpiRow: { flexDirection: 'row', gap: 10 },
  kpiCard: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  kpiNum: { fontSize: 22, fontWeight: '700', color: '#34d399' },
  kpiLabel: { fontSize: 11, color: '#9ca3af', marginTop: 2 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 15, fontWeight: '600', color: '#ffffff' },
  cardMeta: { fontSize: 12, color: '#9ca3af', marginTop: 3 },
  amountText: { fontSize: 15, fontWeight: '700', color: '#34d399' },
  stepperRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  stepBtn: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.07)',
    paddingVertical: 9,
    alignItems: 'center',
  },
  stepBtnText: { color: '#f3f4f6', fontSize: 12, fontWeight: '600' },
  stepBtnAdd: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: 'rgba(16,185,129,0.2)',
    paddingVertical: 9,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.4)',
  },
  stepBtnAddText: { color: '#6ee7b7', fontSize: 12, fontWeight: '700' },
  voiceHero: { alignItems: 'center', paddingVertical: 22 },
  micOrb: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#10b981',
    justifyContent: 'center',
    alignItems: 'center',
  },
  micOrbActive: { backgroundColor: '#f43f5e' },
  micOrbText: { color: '#052e16', fontWeight: '800', fontSize: 13 },
  voiceHint: { color: '#9ca3af', fontSize: 12, marginTop: 12 },
  inputRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(0,0,0,0.4)',
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 12 : 9,
    color: '#ffffff',
    fontSize: 13,
  },
  runBtn: {
    borderRadius: 14,
    backgroundColor: '#10b981',
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  runBtnText: { color: '#052e16', fontWeight: '700', fontSize: 13 },
  reaTag: { color: '#34d399', fontSize: 10, fontWeight: '700', marginBottom: 4 },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
    backgroundColor: '#0b110e',
    paddingVertical: 10,
  },
  tabItem: { flex: 1, alignItems: 'center', paddingVertical: 4 },
  tabText: { fontSize: 12, color: '#9ca3af', fontWeight: '600' },
  tabTextActive: { color: '#34d399' },
});
