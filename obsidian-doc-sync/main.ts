import { Notice, Plugin } from "obsidian";
import {
	DocSyncSettingTab,
	DocSyncSettings,
	DEFAULT_SETTINGS,
} from "./src/settings";
import { syncAllEntries } from "./src/sync";

export default class DocSyncPlugin extends Plugin {
	settings: DocSyncSettings;
	private commandDisposable: { [id: string]: boolean } = {};

	async onload() {
		await this.loadSettings();

		// 同步全部命令
		this.addCommand({
			id: "sync-all",
			name: "同步所有文档",
			callback: () => {
				syncAllEntries(this.app, this.settings.syncEntries);
			},
		});

		// 为每个条目注册单独命令
		this.refreshCommands();

		// 设置页
		this.addSettingTab(new DocSyncSettingTab(this.app, this));

		// 左侧栏图标
		this.addRibbonIcon("sync", "同步所有文档", () => {
			syncAllEntries(this.app, this.settings.syncEntries);
		});
	}

	onunload() {}

	async loadSettings() {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			await this.loadData()
		);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	refreshCommands() {
		// 移除旧的条目命令
		for (const id of Object.keys(this.commandDisposable)) {
			// Obsidian 的 addCommand 返回的 command 对象无法直接移除
			// 但相同 id 的命令会被覆盖，所以直接重新注册即可
		}
		this.commandDisposable = {};

		// 为每个启用的条目注册命令
		for (const entry of this.settings.syncEntries) {
			if (!entry.source || !entry.target) continue;

			const commandId = `sync-entry-${entry.id}`;
			this.addCommand({
				id: commandId,
				name: `同步: ${entry.source} → ${entry.target}`,
				callback: async () => {
					const { syncEntry } = await import("./src/sync");
					const result = await syncEntry(this.app, entry);
					new Notice(result.msg);
				},
			});
			this.commandDisposable[commandId] = true;
		}
	}
}
