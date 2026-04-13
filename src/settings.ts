import { App, PluginSettingTab, Setting, ColorComponent } from "obsidian";
import TagKanbanPlugin from "./main";

export interface PanelConfig {
	id: string;
	type: 'search' | 'target';
	title: string;
	x: number;
	y: number;
	width: number;
	height: number;
	searchQuery?: string; // 搜索面板使用
	categoryName?: string; // 目标分类面板使用
	borderColor?: string; // 边框颜色（rgba格式）
}

export interface TagKanbanSettings {
	panels: PanelConfig[];
	highlightColor: string; // 搜索高亮颜色
	searchSortOrder: 'fileNameAsc' | 'fileNameDesc' | 'mtimeNew' | 'mtimeOld' | 'ctimeNew' | 'ctimeOld';
	includedFolders: string; // 包含的文件夹 (换行分隔)
	excludedFolders: string; // 排除的文件夹 (换行分隔)
}

export const DEFAULT_SETTINGS: TagKanbanSettings = {
	panels: [
		// 默认创建一个搜索面板和一个目标分类面板
		{
			id: 'search-1',
			type: 'search',
			title: '搜索面板',
			x: 20,
			y: 60,
			width: 300,
			height: 400,
			searchQuery: '',
			borderColor: '#ef4444' // 红色边框 (Hex for picker compatibility)
		},
		{
			id: 'target-1',
			type: 'target',
			title: '目标分类',
			x: 350,
			y: 60,
			width: 250,
			height: 300,
			categoryName: '',
			borderColor: '#22c55e' // 绿色边框
		}
	],
	highlightColor: '#ffd700', // Gold
	searchSortOrder: 'mtimeNew',
	includedFolders: '',
	excludedFolders: ''
}

// Helper to parse color string to {hex, alpha}
function parseColor(colorStr: string): { hex: string, alpha: number } {
	if (!colorStr) return { hex: '#000000', alpha: 1 };

	// Handle hex
	if (colorStr.startsWith('#')) {
		return { hex: colorStr, alpha: 1 };
	}

	// Handle rgba
	const rgbaMatch = colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/);
	if (rgbaMatch) {
		const r = parseInt(rgbaMatch[1]!);
		const g = parseInt(rgbaMatch[2]!);
		const b = parseInt(rgbaMatch[3]!);
		const a = rgbaMatch[4] ? parseFloat(rgbaMatch[4]) : 1;

		// Convert rgb to hex
		const toHex = (n: number) => {
			const hex = n.toString(16);
			return hex.length === 1 ? "0" + hex : hex;
		};
		const hex = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
		return { hex, alpha: a };
	}

	return { hex: '#000000', alpha: 1 };
}

// Helper to compose rgba string
function composeColor(hex: string, alpha: number): string {
	const r = parseInt(hex.slice(1, 3), 16);
	const g = parseInt(hex.slice(3, 5), 16);
	const b = parseInt(hex.slice(5, 7), 16);
	return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export class TagKanbanSettingTab extends PluginSettingTab {
	plugin: TagKanbanPlugin;

	constructor(app: App, plugin: TagKanbanPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;

		containerEl.empty();
		containerEl.createEl('h2', { text: '标签看板设置' });

		// ===== 全局颜色 =====
		containerEl.createEl('h3', { text: '全局外观' });

		this.createColorSetting(containerEl, '搜索高亮颜色', '搜索结果中关键词的高亮背景色',
			this.plugin.settings.highlightColor,
			async (value) => {
				this.plugin.settings.highlightColor = value;
				await this.plugin.saveSettings();
			}
		);

		// 示例说明
		const exampleEl = containerEl.createDiv({ cls: 'setting-item-description' });
		exampleEl.style.marginTop = '10px';
		exampleEl.style.padding = '10px';
		exampleEl.style.background = 'var(--background-secondary)';
		exampleEl.style.borderRadius = '6px';
		exampleEl.innerHTML = `
			<strong>提示：</strong><br>
			• 使用左侧颜色选择器选择基础颜色<br>
			• 使用右侧滑块调节透明度 (0% - 100%)
		`;

		// ===== 搜索设置 =====
		containerEl.createEl('h3', { text: '搜索设置' });

		new Setting(containerEl)
			.setName('搜索结果排序')
			.setDesc('设置搜索面板中文件的排序方式')
			.addDropdown(dropdown => dropdown
				.addOption('fileNameAsc', '文件名 (A-Z)')
				.addOption('fileNameDesc', '文件名 (Z-A)')
				.addOption('mtimeNew', '修改时间 (从新到旧)')
				.addOption('mtimeOld', '修改时间 (从旧到新)')
				.addOption('ctimeNew', '创建时间 (从新到旧)')
				.addOption('ctimeOld', '创建时间 (从旧到新)')
				.setValue(this.plugin.settings.searchSortOrder)
				.onChange(async (value: any) => {
					this.plugin.settings.searchSortOrder = value;
					await this.plugin.saveSettings();
					this.updateViews();
				}));

		new Setting(containerEl)
			.setName('仅在这些文件夹中搜索')
			.setDesc('每行一个文件夹路径。留空则搜索整个库。示例：\nDaily Notes\nProjects/Active')
			.addTextArea(text => text
				.setPlaceholder('Daily Notes\nProjects')
				.setValue(this.plugin.settings.includedFolders)
				.onChange(async (value) => {
					this.plugin.settings.includedFolders = value;
					await this.plugin.saveSettings();
					this.updateViews();
				}));

		new Setting(containerEl)
			.setName('排除这些文件夹')
			.setDesc('每行一个文件夹路径。搜索时将忽略这些文件夹。')
			.addTextArea(text => text
				.setPlaceholder('Templates\nArchive')
				.setValue(this.plugin.settings.excludedFolders)
				.onChange(async (value) => {
					this.plugin.settings.excludedFolders = value;
					await this.plugin.saveSettings();
					this.updateViews();
				}));

		// 分隔线
		containerEl.createEl('hr', { attr: { style: 'margin: 20px 0;' } });

		// 重置按钮
		containerEl.createEl('h3', { text: '面板管理' });

		new Setting(containerEl)
			.setName('重置面板布局')
			.setDesc('将所有面板恢复到默认位置、大小和颜色')
			.addButton(button => button
				.setButtonText('重置')
				.setWarning()
				.onClick(async () => {
					// Reset all settings to defaults
					this.plugin.settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
					await this.plugin.saveSettings();

					// Reload views
					this.plugin.app.workspace.getLeavesOfType('tag-kanban-view').forEach(leaf => {
						leaf.detach();
					});
					await this.plugin.activateView();

					// Refresh settings UI
					this.display();
				}));
	}

	private updateViews() {
		this.plugin.app.workspace.getLeavesOfType('tag-kanban-view').forEach(leaf => {
			// @ts-ignore
			if (leaf.view && leaf.view.refreshView) {
				// @ts-ignore
				leaf.view.refreshView();
			}
		});
	}

	createColorSetting(containerEl: HTMLElement, name: string, desc: string, value: string, saveCb: (val: string) => Promise<void>) {
		let { hex, alpha } = parseColor(value);

		const setting = new Setting(containerEl)
			.setName(name)
			.setDesc(desc);

		// Color Picker
		setting.addColorPicker(color => color
			.setValue(hex)
			.onChange(async (newHex) => {
				hex = newHex;
				await saveCb(composeColor(hex, alpha));
				this.updateViews();
			}));

		// Opacity Slider and Label
		const sliderContainer = setting.controlEl.createDiv({ cls: 'kanban-opacity-control' });
		sliderContainer.style.display = 'flex';
		sliderContainer.style.alignItems = 'center';
		sliderContainer.style.gap = '8px';
		sliderContainer.style.marginLeft = '10px';

		const label = sliderContainer.createSpan({ text: `${Math.round(alpha * 100)}%` });
		label.style.minWidth = '3em';

		const slider = sliderContainer.createEl('input', {
			type: 'range',
			attr: {
				min: '0',
				max: '1',
				step: '0.01',
				value: String(alpha)
			}
		});
		slider.style.width = '100px';

		slider.addEventListener('input', async (e) => {
			const val = parseFloat((e.target as HTMLInputElement).value);
			alpha = val;
			label.textContent = `${Math.round(alpha * 100)}%`;
			await saveCb(composeColor(hex, alpha));
			this.updateViews();
		});
	}
}
