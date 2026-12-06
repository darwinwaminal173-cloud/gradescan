import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Search,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EnrichedStudentResult, GradeScaleType } from '@/lib/analytics';
import {
  exportStudentDataToCSV,
  exportStudentDataToExcel,
} from '@/lib/export-utils';

interface StudentDataTabProps {
  rows: EnrichedStudentResult[];
  reportTitle: string;
  gradeScale: GradeScaleType;
  onGradeScaleChange: (scale: GradeScaleType) => void;
  onInspectStudent: (row: EnrichedStudentResult) => void;
  onExportPDF: (filteredRows: EnrichedStudentResult[]) => void;
}

type SortKey = 'studentId' | 'name' | 'gradeLevel' | 'section' | 'score' | 'percentage' | 'status';

export const StudentDataTab: React.FC<StudentDataTabProps> = ({
  rows,
  reportTitle,
  gradeScale,
  onGradeScaleChange,
  onInspectStudent,
  onExportPDF,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'passed' | 'failed'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortAsc, setSortAsc] = useState<boolean>(true);

  const uniqueGradeLevels = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.gradeLevel && r.gradeLevel !== 'Not Set') set.add(r.gradeLevel);
    });
    return Array.from(set).sort();
  }, [rows]);

  const uniqueSections = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.section && r.section !== 'Unassigned') set.add(r.section);
    });
    return Array.from(set).sort();
  }, [rows]);

  const filteredAndSorted = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (gradeFilter !== 'all' && r.gradeLevel !== gradeFilter) return false;
      if (sectionFilter !== 'all' && r.section !== sectionFilter) return false;
      if (statusFilter === 'passed' && !r.passed) return false;
      if (statusFilter === 'failed' && r.passed) return false;

      if (!term) return true;
      return (
        r.studentName.toLowerCase().includes(term) ||
        r.studentIdNumber.toLowerCase().includes(term) ||
        (r.lrn && r.lrn.toLowerCase().includes(term)) ||
        r.gradeLevel.toLowerCase().includes(term) ||
        r.section.toLowerCase().includes(term) ||
        r.quizTitle.toLowerCase().includes(term)
      );
    });

    filtered.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'studentId':
          cmp = a.studentIdNumber.localeCompare(b.studentIdNumber);
          break;
        case 'name':
          cmp = a.studentName.localeCompare(b.studentName);
          break;
        case 'gradeLevel':
          cmp = a.gradeLevel.localeCompare(b.gradeLevel);
          break;
        case 'section':
          cmp = a.section.localeCompare(b.section);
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

    return filtered;
  }, [rows, searchTerm, gradeFilter, sectionFilter, statusFilter, sortKey, sortAsc]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(key !== 'score' && key !== 'percentage');
    }
  };

  const passedFiltered = filteredAndSorted.filter((r) => r.passed).length;
  const failedFiltered = filteredAndSorted.length - passedFiltered;

  if (rows.length === 0) {
    return (
      <Card className="text-center py-12 px-6">
        <CardContent className="space-y-3">
          <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 mx-auto flex items-center justify-center text-slate-400">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No student examination records available
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Student Data Information populates automatically from graded answer sheets and your enrolled student roster.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Search, Filters & Grade Scale Bar */}
      <Card className="no-print">
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative w-full lg:w-80">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search ID, LRN, student name, grade, section..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>

            {/* Export Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => exportStudentDataToCSV(filteredAndSorted, reportTitle)}
                leftIcon={<Download className="w-3.5 h-3.5" />}
              >
                CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => exportStudentDataToExcel(filteredAndSorted, reportTitle)}
                leftIcon={<FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />}
              >
                Excel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => onExportPDF(filteredAndSorted)}
                leftIcon={<FileText className="w-3.5 h-3.5" />}
              >
                PDF Roster
              </Button>
            </div>
          </div>

          {/* Filter Dropdowns */}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <span className="inline-flex items-center gap-1 text-slate-500 font-semibold">
              <Filter className="w-3.5 h-3.5" /> Filters:
            </span>

            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium"
            >
              <option value="all">All Grade Levels</option>
              {uniqueGradeLevels.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>

            <select
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium"
            >
              <option value="all">All Sections</option>
              {uniqueSections.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'passed' | 'failed')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium"
            >
              <option value="all">All Statuses</option>
              <option value="passed">Passed Only</option>
              <option value="failed">Failed Only</option>
            </select>

            <div className="flex items-center gap-1.5 ml-auto">
              <span className="text-slate-500 font-medium">Equivalent Grade Scale:</span>
              <select
                value={gradeScale}
                onChange={(e) => onGradeScaleChange(e.target.value as GradeScaleType)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-brand-700 dark:text-brand-400"
              >
                <option value="deped_transmuted">DepEd Transmuted (60–100)</option>
                <option value="letter">Letter Grade (A+ – F)</option>
                <option value="ph_college">Numerical (1.00 – 5.00)</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Student Data Information Table */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 w-full">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="w-5 h-5 text-brand-700" />
                Student Data Information ({filteredAndSorted.length})
              </CardTitle>
              <p className="text-xs text-slate-500 mt-0.5">
                Click any student row or &ldquo;View&rdquo; to inspect full individual performance and question-level responses.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Badge variant="success" size="sm">Passed: {passedFiltered}</Badge>
              <Badge variant="danger" size="sm">Failed: {failedFiltered}</Badge>
            </div>
          </div>
        </CardHeader>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 uppercase tracking-wider font-semibold">
              <tr>
                <th className="px-3.5 py-3 cursor-pointer hover:text-brand-700" onClick={() => handleSort('studentId')}>
                  <span className="inline-flex items-center gap-1">Student ID <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-3.5 py-3 cursor-pointer hover:text-brand-700" onClick={() => handleSort('name')}>
                  <span className="inline-flex items-center gap-1">Student Name <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-3 py-3 cursor-pointer hover:text-brand-700" onClick={() => handleSort('gradeLevel')}>
                  <span className="inline-flex items-center gap-1">Grade Level <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-3 py-3 cursor-pointer hover:text-brand-700" onClick={() => handleSort('section')}>
                  <span className="inline-flex items-center gap-1">Section <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-3 py-3 cursor-pointer hover:text-brand-700" onClick={() => handleSort('score')}>
                  <span className="inline-flex items-center gap-1">Test Score <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-3 py-3">Total Items</th>
                <th className="px-3 py-3 cursor-pointer hover:text-brand-700" onClick={() => handleSort('percentage')}>
                  <span className="inline-flex items-center gap-1">% Score <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-3 py-3">Eq. Grade</th>
                <th className="px-3 py-3 cursor-pointer hover:text-brand-700" onClick={() => handleSort('status')}>
                  <span className="inline-flex items-center gap-1">Status <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-3 py-3 text-center">Correct</th>
                <th className="px-3 py-3 text-center">Incorrect</th>
                <th className="px-3.5 py-3 text-right no-print">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-8 text-center text-slate-400">
                    No student records match your current search and filter criteria.
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => onInspectStudent(r)}
                    className="hover:bg-brand-50/40 dark:hover:bg-brand-950/20 cursor-pointer transition-colors"
                  >
                    <td className="px-3.5 py-3">
                      <span className="font-mono font-bold text-brand-700 dark:text-brand-400">
                        #{r.studentIdNumber}
                      </span>
                      {r.lrn && (
                        <span className="block font-mono text-[10px] text-slate-400">
                          LRN: {r.lrn}
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-3">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 block">
                        {r.studentName}
                      </span>
                      <span className="text-[10px] text-slate-400 truncate block max-w-[160px]">
                        {r.quizTitle}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-700 dark:text-slate-300">{r.gradeLevel}</td>
                    <td className="px-3 py-3 text-slate-700 dark:text-slate-300">{r.section}</td>
                    <td className="px-3 py-3 font-bold text-slate-900 dark:text-slate-100">
                      {r.score} <span className="text-slate-400 font-normal">/ {r.maxScore}</span>
                    </td>
                    <td className="px-3 py-3 text-slate-600 dark:text-slate-400 font-semibold">
                      {r.totalItems}
                    </td>
                    <td className="px-3 py-3 font-extrabold text-brand-700 dark:text-brand-400">
                      {r.percentage}%
                    </td>
                    <td className="px-3 py-3">
                      <span
                        title={r.equivalentGrade.descriptor}
                        className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-bold text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                      >
                        {r.equivalentGrade.shortLabel}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant={r.passed ? 'success' : 'danger'} size="sm">
                        {r.passed ? 'PASS' : 'FAIL'}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-center font-bold text-emerald-600">
                      {r.correctCount}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className="font-bold text-rose-600">{r.incorrectCount}</span>
                      {r.blankCount > 0 && (
                        <span className="block text-[10px] text-slate-400">
                          ({r.blankCount} blank)
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 text-right no-print">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectStudent(r);
                        }}
                        leftIcon={<Eye className="w-3.5 h-3.5" />}
                      >
                        View
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};
