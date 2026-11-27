// Override d3.linkHorizontal to support toggling between straight lines and curves
(function () {
    const originalLinkHorizontal = d3.linkHorizontal;
    window.useStraightLines = true; // Default to straight lines with right angles

    d3.linkHorizontal = function () {
        const originalGenerator = originalLinkHorizontal();
        let sourceAccessor = d => d.source;
        let targetAccessor = d => d.target;
        let xAccessor = d => d[0];
        let yAccessor = d => d[1];

        const generator = function (d) {
            if (!window.useStraightLines) {
                return originalGenerator(d);
            }
            const s = sourceAccessor(d);
            const t = targetAccessor(d);
            const x0 = xAccessor(s);
            const y0 = yAccessor(s);
            const x1 = xAccessor(t);
            const y1 = yAccessor(t);
            const x_mid = (x0 + x1) / 2;
            return `M${x0},${y0} L${x_mid},${y0} L${x_mid},${y1} L${x1},${y1}`;
        };

        generator.source = function (_) {
            if (arguments.length) {
                sourceAccessor = _;
                originalGenerator.source(_);
                return generator;
            }
            return sourceAccessor;
        };
        generator.target = function (_) {
            if (arguments.length) {
                targetAccessor = _;
                originalGenerator.target(_);
                return generator;
            }
            return targetAccessor;
        };
        generator.x = function (_) {
            if (arguments.length) {
                xAccessor = _;
                originalGenerator.x(_);
                return generator;
            }
            return xAccessor;
        };
        generator.y = function (_) {
            if (arguments.length) {
                yAccessor = _;
                originalGenerator.y(_);
                return generator;
            }
            return yAccessor;
        };

        return generator;
    };
})();

var transformer, mm;
let activeNodeData = null;
let activeNodeEl = null;

// Simple markdown to tree parser (fallback if Transformer unavailable)
function parseMarkdown(md) {
    const lines = md.split('\n');
    const root = { content: '', children: [], depth: 0 };
    const stack = [root];

    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        let depth, content;
        const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)/);
        const bulletMatch = trimmed.match(/^[-*]\s+(.*)/);
        const indentedBulletMatch = line.match(/^(\s+)[-*]\s+(.*)/);

        if (headingMatch) {
            depth = headingMatch[1].length;
            content = headingMatch[2];
        } else if (indentedBulletMatch) {
            const indent = indentedBulletMatch[1].length;
            depth = 7 + Math.floor(indent / 2);
            content = indentedBulletMatch[2];
        } else if (bulletMatch) {
            depth = 7;
            content = bulletMatch[1];
        } else {
            continue;
        }

        const node = { content, children: [], depth };

        while (stack.length > 1 && stack[stack.length - 1].depth >= depth) {
            stack.pop();
        }
        stack[stack.length - 1].children.push(node);
        stack.push(node);
    }

    return root.children.length === 1 ? root.children[0] : root;
}

function buildMarkmapData(node) {
    return {
        content: node.content,
        children: (node.children || []).map(buildMarkmapData)
    };
}

function alignNodesWithLines(root, markdown) {
    const lines = markdown.split('\n');
    const nodeLines = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        if (!trimmed) continue;

        const isHeading = trimmed.match(/^(#{1,6})\s+/);
        const isBullet = trimmed.match(/^[-*]\s+/);
        const isIndentedBullet = line.match(/^(\s+)[-*]\s+/);

        if (isHeading || isBullet || isIndentedBullet) {
            nodeLines.push({
                lineIndex: i,
                lineContent: line
            });
        }
    }

    const treeNodes = [];
    function traverse(node) {
        if (!node) return;
        if (node.depth === 0 && !node.content && node.children && node.children.length > 0) {
            // Virtual root
        } else {
            treeNodes.push(node);
        }
        if (node.children) {
            node.children.forEach(traverse);
        }
    }

    traverse(root);

    const limit = Math.min(treeNodes.length, nodeLines.length);
    for (let i = 0; i < limit; i++) {
        treeNodes[i].lineIndex = nodeLines[i].lineIndex;
    }
}

const darkColors = ['#818cf8', '#c084fc', '#2dd4bf', '#fbbf24', '#f472b6', '#60a5fa', '#f87171', '#a3e635', '#22d3ee'];
const lightColors = ['#4f46e5', '#9333ea', '#0d9488', '#d97706', '#db2777', '#2563eb', '#dc2626', '#65a30d', '#0891b2'];

const darkStyle = (id) => `
    .${id} g { fill: #ffffff; font-weight: 500; font-family: ui-sans-serif, system-ui, sans-serif; }
    .${id} foreignObject { color: #ffffff; }
    .${id} circle { fill: #0f172a; }
`;

const lightStyle = (id) => `
    .${id} g { fill: #0f172a; font-weight: 500; font-family: ui-sans-serif, system-ui, sans-serif; }
    .${id} foreignObject { color: #0f172a; }
    .${id} circle { fill: #ffffff; }
`;

let isAllExpanded = false;

function setAllNodesFold(node, foldVal) {
    if (!node) return;
    if (!node.payload) node.payload = {};
    node.payload.fold = foldVal;
    if (node.children) {
        node.children.forEach(child => setAllNodesFold(child, foldVal));
    }
}

function collapseAllNodes(node, depth = 1) {
    if (!node) return;
    if (!node.payload) node.payload = {};
    if (depth > 2) {
        node.payload.fold = 1;
    } else {
        delete node.payload.fold;
    }
    if (node.children) {
        node.children.forEach(child => collapseAllNodes(child, depth + 1));
    }
}

function resetExpandButton() {
    const btn = document.querySelector('#btn-expand-all');
    const mobileBtn = document.querySelector('#mobile-btn-expand-all');

    const updateBtnState = (b) => {
        if (!b) return;
        const icon = b.querySelector('i');
        const span = b.querySelector('span');
        icon.className = "fa-solid fa-angles-down";
        span.innerText = "一鍵展開";
    };

    updateBtnState(btn);
    updateBtnState(mobileBtn);
    isAllExpanded = false;
}

function toggleExpandAll() {
    const btn = document.querySelector('#btn-expand-all');
    const mobileBtn = document.querySelector('#mobile-btn-expand-all');

    const setExpandState = (b, expanded) => {
        if (!b) return;
        const icon = b.querySelector('i');
        const span = b.querySelector('span');
        if (expanded) {
            icon.className = "fa-solid fa-rotate-left";
            span.innerText = "恢復預設";
        } else {
            icon.className = "fa-solid fa-angles-down";
            span.innerText = "一鍵展開";
        }
    };

    if (isAllExpanded) {
        collapseAllNodes(mm.state.data);
        mm.setData(mm.state.data);
        setExpandState(btn, false);
        setExpandState(mobileBtn, false);
        isAllExpanded = false;
    } else {
        setAllNodesFold(mm.state.data, 0);
        // 直接換掉 _relayout 函數指針，確保展開時使用原生 flextree 佈局，節點不重疊
        if (window._markmapNativeRelayout) {
            const savedRelayout = mm._relayout;
            mm._relayout = window._markmapNativeRelayout;
            mm.renderData();
            mm._relayout = savedRelayout;
        } else {
            mm.renderData();
        }
        setExpandState(btn, true);
        setExpandState(mobileBtn, true);
        isAllExpanded = true;
    }
}

function toggleLineStyle() {
    const btn = document.querySelector('#btn-toggle-line');
    const mobileBtn = document.querySelector('#mobile-btn-toggle-line');

    window.useStraightLines = !window.useStraightLines;

    const updateStyleState = (b) => {
        if (!b) return;
        const icon = b.querySelector('i');
        const span = b.querySelector('span');
        if (window.useStraightLines) {
            icon.className = "fa-solid fa-route";
            span.innerText = "直角折線";
        } else {
            icon.className = "fa-solid fa-bezier-curve";
            span.innerText = "曲線連結";
        }
    };

    updateStyleState(btn);
    updateStyleState(mobileBtn);

    if (mm) {
        mm.renderData();
    }
}

function decodeHTMLEntities(text) {
    const textArea = document.createElement('textarea');
    textArea.innerHTML = text;
    return textArea.value;
}

let lastActiveNode = null;

// --- 歷程控制狀態 ---
let historyStack = [];
let historyIndex = -1;
let isApplyingHistory = false;

// --- 搜尋功能狀態 ---
let searchResults = [];
let searchResultIndex = -1;
let currentSearchKeyword = "";
let searchDebounceTimeout;

function findActiveNodeForLine(lineIndex) {
    if (!mm || !mm.state.data) return null;
    let closestNode = null;
    let maxLine = -1;

    function walk(node) {
        if (!node) return;
        if (node.lineIndex !== undefined && node.lineIndex <= lineIndex && node.lineIndex > maxLine) {
            maxLine = node.lineIndex;
            closestNode = node;
        }
        if (node.children) {
            node.children.forEach(walk);
        }
    }

    walk(mm.state.data);
    return closestNode;
}

function unfoldAncestors(targetNode) {
    if (!mm || !mm.state.data) return false;
    let path = [];
    let found = false;

    function findPath(node, currentPath) {
        if (!node || found) return;
        currentPath.push(node);
        if (node === targetNode) {
            path = [...currentPath];
            found = true;
            return;
        }
        if (node.children) {
            node.children.forEach(child => findPath(child, currentPath));
        }
        currentPath.pop();
    }

    findPath(mm.state.data, []);

    let updated = false;

    // 展開所有祖先節點以及目標節點本身
    for (let i = 0; i < path.length; i++) {
        if (!path[i].payload) path[i].payload = {};
        if (path[i].payload.fold !== 0) {
            path[i].payload.fold = 0;
            updated = true;
        }
    }

    // 同層級節點互斥：將路徑上每個節點的兄弟節點折疊
    for (let i = 1; i < path.length; i++) {
        const parent = path[i - 1];
        const currentNode = path[i];
        if (parent && parent.children) {
            parent.children.forEach(sibling => {
                if (sibling !== currentNode && sibling.children && sibling.children.length > 0) {
                    if (!sibling.payload) sibling.payload = {};
                    if (sibling.payload.fold !== 1) {
                        sibling.payload.fold = 1;
                        updated = true;
                    }
                }
            });
        }
    }

    return updated;
}

function syncMapWithEditorCursor() {
    if (!mm || !mm.state.data) return;
    const editor = document.querySelector('#editor');
    const cursorPos = editor.selectionStart;
    const textBefore = editor.value.substring(0, cursorPos);
    const lineIndex = textBefore.split('\n').length - 1;

    const activeNode = findActiveNodeForLine(lineIndex);
    if (!activeNode) {
        if (lastActiveNode !== null) {
            lastActiveNode = null;
            mm.setHighlight(null);
        }
        return;
    }

    if (activeNode !== lastActiveNode) {
        lastActiveNode = activeNode;
        const wasFolded = unfoldAncestors(activeNode);
        if (wasFolded) {
            mm.renderData().then(() => {
                mm.setHighlight(activeNode);
                mm.centerNode(activeNode);
            });
        } else {
            mm.setHighlight(activeNode);
            mm.centerNode(activeNode);
        }
    }
}

function initMarkmap() {
    const { Markmap } = window.markmap;
    const svgEl = document.querySelector('#markmap');
    const isDark = document.documentElement.classList.contains('dark');
    const currentColors = isDark ? darkColors : lightColors;
    const currentStyle = isDark ? darkStyle : lightStyle;

    mm = Markmap.create(svgEl, {
        zoom: true,
        pan: true,
        initialExpandLevel: 2,
        spacingVertical: 15,
        color: (node) => {
            const depth = node.state ? node.state.depth : (node.depth || 0);
            return currentColors[depth % currentColors.length];
        },
        style: currentStyle
    });

    // 暴露原生 _relayout，讓 toggleExpandAll 可以臨時切回原生 flextree 佈局（展開全部時不重疊）
    window._markmapNativeRelayout = mm._relayout.bind(mm);

    // Try to get Transformer from markmap-lib
    if (window.markmap && window.markmap.Transformer) {
        transformer = new window.markmap.Transformer();
        console.log('Using markmap Transformer');
    } else {
        console.log('Transformer not available, using built-in parser');
    }

    setTimeout(() => { updateMarkmap(true); }, 100);
    setupEditEvents();
}

function toggleTheme() {
    const html = document.documentElement;
    const isDark = html.classList.toggle('dark');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
    if (mm) {
        const currentColors = isDark ? darkColors : lightColors;
        const currentStyle = isDark ? darkStyle : lightStyle;
        mm.setOptions({
            color: (node) => {
                const depth = node.state ? node.state.depth : (node.depth || 0);
                return currentColors[depth % currentColors.length];
            },
            style: currentStyle
        });
        mm.updateStyle();
        mm.renderData();
    }
}

function saveFoldState(node, map = {}) {
    if (!node) return map;
    if (node.content !== undefined) {
        map[node.content] = node.payload?.fold ?? null;
    }
    (node.children || []).forEach(c => saveFoldState(c, map));
    return map;
}

function restoreFoldState(node, map) {
    if (!node) return;
    if (node.content !== undefined && map[node.content] !== undefined && map[node.content] !== null) {
        if (!node.payload) node.payload = {};
        node.payload.fold = map[node.content];
    }
    (node.children || []).forEach(c => restoreFoldState(c, map));
}

function updateMarkmap(isFirstLoad = false) {
    if (!mm) return;
    const markdown = document.querySelector('#editor').value;

    // 編輯時快照現有折疊狀態，稍後還原
    const foldSnapshot = (!isFirstLoad && mm.state.data) ? saveFoldState(mm.state.data) : {};

    let root;
    if (transformer) {
        const result = transformer.transform(markdown);
        root = result.root;
    } else {
        root = buildMarkmapData(parseMarkdown(markdown));
    }

    alignNodesWithLines(root, markdown);
    lastActiveNode = null;

    mm.setData(root);

    // 將快照的折疊狀態還原到實際的 state.data 中，並重新渲染
    if (!isFirstLoad) {
        restoreFoldState(mm.state.data, foldSnapshot);
        mm.renderData();
    }

    // 只在首次載入時 fit，避免編輯時視角跳動
    if (isFirstLoad) mm.fit();

    resetExpandButton();

    // 非首次載入且非 undo/redo 操作時，記錄到歷程堆疊
    if (!isFirstLoad && !isApplyingHistory) pushState();

    // 非首次載入時自動排程存檔
    if (!isFirstLoad) scheduleAutoSave();
}

function setupEditEvents() {
    const svgEl = document.querySelector('#markmap');
    const contextMenu = document.querySelector('#context-menu');
    const inlineEditorContainer = document.querySelector('#inline-editor-container');
    const inlineEditor = document.querySelector('#inline-editor');

    svgEl.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();

        const nodeEl = e.target.closest('.markmap-node');
        const containerRect = document.querySelector('#map-container').getBoundingClientRect();
        contextMenu.style.left = `${e.clientX - containerRect.left}px`;
        contextMenu.style.top = `${e.clientY - containerRect.top}px`;

        const optEdit = document.querySelector('#menu-opt-edit');
        const optChild = document.querySelector('#menu-opt-child');
        const optSibling = document.querySelector('#menu-opt-sibling');
        const optParent = document.querySelector('#menu-opt-parent');
        const optSep = document.querySelector('#menu-opt-sep');
        const optDelete = document.querySelector('#menu-opt-delete');

        if (nodeEl) {
            // Clicked on a node
            activeNodeEl = nodeEl;
            activeNodeData = nodeEl.__data__;

            if (optEdit) optEdit.style.display = 'flex';
            if (optChild) optChild.style.display = 'flex';
            if (optSibling) optSibling.style.display = 'flex';
            if (optParent) optParent.style.display = 'none';
            if (optSep) optSep.style.display = 'block';
            if (optDelete) optDelete.style.display = 'flex';
        } else {
            // Clicked on empty space
            activeNodeEl = null;
            activeNodeData = null;

            if (optEdit) optEdit.style.display = 'none';
            if (optChild) optChild.style.display = 'none';
            if (optSibling) optSibling.style.display = 'none';
            if (optParent) optParent.style.display = 'flex';
            if (optSep) optSep.style.display = 'none';
            if (optDelete) optDelete.style.display = 'none';
        }

        contextMenu.classList.remove('hidden');
        inlineEditorContainer.classList.add('hidden');
    });

    svgEl.addEventListener('dblclick', (e) => {
        const nodeEl = e.target.closest('.markmap-node');
        if (!nodeEl) return;
        e.preventDefault();
        e.stopPropagation();

        activeNodeEl = nodeEl;
        activeNodeData = nodeEl.__data__;

        if (!activeNodeData || activeNodeData.lineIndex === undefined) return;

        showInlineEditor();
    }, true);

    document.addEventListener('click', (e) => {
        if (!contextMenu.contains(e.target)) {
            contextMenu.classList.add('hidden');
        }
        if (!inlineEditorContainer.contains(e.target) && !e.target.closest('.markmap-node')) {
            commitInlineEdit();
        }
    });

    inlineEditor.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            commitInlineEdit();
        } else if (e.key === 'Escape') {
            inlineEditorContainer.classList.add('hidden');
        }
    });

    const editor = document.querySelector('#editor');
    editor.addEventListener('click', syncMapWithEditorCursor);
    editor.addEventListener('keyup', (e) => {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
            syncMapWithEditorCursor();
        }
    });
    editor.addEventListener('input', () => {
        clearTimeout(timeout);
        timeout = setTimeout(() => updateMarkmap(false), 300);
    });

    svgEl.addEventListener('click', (event) => {
        const nodeEl = event.target.closest('.markmap-node');
        if (nodeEl) {
            const d = nodeEl.__data__;
            if (d && d.lineIndex !== undefined) {
                const lines = editor.value.split('\n');
                let charIndex = 0;
                for (let i = 0; i < d.lineIndex; i++) {
                    charIndex += lines[i].length + 1;
                }
                editor.focus();
                editor.setSelectionRange(charIndex, charIndex + lines[d.lineIndex].length);

                const lineHeight = 24;
                editor.scrollTop = d.lineIndex * lineHeight - editor.clientHeight / 2;

                mm.setHighlight(d);
            }
        }
        // 點擊折疊/展開圓圈後，延遲檢查折疊狀態是否改變，若是則推入歷程
        setTimeout(checkAndPushFoldChange, 200);
    }, true);
}

function showInlineEditor() {
    const inlineEditorContainer = document.querySelector('#inline-editor-container');
    const inlineEditor = document.querySelector('#inline-editor');
    const containerRect = document.querySelector('#map-container').getBoundingClientRect();
    const nodeRect = activeNodeEl.getBoundingClientRect();

    inlineEditor.value = decodeHTMLEntities(activeNodeData.content);
    inlineEditorContainer.style.left = `${nodeRect.left - containerRect.left}px`;
    inlineEditorContainer.style.top = `${nodeRect.top - containerRect.top - 5}px`;
    inlineEditorContainer.style.width = `${Math.max(nodeRect.width + 10, 160)}px`;
    inlineEditorContainer.classList.remove('hidden');
    inlineEditor.focus();
    inlineEditor.select();

    document.querySelector('#context-menu').classList.add('hidden');
}

function commitInlineEdit() {
    const inlineEditorContainer = document.querySelector('#inline-editor-container');
    if (inlineEditorContainer.classList.contains('hidden') || !activeNodeData) return;

    const newValue = document.querySelector('#inline-editor').value.trim();
    if (newValue && newValue !== activeNodeData.content) {
        updateMarkdownLine(activeNodeData.lineIndex, newValue);
    }
    inlineEditorContainer.classList.add('hidden');
}

function getLineDepth(line) {
    const trimmed = line.trim();
    const headingMatch = trimmed.match(/^(#{1,6})\s+/);
    const indentedBulletMatch = line.match(/^(\s+)[-*]\s+/);
    const bulletMatch = trimmed.match(/^[-*]\s+/);

    if (headingMatch) {
        return headingMatch[1].length;
    } else if (indentedBulletMatch) {
        const indent = indentedBulletMatch[1].length;
        return 7 + Math.floor(indent / 2);
    } else if (bulletMatch) {
        return 7;
    }
    return 999;
}

function findDescendantEndIndex(lines, startIndex, baseDepth) {
    let i = startIndex + 1;
    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) {
            i++;
            continue;
        }
        const depth = getLineDepth(line);
        if (depth <= baseDepth) {
            break;
        }
        i++;
    }
    return i;
}

function updateMarkdownLine(lineIndex, newText) {
    const editor = document.querySelector('#editor');
    const lines = editor.value.split('\n');
    const originalLine = lines[lineIndex];
    const match = originalLine.match(/^(\s*(?:#{1,6}|[-*])\s+)/);
    const prefix = match ? match[1] : '';

    lines[lineIndex] = prefix + newText;
    editor.value = lines.join('\n');
    updateMarkmap(false);
}

function menuAddParentTheme() {
    document.querySelector('#context-menu').classList.add('hidden');

    const editor = document.querySelector('#editor');
    let insertText = '# 新獨立主題';

    editor.value = editor.value.trimEnd() + '\n\n' + insertText;
    updateMarkmap(false);

    // Scroll to the bottom of the editor
    editor.scrollTop = editor.scrollHeight;

    setTimeout(() => {
        const svgEl = document.querySelector('#markmap');
        const nodeEls = svgEl.querySelectorAll('.markmap-node');
        const newLines = editor.value.split('\n');
        const newIndex = newLines.length - 1;
        
        for (const el of nodeEls) {
            if (el.__data__ && el.__data__.lineIndex === newIndex) {
                activeNodeEl = el;
                activeNodeData = el.__data__;
                
                // Highlight and center on the new root node
                mm.setHighlight(activeNodeData);
                mm.centerNode(activeNodeData);
                
                showInlineEditor();
                break;
            }
        }
    }, 400);
}

function menuEditNode() {
    document.querySelector('#context-menu').classList.add('hidden');
    showInlineEditor();
}

function menuAddChild() {
    document.querySelector('#context-menu').classList.add('hidden');
    if (!activeNodeData) return;

    const editor = document.querySelector('#editor');
    const lines = editor.value.split('\n');
    const lineIndex = activeNodeData.lineIndex;
    const parentLine = lines[lineIndex];

    const headingMatch = parentLine.match(/^(\s*)(#{1,6})\s+/);
    const bulletMatch = parentLine.match(/^(\s*)([-*])\s+/);
    let childPrefix = '';

    if (headingMatch) {
        const indent = headingMatch[1];
        const hashes = headingMatch[2];
        if (hashes.length < 6) {
            childPrefix = indent + hashes + '# ';
        } else {
            childPrefix = indent + '- ';
        }
    } else if (bulletMatch) {
        const indent = bulletMatch[1];
        childPrefix = indent + '  - ';
    } else {
        childPrefix = '- ';
    }

    lines.splice(lineIndex + 1, 0, childPrefix + '新子節點');
    editor.value = lines.join('\n');
    updateMarkmap(false);

    setTimeout(() => {
        const svgEl = document.querySelector('#markmap');
        const nodeEls = svgEl.querySelectorAll('.markmap-node');
        for (const el of nodeEls) {
            if (el.__data__ && el.__data__.lineIndex === lineIndex + 1) {
                activeNodeEl = el;
                activeNodeData = el.__data__;
                showInlineEditor();
                break;
            }
        }
    }, 400);
}

function menuAddSibling() {
    document.querySelector('#context-menu').classList.add('hidden');
    if (!activeNodeData) return;

    const editor = document.querySelector('#editor');
    const lines = editor.value.split('\n');
    const lineIndex = activeNodeData.lineIndex;
    const currentLine = lines[lineIndex];
    const baseDepth = getLineDepth(currentLine);

    const match = currentLine.match(/^(\s*(?:#{1,6}|[-*])\s+)/);
    const prefix = match ? match[1] : '- ';

    const insertIndex = findDescendantEndIndex(lines, lineIndex, baseDepth);

    lines.splice(insertIndex, 0, prefix + '新節點');
    editor.value = lines.join('\n');
    updateMarkmap(false);

    setTimeout(() => {
        const svgEl = document.querySelector('#markmap');
        const nodeEls = svgEl.querySelectorAll('.markmap-node');
        for (const el of nodeEls) {
            if (el.__data__ && el.__data__.lineIndex === insertIndex) {
                activeNodeEl = el;
                activeNodeData = el.__data__;
                showInlineEditor();
                break;
            }
        }
    }, 400);
}

function menuDeleteNode() {
    document.querySelector('#context-menu').classList.add('hidden');
    if (!activeNodeData) return;

    const editor = document.querySelector('#editor');
    const lines = editor.value.split('\n');
    const lineIndex = activeNodeData.lineIndex;
    const currentLine = lines[lineIndex];
    const baseDepth = getLineDepth(currentLine);

    const endIndex = findDescendantEndIndex(lines, lineIndex, baseDepth);
    lines.splice(lineIndex, endIndex - lineIndex);

    editor.value = lines.join('\n');
    updateMarkmap(false);
}

let timeout;

let lastSplitPercent = 30;  // 雙欄模式預設：編輯區 30%，心智圖 70%
let lastSplitPercentMobile = 50;
let activeViewMode = 'map'; // 預設開啟心智圖模式

function isMobileView() {
    return window.innerWidth < 768;
}

function toggleMobileMenu() {
    const panel = document.querySelector('#mobile-menu-panel');
    const backdrop = document.querySelector('#mobile-menu-backdrop');
    if (!panel || !backdrop) return;

    if (panel.classList.contains('hidden')) {
        panel.classList.remove('hidden');
        backdrop.classList.remove('hidden');
        setTimeout(() => {
            panel.classList.remove('translate-x-full');
            backdrop.classList.remove('opacity-0');
            backdrop.classList.add('opacity-100');
        }, 10);
    } else {
        panel.classList.add('translate-x-full');
        backdrop.classList.remove('opacity-100');
        backdrop.classList.add('opacity-0');
        setTimeout(() => {
            panel.classList.add('hidden');
            backdrop.classList.add('hidden');
        }, 300);
    }
}

function setupDragBar() {
    const dragBar = document.querySelector('#drag-bar');
    const editorCol = document.querySelector('#editor-container');
    const mapCol = document.querySelector('#map-container');
    const main = document.querySelector('main');

    if (!dragBar) return;

    let isDragging = false;

    function onDragStart(e) {
        isDragging = true;
        mapCol.style.pointerEvents = 'none';
        document.body.style.cursor = isMobileView() ? 'row-resize' : 'col-resize';
        document.body.style.userSelect = 'none';
    }

    function onDragMove(e) {
        if (!isDragging) return;
        if (e.cancelable) e.preventDefault();

        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;

        const mainRect = main.getBoundingClientRect();

        if (isMobileView()) {
            const offsetY = clientY - mainRect.top;
            const percentage = (offsetY / mainRect.height) * 100;
            if (percentage >= 15 && percentage <= 85) {
                lastSplitPercentMobile = percentage;
                editorCol.style.height = `${percentage}%`;
                editorCol.style.width = '100%';
                mapCol.style.height = `${100 - percentage}%`;
                mapCol.style.width = '100%';
            }
        } else {
            const offsetX = clientX - mainRect.left;
            const percentage = (offsetX / mainRect.width) * 100;
            if (percentage >= 20 && percentage <= 80) {
                lastSplitPercent = percentage;
                editorCol.style.width = `${percentage}%`;
                editorCol.style.height = '100%';
                mapCol.style.width = `${100 - percentage}%`;
                mapCol.style.height = '100%';
            }
        }
    }

    function onDragEnd() {
        if (isDragging) {
            isDragging = false;
            mapCol.style.pointerEvents = 'auto';
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            if (mm) mm.fit();
        }
    }

    // Mouse Events
    dragBar.addEventListener('mousedown', onDragStart);
    document.addEventListener('mousemove', onDragMove);
    document.addEventListener('mouseup', onDragEnd);

    // Touch Events (Mobile)
    dragBar.addEventListener('touchstart', onDragStart, { passive: true });
    document.addEventListener('touchmove', onDragMove, { passive: false });
    document.addEventListener('touchend', onDragEnd);
}

function switchView(mode) {
    activeViewMode = mode;
    const editorCol = document.querySelector('#editor-container');
    const mapCol = document.querySelector('#map-container');
    const dragBar = document.querySelector('#drag-bar');

    // Sync buttons for desktop
    const btns = {
        split: document.querySelector('#btn-view-split'),
        edit: document.querySelector('#btn-view-edit'),
        map: document.querySelector('#btn-view-map')
    };
    Object.values(btns).forEach(btn => {
        if (btn) btn.className = "px-3 py-1.5 rounded-md text-xs font-medium transition-all text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center space-x-1";
    });

    // Sync buttons for mobile
    const mobileBtns = {
        split: document.querySelector('#mobile-btn-view-split'),
        edit: document.querySelector('#mobile-btn-view-edit'),
        map: document.querySelector('#mobile-btn-view-map')
    };
    Object.values(mobileBtns).forEach(btn => {
        if (btn) btn.className = "py-1.5 rounded-md text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex flex-col items-center justify-center";
    });

    if (mode === 'split') {
        if (btns.split) btns.split.className = "px-3 py-1.5 rounded-md text-xs font-medium transition-all bg-indigo-600 text-white shadow-sm flex items-center space-x-1";
        if (mobileBtns.split) mobileBtns.split.className = "py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white shadow-sm flex flex-col items-center justify-center";

        editorCol.style.display = "flex";
        mapCol.style.display = "flex";
        if (dragBar) dragBar.style.display = "flex";

        if (isMobileView()) {
            editorCol.style.width = '100%';
            editorCol.style.height = `${lastSplitPercentMobile}%`;
            mapCol.style.width = '100%';
            mapCol.style.height = `${100 - lastSplitPercentMobile}%`;
        } else {
            editorCol.style.width = `${lastSplitPercent}%`;
            editorCol.style.height = '100%';
            mapCol.style.width = `${100 - lastSplitPercent}%`;
            mapCol.style.height = '100%';
        }
    } else if (mode === 'edit') {
        if (btns.edit) btns.edit.className = "px-3 py-1.5 rounded-md text-xs font-medium transition-all bg-indigo-600 text-white shadow-sm flex items-center space-x-1";
        if (mobileBtns.edit) mobileBtns.edit.className = "py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white shadow-sm flex flex-col items-center justify-center";

        editorCol.style.display = "flex";
        editorCol.style.width = "100%";
        editorCol.style.height = "100%";
        mapCol.style.display = "none";
        if (dragBar) dragBar.style.display = "none";
    } else if (mode === 'map') {
        if (btns.map) btns.map.className = "px-3 py-1.5 rounded-md text-xs font-medium transition-all bg-indigo-600 text-white shadow-sm flex items-center space-x-1";
        if (mobileBtns.map) mobileBtns.map.className = "py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white shadow-sm flex flex-col items-center justify-center";

        editorCol.style.display = "none";
        mapCol.style.display = "flex";
        mapCol.style.width = "100%";
        mapCol.style.height = "100%";
        if (dragBar) dragBar.style.display = "none";
    }
    setTimeout(() => { if (mm && mode !== 'edit') { mm.fit(); } }, 300);
}

window.addEventListener('resize', () => {
    if (activeViewMode === 'split') {
        const editorCol = document.querySelector('#editor-container');
        const mapCol = document.querySelector('#map-container');
        if (isMobileView()) {
            editorCol.style.width = '100%';
            editorCol.style.height = `${lastSplitPercentMobile}%`;
            mapCol.style.width = '100%';
            mapCol.style.height = `${100 - lastSplitPercentMobile}%`;
        } else {
            editorCol.style.width = `${lastSplitPercent}%`;
            editorCol.style.height = '100%';
            mapCol.style.width = `${100 - lastSplitPercent}%`;
            mapCol.style.height = '100%';
        }
    }
    if (mm && document.querySelector('#map-container').style.display !== 'none') { mm.fit(); }
});

function zoomIn() { mm.rescale(1.25); }
function zoomOut() { mm.rescale(0.8); }
function zoomFit() { mm.fit(); }

function getExportBaseName() {
    const editor = document.querySelector('#editor');
    const firstH1Match = editor ? editor.value.match(/^#\s+(.+)$/m) : null;
    const rawName = (
        mindmapMeta.headerTitle ||
        mindmapMeta.pageTitle ||
        (firstH1Match ? firstH1Match[1] : '') ||
        'mindmap'
    ).trim();
    return rawName.replace(/[\\/:*?"<>|]/g, '_') || 'mindmap';
}

function exportMarkdown() {
    const text = document.querySelector('#editor').value;
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${getExportBaseName()}.md`;
    a.click();
    URL.revokeObjectURL(url);
}

function exportSVG() {
    const svgEl = document.querySelector('#markmap');
    const clone = svgEl.cloneNode(true);
    const g = svgEl.querySelector('g');
    const bbox = g.getBBox();
    clone.setAttribute('viewBox', `${bbox.x - 50} ${bbox.y - 50} ${bbox.width + 100} ${bbox.height + 100}`);
    clone.setAttribute('width', bbox.width + 100);
    clone.setAttribute('height', bbox.height + 100);
    clone.style.backgroundColor = document.documentElement.classList.contains('dark') ? '#0f172a' : '#f8fafc';
    const serializer = new XMLSerializer();
    let source = serializer.serializeToString(clone);
    if (!source.match(/^<\?xml/)) {
        source = '<?xml version="1.0" standalone="no"?>\r\n' + source;
    }
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${getExportBaseName()}_心智圖.svg`;
    a.click();
    URL.revokeObjectURL(url);
}

function formatEditorHeadings() {
    const editor = document.querySelector('#editor');
    if (!editor) return;
    const lines = editor.value.split('\n');
    const formatted = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.trim().startsWith('#') && i > 0 && lines[i - 1].trim() !== '') {
            formatted.push('');
        }
        formatted.push(line);
    }
    editor.value = formatted.join('\n');
}

function toggleInfoTooltip() {
    const tooltip = document.querySelector('#info-tooltip');
    if (tooltip) {
        tooltip.classList.toggle('hidden');
    }
}

// 點擊空白處自動收合提示
document.addEventListener('click', (e) => {
    const container = document.querySelector('#btn-info-toggle')?.parentElement;
    const tooltip = document.querySelector('#info-tooltip');
    if (container && tooltip && !container.contains(e.target) && !tooltip.classList.contains('hidden')) {
        tooltip.classList.add('hidden');
    }
});

// ============================================================
// 歷程控制 (Undo / Redo)
// ============================================================

function pushState() {
    if (!mm || !mm.state.data || isApplyingHistory) return;
    const text = document.querySelector('#editor').value;
    const folds = saveFoldState(mm.state.data);
    const newState = { text, folds: JSON.parse(JSON.stringify(folds)) };
    if (historyIndex >= 0 && statesAreEqual(historyStack[historyIndex], newState)) return;
    historyStack = historyStack.slice(0, historyIndex + 1);
    historyStack.push(newState);
    historyIndex = historyStack.length - 1;
    updateUndoRedoButtons();
}

function statesAreEqual(s1, s2) {
    if (!s1 || !s2) return false;
    if (s1.text !== s2.text) return false;
    const keys1 = Object.keys(s1.folds);
    const keys2 = Object.keys(s2.folds);
    if (keys1.length !== keys2.length) return false;
    for (const k of keys1) { if (s1.folds[k] !== s2.folds[k]) return false; }
    return true;
}

function undo() {
    if (historyIndex > 0) {
        historyIndex--;
        restoreHistoryState(historyStack[historyIndex]);
    }
}

function redo() {
    if (historyIndex < historyStack.length - 1) {
        historyIndex++;
        restoreHistoryState(historyStack[historyIndex]);
    }
}

function restoreHistoryState(state) {
    if (!state) return;
    isApplyingHistory = true;
    const editor = document.querySelector('#editor');
    if (editor.value !== state.text) {
        editor.value = state.text;
        updateMarkmapWithFolds(state.folds);
        scheduleAutoSave();
    } else {
        restoreFoldState(mm.state.data, state.folds);
        mm.renderData();
        updateUndoRedoButtons();
        isApplyingHistory = false;
    }
}

function updateMarkmapWithFolds(folds) {
    if (!mm) return;
    const markdown = document.querySelector('#editor').value;
    let root;
    if (transformer) {
        const result = transformer.transform(markdown);
        root = result.root;
    } else {
        root = buildMarkmapData(parseMarkdown(markdown));
    }
    alignNodesWithLines(root, markdown);
    lastActiveNode = null;
    mm.setData(root);
    restoreFoldState(mm.state.data, folds);
    mm.renderData();
    updateUndoRedoButtons();
    isApplyingHistory = false;
}

function updateUndoRedoButtons() {
    const btnUndo = document.getElementById('btn-undo');
    const btnRedo = document.getElementById('btn-redo');
    const mobUndo = document.getElementById('mobile-btn-undo');
    const mobRedo = document.getElementById('mobile-btn-redo');
    const canUndo = historyIndex > 0;
    const canRedo = historyIndex < historyStack.length - 1;
    if (btnUndo) btnUndo.disabled = !canUndo;
    if (btnRedo) btnRedo.disabled = !canRedo;
    if (mobUndo) { mobUndo.disabled = !canUndo; mobUndo.style.opacity = canUndo ? '1' : '0.4'; }
    if (mobRedo) { mobRedo.disabled = !canRedo; mobRedo.style.opacity = canRedo ? '1' : '0.4'; }
}

function checkAndPushFoldChange() {
    if (!mm || !mm.state.data || isApplyingHistory) return;
    const currentFolds = saveFoldState(mm.state.data);
    const lastFolds = historyIndex >= 0 ? historyStack[historyIndex].folds : {};
    if (JSON.stringify(currentFolds) !== JSON.stringify(lastFolds)) pushState();
}

function findParentNode(root, target) {
    if (!root || !root.children) return null;
    if (root.children.includes(target)) return root;
    for (const child of root.children) {
        const p = findParentNode(child, target);
        if (p) return p;
    }
    return null;
}

function autoCollapseSiblings(targetNode) {
    if (!mm || !mm.state.data || !targetNode) return;
    const parent = findParentNode(mm.state.data, targetNode);
    if (!parent || !parent.children) return;
    parent.children.forEach(sibling => {
        if (sibling !== targetNode && sibling.children && sibling.children.length > 0) {
            if (!sibling.payload) sibling.payload = {};
            sibling.payload.fold = 1;
        }
    });
}

// ============================================================
// 搜尋功能
// ============================================================

function focusEditorOnNode(node) {
    if (!node || node.lineIndex === undefined) return;
    const editor = document.querySelector('#editor');
    if (!editor) return;
    const lines = editor.value.split('\n');
    let charIndex = 0;
    for (let i = 0; i < node.lineIndex; i++) {
        charIndex += lines[i].length + 1;
    }
    editor.focus();
    editor.setSelectionRange(charIndex, charIndex + lines[node.lineIndex].length);
    const lineHeight = 24;
    editor.scrollTop = node.lineIndex * lineHeight - editor.clientHeight / 2;
}

function performSearch(keyword, direction = 1) {
    if (!mm || !mm.state.data) return;
    keyword = keyword.trim().toLowerCase();
    const desktopInput = document.getElementById('desktop-search-input');
    const mobileInput = document.getElementById('mobile-search-input');
    if (desktopInput && desktopInput.value !== keyword) desktopInput.value = keyword;
    if (mobileInput && mobileInput.value !== keyword) mobileInput.value = keyword;
    if (!keyword) {
        searchResults = [];
        searchResultIndex = -1;
        currentSearchKeyword = "";
        updateSearchUIStatus("");
        return;
    }
    if (keyword !== currentSearchKeyword) {
        currentSearchKeyword = keyword;
        searchResults = [];
        function walk(node) {
            if (!node) return;
            if (node.content) {
                const decoded = decodeHTMLEntities(node.content).toLowerCase();
                if (decoded.includes(keyword)) searchResults.push(node);
            }
            if (node.children) node.children.forEach(walk);
        }
        walk(mm.state.data);
        searchResults.sort((a, b) => {
            const lineA = a.lineIndex !== undefined ? a.lineIndex : 0;
            const lineB = b.lineIndex !== undefined ? b.lineIndex : 0;
            return lineA - lineB;
        });
        searchResultIndex = searchResults.length > 0 ? 0 : -1;
    } else {
        if (searchResults.length > 0) {
            searchResultIndex = (searchResultIndex + direction + searchResults.length) % searchResults.length;
        }
    }
    if (searchResults.length > 0) {
        const targetNode = searchResults[searchResultIndex];
        updateSearchUIStatus(`${searchResultIndex + 1} / ${searchResults.length}`, true);
        const wasFolded = unfoldAncestors(targetNode);
        if (wasFolded) {
            mm.renderData().then(() => { mm.setHighlight(targetNode); mm.centerNode(targetNode); });
        } else {
            mm.setHighlight(targetNode);
            mm.centerNode(targetNode);
        }
        focusEditorOnNode(targetNode);
    } else {
        updateSearchUIStatus("找不到結果", false);
    }
}

function updateSearchUIStatus(text, hasResults = false) {
    const desktopStatus = document.getElementById('desktop-search-status');
    const mobileStatus = document.getElementById('mobile-search-status');
    if (desktopStatus) {
        desktopStatus.innerText = text;
        if (text) {
            desktopStatus.classList.remove('hidden');
            desktopStatus.className = `absolute right-10 inset-y-0 flex items-center text-[10px] pointer-events-none select-none font-semibold bg-white dark:bg-slate-800 px-1 ${
                hasResults ? 'text-indigo-600 dark:text-indigo-400' : 'text-rose-500'
            }`;
        } else {
            desktopStatus.classList.add('hidden');
        }
    }
    if (mobileStatus) {
        mobileStatus.innerText = text;
        if (text) {
            mobileStatus.classList.remove('hidden');
            mobileStatus.className = `text-[11px] mt-1 font-semibold ${hasResults ? 'text-indigo-600 dark:text-indigo-400' : 'text-rose-500'}`;
        } else {
            mobileStatus.classList.add('hidden');
        }
    }
}

function navigateSearch(direction) {
    const keyword = document.getElementById('desktop-search-input')?.value || document.getElementById('mobile-search-input')?.value || "";
    performSearch(keyword, direction);
}

function handleSearchKeydown(event) {
    if (event.key === 'Enter') performSearch(event.target.value, 1);
}

function handleSearchInput(event) {
    clearTimeout(searchDebounceTimeout);
    const keyword = event.target.value;
    searchDebounceTimeout = setTimeout(() => {
        currentSearchKeyword = "";
        performSearch(keyword, 0);
    }, 300);
}

// ============================================================
// 本機 JSON 持久化與頁首 / <title> 編輯
// ============================================================

const DEFAULT_MINDMAP_DATA = {
    pageTitle: '未命名心智圖',
    headerTitle: '未命名心智圖',
    headerBadge: '分類標籤',
    headerSubtitle: '可即時編輯、縮放與匯出的動態心智圖系統',
    markdown: '# 未命名心智圖'
};

let mindmapMeta = {
    pageTitle: DEFAULT_MINDMAP_DATA.pageTitle,
    headerTitle: DEFAULT_MINDMAP_DATA.headerTitle,
    headerBadge: DEFAULT_MINDMAP_DATA.headerBadge,
    headerSubtitle: DEFAULT_MINDMAP_DATA.headerSubtitle
};

let autoSaveTimer = null;
let saveStatusClearTimer = null;

function setSaveStatus(message, tone = 'neutral', autoClearMs = 0) {
    clearTimeout(saveStatusClearTimer);
    const toneClassMap = {
        neutral: 'text-slate-400 dark:text-slate-400',
        saving: 'text-amber-500 dark:text-amber-400',
        success: 'text-emerald-600 dark:text-emerald-400',
        error: 'text-rose-500 dark:text-rose-400'
    };
    const toneClass = toneClassMap[tone] || toneClassMap.neutral;

    const desktopEl = document.getElementById('save-status');
    const mobileEl = document.getElementById('mobile-save-status');
    if (desktopEl) {
        desktopEl.textContent = message;
        desktopEl.className = `text-[11px] whitespace-nowrap select-none ${toneClass}`;
    }
    if (mobileEl) {
        mobileEl.textContent = message;
        mobileEl.className = `text-[11px] px-1 min-h-[16px] ${toneClass}`;
    }
    if (autoClearMs > 0 && message) {
        saveStatusClearTimer = setTimeout(() => {
            if (desktopEl && desktopEl.textContent === message) desktopEl.textContent = '';
            if (mobileEl && mobileEl.textContent === message) mobileEl.textContent = '';
        }, autoClearMs);
    }
}

function applyMetaToUI() {
    document.title = mindmapMeta.pageTitle || DEFAULT_MINDMAP_DATA.pageTitle;

    const titleEl = document.getElementById('header-title');
    if (titleEl) {
        titleEl.textContent = mindmapMeta.headerTitle || DEFAULT_MINDMAP_DATA.headerTitle;
    }

    const badgeEl = document.getElementById('header-badge');
    if (badgeEl) {
        if (mindmapMeta.headerBadge) {
            badgeEl.textContent = mindmapMeta.headerBadge;
            badgeEl.classList.remove('hidden');
        } else {
            badgeEl.textContent = '';
            badgeEl.classList.add('hidden');
        }
    }

    const subtitleEl = document.getElementById('header-subtitle');
    if (subtitleEl) {
        if (mindmapMeta.headerSubtitle) {
            subtitleEl.textContent = mindmapMeta.headerSubtitle;
            subtitleEl.classList.remove('hidden');
        } else {
            subtitleEl.textContent = '';
            subtitleEl.classList.add('hidden');
        }
    }
}

async function loadMindmapData() {
    let loaded = null;
    const urls = [`/__load-mindmap-data?t=${Date.now()}`, `./data/mindmap.json?t=${Date.now()}`];

    for (const url of urls) {
        try {
            const res = await fetch(url, { cache: 'no-store' });
            if (res.ok) {
                loaded = await res.json();
                break;
            }
        } catch {
            // Try next fallback URL
        }
    }

    const data = {
        ...DEFAULT_MINDMAP_DATA,
        ...(loaded && typeof loaded === 'object' ? loaded : {})
    };

    mindmapMeta = {
        pageTitle: typeof data.pageTitle === 'string' ? data.pageTitle : DEFAULT_MINDMAP_DATA.pageTitle,
        headerTitle: typeof data.headerTitle === 'string' ? data.headerTitle : DEFAULT_MINDMAP_DATA.headerTitle,
        headerBadge: typeof data.headerBadge === 'string' ? data.headerBadge : '',
        headerSubtitle: typeof data.headerSubtitle === 'string' ? data.headerSubtitle : ''
    };

    applyMetaToUI();

    const editor = document.querySelector('#editor');
    if (editor) {
        editor.value = typeof data.markdown === 'string' ? data.markdown : DEFAULT_MINDMAP_DATA.markdown;
    }
}

function scheduleAutoSave() {
    setSaveStatus('未儲存…', 'saving');
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => {
        saveMindmapToFile();
    }, 800);
}

async function saveMindmapToFile(options = {}) {
    const { skipObsidianSync = false } = options;
    clearTimeout(autoSaveTimer);
    const editor = document.querySelector('#editor');
    const payload = {
        pageTitle: mindmapMeta.pageTitle,
        headerTitle: mindmapMeta.headerTitle,
        headerBadge: mindmapMeta.headerBadge,
        headerSubtitle: mindmapMeta.headerSubtitle,
        markdown: editor ? editor.value : ''
    };

    setSaveStatus('儲存中…', 'saving');

    try {
        const headers = { 'Content-Type': 'application/json' };
        if (skipObsidianSync) {
            headers['X-Skip-Obsidian-Sync'] = '1';
        }
        const res = await fetch('/__save-mindmap-data', {
            method: 'POST',
            headers,
            body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const result = await res.json().catch(() => ({}));
        if (result.skippedObsidianSync) {
            setSaveStatus('🔄 已重設（Ob 檔案保留）', 'success', 3500);
        } else if (result.mdError) {
            setSaveStatus('⚠️ JSON 已存，.md 同步失敗', 'error', 4000);
        } else if (result.mdPath) {
            setSaveStatus('✅ 已儲存 (含 .md)', 'success', 3000);
        } else {
            setSaveStatus('✅ 已儲存', 'success', 3000);
        }
    } catch {
        setSaveStatus('⚠️ 僅限本機 npm run dev 模式寫檔', 'error', 4000);
    }
}

async function resetMindmapToDefault() {
    const confirmed = window.confirm(
        '確定要清除目前所有編輯內容，並將線上心智圖還原為預設乾淨版本嗎？\n（已儲存到 Obsidian 的 .md 檔案不會被刪除或修改）'
    );
    if (!confirmed) return;

    clearTimeout(autoSaveTimer);
    clearTimeout(timeout);

    mindmapMeta = {
        pageTitle: DEFAULT_MINDMAP_DATA.pageTitle,
        headerTitle: DEFAULT_MINDMAP_DATA.headerTitle,
        headerBadge: DEFAULT_MINDMAP_DATA.headerBadge,
        headerSubtitle: DEFAULT_MINDMAP_DATA.headerSubtitle
    };
    applyMetaToUI();

    const editor = document.querySelector('#editor');
    if (editor) {
        editor.value = DEFAULT_MINDMAP_DATA.markdown;
    }

    historyStack = [];
    historyIndex = -1;
    updateUndoRedoButtons();

    updateMarkmap(true);
    setTimeout(pushState, 300);

    await saveMindmapToFile({ skipObsidianSync: true });
}

function startHeaderInlineEdit(field) {
    const idMap = {
        headerTitle: 'header-title',
        headerBadge: 'header-badge',
        headerSubtitle: 'header-subtitle'
    };
    const targetEl = document.getElementById(idMap[field]);
    if (!targetEl || targetEl.dataset.editing === 'true') return;

    targetEl.dataset.editing = 'true';
    const originalValue = mindmapMeta[field] || '';

    const input = document.createElement('input');
    input.type = 'text';
    input.value = originalValue;
    input.className = field === 'headerTitle'
        ? 'bg-slate-100 dark:bg-slate-900 border border-indigo-500 rounded px-2 py-0.5 text-sm md:text-base font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 min-w-[160px]'
        : 'bg-slate-100 dark:bg-slate-900 border border-indigo-500 rounded px-2 py-0.5 text-xs font-normal text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 min-w-[120px]';

    targetEl.classList.add('hidden');
    targetEl.insertAdjacentElement('afterend', input);
    input.focus();
    input.select();

    let finished = false;
    const finish = (commit) => {
        if (finished) return;
        finished = true;
        const nextVal = input.value.trim();
        input.remove();
        delete targetEl.dataset.editing;

        if (commit) {
            if (field === 'headerTitle') {
                mindmapMeta.headerTitle = nextVal || DEFAULT_MINDMAP_DATA.headerTitle;
            } else {
                mindmapMeta[field] = nextVal;
            }
            applyMetaToUI();
            if (mindmapMeta[field] !== originalValue) {
                saveMindmapToFile();
            }
        } else {
            applyMetaToUI();
        }
    };

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            finish(true);
        } else if (e.key === 'Escape') {
            e.preventDefault();
            finish(false);
        }
    });
    input.addEventListener('blur', () => finish(true));
}

function openMetaModal() {
    const modal = document.getElementById('meta-modal');
    if (!modal) return;
    document.getElementById('meta-input-page-title').value = mindmapMeta.pageTitle || '';
    document.getElementById('meta-input-header-title').value = mindmapMeta.headerTitle || '';
    document.getElementById('meta-input-header-badge').value = mindmapMeta.headerBadge || '';
    document.getElementById('meta-input-header-subtitle').value = mindmapMeta.headerSubtitle || '';
    modal.classList.remove('hidden');
    document.getElementById('meta-input-page-title').focus();
    document.getElementById('meta-input-page-title').select();
}

function closeMetaModal() {
    const modal = document.getElementById('meta-modal');
    if (modal) modal.classList.add('hidden');
}

function submitMetaModal(event) {
    event.preventDefault();
    mindmapMeta.pageTitle = document.getElementById('meta-input-page-title').value.trim() || DEFAULT_MINDMAP_DATA.pageTitle;
    mindmapMeta.headerTitle = document.getElementById('meta-input-header-title').value.trim() || DEFAULT_MINDMAP_DATA.headerTitle;
    mindmapMeta.headerBadge = document.getElementById('meta-input-header-badge').value.trim();
    mindmapMeta.headerSubtitle = document.getElementById('meta-input-header-subtitle').value.trim();
    applyMetaToUI();
    closeMetaModal();
    saveMindmapToFile();
}

// ============================================================

window.onload = async () => {
    await loadMindmapData();
    formatEditorHeadings();
    initMarkmap();
    setupDragBar();
    switchView(activeViewMode); // 套用預設視圖（心智圖模式）
    // Ctrl+S / Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z / Esc 鍵盤快捷鍵
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            saveMindmapToFile();
            return;
        }
        if (e.key === 'Escape') {
            closeMetaModal();
            return;
        }
        const tag = (e.target.tagName || '').toLowerCase();
        if (tag === 'input') return; // 搜尋列或行內輸入框內不攔截
        if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'z') {
            e.preventDefault();
            undo();
        } else if (e.ctrlKey && (
            (e.shiftKey && e.key.toLowerCase() === 'z') ||
            e.key.toLowerCase() === 'y'
        )) {
            e.preventDefault();
            redo();
        }
    });
    setTimeout(pushState, 600); // 初始狀態記錄在 historyStack[0]，作為基線
};
