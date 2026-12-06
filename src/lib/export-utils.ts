// CSV, Excel (.xlsx), and PDF Export & Import Utilities for GradeScan

import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import { Student, ExamResult } from '@/types/database';
import {
  EnrichedStudentResult,
  ItemAnalysisSummary,
  ScoreSummaryMetrics,
} from '@/lib/analytics';

function sanitizeFilename(name: string): string {
  return (name || 'gradescan_report')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'gradescan_report';
}

/**
 * Exports students list to CSV format and initiates browser download.
 */
export function exportStudentsToCSV(students: Student[], filename: string = 'students_roster.csv'): void {
  const data = students.map(s => ({
    'Student ID': s.student_number,
    'LRN': s.lrn || '',
    'First Name': s.first_name,
    'Last Name': s.last_name,
    'Email': s.email || '',
    'Grade Level': s.grade_level || '',
    'Notes': s.notes || '',
  }));

  const csv = Papa.unparse(data);
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename);
}

/**
 * Exports exam results to CSV format.
 */
export function exportResultsToCSV(results: ExamResult[], examTitle: string = 'exam_results'): void {
  const data = results.map(r => ({
    'Student ID': r.student?.student_number || r.raw_student_number || 'N/A',
    'LRN': r.student?.lrn || r.raw_lrn || '',
    'Student Name': r.student ? `${r.student.last_name}, ${r.student.first_name}` : 'Unknown',
    'Quiz': r.quiz?.title || 'Quiz',
    'Total Score': r.total_score,
    'Max Score': r.max_score,
    'Percentage (%)': r.percentage,
    'Passed': r.passed ? 'YES' : 'NO',
    'Correct': r.correct_count,
    'Incorrect': r.incorrect_count,
    'Unanswered': r.unanswered_count,
    'Scan Confidence (%)': r.scan_confidence,
    'Needs Review': r.needs_review ? 'YES' : 'NO',
    'Scanned At': new Date(r.scanned_at).toLocaleString(),
  }));

  const csv = Papa.unparse(data);
  const safeTitle = sanitizeFilename(examTitle);
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${safeTitle}_results.csv`);
}

/**
 * Legacy helper preserved for backward compatibility.
 */
export function exportItemAnalysisToCSV(items: any[], quizTitle: string = 'item_analysis'): void {
  const data = items.map(item => ({
    'Item #': item.questionNumber,
    'Correct Key': item.correctOption || item.correctOptionLabel || '',
    'Total Attempts': item.totalAttempts ?? item.totalResponses ?? 0,
    'Correct Count': item.correctAttempts ?? item.correctCount ?? 0,
    'Incorrect Count': item.incorrectAttempts ?? item.incorrectCount ?? 0,
    'Missing / Blank': item.blankCount ?? item.countBlank ?? 0,
    'Correct %': `${item.difficultyPercent ?? item.correctPercentage ?? 0}%`,
    'Incorrect %': `${item.incorrectPercent ?? item.incorrectPercentage ?? 0}%`,
    'Difficulty Index (p)': item.difficultyIndex !== null && item.difficultyIndex !== undefined ? Number(item.difficultyIndex).toFixed(2) : 'N/A',
    'Difficulty Interpretation': item.category || item.difficultyInterpretation || '',
    'Discrimination Index (D-index)': item.discriminationIndex !== null && item.discriminationIndex !== undefined ? Number(item.discriminationIndex).toFixed(2) : 'N/A',
    'Discrimination Interpretation': item.discriminationInterpretation || '',
    'Effectiveness': item.effectivenessStatus || '',
  }));

  const csv = Papa.unparse(data);
  const safeTitle = sanitizeFilename(quizTitle);
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${safeTitle}_item_analysis.csv`);
}

/**
 * Exports exam results to Excel (.xlsx) workbook.
 */
export function exportResultsToExcel(results: ExamResult[], examTitle: string = 'exam_results'): void {
  const resultsData = results.map(r => ({
    'Student ID': r.student?.student_number || r.raw_student_number || 'N/A',
    'LRN': r.student?.lrn || r.raw_lrn || '',
    'Student Name': r.student ? `${r.student.last_name}, ${r.student.first_name}` : 'Unknown',
    'Quiz': r.quiz?.title || 'Quiz',
    'Total Score': r.total_score,
    'Max Score': r.max_score,
    'Percentage': `${r.percentage}%`,
    'Status': r.passed ? 'PASSED' : 'FAILED',
    'Correct': r.correct_count,
    'Incorrect': r.incorrect_count,
    'Unanswered': r.unanswered_count,
    'Confidence': `${r.scan_confidence}%`,
    'Scanned Date': new Date(r.scanned_at).toLocaleDateString(),
  }));

  const wb = XLSX.utils.book_new();
  const wsResults = XLSX.utils.json_to_sheet(resultsData);
  XLSX.utils.book_append_sheet(wb, wsResults, 'Summary Results');

  const safeTitle = sanitizeFilename(examTitle);
  XLSX.writeFile(wb, `${safeTitle}_results.xlsx`);
}

// ==============================================================================
// ENHANCED ANALYTICS EXPORTS (SUMMARY OF SCORES, ITEM ANALYSIS, STUDENT DATA)
// ==============================================================================

function buildSummaryKeyValueRows(summary: ScoreSummaryMetrics, title: string) {
  return [
    { Metric: 'Assessment / Scope', Value: title },
    { Metric: 'Total Students', Value: summary.totalStudents },
    { Metric: 'Total Test Items', Value: summary.totalItemsLabel },
    { Metric: 'Highest Score', Value: summary.totalStudents > 0 ? `${summary.highestScore}/${summary.highestMaxScore} (${summary.highestPercentage}%)` : 'N/A' },
    { Metric: 'Lowest Score', Value: summary.totalStudents > 0 ? `${summary.lowestScore}/${summary.lowestMaxScore} (${summary.lowestPercentage}%)` : 'N/A' },
    { Metric: 'Class Average', Value: summary.totalStudents > 0 ? `${summary.classAverageRawScore}/${summary.classAverageMaxScore} (${summary.classAveragePercentage}%)` : 'N/A' },
    { Metric: 'Median Score (%)', Value: summary.totalStudents > 0 ? `${summary.medianPercentage}%` : 'N/A' },
    { Metric: 'Std. Deviation (%)', Value: summary.totalStudents > 0 ? `${summary.stdDevPercentage}%` : 'N/A' },
    { Metric: 'Passing Rate', Value: `${summary.passingRate}%` },
    { Metric: 'Students Passed', Value: summary.passedCount },
    { Metric: 'Students Failed', Value: summary.failedCount },
    { Metric: 'Passing Threshold', Value: `${summary.passingThreshold}%` },
    { Metric: 'Overall Class Performance', Value: summary.overallPerformanceTier.label },
  ];
}

function buildStudentDataSheetRows(rows: EnrichedStudentResult[]) {
  return rows.map((r) => ({
    'Rank': r.rank,
    'Student ID': r.studentIdNumber,
    'LRN': r.lrn || '',
    'Student Name': r.studentName,
    'Grade Level': r.gradeLevel,
    'Section': r.section,
    'Exam': r.quizTitle,
    'Score': r.score,
    'Max Score': r.maxScore,
    'Total Items': r.totalItems,
    'Percentage (%)': r.percentage,
    'Equivalent Grade': r.equivalentGrade.shortLabel,
    'Grade Descriptor': r.equivalentGrade.descriptor,
    'Status': r.passed ? 'PASSED' : 'FAILED',
    'Correct Answers': r.correctCount,
    'Incorrect Answers': r.incorrectCount,
    'Wrong Marks': r.wrongCount,
    'Blank Items': r.blankCount,
    'Date Scanned': new Date(r.scannedAt).toLocaleString(),
  }));
}

function buildItemAnalysisSheetRows(analysis: ItemAnalysisSummary) {
  return analysis.items.map((item) => ({
    'Item #': item.questionNumber,
    'Answer Key': item.correctOptionLabel,
    'Responses': item.totalResponses,
    'Correct Count': item.correctCount,
    'Incorrect Count': item.incorrectCount,
    'Missing Answers': item.missingAnswerCount,
    'Correct (%)': item.correctPercentage,
    'Incorrect (%)': item.incorrectPercentage,
    'Difficulty Index (p)': item.difficultyIndex !== null ? item.difficultyIndex.toFixed(2) : 'N/A',
    'Difficulty Interpretation': item.difficultyInterpretation,
    'Discrimination Index (D-index)': item.discriminationIndex !== null ? item.discriminationIndex.toFixed(2) : 'N/A',
    'Discrimination Interpretation': item.discriminationInterpretation,
    'Effectiveness': item.effectivenessStatus,
    'Diagnostic Note': item.effectivenessReason,
    'Choice A': item.choiceCounts.A,
    'Choice B': item.choiceCounts.B,
    'Choice C': item.choiceCounts.C,
    'Choice D': item.choiceCounts.D,
    ...(analysis.optionsPerQuestion === 5 ? { 'Choice E': item.choiceCounts.E } : {}),
    'Blank': item.blankCount,
  }));
}

export function exportSummaryOfScoresToCSV(
  summary: ScoreSummaryMetrics,
  rows: EnrichedStudentResult[],
  title: string = 'summary_of_scores'
): void {
  const summaryLines = buildSummaryKeyValueRows(summary, title);
  const summaryCsv = Papa.unparse(summaryLines);
  const scoresCsv = Papa.unparse(
    rows.map((r) => ({
      'Rank': r.rank,
      'Student ID': r.studentIdNumber,
      'LRN': r.lrn || '',
      'Student Name': r.studentName,
      'Grade Level': r.gradeLevel,
      'Section': r.section,
      'Score': `${r.score}/${r.maxScore}`,
      'Total Items': r.totalItems,
      'Percentage (%)': r.percentage,
      'Status': r.passed ? 'PASSED' : 'FAILED',
    }))
  );
  const combined = `${summaryCsv}\n\nINDIVIDUAL STUDENT SCORES\n${scoresCsv}`;
  downloadBlob(
    new Blob([combined], { type: 'text/csv;charset=utf-8;' }),
    `${sanitizeFilename(title)}_summary_of_scores.csv`
  );
}

export function exportSummaryOfScoresToExcel(
  summary: ScoreSummaryMetrics,
  rows: EnrichedStudentResult[],
  title: string = 'summary_of_scores'
): void {
  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(buildSummaryKeyValueRows(summary, title));
  const wsDist = XLSX.utils.json_to_sheet(
    summary.scoreDistribution.map((b) => ({
      'Score Bracket': b.range,
      'Student Count': b.count,
      'Share (%)': b.percentage,
    }))
  );
  const wsScores = XLSX.utils.json_to_sheet(buildStudentDataSheetRows(rows));
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary Metrics');
  XLSX.utils.book_append_sheet(wb, wsDist, 'Score Distribution');
  XLSX.utils.book_append_sheet(wb, wsScores, 'Individual Scores');
  XLSX.writeFile(wb, `${sanitizeFilename(title)}_summary_of_scores.xlsx`);
}

export function exportFullItemAnalysisToCSV(analysis: ItemAnalysisSummary): void {
  const csv = Papa.unparse(buildItemAnalysisSheetRows(analysis));
  downloadBlob(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    `${sanitizeFilename(analysis.quizTitle)}_item_analysis.csv`
  );
}

export function exportFullItemAnalysisToExcel(analysis: ItemAnalysisSummary): void {
  const wb = XLSX.utils.book_new();
  const overview = [
    { Metric: 'Quiz Title', Value: analysis.quizTitle },
    { Metric: 'Total Items', Value: analysis.totalItems },
    { Metric: 'Graded Papers (with item answers)', Value: analysis.papersWithItemDataCount },
    { Metric: 'Upper/Lower Method', Value: analysis.upperLowerMethodLabel },
    { Metric: 'Mean Difficulty Index (p)', Value: analysis.averageDifficultyIndex !== null ? analysis.averageDifficultyIndex.toFixed(2) : 'N/A' },
    { Metric: 'Mean Discrimination Index (D)', Value: analysis.averageDiscriminationIndex !== null ? analysis.averageDiscriminationIndex.toFixed(2) : 'N/A' },
    { Metric: 'Effective Questions', Value: analysis.effectiveCount },
    { Metric: 'Ineffective Questions', Value: analysis.ineffectiveCount },
    { Metric: 'Easy Items', Value: analysis.easyCount },
    { Metric: 'Average Items', Value: analysis.averageCount },
    { Metric: 'Difficult Items', Value: analysis.difficultCount },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(overview), 'Analysis Overview');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(buildItemAnalysisSheetRows(analysis)), 'Item Analysis');
  XLSX.writeFile(wb, `${sanitizeFilename(analysis.quizTitle)}_item_analysis.xlsx`);
}

export function exportStudentDataToCSV(
  rows: EnrichedStudentResult[],
  title: string = 'student_data'
): void {
  const csv = Papa.unparse(buildStudentDataSheetRows(rows));
  downloadBlob(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    `${sanitizeFilename(title)}_student_data.csv`
  );
}

export function exportStudentDataToExcel(
  rows: EnrichedStudentResult[],
  title: string = 'student_data'
): void {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(buildStudentDataSheetRows(rows)), 'Student Data Information');
  XLSX.writeFile(wb, `${sanitizeFilename(title)}_student_data.xlsx`);
}

export function exportCompleteReportToExcel(
  summary: ScoreSummaryMetrics,
  analysis: ItemAnalysisSummary | null,
  rows: EnrichedStudentResult[],
  title: string = 'gradescan_complete_report'
): void {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(buildSummaryKeyValueRows(summary, title)), 'Summary of Scores');
  if (analysis && analysis.items.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(buildItemAnalysisSheetRows(analysis)), 'Item Analysis');
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(buildStudentDataSheetRows(rows)), 'Student Data Info');
  XLSX.writeFile(wb, `${sanitizeFilename(title)}_complete_report.xlsx`);
}

/**
 * Generates a structured multi-section PDF report using jsPDF.
 */
export function exportCompleteReportToPDF(options: {
  title: string;
  className?: string;
  examDate?: string;
  summary: ScoreSummaryMetrics;
  analysis: ItemAnalysisSummary | null;
  rows: EnrichedStudentResult[];
  sectionFocus?: 'all' | 'summary' | 'item-analysis' | 'student-data';
}): void {
  const {
    title,
    className = 'All Classes',
    examDate = new Date().toLocaleDateString(),
    summary,
    analysis,
    rows,
    sectionFocus = 'all',
  } = options;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;

  const drawPageHeader = (subtitle: string) => {
    doc.setFillColor(15, 118, 110);
    doc.rect(0, 0, pageWidth, 20, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('GradeScan — Official Examination Report', margin, 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(subtitle, margin, 16);
  };

  let y = 26;
  const ensureSpace = (needed: number, headerSub: string) => {
    if (y + needed > pageHeight - 14) {
      doc.addPage();
      drawPageHeader(headerSub);
      y = 26;
    }
  };

  const subtitle = `${title}  |  Class: ${className}  |  Date: ${examDate}`;
  drawPageHeader(subtitle);

  // 1. SUMMARY OF SCORES
  if (sectionFocus === 'all' || sectionFocus === 'summary') {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('1. SUMMARY OF SCORES', margin, y);
    y += 5;

    const kpis = [
      ['Total Students', String(summary.totalStudents)],
      ['Total Test Items', summary.totalItemsLabel],
      ['Class Average', summary.totalStudents > 0 ? `${summary.classAveragePercentage}% (${summary.classAverageRawScore}/${summary.classAverageMaxScore})` : 'N/A'],
      ['Passing Rate', `${summary.passingRate}% (Threshold: ${summary.passingThreshold}%)`],
      ['Highest Score', summary.totalStudents > 0 ? `${summary.highestScore}/${summary.highestMaxScore} (${summary.highestPercentage}%)` : 'N/A'],
      ['Lowest Score', summary.totalStudents > 0 ? `${summary.lowestScore}/${summary.lowestMaxScore} (${summary.lowestPercentage}%)` : 'N/A'],
      ['Students Passed', String(summary.passedCount)],
      ['Students Failed', String(summary.failedCount)],
    ];

    doc.setFontSize(8.5);
    const colW = (pageWidth - margin * 2) / 2;
    for (let i = 0; i < kpis.length; i += 2) {
      ensureSpace(8, subtitle);
      for (let c = 0; c < 2 && i + c < kpis.length; c++) {
        const x = margin + c * colW;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.rect(x, y, colW - 2, 7, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(71, 85, 105);
        doc.text(`${kpis[i + c][0]}:`, x + 2.5, y + 4.8);
        doc.setTextColor(15, 23, 42);
        doc.text(kpis[i + c][1], x + 42, y + 4.8);
      }
      y += 8;
    }

    y += 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 118, 110);
    doc.text(`Overall Class Performance: ${summary.overallPerformanceTier.label} — ${summary.overallPerformanceTier.description}`, margin, y, {
      maxWidth: pageWidth - margin * 2,
    });
    y += 9;

    // Score Distribution compact bar summary
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Score Distribution:', margin, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const distLine = summary.scoreDistribution
      .map((b) => `${b.range}: ${b.count} (${b.percentage}%)`)
      .join('   |   ');
    doc.text(distLine, margin, y, { maxWidth: pageWidth - margin * 2 });
    y += 8;
  }

  // 2. ITEM ANALYSIS
  if ((sectionFocus === 'all' || sectionFocus === 'item-analysis') && analysis && analysis.items.length > 0) {
    if (sectionFocus === 'all') {
      ensureSpace(35, subtitle);
    }
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`2. ITEM ANALYSIS (${analysis.quizTitle})`, margin, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Graded Papers: ${analysis.papersWithItemDataCount} | ${analysis.upperLowerMethodLabel} | Mean p: ${analysis.averageDifficultyIndex?.toFixed(2) ?? 'N/A'} | Mean D: ${analysis.averageDiscriminationIndex?.toFixed(2) ?? 'N/A'} | Effective: ${analysis.effectiveCount} | Ineffective: ${analysis.ineffectiveCount}`,
      margin,
      y,
      { maxWidth: pageWidth - margin * 2 }
    );
    y += 6;

    const drawItemTableHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, pageWidth - margin * 2, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 41, 59);
      doc.text('Item', margin + 2, y + 4.5);
      doc.text('Key', margin + 15, y + 4.5);
      doc.text('Correct', margin + 27, y + 4.5);
      doc.text('Incorrect', margin + 49, y + 4.5);
      doc.text('Diff (p)', margin + 73, y + 4.5);
      doc.text('Difficulty', margin + 91, y + 4.5);
      doc.text('Disc (D)', margin + 114, y + 4.5);
      doc.text('Discrimination', margin + 132, y + 4.5);
      doc.text('Status', margin + 163, y + 4.5);
      y += 7.5;
    };

    drawItemTableHeader();

    analysis.items.forEach((st, idx) => {
      if (y > pageHeight - 16) {
        doc.addPage();
        drawPageHeader(subtitle);
        y = 26;
        drawItemTableHeader();
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y - 3.5, pageWidth - margin * 2, 5.5, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`Q${st.questionNumber}`, margin + 2, y);
      doc.text(st.correctOptionLabel, margin + 15, y);
      doc.text(`${st.correctCount} (${st.correctPercentage}%)`, margin + 27, y);
      doc.text(`${st.incorrectCount} (${st.incorrectPercentage}%)`, margin + 49, y);
      doc.text(st.difficultyIndex !== null ? st.difficultyIndex.toFixed(2) : 'N/A', margin + 73, y);
      doc.text(st.difficultyInterpretation, margin + 91, y);
      doc.text(st.discriminationIndex !== null ? st.discriminationIndex.toFixed(2) : 'N/A', margin + 114, y);
      doc.text(st.discriminationInterpretation, margin + 132, y);
      if (st.effectivenessStatus === 'Effective') doc.setTextColor(5, 150, 105);
      else if (st.effectivenessStatus === 'Ineffective') doc.setTextColor(225, 29, 72);
      else doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'bold');
      doc.text(st.effectivenessStatus, margin + 163, y);
      y += 5.5;
    });
    y += 5;
  }

  // 3. STUDENT DATA INFORMATION
  if (sectionFocus === 'all' || sectionFocus === 'student-data' || (sectionFocus === 'summary' && rows.length > 0)) {
    if (sectionFocus === 'all') {
      doc.addPage();
      drawPageHeader(subtitle);
      y = 26;
    } else {
      ensureSpace(24, subtitle);
    }

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(
      sectionFocus === 'summary' ? 'INDIVIDUAL STUDENT SCORES' : '3. STUDENT DATA INFORMATION',
      margin,
      y
    );
    y += 6;

    const drawStudentTableHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, pageWidth - margin * 2, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.0);
      doc.setTextColor(30, 41, 59);
      doc.text('Student ID', margin + 1.5, y + 4.5);
      doc.text('LRN', margin + 19, y + 4.5);
      doc.text('Student Name', margin + 43, y + 4.5);
      doc.text('Grade/Sec', margin + 87, y + 4.5);
      doc.text('Score', margin + 114, y + 4.5);
      doc.text('Items', margin + 132, y + 4.5);
      doc.text('%', margin + 143, y + 4.5);
      doc.text('Grade', margin + 156, y + 4.5);
      doc.text('Status', margin + 170, y + 4.5);
      y += 7.5;
    };

    drawStudentTableHeader();

    if (rows.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text('No student examination records available for the current filter.', margin + 2, y + 2);
    } else {
      rows.forEach((r, idx) => {
        if (y > pageHeight - 15) {
          doc.addPage();
          drawPageHeader(subtitle);
          y = 26;
          drawStudentTableHeader();
        }
        if (idx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(margin, y - 3.5, pageWidth - margin * 2, 5.5, 'F');
        }
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.0);
        doc.setTextColor(15, 23, 42);
        doc.text(String(r.studentIdNumber).slice(0, 10), margin + 1.5, y);
        doc.text(r.lrn ? String(r.lrn).slice(0, 14) : '—', margin + 19, y);
        doc.text(r.studentName.slice(0, 24), margin + 43, y);
        doc.text(`${r.gradeLevel} / ${r.section}`.slice(0, 15), margin + 87, y);
        doc.text(`${r.score}/${r.maxScore}`, margin + 114, y);
        doc.text(String(r.totalItems), margin + 132, y);
        doc.text(`${r.percentage}%`, margin + 143, y);
        doc.text(r.equivalentGrade.shortLabel, margin + 156, y);
        if (r.passed) doc.setTextColor(5, 150, 105);
        else doc.setTextColor(225, 29, 72);
        doc.setFont('helvetica', 'bold');
        doc.text(r.passed ? 'PASSED' : 'FAILED', margin + 170, y);
        y += 5.5;
      });
    }
  }

  // Page numbers footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Generated by GradeScan Analytics • ${new Date().toLocaleString()}`,
      margin,
      pageHeight - 6
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin - 18, pageHeight - 6);
  }

  const suffix = sectionFocus === 'all' ? 'report' : sectionFocus.replace(/-/g, '_');
  const filename = `${sanitizeFilename(title)}_gradescan_${suffix}.pdf`;
  void saveOrSharePdf(doc, filename, title);
}

/**
 * Exports an Individual Student Performance Report Card PDF.
 */
export function exportIndividualStudentPDF(
  row: EnrichedStudentResult,
  classSummary: ScoreSummaryMetrics
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('GradeScan — Student Performance Report Card', margin, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${row.quizTitle}  |  Date: ${new Date(row.scannedAt).toLocaleDateString()}`, margin, 18);

  let y = 33;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(row.studentName, margin, y);
  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Student ID: #${row.studentIdNumber}${row.lrn ? `   |   LRN: ${row.lrn}` : ''}   |   Grade Level: ${row.gradeLevel}   |   Section: ${row.section}`,
    margin,
    y
  );
  y += 9;

  const stats = [
    ['Individual Score', `${row.score} / ${row.maxScore}`],
    ['Total Test Items', String(row.totalItems)],
    ['Percentage Score', `${row.percentage}%`],
    ['Equivalent Grade', row.equivalentGrade.display],
    ['Pass / Fail Status', row.passed ? 'PASSED' : 'FAILED'],
    ['Class Rank', `#${row.rank} of ${classSummary.totalStudents}`],
    ['Correct Answers', String(row.correctCount)],
    ['Incorrect Answers', `${row.incorrectCount} (${row.wrongCount} wrong, ${row.blankCount} blank)`],
  ];

  const colW = (pageWidth - margin * 2) / 2;
  doc.setFontSize(8.5);
  for (let i = 0; i < stats.length; i += 2) {
    for (let c = 0; c < 2 && i + c < stats.length; c++) {
      const x = margin + c * colW;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(x, y, colW - 2, 7.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(71, 85, 105);
      doc.text(`${stats[i + c][0]}:`, x + 2.5, y + 5);
      doc.setTextColor(15, 23, 42);
      doc.text(stats[i + c][1], x + 40, y + 5);
    }
    y += 8.5;
  }

  y += 4;
  const diffFromAvg = Math.round((row.percentage - classSummary.classAveragePercentage) * 10) / 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 118, 110);
  doc.text(
    `Class Benchmark: Class Average is ${classSummary.classAveragePercentage}% (${diffFromAvg >= 0 ? '+' : ''}${diffFromAvg}% vs. class mean)`,
    margin,
    y
  );
  y += 8;

  const answers = row.result.answers || [];
  if (answers.length > 0) {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Question-by-Question Response Breakdown', margin, y);
    y += 6;

    const drawAnsHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, pageWidth - margin * 2, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text('Item #', margin + 3, y + 4.3);
      doc.text('Student Answer', margin + 30, y + 4.3);
      doc.text('Correct Key', margin + 72, y + 4.3);
      doc.text('Result', margin + 114, y + 4.3);
      doc.text('Points', margin + 155, y + 4.3);
      y += 7;
    };

    drawAnsHeader();

    answers.forEach((a) => {
      if (y > 276) {
        doc.addPage();
        y = 18;
        drawAnsHeader();
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(`Q${a.question_number}`, margin + 3, y);
      doc.text(a.is_blank ? 'Blank' : a.marked_options.join(', ') || '—', margin + 30, y);
      doc.text(a.correct_options.join(', ') || '—', margin + 72, y);
      if (a.is_correct) doc.setTextColor(5, 150, 105);
      else if (a.is_blank) doc.setTextColor(100, 116, 139);
      else doc.setTextColor(225, 29, 72);
      doc.setFont('helvetica', 'bold');
      doc.text(a.is_correct ? 'CORRECT' : a.is_blank ? 'BLANK' : 'INCORRECT', margin + 114, y);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'normal');
      doc.text(String(a.points_awarded), margin + 155, y);
      y += 5.5;
    });
  }

  void saveOrSharePdf(
    doc,
    `${sanitizeFilename(row.studentName)}_${sanitizeFilename(row.quizTitle)}_report.pdf`,
    `${row.studentName} - ${row.quizTitle}`
  );
}

/**
 * Parses uploaded CSV/Excel file for bulk student import.
 */
export async function parseStudentsFromFile(file: File): Promise<Array<Omit<Student, 'id' | 'created_at' | 'updated_at' | 'teacher_id'>>> {
  return new Promise((resolve, reject) => {
    const isXlsx = file.name.endsWith('.xlsx') || file.name.endsWith('.xls');

    if (isXlsx) {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target?.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          const json: any[] = XLSX.utils.sheet_to_json(firstSheet);
          resolve(formatStudentRows(json));
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    } else {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          resolve(formatStudentRows(results.data));
        },
        error: (err) => reject(err),
      });
    }
  });
}

function formatStudentRows(rows: any[]): Array<Omit<Student, 'id' | 'created_at' | 'updated_at' | 'teacher_id'>> {
  return rows.map((r, index) => {
    const studentNumber = r['Student ID'] || r['student_id'] || r['student_number'] || r['ID'] || `100${String(index + 10).padStart(2, '0')}`;
    const lrn = r['LRN'] || r['lrn'] || r['Learner Reference Number'] || null;
    const firstName = r['First Name'] || r['first_name'] || r['FirstName'] || 'Student';
    const lastName = r['Last Name'] || r['last_name'] || r['LastName'] || `${index + 1}`;
    const email = r['Email'] || r['email'] || null;
    const gradeLevel = r['Grade Level'] || r['grade_level'] || r['Grade'] || 'Grade 10';
    const notes = r['Notes'] || r['notes'] || '';

    return {
      student_number: String(studentNumber).trim(),
      lrn: lrn ? String(lrn).trim() : null,
      first_name: String(firstName).trim(),
      last_name: String(lastName).trim(),
      email: email ? String(email).trim() : null,
      grade_level: String(gradeLevel).trim(),
      notes: String(notes).trim(),
    };
  });
}

function isAppleMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

async function shareFileOnIOS(blob: Blob, filename: string, title: string): Promise<'shared' | 'aborted' | 'unsupported'> {
  if (!isAppleMobileBrowser() || typeof navigator === 'undefined' || !('canShare' in navigator)) {
    return 'unsupported';
  }
  try {
    const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
    if (navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title });
      return 'shared';
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') return 'aborted';
    console.warn('[export-utils] iOS Share Sheet fallback:', err);
  }
  return 'unsupported';
}

async function saveOrSharePdf(doc: jsPDF, filename: string, title: string): Promise<void> {
  const pdfBlob = new Blob([doc.output('blob')], { type: 'application/pdf' });
  const shareStatus = await shareFileOnIOS(pdfBlob, filename, title);
  if (shareStatus === 'shared' || shareStatus === 'aborted') {
    return;
  }
  doc.save(filename);
}

function downloadBlob(blob: Blob, filename: string): void {
  void (async () => {
    const shareStatus = await shareFileOnIOS(blob, filename, filename);
    if (shareStatus === 'shared' || shareStatus === 'aborted') {
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  })();
}
