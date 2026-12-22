<script setup lang="ts">
import { computed } from 'vue';
import { NAlert, NCheckbox, NFormItem, NInput, NInputNumber, NSelect } from 'naive-ui';
import { supportedField } from '../../../api/contract.ts';
import type { FieldValue, FormDefinition } from '../../../api/contract.ts';

const props = defineProps<{ definition: FormDefinition; prefix: number }>();
const values = defineModel<Map<string, FieldValue>>({ required: true });
const fields = computed(() => props.definition.fields.map(field => ({
    field, supported: supportedField(field),
})));

function update(id: string, value: FieldValue) {
    values.value = new Map(values.value).set(id, value);
}
</script>

<template>
    <div class="schema-fields">
        <template v-for="({ field, supported }, index) in fields" :key="field.id">
            <n-alert v-if="!supported" :type="field.required ? 'warning' : 'info'" :title="field.label">
                Это поле требует более новой версии клиента.
            </n-alert>
            <n-form-item v-else :show-feedback="false" :label="field.label" :required="field.required"
                :label-props="{ for: 'schema-field-' + index + '-' + prefix }">
                <div class="field-control">
                    <n-input v-if="supported.kind === 'text' || supported.kind === 'textarea'"
                        :type="supported.kind === 'text' ? 'text' : 'textarea'"
                        :input-props="{ id: 'schema-field-' + index + '-' + prefix }"
                        :value="String(values.get(field.id) ?? '')" @update:value="update(field.id, $event)" />
                    <n-input-number v-else-if="supported.kind === 'number'"
                        :input-props="{ id: 'schema-field-' + index + '-' + prefix }"
                        :value="Number(values.get(field.id)) || (values.get(field.id) === 0 ? 0 : null)"
                        @update:value="update(field.id, $event)" />
                    <n-checkbox v-else-if="supported.kind === 'boolean'"
                        :aria-label="field.label" :checked="values.get(field.id) === true"
                        @update:checked="update(field.id, $event)" />
                    <n-select v-else-if="supported.kind === 'select'" :aria-label="field.label"
                        :options="supported.options" :value="String(values.get(field.id) ?? '') || null"
                        @update:value="update(field.id, $event)" />
                    <small v-if="field.help">{{ field.help }}</small>
                </div>
            </n-form-item>
        </template>
    </div>
</template>
