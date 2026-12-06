import React, { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  GraduationCap,
  TrendingDown,
  TrendingUp,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { db } from '@/services/db';
import { ExamAnswer } from '@/types/database';
import { EnrichedStudentResult, ScoreSummaryMetrics } from '@/lib/analytics';
import { exportIndividualStudentPDF } from '@/lib/export-utils';

interface StudentPerformanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  studentRow: EnrichedStudentResult | null;
  classSummary: ScoreSummaryMetrics;
  allStudentHistory?: EnrichedStudentResult[];
}

export const StudentPerformanceModal: React.FC<StudentPerformanceModalProps> = ({
  isOpen,
  onClose,
  studentRow,
  classSummary,
  allStudentHistory = [],
}) => {
  const [answers, setAnswers] = useState<ExamAnswer[]>([]);
  const [loadingAnswers, setLoadingAnswers] = useState(false);

  useEffect(() => {
    if (!isOpen || !studentRow) {
      setAnswers([]);
      return;
    }

    const existing = studentRow.result.answers || [];
    if (existing.length > 0) {
      setAnswers(existing);
      return;
    }

    let cancelled = false;
    setLoadingAnswers(true);
    db.getExamAnswers(studentRow.id)
      .then((fetched) => {
        if (!cancelled) setAnswers(fetched || []);
      })
      .catch((err) => console.warn('Could not load student answers:', err))
      .finally(() => {
        if (!cancelled) setLoadingAnswers(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, studentRow]);

  if (!studentRow) return null;

  const diffFromAverage = Math.round((studentRow.percentage - classSummary.classAveragePercentage) * 10) / 10;
  const enrichedWithAnswers: EnrichedStudentResult = {
    ...studentRow,
    result: {
      ...studentRow.result,
      answers,
    },
  };

  const otherExams = allStudentHistory.filter(
    (h) =>
      h.id !== studentRow.id &&
      ((studentRow.result.student_id && h.result.student_id === studentRow.result.student_id) ||
        (studentRow.studentIdNumber !== 'N/A' && h.studentIdNumber === studentRow.studentIdNumber))
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Student Performance: ${studentRow.studentName}`}
      description={`ID: #${studentRow.studentIdNumber}${studentRow.lrn ? ` • LRN: ${studentRow.lrn}` : ''} • ${studentRow.gradeLevel} • Section: ${studentRow.section}`}
      maxWidth="2xl"
    >
      <div className="space-y-5">
        {/* Top Banner & Export */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-100 dark:bg-brand-900/50 text-brand-800 dark:text-brand-300 flex items-center justify-center font-bold">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {studentRow.quizTitle}
                </span>
                <Badge variant={studentRow.passed ? 'success' : 'danger'} size="sm">
                  {studentRow.passed ? 'PASSED' : 'FAILED'}
                </Badge>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1">
                  <GraduationCap className="w-3.5 h-3.5" />
                  {studentRow.gradeLevel} • {studentRow.section}
                </span>
                <span>•</span>
                <span>Scanned {new Date(studentRow.scannedAt).toLocaleString()}</span>
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => exportIndividualStudentPDF(enrichedWithAnswers, classSummary)}
            leftIcon={<Download className="w-3.5 h-3.5" />}
          >
            Student PDF
          </Button>
        </div>

        {/* Core Score Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center">
          <div className="p-2.5 rounded-xl bg-brand-50/80 dark:bg-brand-950/30 border border-brand-200/80 dark:border-brand-800">
            <span className="text-[10px] font-bold uppercase text-brand-700 dark:text-brand-400">Score</span>
            <p className="text-base font-extrabold text-slate-900 dark:text-slate-100 mt-0.5">
              {studentRow.score}/{studentRow.maxScore}
            </p>
            <span className="text-[10px] text-slate-500">{studentRow.totalItems} items</span>
          </div>

          <div className="p-2.5 rounded-xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800">
            <span className="text-[10px] font-bold uppercase text-blue-700 dark:text-blue-400">Percentage</span>
            <p className="text-base font-extrabold text-blue-900 dark:text-blue-100 mt-0.5">
              {studentRow.percentage}%
            </p>
            <span className="text-[10px] text-slate-500">Pass ≥ {studentRow.passingThreshold}%</span>
          </div>

          <div className="p-2.5 rounded-xl bg-purple-50/80 dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-800">
            <span className="text-[10px] font-bold uppercase text-purple-700 dark:text-purple-400">Eq. Grade</span>
            <p className="text-base font-extrabold text-purple-900 dark:text-purple-100 mt-0.5">
              {studentRow.equivalentGrade.shortLabel}
            </p>
            <span className="text-[10px] text-slate-500 truncate block">{studentRow.equivalentGrade.descriptor}</span>
          </div>

          <div className="p-2.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800">
            <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Correct</span>
            <p className="text-base font-extrabold text-emerald-800 dark:text-emerald-200 mt-0.5">
              {studentRow.correctCount}
            </p>
            <span className="text-[10px] text-emerald-600">
              {studentRow.totalItems > 0 ? Math.round((studentRow.correctCount / studentRow.totalItems) * 100) : 0}% accuracy
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-800">
            <span className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-400">Incorrect</span>
            <p className="text-base font-extrabold text-rose-800 dark:text-rose-200 mt-0.5">
              {studentRow.incorrectCount}
            </p>
            <span className="text-[10px] text-rose-600">
              {studentRow.wrongCount} wrong{studentRow.blankCount > 0 ? ` • ${studentRow.blankCount} blank` : ''}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800">
            <span className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">Class Rank</span>
            <p className="text-base font-extrabold text-amber-900 dark:text-amber-100 mt-0.5">
              #{studentRow.rank}
            </p>
            <span className="text-[10px] text-slate-500">of {classSummary.totalStudents}</span>
          </div>
        </div>

        {/* Comparison vs Class Benchmark */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-brand-700 dark:text-brand-400" />
            <span className="text-slate-600 dark:text-slate-300">
              Class Average: <strong>{classSummary.classAveragePercentage}%</strong>
            </span>
          </div>
          <div className="flex items-center gap-1.5 font-semibold">
            {diffFromAverage >= 0 ? (
              <>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                <span className="text-emerald-600">+{diffFromAverage}% above class average</span>
              </>
            ) : (
              <>
                <TrendingDown className="w-4 h-4 text-rose-600" />
                <span className="text-rose-600">{diffFromAverage}% below class average</span>
              </>
            )}
          </div>
        </div>

        {/* Scanned Image Snapshot if available */}
        {studentRow.result.scanned_image_url && (
          <div>
            <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Scanned Answer Sheet Snapshot
            </h4>
            <div className="max-h-44 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 flex justify-center bg-slate-950">
              <img
                src={studentRow.result.scanned_image_url}
                alt="Scanned Answer Sheet"
                className="h-full object-contain"
              />
            </div>
          </div>
        )}

        {/* Item-by-Item Breakdown */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Item-by-Item Answer Breakdown ({answers.length} items)
            </h4>
            <div className="flex items-center gap-3 text-[10px] text-slate-500">
              <span className="flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Correct
              </span>
              <span className="flex items-center gap-1">
                <XCircle className="w-3 h-3 text-rose-600" /> Incorrect
              </span>
            </div>
          </div>

          {loadingAnswers ? (
            <div className="p-6 text-center text-xs text-slate-400 border border-dashed rounded-xl">
              Loading item responses...
            </div>
          ) : answers.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 border border-dashed rounded-xl">
              No itemized question responses recorded for this scan.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-64 overflow-y-auto pr-1">
              {answers.map((a) => (
                <div
                  key={a.id || a.question_number}
                  className={`p-2.5 rounded-xl border text-xs flex items-center justify-between ${
                    a.is_correct
                      ? 'border-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-950 dark:text-emerald-100'
                      : a.is_blank
                      ? 'border-slate-300 bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                      : 'border-rose-300 bg-rose-50/60 dark:bg-rose-950/20 text-rose-950 dark:text-rose-100'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1 font-bold">
                      <span>Q{a.question_number}</span>
                      <span
                        className={`text-[10px] font-black ${
                          a.is_correct
                            ? 'text-emerald-600'
                            : a.is_blank
                            ? 'text-slate-500'
                            : 'text-rose-600'
                        }`}
                      >
                        {a.is_correct ? '✔' : a.is_blank ? 'Blank' : '✘'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      Ans:{' '}
                      <span className="font-bold">
                        {a.marked_options?.join('') || '—'}
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950/60 px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-700">
                    Key: {a.correct_options?.join('') || '—'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Other Exams Taken by this Student */}
        {otherExams.length > 0 && (
          <div>
            <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
              Other Recorded Exams for This Student ({otherExams.length})
            </h4>
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {otherExams.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-200">{item.quizTitle}</p>
                    <p className="text-[10px] text-slate-400">{new Date(item.scannedAt).toLocaleDateString()}</p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {item.score}/{item.maxScore} ({item.percentage}%)
                    </span>
                    <Badge variant={item.passed ? 'success' : 'danger'} size="sm">
                      {item.passed ? 'PASSED' : 'FAILED'}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
