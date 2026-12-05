import * as vscode from 'vscode';
import type {
  ReadabilityPlan,
  ReadabilityScope,
  SkippedRoutine,
} from '../../core/readability/improve-readability';
import type { CompilerError } from '../../core/verification/new-errors';
import type { VerifiedChange } from '../build-verifier/build-verifier';

/** What a command did, for the message. */
export interface ReadabilitySummary {
  readonly applied: ReadonlyMap<string, number>;
  readonly skipped: ReadonlyArray<SkippedRoutine>;
  /** Quick fixes of AL Language that qualified `with`. */
  readonly withFixes: number;
  /** Changed files, for the project command. */
  readonly files?: number;
}

export function reportNothingToDo(plan: ReadabilityPlan, scope: ReadabilityScope): void {
  if (plan.target === undefined) {
    const hint =
      scope === 'routine'
        ? vscode.l10n.t('Place the cursor in a procedure or trigger.')
        : vscode.l10n.t('Place the cursor in an AL object.');
    void vscode.window.showWarningMessage(hint);
    return;
  }
  const nothing = vscode.l10n.t('{0}: nothing to improve.', plan.target);
  void vscode.window.showInformationMessage(nothing + skippedText(plan));
}

export function reportResult(
  plan: ReadabilitySummary,
  target: string,
  result: VerifiedChange,
): void {
  const total = [...plan.applied.values()].reduce((sum, count) => sum + count, plan.withFixes);
  const changes =
    plan.files === undefined
      ? vscode.l10n.t('{0}: {1} improvements.', target, total)
      : vscode.l10n.t('{0}: {1} improvements in {2} files.', target, total, plan.files);
  switch (result.kind) {
    case 'busy':
      void vscode.window.showWarningMessage(vscode.l10n.t('Another change is being verified.'));
      return;
    case 'cancelled':
      return;
    case 'timedOut':
      void vscode.window.showWarningMessage(
        vscode.l10n.t('{0}: nothing changed, because the build did not finish.', target),
      );
      return;
    case 'unchanged':
      void vscode.window.showInformationMessage(vscode.l10n.t('{0}: nothing changed.', target));
      return;
    case 'ok':
      if (plan.files === undefined) {
        void vscode.window.showInformationMessage(
          `${changes} ${vscode.l10n.t('The project builds.')}${skippedText(plan)}`,
        );
      } else {
        // Without a preview, the change of many files can only be taken back here.
        const message = `${changes} ${vscode.l10n.t('The project builds.')}${skippedText(plan)}`;
        void offerUndo(message, result.undo, false);
      }
      return;
    case 'newErrors':
      void offerUndo(`${changes} ${errorText(result.errors)}`, result.undo);
      return;
    case 'couldNotVerify':
      void offerUndo(`${changes} ${reasonText(result.reason)}`, result.undo);
      return;
  }
}

function reasonText(reason: Extract<VerifiedChange, { kind: 'couldNotVerify' }>['reason']): string {
  switch (reason) {
    case 'brokenBefore':
      return vscode.l10n.t('Not verified: the project did not build before the change either.');
    case 'stopped':
      return vscode.l10n.t('Not verified: the build was cancelled or did not finish.');
    case 'compilerUnavailable':
      return vscode.l10n.t('Not verified: AL Language did not build the project.');
  }
}

function errorText(errors: ReadonlyArray<CompilerError>): string {
  if (errors.length === 0) {
    return vscode.l10n.t('The project no longer builds.');
  }
  const files = [...new Set(errors.map(({ file }) => fileName(file)))].join(', ');
  return vscode.l10n.t(
    'The project no longer builds: {0} new errors in {1}.',
    errors.length,
    files,
  );
}

function fileName(file: string): string {
  return decodeURIComponent(file.slice(file.lastIndexOf('/') + 1));
}

/** A project can skip many routines, so then only their number is shown. */
function skippedText({ skipped, files }: Pick<ReadabilitySummary, 'skipped' | 'files'>): string {
  if (skipped.length === 0) {
    return '';
  }
  if (files !== undefined) {
    return ` ${vscode.l10n.t('Skipped {0} routines.', skipped.length)}`;
  }
  return ` ${vscode.l10n.t('Skipped: {0}.', skipped.map(skippedRoutine).join(', '))}`;
}

function skippedRoutine({ name, reason }: ReadabilityPlan['skipped'][number]): string {
  const texts = {
    preprocessor: vscode.l10n.t('directives'),
    syntax: vscode.l10n.t('not understood'),
    tooComplex: vscode.l10n.t('too complex'),
  };
  return `${name} (${texts[reason]})`;
}

async function offerUndo(
  message: string,
  undo: () => Promise<boolean>,
  isProblem = true,
): Promise<void> {
  const undoLabel = vscode.l10n.t('Undo');
  const problemsLabel = vscode.l10n.t('Show Problems');
  const choice = isProblem
    ? await vscode.window.showWarningMessage(message, undoLabel, problemsLabel)
    : await vscode.window.showInformationMessage(message, undoLabel);
  if (choice === problemsLabel) {
    await vscode.commands.executeCommand('workbench.actions.view.problems');
  } else if (choice === undoLabel && !(await undo())) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t('A changed file was edited since. Use Undo in the editor.'),
    );
  }
}
