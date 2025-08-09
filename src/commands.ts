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
    treeView.onDidChangeCheckboxState(evt => {
      for (const [item] of evt.items) {
        provider.toggleCheck(item);
      }
    }),

    // In your activate() function, register both versions:

    // Command Palette versions (with full prefix)
    vscode.commands.registerCommand('contextCreator.generateFile', () => provider.generateFile()),
    vscode.commands.registerCommand('contextCreator.generateWholeDirectoryTree', () => provider.generateWholeDirectoryTree()),
    vscode.commands.registerCommand('contextCreator.generateSelectedDirectoryTree', () => provider.generateSelectedDirectoryTree()),
    vscode.commands.registerCommand('contextCreator.toggleAllFiles', () => provider.toggleAllFiles()),
    vscode.commands.registerCommand('contextCreator.refresh', () => provider.refresh()),
    vscode.commands.registerCommand('contextCreator.searchFiles', () => provider.searchFiles()),
    vscode.commands.registerCommand('contextCreator.checkboxChanged', (item: FileItem) => provider.toggleCheck(item)),

    // UI versions (clean titles, call same functions)
    vscode.commands.registerCommand('contextCreator.ui.generateFile', () => provider.generateFile()),
    vscode.commands.registerCommand('contextCreator.ui.generateWholeDirectoryTree', () => provider.generateWholeDirectoryTree()),
    vscode.commands.registerCommand('contextCreator.ui.generateSelectedDirectoryTree', () => provider.generateSelectedDirectoryTree()),
    vscode.commands.registerCommand('contextCreator.ui.toggleAllFiles', () => provider.toggleAllFiles()),
    vscode.commands.registerCommand('contextCreator.ui.refresh', () => provider.refresh()),
    vscode.commands.registerCommand('contextCreator.ui.searchFiles', () => provider.searchFiles()),
    vscode.workspace.onDidChangeConfiguration(evt => {
      if (evt.affectsConfiguration('contextCreator')) {
        vscode.window.showInformationMessage(
          'Configuration updated. Please reload VS Code for changes to take effect.',
          'Reload'
        ).then(selection => {
          if (selection === 'Reload') {
            vscode.commands.executeCommand('workbench.action.reloadWindow');
          }
        });
      }
    })
  );
}
