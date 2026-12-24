<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { NButton } from 'naive-ui';
import Icon from '../../shared/Icon.vue';
import {
    colorPresets, diagnosticsTabs, resetSettings, settings, sortOptions,
    type ListView, type ThemeMode,
} from '../../shared/settings.ts';

const emit = defineEmits<{ resetLayout: [] }>();
const hexDraft = ref(settings.primary);
const themes: { value: ThemeMode; label: string; hint: string; icon: 'sun' | 'moon' | 'monitor' }[] = [
    { value: 'light', label: 'Светлая', hint: 'Для дневной работы', icon: 'sun' },
    { value: 'dark', label: 'Тёмная', hint: 'Меньше нагрузки на глаза', icon: 'moon' },
    { value: 'system', label: 'Системная', hint: 'Как в настройках устройства', icon: 'monitor' },
];
const densities: { value: 0 | 1 | 2; label: string; hint: string }[] = [
    { value: 0, label: 'Компактно', hint: 'Больше на экране' },
    { value: 1, label: 'Комфортно', hint: 'Баланс' },
    { value: 2, label: 'Увеличено', hint: 'Крупнее элементы' },
];
const views: { value: ListView; label: string }[] = [
    { value: 'auto', label: 'Автоматически' }, { value: 'table', label: 'Таблица' }, { value: 'cards', label: 'Карточки' },
];
const activeTheme = computed(() => themes.find(item => item.value === settings.theme) ?? themes[2]);
const activeDensity = computed(() => densities.find(item => item.value === settings.density) ?? densities[0]);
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
    <div class="settings-page">
        <div class="settings-page__inner">
            <header class="settings-page__header">
                <div>
                    <span class="settings-page__eyebrow">Оформление и рабочее место</span>
                    <h1>Настройки</h1>
                    <p>Выберите тему, цвет и удобное расположение панелей. Изменения применяются сразу и сохраняются автоматически.</p>
                </div>
                <router-link to="/" class="small-btn">
                    <Icon name="chevron-left" :size="13" />К исследованиям
                </router-link>
            </header>

            <div class="settings-layout">
                <div class="settings-main">
                    <section class="settings-card" aria-labelledby="settings-look-title">
                        <div class="settings-card__head">
                            <div>
                                <h2 id="settings-look-title">Оформление</h2>
                                <p>Главное, что меняет внешний вид кабинета.</p>
                            </div>
                        </div>

                        <div class="settings-field">
                            <div class="settings-field__label">
                                <strong>Тема</strong>
                                <small>Сейчас: {{ activeTheme.label.toLowerCase() }}</small>
                            </div>
                            <div class="theme-options" role="group" aria-label="Тема интерфейса">
                                <button v-for="item in themes" :key="item.value" type="button"
                                    class="theme-option" :class="{ chosen: settings.theme === item.value }"
                                    :aria-pressed="settings.theme === item.value" @click="settings.theme = item.value">
                                    <span class="theme-option__icon"><Icon :name="item.icon" :size="18" /></span>
                                    <span class="theme-option__text">
                                        <strong>{{ item.label }}</strong>
                                        <small>{{ item.hint }}</small>
                                    </span>
                                    <Icon v-if="settings.theme === item.value" name="check" :size="15" />
                                </button>
                            </div>
                        </div>

                        <div class="settings-field">
                            <div class="settings-field__label">
                                <strong>Основной цвет</strong>
                                <small>Кнопки, ссылки и активные элементы</small>
                            </div>
                            <div class="accent-options">
                                <div class="swatches" role="group" aria-label="Основной цвет">
                                    <button v-for="color in colorPresets" :key="color.id" type="button" class="swatch"
                                        :class="{ chosen: settings.primary === color.value }"
                                        :style="{ background: color.value }" :title="color.label"
                                        :aria-label="'Цвет: ' + color.label" :aria-pressed="settings.primary === color.value"
                                        @click="settings.primary = color.value">
                                        <Icon v-if="settings.primary === color.value" name="check" :size="14" />
                                    </button>
                                </div>
                                <label class="accent-custom" title="Выбрать свой цвет">
                                    <input type="color" :value="settings.primary" aria-label="Свой основной цвет"
                                        @input="settings.primary = ($event.target as HTMLInputElement).value" />
                                    <span>Свой цвет</span>
                                </label>
                            </div>
                        </div>

                        <div class="settings-field">
                            <div class="settings-field__label">
                                <strong>Плотность</strong>
                                <small>Сейчас: {{ activeDensity.label.toLowerCase() }}</small>
                            </div>
                            <div class="density-options" role="group" aria-label="Плотность интерфейса">
                                <button v-for="item in densities" :key="item.value" type="button"
                                    class="density-option" :class="{ chosen: settings.density === item.value }"
                                    :aria-pressed="settings.density === item.value" @click="settings.density = item.value">
                                    <strong>{{ item.label }}</strong>
                                    <small>{{ item.hint }}</small>
                                </button>
                            </div>
                        </div>
                    </section>

                    <section class="settings-card" aria-labelledby="settings-layout-title">
                        <div class="settings-card__head">
                            <div>
                                <h2 id="settings-layout-title">Рабочее пространство</h2>
                                <p>Лишние панели можно скрыть. Их всегда можно вернуть.</p>
                            </div>
                            <n-button size="small" @click="emit('resetLayout')">
                                <template #icon><Icon name="rotate-ccw" /></template>
                                Сбросить панели
                            </n-button>
                        </div>

                        <div class="switch-list">
                            <label class="switch-row">
                                <span>
                                    <strong>Проводник слева</strong>
                                    <small>Дерево исследований и материалов</small>
                                </span>
                                <span class="switch"><input v-model="settings.left" type="checkbox" /><i></i></span>
                            </label>
                            <label class="switch-row">
                                <span>
                                    <strong>Свойства справа</strong>
                                    <small>Подробности выбранного объекта</small>
                                </span>
                                <span class="switch"><input v-model="settings.right" type="checkbox" /><i></i></span>
                            </label>
                            <label class="switch-row">
                                <span>
                                    <strong>Диагностика снизу</strong>
                                    <small>Журнал, запуски и ошибки</small>
                                </span>
                                <span class="switch"><input v-model="settings.bottom" type="checkbox" /><i></i></span>
                            </label>
                        </div>
                    </section>

                    <details class="settings-advanced">
                        <summary>
                            <span>
                                <strong>Дополнительные настройки</strong>
                                <small>Размеры, поведение списков и диагностика</small>
                            </span>
                            <Icon name="chevron-down" :size="16" />
                        </summary>
                        <div class="settings-advanced__body">
                            <div class="settings-field">
                                <label class="settings-field__label" for="setting-font-size">
                                    <strong>Размер текста</strong>
                                    <small>{{ settings.fontSize }} px</small>
                                </label>
                                <input id="setting-font-size" v-model.number="settings.fontSize" class="settings-range"
                                    type="range" min="11" max="18" step="1" aria-label="Размер текста" />
                            </div>

                            <div class="settings-field">
                                <label class="settings-field__label" for="setting-radius">
                                    <strong>Скругление углов</strong>
                                    <small>{{ settings.radius }} px</small>
                                </label>
                                <input id="setting-radius" v-model.number="settings.radius" class="settings-range"
                                    type="range" min="0" max="10" step="1" aria-label="Скругление углов" />
                            </div>

                            <div class="settings-grid-2">
                                <label class="settings-select">
                                    <span>Вид списка исследований</span>
                                    <select v-model="settings.listView" aria-label="Вид списка исследований">
                                        <option v-for="item in views" :key="item.value" :value="item.value">{{ item.label }}</option>
                                    </select>
                                </label>
                                <label class="settings-select">
                                    <span>Сортировка по умолчанию</span>
                                    <select v-model="settings.defaultSort" aria-label="Сортировка по умолчанию">
                                        <option v-for="item in sortOptions" :key="item" :value="item">{{ item }}</option>
                                    </select>
                                </label>
                                <label class="settings-select">
                                    <span>Раздел диагностики</span>
                                    <select v-model="settings.diagnosticsTab" aria-label="Раздел диагностики">
                                        <option v-for="item in diagnosticsTabs" :key="item" :value="item">{{ item }}</option>
                                    </select>
                                </label>
                                <label class="settings-select">
                                    <span>Ширина проводника</span>
                                    <span class="settings-select__range">
                                        <input v-model.number="settings.width" class="settings-range" type="range"
                                            min="210" max="480" step="2" aria-label="Ширина проводника" />
                                        <output>{{ settings.width }} px</output>
                                    </span>
                                </label>
                                <label class="settings-select">
                                    <span>Ширина свойств</span>
                                    <span class="settings-select__range">
                                        <input v-model.number="settings.inspector" class="settings-range" type="range"
                                            min="235" max="480" step="2" aria-label="Ширина свойств" />
                                        <output>{{ settings.inspector }} px</output>
                                    </span>
                                </label>
                                <label class="settings-select">
                                    <span>Высота диагностики</span>
                                    <span class="settings-select__range">
                                        <input v-model.number="settings.height" class="settings-range" type="range"
                                            min="85" max="360" step="5" aria-label="Высота диагностики" />
                                        <output>{{ settings.height }} px</output>
                                    </span>
                                </label>
                            </div>

                            <div class="switch-list switch-list--compact">
                                <label class="switch-row">
                                    <span><strong>Сортировать по убыванию</strong><small>Сначала новые и большие значения</small></span>
                                    <span class="switch"><input v-model="settings.sortDescending" type="checkbox" /><i></i></span>
                                </label>
                                <label class="switch-row">
                                    <span><strong>Текстовые подписи на панели инструментов</strong><small>Показывать названия рядом со значками</small></span>
                                    <span class="switch"><input v-model="settings.toolbarLabels" type="checkbox" /><i></i></span>
                                </label>
                                <label class="switch-row">
                                    <span><strong>Команды быстрого доступа</strong><small>Дополнительная строка под меню</small></span>
                                    <span class="switch"><input v-model="settings.showQuick" type="checkbox" /><i></i></span>
                                </label>
                                <label class="switch-row">
                                    <span><strong>Строка состояния</strong><small>Подключение и активный объект внизу</small></span>
                                    <span class="switch"><input v-model="settings.showStatus" type="checkbox" /><i></i></span>
                                </label>
                                <label class="switch-row">
                                    <span><strong>Открывать диагностику при ошибке</strong><small>Показывать журнал сразу при сбое</small></span>
                                    <span class="switch"><input v-model="settings.autoOpenDiagnostics" type="checkbox" /><i></i></span>
                                </label>
                                <label class="switch-row">
                                    <span><strong>Уменьшить анимацию</strong><small>Отключить плавные переходы</small></span>
                                    <span class="switch"><input v-model="settings.reducedMotion" type="checkbox" /><i></i></span>
                                </label>
                            </div>
                        </div>
                    </details>
                </div>

                <aside class="settings-preview" aria-label="Предпросмотр оформления">
                    <span class="settings-preview__label">Предпросмотр</span>
                    <div class="preview-window">
                        <div class="preview-window__bar">
                            <span class="preview-window__logo"><Icon name="layers" :size="14" /></span>
                            <span class="preview-window__brand">Геоконтекст</span>
                            <span class="preview-window__pill">Демо</span>
                        </div>
                        <div class="preview-window__body">
                            <strong>Исследования</strong>
                            <p>Вопросы, источники и проверяемые ответы.</p>
                            <div class="preview-window__card">
                                <div>
                                    <strong>Границы зелёной зоны</strong>
                                    <small>Вопросов: 3, материалов: 4</small>
                                </div>
                                <span class="preview-window__action">
                                    <Icon name="search" :size="12" />Открыть ответ
                                </span>
                            </div>
                            <div class="preview-window__card preview-window__card--muted">
                                <div>
                                    <strong>Участок у городского парка</strong>
                                    <small>Черновик исследования</small>
                                </div>
                                <span class="preview-window__tag">Без результата</span>
                            </div>
                        </div>
                    </div>
                    <p class="settings-preview__hint">
                        Тема, цвет и плотность сразу применяются к рабочему окну и этому предпросмотру.
                    </p>
                </aside>
            </div>

            <footer class="settings-page__footer">
                <span class="settings-status"><Icon name="check" :size="14" />Изменения сохраняются автоматически</span>
                <n-button @click="reset">Сбросить все настройки</n-button>
            </footer>
        </div>
    </div>
</template>
