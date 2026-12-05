import * as vscode from 'vscode';
import { parseRuntime } from '../../core/al-project/runtime';
import type { ReadabilityOptions } from '../../core/readability/improve-readability';
import { findAppJson } from '../al-project';

const SECTION = 'bcAlAnalyzer.readability';

export function isPreviewEnabled(): boolean {
  return vscode.workspace.getConfiguration(SECTION).get<boolean>('preview', false);
}

/** Whether to run the `with` quick fixes of AL Language first (qualify-with.md). */
export function isQualifyWithEnabled(): boolean {
  return vscode.workspace.getConfiguration(SECTION).get<boolean>('qualifyWith', true);
}

export async function readOptions(document: vscode.TextDocument): Promise<ReadabilityOptions> {
  const settings = vscode.workspace.getConfiguration(SECTION);
  const appJson = await findAppJson(document.uri);
  const runtime = appJson === undefined ? undefined : parseRuntime(appJson);
  return {
    ...(runtime === undefined ? {} : { runtime }),
    useContinue: settings.get<boolean>('useContinue', true),
    ifChainToCase: settings.get<boolean>('ifChainToCase', false),
  };
}
