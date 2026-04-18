import { Notice, FuzzySuggestModal, Plugin, TFile } from "obsidian";
import { registerCommands } from "./commands";
import {
	DEFAULT_SETTINGS,
	type MergePluginSettings,
	MergeSettingTab,
} from "./settings";

export default class MergePlugin extends Plugin {
	settings: MergePluginSettings;

	async onload(): Promise<void> {
		await this.loadSettings();
		registerCommands(this);
		this.addRibbonIcon("documents", "合并 Markdown 文件", () =>
			this.mergeFiles(),
		);
		this.addSettingTab(new MergeSettingTab(this.app, this));
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<MergePluginSettings>,
		);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	async mergeFiles(): Promise<void> {
		const folder = this.settings.sourceFolder;
		if (!folder) {
			new Notice("请先在设置中配置源文件夹");
			return;
		}
		await this.doMerge(folder);
	}

	async mergeFilesWithFolderPicker(): Promise<void> {
		const modal = new FolderPickerModal(this.app, async (folder) => {
			await this.doMerge(folder);
		});
		modal.open();
	}

	private async doMerge(folder: string): Promise<void> {
		try {
			const files = this.getMarkdownFiles(folder);

			if (files.length === 0) {
				new Notice(`文件夹 "${folder}" 中没有找到 markdown 文件`);
				return;
			}

			const sorted = this.sortFiles(files);
			const contents = await this.readFiles(sorted);
			const merged = contents.join(this.settings.separator);

			const outputPath = this.settings.outputFile || "merged-output.md";
			await this.app.vault.adapter.write(outputPath, merged);

			new Notice(
				`已合并 ${files.length} 个文件到 ${outputPath}`,
			);
		} catch (err) {
			new Notice(`合并失败: ${err instanceof Error ? err.message : String(err)}`);
			console.error("Merge plugin error:", err);
		}
	}

	private getMarkdownFiles(folder: string): TFile[] {
		const normalizedFolder = folder.replace(/\/$/, "");
		let files = this.app.vault.getMarkdownFiles().filter((file) => {
			if (!normalizedFolder) return true;
			if (this.settings.includeSubfolders) {
				return file.path.startsWith(normalizedFolder + "/") || file.path === normalizedFolder;
			}
			return file.parent?.path === normalizedFolder;
		});

		if (this.settings.ignorePrefix) {
			files = files.filter(file => !file.basename.startsWith(this.settings.ignorePrefix));
		}

		return files;
	}

	private sortFiles(files: TFile[]): TFile[] {
		const { sortBy, sortOrder } = this.settings;
		return [...files].sort((a, b) => {
			let cmp = 0;
			if (sortBy === "name") {
				cmp = a.name.localeCompare(b.name);
			} else if (sortBy === "mtime") {
				cmp = a.stat.mtime - b.stat.mtime;
			} else if (sortBy === "ctime") {
				cmp = a.stat.ctime - b.stat.ctime;
			}
			return sortOrder === "desc" ? -cmp : cmp;
		});
	}

	private async readFiles(files: TFile[]): Promise<string[]> {
		const contents: string[] = [];
		for (const file of files) {
			const content = await this.app.vault.read(file);
			contents.push(`# ${file.basename}\n\n${content}`);
		}
		return contents;
	}
}

class FolderPickerModal extends FuzzySuggestModal<string> {
	onChoose: (folder: string) => void;

	constructor(app: MergePlugin["app"], onChoose: (folder: string) => void) {
		super(app);
		this.onChoose = onChoose;
		this.setPlaceholder("选择要合并的文件夹...");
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
