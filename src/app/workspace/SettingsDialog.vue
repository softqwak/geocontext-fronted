<script setup lang="ts">
import { ref, watch } from 'vue';
import { NButton, NModal } from 'naive-ui';
import Icon from '../../shared/Icon.vue';
import {
    colorPresets, diagnosticsTabs, resetSettings, settings, sortOptions,
    type ListView, type ThemeMode,
} from '../../shared/settings.ts';

const show = defineModel<boolean>('show', { default: false });
const emit = defineEmits<{ resetLayout: [] }>();
const hexDraft = ref(settings.primary);
const themes: { value: ThemeMode; label: string; icon: 'sun' | 'moon' | 'monitor' }[] = [
    { value: 'light', label: 'Светлая', icon: 'sun' },
    { value: 'dark', label: 'Тёмная', icon: 'moon' },
    { value: 'system', label: 'Системная', icon: 'monitor' },
];
const densities: { value: 0 | 1 | 2; label: string }[] = [
    { value: 0, label: 'Компактно' }, { value: 1, label: 'Комфортно' }, { value: 2, label: 'Увеличено' },
];
const views: { value: ListView; label: string }[] = [
    { value: 'auto', label: 'Автоматически' }, { value: 'table', label: 'Таблица' }, { value: 'cards', label: 'Карточки' },
];
watch(() => settings.primary, value => { hexDraft.value = value; });
function setHex() {
    const value = hexDraft.value.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(value)) settings.primary = value;
    else hexDraft.value = settings.primary;
}
function reset() {
    resetSettings();
    emit('resetLayout');
}
</script>

<template>
    <n-modal v-model:show="show" preset="card" title="Настройки" class="settings-dialog"
        style="width:min(660px,96vw)">
        <div class="settings-body">
            <p class="settings-note">Изменения применяются сразу и сохраняются в этом браузере.</p>

            <details open class="settings-section">
                <summary>Оформление</summary>
                <div class="settings-grid">
                    <div class="setting-row">
                        <span class="setting-label">Тема</span>
                        <div class="setting-control segmented">
                            <button v-for="item in themes" :key="item.value" :aria-pressed="settings.theme === item.value"
                                @click="settings.theme = item.value">
                                <Icon :name="item.icon" />{{ item.label }}
                            </button>
                        </div>
                    </div>
                    <div class="setting-row">
                        <span class="setting-label">Основной цвет</span>
                        <div class="setting-control palette-row">
                            <div class="swatches">
                                <button v-for="color in colorPresets" :key="color.id" class="swatch"
                                    :class="{ chosen: settings.primary === color.value }"
                                    :style="{ background: color.value }" :title="color.label"
                                    :aria-label="'Цвет: ' + color.label" :aria-pressed="settings.primary === color.value"
                                    @click="settings.primary = color.value">
                                    <Icon v-if="settings.primary === color.value" name="check" :size="14" />
                                </button>
                            </div>
                            <div class="custom-color">
                                <input type="color" :value="settings.primary" aria-label="Свой основной цвет"
                                    @input="settings.primary = ($event.target as HTMLInputElement).value" />
                                <input class="hex-input" :value="hexDraft" aria-label="Код основного цвета" maxlength="7"
                                    @input="hexDraft = ($event.target as HTMLInputElement).value" @change="setHex"
                                    @keydown.enter="setHex" />
                            </div>
                        </div>
                    </div>
                    <div class="setting-row">
                        <span class="setting-label">Плотность</span>
                        <div class="setting-control segmented">
                            <button v-for="item in densities" :key="item.value"
                                :aria-pressed="settings.density === item.value" @click="settings.density = item.value">
                                {{ item.label }}
                            </button>
                        </div>
                    </div>
                    <label class="setting-row">
                        <span class="setting-label">Размер текста</span>
                        <span class="setting-control range-control">
                            <input v-model.number="settings.fontSize" type="range" min="11" max="18" step="1"
                                aria-label="Размер текста" />
                            <output>{{ settings.fontSize }} px</output>
                        </span>
                    </label>
                    <label class="setting-row">
                        <span class="setting-label">Скругление углов</span>
                        <span class="setting-control range-control">
                            <input v-model.number="settings.radius" type="range" min="0" max="10" step="1"
                                aria-label="Скругление углов" />
                            <output>{{ settings.radius }} px</output>
                        </span>
                    </label>
                    <label class="setting-row check-row">
                        <span class="setting-label">Текстовые подписи на панели инструментов</span>
                        <input v-model="settings.toolbarLabels" type="checkbox" />
                    </label>
                    <label class="setting-row check-row">
                        <span class="setting-label">Уменьшить анимацию</span>
                        <input v-model="settings.reducedMotion" type="checkbox" />
                    </label>
                </div>
            </details>

            <details open class="settings-section">
                <summary>Компоновка</summary>
                <div class="settings-grid">
                    <label class="setting-row check-row">
                        <span class="setting-label">Показывать проводник слева</span>
                        <input v-model="settings.left" type="checkbox" />
                    </label>
                    <label class="setting-row check-row">
                        <span class="setting-label">Показывать свойства справа</span>
                        <input v-model="settings.right" type="checkbox" />
                    </label>
                    <label class="setting-row check-row">
                        <span class="setting-label">Показывать диагностику снизу</span>
                        <input v-model="settings.bottom" type="checkbox" />
                    </label>
                    <label class="setting-row">
                        <span class="setting-label">Ширина проводника</span>
                        <span class="setting-control range-control">
                            <input v-model.number="settings.width" type="range" min="210" max="480" step="2"
                                aria-label="Ширина проводника" />
                            <output>{{ settings.width }} px</output>
                        </span>
                    </label>
                    <label class="setting-row">
                        <span class="setting-label">Ширина свойств</span>
                        <span class="setting-control range-control">
                            <input v-model.number="settings.inspector" type="range" min="235" max="480" step="2"
                                aria-label="Ширина свойств" />
                            <output>{{ settings.inspector }} px</output>
                        </span>
                    </label>
                    <label class="setting-row">
                        <span class="setting-label">Высота диагностики</span>
                        <span class="setting-control range-control">
                            <input v-model.number="settings.height" type="range" min="85" max="360" step="5"
                                aria-label="Высота диагностики" />
                            <output>{{ settings.height }} px</output>
                        </span>
                    </label>
                    <div class="setting-row">
                        <span class="setting-label">Расположение панелей</span>
                        <div class="setting-control">
                            <n-button size="small" @click="emit('resetLayout')">
                                <template #icon><Icon name="rotate-ccw" /></template>
                                Сбросить
                            </n-button>
                        </div>
                    </div>
                </div>
            </details>

            <details open class="settings-section">
                <summary>Работа</summary>
                <div class="settings-grid">
                    <label class="setting-row">
                        <span class="setting-label">Вид списка исследований</span>
                        <span class="setting-control">
                            <select v-model="settings.listView" aria-label="Вид списка исследований">
                                <option v-for="item in views" :key="item.value" :value="item.value">{{ item.label }}</option>
                            </select>
                        </span>
                    </label>
                    <label class="setting-row">
                        <span class="setting-label">Сортировка по умолчанию</span>
                        <span class="setting-control">
                            <select v-model="settings.defaultSort" aria-label="Сортировка по умолчанию">
                                <option v-for="item in sortOptions" :key="item" :value="item">{{ item }}</option>
                            </select>
                        </span>
                    </label>
                    <label class="setting-row check-row">
                        <span class="setting-label">Сортировать по убыванию</span>
                        <input v-model="settings.sortDescending" type="checkbox" />
                    </label>
                    <label class="setting-row">
                        <span class="setting-label">Задержка автосохранения</span>
                        <span class="setting-control">
                            <select v-model.number="settings.autosaveDelay" aria-label="Задержка автосохранения">
                                <option :value="200">200 мс</option>
                                <option :value="400">400 мс</option>
                                <option :value="800">800 мс</option>
                            </select>
                        </span>
                    </label>
                    <label class="setting-row">
                        <span class="setting-label">Раздел диагностики</span>
                        <span class="setting-control">
                            <select v-model="settings.diagnosticsTab" aria-label="Раздел диагностики">
                                <option v-for="item in diagnosticsTabs" :key="item" :value="item">{{ item }}</option>
                            </select>
                        </span>
                    </label>
                    <label class="setting-row check-row">
                        <span class="setting-label">Показывать команды быстрого доступа</span>
                        <input v-model="settings.showQuick" type="checkbox" />
                    </label>
                    <label class="setting-row check-row">
                        <span class="setting-label">Показывать строку состояния</span>
                        <input v-model="settings.showStatus" type="checkbox" />
                    </label>
                    <label class="setting-row check-row">
                        <span class="setting-label">Открывать диагностику при ошибке</span>
                        <input v-model="settings.autoOpenDiagnostics" type="checkbox" />
                    </label>
                </div>
            </details>

            <footer class="settings-actions">
                <span class="settings-status"><Icon name="check" :size="14" />Настройки сохранены</span>
                <n-button @click="reset">Сбросить настройки</n-button>
                <n-button type="primary" @click="show = false">Сохранить</n-button>
            </footer>
        </div>
    </n-modal>
</template>
