import React, { useMemo, useState, useEffect } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  Layers,
  PieChart as PieChartIcon,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ChoiceKey, ItemAnalysisRow, ItemAnalysisSummary } from '@/lib/analytics';
import {
  exportFullItemAnalysisToCSV,
  exportFullItemAnalysisToExcel,
} from '@/lib/export-utils';

interface ItemAnalysisTabProps {
  analysis: ItemAnalysisSummary | null;
  onExportPDF: () => void;
}

type ItemFilter = 'all' | 'effective' | 'ineffective' | 'easy' | 'average' | 'difficult';

export const ItemAnalysisTab: React.FC<ItemAnalysisTabProps> = ({ analysis, onExportPDF }) => {
  const [selectedQuestionNumber, setSelectedQuestionNumber] = useState<number>(1);
  const [filterMode, setFilterMode] = useState<ItemFilter>('all');

  useEffect(() => {
    if (analysis && analysis.items.length > 0) {
      setSelectedQuestionNumber(analysis.items[0].questionNumber);
    }
  }, [analysis?.quizId]);

  const filteredItems = useMemo(() => {
    if (!analysis) return [];
    return analysis.items.filter((item) => {
      switch (filterMode) {
        case 'effective':
          return item.effectivenessStatus === 'Effective';
        case 'ineffective':
          return item.effectivenessStatus === 'Ineffective';
        case 'easy':
          return item.difficultyInterpretation === 'Easy';
        case 'average':
          return item.difficultyInterpretation === 'Average';
        case 'difficult':
          return item.difficultyInterpretation === 'Difficult';
        default:
          return true;
      }
    });
  }, [analysis, filterMode]);

  if (!analysis) {
    return (
      <Card className="text-center py-12 px-6">
        <CardContent className="space-y-3">
          <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 mx-auto flex items-center justify-center text-slate-400">
            <BarChart3 className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Select a specific exam to view Item Analysis
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Item Analysis evaluates each test question individually (Difficulty Index, Discrimination Index, and Effectiveness). Please choose an exam from the selector above.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (analysis.papersWithItemDataCount === 0) {
    return (
      <Card className="text-center py-12 px-6">
        <CardContent className="space-y-3">
          <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 mx-auto flex items-center justify-center text-slate-400">
            <BarChart3 className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No student answer sheets graded yet for &ldquo;{analysis.quizTitle}&rdquo;
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Once student answer sheets are scanned or uploaded for this exam, every question will be automatically analyzed from real student responses.
          </p>
        </CardContent>
      </Card>
    );
  }

  const selectedQuestion: ItemAnalysisRow =
    analysis.items.find((i) => i.questionNumber === selectedQuestionNumber) || analysis.items[0];

  const choiceKeys: ChoiceKey[] =
    analysis.optionsPerQuestion === 2
      ? ['A', 'B']
      : analysis.optionsPerQuestion === 5
      ? ['A', 'B', 'C', 'D', 'E']
      : ['A', 'B', 'C', 'D'];

  const choiceChartData = selectedQuestion
    ? [
        ...choiceKeys.map((key) => ({
          choice: analysis.optionsPerQuestion === 2 ? (key === 'A' ? 'True (A)' : 'False (B)') : `Option ${key}`,
          key,
          count: selectedQuestion.choiceCounts[key],
          upperCount: selectedQuestion.upperChoiceCounts[key],
          lowerCount: selectedQuestion.lowerChoiceCounts[key],
          isCorrect: selectedQuestion.correctOptions.includes(key),
        })),
        {
          choice: 'Blank',
          key: 'Blank',
          count: selectedQuestion.blankCount,
          upperCount: 0,
          lowerCount: 0,
          isCorrect: false,
        },
      ]
    : [];

  const ineffectiveItems = analysis.items.filter((i) => i.effectivenessStatus === 'Ineffective');
  const effectiveItems = analysis.items.filter((i) => i.effectivenessStatus === 'Effective');

  const getDifficultyBadgeVariant = (interp: ItemAnalysisRow['difficultyInterpretation']) => {
    if (interp === 'Easy') return 'success';
    if (interp === 'Average') return 'info';
    if (interp === 'Difficult') return 'danger';
    return 'default';
  };

  const getDiscriminationBadgeVariant = (interp: ItemAnalysisRow['discriminationInterpretation']) => {
    if (interp === 'Very Good' || interp === 'Good') return 'success';
    if (interp === 'Fair') return 'warning';
    if (interp === 'Poor' || interp === 'Defective (Negative)') return 'danger';
    return 'default';
  };

  return (
    <div className="space-y-6">
      {/* Header Banner + Actions */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {analysis.quizTitle}
                </span>
                <Badge variant="teal" size="sm">
                  {analysis.papersWithItemDataCount} Graded Paper{analysis.papersWithItemDataCount === 1 ? '' : 's'}
                </Badge>
                <Badge variant="outline" size="sm">
                  {analysis.upperLowerMethodLabel}
                </Badge>
              </div>
              <p className="text-[11px] text-slate-500">
                All Difficulty (p = R/N) and Discrimination (D = (Ru − Rl)/n) indices are computed directly from actual recorded student responses.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => exportFullItemAnalysisToCSV(analysis)}
                leftIcon={<Download className="w-3.5 h-3.5" />}
              >
                CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => exportFullItemAnalysisToExcel(analysis)}
                leftIcon={<FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />}
              >
                Excel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={onExportPDF}
                leftIcon={<FileText className="w-3.5 h-3.5" />}
              >
                PDF Item Analysis
              </Button>
            </div>
          </div>

          {(analysis.papersMissingItemDataCount > 0 || analysis.missingKeyCount > 0) && (
            <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 flex flex-wrap items-center gap-3">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                {analysis.missingKeyCount > 0 && (
                  <>
                    <strong>{analysis.missingKeyCount}</strong> item(s) are missing an answer key.{' '}
                  </>
                )}
                {analysis.papersMissingItemDataCount > 0 && (
                  <>
                    <strong>{analysis.papersMissingItemDataCount}</strong> graded paper(s) lack itemized question answers and are excluded from item-level counts.
                  </>
                )}
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Psychometric Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Mean Difficulty Index (p)</p>
          <p className="text-2xl font-extrabold text-brand-700 dark:text-brand-400 mt-1">
            {analysis.averageDifficultyIndex !== null ? analysis.averageDifficultyIndex.toFixed(2) : 'N/A'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Easy: <strong>{analysis.easyCount}</strong> • Avg: <strong>{analysis.averageCount}</strong> • Diff: <strong>{analysis.difficultCount}</strong>
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Mean Discrimination Index (D)</p>
          <p className="text-2xl font-extrabold text-blue-700 dark:text-blue-400 mt-1">
            {analysis.averageDiscriminationIndex !== null
              ? analysis.averageDiscriminationIndex.toFixed(2)
              : 'N/A'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {analysis.papersWithItemDataCount < 2
              ? 'Need ≥ 2 graded papers for D'
              : `Ideal target: D ≥ 0.30 (Acceptable ≥ 0.20)`}
          </p>
        </Card>

        <Card className="p-4 border-emerald-200/70 dark:border-emerald-800/50">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Effective Questions</p>
              <p className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-1">
                {analysis.effectiveCount}
                <span className="text-sm font-semibold text-slate-400"> / {analysis.totalItems}</span>
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Valid difficulty &amp; discrimination (D ≥ 0.20)
              </p>
            </div>
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
          </div>
        </Card>

        <Card className="p-4 border-rose-200/70 dark:border-rose-800/50">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-rose-700 dark:text-rose-400">Ineffective Questions</p>
              <p className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">
                {analysis.ineffectiveCount}
                <span className="text-sm font-semibold text-slate-400"> / {analysis.totalItems}</span>
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Poor/negative D or extreme difficulty
              </p>
            </div>
            <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
          </div>
        </Card>
      </div>

      {/* Charts Row: Difficulty Index & Discrimination Index */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Difficulty Index Chart */}
        <Card>
          <CardHeader>
            <CardTitle>Difficulty Index per Item (% Correct)</CardTitle>
            <p className="text-xs text-slate-500">
              Click any bar to inspect option distribution • Difficult (&lt;0.25), Average (0.25–0.75), Easy (&gt;0.75)
            </p>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analysis.items}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                  onClick={(e) => {
                    if (e && e.activePayload && e.activePayload.length > 0) {
                      setSelectedQuestionNumber(e.activePayload[0].payload.questionNumber);
                    }
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="questionNumber" tick={{ fontSize: 10 }} tickFormatter={(v) => `Q${v}`} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} unit="%" />
                  <Tooltip
                    formatter={(val: any, _name: any, item: any) => [
                      `${val}% (p = ${item.payload.difficultyIndex?.toFixed(2) ?? 'N/A'}) — ${item.payload.difficultyInterpretation}`,
                      `Correct: ${item.payload.correctCount}/${item.payload.totalResponses}`,
                    ]}
                    labelFormatter={(lbl) => `Question ${lbl}`}
                    contentStyle={{ borderRadius: 8, fontSize: 12, border: '1px solid #e2e8f0' }}
                  />
                  <ReferenceLine y={75} stroke="#10b981" strokeDasharray="3 3" />
                  <ReferenceLine y={25} stroke="#f43f5e" strokeDasharray="3 3" />
                  <Bar dataKey="correctPercentage" radius={[4, 4, 0, 0]} cursor="pointer">
                    {analysis.items.map((entry) => (
                      <Cell
                        key={`diff-${entry.questionNumber}`}
                        fill={
                          entry.questionNumber === selectedQuestionNumber
                            ? '#0f766e'
                            : entry.difficultyInterpretation === 'Difficult'
                            ? '#f43f5e'
                            : entry.difficultyInterpretation === 'Easy'
                            ? '#10b981'
                            : '#0d9488'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Discrimination Index Chart */}
        <Card>
          <CardHeader>
            <CardTitle>Discrimination Index (D) per Item</CardTitle>
            <p className="text-xs text-slate-500">
              Measures how well each item separates upper vs. lower scorers (Effective ≥ 0.20)
            </p>
          </CardHeader>
          <CardContent>
            {analysis.papersWithItemDataCount < 2 ? (
              <div className="h-64 flex items-center justify-center text-xs text-slate-400 border border-dashed rounded-xl">
                At least 2 graded papers are required to chart Discrimination Index.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analysis.items}
                    margin={{ top: 10, right: 10, left: -16, bottom: 0 }}
                    onClick={(e) => {
                      if (e && e.activePayload && e.activePayload.length > 0) {
                        setSelectedQuestionNumber(e.activePayload[0].payload.questionNumber);
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="questionNumber" tick={{ fontSize: 10 }} tickFormatter={(v) => `Q${v}`} />
                    <YAxis domain={[-1, 1]} tick={{ fontSize: 10 }} />
                    <Tooltip
                      formatter={(val: any, _name: any, item: any) => [
                        `D = ${Number(val).toFixed(2)} (${item.payload.discriminationInterpretation})`,
                        `Upper: ${item.payload.upperCorrectCount}/${item.payload.upperGroupSize} | Lower: ${item.payload.lowerCorrectCount}/${item.payload.lowerGroupSize}`,
                      ]}
                      labelFormatter={(lbl) => `Question ${lbl}`}
                      contentStyle={{ borderRadius: 8, fontSize: 12, border: '1px solid #e2e8f0' }}
                    />
                    <ReferenceLine y={0} stroke="#64748b" />
                    <ReferenceLine
                      y={0.2}
                      stroke="#f59e0b"
                      strokeDasharray="4 4"
                      label={{ value: 'Min Effective (0.20)', position: 'insideTopRight', fontSize: 10, fill: '#d97706' }}
                    />
                    <Bar dataKey="discriminationIndex" radius={[4, 4, 0, 0]} cursor="pointer">
                      {analysis.items.map((entry) => (
                        <Cell
                          key={`disc-${entry.questionNumber}`}
                          fill={
                            entry.effectivenessStatus === 'Effective'
                              ? '#10b981'
                              : (entry.discriminationIndex ?? 0) < 0
                              ? '#e11d48'
                              : '#f59e0b'
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Selected Question Distractor Analysis + Effective/Ineffective Callouts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <Card className="h-full">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <PieChartIcon className="w-4 h-4 text-brand-700" />
                    Option Distribution: Question {selectedQuestion?.questionNumber}
                  </CardTitle>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Key: <strong className="text-emerald-600">{selectedQuestion?.correctOptionLabel}</strong> •{' '}
                    Difficulty: <strong>{selectedQuestion?.difficultyIndex?.toFixed(2) ?? 'N/A'}</strong> ({selectedQuestion?.difficultyInterpretation}) •{' '}
                    Discrimination: <strong>{selectedQuestion?.discriminationIndex?.toFixed(2) ?? 'N/A'}</strong> ({selectedQuestion?.discriminationInterpretation})
                  </p>
                </div>
                <select
                  value={selectedQuestionNumber}
                  onChange={(e) => setSelectedQuestionNumber(Number(e.target.value))}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-bold"
                >
                  {analysis.items.map((st) => (
                    <option key={st.questionNumber} value={st.questionNumber}>
                      Q{st.questionNumber} — p:{st.difficultyIndex?.toFixed(2) ?? 'N/A'} | D:{st.discriminationIndex?.toFixed(2) ?? 'N/A'} ({st.effectivenessStatus})
                    </option>
                  ))}
                </select>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={choiceChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="choice" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip
                      formatter={(val: any, _name: any, item: any) => [
                        `${val} student(s) (Upper: ${item.payload.upperCount}, Lower: ${item.payload.lowerCount})`,
                        item.payload.isCorrect ? 'Correct Key' : 'Distractor',
                      ]}
                      contentStyle={{ borderRadius: 8, fontSize: 12, border: '1px solid #e2e8f0' }}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                      {choiceChartData.map((entry, idx) => (
                        <Cell
                          key={`choice-${idx}`}
                          fill={entry.isCorrect ? '#10b981' : entry.key === 'Blank' ? '#94a3b8' : '#0d9488'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {selectedQuestion && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                    selectedQuestion.effectivenessStatus === 'Effective'
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : selectedQuestion.effectivenessStatus === 'Ineffective'
                      ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                      : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Q{selectedQuestion.questionNumber} Assessment ({selectedQuestion.effectivenessStatus}): </span>
                    <span>{selectedQuestion.effectivenessReason}</span>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Effective vs Ineffective Highlights */}
        <div className="lg:col-span-5 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2 text-rose-700 dark:text-rose-400">
                <AlertTriangle className="w-4 h-4 text-rose-500" />
                Ineffective Questions Requiring Review ({ineffectiveItems.length})
              </CardTitle>
            </CardHeader>
            <div className="p-4 space-y-2 max-h-52 overflow-y-auto">
              {ineffectiveItems.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-4">
                  No ineffective questions detected!
                </p>
              ) : (
                ineffectiveItems.slice(0, 8).map((item) => (
                  <div
                    key={item.questionNumber}
                    onClick={() => setSelectedQuestionNumber(item.questionNumber)}
                    className={`p-2.5 rounded-xl border cursor-pointer transition-all text-xs ${
                      selectedQuestionNumber === item.questionNumber
                        ? 'border-rose-400 bg-rose-50/70 dark:bg-rose-950/40'
                        : 'border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        Question {item.questionNumber} (Key: {item.correctOptionLabel})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" size="sm">p={item.difficultyIndex?.toFixed(2) ?? '—'}</Badge>
                        <Badge variant="danger" size="sm">D={item.discriminationIndex?.toFixed(2) ?? '—'}</Badge>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{item.effectivenessReason}</p>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                Top Effective Questions ({effectiveItems.length})
              </CardTitle>
            </CardHeader>
            <div className="p-4 space-y-2 max-h-52 overflow-y-auto">
              {effectiveItems.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-4">
                  {analysis.papersWithItemDataCount < 2
                    ? 'Need at least 2 graded papers to identify effective questions.'
                    : 'No items met the effective criteria yet.'}
                </p>
              ) : (
                [...effectiveItems]
                  .sort((a, b) => (b.discriminationIndex ?? 0) - (a.discriminationIndex ?? 0))
                  .slice(0, 6)
                  .map((item) => (
                    <div
                      key={item.questionNumber}
                      onClick={() => setSelectedQuestionNumber(item.questionNumber)}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-all text-xs flex items-center justify-between ${
                        selectedQuestionNumber === item.questionNumber
                          ? 'border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/40'
                          : 'border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div>
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          Question {item.questionNumber}
                        </span>
                        <span className="text-[11px] text-slate-500 block">
                          {item.correctPercentage}% correct • {item.difficultyInterpretation}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" size="sm">p={item.difficultyIndex?.toFixed(2)}</Badge>
                        <Badge variant="success" size="sm">D={item.discriminationIndex?.toFixed(2)}</Badge>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* Complete Item Analysis Table */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Layers className="w-5 h-5 text-brand-700" />
                Complete Question-by-Question Item Analysis Table
              </CardTitle>
              <p className="text-xs text-slate-500 mt-0.5">
                Showing {filteredItems.length} of {analysis.totalItems} test items
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 no-print">
              {(
                [
                  { id: 'all', label: `All (${analysis.items.length})` },
                  { id: 'effective', label: `Effective (${analysis.effectiveCount})` },
                  { id: 'ineffective', label: `Ineffective (${analysis.ineffectiveCount})` },
                  { id: 'easy', label: `Easy (${analysis.easyCount})` },
                  { id: 'average', label: `Average (${analysis.averageCount})` },
                  { id: 'difficult', label: `Difficult (${analysis.difficultCount})` },
                ] as { id: ItemFilter; label: string }[]
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilterMode(chip.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all border ${
                    filterMode === chip.id
                      ? 'bg-brand-700 text-white border-brand-700'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 uppercase tracking-wider font-semibold">
              <tr>
                <th className="px-3.5 py-3">Item #</th>
                <th className="px-3 py-3">Key</th>
                <th className="px-3 py-3">Correct</th>
                <th className="px-3 py-3">Incorrect</th>
                <th className="px-3 py-3">% Correct</th>
                <th className="px-3 py-3">% Incorrect</th>
                <th className="px-3 py-3">Difficulty Index</th>
                <th className="px-3 py-3">Difficulty</th>
                <th className="px-3 py-3">Discrimination Index</th>
                <th className="px-3 py-3">Discrimination</th>
                <th className="px-3.5 py-3">Effectiveness</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
              {filteredItems.map((st) => (
                <tr
                  key={st.questionNumber}
                  onClick={() => setSelectedQuestionNumber(st.questionNumber)}
                  title={st.effectivenessReason}
                  className={`hover:bg-brand-50/40 dark:hover:bg-brand-950/20 cursor-pointer transition-colors ${
                    selectedQuestionNumber === st.questionNumber
                      ? 'bg-brand-50/70 dark:bg-brand-950/40'
                      : ''
                  }`}
                >
                  <td className="px-3.5 py-3 font-bold text-slate-900 dark:text-slate-100">
                    Q{st.questionNumber}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-flex min-w-[24px] h-6 px-1.5 rounded font-bold items-center justify-center text-xs ${
                        st.hasMissingKey
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                          : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                      }`}
                    >
                      {st.correctOptionLabel}
                    </span>
                  </td>
                  <td className="px-3 py-3 font-bold text-emerald-600">{st.correctCount}</td>
                  <td className="px-3 py-3">
                    <span className="font-bold text-rose-600">{st.incorrectCount}</span>
                    {st.missingAnswerCount > 0 && (
                      <span className="block text-[10px] text-amber-600">
                        ({st.missingAnswerCount} missing)
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-slate-800 dark:text-slate-200">{st.correctPercentage}%</td>
                  <td className="px-3 py-3 text-slate-600 dark:text-slate-400">{st.incorrectPercentage}%</td>
                  <td className="px-3 py-3 font-mono font-bold text-slate-900 dark:text-slate-100">
                    {st.difficultyIndex !== null ? st.difficultyIndex.toFixed(2) : 'N/A'}
                  </td>
                  <td className="px-3 py-3">
                    <Badge variant={getDifficultyBadgeVariant(st.difficultyInterpretation)} size="sm">
                      {st.difficultyInterpretation}
                    </Badge>
                  </td>
                  <td className="px-3 py-3 font-mono font-bold text-slate-900 dark:text-slate-100">
                    {st.discriminationIndex !== null ? st.discriminationIndex.toFixed(2) : 'N/A'}
                  </td>
                  <td className="px-3 py-3">
                    <Badge variant={getDiscriminationBadgeVariant(st.discriminationInterpretation)} size="sm">
                      {st.discriminationInterpretation}
                    </Badge>
                  </td>
                  <td className="px-3.5 py-3">
                    <div className="space-y-0.5">
                      <Badge
                        variant={
                          st.effectivenessStatus === 'Effective'
                            ? 'success'
                            : st.effectivenessStatus === 'Ineffective'
                            ? 'danger'
                            : 'default'
                        }
                        size="sm"
                      >
                        {st.effectivenessStatus}
                      </Badge>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Psychometric Formula & Interpretation Reference Legend */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] text-slate-500 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <strong className="text-slate-700 dark:text-slate-300 block mb-0.5">Difficulty Index (p = R / N)</strong>
            <span>&gt; 0.75: Easy • 0.25 – 0.75: Average • &lt; 0.25: Difficult</span>
          </div>
          <div>
            <strong className="text-slate-700 dark:text-slate-300 block mb-0.5">Discrimination Index (D = (Ru − Rl) / n)</strong>
            <span>≥ 0.40: Very Good • 0.30–0.39: Good • 0.20–0.29: Fair • 0.00–0.19: Poor • &lt; 0: Defective</span>
          </div>
          <div>
            <strong className="text-slate-700 dark:text-slate-300 block mb-0.5">Effectiveness Criteria</strong>
            <span>Effective when D ≥ 0.20 and 0.15 ≤ p ≤ 0.90; otherwise flagged as Ineffective for review.</span>
          </div>
        </div>
      </Card>
    </div>
  );
};
