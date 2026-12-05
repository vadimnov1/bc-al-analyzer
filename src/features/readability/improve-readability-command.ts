import * as vscode from 'vscode';
import type { Span } from '../../core/model/position';
import type {
  ReadabilityOptions,
  ReadabilityPlan,
  ReadabilityScope,
  ReadabilityTarget,
} from '../../core/readability/improve-readability';
import {
  applyEdits,
  findTarget,
  improveReadability,
  spanOfTarget,
} from '../../core/readability/improve-readability';
import type { OffsetSpan } from '../../core/readability/with-fixes';
import { isEditableAlDocument } from '../al-document';
import type { WithQuickFixes } from '../al-language/al-quick-fixes';
import type { BuildVerifier, VerifiedChange } from '../build-verifier/build-verifier';
import { saveWithoutFormatting } from '../build-verifier/build-verifier';
import type { DocumentModelCache } from '../document-model-cache';
import { applyPlan } from './apply-plan';
import { improveProject } from './improve-project';
import { hasWithToQualify, qualifyWith } from './qualify-with';
import { isPreviewEnabled, isQualifyWithEnabled, readOptions } from './readability-options';
import type { ChangePreview } from './readability-preview';
import { reportNothingToDo, reportResult } from './readability-report';

export const IMPROVE_ROUTINE_COMMAND = 'bcAlAnalyzer.improveRoutineReadability';
export const IMPROVE_OBJECT_COMMAND = 'bcAlAnalyzer.improveObjectReadability';
export const IMPROVE_PROJECT_COMMAND = 'bcAlAnalyzer.improveProjectReadability';

export interface ReadabilityServices {
  readonly cache: DocumentModelCache;
  readonly verifier: BuildVerifier;
  readonly preview: ChangePreview;
  readonly withFixes: WithQuickFixes;
}

export type ReadabilityOutcome =
  | { readonly kind: 'notAl' | 'nothingToDo' | 'cancelled' }
  | {
      readonly kind: 'changed';
      readonly plan: ReadabilityPlan;
      readonly withFixes: number;
      readonly result: VerifiedChange;
    };

export function registerReadabilityCommands(services: ReadabilityServices): vscode.Disposable {
  return vscode.Disposable.from(
    vscode.commands.registerCommand(IMPROVE_ROUTINE_COMMAND, () =>
      improveActiveEditor(services, 'routine'),
    ),
    vscode.commands.registerCommand(IMPROVE_OBJECT_COMMAND, () =>
      improveActiveEditor(services, 'object'),
    ),
    vscode.commands.registerCommand(IMPROVE_PROJECT_COMMAND, () => improveProject(services)),
  );
}

export async function improveActiveEditor(
  services: ReadabilityServices,
  scope: ReadabilityScope,
): Promise<ReadabilityOutcome> {
  const editor = vscode.window.activeTextEditor;
  if (editor === undefined || !isEditableAlDocument(editor.document)) {
    void vscode.window.showWarningMessage(vscode.l10n.t('Open an AL file first.'));
    return { kind: 'notAl' };
  }
  const { document, selection } = editor;
  // The cursor may move and the code may be formatted before the change, so the target is fixed.
  const target = findTarget(
    services.cache.get(document),
    document.offsetAt(selection.active),
    scope,
  );
  const options = await readOptions(document);
  const planned = makePlan(services, document, target, options);
  const span = (): OffsetSpan | undefined => target && currentSpan(services, document, target);
  const hasWith = isQualifyWithEnabled() && hasWithToQualify({ target: scope, document, span });
  if (target === undefined || (planned.edits.length === 0 && !hasWith)) {
    reportNothingToDo(planned, scope);
    return { kind: 'nothingToDo' };
  }
  return verify(services, document, target, options);
}

async function verify(
  services: ReadabilityServices,
  document: vscode.TextDocument,
  target: ReadabilityTarget,
  options: ReadabilityOptions,
): Promise<ReadabilityOutcome> {
  const title = vscode.l10n.t('Improving {0} and building…', target.name);
  const location = vscode.ProgressLocation.Notification;
  const scope = target.routineIndex === undefined ? 'object' : 'routine';
  let plan = makePlan(services, document, target, options);
  let withFixes = 0;
  // An object, because TypeScript does not see that the callback sets it.
  const state: { answer: Answer } = { answer: 'apply' };
  const result = await vscode.window.withProgress(
    { location, title, cancellable: true },
    (_progress, token) =>
      services.verifier.run(document, token, async () => {
        const before = document.getText();
        if (isQualifyWithEnabled()) {
          const span = (): OffsetSpan | undefined => currentSpan(services, document, target);
          const request = { target: scope, document, span } as const;
          withFixes = (await qualifyWith(services.withFixes, request, token)).fixes;
        }
        plan = makePlan(services, document, target, options);
        if (isPreviewEnabled()) {
          state.answer = await confirm(services, document, before, plan, target, token);
          if (state.answer !== 'apply') {
            return [];
          }
        }
        // The preview may have hidden the editor.
        const editor = await vscode.window.showTextDocument(document);
        plan = makePlan(services, document, target, options);
        const isChanged = (await applyPlan(editor, plan, target)) || withFixes > 0;
        return isChanged ? [document] : [];
      }),
  );
  if (state.answer === 'edited') {
    reportEditedDuringPreview(target.name, withFixes);
  }
  if (state.answer !== 'apply') {
    return { kind: 'cancelled' };
  }
  reportResult({ ...plan, withFixes }, target.name, result);
  return { kind: 'changed', plan, withFixes, result };
}

/** `edited`: the user changed the document during the preview, so the plan no longer fits. */
type Answer = 'apply' | 'declined' | 'edited';

/**
 * Shows everything the command changes, also what AL Language did already. When the user declines or
 * cancels, the document is restored and saved, as it was before.
 */
async function confirm(
  services: ReadabilityServices,
  document: vscode.TextDocument,
  before: string,
  plan: ReadabilityPlan,
  target: ReadabilityTarget,
  token: vscode.CancellationToken,
): Promise<Answer> {
  const shown = document.getText();
  const after = applyEdits(shown, plan.edits);
  if (after === before) {
    return 'apply';
  }
  const isApplied = await services.preview.confirm(document, before, after, target.name, token);
  if (document.getText() !== shown) {
    return 'edited';
  }
  if (isApplied && !token.isCancellationRequested) {
    return 'apply';
  }
  if (shown !== before) {
    const edit = new vscode.WorkspaceEdit();
    const end = document.positionAt(shown.length);
    edit.replace(document.uri, new vscode.Range(new vscode.Position(0, 0), end), before);
    await vscode.workspace.applyEdit(edit);
    await saveWithoutFormatting(document);
  }
  return 'declined';
}

/** Undoing would lose what the user typed, so the quick fixes stay, and the user decides. */
function reportEditedDuringPreview(target: string, withFixes: number): void {
  const message =
    withFixes === 0
      ? vscode.l10n.t('{0} was edited during the preview, so nothing was changed.', target)
      : vscode.l10n.t(
          '{0} was edited during the preview, so only the with statements that AL Language qualified are changed. They are not saved and not verified.',
          target,
        );
  void vscode.window.showWarningMessage(message);
}

function currentSpan(
  { cache }: ReadabilityServices,
  document: vscode.TextDocument,
  target: ReadabilityTarget,
): OffsetSpan | undefined {
  const span: Span | undefined = spanOfTarget(cache.get(document), target);
  return span && { start: span.start.offset, end: span.end.offset };
}

function makePlan(
  { cache }: ReadabilityServices,
  document: vscode.TextDocument,
  target: ReadabilityTarget | undefined,
  options: ReadabilityOptions,
): ReadabilityPlan {
  return improveReadability(document.getText(), cache.get(document), target, options);
}
