import { Plugin } from 'obsidian';
import { DEFAULT_SETTINGS, TagKanbanSettings, TagKanbanSettingTab } from "./settings";
import { KanbanView, VIEW_TYPE_KANBAN } from "./KanbanView";

export default class TagKanbanPlugin extends Plugin {
	settings: TagKanbanSettings;

	async onload() {
		await this.loadSettings();

		// 注册看板视图
		this.registerView(
			VIEW_TYPE_KANBAN,
			(leaf) => new KanbanView(leaf, this)
		);

		// 添加 Ribbon 图标
		this.addRibbonIcon('layout-dashboard', '打开标签看板', () => {
			this.activateView();
		});

		// 添加命令
		this.addCommand({
			id: 'open-tag-kanban',
			name: '打开标签看板',
			callback: () => {
				this.activateView();
			}
		});

		// 添加设置面板
		this.addSettingTab(new TagKanbanSettingTab(this.app, this));
	}

	async activateView() {
		const { workspace } = this.app;

		let leaf = workspace.getLeavesOfType(VIEW_TYPE_KANBAN)[0];

		if (!leaf) {
			// 如果没有现有的看板视图，在新标签页中创建
			leaf = workspace.getLeaf('tab');
			await leaf.setViewState({ type: VIEW_TYPE_KANBAN, active: true });
		}

		// 激活视图
		workspace.revealLeaf(leaf);
	}

	onunload() {
		// 清理视图
		this.app.workspace.detachLeavesOfType(VIEW_TYPE_KANBAN);
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData() as Partial<TagKanbanSettings>);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}
