import * as vscode from 'vscode';
import type { RecordCategory, RecordVariablesResult } from '../../core/analyzers/record-variables';
import { RECORD_CATEGORIES } from '../../core/analyzers/record-variables';

const CATEGORY_LABELS: Readonly<Record<RecordCategory, string>> = {
  global: vscode.l10n.t('global'),
  local: vscode.l10n.t('local'),
  parameter: vscode.l10n.t('parameters'),
  return: vscode.l10n.t('return values'),
  implicit: vscode.l10n.t('implicit Rec/xRec'),
  dataitem: vscode.l10n.t('dataitems'),
  tableelement: vscode.l10n.t('table elements'),
};

/** `Record variables: 8 (global 3, local 2)` */
export function summaryText(result: RecordVariablesResult): string {
  const total = vscode.l10n.t('Record variables: {0}', result.total);
  const categories = RECORD_CATEGORIES.filter((category) => result.byCategory[category] > 0).map(
    (category) => `${CATEGORY_LABELS[category]} ${String(result.byCategory[category])}`,
  );
  return categories.length === 0 ? total : `${total} (${categories.join(', ')})`;
}

/** One line per table, then one per object and routine that has records. */
export function detailLines(result: RecordVariablesResult): ReadonlyArray<string> {
  const unknownTable = vscode.l10n.t('(table not named in this file)');
  return [
    summaryText(result),
    vscode.l10n.t('By table:'),
    ...result.byTable.map(({ table, count }) => `  ${table ?? unknownTable}: ${String(count)}`),
    vscode.l10n.t('By object:'),
    ...result.objects.flatMap(({ kind, name, count, routines }) => [
      `  ${kind} ${name}: ${String(count)}`,
      ...routines
        .filter((routine) => routine.count > 0)
        .map((routine) => `    ${routine.name}: ${String(routine.count)}`),
    ]),
  ];
}
