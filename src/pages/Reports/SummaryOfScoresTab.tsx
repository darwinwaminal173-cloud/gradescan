import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  ListChecks,
  Percent,
  TrendingDown,
  TrendingUp,
  Users,
  XCircle,
  ArrowUpDown,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  CartesianGrid,
  Cell,
  PieChart,
  Pie,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EnrichedStudentResult, ScoreSummaryMetrics } from '@/lib/analytics';
import {
  exportSummaryOfScoresToCSV,
  exportSummaryOfScoresToExcel,
} from '@/lib/export-utils';

interface SummaryOfScoresTabProps {
  summary: ScoreSummaryMetrics;
  rows: EnrichedStudentResult[];
  reportTitle: string;
  onInspectStudent: (row: EnrichedStudentResult) => void;
  onExportPDF: () => void;
}

type SortField = 'rank' | 'name' | 'score' | 'percentage' | 'status';

export const SummaryOfScoresTab: React.FC<SummaryOfScoresTabProps> = ({
  summary,
  rows,
  reportTitle,
  onInspectStudent,
  onExportPDF,
}) => {
  const [sortField, setSortField] = useState<SortField>('rank');
  const [sortAsc, setSortAsc] = useState<boolean>(true);

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'rank':
          cmp = a.rank - b.rank;
          break;
        case 'name':
          cmp = a.studentName.localeCompare(b.studentName);
          break;
        case 'score':
          cmp = a.score - b.score;
          break;
        case 'percentage':
          cmp = a.percentage - b.percentage;
          break;
        case 'status':
          cmp = Number(a.passed) - Number(b.passed);
          break;
      }
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  }, [rows, sortField, sortAsc]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(field === 'rank' || field === 'name');
    }
  };

  // Individual score chart data (ordered highest to lowest, capped cleanly for readability or scrollable)
  const studentChartData = useMemo(() => {
    return [...rows]
      .sort((a, b) => b.percentage - a.percentage)
      .slice(0, 35)
      .map((r) => ({
        name:
          r.studentName.length > 14
            ? `${r.studentName.split(',')[0]} (#${r.studentIdNumber})`
            : r.studentName,
        fullName: r.studentName,
        percentage: r.percentage,
        score: `${r.score}/${r.maxScore}`,
        passed: r.passed,
      }));
  }, [rows]);

  if (rows.length === 0) {
    return (
      <Card className="text-center py-12 px-6">
        <CardContent className="space-y-3">
          <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 mx-auto flex items-center justify-center text-slate-400">
            <Award className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No exam scores recorded for this selection
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Scan or upload student answer sheets in <strong>Scan Papers</strong> to automatically populate the Summary of Scores, charts, and class performance metrics.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Overall Class Performance Banner + Quick Export */}
      <Card className="border-brand-200/70 dark:border-brand-800/60 bg-gradient-to-r from-brand-50/70 via-white to-emerald-50/50 dark:from-brand-950/30 dark:via-slate-900 dark:to-emerald-950/20">
        <CardContent className="p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wider text-brand-700 dark:text-brand-400">
                Overall Class Performance
              </span>
              <Badge variant={summary.overallPerformanceTier.variant} size="md">
                {summary.overallPerformanceTier.label}
              </Badge>
            </div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {summary.overallPerformanceTier.description}
            </p>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400 pt-0.5">
              <span>
                Median: <strong className="text-slate-800 dark:text-slate-200">{summary.medianPercentage}%</strong>
              </span>
              <span>
                Std. Dev: <strong className="text-slate-800 dark:text-slate-200">±{summary.stdDevPercentage}%</strong>
              </span>
              <span>
                Passing Cutoff: <strong className="text-slate-800 dark:text-slate-200">{summary.passingThreshold}%</strong>
              </span>
              <span>
                Score Spread: <strong className="text-slate-800 dark:text-slate-200">{summary.lowestPercentage}% – {summary.highestPercentage}%</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportSummaryOfScoresToCSV(summary, sortedRows, reportTitle)}
              leftIcon={<Download className="w-3.5 h-3.5" />}
            >
              CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportSummaryOfScoresToExcel(summary, sortedRows, reportTitle)}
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
              PDF Summary
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 8 KPI Cards covering every Summary of Scores requirement */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Total Students</p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                {summary.totalStudents}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {summary.uniqueStudents} unique student{summary.uniqueStudents === 1 ? '' : 's'}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-400">
              <Users className="w-5 h-5" />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Total Test Items</p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                {summary.totalItems !== null ? summary.totalItems : summary.totalItemsLabel}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Avg Max: {summary.classAverageMaxScore} pts
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-400">
              <ListChecks className="w-5 h-5" />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Class Average</p>
              <p className="text-2xl font-extrabold text-brand-700 dark:text-brand-400 mt-1">
                {summary.classAveragePercentage}%
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Mean: {summary.classAverageRawScore} / {summary.classAverageMaxScore}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-400">
              <Award className="w-5 h-5" />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Passing Rate</p>
              <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
                {summary.passingRate}%
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Cutoff: {summary.passingThreshold}%
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
              <Percent className="w-5 h-5" />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Highest Score</p>
              <p className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-1">
                {summary.highestScore}
                <span className="text-sm font-semibold text-slate-400">/{summary.highestMaxScore}</span>
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[140px]" title={summary.highestStudentName || ''}>
                {summary.highestPercentage}% • {summary.highestStudentName}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Lowest Score</p>
              <p className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">
                {summary.lowestScore}
                <span className="text-sm font-semibold text-slate-400">/{summary.lowestMaxScore}</span>
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[140px]" title={summary.lowestStudentName || ''}>
                {summary.lowestPercentage}% • {summary.lowestStudentName}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
              <TrendingDown className="w-5 h-5" />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Students Passed</p>
              <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
                {summary.passedCount}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {summary.passingRate}% of class
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Students Failed</p>
              <p className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">
                {summary.failedCount}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {Math.round((100 - summary.passingRate) * 10) / 10}% of class
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
              <XCircle className="w-5 h-5" />
            </div>
          </div>
        </Card>
      </div>

      {/* Visual Charts Row: Score Distribution & Pass/Fail Ratio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <Card className="h-full">
            <CardHeader>
              <CardTitle>Score Distribution</CardTitle>
              <p className="text-xs text-slate-500">
                Number of students across percentage brackets (green = passing brackets, rose = failing brackets)
              </p>
            </CardHeader>
            <CardContent>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={summary.scoreDistribution}
                    margin={{ top: 10, right: 10, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip
                      formatter={(val: any, _name: any, item: any) => [
                        `${val} student(s) (${item.payload.percentage}%)`,
                        'Count',
                      ]}
                      contentStyle={{ borderRadius: 8, fontSize: 12, border: '1px solid #e2e8f0' }}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]} name="Students">
                      {summary.scoreDistribution.map((entry, idx) => (
                        <Cell
                          key={`bucket-${idx}`}
                          fill={entry.isPassingBracket ? '#0d9488' : '#f43f5e'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-5">
          <Card className="h-full">
            <CardHeader>
              <CardTitle>Pass vs. Fail Breakdown</CardTitle>
              <p className="text-xs text-slate-500">
                Proportion of students meeting the {summary.passingThreshold}% passing requirement
              </p>
            </CardHeader>
            <CardContent className="flex flex-col items-center justify-center">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={summary.passFailChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={3}
                    >
                      {summary.passFailChartData.map((entry, idx) => (
                        <Cell key={`pf-${idx}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: any, name: any, item: any) => [
                        `${val} student(s) (${item.payload.percentage}%)`,
                        name,
                      ]}
                      contentStyle={{ borderRadius: 8, fontSize: 12, border: '1px solid #e2e8f0' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-2 gap-3 w-full pt-2 text-xs">
                <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between">
                  <span className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Passed
                  </span>
                  <span className="font-extrabold text-emerald-700 dark:text-emerald-300">
                    {summary.passedCount} ({summary.passingRate}%)
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 flex items-center justify-between">
                  <span className="font-semibold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Failed
                  </span>
                  <span className="font-extrabold text-rose-700 dark:text-rose-300">
                    {summary.failedCount} ({Math.round((100 - summary.passingRate) * 10) / 10}%)
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Individual Student Scores Bar Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Individual Student Scores Overview</CardTitle>
          <p className="text-xs text-slate-500">
            Student percentage scores compared against the class average ({summary.classAveragePercentage}%) and passing cutoff ({summary.passingThreshold}%)
            {rows.length > 35 ? ' — showing top 35 ranked students in chart' : ''}
          </p>
        </CardHeader>
        <CardContent>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={studentChartData}
                margin={{ top: 12, right: 16, left: -18, bottom: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10 }}
                  interval={0}
                  angle={-25}
                  textAnchor="end"
                  height={50}
                />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                <Tooltip
                  formatter={(val: any, _name: any, item: any) => [
                    `${val}% (${item.payload.score})`,
                    item.payload.fullName,
                  ]}
                  contentStyle={{ borderRadius: 8, fontSize: 12, border: '1px solid #e2e8f0' }}
                />
                <ReferenceLine
                  y={summary.passingThreshold}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  label={{ value: `Pass ${summary.passingThreshold}%`, position: 'insideTopRight', fontSize: 10, fill: '#d97706' }}
                />
                <ReferenceLine
                  y={summary.classAveragePercentage}
                  stroke="#0f766e"
                  strokeDasharray="3 3"
                  label={{ value: `Avg ${summary.classAveragePercentage}%`, position: 'insideBottomRight', fontSize: 10, fill: '#0f766e' }}
                />
                <Bar dataKey="percentage" radius={[4, 4, 0, 0]}>
                  {studentChartData.map((entry, idx) => (
                    <Cell key={`stu-${idx}`} fill={entry.passed ? '#10b981' : '#f43f5e'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Individual Student Scores Table */}
      <Card>
        <CardHeader>
          <CardTitle>Individual Student Scores ({sortedRows.length})</CardTitle>
          <p className="text-xs text-slate-500">
            Click column headers to sort or click any student row to inspect detailed responses
          </p>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 uppercase tracking-wider font-semibold">
              <tr>
                <th className="px-4 py-3 cursor-pointer hover:text-brand-700" onClick={() => handleSort('rank')}>
                  <span className="inline-flex items-center gap-1">Rank <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-4 py-3">Student ID</th>
                <th className="px-4 py-3 cursor-pointer hover:text-brand-700" onClick={() => handleSort('name')}>
                  <span className="inline-flex items-center gap-1">Student Name <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-4 py-3">Grade &amp; Section</th>
                <th className="px-4 py-3">Exam</th>
                <th className="px-4 py-3 cursor-pointer hover:text-brand-700" onClick={() => handleSort('score')}>
                  <span className="inline-flex items-center gap-1">Score <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-4 py-3 cursor-pointer hover:text-brand-700" onClick={() => handleSort('percentage')}>
                  <span className="inline-flex items-center gap-1">Percentage <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-4 py-3 cursor-pointer hover:text-brand-700" onClick={() => handleSort('status')}>
                  <span className="inline-flex items-center gap-1">Status <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-4 py-3 text-right no-print">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sortedRows.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => onInspectStudent(r)}
                  className="hover:bg-brand-50/40 dark:hover:bg-brand-950/20 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3 font-bold text-slate-700 dark:text-slate-300">#{r.rank}</td>
                  <td className="px-4 py-3 font-mono font-bold text-brand-700 dark:text-brand-400">
                    #{r.studentIdNumber}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                    {r.studentName}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                    {r.gradeLevel} • {r.section}
                  </td>
                  <td className="px-4 py-3 text-slate-500 max-w-[160px] truncate">{r.quizTitle}</td>
                  <td className="px-4 py-3 font-bold text-slate-900 dark:text-slate-100">
                    {r.score} <span className="text-slate-400 font-normal">/ {r.maxScore}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-brand-700 dark:text-brand-400 w-11">
                        {r.percentage}%
                      </span>
                      <div className="w-16 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden hidden sm:block">
                        <div
                          className={`h-full rounded-full ${r.passed ? 'bg-emerald-500' : 'bg-rose-500'}`}
                          style={{ width: `${Math.min(100, Math.max(0, r.percentage))}%` }}
                        />
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={r.passed ? 'success' : 'danger'} size="sm">
                      {r.passed ? 'PASSED' : 'FAILED'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right no-print">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectStudent(r);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-brand-700 hover:bg-brand-50 dark:hover:bg-brand-950/40"
                      title="View Student Performance"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};
