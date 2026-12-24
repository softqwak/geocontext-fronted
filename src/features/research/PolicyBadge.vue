<script setup lang="ts">
import { computed } from 'vue';
import { NPopover } from 'naive-ui';
import {
    clonePolicy, originLabels, policyExplanation, policyLabel, rightLabels,
    type ObjectStatus, type Policy, type Rights,
} from '../../api/research-model.ts';
import CopyableId from '../../shared/CopyableId.vue';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{
    policy: Policy;
    rights?: Rights;
    status?: ObjectStatus;
    editable?: boolean;
    compact?: boolean;
    label?: string;
}>();
const emit = defineEmits<{ 'update:policy': [policy: Policy] }>();

const text = computed(() => {
    if (props.label) return props.label;
    if (props.rights?.basis === 'author' && props.rights.permissions.supplement && !props.policy.permissions.supplement) {
        return policyLabel(props.policy, props.status) === 'Черновик политики' ? 'Черновик политики' : 'Можно дополнять';
    }
    return policyLabel(props.policy, props.status);
});
const tone = computed(() => {
    if (!props.policy.fixed || props.status === 'draft') return 'draft';
    const supplement = props.rights?.permissions.supplement ?? props.policy.permissions.supplement;
    if (!supplement) return 'readonly';
    return 'editable';
});
const effective = computed(() => ({ policy: props.policy, rights: props.rights }));
const unavailable = computed(() => {
    const reasons: string[] = [];
    const permissions = props.rights?.permissions ?? props.policy.permissions;
    if (!permissions.supplement) reasons.push(policyExplanation(effective.value, 'edit'));
    if (!permissions.derive) reasons.push(policyExplanation(effective.value, 'derive'));
    if (!permissions.use) reasons.push(policyExplanation(effective.value, 'use'));
    return reasons;
});
const extraKeys = computed(() => Object.keys(props.policy.permissions).filter(key =>
    !['view', 'use', 'derive', 'supplement'].includes(key)));

function toggle(key: string, value: boolean) {
    if (!props.editable || props.policy.fixed) return;
    const next = clonePolicy(props.policy);
    next.permissions[key] = value;
    emit('update:policy', next);
}
</script>

<template>
    <n-popover trigger="click" placement="bottom-start" :show-arrow="false" raw>
        <template #trigger>
            <button type="button" class="policy-badge" :class="['policy-badge--' + tone, { compact }]"
                :aria-label="'Политика: ' + text + ', открыть матрицу прав'">
                <Icon :name="policy.fixed ? 'check' : 'edit'" :size="12" />
                <span>{{ text }}</span>
            </button>
        </template>
        <div class="policy-matrix" role="dialog" aria-label="Матрица прав политики">
            <header class="policy-matrix__head">
                <strong>Политика и права</strong>
                <span class="status-pill" :class="tone === 'editable' ? 'success' : tone === 'readonly' ? 'draft' : 'archived'">{{ text }}</span>
            </header>
            <div class="policy-rights">
                <label v-for="right in rightLabels" :key="right.key" class="policy-right" :title="right.hint">
                    <input type="checkbox" :checked="!!policy.permissions[right.key]"
                        :disabled="!editable || policy.fixed" :aria-label="right.label"
                        @change="toggle(right.key, ($event.target as HTMLInputElement).checked)" />
                    <span>{{ right.label }} <code class="identifier">{{ right.key }}</code></span>
                    <small>{{ right.hint }}</small>
                </label>
                <label v-for="key in extraKeys" :key="key" class="policy-right">
                    <input type="checkbox" :checked="!!policy.permissions[key]"
                        :disabled="!editable || policy.fixed" :aria-label="key"
                        @change="toggle(key, ($event.target as HTMLInputElement).checked)" />
                    <span>{{ key }}</span>
                    <small>Дополнительное право из политики</small>
                </label>
            </div>
            <div v-if="rights" class="policy-effective">
                <strong>Действующие права текущего агента</strong>
                <span>Основание: {{ rights.basis === 'author' ? 'собственный объект (author)' : 'политика (policy)' }}</span>
                <span>view={{ !!rights.permissions.view }}, use={{ !!rights.permissions.use }},
                    derive={{ !!rights.permissions.derive }}, supplement={{ !!rights.permissions.supplement }}</span>
            </div>
            <dl class="policy-meta">
                <dt>ID политики</dt><dd><CopyableId :value="policy.id" label="ID политики" /></dd>
                <dt>Версия политики</dt><dd>{{ policy.version }}</dd>
                <dt>Автор политики</dt><dd><CopyableId :value="policy.authorDid" label="DID автора политики" /></dd>
                <dt>Происхождение</dt>
                <dd>{{ originLabels[policy.origin.kind] }}
                    <template v-if="policy.origin.from">
                        <br /><small>от {{ policy.origin.from.id }}:{{ policy.origin.from.version }}</small>
                    </template>
                </dd>
                <dt>Признак подписи</dt>
                <dd>{{ policy.fixed ? 'Зафиксирована при подписи' : 'Черновик политики: можно изменить до подписи' }}</dd>
                <template v-if="policy.fixedAt">
                    <dt>Зафиксирована</dt><dd><code class="identifier">{{ policy.fixedAt }}</code></dd>
                </template>
            </dl>
            <div v-if="unavailable.length" class="policy-explanations">
                <strong>Почему недоступны действия</strong>
                <p v-for="reason in unavailable" :key="reason">{{ reason }}</p>
            </div>
            <p v-if="editable && policy.fixed" class="policy-note">Политика подписанного объекта неизменна. Новая политика действует только для будущих объектов.</p>
        </div>
    </n-popover>
</template>
