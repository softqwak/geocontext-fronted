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
const effectivePermissions = computed(() => props.rights?.permissions ?? props.policy.permissions);
const allowed = computed(() => rightLabels.filter(right => !!effectivePermissions.value[right.key]));
const denied = computed(() => rightLabels.filter(right => !effectivePermissions.value[right.key]));
const basisText = computed(() => {
    if (props.rights?.basis === 'author') {
        return 'Текущий агент - автор или владелец объекта, поэтому действуют права автора.';
    }
    return 'Действуют права, выданные политикой объекта для текущего агента.';
});
const fixedSummary = computed(() => props.policy.fixed
    ? 'Политика зафиксирована при подписи: права объекта больше не меняются.'
    : 'Черновик политики: права можно изменить до первой подписи.');
const unavailable = computed(() => {
    const reasons: string[] = [];
    const permissions = effectivePermissions.value;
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
                :aria-label="'Политика: ' + text + ', открыть сводку прав'">
                <Icon :name="policy.fixed ? 'check' : 'edit'" :size="12" />
                <span>{{ text }}</span>
            </button>
        </template>
        <div class="policy-matrix" role="dialog" aria-label="Права и политика объекта">
            <header class="policy-matrix__head">
                <div>
                    <strong>Что можно с объектом</strong>
                    <small class="policy-matrix__sub">{{ basisText }}</small>
                </div>
                <span class="status-pill" :class="tone === 'editable' ? 'success' : tone === 'readonly' ? 'draft' : 'archived'">{{ text }}</span>
            </header>

            <div class="policy-summary">
                <div v-if="allowed.length" class="policy-summary__group">
                    <span class="meta-label">Доступно сейчас</span>
                    <div class="policy-chips">
                        <span v-for="right in allowed" :key="right.key" class="policy-chip policy-chip--allow"
                            :title="right.hint">
                            <Icon name="check" :size="11" />{{ right.label }}
                        </span>
                    </div>
                </div>
                <div v-if="denied.length" class="policy-summary__group">
                    <span class="meta-label">Недоступно по политике</span>
                    <div class="policy-chips">
                        <span v-for="right in denied" :key="right.key" class="policy-chip policy-chip--deny"
                            :title="right.hint">
                            <Icon name="x" :size="11" />{{ right.label }}
                        </span>
                    </div>
                </div>
                <p class="policy-plain-note">
                    <Icon name="info" :size="13" />{{ fixedSummary }}
                </p>
            </div>

            <details v-if="editable && !policy.fixed" class="policy-technical" open>
                <summary>Настроить права до подписи</summary>
                <div class="policy-rights">
                    <label v-for="right in rightLabels" :key="right.key" class="policy-right" :title="right.hint">
                        <input type="checkbox" :checked="!!policy.permissions[right.key]"
                            :aria-label="right.label"
                            @change="toggle(right.key, ($event.target as HTMLInputElement).checked)" />
                        <span>{{ right.label }}</span>
                        <small>{{ right.hint }}</small>
                    </label>
                    <label v-for="key in extraKeys" :key="key" class="policy-right">
                        <input type="checkbox" :checked="!!policy.permissions[key]"
                            :aria-label="key"
                            @change="toggle(key, ($event.target as HTMLInputElement).checked)" />
                        <span>{{ key }}</span>
                        <small>Дополнительное право из политики</small>
                    </label>
                </div>
            </details>

            <div v-if="unavailable.length" class="policy-explanations">
                <strong>Почему недоступны действия</strong>
                <p v-for="reason in unavailable" :key="reason">{{ reason }}</p>
            </div>
            <p v-if="editable && policy.fixed" class="policy-note">Политика подписанного объекта неизменна. Новая политика действует только для будущих объектов.</p>

            <details class="policy-technical">
                <summary>Версия, автор и основание права</summary>
                <div class="policy-meta-block">
                    <div class="policy-meta-row">
                        <span class="meta-label">Версия политики</span>
                        <span>{{ policy.version }}</span>
                    </div>
                    <div class="policy-meta-row">
                        <span class="meta-label">ID политики</span>
                        <CopyableId :value="policy.id" label="ID политики" />
                    </div>
                    <div class="policy-meta-row">
                        <span class="meta-label">Автор политики</span>
                        <CopyableId :value="policy.authorDid" label="DID автора политики" />
                    </div>
                    <div class="policy-meta-row">
                        <span class="meta-label">Происхождение</span>
                        <span>
                            {{ originLabels[policy.origin.kind] }}
                            <template v-if="policy.origin.from">
                                <br /><small>от {{ policy.origin.from.id }}:{{ policy.origin.from.version }}</small>
                            </template>
                        </span>
                    </div>
                    <div class="policy-meta-row">
                        <span class="meta-label">Статус фиксации</span>
                        <span>{{ policy.fixed ? 'Зафиксирована при подписи' : 'Черновик политики: можно изменить до подписи' }}</span>
                    </div>
                    <div v-if="policy.fixedAt" class="policy-meta-row">
                        <span class="meta-label">Зафиксирована</span>
                        <code class="identifier">{{ policy.fixedAt }}</code>
                    </div>
                </div>
            </details>
        </div>
    </n-popover>
</template>
