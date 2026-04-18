import { App, Notice, TFile } from "obsidian";
import { SyncEntry } from "./settings";
import { promises as fsp } from "fs";
import * as path from "path";

export interface SyncResult {
	success: boolean;
	msg: string;
}

/**
 * 判断路径是否为系统绝对路径（vault 外部）
 * 包括: /开头的Unix路径, C:\等Windows驱动器路径, \\开头的UNC/WSL路径
 */
function isSystemPath(p: string): boolean {
	if (!p) return false;
	// Unix absolute: /home/user/...
	if (p.startsWith("/")) return true;
	// Windows UNC / WSL: \\wsl.localhost\... or \\server\share\...
	if (p.startsWith("\\")) return true;
	// Windows drive: C:\... or C:/...
	if (/^[A-Za-z]:[/\\]/.test(p)) return true;
	return false;
}

/**
 * 读取文件内容 — 自动判断 vault 文件或系统文件
 */
async function readFileContent(app: App, filePath: string): Promise<string> {
	if (isSystemPath(filePath)) {
		return await fsp.readFile(filePath, "utf-8");
	}

	const file = app.vault.getAbstractFileByPath(filePath);
	if (!file || !(file instanceof TFile)) {
		throw new Error(`Vault 文件不存在: ${filePath}`);
	}
	return await app.vault.read(file);
}

/**
 * 写入文件内容 — 自动判断 vault 文件或系统文件
 * 目标不存在时自动创建（含父目录）
 */
async function writeFileContent(
	app: App,
	filePath: string,
	content: string
): Promise<void> {
	if (isSystemPath(filePath)) {
		// 确保父目录存在
		const dir = path.dirname(filePath);
		await fsp.mkdir(dir, { recursive: true });
		await fsp.writeFile(filePath, content, "utf-8");
		return;
	}

	const file = app.vault.getAbstractFileByPath(filePath);
	if (file && file instanceof TFile) {
		await app.vault.modify(file, content);
	} else {
		await app.vault.create(filePath, content);
	}
}

export async function syncEntry(
	app: App,
	entry: SyncEntry
): Promise<SyncResult> {
	const { source, target } = entry;

	if (!source || !target) {
		return { success: false, msg: "源文件或目标文件路径为空" };
	}

	// 读取源文件
	let content: string;
	try {
		content = await readFileContent(app, source);
	} catch (e) {
		return {
			success: false,
			msg: `读取源文件失败: ${e.message}`,
		};
	}

	// 写入目标文件
	try {
		await writeFileContent(app, target, content);
	} catch (e) {
		return {
			success: false,
			msg: `写入目标文件失败: ${e.message}`,
		};
	}

	return { success: true, msg: `同步成功: ${source} → ${target}` };
}

export async function syncAllEntries(
	app: App,
	entries: SyncEntry[]
): Promise<void> {
	const enabledEntries = entries.filter((e) => e.enabled);
	if (enabledEntries.length === 0) {
		new Notice("没有启用的同步条目");
		return;
	}

	let successCount = 0;
	let failCount = 0;

	for (const entry of enabledEntries) {
		const result = await syncEntry(app, entry);
		if (result.success) {
			successCount++;
		} else {
			failCount++;
			new Notice(result.msg);
		}
	}

	if (failCount === 0) {
		new Notice(`全部同步完成 (${successCount}/${successCount})`);
	} else {
		new Notice(`同步完成: 成功 ${successCount}, 失败 ${failCount}`);
	}
}
