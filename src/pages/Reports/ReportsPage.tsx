import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Award,
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
  Users,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { db } from '@/services/db';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { AnswerKey, ClassRoom, ExamResult, Quiz, Student } from '@/types/database';
import {
  computeItemAnalysis,
  computeScoreSummary,
  EnrichedStudentResult,
  enrichStudentResults,
  GradeScaleType,
} from '@/lib/analytics';
import {
  exportCompleteReportToExcel,
  exportCompleteReportToPDF,
} from '@/lib/export-utils';
import { SummaryOfScoresTab } from './SummaryOfScoresTab';
import { ItemAnalysisTab } from './ItemAnalysisTab';
import { StudentDataTab } from './StudentDataTab';
import { StudentPerformanceModal } from './StudentPerformanceModal';

type ReportTab = 'summary' | 'item-analysis' | 'student-data';

const GRADE_SCALE_STORAGE_KEY = 'gradescan_preferred_grade_scale';

export const ReportsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as ReportTab) || 'summary';
  const initialQuizParam = searchParams.get('quizId') || '';

  const [activeTab, setActiveTab] = useState<ReportTab>(
    ['summary', 'item-analysis', 'student-data'].includes(initialTab) ? initialTab : 'summary'
  );
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [allResults, setAllResults] = useState<ExamResult[]>([]);
  const [answerKeysByQuiz, setAnswerKeysByQuiz] = useState<Record<string, AnswerKey[]>>({});

  // 'all' is supported on Summary of Scores & Student Data; Item Analysis uses selectedQuizIdForItem
  const [selectedQuizId, setSelectedQuizId] = useState<string>(initialQuizParam || '');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [gradeScale, setGradeScale] = useState<GradeScaleType>(() => {
    const saved = localStorage.getItem(GRADE_SCALE_STORAGE_KEY);
    if (saved === 'deped_transmuted' || saved === 'letter' || saved === 'ph_college') {
      return saved;
    }
    return 'deped_transmuted';
  });

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [inspectingStudent, setInspectingStudent] = useState<EnrichedStudentResult | null>(null);

  const handleGradeScaleChange = (scale: GradeScaleType) => {
    setGradeScale(scale);
    localStorage.setItem(GRADE_SCALE_STORAGE_KEY, scale);
  };

  const handleTabChange = (tab: ReportTab) => {
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    if (tab === 'item-analysis' && selectedQuizId === 'all' && quizzes.length > 0) {
      const preferred = quizzes.find((q) => (q.results_count || 0) > 0) || quizzes[0];
      setSelectedQuizId(preferred.id);
      next.set('quizId', preferred.id);
    }
    setSearchParams(next, { replace: true });
  };

  const loadAllData = useCallback(async (isBackgroundRefresh = false) => {
    try {
      if (isBackgroundRefresh) setRefreshing(true);
      else setLoading(true);

      const [qList, cList, sList, resList] = await Promise.all([
        db.getQuizzes(),
        db.getClasses(),
        db.getStudents(),
        db.getExamResults(),
      ]);

      setQuizzes(qList);
      setClasses(cList);
      setStudents(sList);
      setAllResults(resList);
      setAnswerKeysByQuiz({});
      setLastUpdatedAt(new Date());

      setSelectedQuizId((prev) => {
        if (prev && (prev === 'all' || qList.some((q) => q.id === prev))) {
          return prev;
        }
        if (initialQuizParam && qList.some((q) => q.id === initialQuizParam)) {
          return initialQuizParam;
        }
        const withResults = qList.find((q) => resList.some((r) => r.quiz_id === q.id));
        return withResults?.id || qList[0]?.id || 'all';
      });
    } catch (err) {
      console.error('Failed loading reports analytics data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [initialQuizParam]);

  useEffect(() => {
    loadAllData(false);

    const handleReactiveRefresh = () => {
      loadAllData(true);
    };

    window.addEventListener('gradescan:result_saved', handleReactiveRefresh);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadAllData(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Optional Supabase Realtime subscription so external/mobile uploads auto-refresh reports
    let channel: ReturnType<typeof supabase.channel> | null = null;
    if (isSupabaseConfigured) {
      channel = supabase
        .channel('gradescan-reports-realtime')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'exam_results' },
          () => {
            loadAllData(true);
          }
        )
        .subscribe();
    }

    return () => {
      window.removeEventListener('gradescan:result_saved', handleReactiveRefresh);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [loadAllData]);

  // Ensure answer keys are loaded for whichever quiz is active in Item Analysis
  const effectiveItemQuiz = useMemo(() => {
    if (selectedQuizId && selectedQuizId !== 'all') {
      return quizzes.find((q) => q.id === selectedQuizId) || null;
    }
    if (activeTab === 'item-analysis' && quizzes.length > 0) {
      return quizzes.find((q) => allResults.some((r) => r.quiz_id === q.id)) || quizzes[0];
    }
    return null;
  }, [selectedQuizId, quizzes, activeTab, allResults]);

  useEffect(() => {
    if (!effectiveItemQuiz) return;
    if (answerKeysByQuiz[effectiveItemQuiz.id]) return;

    db.getAnswerKeys(effectiveItemQuiz.id)
      .then((keys) => {
        setAnswerKeysByQuiz((prev) => ({
          ...prev,
          [effectiveItemQuiz.id]: keys,
        }));
      })
      .catch((err) => console.warn('Could not load answer keys:', err));
  }, [effectiveItemQuiz, answerKeysByQuiz]);

  // Enrich all results with student, grade level, section, rank, and equivalent grade
  const allEnrichedResults = useMemo(
    () => enrichStudentResults(allResults, students, classes, quizzes, gradeScale),
    [allResults, students, classes, quizzes, gradeScale]
  );

  // Helper to resolve student record even when matched via student_number or LRN
  const findStudentForResult = useCallback(
    (r: ExamResult): Student | undefined => {
      return (
        (r.student_id ? students.find((s) => s.id === r.student_id) : undefined) ||
        (r.raw_student_number
          ? students.find((s) => s.student_number?.trim() === r.raw_student_number?.trim())
          : undefined) ||
        (r.raw_lrn
          ? students.find((s) => s.lrn?.trim() === r.raw_lrn?.trim())
          : undefined) ||
        r.student
      );
    },
    [students]
  );

  // Scoped results by selected Quiz and optional Class filter
  const scopedEnrichedResults = useMemo(() => {
    const filteredRaw = allResults.filter((r) => {
      if (selectedQuizId && selectedQuizId !== 'all' && r.quiz_id !== selectedQuizId) {
        return false;
      }
      if (selectedClassFilter !== 'all') {
        const quizObj = quizzes.find((q) => q.id === r.quiz_id);
        const stuObj = findStudentForResult(r);
        const matchesQuizClass = quizObj?.class_id === selectedClassFilter;
        const matchesStudentClass = stuObj?.classes?.some((c) => c.id === selectedClassFilter);
        if (!matchesQuizClass && !matchesStudentClass) return false;
      }
      return true;
    });

    return enrichStudentResults(filteredRaw, students, classes, quizzes, gradeScale);
  }, [allResults, selectedQuizId, selectedClassFilter, quizzes, students, classes, gradeScale, findStudentForResult]);

  const selectedQuiz = useMemo(
    () => (selectedQuizId && selectedQuizId !== 'all' ? quizzes.find((q) => q.id === selectedQuizId) || null : null),
    [selectedQuizId, quizzes]
  );

  const scoreSummary = useMemo(
    () => computeScoreSummary(scopedEnrichedResults, selectedQuiz),
    [scopedEnrichedResults, selectedQuiz]
  );

  const itemAnalysis = useMemo(() => {
    if (!effectiveItemQuiz) return null;
    const keys = answerKeysByQuiz[effectiveItemQuiz.id] || [];
    const scopedRawForQuiz = allResults.filter((r) => {
      if (r.quiz_id !== effectiveItemQuiz.id) return false;
      if (selectedClassFilter !== 'all') {
        const stuObj = findStudentForResult(r);
        const matchesQuizClass = effectiveItemQuiz.class_id === selectedClassFilter;
        const matchesStudentClass = stuObj?.classes?.some((c) => c.id === selectedClassFilter);
        if (!matchesQuizClass && !matchesStudentClass) return false;
      }
      return true;
    });
    return computeItemAnalysis(effectiveItemQuiz, scopedRawForQuiz, keys);
  }, [effectiveItemQuiz, answerKeysByQuiz, allResults, selectedClassFilter, findStudentForResult]);

  const reportTitle = selectedQuiz
    ? selectedQuiz.title
    : selectedClassFilter !== 'all'
    ? classes.find((c) => c.id === selectedClassFilter)?.name || 'Class Assessment Summary'
    : 'All Examinations';

  const activeClassLabel =
    selectedClassFilter !== 'all'
      ? classes.find((c) => c.id === selectedClassFilter)?.name || 'Selected Class'
      : selectedQuiz?.class_name || 'All Classes';

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadFullPDF = (focus: 'all' | 'summary' | 'item-analysis' | 'student-data' = 'all', customRows?: EnrichedStudentResult[]) => {
    exportCompleteReportToPDF({
      title: reportTitle,
      className: activeClassLabel,
      examDate: selectedQuiz?.exam_date || new Date().toLocaleDateString(),
      summary: scoreSummary,
      analysis: itemAnalysis,
      rows: customRows || scopedEnrichedResults,
      sectionFocus: focus,
    });
  };

  const tabs: { id: ReportTab; label: string; icon: React.FC<{ className?: string }>; count?: string | number }[] = [
    {
      id: 'summary',
      label: 'Summary of Scores',
      icon: Award,
      count: scopedEnrichedResults.length,
    },
    {
      id: 'item-analysis',
      label: 'Item Analysis',
      icon: BarChart3,
      count: itemAnalysis ? itemAnalysis.totalItems : undefined,
    },
    {
      id: 'student-data',
      label: 'Student Data Information',
      icon: Users,
      count: scopedEnrichedResults.length,
    },
  ];

  return (
    <div id="printable-report" className="space-y-6 max-w-7xl mx-auto">
      {/* Print-Only Header */}
      <div className="hidden print:block border-b-2 border-teal-700 pb-3 mb-4">
        <h1 className="text-xl font-bold text-slate-900">GradeScan — Examination Analytics Report</h1>
        <p className="text-xs text-slate-600 mt-1">
          Exam: {reportTitle} | Class: {activeClassLabel} | Section View: {tabs.find((t) => t.id === activeTab)?.label} | Printed: {new Date().toLocaleString()}
        </p>
      </div>

      {/* Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-brand-700 dark:text-brand-400" />
            Reports &amp; Examination Analytics
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time Summary of Scores, Psychometric Item Analysis, and Student Data Information powered by your scanned exam results.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadAllData(true)}
            isLoading={refreshing}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            title={lastUpdatedAt ? `Last synced: ${lastUpdatedAt.toLocaleTimeString()}` : 'Refresh data'}
          >
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrint}
            leftIcon={<Printer className="w-3.5 h-3.5" />}
          >
            Print
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportCompleteReportToExcel(scoreSummary, itemAnalysis, scopedEnrichedResults, reportTitle)}
            leftIcon={<FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />}
          >
            Complete Excel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => handleDownloadFullPDF('all')}
            leftIcon={<Download className="w-3.5 h-3.5" />}
          >
            Complete PDF
          </Button>
        </div>
      </div>

      {/* Exam & Class Selector + Tab Bar */}
      <Card className="no-print">
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Exam:</span>
                <select
                  value={selectedQuizId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedQuizId(val);
                    const next = new URLSearchParams(searchParams);
                    next.set('quizId', val);
                    setSearchParams(next, { replace: true });
                  }}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-bold focus:ring-2 focus:ring-brand-500 max-w-xs"
                >
                  {activeTab !== 'item-analysis' && (
                    <option value="all">All Exams ({allResults.length} results)</option>
                  )}
                  {quizzes.length === 0 && <option value="">No quizzes created</option>}
                  {quizzes.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title} ({q.total_questions} items)
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Class / Section:</span>
                <select
                  value={selectedClassFilter}
                  onChange={(e) => setSelectedClassFilter(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-medium focus:ring-2 focus:ring-brand-500"
                >
                  <option value="all">All Classes</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}{c.section ? ` (${c.section})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span>
                Records: <strong className="text-slate-900 dark:text-slate-100">{scopedEnrichedResults.length}</strong>
              </span>
              <span>
                Avg: <strong className="text-brand-700 dark:text-brand-400">{scoreSummary.classAveragePercentage}%</strong>
              </span>
              <span>
                Pass Rate: <strong className="text-emerald-600">{scoreSummary.passingRate}%</strong>
              </span>
              {lastUpdatedAt && (
                <Badge variant="teal" size="sm">
                  Live • {lastUpdatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Badge>
              )}
            </div>
          </div>

          {/* 3-Feature Navigation Tabs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`flex items-center justify-between px-4 py-2.5 rounded-xl text-xs font-semibold transition-all border ${
                    isActive
                      ? 'bg-brand-700 text-white border-brand-700 shadow-sm shadow-brand-700/20'
                      : 'bg-slate-50/70 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:border-brand-400 hover:bg-brand-50/40 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-teal-100' : 'text-brand-700 dark:text-brand-400'}`} />
                    <span>{tab.label}</span>
                  </span>
                  {tab.count !== undefined && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Main Content Body */}
      {loading ? (
        <Card className="p-12 text-center">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-500">
            <RefreshCw className="w-4 h-4 animate-spin text-brand-700" />
            Loading examination data &amp; computing analytics...
          </div>
        </Card>
      ) : quizzes.length === 0 && allResults.length === 0 ? (
        <Card className="text-center py-12 px-6">
          <CardContent className="space-y-3">
            <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 mx-auto flex items-center justify-center text-slate-400">
              <FileText className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No examination data available yet
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Create a quiz and scan or upload student answer sheets to generate Summary of Scores, Item Analysis, and Student Data Information.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {activeTab === 'summary' && (
            <SummaryOfScoresTab
              summary={scoreSummary}
              rows={scopedEnrichedResults}
              reportTitle={reportTitle}
              onInspectStudent={(row) => setInspectingStudent(row)}
              onExportPDF={() => handleDownloadFullPDF('summary')}
            />
          )}

          {activeTab === 'item-analysis' && (
            <ItemAnalysisTab
              analysis={itemAnalysis}
              onExportPDF={() => handleDownloadFullPDF('item-analysis')}
            />
          )}

          {activeTab === 'student-data' && (
            <StudentDataTab
              rows={scopedEnrichedResults}
              reportTitle={reportTitle}
              gradeScale={gradeScale}
              onGradeScaleChange={handleGradeScaleChange}
              onInspectStudent={(row) => setInspectingStudent(row)}
              onExportPDF={(filteredRows) => handleDownloadFullPDF('student-data', filteredRows)}
            />
          )}
        </>
      )}

      {/* Individual Student Performance Detail Modal */}
      <StudentPerformanceModal
        isOpen={Boolean(inspectingStudent)}
        onClose={() => setInspectingStudent(null)}
        studentRow={inspectingStudent}
        classSummary={scoreSummary}
        allStudentHistory={allEnrichedResults}
      />
    </div>
  );
};
