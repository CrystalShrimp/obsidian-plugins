import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import { FileSuggest } from "./fileSuggest";
import { syncEntry } from "./sync";
import type DocSyncPlugin from "../main";

export interface SyncEntry {
	id: string;
	source: string;
	target: string;
	enabled: boolean;
}

export interface DocSyncSettings {
	syncEntries: SyncEntry[];
}

export const DEFAULT_SETTINGS: DocSyncSettings = {
	syncEntries: [],
};

export class DocSyncSettingTab extends PluginSettingTab {
	plugin: DocSyncPlugin;

	constructor(app: App, plugin: DocSyncPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl("h2", { text: "文档同步设置" });

		new Setting(containerEl)
			.setName("同步条目")
			.setDesc("支持 Vault 路径 (folder/note.md) 和系统绝对路径 (如 /home/user/file、C:\\file 或 \\\\wsl.localhost\\...\\file)")
			.addButton((btn) =>
				btn
					.setButtonText("添加同步条目")
					.setCta()
					.onClick(() => {
						this.addEntry();
					})
			);

		const entriesContainer = containerEl.createDiv({
			cls: "doc-sync-entries",
		});

		for (const entry of this.plugin.settings.syncEntries) {
			this.renderEntry(entriesContainer, entry);
		}
	}

	private addEntry(): void {
		const entry: SyncEntry = {
			id: crypto.randomUUID(),
			source: "",
			target: "",
			enabled: true,
		};
		this.plugin.settings.syncEntries.push(entry);
		this.plugin.saveSettings();
		this.display();
	}

	private renderEntry(container: HTMLElement, entry: SyncEntry): void {
		const entryEl = container.createDiv({ cls: "doc-sync-entry" });

		// 源文件输入
		const sourceWrapper = entryEl.createDiv({
			cls: "doc-sync-field doc-sync-source",
		});
		const sourceInput = sourceWrapper.createEl("input", {
			type: "text",
			placeholder: "源文件路径 (Vault路径或绝对路径)",
			value: entry.source,
		});
		sourceInput.addEventListener("input", async (e) => {
			entry.source = (e.target as HTMLInputElement).value;
			await this.plugin.saveSettings();
			this.updateCommands();
		});
		new FileSuggest(this.app, sourceInput);

		// 箭头
		entryEl.createDiv({
			cls: "doc-sync-arrow",
			text: "→",
		});

		// 目标文件输入
		const targetWrapper = entryEl.createDiv({
			cls: "doc-sync-field doc-sync-target",
		});
		const targetInput = targetWrapper.createEl("input", {
			type: "text",
			placeholder: "目标文件路径 (Vault路径或绝对路径)",
			value: entry.target,
		});
		targetInput.addEventListener("input", async (e) => {
			entry.target = (e.target as HTMLInputElement).value;
			await this.plugin.saveSettings();
			this.updateCommands();
		});
		new FileSuggest(this.app, targetInput);

		// 启用开关
		const toggleWrapper = entryEl.createDiv({
			cls: "doc-sync-toggle",
		});
		const toggle = toggleWrapper.createEl("input", {
			type: "checkbox",
		});
		toggle.checked = entry.enabled;
		toggle.addEventListener("change", async () => {
			entry.enabled = toggle.checked;
			await this.plugin.saveSettings();
			this.updateCommands();
		});

		// 单条同步按钮
		const syncBtn = entryEl.createEl("button", {
			cls: "doc-sync-btn",
			text: "同步",
		});
		syncBtn.addEventListener("click", async () => {
			syncBtn.textContent = "同步中...";
			syncBtn.disabled = true;
			const result = await syncEntry(this.app, entry);
			new Notice(result.msg);
			syncBtn.textContent = "同步";
			syncBtn.disabled = false;
		});

		// 删除按钮
		const deleteBtn = entryEl.createEl("button", {
			cls: "doc-sync-btn doc-sync-delete",
			text: "删除",
		});
		deleteBtn.addEventListener("click", async () => {
			this.plugin.settings.syncEntries =
				this.plugin.settings.syncEntries.filter(
					(e) => e.id !== entry.id
				);
			await this.plugin.saveSettings();
			this.updateCommands();
			this.display();
		});
	}

	private updateCommands(): void {
		// 通知插件重新注册命令
		if (this.plugin.refreshCommands) {
			this.plugin.refreshCommands();
		}
	}
}
