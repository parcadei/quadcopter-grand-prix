import { describe, expect, it } from 'vitest';
import {
  LESSONS,
  countWords,
  gradeLessonAnswer,
} from '../src/curriculum/lessons';

const BANNED_RUNG_ONE_PATTERN =
  /\b(PID|DAE|Lyapunov|Bistable|Euler|2-DOF|Algebraic Loop)\b/i;

describe('curriculum lessons', () => {
  it('contains exactly eight lessons indexed 0 through 7', () => {
    expect(LESSONS).toHaveLength(8);
    const visualKeys = LESSONS.flatMap(lesson => lesson.gmScript.bookBeats.map(beat => beat.visualKey));
    expect(new Set(visualKeys).size).toBe(16);
    LESSONS.forEach((lesson, index) => {
      expect(lesson.id).toBe(index);
      const { bookBeats, visBeats, beat4Name } = lesson.gmScript;
      expect(lesson.title).toContain(['Droop', 'Servo', 'Feedforward', 'Positive Feedback',
        'Lens', 'Forward Euler', 'Algebraic Loops', 'Normalization'][index]);
      expect(bookBeats).toHaveLength(2);
      expect(visBeats).toHaveLength(index === 0 || index === 4 || index === 7 ? 2 : 1);
      for (const beat of [...bookBeats, ...visBeats, beat4Name]) {
        expect(beat.sayBullets).toHaveLength(3);
        expect(countWords(beat.speakerNote)).toBeGreaterThanOrEqual(55);
        expect(countWords(beat.speakerNote)).toBeLessThanOrEqual(145);
      }
    });
  });

  it('gives every lesson exactly one correct option with ids A, B, and C', () => {
    for (const lesson of LESSONS) {
      expect(lesson.options.map((option) => option.id)).toEqual([
        'A',
        'B',
        'C',
      ]);
      expect(lesson.options.filter((option) => option.correct)).toHaveLength(1);
    }
  });

  it('keeps every diagnostic feedback between 8 and 40 words', () => {
    for (const lesson of LESSONS) {
      for (const option of lesson.options) {
        const words = countWords(option.diagnosticFeedback);
        expect(words).toBeGreaterThanOrEqual(8);
        expect(words).toBeLessThanOrEqual(40);
      }
    }
  });

  it('keeps raw jargon out of Rung 1 hooks', () => {
    for (const lesson of LESSONS) {
      expect(lesson.dayZeroHook).not.toMatch(BANNED_RUNG_ONE_PATTERN);
      expect(lesson.fastTrackHook).not.toMatch(BANNED_RUNG_ONE_PATTERN);
    }
  });

  it('grounds Lesson 3 feedforward in gate preview and an anemometer, not optical air sensing', () => {
    const lesson = LESSONS[2];
    const text = [
      lesson.title,
      lesson.dayZeroHook,
      lesson.fastTrackHook,
      lesson.sceneLeftLabel,
      lesson.sceneRightLabel,
      lesson.altViewLabel,
      lesson.rung2Prose,
      lesson.rung2StopMapping,
      lesson.rung3Question,
      ...lesson.options.filter(option => option.correct).map(
        (option) => `${option.label} ${option.diagnosticFeedback}`
      ),
      lesson.rung4RetiredFormalism,
      lesson.rung4TransferBridge,
    ].join(' ');

    expect(lesson.options.find(option => option.correct)?.label).toMatch(/gate.*anemometer/i);
    expect(text.toLowerCase()).toContain('anemometer');
    expect(text).not.toMatch(/\blidar\b/i);
    expect(text).not.toMatch(
      /(camera|optical)[^.]*\b(see|sees|detect|detects|watch|watches)\b[^.]*\b(invisible|clean|empty)\b[^.]*\b(air|wind)\b/i
    );
  });

  it('counts words deterministically', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('   ')).toBe(0);
    expect(countWords('  one   two ')).toBe(2);
  });

  it('keeps the fourth poll conversational and grades the latch diagnosis', () => {
    const words = countWords(LESSONS[3].gmScript.beat3Poll.speakerNote!);
    expect(words).toBeGreaterThanOrEqual(55);
    expect(words).toBeLessThanOrEqual(145);
    expect(gradeLessonAnswer(3, 'B').correct).toBe(true);
  });

  it('grades valid answers and reports word counts', () => {
    const lesson = LESSONS[0];
    const correct = lesson.options.find((option) => option.correct);
    if (!correct) {
      throw new Error('Expected Lesson 0 to have a correct option.');
    }

    const result = gradeLessonAnswer(0, correct.id);
    expect(result.valid).toBe(true);
    expect(result.correct).toBe(true);
    expect(result.feedback).toBe(correct.diagnosticFeedback);
    expect(result.wordCount).toBe(countWords(correct.diagnosticFeedback));
    expect(result.wordCount).toBeLessThanOrEqual(40);
  });

  it('handles out-of-range lessons and invalid option ids without throwing', () => {
    expect(() => gradeLessonAnswer(-1, 'A')).not.toThrow();
    expect(gradeLessonAnswer(-1, 'A').valid).toBe(false);
    expect(gradeLessonAnswer(8, 'A').valid).toBe(false);
    expect(gradeLessonAnswer(0, 'Z').valid).toBe(false);
    expect(gradeLessonAnswer(0, '').valid).toBe(false);
    expect(gradeLessonAnswer(0, 'a').valid).toBe(true);
  });
});
