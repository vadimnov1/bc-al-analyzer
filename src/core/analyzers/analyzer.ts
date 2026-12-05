import type { AlFile } from '../model/al-file';

export interface Analyzer<TResult> {
  /** Kebab-case; also the fixture folder name. */
  readonly id: string;
  readonly title: string;
  analyze(file: AlFile): TResult;
}
