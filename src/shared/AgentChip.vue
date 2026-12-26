<script setup lang="ts">
import { computed } from 'vue';
import { dateLabel } from '../api/contract.ts';
import {
    signatureRoleLabels, signatureSchemeLabels,
    type AgentRef, type Signature, type SignatureRole,
} from '../api/research-model.ts';
import CopyableId from './CopyableId.vue';
import DetailDialog from './DetailDialog.vue';
import Icon from './Icon.vue';

const props = defineProps<{
    agent: AgentRef;
    role?: SignatureRole | string;
    signature?: Signature;
    compact?: boolean;
    prefix?: string;
}>();
const roleLabel = computed(() => {
    if (props.role && props.role in signatureRoleLabels) return signatureRoleLabels[props.role as SignatureRole];
    if (props.role === 'coauthor') return 'Соавтор';
    if (props.role === 'author') return 'Автор';
    if (props.role === 'editor') return 'Редактор';
    if (props.signature) return signatureRoleLabels[props.signature.role];
    return '';
});
const hasAgentName = computed(() => !!props.agent.name && !/^did:/i.test(props.agent.name));
const displayName = computed(() => hasAgentName.value
    ? props.agent.name
    : (props.prefix ? 'агент' : (roleLabel.value || 'Агент')));
</script>

<template>
    <DetailDialog label="Карточка подписи агента">
        <template #trigger="{ toggle, open }">
            <button type="button" class="agent-chip" :class="{ compact, 'agent-chip--plain': !signature }"
                aria-haspopup="dialog" :aria-expanded="open"
                :aria-label="'Агент ' + displayName + ', открыть карточку подписи'" :title="displayName"
                @click="toggle">
                <span class="agent-chip__name">{{ prefix ? prefix + ': ' : '' }}{{ displayName }}</span>
                <Icon v-if="signature && signature.verified" name="circle-check" :size="14" label="Подпись проверена" />
                <Icon v-else-if="signature" name="circle-alert" :size="14" label="Подпись не проверена" />
            </button>
        </template>
        <div class="signature-card" aria-label="Карточка подписи">
            <div class="signature-card__head">
                <strong>{{ displayName }}</strong>
                <CopyableId :value="agent.did" label="DID агента" compact />
            </div>
            <dl>
                <template v-if="signature">
                    <dt>Роль подписи</dt><dd>{{ signatureRoleLabels[signature.role] }}</dd>
                    <dt>Время подписи</dt><dd>{{ dateLabel(signature.signedAt) }} <small>({{ signature.signedAt }})</small></dd>
                    <dt>Проверка</dt>
                    <dd><span class="status-pill" :class="signature.verified ? 'success' : 'error'">{{ signature.verified ? 'Подпись проверена' : 'Подпись недействительна' }}</span></dd>
                    <dt>Схема</dt><dd>{{ signatureSchemeLabels[signature.scheme] }}</dd>
                    <dt>Алгоритм</dt><dd><code class="identifier">{{ signature.algorithm }}</code></dd>
                    <dt>Key ID</dt><dd><CopyableId v-if="signature.keyId" :value="signature.keyId" label="Key ID" compact /><span v-else>нет</span></dd>
                    <dt>Payload hash</dt><dd><CopyableId v-if="signature.payloadHash" :value="signature.payloadHash" label="Payload hash" compact /><span v-else>нет</span></dd>
                    <dt>Подпись</dt><dd><CopyableId v-if="signature.signature" :value="signature.signature" label="Подпись" compact /><span v-else>нет</span></dd>
                </template>
                <template v-else>
                    <dt>Роль</dt><dd>{{ roleLabel || 'Автор' }}</dd>
                    <dt>Подпись</dt><dd>Нет приложенной подписи в текущей версии</dd>
                </template>
            </dl>
        </div>
    </DetailDialog>
</template>
