// Чистая модель рабочего пространства: не более двух вертикальных окон.
// Каждая вкладка принадлежит ровно одному окну и несёт глобально уникальный uid.
// Операции не меняют входное состояние и возвращают новое.

export const MAX_PANES = 2;

export type Tab = {
    uid: number;
    pane: number;
    kind: string;
    id: string;
    version: string | number;
    run: string;
    path: string;
    pinned: boolean;
};

export type Pane = {
    id: number;
    tabs: Tab[];
    active: number | null;
};

export type PaneState = {
    panes: Pane[];
    activePane: number;
    recent: number[];
    nextUid: number;
    nextPane: number;
};

export type RouteTarget = {
    kind: string;
    path: string;
    id?: string;
    version?: string | number;
    run?: string;
};

function clonePane(pane: Pane): Pane {
    return { id: pane.id, active: pane.active, tabs: pane.tabs.map(tab => ({ ...tab })) };
}

export function cloneState(state: PaneState): PaneState {
    return {
        panes: state.panes.map(clonePane),
        activePane: state.activePane,
        recent: [...state.recent],
        nextUid: state.nextUid,
        nextPane: state.nextPane,
    };
}

function touchRecent(recent: number[], uid: number) {
    return [uid, ...recent.filter(value => value !== uid)];
}

function fallbackActive(pane: Pane, recent: number[], exclude?: number): number | null {
    for (const uid of recent) {
        if (uid !== exclude && pane.tabs.some(tab => tab.uid === uid)) return uid;
    }
    for (let index = pane.tabs.length - 1; index >= 0; index--) {
        const uid = pane.tabs[index].uid;
        if (uid !== exclude) return uid;
    }
    return null;
}

export function createInitialState(): PaneState {
    return {
        panes: [{
            id: 1,
            active: 0,
            tabs: [{ uid: 0, pane: 1, kind: 'home', id: '', version: 0, run: '', path: '/', pinned: true }],
        }],
        activePane: 1,
        recent: [0],
        nextUid: 1,
        nextPane: 2,
    };
}

export function allTabs(state: PaneState): Tab[] {
    return state.panes.flatMap(pane => pane.tabs);
}

export function paneById(state: PaneState, paneId: number): Pane | undefined {
    return state.panes.find(pane => pane.id === paneId);
}

export function tabById(state: PaneState, uid: number): { pane: Pane; tab: Tab } | undefined {
    for (const pane of state.panes) {
        const tab = pane.tabs.find(item => item.uid === uid);
        if (tab) return { pane, tab };
    }
    return undefined;
}

export function findTabByPath(state: PaneState, path: string): { pane: Pane; tab: Tab } | undefined {
    for (const pane of state.panes) {
        const tab = pane.tabs.find(item => item.path === path);
        if (tab) return { pane, tab };
    }
    return undefined;
}

export function currentPane(state: PaneState): Pane {
    return paneById(state, state.activePane) ?? state.panes[0];
}

export function currentTab(state: PaneState): Tab | undefined {
    const pane = currentPane(state);
    return pane.tabs.find(tab => tab.uid === pane.active);
}

export function hasSplit(state: PaneState) {
    return state.panes.length > 1;
}

export function otherPane(state: PaneState, paneId = state.activePane): Pane | undefined {
    return state.panes.find(pane => pane.id !== paneId);
}

export function activatePane(state: PaneState, paneId: number): PaneState {
    const next = cloneState(state);
    if (!paneById(next, paneId)) return next;
    next.activePane = paneId;
    return next;
}

export function activateTab(state: PaneState, paneId: number, uid: number): PaneState {
    const next = cloneState(state);
    const pane = paneById(next, paneId);
    if (!pane || !pane.tabs.some(tab => tab.uid === uid)) return next;
    pane.active = uid;
    next.activePane = paneId;
    next.recent = touchRecent(next.recent, uid);
    return next;
}

// Если путь уже открыт в любом окне, активируем это окно и вкладку.
// Иначе открываем новую вкладку в активном окне.
export function resolveRoute(state: PaneState, target: RouteTarget): PaneState {
    const next = cloneState(state);
    const existing = findTabByPath(next, target.path);
    if (existing) {
        existing.pane.active = existing.tab.uid;
        next.activePane = existing.pane.id;
        next.recent = touchRecent(next.recent, existing.tab.uid);
        return next;
    }
    const pane = currentPane(next);
    const tab: Tab = {
        uid: next.nextUid++,
        pane: pane.id,
        kind: target.kind,
        id: target.id ?? '',
        version: target.version ?? 0,
        run: target.run ?? '',
        path: target.path,
        pinned: false,
    };
    pane.tabs.push(tab);
    pane.active = tab.uid;
    next.activePane = pane.id;
    next.recent = touchRecent(next.recent, tab.uid);
    return next;
}

// Текущая вкладка остаётся слева, другая недавняя переносится вправо.
// Если переносить нечего, правое окно остаётся пустым.
export function splitPane(state: PaneState): PaneState {
    const next = cloneState(state);
    if (next.panes.length >= MAX_PANES) return next;
    const left = currentPane(next);
    const right: Pane = { id: next.nextPane++, tabs: [], active: null };

    const currentUid = left.active != null && left.tabs.some(tab => tab.uid === left.active) ? left.active : null;
    if (currentUid == null) left.active = fallbackActive(left, next.recent);

    let candidate: Tab | undefined;
    for (const uid of next.recent) {
        if (uid === left.active) continue;
        candidate = left.tabs.find(tab => tab.uid === uid);
        if (candidate) break;
    }
    if (!candidate) candidate = [...left.tabs].reverse().find(tab => tab.uid !== left.active);

    if (candidate) {
        left.tabs = left.tabs.filter(tab => tab.uid !== candidate!.uid);
        candidate.pane = right.id;
        right.tabs.push(candidate);
        right.active = candidate.uid;
        if (left.active === candidate.uid) left.active = fallbackActive(left, next.recent, candidate.uid);
    }
    next.panes.push(right);
    // Активное окно остаётся левым: оно содержит текущую вкладку.
    next.activePane = left.id;
    return next;
}

function removeTab(next: PaneState, source: Pane, uid: number): Tab {
    const index = source.tabs.findIndex(tab => tab.uid === uid);
    const [tab] = source.tabs.splice(index, 1);
    if (source.active === uid) source.active = fallbackActive(source, next.recent, uid);
    return tab;
}

export function moveTab(state: PaneState, uid: number, targetPaneId: number, index?: number): PaneState {
    const next = cloneState(state);
    const source = next.panes.find(pane => pane.tabs.some(tab => tab.uid === uid));
    const target = paneById(next, targetPaneId);
    if (!source || !target || source.id === target.id) return next;
    const tab = removeTab(next, source, uid);
    tab.pane = target.id;
    const at = index === undefined
        ? target.tabs.length
        : Math.max(0, Math.min(target.tabs.length, index));
    target.tabs.splice(at, 0, tab);
    target.active = tab.uid;
    next.activePane = target.id;
    next.recent = touchRecent(next.recent, uid);
    return next;
}

export function moveActiveToOtherPane(state: PaneState): PaneState {
    const pane = currentPane(state);
    const target = otherPane(state, pane.id);
    if (!target || pane.active == null) return cloneState(state);
    return moveTab(state, pane.active, target.id);
}

export function moveTabToOtherPane(state: PaneState, uid: number): PaneState {
    const located = tabById(state, uid);
    if (!located) return cloneState(state);
    const target = otherPane(state, located.pane.id);
    if (!target) return cloneState(state);
    return moveTab(state, uid, target.id);
}

export function reorderTab(state: PaneState, paneId: number, uid: number, index: number): PaneState {
    const next = cloneState(state);
    const pane = paneById(next, paneId);
    if (!pane) return next;
    const from = pane.tabs.findIndex(tab => tab.uid === uid);
    if (from < 0) return next;
    const [tab] = pane.tabs.splice(from, 1);
    const to = Math.max(0, Math.min(pane.tabs.length, index));
    pane.tabs.splice(to, 0, tab);
    return next;
}

export function closeTab(state: PaneState, uid: number, force = false): PaneState {
    const next = cloneState(state);
    const pane = next.panes.find(item => item.tabs.some(tab => tab.uid === uid));
    if (!pane) return next;
    const tab = pane.tabs.find(item => item.uid === uid)!;
    if (tab.pinned && !force) return next;
    removeTab(next, pane, uid);
    next.recent = next.recent.filter(value => value !== uid);
    if (pane.active != null && !pane.tabs.some(item => item.uid === pane.active)) {
        pane.active = fallbackActive(pane, next.recent);
    }
    if (next.panes.length > 1 && pane.tabs.length === 0 && next.activePane === pane.id) {
        const other = next.panes.find(item => item.id !== pane.id);
        if (other) next.activePane = other.id;
    }
    return next;
}

export function pinTab(state: PaneState, uid: number, pinned?: boolean): PaneState {
    const next = cloneState(state);
    const located = tabById(next, uid);
    if (located) located.tab.pinned = pinned === undefined ? !located.tab.pinned : pinned;
    return next;
}

export function cycleTab(state: PaneState, by: number): PaneState {
    const next = cloneState(state);
    const pane = currentPane(next);
    if (!pane.tabs.length) return next;
    const current = pane.tabs.findIndex(tab => tab.uid === pane.active);
    const index = current < 0 ? 0 : (current + by + pane.tabs.length) % pane.tabs.length;
    return activateTab(next, pane.id, pane.tabs[index].uid);
}

// Закрытие окна переносит все его вкладки в оставшееся окно.
export function closePane(state: PaneState, paneId: number): PaneState {
    const next = cloneState(state);
    if (next.panes.length < MAX_PANES) return next;
    const closing = paneById(next, paneId);
    if (!closing) return next;
    const remaining = next.panes.find(pane => pane.id !== closing.id);
    if (!remaining) return next;

    const wasActive = next.activePane === closing.id;
    const movedActive = closing.active != null && closing.tabs.some(tab => tab.uid === closing.active)
        ? closing.active : null;
    for (const tab of closing.tabs) {
        tab.pane = remaining.id;
        remaining.tabs.push(tab);
    }
    next.panes = next.panes.filter(pane => pane.id !== closing.id);
    next.activePane = remaining.id;
    if (wasActive && movedActive != null) remaining.active = movedActive;
    if (remaining.active == null || !remaining.tabs.some(tab => tab.uid === remaining.active)) {
        remaining.active = movedActive ?? fallbackActive(remaining, next.recent);
    }
    return next;
}

// Объединение окон без потери вкладок, например на узком экране или при сбросе.
export function mergePanes(state: PaneState): PaneState {
    const next = cloneState(state);
    if (next.panes.length <= 1) return next;
    const active = currentPane(next);
    const activeUid = active.active;
    const first = next.panes[0];
    for (const pane of next.panes.slice(1)) {
        for (const tab of pane.tabs) {
            tab.pane = first.id;
            first.tabs.push(tab);
        }
    }
    if (active.id !== first.id && activeUid != null && first.tabs.some(tab => tab.uid === activeUid)) {
        first.active = activeUid;
    }
    if (first.active == null || !first.tabs.some(tab => tab.uid === first.active)) {
        first.active = activeUid ?? fallbackActive(first, next.recent);
    }
    next.panes = [first];
    next.activePane = first.id;
    return next;
}

export function setTabSaved(state: PaneState, uid: number, id: string, path: string): PaneState {
    const next = cloneState(state);
    const located = tabById(next, uid);
    if (!located || located.tab.kind !== 'form') return next;
    located.tab.kind = 'editor';
    located.tab.id = id;
    located.tab.path = path;
    return next;
}
