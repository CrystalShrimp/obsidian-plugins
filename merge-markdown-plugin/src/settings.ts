import { App, FuzzySuggestModal, PluginSettingTab, Setting } from "obsidian";
import MergePlugin from "./main";

export interface MergePluginSettings {
	sourceFolder: string;
	outputFile: string;
	separator: string;
	sortBy: "name" | "mtime" | "ctime";
	sortOrder: "asc" | "desc";
	includeSubfolders: boolean;
	ignorePrefix: string;
}

export const DEFAULT_SETTINGS: MergePluginSettings = {
	sourceFolder: "",
	outputFile: "merged-output.md",
	separator: "\n\n---\n\n",
	sortBy: "name",
	sortOrder: "asc",
	includeSubfolders: false,
	ignorePrefix: "",
};

export class MergeSettingTab extends PluginSettingTab {
	plugin: MergePlugin;

	constructor(app: App, plugin: MergePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl("h2", { text: "Markdown 合并工具" });

		new Setting(containerEl)
			.setName("源文件夹")
			.setDesc("要合并的 markdown 文件所在文件夹路径")
			.addText((text) =>
				text
					.setPlaceholder("例如: folder/subfolder")
					.setValue(this.plugin.settings.sourceFolder)
					.onChange(async (value) => {
						this.plugin.settings.sourceFolder = value;
						await this.plugin.saveSettings();
					}),
			)
			.addButton((button) =>
				button.setButtonText("选择文件夹").onClick(() => {
					const modal = new FolderSuggestModal(this.app, (folder) => {
						this.plugin.settings.sourceFolder = folder;
						this.plugin.saveSettings();
						this.display();
					});
					modal.open();
				}),
			);

		new Setting(containerEl)
			.setName("输出文件路径")
			.setDesc("合并后文件的保存路径（相对于 vault 根目录）")
			.addText((text) =>
				text
					.setPlaceholder("merged-output.md")
					.setValue(this.plugin.settings.outputFile)
					.onChange(async (value) => {
						this.plugin.settings.outputFile = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("文件分隔符")
			.setDesc("合并时各文件之间的分隔内容")
			.addText((text) =>
				text
					.setPlaceholder("\\n\\n---\\n\\n")
					.setValue(this.plugin.settings.separator)
					.onChange(async (value) => {
						this.plugin.settings.separator = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("排序方式")
			.setDesc("文件合并的排序依据")
			.addDropdown((dropdown) =>
				dropdown
					.addOptions({
						name: "文件名",
						mtime: "修改时间",
						ctime: "创建时间",
					})
					.setValue(this.plugin.settings.sortBy)
					.onChange(async (value) => {
						this.plugin.settings.sortBy = value as MergePluginSettings["sortBy"];
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("排序方向")
			.setDesc("升序或降序排列")
			.addDropdown((dropdown) =>
				dropdown
					.addOptions({
						asc: "升序",
						desc: "降序",
					})
					.setValue(this.plugin.settings.sortOrder)
					.onChange(async (value) => {
						this.plugin.settings.sortOrder = value as "asc" | "desc";
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("包含子文件夹")
			.setDesc("是否递归包含子文件夹中的 markdown 文件")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.includeSubfolders)
					.onChange(async (value) => {
						this.plugin.settings.includeSubfolders = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("忽略文件前缀")
			.setDesc("忽略文件名以此前缀开头的文件（留空则不过滤）")
			.addText((text) =>
				text
					.setPlaceholder("例如: _")
					.setValue(this.plugin.settings.ignorePrefix)
					.onChange(async (value) => {
						this.plugin.settings.ignorePrefix = value;
						await this.plugin.saveSettings();
					}),
			);
	}
}

class FolderSuggestModal extends FuzzySuggestModal<string> {
	onChoose: (folder: string) => void;

	constructor(app: App, onChoose: (folder: string) => void) {
		super(app);
		this.onChoose = onChoose;
		this.setPlaceholder("选择文件夹...");
	}

	getItems(): string[] {
		const folders: string[] = ["/"];
		for (const folder of this.app.vault.getAllFolders?.() ?? []) {
			if (folder.path !== "/") {
				folders.push(folder.path);
			}
		}
		return folders;
	}

	getItemText(item: string): string {
		return item;
	}

	onChooseItem(item: string): void {
		this.onChoose(item === "/" ? "" : item);
	}
}
