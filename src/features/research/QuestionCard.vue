<script setup lang="ts">
import { computed } from 'vue';
import { NPopover } from 'naive-ui';
import type { AgentRef, MaterialVersion, Policy, ResearchQuestion, StatementContext } from '../../api/research-model.ts';
import {
    agentOf, canSupplement, editorOutsideAuthors, policyExplanation,
    questionEditable, questionHasSources, questionStatus, versionLabel,
} from '../../api/research-model.ts';
import AgentChip from '../../shared/AgentChip.vue';
import PolicyBadge from './PolicyBadge.vue';
import MaterialLine from './MaterialLine.vue';
import CopyableId from '../../shared/CopyableId.vue';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{
    question: ResearchQuestion;
    index: number;
    number: number;
    total: number;
    currentAgent: AgentRef;
    collapsed: boolean;
    selected?: boolean;
    dropState?: 'allowed' | 'forbidden' | null;
    hovered?: boolean;
}>();
const emit = defineEmits<{
    'update:text': [value: string];
    'update:policy': [policy: Policy];
    toggle: [];
    select: [];
    menu: [action: string];
    'add-material': [];
    'remove-material': [material: MaterialVersion];
    'remove-statement': [context: StatementContext];
    'update-material': [material: MaterialVersion];
    'preview-material': [material: MaterialVersion];
    'show-map-material': [material: MaterialVersion];
    hover: [value: boolean];
    blocked: [reason: string];
    'drag-start': [event: DragEvent];
    'card-dragover': [event: DragEvent];
    'card-drop': [event: DragEvent];
    'card-dragleave': [event: DragEvent];
}>();

const editable = computed(() => questionEditable(props.question));
const readOnlyReason = computed(() => policyExplanation(props.question, 'edit'));
const status = computed(() => questionStatus(props.question));
const editor = computed(() => editorOutsideAuthors(props.question.authors, props.question.editorDid));
const editorSig = computed(() => {
    if (!editor.value) return undefined;
    return [...props.question.signatures].reverse().find(signature => signature.signerDid === editor.value!.did);
});
function agentName(agent: { name?: string } | undefined) {
    const name = agent?.name?.trim() ?? '';
    return name && !/^did:/i.test(name) ? name : 'Агент';
}
const hasGeo = computed(() => props.question.materials.some(material => material.kind === 'geojson'));
const hasSources = computed(() => questionHasSources(props.question));
const statementContexts = computed(() => props.question.statements ?? []);

function signatureFor(did: string) {
    return [...props.question.signatures].reverse().find(signature =>
        signature.signerDid === did && (signature.role === 'author' || signature.role === 'coauthor'))
        ?? [...props.question.signatures].reverse().find(signature => signature.signerDid === did);
}

const menuItems = computed(() => {
    const me = props.currentAgent;
    const alreadyAuthor = props.question.authors.some(author => author.did === me.did);
    const canCoauthor = props.question.status !== 'draft' && canSupplement(props.question) && !alreadyAuthor;
    let coauthorReason = '';
    if (alreadyAuthor) coauthorReason = 'Вы уже указаны среди авторов вопроса';
    else if (props.question.status === 'draft') coauthorReason = 'Сначала сохраните вопрос';
    else if (!canSupplement(props.question)) coauthorReason = policyExplanation(props.question, 'edit');
    return [
        { id: 'duplicate', label: 'Дублировать', disabled: !editable.value, reason: editable.value ? '' : readOnlyReason.value },
        { id: 'move-up', label: 'Переместить выше', disabled: props.index === 0, reason: props.index === 0 ? 'Вопрос уже первый' : '' },
        { id: 'move-down', label: 'Переместить ниже', disabled: props.index === props.total - 1, reason: props.index === props.total - 1 ? 'Вопрос уже последний' : '' },
        { id: 'coauthor', label: 'Подписать как соавтор', disabled: !canCoauthor, reason: coauthorReason },
        { id: 'delete', label: 'Удалить', disabled: !editable.value, reason: editable.value ? '' : readOnlyReason.value, danger: true },
    ];
});
function onGripKeydown(event: KeyboardEvent) {
    if (!event.altKey) return;
    if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (props.index > 0) emit('menu', 'move-up');
    } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (props.index < props.total - 1) emit('menu', 'move-down');
    }
}
function updateText(event: Event) {
    emit('update:text', (event.target as HTMLTextAreaElement).value);
}
function policyOriginText() {
    const origin = props.question.policy.origin;
    if (!origin.from) return '';
    return origin.kind === 'derived' ? 'Политика производная от ' : 'Политика унаследована от ';
}
</script>

<template>
    <article class="question-card" :class="{
        'question-card--collapsed': collapsed,
        'question-card--readonly': !editable,
        'question-card--selected': selected,
        'question-card--drop-allowed': dropState === 'allowed',
        'question-card--drop-forbidden': dropState === 'forbidden',
        'question-card--hovered': hovered,
    }" :data-question-id="question.id"
        :data-question-version="question.version"
        @click="emit('select')"
        @mouseenter="hasGeo && emit('hover', true)"
        @mouseleave="emit('hover', false)"
        @dragover="emit('card-dragover', $event)"
        @drop="emit('card-drop', $event)"
        @dragleave="emit('card-dragleave', $event)">
        <header class="question-card__head">
            <span class="question-grip" draggable="true" tabindex="0" role="button"
                :aria-label="'Перетащить вопрос ' + number + '. Alt+стрелки вверх и вниз меняют порядок'"
                :title="'Перетащить вопрос. Alt+стрелки меняют порядок'"
                @click.stop
                @dragstart.stop="emit('drag-start', $event)"
                @keydown="onGripKeydown">
                <Icon name="grip-vertical" :size="14" />
            </span>
            <strong class="question-number">Вопрос {{ number }}</strong>
            <span class="question-version">v{{ versionLabel(question.version) }}</span>
            <span v-if="collapsed" class="question-collapsed-text">{{ question.text || 'Текст вопроса не заполнен' }}</span>
            <button type="button" class="icon-btn" :aria-expanded="!collapsed"
                :aria-label="collapsed ? 'Развернуть вопрос ' + number : 'Свернуть вопрос ' + number"
                :title="collapsed ? 'Развернуть' : 'Свернуть'"
                @click.stop="emit('toggle')">
                <Icon :name="collapsed ? 'chevron-down' : 'chevron-up'" :size="14" />
            </button>
            <span class="status-pill question-status" :class="'status-pill--' + status.key">
                <Icon :name="status.key === 'ready' ? 'circle-check' : status.key === 'needs_material' ? 'circle-alert' : status.key === 'readonly' ? 'info' : 'file-text'" :size="12" />
                {{ status.label }}
            </span>
            <n-popover trigger="click" placement="bottom-end" :show-arrow="false" raw>
                <template #trigger>
                    <button type="button" class="icon-btn" :aria-label="'Меню вопроса ' + number" title="Действия вопроса"
                        @click.stop><Icon name="ellipsis" :size="15" /></button>
                </template>
                <div class="question-menu" role="menu" :aria-label="'Действия вопроса ' + number">
                    <button v-for="item in menuItems" :key="item.id" type="button" role="menuitem"
                        :class="{ 'action-danger': item.danger }" :disabled="item.disabled"
                        :title="item.reason || item.label"
                        @click.stop="emit('menu', item.id)">
                        <span>{{ item.label }}</span>
                        <small v-if="item.disabled && item.reason">{{ item.reason }}</small>
                    </button>
                </div>
            </n-popover>
        </header>
        <div v-if="!collapsed" class="question-card__body">
            <textarea v-if="editable" class="question-textarea" :value="question.text"
                placeholder="Какой вопрос нужно исследовать?" aria-label="Текст вопроса"
                rows="3" @click.stop @focus="emit('select')" @input="updateText"></textarea>
            <div v-else class="question-readonly-text" tabindex="0" role="textbox" aria-readonly="true"
                aria-label="Текст вопроса только для чтения"
                @click.stop="emit('blocked', readOnlyReason)"
                @keydown.enter.prevent="emit('blocked', readOnlyReason)">
                {{ question.text || 'Текст вопроса не заполнен' }}
                <small class="question-lock"><Icon name="info" :size="12" />Только чтение: {{ readOnlyReason }}</small>
            </div>

            <div class="question-attribution">
                <template v-if="question.status === 'draft' || !question.authors.length">
                    <span class="draft-author">Будет подписан: {{ currentAgent.name }}</span>
                    <span class="draft-signature">Черновик, подпись появится после сохранения</span>
                </template>
                <template v-else>
                    <AgentChip v-for="item in question.authors" :key="item.did" :agent="agentOf(item)"
                        :role="item.role" :signature="signatureFor(item.did)" compact />
                </template>
                <AgentChip v-if="editor" :agent="editor" role="editor" :signature="editorSig"
                    prefix="Редактор версии" compact />
                <PolicyBadge :policy="question.policy" :rights="question.rights" :status="question.status"
                    :editable="question.status === 'draft'"
                    @update:policy="emit('update:policy', $event)" />
                <small v-if="question.policy.origin.from" class="question-origin">
                    {{ policyOriginText() }}
                    <router-link class="link-underline"
                        :to="{ name: 'properties', query: { object: question.policy.origin.from.id, version: String(question.policy.origin.from.version) } }">
                        редакции {{ versionLabel(question.policy.origin.from.version) }}
                    </router-link>
                    <CopyableId :value="question.policy.origin.from.id + ':' + question.policy.origin.from.version"
                        label="Исходная версия политики" compact />
                </small>
            </div>
            <small v-if="question.derivedFrom" class="question-origin">
                Производный от вопроса, редакция {{ versionLabel(question.derivedFrom.version) }}
                <CopyableId :value="question.derivedFrom.id + ':' + question.derivedFrom.version"
                    label="Исходный вопрос" compact />
            </small>
            <small v-if="question.origin" class="question-environment">
                Из окружения: {{ agentName(question.origin.agent) }},
                <CopyableId :value="question.origin.sourceQuestionId + ':' + question.origin.sourceVersion"
                    label="Исходный вопрос" compact />
            </small>

            <div class="question-materials">
                <div v-if="!hasSources" class="material-empty" :class="{ 'material-empty--readonly': !editable }">
                    <Icon name="paperclip" :size="14" />
                    <span>{{ editable ? 'Материалов пока нет. Карточка не готова к запуску.' : 'Материалов нет. Политика запрещает дополнять вопрос, поэтому он не может стать готовым.' }}</span>
                </div>
                <MaterialLine v-for="material in question.materials" :key="material.id + ':' + material.version"
                    :material="material" removable updatable :readonly-reason="editable ? '' : readOnlyReason"
                    @preview="emit('preview-material', $event)" @show-map="emit('show-map-material', $event)"
                    @update="emit('update-material', $event)" @remove="emit('remove-material', $event)" />
                <div v-if="statementContexts.length" class="question-statements">
                    <strong>Утверждения: {{ statementContexts.length }}</strong>
                    <div v-for="context in statementContexts" :key="context.id + ':' + context.version" class="statement-context-line">
                        <div class="statement-context-line__head">
                            <Icon name="circle-check" :size="14" />
                            <router-link class="link-btn" :to="'/statement/' + context.id + '/' + context.version">
                                {{ context.title }}
                            </router-link>
                            <span class="palette-item__version">ред. {{ versionLabel(context.version) }}</span>
                            <button v-if="editable" type="button" class="small-btn small-btn--danger"
                                :aria-label="'Удалить утверждение ' + context.title + ' из вопроса'"
                                @click.stop="emit('remove-statement', context)">
                                <Icon name="trash-2" :size="13" />Удалить
                            </button>
                        </div>
                        <p class="statement-context-excerpt">{{ context.text }}</p>
                        <div v-if="context.researchLinks.length" class="statement-context-links">
                            <span v-for="link in context.researchLinks" :key="link.research.id + ':' + link.research.version">
                                <router-link :to="'/research/' + link.research.id">
                                    {{ link.title || 'Исследование без названия' }}
                                </router-link>, версия {{ versionLabel(link.research.version) }}
                            </span>
                        </div>
                    </div>
                </div>
                <button type="button" class="drop-zone" :class="{ 'drop-zone--empty': !hasSources, 'drop-zone--readonly': !editable }"
                    :aria-label="'Добавить материал к вопросу ' + number"
                    @click.stop="emit('add-material')">
                    <Icon name="plus" :size="14" />
                    <span>{{ editable ? 'Перетащите материал или утверждение либо нажмите +' : readOnlyReason + '. Добавление недоступно' }}</span>
                </button>
            </div>
        </div>
    </article>
</template>
