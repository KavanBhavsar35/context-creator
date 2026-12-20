// src/providers/ContextCreatorProvider.ts
import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { FileItem } from '../models/FileItem';

const BINARY_EXTENSIONS = new Set([
    // Images
    '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.ico', '.tiff', '.tif', '.avif', '.heic',
    // Audio & Video
    '.mp3', '.wav', '.ogg', '.flac', '.aac', '.m4a', '.mp4', '.mkv', '.avi', '.mov', '.webm',
    // Archives & Packages
    '.zip', '.tar', '.gz', '.bz2', '.xz', '.7z', '.rar', '.vsix', '.jar', '.war',
    // Executables, Libraries & Compiled
    '.exe', '.dll', '.so', '.dylib', '.bin', '.dat', '.wasm', '.pyc', '.pyo', '.class', '.o', '.obj', '.pdb',
    // Documents, Fonts & Databases
    '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
    '.woff', '.woff2', '.ttf', '.eot', '.otf',
    '.sqlite', '.sqlite3', '.db'
]);

export class ContextCreatorProvider implements vscode.TreeDataProvider<FileItem> {
    // Tree Data Provider Implementation
    private _onDidChangeTreeData = new vscode.EventEmitter<FileItem | undefined | void>();
    readonly onDidChangeTreeData: vscode.Event<FileItem | undefined | void> = this._onDidChangeTreeData.event;

    // State Management
    private items = new Map<string, FileItem>();
    private manuallyUncheckedFiles = new Set<string>(); // Tracks files manually unchecked by user
    private pendingSizeChecks = new Set<string>(); // Prevents re-entrant large-file warning loops
    private excludedPatterns: string[] = [];
    private persistState: boolean = true;
    private hideBinaryFiles: boolean = true;
    private maxFileSizeWarningKB: number = 500;
    private searchPattern: string = '';

    // Output Configuration
    private outputFormat = {
        fileHeaderFormat: '// File: {filePath}',
        fileSeparator: '\n\n',
        extension: 'txt'
    };

    // Add these properties to your existing class properties (around line 20)
    private directoryTreeConfig = {
        includeHidden: false,
        maxDepth: 10,
        showFileSize: false,
        treeStyle: 'ascii' as 'ascii' | 'unicode'
    };

    constructor(
        private workspaceRoot: string,
        private context: vscode.ExtensionContext
    ) {
        this.loadConfig();
        this.loadPersistedState();
    }

    // ======================
    // TreeDataProvider Methods
    // ======================

    getTreeItem(element: FileItem): vscode.TreeItem {
        return element;
    }

    async getChildren(element?: FileItem): Promise<FileItem[]> {
        if (element) {
            return this.getDirectoryItems(element.filePath);
        }
        return this.getDirectoryItems(this.workspaceRoot);
    }

    // ======================
    // Public Methods
    // ======================

    refresh(): void {
        for (const [filePath, item] of this.items) {
            const name = path.basename(filePath);
            const isFile = item.contextValue === 'file';
            if (!fs.existsSync(filePath) || this.isExcludedEntry(name, !isFile)) {
                this.items.delete(filePath);
            }
        }
        this._onDidChangeTreeData.fire();
    }

    reloadConfig(): void {
        this.loadConfig();
        this.refresh();
    }

    setSearchPattern(pattern: string): void {
        this.searchPattern = pattern;
        this.refresh();
    }

    getSearchPattern(): string {
        return this.searchPattern;
    }

    async toggleAllFiles(): Promise<void> {
        await this.collectAllWorkspaceItems(this.workspaceRoot);

        const allItems = Array.from(this.items.values());
        const allChecked = allItems.length > 0 && allItems.every(item => item.isChecked);
        const newState = !allChecked;

        if (newState) {
            this.manuallyUncheckedFiles.clear();
        }

        for (const item of allItems) {
            item.updateCheckState(newState);
        }

        this.savePersistedState();
        this._onDidChangeTreeData.fire();
    }

    async toggleCheck(item: FileItem, forcedState?: boolean, isRecursive: boolean = false): Promise<void> {
        if (this.pendingSizeChecks.has(item.filePath)) {
            return;
        }

        const newState = forcedState !== undefined ? forcedState : !item.isChecked;

        if (!isRecursive) {
            if (!newState) {
                this.manuallyUncheckedFiles.add(item.filePath);
            } else {
                this.manuallyUncheckedFiles.delete(item.filePath);
            }
        }

        // Handle file size warnings for manually selected files (skip modal loop during recursive folder selection)
        if (newState && item.contextValue === 'file' && !isRecursive) {
            this.pendingSizeChecks.add(item.filePath);
            try {
                await this.checkFileSize(item.filePath);
            } catch (error) {
                if (error instanceof Error && error.message === 'User cancelled large file selection') {
                    item.updateCheckState(false);
                    this.savePersistedState();
                    this._onDidChangeTreeData.fire(item);
                    return;
                }
            } finally {
                this.pendingSizeChecks.delete(item.filePath);
            }
        }

        // Uncheck ancestor folders when unchecking any descendant
        if (!newState) {
            this.uncheckAncestors(item.filePath);
        }

        item.updateCheckState(newState);

        // Handle directory children recursively without refreshing on each child
        if (item.contextValue === 'folder') {
            await this.toggleDirectoryChildren(item.filePath, newState);
        }

        if (!isRecursive) {
            this.savePersistedState();
            this._onDidChangeTreeData.fire();
        }
    }

    async generateWholeDirectoryTree(): Promise<void> {
        const fileNameInput = await vscode.window.showInputBox({
            prompt: 'Enter directory tree file name (without extension)',
            placeHolder: 'directory_tree',
            validateInput: value => value?.includes('.') ? 'No extensions allowed' : null
        });

        if (fileNameInput === undefined) {
            return;
        }

        const fileName = fileNameInput.trim() || 'directory_tree';

        try {
            const outputPath = path.join(this.workspaceRoot, `${fileName}.txt`);
            const tree = this.createDirectoryTree(this.workspaceRoot);

            await fs.promises.writeFile(outputPath, tree);

            const doc = await vscode.workspace.openTextDocument(outputPath);
            await vscode.window.showTextDocument(doc);

            vscode.window.showInformationMessage(`Directory tree saved to ${fileName}.txt`);
        } catch (error) {
            vscode.window.showErrorMessage(`Error generating directory tree: ${error instanceof Error ? error.message : error}`);
        }
    }

    async generateSelectedDirectoryTree(): Promise<void> {
        const checkedFiles = this.getCheckedFiles();
        if (checkedFiles.length === 0) {
            vscode.window.showWarningMessage('No files selected!');
            return;
        }

        const fileNameInput = await vscode.window.showInputBox({
            prompt: 'Enter directory tree file name (without extension)',
            placeHolder: 'selected_tree',
            validateInput: value => value?.includes('.') ? 'No extensions allowed' : null
        });

        if (fileNameInput === undefined) {
            return;
        }

        const fileName = fileNameInput.trim() || 'selected_tree';

        try {
            const outputPath = path.join(this.workspaceRoot, `${fileName}.txt`);
            const tree = this.createSelectedFilesTree(checkedFiles);

            await fs.promises.writeFile(outputPath, tree);

            const doc = await vscode.workspace.openTextDocument(outputPath);
            await vscode.window.showTextDocument(doc);

            vscode.window.showInformationMessage(`Selected files tree saved to ${fileName}.txt`);
        } catch (error) {
            vscode.window.showErrorMessage(`Error generating selected files tree: ${error instanceof Error ? error.message : error}`);
        }
    }

    getCheckedFiles(): string[] {
        return Array.from(this.items.values())
            .filter(item => item.isChecked && item.contextValue === 'file')
            .map(item => item.filePath);
    }

    async searchFiles(): Promise<void> {
        const searchPattern = await vscode.window.showInputBox({
            prompt: 'Enter search pattern (leave empty to clear filter)',
            placeHolder: 'e.g., .js, component, etc.',
            value: this.searchPattern
        });

        if (searchPattern !== undefined) {
            this.setSearchPattern(searchPattern.trim());
        }
    }

    async generateFile(): Promise<void> {
        const checkedFiles = this.getCheckedFiles();
        if (checkedFiles.length === 0) {
            vscode.window.showWarningMessage('No files selected!');
            return;
        }

        const fileNameInput = await vscode.window.showInputBox({
            prompt: 'Enter output file name (without extension)',
            placeHolder: 'context',
            validateInput: value => value?.includes('.') ? 'No extensions allowed' : null
        });

        if (fileNameInput === undefined) {
            return;
        }

        const fileName = fileNameInput.trim() || 'context';

        try {
            const outputPath = path.join(this.workspaceRoot, `${fileName}.${this.outputFormat.extension}`);
            const contents = await Promise.all(
                checkedFiles.map(async file => ({
                    path: path.relative(this.workspaceRoot, file),
                    content: await fs.promises.readFile(file, 'utf8')
                }))
            );

            await fs.promises.writeFile(
                outputPath,
                contents.map(({ path, content }) =>
                    this.outputFormat.fileHeaderFormat.replace('{filePath}', path) +
                    '\n' +
                    content
                ).join(this.outputFormat.fileSeparator)
            );

            const doc = await vscode.workspace.openTextDocument(outputPath);
            await vscode.window.showTextDocument(doc);
        } catch (error) {
            vscode.window.showErrorMessage(`Error generating file: ${error instanceof Error ? error.message : error}`);
        }
    }

    // ======================
    // Private Helper Methods
    // ======================

    private loadConfig(): void {
        const config = vscode.workspace.getConfiguration('contextCreator');
        this.excludedPatterns = config.get<string[]>('exclude', ['node_modules', '.git']);
        this.persistState = config.get<boolean>('persistState', true);
        this.hideBinaryFiles = config.get<boolean>('hideBinaryFiles', true);
        this.maxFileSizeWarningKB = config.get<number>('maxFileSizeWarningKB', 500);

        const outputFormat = config.get<any>('outputFormat', {});
        this.outputFormat = {
            fileHeaderFormat: outputFormat.fileHeaderFormat || '// File: {filePath}',
            fileSeparator: outputFormat.fileSeparator || '\n\n',
            extension: outputFormat.extension || 'txt'
        };

        // Add directory tree configuration loading
        const directoryTree = config.get<any>('directoryTree', {});
        this.directoryTreeConfig = {
            includeHidden: directoryTree.includeHidden || false,
            maxDepth: directoryTree.maxDepth || 10,
            showFileSize: directoryTree.showFileSize || false,
            treeStyle: directoryTree.treeStyle || 'ascii'
        };
    }

    private loadPersistedState(): void {
        if (!this.persistState) { return; }

        const state = this.context.workspaceState.get<Record<string, boolean>>('fileStates');
        if (state) {
            for (const [filePath, isChecked] of Object.entries(state)) {
                if (fs.existsSync(filePath)) {
                    this.items.set(filePath, new FileItem(
                        path.basename(filePath),
                        fs.statSync(filePath).isDirectory()
                            ? vscode.TreeItemCollapsibleState.Collapsed
                            : vscode.TreeItemCollapsibleState.None,
                        filePath,
                        isChecked
                    ));
                }
            }
        }
    }

    private savePersistedState(): void {
        if (!this.persistState) { return; }

        const state: Record<string, boolean> = {};
        this.items.forEach((item, path) => state[path] = item.isChecked);
        this.context.workspaceState.update('fileStates', state);
    }

    private async getDirectoryItems(dirPath: string): Promise<FileItem[]> {
        try {
            const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
            const pattern = this.searchPattern.toLowerCase();

            const filteredEntries: fs.Dirent[] = [];
            for (const entry of entries) {
                if (this.isExcludedEntry(entry.name, entry.isDirectory())) {
                    continue;
                }
                if (pattern) {
                    const nameMatches = entry.name.toLowerCase().includes(pattern);
                    if (!nameMatches) {
                        if (!entry.isDirectory() || !(await this.directoryHasMatch(path.join(dirPath, entry.name), pattern))) {
                            continue;
                        }
                    }
                }
                filteredEntries.push(entry);
            }

            return filteredEntries.map(entry => {
                const filePath = path.join(dirPath, entry.name);
                const isDirectory = entry.isDirectory();

                let item = this.items.get(filePath);
                if (!item) {
                    item = new FileItem(
                        entry.name,
                        isDirectory ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None,
                        filePath,
                        false
                    );
                    this.items.set(filePath, item);
                }
                return item;
            });
        } catch {
            vscode.window.showErrorMessage(`Error reading directory: ${dirPath}`);
            return [];
        }
    }

    private async directoryHasMatch(dirPath: string, pattern: string): Promise<boolean> {
        try {
            const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
            for (const entry of entries) {
                if (this.isExcludedEntry(entry.name, entry.isDirectory())) {
                    continue;
                }
                if (entry.name.toLowerCase().includes(pattern)) {
                    return true;
                }
                if (entry.isDirectory() && await this.directoryHasMatch(path.join(dirPath, entry.name), pattern)) {
                    return true;
                }
            }
        } catch {
            // Ignore unreadable directories
        }
        return false;
    }

    private async collectAllWorkspaceItems(dirPath: string): Promise<void> {
        try {
            const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
            for (const entry of entries) {
                if (this.isExcludedEntry(entry.name, entry.isDirectory())) {
                    continue;
                }
                const filePath = path.join(dirPath, entry.name);
                const isDirectory = entry.isDirectory();

                if (!this.items.has(filePath)) {
                    this.items.set(
                        filePath,
                        new FileItem(
                            entry.name,
                            isDirectory ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None,
                            filePath,
                            false
                        )
                    );
                }

                if (isDirectory) {
                    await this.collectAllWorkspaceItems(filePath);
                }
            }
        } catch {
            // Ignore unreadable directories
        }
    }

    private async checkFileSize(filePath: string): Promise<void> {
        try {
            const stats = await fs.promises.stat(filePath);
            const fileSizeKB = stats.size / 1024;

            if (fileSizeKB > this.maxFileSizeWarningKB) {
                const proceed = await vscode.window.showWarningMessage(
                    `File "${path.basename(filePath)}" is ${Math.round(fileSizeKB)}KB, which exceeds the warning threshold (${this.maxFileSizeWarningKB}KB).`,
                    'Select Anyway',
                    'Cancel'
                );

                if (proceed !== 'Select Anyway') {
                    throw new Error('User cancelled large file selection');
                }
            }
        } catch (error) {
            if (error instanceof Error && error.message === 'User cancelled large file selection') {
                throw error;
            }
            // Silently ignore other errors
        }
    }

    private async toggleDirectoryChildren(dirPath: string, state: boolean): Promise<void> {
        try {
            const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });

            for (const entry of entries) {
                if (this.isExcludedEntry(entry.name, entry.isDirectory())) {
                    continue;
                }

                const filePath = path.join(dirPath, entry.name);

                // Skip manually unchecked files when checking
                if (state && this.manuallyUncheckedFiles.has(filePath)) {
                    continue;
                }

                let item = this.items.get(filePath);
                if (!item) {
                    item = new FileItem(
                        entry.name,
                        entry.isDirectory() ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None,
                        filePath,
                        state
                    );
                    this.items.set(filePath, item);
                }

                await this.toggleCheck(item, state, true);
            }
        } catch (error) {
            vscode.window.showErrorMessage(`Error processing directory: ${error instanceof Error ? error.message : error}`);
        }
    }

    private isExcludedEntry(name: string, isDirectory: boolean): boolean {
        if (this.excludedPatterns.includes(name)) {
            return true;
        }
        if (!isDirectory && this.hideBinaryFiles) {
            const ext = path.extname(name).toLowerCase();
            if (BINARY_EXTENSIONS.has(ext)) {
                return true;
            }
        }
        return false;
    }

    private uncheckAncestors(filePath: string): void {
        let currentDir = path.dirname(filePath);
        while (currentDir.startsWith(this.workspaceRoot) && currentDir !== this.workspaceRoot) {
            const parentItem = this.items.get(currentDir);
            if (parentItem) {
                parentItem.updateCheckState(false);
            }
            currentDir = path.dirname(currentDir);
        }
    }

    private createDirectoryTree(dirPath: string, prefix: string = '', depth: number = 0): string {
        if (depth > this.directoryTreeConfig.maxDepth) {
            return '';
        }

        let result = '';

        try {
            const entries = fs.readdirSync(dirPath, { withFileTypes: true });

            // Filter entries based on configuration
            const filteredEntries = entries.filter(entry => {
                // Skip excluded patterns and binary files
                if (this.isExcludedEntry(entry.name, entry.isDirectory())) {
                    return false;
                }

                // Skip hidden files if not configured to include them
                if (!this.directoryTreeConfig.includeHidden && entry.name.startsWith('.')) {
                    return false;
                }

                return true;
            });

            filteredEntries.forEach((entry, index) => {
                const isLast = index === filteredEntries.length - 1;
                const connector = this.getTreeConnector(isLast);

                let line = `${prefix}${connector}${entry.name}`;

                // Add file size if configured
                if (this.directoryTreeConfig.showFileSize && !entry.isDirectory()) {
                    try {
                        const filePath = path.join(dirPath, entry.name);
                        const stats = fs.statSync(filePath);
                        const sizeKB = Math.round(stats.size / 1024);
                        line += ` (${sizeKB}KB)`;
                    } catch {
                        // Ignore file size errors
                    }
                }

                result += `${line}\n`;

                // Recursively process directories
                if (entry.isDirectory()) {
                    const newPrefix = prefix + this.getTreePrefix(isLast);
                    result += this.createDirectoryTree(
                        path.join(dirPath, entry.name),
                        newPrefix,
                        depth + 1
                    );
                }
            });
        } catch (error) {
            result += `${prefix}[Error reading directory: ${error instanceof Error ? error.message : 'Unknown error'}]\n`;
        }

        return result;
    }

    private getTreeConnector(isLast: boolean): string {
        if (this.directoryTreeConfig.treeStyle === 'unicode') {
            return isLast ? '└── ' : '├── ';
        }
        return isLast ? '\\-- ' : '+-- ';
    }

    private getTreePrefix(isLast: boolean): string {
        if (this.directoryTreeConfig.treeStyle === 'unicode') {
            return isLast ? '    ' : '│   ';
        }
        return isLast ? '    ' : '|   ';
    }

    private createSelectedFilesTree(selectedFiles: string[]): string {
        // Create a tree structure from selected file paths
        const tree: any = {};

        // Build tree structure
        selectedFiles.forEach(filePath => {
            const relativePath = path.relative(this.workspaceRoot, filePath);
            const parts = relativePath.split(path.sep);

            let current = tree;
            parts.forEach((part, index) => {
                if (!current[part]) {
                    current[part] = index === parts.length - 1 ? null : {}; // null for files, {} for directories
                }
                if (current[part] !== null) {
                    current = current[part];
                }
            });
        });

        // Convert tree structure to string representation
        const workspaceName = path.basename(this.workspaceRoot);
        let result = `${workspaceName}/\n`;
        result += this.renderTreeObject(tree, '', '');

        return result;
    }

    // Add this helper method to render the tree object:
    private renderTreeObject(obj: any, prefix: string, currentRelPath: string): string {
        const entries = Object.entries(obj);
        let result = '';

        entries.forEach(([name, value], index) => {
            const isLast = index === entries.length - 1;
            const connector = this.getTreeConnector(isLast);
            const isFile = value === null;
            const relPath = currentRelPath ? path.join(currentRelPath, name) : name;

            let line = `${prefix}${connector}${name}`;

            // Add file size if configured and it's a file
            if (this.directoryTreeConfig.showFileSize && isFile) {
                try {
                    const fullPath = path.join(this.workspaceRoot, relPath);
                    const stats = fs.statSync(fullPath);
                    const sizeKB = Math.round(stats.size / 1024);
                    line += ` (${sizeKB}KB)`;
                } catch {
                    // Ignore file size errors
                }
            }

            result += `${line}\n`;

            // Recursively process directories
            if (!isFile && typeof value === 'object') {
                const newPrefix = prefix + this.getTreePrefix(isLast);
                result += this.renderTreeObject(value, newPrefix, relPath);
            }
        });

        return result;
    }

    // // Optional: Add a combined method that gives user choice
    // async generateDirectoryTree(): Promise<void> {
    //     const options = [
    //         { label: 'Whole Directory Tree', description: 'Generate tree for entire workspace' },
    //         { label: 'Selected Files Tree', description: 'Generate tree showing only selected files structure' }
    //     ];

    //     const selection = await vscode.window.showQuickPick(options, {
    //         placeHolder: 'Choose tree generation type'
    //     });

    //     if (!selection) {
    //         return;
    //     }

    //     if (selection.label === 'Whole Directory Tree') {
    //         await this.generateWholeDirectoryTree();
    //     } else {
    //         await this.generateSelectedDirectoryTree();
    //     }
    // }
}

