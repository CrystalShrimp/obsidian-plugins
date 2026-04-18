import { App, Editor, Notice, Plugin, PluginSettingTab, Setting } from 'obsidian';
import { convertSample1Text, convertSample2Text, convertSample3Text } from './math-converter';

interface MathConverterSettings {
    dropHorizontalRules: boolean;
    dropEnglishParenthetical: boolean;
    dropHighlightMarkers: boolean;
    cleanEmptyLines: boolean;
}

const DEFAULT_SETTINGS: MathConverterSettings = {
    dropHorizontalRules: false,
    dropEnglishParenthetical: false,
    dropHighlightMarkers: false,
    cleanEmptyLines: false
};

export default class MathDelimiterConverterPlugin extends Plugin {
    settings: MathConverterSettings;

    async onload() {
        await this.loadSettings();

        this.addCommand({
            id: 'convert-sample-1',
            name: '处理当前文件（样例1模式）',
            editorCallback: (editor: Editor) => {
                const converted = this.convertText(editor.getValue(), 'sample1');
                editor.setValue(converted);
                new Notice('已按样例1模式处理当前文件');
            }
        });

        this.addCommand({
            id: 'convert-sample-2',
            name: '处理当前文件（样例2模式）',
            editorCallback: (editor: Editor) => {
                const converted = this.convertText(editor.getValue(), 'sample2');
                editor.setValue(converted);
                new Notice('已按样例2模式处理当前文件');
            }
        });

        this.addCommand({
            id: 'convert-sample-3',
            name: '处理当前文件（样例3模式）',
            editorCallback: (editor: Editor) => {
                const converted = this.convertText(editor.getValue(), 'sample3');
                editor.setValue(converted);
                new Notice('已按样例3模式处理当前文件');
            }
        });

        this.addSettingTab(new MathConverterSettingTab(this.app, this));
    }

    async loadSettings() {
        this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    }

    async saveSettings() {
        await this.saveData(this.settings);
    }

    convertText(text: string, mode: 'sample1' | 'sample2' | 'sample3' = 'sample1'): string {
        let result = text;
        if (mode === 'sample1') result = convertSample1Text(text);
        if (mode === 'sample2') result = convertSample2Text(text);
        if (mode === 'sample3') result = convertSample3Text(text);
        if (this.settings.dropHorizontalRules) result = this.dropHorizontalRules(result);
        if (this.settings.dropEnglishParenthetical) result = this.dropEnglishParenthetical(result);
        if (this.settings.dropHighlightMarkers) result = this.dropHighlightMarkers(result);
        if (this.settings.cleanEmptyLines) result = this.cleanEmptyLines(result);
        return result;
    }

    dropHorizontalRules(text: string): string {
        return text.replace(/^[ \t]*---[ \t]*\r?\n?/gm, "");
    }

    dropEnglishParenthetical(text: string): string {
        return text.replace(/[（(]([^()（）\n]{1,220})[）)]/g, (match, body) => {
            const stripped = body.trim();
            const englishLike =
                /^[A-Za-z0-9][A-Za-z0-9\s,.;:!?'/&_-]*$/.test(stripped) &&
                (stripped.match(/[A-Za-z]/g) || []).length >= 2;
            return englishLike ? "" : match;
        });
    }

    dropHighlightMarkers(text: string): string {
        return text.replace(/\*\*/g, "");
    }

    cleanEmptyLines(text: string): string {
        // Split into lines
        const lines = text.split(/\r?\n/);
        // Remove all blank lines
        const nonEmpty = lines.filter(line => line.trim() !== '');
        // Add an empty line after heading lines (e.g. "## Title")
        const result: string[] = [];
        for (const line of nonEmpty) {
            result.push(line);
            if (/^#{1,6}\s/.test(line)) {
                result.push('');
            }
        }
        return result.join('\n');
    }
}

class MathConverterSettingTab extends PluginSettingTab {
    plugin: MathDelimiterConverterPlugin;

    constructor(app: App, plugin: MathDelimiterConverterPlugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    display(): void {
        const { containerEl } = this;
        containerEl.empty();
        containerEl.createEl('h2', { text: '数学公式转换设置' });

        new Setting(containerEl)
            .setName('移除分隔线（---）')
            .setDesc('转换时自动删除单独成行的 ---。')
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.dropHorizontalRules)
                .onChange(async (value) => {
                    this.plugin.settings.dropHorizontalRules = value;
                    await this.plugin.saveSettings();
                }));

        new Setting(containerEl)
            .setName('移除英文括注')
            .setDesc('删除类似 (Momentum Vector) 的英文术语括号说明。')
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.dropEnglishParenthetical)
                .onChange(async (value) => {
                    this.plugin.settings.dropEnglishParenthetical = value;
                    await this.plugin.saveSettings();
                }));

        new Setting(containerEl)
            .setName('移除加粗标记')
            .setDesc('删除 Markdown 加粗标记 **。')
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.dropHighlightMarkers)
                .onChange(async (value) => {
                    this.plugin.settings.dropHighlightMarkers = value;
                    await this.plugin.saveSettings();
                }));

        new Setting(containerEl)
            .setName('整理空行')
            .setDesc('去除所有空行，再在标题行（# 开头）下方插入一个空行。')
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.cleanEmptyLines)
                .onChange(async (value) => {
                    this.plugin.settings.cleanEmptyLines = value;
                    await this.plugin.saveSettings();
                }));
    }
}
