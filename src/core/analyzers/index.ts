import type { Analyzer } from './analyzer';
import { recordVariablesAnalyzer } from './record-variables';

/** Every analyzer. Features import the analyzer they render; this list is for generic consumers. */
export const analyzers: ReadonlyArray<Analyzer<unknown>> = [recordVariablesAnalyzer];
