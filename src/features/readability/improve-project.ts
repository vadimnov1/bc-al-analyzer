import * as vscode from 'vscode';
import { parseAl } from '../../core/parser/parser';
import type {
  FileReadabilityPlan,
  ReadabilityOptions,
  SkippedRoutine,
} from '../../core/readability/improve-readability';
import { improveFileReadability } from '../../core/readability/improve-readability';
import { isEditableAlDocument } from '../al-document';
import { findAppFolder, findProjectFiles, readText } from '../al-project';
import type { VerifiedChange } from '../build-verifier/build-verifier';
import { applyFilePlan } from './apply-plan';
import type { ReadabilityServices } from './improve-readability-command';
import { qualifyWith } from './qualify-with';
import { isQualifyWithEnabled, readOptions } from './readability-options';
import type { ReadabilitySummary } from './readability-report';
import { reportResult } from './readability-report';

export type ProjectOutcome =
  | { readonly kind: 'notAl' | 'nothingToDo' }
  | {
      readonly kind: 'changed';
      readonly summary: ReadabilitySummary;
      readonly result: VerifiedChange;
    };

/** Improve Readability of Project: every AL file of the project of the active editor. */
export async function improveProject(services: ReadabilityServices): Promise<ProjectOutcome> {
  const document = vscode.window.activeTextEditor?.document;
  const isAl = document !== undefined && isEditableAlDocument(document);
  const folder = isAl ? await findAppFolder(document.uri) : undefined;
  if (document === undefined || folder === undefined) {
    void vscode.window.showWarningMessage(vscode.l10n.t('Open a file of an AL project first.'));
    return { kind: 'notAl' };
  }
  const name = folder.path.slice(folder.path.lastIndexOf('/') + 1);
  const options = await readOptions(document);
  const files = await findProjectFiles(folder);
  const isQualifying = isQualifyWithEnabled();
  // Diagnostics of files that are not open appear only after a build, so with the quick fixes on,
  // only the build can tell whether there is something to do.
  if (!isQualifying && !(await hasPlannedEdits(services, files, options))) {
    void vscode.window.showInformationMessage(vscode.l10n.t('{0}: nothing to improve.', name));
    return { kind: 'nothingToDo' };
  }
  const summary = new SummaryBuilder();
  const title = vscode.l10n.t('Improving {0} and building…', name);
  const location = vscode.ProgressLocation.Notification;
  const result = await vscode.window.withProgress(
    { location, title, cancellable: true },
    (_progress, token) =>
      services.verifier.run(document, token, async () => {
        if (isQualifying) {
          const request = {
            target: 'project',
            files: new Set(files.map((f) => f.fsPath)),
          } as const;
          summary.addWith(await qualifyWith(services.withFixes, request, token));
        }
        for (const file of files) {
          if (token.isCancellationRequested) {
            break;
          }
          await improveFile(services, file, options, summary);
        }
        return summary.documents;
      }),
  );
  const done = summary.build();
  reportResult(done, name, result);
  return { kind: 'changed', summary: done, result };
}

async function improveFile(
  services: ReadabilityServices,
  file: vscode.Uri,
  options: ReadabilityOptions,
  summary: SummaryBuilder,
): Promise<void> {
  const planned = await planOf(services, file, options);
  if (planned === undefined || planned.plan.edits.length === 0) {
    return;
  }
  // The plan must be made from the text of the document that is changed.
  const document = planned.document ?? (await vscode.workspace.openTextDocument(file));
  const plan =
    planned.document === undefined
      ? improveFileReadability(document.getText(), services.cache.get(document), options)
      : planned.plan;
  if (await applyFilePlan(document, plan)) {
    summary.addPlan(document, plan);
  }
}

async function hasPlannedEdits(
  services: ReadabilityServices,
  files: ReadonlyArray<vscode.Uri>,
  options: ReadabilityOptions,
): Promise<boolean> {
  for (const file of files) {
    if (((await planOf(services, file, options))?.plan.edits.length ?? 0) > 0) {
      return true;
    }
  }
  return false;
}

interface PlannedFile {
  readonly plan: FileReadabilityPlan;
  /** Present when the plan was made from an open document. */
  readonly document?: vscode.TextDocument;
}

/** Plans without opening documents that are not open yet. */
async function planOf(
  { cache }: ReadabilityServices,
  file: vscode.Uri,
  options: ReadabilityOptions,
): Promise<PlannedFile | undefined> {
  const document = vscode.workspace.textDocuments.find(
    (open) => open.uri.toString() === file.toString(),
  );
  if (document !== undefined) {
    return {
      plan: improveFileReadability(document.getText(), cache.get(document), options),
      document,
    };
  }
  const text = await readText(file);
  return text === undefined
    ? undefined
    : { plan: improveFileReadability(text, parseAl(text), options) };
}

class SummaryBuilder {
  private readonly applied = new Map<string, number>();
  private readonly skipped: SkippedRoutine[] = [];
  private readonly changed = new Map<string, vscode.TextDocument>();
  private withFixes = 0;

  get documents(): ReadonlyArray<vscode.TextDocument> {
    return [...this.changed.values()];
  }

  addWith({
    fixes,
    documents,
  }: {
    readonly fixes: number;
    readonly documents: ReadonlyArray<vscode.TextDocument>;
  }): void {
    this.withFixes += fixes;
    for (const document of documents) {
      this.changed.set(document.uri.toString(), document);
    }
  }

  addPlan(document: vscode.TextDocument, plan: FileReadabilityPlan): void {
    this.changed.set(document.uri.toString(), document);
    this.skipped.push(...plan.skipped);
    for (const [rule, count] of plan.applied) {
      this.applied.set(rule, (this.applied.get(rule) ?? 0) + count);
    }
  }

  build(): ReadabilitySummary {
    return {
      applied: this.applied,
      skipped: this.skipped,
      withFixes: this.withFixes,
      files: this.changed.size,
    };
  }
}
