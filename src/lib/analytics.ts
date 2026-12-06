// ==============================================================================
// GradeScan - Psychometric Item Analysis, Score Summary & Grade Analytics Engine
// 100% Real-Data Mathematical Calculations (Zero Simulated or Placeholder Data)
// ==============================================================================

import { AnswerKey, ClassRoom, ExamAnswer, ExamResult, Quiz, Student } from '@/types/database';

export type GradeScaleType = 'deped_transmuted' | 'letter' | 'ph_college';

export interface EquivalentGradeResult {
  shortLabel: string;
  display: string;
  descriptor: string;
  isPassing: boolean;
}

export interface EnrichedStudentResult {
  id: string;
  result: ExamResult;
  quizId: string;
  quizTitle: string;
  studentIdNumber: string;
  lrn: string | null;
  studentName: string;
  gradeLevel: string;
  section: string;
  className: string;
  score: number;
  maxScore: number;
  totalItems: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number; // wrong + blank (all non-correct graded items)
  wrongCount: number;
  blankCount: number;
  passed: boolean;
  passingThreshold: number;
  equivalentGrade: EquivalentGradeResult;
  rank: number;
  scannedAt: string;
}

export interface ScoreDistributionBucket {
  range: string;
  count: number;
  percentage: number;
  isPassingBracket: boolean;
}

export interface ScoreSummaryMetrics {
  totalStudents: number;
  uniqueStudents: number;
  totalItems: number | null;
  totalItemsLabel: string;
  highestScore: number;
  highestMaxScore: number;
  highestPercentage: number;
  highestStudentName: string | null;
  lowestScore: number;
  lowestMaxScore: number;
  lowestPercentage: number;
  lowestStudentName: string | null;
  classAveragePercentage: number;
  classAverageRawScore: number;
  classAverageMaxScore: number;
  medianPercentage: number;
  stdDevPercentage: number;
  passedCount: number;
  failedCount: number;
  passingRate: number;
  passingThreshold: number;
  overallPerformanceTier: {
    label: string;
    description: string;
    variant: 'success' | 'info' | 'warning' | 'danger' | 'default';
  };
  scoreDistribution: ScoreDistributionBucket[];
  passFailChartData: {
    name: string;
    value: number;
    percentage: number;
    color: string;
  }[];
}

export type DifficultyInterpretation = 'Easy' | 'Average' | 'Difficult' | 'No Data';
export type DiscriminationInterpretation =
  | 'Very Good'
  | 'Good'
  | 'Fair'
  | 'Poor'
  | 'Defective (Negative)'
  | 'Insufficient Data';
export type EffectivenessStatus = 'Effective' | 'Ineffective' | 'Excluded' | 'Pending Data';

export type ChoiceKey = 'A' | 'B' | 'C' | 'D' | 'E';

export interface ItemAnalysisRow {
  questionNumber: number;
  correctOptions: string[];
  correctOptionLabel: string;
  hasMissingKey: boolean;
  isBonus: boolean;
  isExcluded: boolean;
  totalResponses: number;
  correctCount: number;
  incorrectCount: number;
  wrongCount: number;
  blankCount: number;
  missingAnswerCount: number;
  multipleCount: number;
  correctPercentage: number;
  incorrectPercentage: number;
  difficultyIndex: number | null;
  difficultyInterpretation: DifficultyInterpretation;
  upperGroupSize: number;
  lowerGroupSize: number;
  upperCorrectCount: number;
  lowerCorrectCount: number;
  discriminationIndex: number | null;
  discriminationInterpretation: DiscriminationInterpretation;
  effectivenessStatus: EffectivenessStatus;
  effectivenessReason: string;
  choiceCounts: Record<ChoiceKey, number>;
  upperChoiceCounts: Record<ChoiceKey, number>;
  lowerChoiceCounts: Record<ChoiceKey, number>;
}

export interface ItemAnalysisSummary {
  quizId: string;
  quizTitle: string;
  optionsPerQuestion: 2 | 4 | 5;
  totalItems: number;
  gradedPapersCount: number;
  papersWithItemDataCount: number;
  papersMissingItemDataCount: number;
  missingKeyCount: number;
  upperLowerGroupSize: number;
  upperLowerMethodLabel: string;
  averageDifficultyIndex: number | null;
  averageDiscriminationIndex: number | null;
  easyCount: number;
  averageCount: number;
  difficultCount: number;
  effectiveCount: number;
  ineffectiveCount: number;
  excludedCount: number;
  pendingCount: number;
  items: ItemAnalysisRow[];
}

const roundTo = (val: number, decimals: number): number => {
  const factor = Math.pow(10, decimals);
  return Math.round((val + Number.EPSILON) * factor) / factor;
};

/**
 * Official DepEd Order No. 8, s. 2015 Transmutation Table (60% -> 75, 100% -> 100).
 */
export function computeDepEdTransmutedGrade(percentage: number): number {
  const pct = Math.max(0, Math.min(100, percentage));
  if (pct === 100) return 100;
  if (pct >= 98.4) return 99;
  if (pct >= 96.8) return 98;
  if (pct >= 95.2) return 97;
  if (pct >= 93.6) return 96;
  if (pct >= 92.0) return 95;
  if (pct >= 90.4) return 94;
  if (pct >= 88.8) return 93;
  if (pct >= 87.2) return 92;
  if (pct >= 85.6) return 91;
  if (pct >= 84.0) return 90;
  if (pct >= 82.4) return 89;
  if (pct >= 80.8) return 88;
  if (pct >= 79.2) return 87;
  if (pct >= 77.6) return 86;
  if (pct >= 76.0) return 85;
  if (pct >= 74.4) return 84;
  if (pct >= 72.8) return 83;
  if (pct >= 71.2) return 82;
  if (pct >= 69.6) return 81;
  if (pct >= 68.0) return 80;
  if (pct >= 66.4) return 79;
  if (pct >= 64.8) return 78;
  if (pct >= 63.2) return 77;
  if (pct >= 61.6) return 76;
  if (pct >= 60.0) return 75;
  // Below 60%: steps of 4% from 74 down to 60
  return Math.min(74, 60 + Math.floor(pct / 4));
}

/**
 * Computes the equivalent grade for a given percentage score and pass status.
 */
export function computeEquivalentGrade(
  percentage: number,
  passed: boolean,
  scale: GradeScaleType = 'deped_transmuted'
): EquivalentGradeResult {
  const pct = Math.max(0, Math.min(100, percentage));

  if (scale === 'deped_transmuted') {
    const transmuted = computeDepEdTransmutedGrade(pct);
    let descriptor = 'Did Not Meet Expectations';
    if (transmuted >= 90) descriptor = 'Outstanding';
    else if (transmuted >= 85) descriptor = 'Very Satisfactory';
    else if (transmuted >= 80) descriptor = 'Satisfactory';
    else if (transmuted >= 75) descriptor = 'Fairly Satisfactory';

    // Respect quiz passing threshold if quiz uses a non-60% cut-off
    if (!passed && transmuted >= 75) {
      descriptor = 'Below Passing Cutoff';
    }

    return {
      shortLabel: String(transmuted),
      display: `${transmuted} (${descriptor})`,
      descriptor,
      isPassing: passed,
    };
  }

  if (scale === 'ph_college') {
    let gpa = '5.00';
    let descriptor = 'Failed';
    if (!passed) {
      gpa = '5.00';
      descriptor = 'Failed';
    } else if (pct >= 97) {
      gpa = '1.00';
      descriptor = 'Excellent';
    } else if (pct >= 94) {
      gpa = '1.25';
      descriptor = 'Superior';
    } else if (pct >= 91) {
      gpa = '1.50';
      descriptor = 'Very Good';
    } else if (pct >= 88) {
      gpa = '1.75';
      descriptor = 'Good';
    } else if (pct >= 85) {
      gpa = '2.00';
      descriptor = 'Meritorious';
    } else if (pct >= 82) {
      gpa = '2.25';
      descriptor = 'Satisfactory';
    } else if (pct >= 79) {
      gpa = '2.50';
      descriptor = 'Fairly Satisfactory';
    } else if (pct >= 75) {
      gpa = '2.75';
      descriptor = 'Fair';
    } else {
      gpa = '3.00';
      descriptor = 'Passed';
    }
    return {
      shortLabel: gpa,
      display: `${gpa} (${descriptor})`,
      descriptor,
      isPassing: passed,
    };
  }

  // Standard Letter Grade (A+ .. F)
  if (!passed) {
    return {
      shortLabel: 'F',
      display: 'F (Failed)',
      descriptor: 'Failed',
      isPassing: false,
    };
  }
  if (pct >= 96) return { shortLabel: 'A+', display: 'A+ (Outstanding)', descriptor: 'Outstanding', isPassing: true };
  if (pct >= 90) return { shortLabel: 'A', display: 'A (Excellent)', descriptor: 'Excellent', isPassing: true };
  if (pct >= 85) return { shortLabel: 'B+', display: 'B+ (Very Good)', descriptor: 'Very Good', isPassing: true };
  if (pct >= 80) return { shortLabel: 'B', display: 'B (Good)', descriptor: 'Good', isPassing: true };
  if (pct >= 75) return { shortLabel: 'C+', display: 'C+ (Satisfactory)', descriptor: 'Satisfactory', isPassing: true };
  return { shortLabel: 'C', display: 'C (Passed)', descriptor: 'Passed', isPassing: true };
}

/**
 * Joins ExamResult records with full Student, ClassRoom (section), and Quiz metadata,
 * and computes rank and equivalent grade.
 */
export function enrichStudentResults(
  results: ExamResult[],
  students: Student[],
  classes: ClassRoom[],
  quizzes: Quiz[],
  gradeScale: GradeScaleType = 'deped_transmuted'
): EnrichedStudentResult[] {
  const studentById = new Map<string, Student>();
  const studentByNumber = new Map<string, Student>();
  const studentByLrn = new Map<string, Student>();

  students.forEach((s) => {
    studentById.set(s.id, s);
    if (s.student_number) studentByNumber.set(s.student_number.trim(), s);
    if (s.lrn) studentByLrn.set(s.lrn.trim(), s);
  });

  const classById = new Map<string, ClassRoom>();
  classes.forEach((c) => classById.set(c.id, c));

  const quizById = new Map<string, Quiz>();
  quizzes.forEach((q) => quizById.set(q.id, q));

  const enriched: EnrichedStudentResult[] = results.map((r) => {
    const studentObj =
      (r.student_id ? studentById.get(r.student_id) : undefined) ||
      (r.raw_student_number ? studentByNumber.get(r.raw_student_number.trim()) : undefined) ||
      (r.raw_lrn ? studentByLrn.get(r.raw_lrn.trim()) : undefined) ||
      r.student ||
      undefined;

    const quizObj = quizById.get(r.quiz_id) || r.quiz || undefined;

    const classObj =
      (quizObj && 'class_id' in quizObj && quizObj.class_id ? classById.get(quizObj.class_id) : undefined) ||
      (studentObj?.classes && studentObj.classes.length > 0 ? studentObj.classes[0] : undefined);

    const studentIdNumber = studentObj?.student_number || r.raw_student_number || 'N/A';
    const lrn = studentObj?.lrn || r.raw_lrn || null;
    const studentName = studentObj
      ? `${studentObj.last_name}, ${studentObj.first_name}`
      : r.raw_student_number
      ? `Unregistered (#${r.raw_student_number})`
      : 'Unassigned Student';

    const gradeLevel = studentObj?.grade_level?.trim() || 'Not Set';
    const section = classObj?.section?.trim() || classObj?.name?.trim() || 'Unassigned';
    const className = classObj?.name?.trim() || quizObj?.class_name || 'General';

    const totalItems =
      quizObj?.total_questions ||
      r.quiz?.total_questions ||
      (r.correct_count + r.incorrect_count + r.unanswered_count);

    const passingThreshold = quizObj?.passing_percentage ?? 60;
    const incorrectCount = r.incorrect_count + r.unanswered_count;
    const passed = Boolean(r.passed);

    return {
      id: r.id,
      result: r,
      quizId: r.quiz_id,
      quizTitle: quizObj?.title || 'Quiz Assessment',
      studentIdNumber,
      lrn,
      studentName,
      gradeLevel,
      section,
      className,
      score: r.total_score,
      maxScore: r.max_score,
      totalItems,
      percentage: roundTo(r.percentage, 1),
      correctCount: r.correct_count,
      incorrectCount,
      wrongCount: r.incorrect_count,
      blankCount: r.unanswered_count,
      passed,
      passingThreshold,
      equivalentGrade: computeEquivalentGrade(r.percentage, passed, gradeScale),
      rank: 0,
      scannedAt: r.scanned_at,
    };
  });

  // Assign dense/competition ranks based on percentage then raw score descending
  const sortedForRank = [...enriched].sort((a, b) => {
    if (b.percentage !== a.percentage) return b.percentage - a.percentage;
    return b.score - a.score;
  });

  let currentRank = 1;
  sortedForRank.forEach((item, idx) => {
    if (
      idx > 0 &&
      (item.percentage < sortedForRank[idx - 1].percentage ||
        item.score < sortedForRank[idx - 1].score)
    ) {
      currentRank = idx + 1;
    }
    item.rank = currentRank;
  });

  return enriched;
}

/**
 * Computes complete Summary of Scores metrics from actual student exam results.
 */
export function computeScoreSummary(
  enrichedResults: EnrichedStudentResult[],
  selectedQuiz?: Quiz | null
): ScoreSummaryMetrics {
  const n = enrichedResults.length;
  const passingThreshold = selectedQuiz?.passing_percentage ?? 60;

  if (n === 0) {
    return {
      totalStudents: 0,
      uniqueStudents: 0,
      totalItems: selectedQuiz ? selectedQuiz.total_questions : null,
      totalItemsLabel: selectedQuiz ? `${selectedQuiz.total_questions} items` : 'No exams',
      highestScore: 0,
      highestMaxScore: 0,
      highestPercentage: 0,
      highestStudentName: null,
      lowestScore: 0,
      lowestMaxScore: 0,
      lowestPercentage: 0,
      lowestStudentName: null,
      classAveragePercentage: 0,
      classAverageRawScore: 0,
      classAverageMaxScore: 0,
      medianPercentage: 0,
      stdDevPercentage: 0,
      passedCount: 0,
      failedCount: 0,
      passingRate: 0,
      passingThreshold,
      overallPerformanceTier: {
        label: 'No Data Yet',
        description: 'Scan or upload student answer sheets to view overall class performance.',
        variant: 'default',
      },
      scoreDistribution: [
        { range: '0-49%', count: 0, percentage: 0, isPassingBracket: false },
        { range: '50-59%', count: 0, percentage: 0, isPassingBracket: false },
        { range: '60-69%', count: 0, percentage: 0, isPassingBracket: true },
        { range: '70-79%', count: 0, percentage: 0, isPassingBracket: true },
        { range: '80-89%', count: 0, percentage: 0, isPassingBracket: true },
        { range: '90-100%', count: 0, percentage: 0, isPassingBracket: true },
      ],
      passFailChartData: [],
    };
  }

  const uniqueKeys = new Set(
    enrichedResults.map((r) => r.result.student_id || r.studentIdNumber || r.id)
  );

  // Determine total items display
  const itemCounts = new Set(enrichedResults.map((r) => r.totalItems));
  let totalItems: number | null = selectedQuiz ? selectedQuiz.total_questions : null;
  let totalItemsLabel = '';
  if (selectedQuiz) {
    totalItems = selectedQuiz.total_questions;
    totalItemsLabel = `${selectedQuiz.total_questions} items`;
  } else if (itemCounts.size === 1) {
    const single = Array.from(itemCounts)[0];
    totalItems = single;
    totalItemsLabel = `${single} items`;
  } else {
    const arr = Array.from(itemCounts);
    totalItems = null;
    totalItemsLabel = `${Math.min(...arr)}–${Math.max(...arr)} items`;
  }

  // Highest and lowest by raw percentage (tie-break by raw score)
  let highest = enrichedResults[0];
  let lowest = enrichedResults[0];
  let sumPct = 0;
  let sumRaw = 0;
  let sumMax = 0;
  let passedCount = 0;

  enrichedResults.forEach((r) => {
    const rawPct = r.result.percentage;
    const highRawPct = highest.result.percentage;
    const lowRawPct = lowest.result.percentage;
    if (rawPct > highRawPct || (rawPct === highRawPct && r.score > highest.score)) {
      highest = r;
    }
    if (rawPct < lowRawPct || (rawPct === lowRawPct && r.score < lowest.score)) {
      lowest = r;
    }
    sumPct += rawPct;
    sumRaw += r.score;
    sumMax += r.maxScore;
    if (r.passed) passedCount++;
  });

  const failedCount = n - passedCount;
  const rawMeanPct = sumPct / n;
  const classAveragePercentage = roundTo(rawMeanPct, 1);
  const classAverageRawScore = roundTo(sumRaw / n, 1);
  const classAverageMaxScore = roundTo(sumMax / n, 1);
  const passingRate = roundTo((passedCount / n) * 100, 1);

  // Median (computed from unrounded percentages, then rounded to 1 decimal)
  const sortedPcts = enrichedResults.map((r) => r.result.percentage).sort((a, b) => a - b);
  const mid = Math.floor(sortedPcts.length / 2);
  const medianPercentage =
    sortedPcts.length % 2 !== 0
      ? roundTo(sortedPcts[mid], 1)
      : roundTo((sortedPcts[mid - 1] + sortedPcts[mid]) / 2, 1);

  // Standard Deviation (population SD of class scores from unrounded mean)
  const variance =
    enrichedResults.reduce((acc, r) => acc + Math.pow(r.result.percentage - rawMeanPct, 2), 0) / n;
  const stdDevPercentage = roundTo(Math.sqrt(variance), 1);

  // Overall Class Performance tier
  let overallPerformanceTier: ScoreSummaryMetrics['overallPerformanceTier'];
  if (classAveragePercentage >= 85 && passingRate >= 80) {
    overallPerformanceTier = {
      label: 'Outstanding Mastery',
      description: `Strong class mastery with a ${classAveragePercentage}% mean score and ${passingRate}% passing rate.`,
      variant: 'success',
    };
  } else if (classAveragePercentage >= 75 && passingRate >= 70) {
    overallPerformanceTier = {
      label: 'Proficient / Satisfactory',
      description: `Solid overall performance (${classAveragePercentage}% average, ${passingRate}% passing rate).`,
      variant: 'info',
    };
  } else if (classAveragePercentage >= passingThreshold && passingRate >= 50) {
    overallPerformanceTier = {
      label: 'Developing Performance',
      description: `Class average (${classAveragePercentage}%) meets threshold, with room for targeted topic review.`,
      variant: 'warning',
    };
  } else {
    overallPerformanceTier = {
      label: 'Needs Intervention',
      description: `Class average (${classAveragePercentage}%) or passing rate (${passingRate}%) indicates remediation is needed.`,
      variant: 'danger',
    };
  }

  const brackets = [
    { range: '0-49%', min: -Infinity, max: 50, isPassingBracket: 49 >= passingThreshold },
    { range: '50-59%', min: 50, max: 60, isPassingBracket: 59 >= passingThreshold },
    { range: '60-69%', min: 60, max: 70, isPassingBracket: 69 >= passingThreshold },
    { range: '70-79%', min: 70, max: 80, isPassingBracket: 79 >= passingThreshold },
    { range: '80-89%', min: 80, max: 90, isPassingBracket: 89 >= passingThreshold },
    { range: '90-100%', min: 90, max: Infinity, isPassingBracket: 100 >= passingThreshold },
  ];

  const scoreDistribution: ScoreDistributionBucket[] = brackets.map((b) => {
    const count = enrichedResults.filter((r) => r.percentage >= b.min && r.percentage < b.max).length;
    return {
      range: b.range,
      count,
      percentage: roundTo((count / n) * 100, 1),
      isPassingBracket: b.isPassingBracket,
    };
  });

  const passFailChartData = [
    {
      name: 'Passed',
      value: passedCount,
      percentage: passingRate,
      color: '#10b981',
    },
    {
      name: 'Failed',
      value: failedCount,
      percentage: roundTo(100 - passingRate, 1),
      color: '#f43f5e',
    },
  ];

  return {
    totalStudents: n,
    uniqueStudents: uniqueKeys.size,
    totalItems,
    totalItemsLabel,
    highestScore: highest.score,
    highestMaxScore: highest.maxScore,
    highestPercentage: highest.percentage,
    highestStudentName: highest.studentName,
    lowestScore: lowest.score,
    lowestMaxScore: lowest.maxScore,
    lowestPercentage: lowest.percentage,
    lowestStudentName: lowest.studentName,
    classAveragePercentage,
    classAverageRawScore,
    classAverageMaxScore,
    medianPercentage,
    stdDevPercentage,
    passedCount,
    failedCount,
    passingRate,
    passingThreshold,
    overallPerformanceTier,
    scoreDistribution,
    passFailChartData,
  };
}

/**
 * Computes complete Psychometric Item Analysis for a specific quiz from actual student responses.
 * Uses standard Difficulty Index (p = R / N) and Discrimination Index (D = (Ru - Rl) / n_g)
 * via Kelley's 27% upper/lower group method (falling back to top/bottom half for N = 2..3).
 */
export function computeItemAnalysis(
  quiz: Quiz,
  results: ExamResult[],
  answerKeys: AnswerKey[]
): ItemAnalysisSummary {
  const totalItems = quiz.total_questions;
  const gradedPapersCount = results.length;

  // Keep only results that belong to this quiz and have per-question answers
  const quizResults = results.filter((r) => r.quiz_id === quiz.id);
  const resultsWithAnswers = quizResults.filter((r) => Array.isArray(r.answers) && r.answers.length > 0);
  const papersWithItemDataCount = resultsWithAnswers.length;
  const papersMissingItemDataCount = quizResults.length - papersWithItemDataCount;

  // Rank students deterministically by total_score descending, then correct_count, then percentage
  const rankedResults = [...resultsWithAnswers].sort((a, b) => {
    if (b.total_score !== a.total_score) return b.total_score - a.total_score;
    if (b.correct_count !== a.correct_count) return b.correct_count - a.correct_count;
    if (b.percentage !== a.percentage) return b.percentage - a.percentage;
    return a.id.localeCompare(b.id);
  });

  const N = rankedResults.length;
  let groupSize = 0;
  let upperLowerMethodLabel = 'Insufficient data (need ≥ 2 graded papers)';

  if (N >= 4) {
    groupSize = Math.max(1, Math.min(Math.floor(N / 2), Math.round(0.27 * N)));
    upperLowerMethodLabel = `Kelley's 27% Rule (Top ${groupSize} vs Bottom ${groupSize} of ${N})`;
  } else if (N >= 2) {
    groupSize = 1;
    upperLowerMethodLabel = `Top vs Bottom Split (Top 1 vs Bottom 1 of ${N})`;
  }

  const upperGroup = groupSize > 0 ? rankedResults.slice(0, groupSize) : [];
  const lowerGroup = groupSize > 0 ? rankedResults.slice(N - groupSize) : [];

  // Pre-index answers by resultId -> questionNumber -> ExamAnswer for O(1) lookup
  const answerLookup = new Map<string, Map<number, ExamAnswer>>();
  resultsWithAnswers.forEach((r) => {
    const qMap = new Map<number, ExamAnswer>();
    (r.answers || []).forEach((a) => qMap.set(a.question_number, a));
    answerLookup.set(r.id, qMap);
  });

  const items: ItemAnalysisRow[] = [];

  for (let q = 1; q <= totalItems; q++) {
    const keyItem = answerKeys.find((k) => k.question_number === q);
    let correctOptions =
      keyItem?.correct_options && keyItem.correct_options.length > 0
        ? keyItem.correct_options.map((opt) => opt.toUpperCase())
        : [];

    // Fallback across all papers' stored answer key snapshots if answer_keys wasn't provided or incomplete
    if (correctOptions.length === 0 && resultsWithAnswers.length > 0) {
      for (const r of resultsWithAnswers) {
        const sampleAns = answerLookup.get(r.id)?.get(q);
        if (sampleAns?.correct_options && sampleAns.correct_options.length > 0) {
          correctOptions = sampleAns.correct_options.map((opt) => opt.toUpperCase());
          break;
        }
      }
    }

    const hasMissingKey = correctOptions.length === 0;
    const correctOptionLabel = hasMissingKey ? 'Missing' : correctOptions.join('/');
    const isBonus = Boolean(keyItem?.is_bonus);
    const isExcluded = Boolean(keyItem?.is_excluded);

    const isAnswerCorrect = (ans: ExamAnswer | undefined): boolean => {
      if (!ans || isExcluded) return false;
      // If stored answer had no correct_options snapshot at scan time, re-check against loaded key
      if ((!ans.correct_options || ans.correct_options.length === 0) && correctOptions.length > 0) {
        if (ans.is_blank || ans.is_multiple || !ans.marked_options || ans.marked_options.length === 0) {
          return false;
        }
        return ans.marked_options.some((opt) => correctOptions.includes(opt.toUpperCase()));
      }
      return Boolean(ans.is_correct);
    };

    let totalResponses = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let blankCount = 0;
    let missingAnswerCount = 0;
    let multipleCount = 0;

    const choiceCounts: Record<ChoiceKey, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
    const upperChoiceCounts: Record<ChoiceKey, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
    const lowerChoiceCounts: Record<ChoiceKey, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };

    resultsWithAnswers.forEach((r) => {
      const ans = answerLookup.get(r.id)?.get(q);
      // Every graded paper in resultsWithAnswers counts toward N; missing item rows count as unanswered/incorrect
      totalResponses++;

      if (!ans) {
        missingAnswerCount++;
        blankCount++;
        return;
      }

      if (isAnswerCorrect(ans)) {
        correctCount++;
      } else if (ans.is_blank || !ans.marked_options || ans.marked_options.length === 0) {
        blankCount++;
      } else {
        wrongCount++;
      }

      if (ans.is_multiple) {
        multipleCount++;
      }

      (ans.marked_options || []).forEach((opt) => {
        const upper = opt.toUpperCase() as ChoiceKey;
        if (upper in choiceCounts) {
          choiceCounts[upper]++;
        }
      });
    });

    const incorrectCount = totalResponses - correctCount;
    const correctPercentage = totalResponses > 0 ? roundTo((correctCount / totalResponses) * 100, 1) : 0;
    const incorrectPercentage = totalResponses > 0 ? roundTo(100 - correctPercentage, 1) : 0;

    // Difficulty Index (p = R / N)
    const pRaw = totalResponses > 0 ? correctCount / totalResponses : null;
    const difficultyIndex = pRaw !== null ? roundTo(pRaw, 2) : null;

    let difficultyInterpretation: DifficultyInterpretation = 'No Data';
    if (pRaw !== null) {
      if (pRaw > 0.75) difficultyInterpretation = 'Easy';
      else if (pRaw >= 0.25) difficultyInterpretation = 'Average';
      else difficultyInterpretation = 'Difficult';
    }

    // Discrimination Index (D = (Ru - Rl) / n_g)
    let upperCorrectCount = 0;
    let lowerCorrectCount = 0;

    if (groupSize > 0) {
      upperGroup.forEach((r) => {
        const ans = answerLookup.get(r.id)?.get(q);
        if (isAnswerCorrect(ans)) upperCorrectCount++;
        (ans?.marked_options || []).forEach((opt) => {
          const upper = opt.toUpperCase() as ChoiceKey;
          if (upper in upperChoiceCounts) upperChoiceCounts[upper]++;
        });
      });

      lowerGroup.forEach((r) => {
        const ans = answerLookup.get(r.id)?.get(q);
        if (isAnswerCorrect(ans)) lowerCorrectCount++;
        (ans?.marked_options || []).forEach((opt) => {
          const upper = opt.toUpperCase() as ChoiceKey;
          if (upper in lowerChoiceCounts) lowerChoiceCounts[upper]++;
        });
      });
    }

    const dRaw = groupSize > 0 ? (upperCorrectCount - lowerCorrectCount) / groupSize : null;
    const discriminationIndex = dRaw !== null ? roundTo(dRaw, 2) : null;

    let discriminationInterpretation: DiscriminationInterpretation = 'Insufficient Data';
    if (dRaw !== null) {
      if (dRaw >= 0.4) discriminationInterpretation = 'Very Good';
      else if (dRaw >= 0.3) discriminationInterpretation = 'Good';
      else if (dRaw >= 0.2) discriminationInterpretation = 'Fair';
      else if (dRaw >= 0) discriminationInterpretation = 'Poor';
      else discriminationInterpretation = 'Defective (Negative)';
    }

    // Effectiveness Identification
    let effectivenessStatus: EffectivenessStatus = 'Pending Data';
    let effectivenessReason = 'Awaiting at least 2 graded responses to evaluate discrimination.';

    if (isExcluded) {
      effectivenessStatus = 'Excluded';
      effectivenessReason = 'Marked as excluded from scoring in the Answer Key.';
    } else if (hasMissingKey) {
      effectivenessStatus = totalResponses === 0 ? 'Pending Data' : 'Ineffective';
      effectivenessReason = 'Missing answer key: configure the correct option in Quizzes → Answer Key to grade this item.';
    } else if (totalResponses === 0) {
      effectivenessStatus = 'Pending Data';
      effectivenessReason = 'No student responses recorded for this item yet.';
    } else if (dRaw === null || pRaw === null) {
      effectivenessStatus = 'Pending Data';
      effectivenessReason = 'At least 2 graded papers are required to compute discrimination index.';
    } else if (dRaw < 0) {
      effectivenessStatus = 'Ineffective';
      effectivenessReason = 'Negative discrimination (D < 0): lower-scoring students answered correctly more often than upper-scoring students. Check answer key or question ambiguity.';
    } else if (pRaw === 1) {
      effectivenessStatus = 'Ineffective';
      effectivenessReason = '100% answered correctly (p = 1.00, D = 0.00): item does not differentiate mastery levels.';
    } else if (pRaw === 0) {
      effectivenessStatus = 'Ineffective';
      effectivenessReason = '0% answered correctly (p = 0.00, D = 0.00): verify answer key or review unlearned material.';
    } else if (dRaw < 0.2) {
      effectivenessStatus = 'Ineffective';
      effectivenessReason = `Low discrimination (D = ${discriminationIndex?.toFixed(2)} < 0.20): fails to distinguish high and low performers.`;
    } else if (pRaw < 0.15) {
      effectivenessStatus = 'Ineffective';
      effectivenessReason = `Extremely difficult (p = ${difficultyIndex?.toFixed(2)} < 0.15): consider revising wording or difficulty.`;
    } else if (pRaw > 0.9) {
      effectivenessStatus = 'Ineffective';
      effectivenessReason = `Overly easy (p = ${difficultyIndex?.toFixed(2)} > 0.90): consider increasing cognitive rigor.`;
    } else {
      effectivenessStatus = 'Effective';
      if (dRaw >= 0.3 && pRaw >= 0.25 && pRaw <= 0.75) {
        effectivenessReason = `Ideal item: strong discrimination (D = ${discriminationIndex?.toFixed(2)}) and balanced difficulty (p = ${difficultyIndex?.toFixed(2)}).`;
      } else {
        effectivenessReason = `Acceptable item: discriminates adequately (D = ${discriminationIndex?.toFixed(2)}) with ${difficultyInterpretation.toLowerCase()} difficulty.`;
      }
    }

    items.push({
      questionNumber: q,
      correctOptions,
      correctOptionLabel,
      hasMissingKey,
      isBonus,
      isExcluded,
      totalResponses,
      correctCount,
      incorrectCount,
      wrongCount,
      blankCount,
      missingAnswerCount,
      multipleCount,
      correctPercentage,
      incorrectPercentage,
      difficultyIndex,
      difficultyInterpretation,
      upperGroupSize: groupSize,
      lowerGroupSize: groupSize,
      upperCorrectCount,
      lowerCorrectCount,
      discriminationIndex,
      discriminationInterpretation,
      effectivenessStatus,
      effectivenessReason,
      choiceCounts,
      upperChoiceCounts,
      lowerChoiceCounts,
    });
  }

  const validDifficultyItems = items.filter((i) => !i.isExcluded && i.difficultyIndex !== null);
  const validDiscriminationItems = items.filter((i) => !i.isExcluded && i.discriminationIndex !== null);

  const averageDifficultyIndex =
    validDifficultyItems.length > 0
      ? roundTo(
          validDifficultyItems.reduce((acc, i) => acc + (i.difficultyIndex || 0), 0) /
            validDifficultyItems.length,
          2
        )
      : null;

  const averageDiscriminationIndex =
    validDiscriminationItems.length > 0
      ? roundTo(
          validDiscriminationItems.reduce((acc, i) => acc + (i.discriminationIndex || 0), 0) /
            validDiscriminationItems.length,
          2
        )
      : null;

  return {
    quizId: quiz.id,
    quizTitle: quiz.title,
    optionsPerQuestion: quiz.options_per_question,
    totalItems,
    gradedPapersCount: quizResults.length,
    papersWithItemDataCount,
    papersMissingItemDataCount,
    missingKeyCount: items.filter((i) => !i.isExcluded && i.hasMissingKey).length,
    upperLowerGroupSize: groupSize,
    upperLowerMethodLabel,
    averageDifficultyIndex,
    averageDiscriminationIndex,
    easyCount: items.filter((i) => !i.isExcluded && i.difficultyInterpretation === 'Easy').length,
    averageCount: items.filter((i) => !i.isExcluded && i.difficultyInterpretation === 'Average').length,
    difficultCount: items.filter((i) => !i.isExcluded && i.difficultyInterpretation === 'Difficult').length,
    effectiveCount: items.filter((i) => i.effectivenessStatus === 'Effective').length,
    ineffectiveCount: items.filter((i) => i.effectivenessStatus === 'Ineffective').length,
    excludedCount: items.filter((i) => i.effectivenessStatus === 'Excluded').length,
    pendingCount: items.filter((i) => i.effectivenessStatus === 'Pending Data').length,
    items,
  };
}
