import * as vscode from 'vscode';

/** Text of the nearest app.json at or above the folder of the file. */
export async function findAppJson(uri: vscode.Uri): Promise<string | undefined> {
  const folder = await findAppFolder(uri);
  return folder && readText(vscode.Uri.joinPath(folder, 'app.json'));
}

/** The folder of the nearest app.json at or above the folder of the file: the AL project. */
export async function findAppFolder(uri: vscode.Uri): Promise<vscode.Uri | undefined> {
  if (uri.scheme !== 'file') {
    return undefined;
  }
  let folder = vscode.Uri.joinPath(uri, '..');
  for (;;) {
    if (await exists(vscode.Uri.joinPath(folder, 'app.json'))) {
      return folder;
    }
    const parent = vscode.Uri.joinPath(folder, '..');
    if (parent.path === folder.path) {
      return undefined;
    }
    folder = parent;
  }
}

/** The AL files of the project in `folder`, without those of projects nested in it. */
export async function findProjectFiles(folder: vscode.Uri): Promise<ReadonlyArray<vscode.Uri>> {
  const files = await vscode.workspace.findFiles(new vscode.RelativePattern(folder, '**/*.al'));
  const projects = new Map<string, Promise<vscode.Uri | undefined>>();
  const inProject = await Promise.all(
    files.map(async (file) => {
      const directory = vscode.Uri.joinPath(file, '..').toString();
      let project = projects.get(directory);
      if (project === undefined) {
        project = findAppFolder(file);
        projects.set(directory, project);
      }
      return (await project)?.toString() === folder.toString();
    }),
  );
  return files
    .filter((_file, index) => inProject[index])
    .sort((a, b) => a.path.localeCompare(b.path));
}

/** In the encoding VS Code uses for the file (`files.encoding`), not always UTF-8. */
export async function readText(uri: vscode.Uri): Promise<string | undefined> {
  try {
    return await vscode.workspace.decode(await vscode.workspace.fs.readFile(uri), { uri });
  } catch {
    return undefined;
  }
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}
