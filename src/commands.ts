// src/commands.ts
import * as vscode from 'vscode';
import { ContextCreatorProvider } from './providers/ContextCreatorProvider';
import { FileItem } from './models/FileItem';

export function registerCommands(
  context: vscode.ExtensionContext,
  provider: ContextCreatorProvider,
  treeView: vscode.TreeView<FileItem>
) {
  context.subscriptions.push(
    treeView.onDidChangeCheckboxState(async evt => {
      for (const [item, state] of evt.items) {
        await provider.toggleCheck(item, state === vscode.TreeItemCheckboxState.Checked);
      }
    }),

    // In your activate() function, register both versions:

    // Command Palette versions (with full prefix)
    vscode.commands.registerCommand('contextCreator.generateFile', () => provider.generateFile()),
    vscode.commands.registerCommand('contextCreator.generateWholeDirectoryTree', () => provider.generateWholeDirectoryTree()),
    vscode.commands.registerCommand('contextCreator.generateSelectedDirectoryTree', () => provider.generateSelectedDirectoryTree()),
    vscode.commands.registerCommand('contextCreator.toggleAllFiles', () => provider.toggleAllFiles()),
    vscode.commands.registerCommand('contextCreator.refresh', () => provider.refresh()),
    vscode.commands.registerCommand('contextCreator.searchFiles', async () => {
      await provider.searchFiles();
      const pattern = provider.getSearchPattern();
      treeView.message = pattern ? `Filtered by: "${pattern}"` : undefined;
    }),
    vscode.commands.registerCommand('contextCreator.checkboxChanged', (item: FileItem) => provider.toggleCheck(item)),
    vscode.commands.registerCommand('contextCreator.openFile', async (item: FileItem) => {
      if (!item || !item.filePath) {
        return;
      }
      try {
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(item.filePath));
        await vscode.window.showTextDocument(doc);
      } catch (error) {
        vscode.window.showErrorMessage(`Unable to open file: ${error instanceof Error ? error.message : error}`);
      }
    }),

    // UI versions (clean titles, call same functions)
    vscode.commands.registerCommand('contextCreator.ui.generateFile', () => provider.generateFile()),
    vscode.commands.registerCommand('contextCreator.ui.generateWholeDirectoryTree', () => provider.generateWholeDirectoryTree()),
    vscode.commands.registerCommand('contextCreator.ui.generateSelectedDirectoryTree', () => provider.generateSelectedDirectoryTree()),
    vscode.commands.registerCommand('contextCreator.ui.toggleAllFiles', () => provider.toggleAllFiles()),
    vscode.commands.registerCommand('contextCreator.ui.refresh', () => provider.refresh()),
    vscode.commands.registerCommand('contextCreator.ui.searchFiles', async () => {
      await provider.searchFiles();
      const pattern = provider.getSearchPattern();
      treeView.message = pattern ? `Filtered by: "${pattern}"` : undefined;
    }),
    vscode.workspace.onDidChangeConfiguration(evt => {
      if (evt.affectsConfiguration('contextCreator')) {
        provider.reloadConfig();
      }
    })
  );
}
