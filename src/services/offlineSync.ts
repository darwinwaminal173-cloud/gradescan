// ==============================================================================
// SMARTGRADE - Offline Data Storage & Synchronization Engine
// Ensures teachers can scan & grade papers without internet, then auto-syncs
// to Supabase PostgreSQL when internet connectivity returns.
// ==============================================================================

import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { ExamResult, ExamAnswer } from '@/types/database';
import { isValidUUID } from './db';

export interface PendingSyncRecord {
  id: string; // Unique deterministic client ID
  type: 'exam_result';
  existingResultId?: string; // Populated once exam_results header row exists in Supabase
  resultData: Omit<ExamResult, 'id'>;
  answersData: Omit<ExamAnswer, 'id' | 'result_id'>[];
  createdAt: string;
  attempts: number;
  lastError?: string;
}

const PENDING_SYNC_KEY = 'smartgrade_pending_sync_queue';
type SyncListener = (isOnline: boolean, pendingCount: number) => void;

export function isTransientNetworkError(err: any): boolean {
  const msg = String(err?.message || err || '');
  return /fetch|network|failed to fetch|load failed|timeout|offline|networkerror/i.test(msg);
}

/**
 * Normalizes and deduplicates itemized exam answers by question_number
 * so retries never send duplicate question rows.
 */
export function normalizeExamAnswerRow(row: any): ExamAnswer {
  const marked: string[] = Array.isArray(row?.marked_options)
    ? Array.from(new Set<string>(row.marked_options.map((o: any) => String(o).trim().toUpperCase()).filter(Boolean)))
    : [];
  const correct: string[] = Array.isArray(row?.correct_options)
    ? Array.from(new Set<string>(row.correct_options.map((o: any) => String(o).trim().toUpperCase()).filter(Boolean)))
    : [];
  return {
    id: String(row?.id || ''),
    result_id: String(row?.result_id || ''),
    question_number: Number(row?.question_number || 0),
    marked_options: marked,
    correct_options: correct,
    is_correct: Boolean(row?.is_correct),
    points_awarded: Number(row?.points_awarded ?? 0),
    confidence: Number(row?.confidence ?? 0),
    is_blank: Boolean(row?.is_blank),
    is_multiple: Boolean(row?.is_multiple),
    created_at: row?.created_at,
  };
}

/**
 * Prepares deduplicated answer payloads bound to resultId (omitting client temporary ids).
 */
export function dedupeAnswersForResult(
  answersData: Omit<ExamAnswer, 'id' | 'result_id'>[],
  resultId: string
): Omit<ExamAnswer, 'id'>[] {
  const byQuestion = new Map<number, Omit<ExamAnswer, 'id'>>();
  for (const raw of answersData || []) {
    const qNum = Number(raw?.question_number);
    if (!Number.isFinite(qNum) || qNum <= 0) continue;
    const normalized = normalizeExamAnswerRow({ ...raw, result_id: resultId });
    const { id: _id, created_at: _created, ...cleanPayload } = normalized;
    byQuestion.set(qNum, cleanPayload);
  }
  return Array.from(byQuestion.values()).sort((a, b) => a.question_number - b.question_number);
}

/**
 * Inserts only missing exam_answers rows for a given result_id, explicitly throwing on errors
 * and preventing duplicate rows across partial-save or offline retries.
 */
export async function insertMissingExamAnswers(
  resultId: string,
  answersData: Omit<ExamAnswer, 'id' | 'result_id'>[]
): Promise<{ insertedCount: number; totalCount: number }> {
  const deduped = dedupeAnswersForResult(answersData, resultId);
  if (deduped.length === 0) {
    return { insertedCount: 0, totalCount: 0 };
  }

  const { data: existingRows, error: fetchErr } = await supabase
    .from('exam_answers')
    .select('question_number')
    .eq('result_id', resultId);

  if (fetchErr) {
    throw new Error(`Unable to verify existing exam_answers for result ${resultId}: ${fetchErr.message}`);
  }

  const existingQuestions = new Set<number>(
    (existingRows || []).map((r: any) => Number(r.question_number))
  );
  const missingAnswers = deduped.filter(a => !existingQuestions.has(a.question_number));

  if (missingAnswers.length === 0) {
    return { insertedCount: 0, totalCount: deduped.length };
  }

  const { error: insertErr } = await supabase
    .from('exam_answers')
    .insert(missingAnswers);

  if (insertErr) {
    throw new Error(`Supabase exam_answers insert failed: ${insertErr.message}`);
  }

  return { insertedCount: missingAnswers.length, totalCount: deduped.length };
}

class OfflineSyncService {
  private listeners: Set<SyncListener> = new Set();
  private isSyncing = false;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.notifyListeners();
        this.syncPendingRecords();
      });
      window.addEventListener('offline', () => {
        this.notifyListeners();
      });
    }
  }

  public isOnline(): boolean {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  }

  public getPendingQueue(): PendingSyncRecord[] {
    try {
      const raw = localStorage.getItem(PENDING_SYNC_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      console.error('Error reading pending sync queue:', e);
      return [];
    }
  }

  private setPendingQueue(queue: PendingSyncRecord[]): void {
    try {
      localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(queue));
      this.notifyListeners();
    } catch (e) {
      console.error('Error writing pending sync queue:', e);
    }
  }

  public getPendingCount(): number {
    return this.getPendingQueue().length;
  }

  public subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.isOnline(), this.getPendingCount());
    return () => this.listeners.delete(listener);
  }

  private notifyListeners(): void {
    const online = this.isOnline();
    const count = this.getPendingCount();
    this.listeners.forEach(fn => {
      try { fn(online, count); } catch {}
    });
  }

  /**
   * Enqueues an exam result scanned while offline or when Supabase fails mid-save.
   * Generates a deterministic deduplication key and preserves existingResultId if already created.
   */
  public enqueueOfflineResult(
    resultData: Omit<ExamResult, 'id'>,
    answersData: Omit<ExamAnswer, 'id' | 'result_id'>[],
    options?: { existingResultId?: string; lastError?: string }
  ): PendingSyncRecord {
    const queue = this.getPendingQueue();

    const identifierKey =
      resultData.student_id ||
      resultData.raw_student_number ||
      resultData.raw_lrn ||
      'anon';
    const dedupKey = `sync_${resultData.quiz_id}_${identifierKey}_${resultData.total_score}_${resultData.scanned_at || Date.now()}`;

    const existingIndex = queue.findIndex(
      item =>
        item.id === dedupKey ||
        (options?.existingResultId && item.existingResultId === options.existingResultId)
    );
    const prevRecord = existingIndex >= 0 ? queue[existingIndex] : undefined;
    const newRecord: PendingSyncRecord = {
      id: prevRecord?.id || dedupKey,
      type: 'exam_result',
      existingResultId: options?.existingResultId || prevRecord?.existingResultId,
      resultData,
      answersData,
      createdAt: prevRecord?.createdAt || new Date().toISOString(),
      attempts: prevRecord?.attempts ?? 0,
      lastError: options?.lastError ?? prevRecord?.lastError,
    };

    if (existingIndex >= 0) {
      queue[existingIndex] = newRecord;
    } else {
      queue.push(newRecord);
    }

    this.setPendingQueue(queue);
    return newRecord;
  }

  public findPendingBySignature(
    quizId: string,
    studentId: string | null | undefined,
    rawStudentNumber: string | null | undefined,
    rawLrn: string | null | undefined,
    totalScore: number
  ): PendingSyncRecord | undefined {
    const queue = this.getPendingQueue();
    return queue.find(item => {
      if (item.resultData.quiz_id !== quizId || item.resultData.total_score !== totalScore) {
        return false;
      }
      if (studentId) return item.resultData.student_id === studentId;
      if (rawStudentNumber) return item.resultData.raw_student_number === rawStudentNumber;
      if (rawLrn) return item.resultData.raw_lrn === rawLrn;
      return false;
    });
  }

  public removePendingRecord(recordId: string): void {
    const queue = this.getPendingQueue();
    const filtered = queue.filter(item => item.id !== recordId);
    if (filtered.length !== queue.length) {
      this.setPendingQueue(filtered);
    }
  }

  /**
   * Synchronizes all queued offline records to Supabase.
   * Handles deduplication across both exam_results and itemized exam_answers.
   */
  public async syncPendingRecords(): Promise<{ synced: number; failed: number }> {
    if (this.isSyncing) return { synced: 0, failed: 0 };
    if (!this.isOnline() || !isSupabaseConfigured) {
      return { synced: 0, failed: 0 };
    }

    const queue = this.getPendingQueue();
    if (queue.length === 0) return { synced: 0, failed: 0 };

    this.isSyncing = true;
    let synced = 0;
    let failed = 0;
    const remainingQueue: PendingSyncRecord[] = [];

    for (const record of queue) {
      try {
        if (record.type === 'exam_result') {
          let targetResultId = record.existingResultId;

          if (!targetResultId) {
            const hasIdentifier = Boolean(
              record.resultData.student_id ||
              record.resultData.raw_student_number ||
              record.resultData.raw_lrn
            );

            if (hasIdentifier) {
              let duplicateCheck = supabase
                .from('exam_results')
                .select('id')
                .eq('quiz_id', record.resultData.quiz_id)
                .eq('total_score', record.resultData.total_score);

              if (record.resultData.student_id) {
                duplicateCheck = duplicateCheck.eq('student_id', record.resultData.student_id);
              } else if (record.resultData.raw_student_number) {
                duplicateCheck = duplicateCheck.eq('raw_student_number', record.resultData.raw_student_number);
              } else if (record.resultData.raw_lrn) {
                duplicateCheck = duplicateCheck.eq('raw_lrn', record.resultData.raw_lrn);
              }

              const { data: existingRecords } = await duplicateCheck.limit(1);
              if (existingRecords && existingRecords.length > 0) {
                targetResultId = existingRecords[0].id;
              }
            }
          }

          if (!targetResultId) {
            // Prepare clean payload for Supabase (omit local temporary string ID)
            const rawId = (record.resultData as any).id;
            const isTempId = !rawId || !isValidUUID(String(rawId));
            const cleanStudentId = record.resultData.student_id && isValidUUID(String(record.resultData.student_id))
              ? String(record.resultData.student_id)
              : null;

            const dataToInsert = {
              ...record.resultData,
              student_id: cleanStudentId,
            };
            if (isTempId) {
              delete (dataToInsert as any).id;
            }

            const { data: insertedResult, error: resErr } = await supabase
              .from('exam_results')
              .insert([dataToInsert])
              .select()
              .single();

            if (resErr || !insertedResult) {
              throw new Error(resErr?.message || 'Failed to insert exam result');
            }
            targetResultId = insertedResult.id;
          }

          if (!targetResultId) {
            throw new Error('Unable to resolve target result_id for sync.');
          }

          // Persist existingResultId immediately so any exam_answers failure never duplicates exam_results on retry
          record.existingResultId = targetResultId;

          if (record.answersData && record.answersData.length > 0) {
            await insertMissingExamAnswers(targetResultId, record.answersData);
          }

          synced++;
        }
      } catch (err: any) {
        console.warn(`Sync failed for item ${record.id}:`, err);
        failed++;
        record.attempts += 1;
        record.lastError = err?.message || String(err);
        remainingQueue.push(record);
      }
    }

    this.setPendingQueue(remainingQueue);
    this.isSyncing = false;
    if (synced > 0 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gradescan:result_saved', { detail: { syncedCount: synced } }));
    }
    return { synced, failed };
  }
}

export const offlineSync = new OfflineSyncService();
