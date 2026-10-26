import { normalizeTranscript } from '../utils/arabic';

export interface AlignmentResult {
  isMistake: boolean;
  mistakeWord?: string;
  expectedWord?: string;
  confidence: number;
}

/**
 * Instant local word-by-word alignment against expected Warsh text
 */
export class LocalQuranAligner {
  private expectedWords: string[] = [];
  private expectedOriginalWords: string[] = [];
  private matchedIndex = 0;
  private errorTolerance = 1;

  constructor(warshAyahText: string) {
    this.setExpectedAyah(warshAyahText);
  }

  public setExpectedAyah(warshAyahText: string): void {
    const origWords = warshAyahText.split(/\s+/).filter(Boolean);
    const norm = normalizeTranscript(warshAyahText);
    this.expectedWords = norm.split(/\s+/).filter(Boolean);
    this.expectedOriginalWords = origWords;
    this.matchedIndex = 0;
  }

  /**
   * Aligns live interim/final transcript text against expected words
   */
  public checkTranscript(transcript: string): AlignmentResult {
    const recitedWords = normalizeTranscript(transcript).split(/\s+/).filter(Boolean);
    if (recitedWords.length === 0) {
      return { isMistake: false, confidence: 0 };
    }

    // Check each newly recited word against current expected position
    let expectedPos = this.matchedIndex;

    for (let i = 0; i < recitedWords.length; i++) {
      const recWord = recitedWords[i];
      if (expectedPos >= this.expectedWords.length) {
        // Extra words recited beyond expected ayah!
        return {
          isMistake: true,
          mistakeWord: recWord,
          expectedWord: 'نهاية الآية',
          confidence: 0.9,
        };
      }

      const expWord = this.expectedWords[expectedPos];

      // Exact match
      if (recWord === expWord) {
        expectedPos++;
        continue;
      }

      // Check small distance / typos vs clear word replacement (e.g. مالك vs ملك)
      if (recWord !== expWord) {
        // Specifically catch Hafs vs Warsh differences, e.g. "مالك" vs "ملك"
        if (expWord === 'ملك' && recWord === 'مالك') {
          return {
            isMistake: true,
            mistakeWord: recWord,
            expectedWord: expWord,
            confidence: 1.0,
          };
        }

        // Levenshtein / edit distance check
        const dist = this.levenshtein(recWord, expWord);
        const maxLen = Math.max(recWord.length, expWord.length);
        const similarity = 1 - dist / maxLen;

        // If very different (> 1 edit in short word, or similarity < 0.75)
        if (similarity < 0.75) {
          return {
            isMistake: true,
            mistakeWord: recWord,
            expectedWord: expWord,
            confidence: 0.85,
          };
        } else {
          // Close enough (minor speech-to-text nuance) -> advance
          expectedPos++;
        }
      }
    }

    this.matchedIndex = Math.max(this.matchedIndex, expectedPos);
    return { isMistake: false, confidence: 0.8 };
  }

  public reset(): void {
    this.matchedIndex = 0;
  }

  private levenshtein(a: string, b: string): number {
    const matrix: number[][] = [];
    for (let i = 0; i <= b.length; i++) {
      matrix[i] = [i];
    }
    for (let j = 0; j <= a.length; j++) {
      matrix[0][j] = j;
    }
    for (let i = 1; i <= b.length; i++) {
      for (let j = 1; j <= a.length; j++) {
        if (b.charAt(i - 1) === a.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            Math.min(matrix[i][j - 1] + 1, matrix[i - 1][j] + 1)
          );
        }
      }
    }
    return matrix[b.length][a.length];
  }
}
