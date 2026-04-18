import MergePlugin from "../main";

export function registerCommands(plugin: MergePlugin): void {
	plugin.addCommand({
		id: "merge-markdown-files",
		name: "合并 Markdown 文件",
		callback: () => plugin.mergeFiles(),
	});

	plugin.addCommand({
		id: "merge-markdown-files-select-folder",
		name: "合并 Markdown 文件（选择文件夹）",
		callback: () => plugin.mergeFilesWithFolderPicker(),
	});
}
