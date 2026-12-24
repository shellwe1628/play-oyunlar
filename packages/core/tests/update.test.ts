import { describe, expect, it } from 'vitest';
import { compareVersions } from '../src/update';

describe('compareVersions', () => {
  it('orders dotted versions numerically', () => {
    expect(compareVersions('1.0.3', '1.0.2')).toBe(1);
    expect(compareVersions('1.0.2', '1.0.3')).toBe(-1);
    expect(compareVersions('1.0.10', '1.0.9')).toBe(1);
    expect(compareVersions('1.1', '1.0.9')).toBe(1);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
    expect(compareVersions('2.0.0', '10.0.0')).toBe(-1);
  });
});

import { REVIEW_GAP_DAYS, REVIEW_PLAY_S, shouldAskReview } from '../src/review';

describe('shouldAskReview', () => {
  const now = Date.UTC(2027, 0, 1);
  it('waits for real play, a second start and the gap since the last ask', () => {
    expect(shouldAskReview({ played: REVIEW_PLAY_S - 1, sessions: 5, askedAt: 0 }, now)).toBe(false);
    expect(shouldAskReview({ played: REVIEW_PLAY_S, sessions: 1, askedAt: 0 }, now)).toBe(false);
    expect(shouldAskReview({ played: REVIEW_PLAY_S, sessions: 2, askedAt: 0 }, now)).toBe(true);
    expect(shouldAskReview({ played: REVIEW_PLAY_S, sessions: 2, askedAt: now - (REVIEW_GAP_DAYS - 1) * 86_400_000 }, now)).toBe(false);
  });
});
