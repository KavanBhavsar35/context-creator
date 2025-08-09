# Change Log

All notable changes to the "context-creator" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [1.2.0] - 2025-08-09

### Added
- **Directory Tree Generation**: New feature to generate visual directory tree structure
  - Generate whole workspace directory tree
  - Generate tree for selected files only
  - Configurable tree depth, hidden files inclusion, and file size display
  - ASCII and Unicode tree styles support
- **Enhanced UI Organization**: 
  - Reorganized command layout with main actions in navigation bar
  - Secondary actions moved to dropdown menu with logical grouping
  - Clean separation between Command Palette and UI menu titles
- **New Configuration Options**:
  - `contextCreator.directoryTree.includeHidden` - Include hidden files in tree
  - `contextCreator.directoryTree.maxDepth` - Maximum tree traversal depth
  - `contextCreator.directoryTree.showFileSize` - Display file sizes in tree
  - `contextCreator.directoryTree.treeStyle` - Choose between ASCII/Unicode styles

### Changed
- **Command Organization**: Restructured menu layout for cleaner UI
  - Primary actions (Toggle All, Generate Context) always visible
  - Secondary actions (Refresh, Search, Directory Tree) in organized dropdown
- **Command Titles**: Separate titles for Command Palette and UI menus
  - Command Palette shows full "Context Creator:" prefix
  - UI menus show clean titles without prefix

### Improved
- **User Experience**: More intuitive button layout reduces UI clutter
- **File Tree Output**: Professional directory tree formatting with proper indentation
- **Error Handling**: Better error messages for directory tree generation

## [1.1.0] - 2025-03-29

### Added
- **Manual Selection Persistence**: Files manually unchecked now stay unchecked when parent folder is rechecked
- **Improved Toggle Logic**: Better parent-child synchronization when checking/unchecking

### Fixed
- Fixed folder checking re-enabling manually unchecked files
- Improved code formatting and documentation

## [1.0.1] - 2025-02-24

### Added
- **File Icons**: Added icons for files and folders based on file type.
- **Search Functionality**: New search feature to filter files by name.
- **File Size Warning**: Warning when selecting large files that may impact performance.
- **Output Customization**: User-configurable output format including header format, file separator, and extension.
- **State Persistence**: Save and restore checkbox states between sessions.
- **Configurable Exclusions**: Add settings to exclude specific directories or file patterns.
- **Improved Error Handling**: Better error messages and validation for file operations.
- **Recursive Directory Handling**: Properly handle nested directories and files.
- **Enhanced UI**: Better distinction between files and folders in the tree view.
- **Refresh Button**: Added dedicated refresh button in the view title bar.
- **Command Consistency**: Fixed command references in UI and code.

### Fixed
- **Directory Selection Issue**: Fixed the issue where selecting a directory didn't include its nested files.
- **Empty Filename Validation**: Improved validation for empty filenames during file generation.
- **Performance Improvements**: Optimized file processing for large directories.
- **Command Registration**: Fixed incorrect command references.

### Changed
- **Code Refactoring**: Separated code into modular files for better maintainability.
- **Settings Integration**: Added configuration options for persistence and exclusions.
- **Icon Improvements**: Better icons for each command function.

---

## [1.0.0] - Initial Release

- **Tree View**: Display workspace files with checkbox support.
- **File Selection**: Toggle individual or all files.
- **Context File Generation**: Combine selected files into a single output file.