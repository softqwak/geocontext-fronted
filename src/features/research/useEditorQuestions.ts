import { nextTick, ref, type Ref } from 'vue';
import { ApiError } from '../../api/api.ts';
import {
    agentOf, canSupplement, cloneMaterial, clonePolicy, cloneQuestion, cloneStatementContext, fullPermissions,
    materialHasNewer, policyExplanation, questionEditable, sameVersion, statementContextOf, studyEditable,
    type AgentRef, type MaterialVersion, type Policy, type ResearchApi, type ResearchQuestion, type ResearchStudy,
    type Statement, type StatementContext, type StudySnapshot,
} from '../../api/research-model.ts';

export function useEditorQuestions(options: {
    api: ResearchApi;
    study: Ref<ResearchStudy | undefined>;
    etag: Ref<string>;
    dirty: Ref<boolean>;
    saveError: Ref<string>;
    actionBusy: Ref<boolean>;
    agent: Ref<AgentRef | undefined>;
    selectedQuestionId: Ref<string | undefined>;
    collapsed: Ref<Record<string, boolean>>;
    openTab: (tab: 'questions' | 'materials' | 'launch' | 'map') => void;
    hoverHighlight: Ref<{ materials: MaterialVersion[]; questionId?: string } | null>;
    pinnedMaterialKeys: Ref<string[]>;
    questionListRef: Ref<HTMLElement | undefined>;
    addQuestionButton: Ref<HTMLButtonElement | undefined>;
    ensureGeo: (material: MaterialVersion) => Promise<void>;
    geoKey: (material: MaterialVersion) => string;
    markChanged: () => void;
    showNotice: (text: string, error?: boolean) => void;
    messageFor: (error: unknown, fallback: string) => string;
    applySnapshot: (snapshot: StudySnapshot) => void;
    onExpired: () => void;
    onRefresh: () => void;
}) {
    const {
        api, study, etag, dirty, saveError, actionBusy, agent, selectedQuestionId, collapsed, openTab,
        hoverHighlight, pinnedMaterialKeys, questionListRef, addQuestionButton, ensureGeo, geoKey, markChanged,
        showNotice, messageFor, applySnapshot, onExpired, onRefresh,
    } = options;

    const changed = markChanged;
    const deleteTarget = ref<{ id: string; text: string; signed: boolean; materialCount: number }>();
    const dropIndex = ref<number | null>(null);
    const dropOnQuestion = ref<{ id: string; state: 'allowed' | 'forbidden' } | null>(null);
    const dropReason = ref('');

    function toggleAllCollapsed() {
        if (!study.value) return;
        const target = !allCollapsedNow();
        collapsed.value = Object.fromEntries(study.value.questions.map(question => [question.id, target]));
    }
    function allCollapsedNow() {
        return !!study.value && study.value.questions.length > 0
            && study.value.questions.every(question => collapsed.value[question.id]);
    }
    function toggleQuestion(id: string) {
        collapsed.value = { ...collapsed.value, [id]: !collapsed.value[id] };
    }

    function updateQuestionText(question: ResearchQuestion, value: string) {
        if (!questionEditable(question)) {
            showNotice(policyExplanation(question, 'edit'), true);
            return;
        }
        const target = study.value?.questions.find(item => item.id === question.id);
        if (!target) return;
        target.text = value;
        changed();
    }
    function updateQuestionPolicy(question: ResearchQuestion, policy: Policy) {
        if (question.status !== 'draft') return;
        const target = study.value?.questions.find(item => item.id === question.id);
        if (!target) return;
        target.policy = clonePolicy(policy);
        target.policy.origin = { kind: 'author_explicit', from: { id: study.value!.id, version: study.value!.version } };
        target.policy.fixed = false;
        target.policy.fixedAt = null;
        changed();
    }

    async function focusQuestion(id: string, preferText = true) {
        await nextTick();
        const root = document.querySelector<HTMLElement>('[data-question-id="' + id + '"]');
        if (!root) return;
        root.scrollIntoView({ block: 'nearest' });
        const textarea = preferText ? root.querySelector<HTMLTextAreaElement>('textarea') : undefined;
        const target = textarea ?? root.querySelector<HTMLElement>('.question-readonly-text, button');
        target?.focus();
    }

    function newDraftQuestionPolicy() {
        const current = study.value!;
        const owner = agent.value ?? current.owner;
        return {
            id: 'pol-' + crypto.randomUUID(),
            version: 1,
            permissions: { ...current.policy.permissions },
            authorDid: owner.did,
            origin: { kind: 'inherited' as const, from: { id: current.id, version: current.version } },
            fixed: false,
            fixedAt: null,
        };
    }

    async function addQuestion(index?: number) {
        if (!study.value) return;
        if (!studyEditable(study.value)) {
            showNotice(policyExplanation(study.value, 'edit'), true);
            return;
        }
        if (study.value.questions.length >= 1) {
            showNotice('В исследовании может быть только один вопрос. Удалите текущий вопрос, чтобы создать новый.', true);
            return;
        }
        const id = 'q-' + crypto.randomUUID();
        const owner = agent.value ?? study.value.owner;
        const question: ResearchQuestion = {
            id,
            version: 1,
            homeDid: owner.did,
            text: '',
            authors: [],
            editorDid: null,
            signatures: [],
            policy: newDraftQuestionPolicy(),
            rights: { permissions: fullPermissions(), basis: 'author' },
            materials: [],
            statements: [],
            status: 'draft',
            previous: null,
            derivedFrom: null,
            etag: undefined,
        };
        const at = index === undefined ? study.value.questions.length : Math.max(0, Math.min(study.value.questions.length, index));
        study.value.questions.splice(at, 0, question);
        collapsed.value = { ...collapsed.value, [id]: false };
        selectedQuestionId.value = id;
        changed();
        await focusQuestion(id, true);
    }

    function duplicateQuestion(question: ResearchQuestion, index: number) {
        if (!study.value) return;
        if (!questionEditable(question) || !studyEditable(study.value)) {
            showNotice(policyExplanation(question, 'edit'), true);
            return;
        }
        if (study.value.questions.length >= 1) {
            showNotice('В исследовании может быть только один вопрос. Дублирование недоступно.', true);
            return;
        }
        const id = 'q-' + crypto.randomUUID();
        const copy = cloneQuestion(question);
        copy.id = id;
        copy.version = 1;
        copy.homeDid = (agent.value ?? study.value.owner).did;
        copy.authors = [];
        copy.editorDid = null;
        copy.signatures = [];
        copy.status = 'draft';
        copy.origin = undefined;
        copy.previous = null;
        copy.derivedFrom = null;
        copy.etag = undefined;
        copy.policy = newDraftQuestionPolicy();
        copy.rights = { permissions: fullPermissions(), basis: 'author' };
        study.value.questions.splice(index + 1, 0, copy);
        collapsed.value = { ...collapsed.value, [id]: false };
        selectedQuestionId.value = id;
        changed();
        void focusQuestion(id, true);
    }

    function moveQuestion(index: number, delta: number) {
        if (!study.value) return;
        if (!studyEditable(study.value)) {
            showNotice(policyExplanation(study.value, 'edit'), true);
            return;
        }
        const next = index + delta;
        if (next < 0 || next >= study.value.questions.length) return;
        const [item] = study.value.questions.splice(index, 1);
        study.value.questions.splice(next, 0, item);
        selectedQuestionId.value = item.id;
        changed();
    }
    function moveQuestionTo(id: string, insertAt: number) {
        if (!study.value) return;
        if (!studyEditable(study.value)) {
            showNotice(policyExplanation(study.value, 'edit'), true);
            return;
        }
        const from = study.value.questions.findIndex(question => question.id === id);
        if (from < 0) return;
        let at = insertAt;
        if (from < at) at--;
        at = Math.max(0, Math.min(study.value.questions.length - 1, at));
        if (at === from) return;
        const [item] = study.value.questions.splice(from, 1);
        study.value.questions.splice(at, 0, item);
        selectedQuestionId.value = item.id;
        changed();
    }

    function requestDeleteQuestion(question: ResearchQuestion, index: number) {
        if (!study.value) return;
        if (!questionEditable(question) || !studyEditable(study.value)) {
            showNotice(policyExplanation(question, 'edit'), true);
            return;
        }
        if (question.status !== 'draft' || question.materials.length > 0) {
            deleteTarget.value = {
                id: question.id,
                text: question.text || 'Без текста',
                signed: question.status !== 'draft',
                materialCount: question.materials.length,
            };
        } else {
            void removeQuestion(question.id);
        }
    }
    async function removeQuestion(id: string) {
        if (!study.value) return;
        const index = study.value.questions.findIndex(question => question.id === id);
        if (index < 0) return;
        study.value.questions.splice(index, 1);
        const nextCollapsed = { ...collapsed.value };
        delete nextCollapsed[id];
        collapsed.value = nextCollapsed;
        const remaining = study.value.questions;
        if (selectedQuestionId.value === id) selectedQuestionId.value = remaining[Math.min(index, remaining.length - 1)]?.id;
        changed();
        if (remaining.length) {
            const neighbor = remaining[Math.min(index, remaining.length - 1)];
            await focusQuestion(neighbor.id, questionEditable(neighbor));
        } else {
            await nextTick();
            addQuestionButton.value?.focus();
        }
    }
    function confirmDelete() {
        const target = deleteTarget.value;
        deleteTarget.value = undefined;
        if (target) void removeQuestion(target.id);
    }
    async function signCoauthor(question: ResearchQuestion) {
        if (!study.value || actionBusy.value) return;
        if (!canSupplement(question)) {
            showNotice(policyExplanation(question, 'edit'), true);
            return;
        }
        if (dirty.value) {
            showNotice('Сохраните исследование перед подписанием соавторства.', true);
            return;
        }
        if (saveError.value) {
            showNotice('Сначала устраните ошибку сохранения.', true);
            return;
        }
        actionBusy.value = true;
        try {
            const snapshot = await api.addCoauthor(study.value.id, question.id, etag.value);
            applySnapshot(snapshot);
            showNotice('Текущий агент подписан как соавтор вопроса.');
            onRefresh();
        } catch (error) {
            if (!(error instanceof ApiError && error.status === 401)) {
                showNotice(messageFor(error, 'Не удалось подписать соавторство.'), true);
            } else {
                onExpired();
            }
        } finally {
            actionBusy.value = false;
        }
    }

    function attachMaterial(questionId: string, material: MaterialVersion) {
        if (!study.value) return;
        const question = study.value.questions.find(item => item.id === questionId);
        if (!question) return;
        if (!questionEditable(question)) {
            showNotice(policyExplanation(question, 'attach'), true);
            return;
        }
        const copy = cloneMaterial(material);
        const index = question.materials.findIndex(item => item.id === copy.id);
        if (index >= 0) {
            if (sameVersion(question.materials[index].version, copy.version)) {
                showNotice('Материал этой редакции уже привязан к вопросу.');
                return;
            }
            question.materials.splice(index, 1, copy);
        } else {
            question.materials.push(copy);
        }
        selectedQuestionId.value = question.id;
        changed();
        showNotice('Материал «' + copy.name + '» привязан к вопросу.');
    }
    function removeMaterial(question: ResearchQuestion, material: MaterialVersion) {
        if (!questionEditable(question)) {
            showNotice(policyExplanation(question, 'attach'), true);
            return;
        }
        const target = study.value?.questions.find(item => item.id === question.id);
        if (!target) return;
        target.materials = target.materials.filter(item => !(item.id === material.id && sameVersion(item.version, material.version)));
        changed();
        showNotice('Материал «' + material.name + '» удалён из вопроса.');
    }
    function attachStatementContext(questionId: string, context: StatementContext) {
        if (!study.value) return;
        const question = study.value.questions.find(item => item.id === questionId);
        if (!question) return;
        if (!questionEditable(question)) {
            showNotice(policyExplanation(question, 'attach'), true);
            return;
        }
        const copy = cloneStatementContext(context);
        const list = question.statements ?? [];
        const index = list.findIndex(item => item.id === copy.id);
        if (index >= 0) {
            if (sameVersion(list[index].version, copy.version)) {
                showNotice('Утверждение этой редакции уже добавлено к вопросу.');
                return;
            }
            list.splice(index, 1, copy);
        } else {
            list.push(copy);
        }
        question.statements = list;
        selectedQuestionId.value = question.id;
        changed();
        showNotice('Утверждение «' + copy.title + '» добавлено как контекст вопроса.');
    }
    function attachStatement(questionId: string, statement: Statement) {
        attachStatementContext(questionId, statementContextOf(statement));
    }
    function removeStatementContext(question: ResearchQuestion, context: StatementContext) {
        if (!questionEditable(question)) {
            showNotice(policyExplanation(question, 'attach'), true);
            return;
        }
        const target = study.value?.questions.find(item => item.id === question.id);
        if (!target) return;
        target.statements = (target.statements ?? []).filter(item => !(item.id === context.id && sameVersion(item.version, context.version)));
        changed();
        showNotice('Утверждение «' + context.title + '» удалено из контекста вопроса.');
    }
    async function updateMaterial(question: ResearchQuestion, material: MaterialVersion) {
        if (!questionEditable(question)) {
            showNotice(policyExplanation(question, 'attach'), true);
            return;
        }
        if (!materialHasNewer(material)) return;
        try {
            const fresh = await api.material({ id: material.id, version: material.latestVersion });
            attachMaterial(question.id, fresh);
        } catch (error) {
            if (!(error instanceof ApiError && error.status === 401)) {
                showNotice(messageFor(error, 'Не удалось получить новую редакцию материала.'), true);
            } else {
                onExpired();
            }
        }
    }
    function addMaterialToQuestion(question: ResearchQuestion) {
        selectedQuestionId.value = question.id;
        if (!questionEditable(question)) {
            showNotice(policyExplanation(question, 'attach'), true);
            return;
        }
        openTab('materials');
    }
    function showOnMap(material: MaterialVersion) {
        if (material.kind !== 'geojson') return;
        pinnedMaterialKeys.value = [geoKey(material)];
        hoverHighlight.value = null;
        void ensureGeo(material);
        openTab('map');
    }
    function onQuestionHover(question: ResearchQuestion, hovered: boolean) {
        if (!hovered) {
            if (hoverHighlight.value?.questionId === question.id) hoverHighlight.value = null;
            return;
        }
        const materials = question.materials.filter(material => material.kind === 'geojson');
        hoverHighlight.value = materials.length ? { materials, questionId: question.id } : null;
    }

    function dragTypes(event: DragEvent) {
        return Array.from(event.dataTransfer?.types ?? []);
    }
    function isMaterialDrag(event: DragEvent) {
        return dragTypes(event).includes('application/x-geocontext-material');
    }
    function isStatementDrag(event: DragEvent) {
        return dragTypes(event).includes('application/x-geocontext-statement');
    }
    function isSourceDrag(event: DragEvent) {
        return isMaterialDrag(event) || isStatementDrag(event);
    }
    function isQuestionDrag(event: DragEvent) {
        return dragTypes(event).includes('application/x-geocontext-question')
            || dragTypes(event).includes('application/x-geocontext-question-move');
    }
    function onCardDragOver(question: ResearchQuestion, event: DragEvent) {
        if (!isSourceDrag(event)) return;
        event.preventDefault();
        event.stopPropagation();
        const allowed = questionEditable(question);
        if (event.dataTransfer) event.dataTransfer.dropEffect = allowed ? 'copy' : 'none';
        dropOnQuestion.value = { id: question.id, state: allowed ? 'allowed' : 'forbidden' };
        dropReason.value = allowed ? '' : policyExplanation(question, 'attach');
    }
    function onCardDrop(question: ResearchQuestion, event: DragEvent) {
        if (!isSourceDrag(event)) return;
        event.preventDefault();
        event.stopPropagation();
        dropOnQuestion.value = null;
        dropReason.value = '';
        if (!questionEditable(question)) {
            showNotice(policyExplanation(question, 'attach'), true);
            return;
        }
        if (isStatementDrag(event)) {
            const rawStatement = event.dataTransfer?.getData('application/x-geocontext-statement');
            if (!rawStatement) return;
            try {
                attachStatementContext(question.id, JSON.parse(rawStatement) as StatementContext);
            } catch {
                showNotice('Не удалось прочитать перетаскиваемое утверждение.', true);
            }
            return;
        }
        const raw = event.dataTransfer?.getData('application/x-geocontext-material');
        if (!raw) return;
        try {
            attachMaterial(question.id, JSON.parse(raw) as MaterialVersion);
        } catch {
            showNotice('Не удалось прочитать перетаскиваемый материал.', true);
        }
    }
    function onCardDragLeave(question: ResearchQuestion, event: DragEvent) {
        if (!isSourceDrag(event)) return;
        const current = event.currentTarget as HTMLElement;
        const related = event.relatedTarget as Node | null;
        if (related && current.contains(related)) return;
        if (dropOnQuestion.value?.id === question.id) {
            dropOnQuestion.value = null;
            dropReason.value = '';
        }
    }
    function onQuestionDragStart(event: DragEvent, question: ResearchQuestion) {
        if (!study.value || !studyEditable(study.value)) {
            event.preventDefault();
            showNotice(policyExplanation(study.value ?? question, 'edit'), true);
            return;
        }
        if (!event.dataTransfer) return;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('application/x-geocontext-question-move', JSON.stringify({ id: question.id }));
        event.dataTransfer.setData('text/plain', question.text || 'Вопрос');
    }
    function insertionIndexAt(clientY: number) {
        const cards = Array.from(questionListRef.value?.querySelectorAll<HTMLElement>('.question-card') ?? []);
        let index = 0;
        for (const card of cards) {
            const rect = card.getBoundingClientRect();
            if (clientY > rect.top + rect.height / 2) index++;
            else break;
        }
        return index;
    }
    function onListDragOver(event: DragEvent) {
        if (!isQuestionDrag(event)) return;
        event.preventDefault();
        if (event.dataTransfer) {
            event.dataTransfer.dropEffect = dragTypes(event).includes('application/x-geocontext-question-move') ? 'move' : 'copy';
        }
        dropIndex.value = insertionIndexAt(event.clientY);
    }
    function onListDrop(event: DragEvent) {
        if (!isQuestionDrag(event)) return;
        event.preventDefault();
        const index = insertionIndexAt(event.clientY);
        const max = study.value?.questions.length ?? 0;
        const insertAt = Math.max(0, Math.min(max, index));
        dropIndex.value = null;
        if (!study.value || !studyEditable(study.value)) {
            showNotice(policyExplanation(study.value ?? study.value!.questions[0], 'edit'), true);
            return;
        }
        if (dragTypes(event).includes('application/x-geocontext-question-move')) {
            const raw = event.dataTransfer?.getData('application/x-geocontext-question-move');
            if (!raw) return;
            try {
                const payload = JSON.parse(raw) as { id: string };
                moveQuestionTo(payload.id, insertAt);
            } catch {
                showNotice('Не удалось переставить вопрос.', true);
            }
            return;
        }
        const raw = event.dataTransfer?.getData('application/x-geocontext-question');
        if (!raw) return;
        try {
            insertCounterpartyQuestion(JSON.parse(raw) as ResearchQuestion, insertAt);
        } catch {
            showNotice('Не удалось прочитать вопрос контрагента.', true);
        }
    }
    function onListDragLeave(event: DragEvent) {
        const current = event.currentTarget as HTMLElement;
        const related = event.relatedTarget as Node | null;
        if (!related || !current.contains(related)) dropIndex.value = null;
    }
    function insertCounterpartyQuestion(source: ResearchQuestion, index?: number) {
        if (!study.value) return;
        if (!studyEditable(study.value)) {
            showNotice(policyExplanation(study.value, 'edit'), true);
            return;
        }
        if (study.value.questions.length >= 1) {
            showNotice('В исследовании может быть только один вопрос. Удалите текущий вопрос, чтобы добавить вопрос из окружения.', true);
            return;
        }
        const copied = cloneQuestion(source);
        copied.id = 'q-' + crypto.randomUUID();
        if (!copied.origin) {
            const sourceAgent = source.authors[0] ? agentOf(source.authors[0]) : (agent.value ?? study.value.owner);
            copied.origin = {
                agent: { ...sourceAgent },
                sourceQuestionId: source.id,
                sourceVersion: source.version,
            };
        }
        const at = index === undefined ? study.value.questions.length : Math.max(0, Math.min(study.value.questions.length, index));
        study.value.questions.splice(at, 0, copied);
        collapsed.value = { ...collapsed.value, [copied.id]: false };
        selectedQuestionId.value = copied.id;
        changed();
        showNotice('Вопрос контрагента добавлен в исследование.');
    }
    function onQuestionMenu(question: ResearchQuestion, index: number, action: string) {
        if (action === 'duplicate') duplicateQuestion(question, index);
        else if (action === 'move-up') moveQuestion(index, -1);
        else if (action === 'move-down') moveQuestion(index, 1);
        else if (action === 'coauthor') void signCoauthor(question);
        else if (action === 'delete') requestDeleteQuestion(question, index);
    }

    function onPaletteAddMaterial(material: MaterialVersion) {
        if (!selectedQuestionId.value) {
            showNotice('Сначала выберите карточку вопроса.', true);
            return;
        }
        attachMaterial(selectedQuestionId.value, material);
    }
    function onPaletteAddQuestion(question: ResearchQuestion) {
        insertCounterpartyQuestion(question);
    }
    function onPaletteAddStatement(statement: Statement) {
        if (!selectedQuestionId.value) {
            showNotice('Сначала выберите карточку вопроса.', true);
            return;
        }
        attachStatement(selectedQuestionId.value, statement);
    }
    function onPaletteHighlight(value: { materials: MaterialVersion[]; question?: ResearchQuestion } | null) {
        if (!value) {
            hoverHighlight.value = null;
            return;
        }
        hoverHighlight.value = { materials: value.materials, questionId: value.question?.id };
        for (const material of value.materials) if (material.kind === 'geojson') void ensureGeo(material);
    }

    return {
        deleteTarget,
        dropIndex,
        dropOnQuestion,
        dropReason,
        toggleAllCollapsed,
        toggleQuestion,
        updateQuestionText,
        updateQuestionPolicy,
        focusQuestion,
        addQuestion,
        duplicateQuestion,
        moveQuestion,
        moveQuestionTo,
        requestDeleteQuestion,
        removeQuestion,
        confirmDelete,
        signCoauthor,
        attachMaterial,
        removeMaterial,
        attachStatementContext,
        attachStatement,
        removeStatementContext,
        updateMaterial,
        addMaterialToQuestion,
        showOnMap,
        onQuestionHover,
        onCardDragOver,
        onCardDrop,
        onCardDragLeave,
        onQuestionDragStart,
        onListDragOver,
        onListDrop,
        onListDragLeave,
        insertCounterpartyQuestion,
        onQuestionMenu,
        onPaletteAddMaterial,
        onPaletteAddQuestion,
        onPaletteAddStatement,
        onPaletteHighlight,
    };
}
