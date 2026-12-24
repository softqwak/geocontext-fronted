<script setup lang="ts">
import { computed } from 'vue';
import { NPopover } from 'naive-ui';
import { dateLabel } from '../../api/contract.ts';
import {
    shortDid, signatureRoleLabels, signatureSchemeLabels,
    type AgentRef, type Signature, type SignatureRole,
} from '../../api/research-model.ts';
import CopyableId from '../../shared/CopyableId.vue';
import Icon from '../../shared/Icon.vue';

const props = defineProps<{
    agent: AgentRef;
    role?: SignatureRole | string;
    signature?: Signature;
    compact?: boolean;
    prefix?: string;
}>();
const displayName = computed(() => props.agent.name || shortDid(props.agent.did));
const roleLabel = computed(() => {
    if (props.role && props.role in signatureRoleLabels) return signatureRoleLabels[props.role as SignatureRole];
    if (props.role === 'coauthor') return 'Соавтор';
    if (props.role === 'author') return 'Автор';
    if (props.role === 'editor') return 'Редактор';
    if (props.signature) return signatureRoleLabels[props.signature.role];
    return '';
});
</script>

<template>
    <n-popover trigger="click" placement="bottom-start" :show-arrow="false" raw>
        <template #trigger>
            <button type="button" class="author-chip" :class="{ compact, 'author-chip--plain': !signature }"
                :aria-label="'Автор ' + displayName + ', открыть карточку подписи'" :title="displayName">
                <span class="author-chip__name">{{ prefix ? prefix + ': ' : '' }}{{ displayName }}</span>
                <Icon v-if="signature && signature.verified" name="circle-check" :size="13" label="Подпись проверена" />
                <Icon v-else-if="signature" name="circle-alert" :size="13" label="Подпись не проверена" />
            </button>
        </template>
        <div class="signature-card" role="dialog" aria-label="Карточка подписи">
            <strong>{{ displayName }}</strong>
            <dl>
                <dt>DID</dt>
                <dd><CopyableId :value="agent.did" label="DID агента" /></dd>
                <template v-if="signature">
                    <dt>Роль подписи</dt><dd>{{ signatureRoleLabels[signature.role] }}</dd>
                    <dt>Время подписи</dt><dd>{{ dateLabel(signature.signedAt) }} <small>({{ signature.signedAt }})</small></dd>
                    <dt>Проверка</dt>
                    <dd><span class="status-pill" :class="signature.verified ? 'success' : 'error'">{{ signature.verified ? 'Подпись проверена' : 'Подпись недействительна' }}</span></dd>
                    <dt>Схема</dt><dd>{{ signatureSchemeLabels[signature.scheme] }}</dd>
                    <dt>Алгоритм</dt><dd><code class="identifier">{{ signature.algorithm }}</code></dd>
                    <dt>Key ID</dt><dd><CopyableId v-if="signature.keyId" :value="signature.keyId" label="Key ID" /><span v-else>нет</span></dd>
                    <dt>Payload hash</dt><dd><CopyableId v-if="signature.payloadHash" :value="signature.payloadHash" label="Payload hash" /><span v-else>нет</span></dd>
                    <dt>Подпись</dt><dd><CopyableId v-if="signature.signature" :value="signature.signature" label="Подпись" /><span v-else>нет</span></dd>
                </template>
                <template v-else>
                    <dt>Роль</dt><dd>{{ roleLabel || 'Автор' }}</dd>
                    <dt>Подпись</dt><dd>Нет приложенной подписи в текущей версии</dd>
                </template>
            </dl>
        </div>
    </n-popover>
</template>
