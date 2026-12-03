import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { backend } from './backend';

type FaultCode = 'render_failed' | 'refresh_failed' | 'command_uncertain' | 'photo_failed';
const queued = new Map<FaultCode, string>();
let flushing = false;
// Keep a bounded, memory-only queue. Never collect raw exceptions or user content.
export function reportDiagnostic(code: FaultCode) {
  if (backend && !queued.has(code)) queued.set(code, Crypto.randomUUID());
}
export async function flushDiagnostics() {
  if (!backend || flushing || !queued.size) return;
  flushing = true;
  try {
    for (const [code, id] of queued) {
      const { error } = await backend.rpc('hb_report_fault_v1', {
        event_id: id,
        fault_code: code,
        app_version: Constants.expoConfig?.version ?? 'unknown',
        platform: Platform.OS === 'web' ? 'web' : Platform.OS === 'ios' ? 'ios' : 'android',
      });
      if (error) break;
      if (queued.get(code) === id) queued.delete(code);
    }
  } catch {
    /* Reporting must never interrupt student actions. */
  } finally {
    flushing = false;
  }
}
export function clearDiagnostics() {
  queued.clear();
}
