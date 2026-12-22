import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    activatePane, activateTab, allTabs, closePane, closeTab, createInitialState, currentTab, cycleTab,
    mergePanes, moveActiveToOtherPane, moveTab, pinTab, reorderTab, resolveRoute, setTabSaved, splitPane, tabById,
} from '../src/app/workspace/panes.ts';

const route = (path, kind = 'editor', extra = {}) => ({ kind, path, id: extra.id ?? path.split('/').at(-1), ...extra });

function invariant(state) {
    const seen = new Set();
    for (const pane of state.panes) {
        for (const tab of pane.tabs) {
            assert.equal(tab.pane, pane.id);
            assert.ok(!seen.has(tab.uid), 'uid must be unique');
            seen.add(tab.uid);
        }
        if (pane.active !== null) assert.ok(pane.tabs.some(tab => tab.uid === pane.active));
    }
    assert.ok(state.panes.some(pane => pane.id === state.activePane));
    assert.ok(state.panes.length <= 2);
}

function open(state, path, kind) {
    const next = resolveRoute(state, route(path, kind));
    invariant(next);
    return next;
}

test('Initial workspace has one pane and route resolution opens in active pane', () => {
    const initial = createInitialState();
    invariant(initial);
    assert.equal(initial.panes.length, 1);
    assert.equal(currentTab(initial).kind, 'home');

    const first = open(initial, '/research/a');
    assert.equal(first.panes.length, 1);
    assert.equal(first.panes[0].tabs.length, 2);
    assert.equal(currentTab(first).path, '/research/a');

    // Повторный переход по открытому пути не создаёт вторую вкладку.
    const again = open(first, '/research/a');
    assert.equal(again.panes[0].tabs.length, 2);
    assert.equal(currentTab(again).uid, currentTab(first).uid);
    invariant(again);
});

test('Split keeps current tab on the left and moves another recent tab to the right', () => {
    let state = open(createInitialState(), '/research/a');
    state = open(state, '/research/b');
    state = open(state, '/research/c');
    const leftActive = currentTab(state).uid;

    const split = splitPane(state);
    invariant(split);
    assert.equal(split.panes.length, 2);
    const [left, right] = split.panes;
    assert.equal(left.active, leftActive);
    assert.equal(left.tabs.some(tab => tab.path === '/research/c'), true);
    assert.equal(right.tabs.length, 1);
    assert.equal(right.tabs[0].path, '/research/b');
    assert.equal(right.active, right.tabs[0].uid);
    assert.equal(right.tabs[0].pane, right.id);
    assert.equal(split.activePane, left.id);
    assert.equal(allTabs(split).length, allTabs(state).length);

    // Повторное разделение не создаёт третье окно.
    assert.equal(splitPane(split).panes.length, 2);
});

test('Split without a second tab creates an empty right pane with no active tab', () => {
    const split = splitPane(createInitialState());
    invariant(split);
    assert.equal(split.panes.length, 2);
    assert.equal(split.panes[0].tabs.length, 1);
    assert.deepEqual(split.panes[1].tabs, []);
    assert.equal(split.panes[1].active, null);
    assert.equal(split.activePane, split.panes[0].id);
});

test('Moved tab belongs to exactly one pane and activates the target pane', () => {
    let state = open(createInitialState(), '/research/a');
    state = open(state, '/research/b');
    state = splitPane(state);
    const [left, right] = state.panes;
    const moving = left.tabs.find(tab => tab.kind === 'home');
    const rightBefore = right.tabs.map(tab => tab.uid);

    const moved = moveTab(state, moving.uid, right.id, 0);
    invariant(moved);
    const located = tabById(moved, moving.uid);
    assert.equal(located.pane.id, right.id);
    assert.equal(located.tab.pane, right.id);
    assert.equal(moved.panes[0].tabs.some(tab => tab.uid === moving.uid), false);
    assert.deepEqual(moved.panes[1].tabs.map(tab => tab.uid), [moving.uid, ...rightBefore]);
    assert.equal(moved.panes[1].active, moving.uid);
    assert.equal(moved.activePane, right.id);

    // Активная вкладка исходного окна выбирается из оставшихся.
    assert.notEqual(moved.panes[0].active, null);
    assert.ok(moved.panes[0].tabs.some(tab => tab.uid === moved.panes[0].active));

    const active = currentTab(moved);
    const other = moveActiveToOtherPane(moved);
    invariant(other);
    assert.notEqual(tabById(other, active.uid).pane.id, located.pane.id);
    assert.equal(other.activePane, tabById(other, active.uid).pane.id);
});

test('Closing tabs keeps pane boundaries and checks active tab fallback', () => {
    let state = open(createInitialState(), '/research/a');
    state = open(state, '/research/b');
    state = splitPane(state);
    const right = state.panes[1];
    const closedUid = right.active;

    const closed = closeTab(state, closedUid);
    invariant(closed);
    assert.equal(closed.panes.length, 2);
    assert.deepEqual(closed.panes[1].tabs, []);
    assert.equal(closed.panes[1].active, null);
    // Активное окно опустело, поэтому фокус возвращается в окно с вкладками.
    assert.equal(closed.activePane, closed.panes[0].id);

    const recreated = open(createInitialState(), '/research/a');
    const pinnedState = open(recreated, '/research/b');
    const splitAgain = splitPane(pinnedState);
    const pinnedUid = splitAgain.panes[1].active;
    const pinned = pinTab(splitAgain, pinnedUid);
    assert.equal(tabById(pinned, pinnedUid).tab.pinned, true);
    assert.equal(tabById(pinTab(pinned, pinnedUid), pinnedUid).tab.pinned, false);
    const target = pinnedState.panes[0].tabs.find(tab => tab.uid > 0);
    const locked = pinTab(pinnedState, target.uid, true);
    assert.equal(closeTab(locked, target.uid).panes[0].tabs.length, locked.panes[0].tabs.length);
    assert.equal(closeTab(locked, target.uid, true).panes[0].tabs.length, locked.panes[0].tabs.length - 1);
});

test('Closing a pane moves every tab into the remaining pane without closing them', () => {
    let state = open(createInitialState(), '/research/a');
    state = open(state, '/research/b');
    state = splitPane(state);
    const before = new Set(allTabs(state).map(tab => tab.uid));
    const right = state.panes[1];
    const left = state.panes[0];
    const rightActive = right.active;
    const rightTabs = right.tabs.map(tab => tab.uid);

    // Закрываем неактивное правое окно: активной остаётся прежняя вкладка слева.
    const merged = closePane(state, right.id);
    invariant(merged);
    assert.equal(merged.panes.length, 1);
    assert.equal(merged.panes[0].id, left.id);
    assert.deepEqual(new Set(allTabs(merged).map(tab => tab.uid)), before);
    assert.ok(rightTabs.every(uid => merged.panes[0].tabs.some(tab => tab.uid === uid)));
    assert.equal(merged.panes[0].active, left.active);

    // Если закрываем активное окно, активной становится его активная вкладка.
    const activeRight = activatePane(state, right.id);
    const closedActive = closePane(activeRight, right.id);
    invariant(closedActive);
    assert.equal(closedActive.panes.length, 1);
    assert.equal(closedActive.panes[0].active, rightActive);
    assert.equal(closedActive.activePane, closedActive.panes[0].id);

    // Закрытие единственного окна ничего не меняет.
    assert.equal(closePane(closedActive, closedActive.panes[0].id).panes.length, 1);
});

test('Merging panes preserves all tabs and active tab of active pane', () => {
    let state = open(createInitialState(), '/research/a');
    state = open(state, '/research/b');
    state = splitPane(state);
    const right = state.panes[1];
    const rightActive = right.active;
    const count = allTabs(state).length;
    const merged = mergePanes(state);
    invariant(merged);
    assert.equal(merged.panes.length, 1);
    assert.equal(allTabs(merged).length, count);
    assert.equal(new Set(allTabs(merged).map(tab => tab.uid)).size, count);
    // Правое окно не было активным, поэтому активна прежняя левая вкладка.
    assert.equal(merged.panes[0].active, state.panes[0].active);

    const activeRight = activatePane(state, right.id);
    const mergedActive = mergePanes(activeRight);
    invariant(mergedActive);
    assert.equal(mergedActive.panes.length, 1);
    assert.equal(mergedActive.panes[0].active, rightActive);
    assert.equal(allTabs(mergedActive).length, allTabs(state).length);
});

test('Route resolution activates an already open tab and its pane, new path opens in active pane', () => {
    let state = open(createInitialState(), '/research/a');
    state = open(state, '/research/b');
    state = splitPane(state);
    const [left, right] = state.panes;
    const existingInLeft = left.tabs.find(tab => tab.path === '/research/b');
    const existingInRight = right.tabs.find(tab => tab.path === '/research/a');

    // Путь уже открытой правой вкладки активирует правое окно и вкладку.
    const resolved = resolveRoute(state, route('/research/a'));
    invariant(resolved);
    assert.equal(resolved.activePane, right.id);
    assert.equal(resolved.panes[1].active, existingInRight.uid);
    assert.equal(allTabs(resolved).length, allTabs(state).length);
    assert.equal(resolved.panes[0].tabs.find(tab => tab.uid === existingInLeft.uid).uid, existingInLeft.uid);

    // Путь из неактивного левого окна активирует левое окно.
    const resolvedLeft = resolveRoute(resolved, route('/research/b'));
    invariant(resolvedLeft);
    assert.equal(resolvedLeft.activePane, left.id);
    assert.equal(resolvedLeft.panes[0].active, existingInLeft.uid);

    // Новый путь открывается в активном (левом) окне.
    const opened = resolveRoute(resolvedLeft, route('/document/m/1', 'document', { id: 'm', version: 1 }));
    invariant(opened);
    assert.equal(opened.panes.length, 2);
    assert.equal(opened.panes[0].tabs.length, left.tabs.length + 1);
    assert.equal(opened.panes[1].tabs.length, right.tabs.length);
    assert.equal(opened.panes[0].active, opened.nextUid - 1);
    assert.equal(opened.activePane, left.id);
    assert.equal(opened.panes[0].tabs.at(-1).path, '/document/m/1');
    assert.equal(opened.panes[0].tabs.at(-1).version, 1);
});

test('Pinning, reordering, cycling and saving a form update only the target tab', () => {
    let state = open(createInitialState(), '/research/new', 'form');
    state = open(state, '/research/a');
    const pane = state.panes[0];
    const form = pane.tabs.find(tab => tab.kind === 'form');
    const saved = setTabSaved(state, form.uid, 'generated', '/research/generated');
    invariant(saved);
    const updated = tabById(saved, form.uid).tab;
    assert.equal(updated.kind, 'editor');
    assert.equal(updated.id, 'generated');
    assert.equal(updated.path, '/research/generated');

    const reordered = reorderTab(state, pane.id, pane.tabs[0].uid, 2);
    invariant(reordered);
    assert.equal(reordered.panes[0].tabs.at(-1).uid, pane.tabs[0].uid);

    const pinned = pinTab(state, form.uid);
    invariant(pinned);
    assert.equal(tabById(pinned, form.uid).tab.pinned, true);
    assert.equal(pinTab(pinned, form.uid).panes[0].tabs.find(tab => tab.uid === form.uid).pinned, false);

    const cycled = cycleTab(state, 1);
    invariant(cycled);
    assert.notEqual(cycled.panes[0].active, state.panes[0].active);
    assert.equal(cycled.panes[0].tabs.some(tab => tab.uid === cycled.panes[0].active), true);

    const closed = activateTab(state, pane.id, form.uid);
    assert.equal(currentTab(closed).uid, form.uid);
});
