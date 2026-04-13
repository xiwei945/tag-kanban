import { ItemView, WorkspaceLeaf, TFile, Notice } from "obsidian";
import TagKanbanPlugin from "./main";
import { PanelConfig } from "./settings";

export const VIEW_TYPE_KANBAN = "tag-kanban-view";

interface SearchResult {
    file: TFile;
    context: string;
    type: 'property' | 'title' | 'content';
    pos: number;
}

export class KanbanView extends ItemView {
    plugin: TagKanbanPlugin;
    canvasEl: HTMLElement;
    panels: Map<string, HTMLElement> = new Map();
    nextPanelX: { search: number, target: number } = { search: 50, target: 400 };

    // Zoom control
    zoomLevel: number = 1;
    minZoom: number = 0.2;
    maxZoom: number = 3.0;
    zoomLayer: HTMLElement;

    constructor(leaf: WorkspaceLeaf, plugin: TagKanbanPlugin) {
        super(leaf);
        this.plugin = plugin;
    }

    getViewType(): string {
        return VIEW_TYPE_KANBAN;
    }

    getDisplayText(): string {
        return "标签看板";
    }

    getIcon(): string {
        return "layout-dashboard";
    }

    async onOpen() {
        this.renderView();
    }

    async onClose() {
        // 清理工作
    }

    renderView() {
        const container = this.contentEl;
        if (!container) return;

        container.empty();
        container.addClass("kanban-main-container");

        // 工具栏
        const toolbar = container.createDiv({ cls: "kanban-toolbar" });

        const addSearchBtn = toolbar.createEl("button", { text: "➕ 搜索面板", cls: "kanban-toolbar-btn" });
        addSearchBtn.addEventListener("click", () => this.addPanel('search'));

        const addTargetBtn = toolbar.createEl("button", { text: "➕ 目标分类", cls: "kanban-toolbar-btn" });
        addTargetBtn.addEventListener("click", () => this.addPanel('target'));

        const clearAllBtn = toolbar.createEl("button", { text: "🗑️ 一键清除", cls: "kanban-toolbar-btn kanban-clear-btn" });
        clearAllBtn.addEventListener("click", () => this.clearAllPanels());

        // 缩放控制 (新增)
        const zoomControls = toolbar.createDiv({ cls: "kanban-zoom-controls" });
        zoomControls.style.marginLeft = "auto";
        zoomControls.style.display = "flex";
        zoomControls.style.alignItems = "center";
        zoomControls.style.gap = "8px";

        const zoomLabel = zoomControls.createSpan({ text: `${(this.zoomLevel * 100).toFixed(0)}%` });
        const zoomSlider = zoomControls.createEl("input", {
            type: "range",
            attr: {
                min: String(this.minZoom),
                max: String(this.maxZoom),
                step: "0.1",
                value: String(this.zoomLevel)
            }
        });
        zoomSlider.style.width = "100px";

        // 画布 (作为视口)
        this.canvasEl = container.createDiv({ cls: "kanban-canvas" });
        this.setupCanvasPanning();

        // 缩放层 (存放面板)
        this.zoomLayer = this.canvasEl.createDiv({ cls: "kanban-zoom-layer" });
        this.zoomLayer.style.transformOrigin = "0 0";
        this.zoomLayer.style.transform = `scale(${this.zoomLevel})`;
        this.zoomLayer.style.width = "100%";
        this.zoomLayer.style.height = "100%";

        // 统一缩放更新逻辑
        const updateZoom = (newZoom: number) => {
            this.zoomLevel = newZoom;
            this.zoomLayer.style.transform = `scale(${this.zoomLevel})`;
            zoomLabel.textContent = `${(this.zoomLevel * 100).toFixed(0)}%`;
            zoomSlider.value = String(this.zoomLevel);
        };

        // 滑动条事件
        zoomSlider.addEventListener("input", (e) => {
            updateZoom(parseFloat((e.target as HTMLInputElement).value));
        });

        // 绑定滚轮缩放事件
        this.canvasEl.addEventListener("wheel", (e) => {
            if (e.ctrlKey) {
                e.preventDefault();
                const delta = e.deltaY > 0 ? -0.1 : 0.1;
                const newZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoomLevel + delta));

                if (newZoom !== this.zoomLevel) {
                    updateZoom(newZoom);
                    // 移除 Notice 提示
                }
            }
        }, { passive: false });

        // 渲染所有面板
        this.plugin.settings.panels.forEach(panelConfig => {
            this.createPanel(panelConfig);
        });
    }

    refreshView() {
        // 1. Refresh Global Styles
        const container = this.containerEl.children[1] as HTMLElement;
        const { highlightColor } = this.plugin.settings;

        if (highlightColor) {
            container.style.setProperty("--text-highlight-bg", highlightColor);
        } else {
            container.style.removeProperty("--text-highlight-bg");
        }

        // 2. Refresh All Search Panels
        this.plugin.settings.panels.forEach(config => {
            if (config.type === 'search' && config.searchQuery) {
                const panel = this.panels.get(config.id);
                if (panel) {
                    const resultsList = panel.querySelector('.kanban-results-list') as HTMLElement;
                    if (resultsList) {
                        this.updateSearchResults(resultsList, config.searchQuery);
                    }
                }
            }
        });
    }

    addPanel(type: 'search' | 'target') {
        // Default colors (Hardcoded as settings were removed)
        const defaultColor = type === 'search' ? '#ef4444' : '#22c55e';

        const newPanel: PanelConfig = {
            id: `${type}-${Date.now()}`,
            type: type,
            title: type === 'search' ? '新搜索面板' : '新分类',
            x: this.nextPanelX[type],
            y: 60 + Math.random() * 50,
            width: type === 'search' ? 300 : 250,
            height: type === 'search' ? 400 : 300,
            searchQuery: type === 'search' ? '' : undefined,
            categoryName: type === 'target' ? '' : undefined,
            borderColor: defaultColor
        };

        // 更新下一个面板的位置
        this.nextPanelX[type] += 50;

        this.plugin.settings.panels.push(newPanel);
        this.plugin.saveSettings();
        this.createPanel(newPanel);
        // 新建面板自动提升到最前
        this.bringPanelToFront(newPanel.id);
    }

    clearAllPanels() {
        // 确认对话框
        const confirmed = confirm("确定要清除所有面板吗？此操作不可撤销。");
        if (!confirmed) return;

        // 移除所有DOM元素
        this.panels.forEach(panel => panel.remove());
        this.panels.clear();

        // 清空设置
        this.plugin.settings.panels = [];
        this.plugin.saveSettings();

        // 重置位置计数器
        this.nextPanelX = { search: 20, target: 400 };
    }

    createPanel(config: PanelConfig) {
        // 创建面板元素，添加到缩放层
        const panel = this.zoomLayer.createDiv({ cls: "kanban-panel" });
        panel.setAttribute("data-panel-id", config.id);
        panel.style.left = `${config.x}px`;
        panel.style.top = `${config.y}px`;
        panel.style.width = `${config.width}px`;
        panel.style.height = `${config.height}px`;

        // Apply brand color as CSS variable
        if (config.borderColor) {
            panel.style.setProperty('--panel-color', config.borderColor);
        }

        // 点击面板时提升到最上层
        panel.addEventListener("mousedown", () => {
            this.bringPanelToFront(config.id);
        });

        // 标题栏（渐变 Banner 风格）
        const header = panel.createDiv({ cls: "kanban-panel-header" });

        // 顶部行：类型徽章 + 关闭按钮
        const headerTop = header.createDiv({ cls: "kanban-panel-header-top" });
        const typeBadge = headerTop.createDiv({ cls: "kanban-panel-type-badge" });
        typeBadge.setText(config.type === 'search' ? '🔍 搜索' : '🏷️ 分类');

        const closeBtn = headerTop.createEl("button", {
            text: "✕",
            cls: "kanban-panel-close"
        });
        closeBtn.addEventListener("click", () => this.removePanel(config.id));

        // 底部：可编辑标题
        const titleInput = header.createEl("input", {
            cls: "kanban-panel-title",
            value: config.title
        });
        titleInput.addEventListener("change", () => {
            config.title = titleInput.value;
            this.plugin.saveSettings();
        });

        // 内容区
        const content = panel.createDiv({ cls: "kanban-panel-content" });

        if (config.type === 'search') {
            this.renderSearchPanel(content, config);
        } else {
            this.renderTargetPanel(content, config);
        }

        // 拖拽移动
        this.setupPanelDrag(panel, header, config);

        // 调整大小
        this.setupPanelResize(panel, config);

        this.panels.set(config.id, panel);
    }

    renderSearchPanel(content: HTMLElement, config: PanelConfig) {
        const searchInput = content.createEl("input", {
            cls: "kanban-search-input",
            placeholder: "输入标签搜索...",
            value: config.searchQuery || ''
        });

        const resultsList = content.createDiv({ cls: "kanban-results-list" });

        let debounceTimer: NodeJS.Timeout;
        searchInput.addEventListener("input", () => {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
                config.searchQuery = searchInput.value;
                this.plugin.saveSettings();
                this.updateSearchResults(resultsList, config.searchQuery);
            }, 300);
        });

        // 初始加载
        if (config.searchQuery) {
            this.updateSearchResults(resultsList, config.searchQuery);
        }
    }

    renderTargetPanel(content: HTMLElement, config: PanelConfig) {
        const categoryInput = content.createEl("input", {
            cls: "kanban-category-input",
            placeholder: "输入内容进行替换",
            value: config.categoryName || ''
        });

        categoryInput.addEventListener("change", () => {
            config.categoryName = categoryInput.value;
            this.plugin.saveSettings();
        });

        const dropZone = content.createDiv({ cls: "kanban-drop-zone" });
        dropZone.setText("拖拽文件到此处");

        // 已处理文件列表
        const droppedList = content.createDiv({ cls: "kanban-dropped-list" });

        this.setupDropZone(dropZone, config, droppedList);
    }

    // 上下文获取辅助函数
    getContext(content: string, keyword: string, index: number): string {
        if (!content || index < 0 || !keyword) return "";

        // 以关键词为中心，前后各取 60 个字符
        let start = Math.max(0, index - 60);
        let end = Math.min(content.length, index + keyword.length + 60);

        // 不要截断单词中间
        while (start > 0 && /\S/.test(content[start - 1] ?? '')) start--;
        while (end < content.length && /\S/.test(content[end] ?? '')) end++;

        let snippet = content.slice(start, end);

        // 移除前后的空行（避免换行占挈9行-clamp 行数，导致关键词被截断）
        snippet = snippet.replace(/^[\r\n]+/, '').replace(/[\r\n]+$/, '');
        // 将多个连贯空行合并为单个以节约行数
        snippet = snippet.replace(/\r?\n{2,}/g, '\n');

        // 添加省略号
        if (start > 0) snippet = "..." + snippet;
        if (end < content.length) snippet += "...";

        return snippet;
    }

    async updateSearchResults(container: HTMLElement, query: string) {
        container.empty();

        if (!query.trim()) {
            container.createDiv({ text: "输入标签搜索...", cls: "kanban-placeholder" });
            return;
        }

        const files = this.app.vault.getMarkdownFiles();
        let matched: SearchResult[] = [];
        const limit = 20;

        const lowerQuery = query.toLowerCase();
        const isTagSearch = query.startsWith("#");
        const cleanTagQuery = isTagSearch ? lowerQuery.slice(1) : lowerQuery;

        // Parse folder filters
        const includedFolders = (this.plugin.settings.includedFolders || '').split('\n').map(f => f.trim()).filter(f => f);
        const excludedFolders = (this.plugin.settings.excludedFolders || '').split('\n').map(f => f.trim()).filter(f => f);

        // Pre-filter files based on folder settings
        const filteredFiles = files.filter(file => {
            // Check exclusion first
            if (excludedFolders.some(folder => file.path.startsWith(folder))) return false;
            // Check inclusion if specified
            if (includedFolders.length > 0) {
                return includedFolders.some(folder => file.path.startsWith(folder));
            }
            return true;
        });

        // Search in filtered files
        for (const file of filteredFiles) {
            // 1. 处理 YAML 属性
            const cache = this.app.metadataCache.getFileCache(file);
            if (cache?.frontmatter?.tags) {
                const tagList = Array.isArray(cache.frontmatter.tags) ? cache.frontmatter.tags : [cache.frontmatter.tags];
                const matchedTag = tagList.find((t: any) => String(t).toLowerCase().includes(cleanTagQuery));

                if (matchedTag) {
                    // 读取正文，尝试在正文中找到该标签的前后文
                    const fileContent = await this.app.vault.read(file);
                    // 去掉 frontmatter
                    const bodyMatch = fileContent.match(/^---[\s\S]*?---\r?\n([\s\S]*)$/);
                    const body: string = (bodyMatch ? bodyMatch[1] : fileContent) ?? fileContent;

                    // 先尝试匹配 "#标签" 形式（inline tag）
                    const inlineTag = `#${matchedTag}`;
                    let idx = body.toLowerCase().indexOf(inlineTag.toLowerCase());
                    let ctxQuery = inlineTag;

                    // 如果正文中找不到，尝试匹配要搜索的原始 query
                    if (idx === -1) {
                        idx = body.toLowerCase().indexOf(lowerQuery);
                        ctxQuery = query;
                    }

                    const context: string = idx !== -1
                        ? this.getContext(body, ctxQuery, idx)
                        : body.trim().split('\n').find(l => l.trim().length > 5) ?? `属性标签: ${matchedTag}`;

                    matched.push({
                        file,
                        context,
                        type: 'property',
                        pos: idx
                    });
                    continue;
                }
            }

            // 2. 匹配文件名
            if (file.basename.toLowerCase().includes(lowerQuery)) {
                matched.push({
                    file,
                    context: "文件名匹配",
                    type: 'title',
                    pos: 0
                });
                continue;
            }

            // 3. 匹配内容
            if (matched.length < 50) {
                const content = await this.app.vault.read(file);
                const lowerContent = content.toLowerCase();
                let startIndex = 0;
                if ((startIndex = lowerContent.indexOf(lowerQuery, startIndex)) !== -1) {
                    matched.push({
                        file,
                        context: this.getContext(content, query, startIndex),
                        type: 'content',
                        pos: startIndex
                    });
                }
            }
        }

        // Sort results
        // Sort results
        const sortOrder = this.plugin.settings.searchSortOrder || 'mtimeNew';
        matched.sort((a, b) => {
            switch (sortOrder) {
                case 'fileNameAsc': return a.file.basename.localeCompare(b.file.basename);
                case 'fileNameDesc': return b.file.basename.localeCompare(a.file.basename);
                case 'mtimeNew': return b.file.stat.mtime - a.file.stat.mtime;
                case 'mtimeOld': return a.file.stat.mtime - b.file.stat.mtime;
                case 'ctimeNew': return b.file.stat.ctime - a.file.stat.ctime;
                case 'ctimeOld': return a.file.stat.ctime - b.file.stat.ctime;
                default: return 0;
            }
        });

        // Apply limit after sorting
        matched = matched.slice(0, limit);

        if (matched.length === 0) {
            container.createDiv({ text: "无结果", cls: "kanban-placeholder" });
            return;
        }

        matched.forEach((item) => {
            const card = container.createDiv({ cls: "kanban-card" });
            card.setAttribute("draggable", "true");

            const title = card.createDiv({ cls: "kanban-card-title", text: item.file.basename });

            // Use createEl for context but allow HTML injection safely
            const contextEl = card.createEl("div", { cls: "kanban-card-context" });

            if ((item.type === 'content' || item.type === 'property') && item.pos !== -1 && query) {
                // Safe highlighting: Escape HTML first, then wrap keyword
                let safeContext = this.escapeHtml(item.context);
                const safeQuery = this.escapeHtml(query);
                const safeInlineTag = this.escapeHtml(`#${query.replace(/^#/, '')}`);
                // Highlight both "query" and "#query" forms
                const regex = new RegExp(`(${this.escapeRegExp(safeInlineTag)}|${this.escapeRegExp(safeQuery)})`, 'gi');
                contextEl.innerHTML = safeContext.replace(regex, '<mark class="search-highlight">$1</mark>');
            } else {
                contextEl.textContent = item.context;
            }

            // 添加拖拽手柄 (仅当是内容匹配且有上下文时)
            if (item.type === 'content') {
                const expander = card.createDiv({ cls: "kanban-card-expander" });
                expander.setAttribute("title", "拖拽展开/折叠更多上下文");

                expander.addEventListener("mousedown", (e) => {
                    e.stopPropagation(); // 防止触发卡片拖拽
                    e.preventDefault();

                    const startY = e.clientY;
                    const startHeight = contextEl.clientHeight;
                    // 设置 explicit height 以便由于 line-clamp 导致的计算高度变为实际高度
                    contextEl.style.height = `${startHeight}px`;

                    const onMove = (moveEvent: MouseEvent) => {
                        const delta = (moveEvent.clientY - startY) / this.zoomLevel;
                        const newHeight = Math.max(20, startHeight + delta);
                        contextEl.style.height = `${newHeight}px`;
                    };

                    const onUp = () => {
                        document.removeEventListener("mousemove", onMove);
                        document.removeEventListener("mouseup", onUp);
                    };

                    document.addEventListener("mousemove", onMove);
                    document.addEventListener("mouseup", onUp);
                });
            }

            let startX = 0, startY = 0;
            let isDragging = false;

            card.addEventListener("mousedown", (e) => {
                startX = e.clientX;
                startY = e.clientY;
                isDragging = false;
            });

            card.addEventListener("mousemove", (e) => {
                if (e.buttons === 0) return; // Only if mouse is down
                const dx = Math.abs(e.clientX - startX);
                const dy = Math.abs(e.clientY - startY);
                if (dx > 5 || dy > 5) {
                    isDragging = true;
                }
            });

            card.addEventListener("click", (e) => {
                if (isDragging) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                this.showPreview(item, query);
            });

            card.addEventListener("dragstart", (e) => {
                e.dataTransfer!.effectAllowed = "move";
                e.dataTransfer!.setData("text/plain", item.file.path);
                e.dataTransfer!.setData("application/x-obsidian-tag-kanban-source-query", query);
                card.addClass("dragging");
                // Explicitly mark as dragging
                isDragging = true;
            });

            card.addEventListener("dragend", () => {
                card.removeClass("dragging");
                // Reset after a short delay just in case
                setTimeout(() => { isDragging = false; }, 50);
            });
        });
    }

    // 预览功能
    async showPreview(result: SearchResult, query: string) {
        const overlay = this.canvasEl.createDiv({ cls: "kanban-preview-overlay" });

        // 点击背景关闭
        overlay.addEventListener("click", (e) => {
            if (e.target === overlay) {
                overlay.remove();
            }
        });

        const editorPane = overlay.createDiv({ cls: "kanban-preview-pane" });

        // 头部
        const header = editorPane.createDiv({ cls: "kanban-preview-header" });
        header.createEl("h3", { text: result.file.basename });

        const actions = header.createDiv({ cls: "kanban-preview-actions" });
        const openBtn = actions.createEl("button", { text: "打开文件" });
        openBtn.addEventListener("click", () => {
            this.app.workspace.getLeaf('tab').openFile(result.file);
            overlay.remove();
        });

        const closeBtn = actions.createEl("button", { text: "关闭" });
        closeBtn.addEventListener("click", () => overlay.remove());

        // 编辑器区
        const editorWrapper = editorPane.createDiv({ cls: "kanban-preview-editor-wrapper" });
        const textarea = editorWrapper.createEl("textarea", { cls: "kanban-raw-editor" });

        const content = await this.app.vault.read(result.file);
        textarea.value = content;

        // 编辑功能
        textarea.addEventListener("input", () => {
            this.app.vault.modify(result.file, textarea.value);
        });

        // 正确的行数定位逻辑
        if (result.pos !== -1 && query) {
            // 延迟等待渲染
            setTimeout(() => {
                const style = window.getComputedStyle(textarea);

                // 计算关键词在第几行
                const textBefore = content.substring(0, result.pos);
                const linesBefore = (textBefore.match(/\n/g) || []).length;

                // 获取行高（处理 "normal" 的情况）
                const lineHeightRaw = style.lineHeight;
                const fontSizePx = parseFloat(style.fontSize) || 16;
                const lineHeightPx = lineHeightRaw === 'normal'
                    ? fontSizePx * 1.5
                    : parseFloat(lineHeightRaw);

                // 目标行的 top，加上内边距
                const paddingTop = parseFloat(style.paddingTop) || 0;
                const caretTop = paddingTop + linesBefore * lineHeightPx;

                // 居中显示
                const targetScroll = caretTop - textarea.clientHeight / 2 + lineHeightPx / 2;
                textarea.scrollTop = Math.max(0, targetScroll);

                // 选中高亮
                textarea.setSelectionRange(result.pos, result.pos + query.length);
                textarea.focus({ preventScroll: true });

            }, 120);
        }
    }

    setupDropZone(element: HTMLElement, config: PanelConfig, droppedList?: HTMLElement) {
        element.addEventListener("dragover", (e) => {
            e.preventDefault();
            e.dataTransfer!.dropEffect = "move";
            element.addClass("drag-over");
        });

        element.addEventListener("dragleave", () => {
            element.removeClass("drag-over");
        });

        element.addEventListener("drop", async (e) => {
            e.preventDefault();
            element.removeClass("drag-over");

            const filePath = e.dataTransfer!.getData("text/plain");
            const sourceQuery = e.dataTransfer!.getData("application/x-obsidian-tag-kanban-source-query");
            if (!filePath) return;

            // 替换先：读取当前文件内容，获取前后文
            let beforeContext = '';
            const fileForCtx = this.app.vault.getAbstractFileByPath(filePath);
            if (fileForCtx instanceof TFile && sourceQuery) {
                const rawContent = await this.app.vault.read(fileForCtx);
                const bodyMatch = rawContent.match(/^---[\s\S]*?---\r?\n([\s\S]*)$/);
                const body: string = (bodyMatch ? bodyMatch[1] : rawContent) ?? rawContent;
                const idx = body.toLowerCase().indexOf(sourceQuery.toLowerCase());
                if (idx !== -1) {
                    beforeContext = this.getContext(body, sourceQuery, idx);
                }
            }

            // 执行标签替换
            const success = await this.replaceFileTag(filePath, config.categoryName, sourceQuery);

            // 在目标面板显示已处理的文件（格式：✅ 文件名 + 前后文上下文）
            if (success && droppedList) {
                const fileObj = this.app.vault.getAbstractFileByPath(filePath);
                const fileName = fileObj instanceof TFile ? fileObj.basename : filePath;
                const tagLabel = (config.categoryName ?? '').replace(/^#/, '');
                const oldTagLabel = sourceQuery.replace(/^#/, '');

                const item = droppedList.createDiv({ cls: "kanban-dropped-item" });
                item.createSpan({ cls: "kanban-dropped-icon", text: "✅" });

                const body = item.createDiv({ cls: "kanban-dropped-body" });
                body.createSpan({ cls: "kanban-dropped-name", text: fileName });
                body.createSpan({ cls: "kanban-dropped-arrow", text: " → " });
                body.createSpan({ cls: "kanban-dropped-tag", text: tagLabel });

                // 显示改动处的前后文
                if (beforeContext) {
                    const ctxEl = item.createDiv({ cls: "kanban-dropped-context" });
                    const safeCtx = this.escapeHtml(beforeContext);
                    const safeOld = this.escapeHtml(sourceQuery);
                    const safeNew = this.escapeHtml(`#${tagLabel}`);
                    const regex = new RegExp(`(${this.escapeRegExp(safeOld)})`, 'gi');
                    ctxEl.innerHTML = safeCtx.replace(
                        regex,
                        `<del class="tag-old">$1</del><mark class="tag-new">${safeNew}</mark>`
                    );
                }
            }

            // 修复2：刷新所有搜索面板，更新已变更的文件
            if (success) {
                this.refreshAllSearchPanels();
            }
        });
    }

    refreshAllSearchPanels() {
        this.plugin.settings.panels.forEach(config => {
            if (config.type === 'search' && config.searchQuery) {
                const panel = this.panels.get(config.id);
                if (panel) {
                    const resultsList = panel.querySelector('.kanban-results-list') as HTMLElement;
                    if (resultsList) {
                        this.updateSearchResults(resultsList, config.searchQuery);
                    }
                }
            }
        });
    }

    async replaceFileTag(filePath: string, newTag: string | undefined, sourceQuery?: string): Promise<boolean> {
        if (!newTag) {
            new Notice("目标分类名称为空！");
            return false;
        }

        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) return false;

        try {
            // 1. 处理 YAML Frontmatter (移除旧标签，添加新标签)
            await this.app.fileManager.processFrontMatter(file, (frontmatter) => {
                let tags = frontmatter.tags || [];
                // 确保 tags 是数组
                if (!Array.isArray(tags)) {
                    tags = tags ? [tags] : [];
                }

                // 1. 移除源标签 (如果源查询是 #tag 格式)
                if (sourceQuery && sourceQuery.startsWith('#')) {
                    const tagToRemove = sourceQuery.replace(/^#/, '');
                    tags = tags.filter((t: string) => t !== tagToRemove);
                }

                // 2. 添加目标标签 (自动处理 # 前缀)
                const tagToAdd = newTag.replace(/^#/, '');
                if (!tags.includes(tagToAdd)) {
                    tags.push(tagToAdd);
                }

                frontmatter.tags = tags;
            });

            // 2. 处理正文中的 inline tags
            if (sourceQuery && sourceQuery.startsWith('#')) {
                const content = await this.app.vault.read(file);
                const oldTag = sourceQuery; // e.g. #todo

                // 匹配规则：#tag 后跟空白、标点或行尾；前跟空白或行首
                // 排除 #tag/subtag 的情况（如果仅仅想匹配 #tag）
                // 自动为新标签添加 # 前缀
                const formattedNewTag = newTag.startsWith('#') ? newTag : '#' + newTag;
                const tagRegex = new RegExp(`(^|\\s)${this.escapeRegExp(oldTag)}(?=$|\\s|[^\\w\\-/])`, 'g');

                const newContent = content.replace(tagRegex, `$1${formattedNewTag}`);

                if (newContent !== content) {
                    await this.app.vault.modify(file, newContent);
                }
            }

            new Notice(`已将 ${file.basename} 移动到 ${newTag}`);
            return true;
        } catch (error) {
            console.error(error);
            new Notice(`修改标签失败: ${error}`);
            return false;
        }
    }

    escapeHtml(text: string) {
        if (!text) return text;
        return text
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    escapeRegExp(string: string) {
        return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    setupPanelDrag(panel: HTMLElement, handle: HTMLElement, config: PanelConfig) {
        let isDragging = false;
        let startX = 0, startY = 0;
        let initialX = 0, initialY = 0;

        handle.addEventListener("mousedown", (e) => {
            if ((e.target as HTMLElement).tagName === 'INPUT' ||
                (e.target as HTMLElement).tagName === 'BUTTON') {
                return;
            }

            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;
            initialX = config.x;
            initialY = config.y;
            panel.addClass("dragging-panel");
        });

        document.addEventListener("mousemove", (e) => {
            if (!isDragging) return;
            // 鼠标已松开（如移到窗口外松开）——强制重置拖拽状态
            if (e.buttons === 0) {
                isDragging = false;
                panel.removeClass("dragging-panel");
                this.plugin.saveSettings();
                return;
            }
            const dx = (e.clientX - startX) / this.zoomLevel;
            const dy = (e.clientY - startY) / this.zoomLevel;

            config.x = initialX + dx;
            config.y = initialY + dy;

            panel.style.left = `${config.x}px`;
            panel.style.top = `${config.y}px`;
        });

        document.addEventListener("mouseup", () => {
            if (isDragging) {
                isDragging = false;
                panel.removeClass("dragging-panel");
                this.plugin.saveSettings();
            }
        });
    }

    setupPanelResize(panel: HTMLElement, config: PanelConfig) {
        const resizeHandle = panel.createDiv({ cls: "kanban-resize-handle" });

        let isResizing = false;
        let startX = 0, startY = 0;
        let startWidth = 0, startHeight = 0;

        resizeHandle.addEventListener("mousedown", (e) => {
            e.stopPropagation();
            isResizing = true;
            startX = e.clientX;
            startY = e.clientY;
            startWidth = config.width;
            startHeight = config.height;
        });

        document.addEventListener("mousemove", (e) => {
            if (!isResizing) return;
            // 鼠标已松开——强制重置调整状态
            if (e.buttons === 0) {
                isResizing = false;
                this.plugin.saveSettings();
                return;
            }
            const dx = (e.clientX - startX) / this.zoomLevel;
            const dy = (e.clientY - startY) / this.zoomLevel;

            config.width = Math.max(200, startWidth + dx);
            config.height = Math.max(150, startHeight + dy);

            panel.style.width = `${config.width}px`;
            panel.style.height = `${config.height}px`;
        });

        document.addEventListener("mouseup", () => {
            if (isResizing) {
                isResizing = false;
                this.plugin.saveSettings();
            }
        });
    }

    bringPanelToFront(id: string) {
        const panel = this.panels.get(id);
        if (!panel) return;

        // 获取所有面板，找到最大的 z-index
        let maxZIndex = 1;
        this.panels.forEach(p => {
            const zIndex = parseInt(p.style.zIndex) || 1;
            if (zIndex > maxZIndex) maxZIndex = zIndex;
        });

        // 将当前面板的 z-index 设为最大值 + 1
        panel.style.zIndex = `${maxZIndex + 1}`;
    }

    removePanel(id: string) {
        const panel = this.panels.get(id);
        if (panel) {
            panel.remove();
            this.panels.delete(id);
        }

        this.plugin.settings.panels = this.plugin.settings.panels.filter(p => p.id !== id);
        this.plugin.saveSettings();
    }

    setupCanvasPanning() {
        let isPanning = false;
        let startX = 0;
        let startY = 0;
        let scrollLeft = 0;
        let scrollTop = 0;

        this.canvasEl.addEventListener("mousedown", (e) => {
            // Middle mouse button (button 1)
            if (e.button === 1) {
                e.preventDefault(); // Prevent default scroll icon
                isPanning = true;
                startX = e.clientX;
                startY = e.clientY;
                scrollLeft = this.canvasEl.scrollLeft;
                scrollTop = this.canvasEl.scrollTop;
                this.canvasEl.style.cursor = "grabbing";
            }
        });

        this.canvasEl.addEventListener("mousemove", (e) => {
            if (!isPanning) return;
            e.preventDefault();

            const x = e.clientX;
            const y = e.clientY;

            const walkX = (x - startX); // Scroll fast? No, 1:1 movement feels best
            const walkY = (y - startY);

            this.canvasEl.scrollLeft = scrollLeft - walkX;
            this.canvasEl.scrollTop = scrollTop - walkY;
        });

        const stopPanning = () => {
            if (isPanning) {
                isPanning = false;
                this.canvasEl.style.cursor = "";
            }
        };

        this.canvasEl.addEventListener("mouseup", stopPanning);
        this.canvasEl.addEventListener("mouseleave", stopPanning);
    }
}
