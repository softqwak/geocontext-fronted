import { createApp } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';
import { createHttpApi } from '../api/api.ts';
import { createHttpResearchApi } from '../api/research-http.ts';
import App from './App.vue';
import '../shared/style.css';
import '../shared/research.css';

const router = createRouter({
    history: createWebHistory(),
    routes: [
        { path: '/', name: 'home', component: App, meta: { title: 'Главная' } },
        { path: '/login', name: 'login', component: App, meta: { title: 'Вход' } },
        { path: '/auth/callback', name: 'authCallback', component: App, meta: { title: 'Вход' } },
        { path: '/research', name: 'researches', component: App, meta: { title: 'Исследования' } },
        { path: '/research/new', name: 'form', component: App, meta: { title: 'Новое исследование' } },
        { path: '/research/:id', name: 'editor', component: App, meta: { title: 'Исследование' } },
        { path: '/map/:id', name: 'map', component: App },
        { path: '/document/:id/:version', name: 'document', component: App },
        { path: '/material/:id/:version', name: 'material', component: App, meta: { title: 'Материал' } },
        { path: '/settings', name: 'settings', component: App, meta: { title: 'Настройки' } },
        { path: '/result/:id/:run', name: 'result', component: App, meta: { title: 'Результат запуска' } },
        { path: '/result/:id/:run/statement', name: 'resultStatement', component: App, meta: { title: 'Утверждение' } },
        { path: '/statement/:id/:version?', name: 'statement', component: App, meta: { title: 'Утверждение' } },
        { path: '/library', name: 'library', component: App, meta: { title: 'Библиотека' } },
        { path: '/explorer', name: 'explorer', component: App, meta: { title: 'Проводник' } },
        { path: '/properties', name: 'properties', component: App, meta: { title: 'Свойства' } },
        { path: '/diagnostics', name: 'diagnostics', component: App, meta: { title: 'Диагностика' } },
        { path: '/account', name: 'account', component: App, meta: { title: 'Личный кабинет' } },
        { path: '/reports/demo-run', name: 'report', component: App, meta: { title: 'Результат запуска' } },
        { path: '/:rest(.*)*', name: 'missing', component: App, meta: { title: 'Страница не найдена' } },
    ],
});

async function start() {
    const api = __DEMO__ ? (await import('../api/demo/demo-api.ts')).createDemoApi() : createHttpApi();
    const researchApi = __DEMO__
        ? (await import('../api/demo/research-demo.ts')).createDemoResearchApi(api)
        : createHttpResearchApi();
    const app = createApp(App, { api, researchApi, demo: __DEMO__ }).use(router);
    await router.isReady();
    app.mount('#app');
}

void start();
