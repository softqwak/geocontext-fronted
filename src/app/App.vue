<script setup lang="ts">
import { defineAsyncComponent, ref } from 'vue';
import { NConfigProvider, darkTheme, ruRU } from 'naive-ui';
import type { GeoContextApi } from '../api/api.ts';
import type { ResearchApi } from '../api/research-model.ts';
import { sessionCapabilities } from '../api/contract.ts';
import { useAppearance } from '../shared/settings.ts';
import LoginView from '../features/session/LoginView.vue';
import { useSession } from '../features/session/useSession.ts';

const Workspace = defineAsyncComponent(() => import('./workspace/Workspace.vue'));

const props = defineProps<{ api: GeoContextApi; researchApi: ResearchApi; demo: boolean }>();
const { resolvedTheme, themeOverrides: theme } = useAppearance();
const sessionState = useSession(props);
const {
    session, setSession, loadingSession, agents, sessionError, actionError, agentUrl, agentError,
    busy, checkSession, signIn, signInWithUrl, signOut,
} = sessionState;
const workspace = ref<InstanceType<typeof Workspace>>();

function setAgentUrl(value: string) {
    agentUrl.value = value;
}

async function handleSignOut() {
    await signOut(() => workspace.value ? workspace.value.canLeave() : true);
}
</script>

<template>
    <n-config-provider :theme="resolvedTheme === 'dark' ? darkTheme : null" :theme-overrides="theme" :locale="ruRU">
        <a class="skip" href="#content">Перейти к содержимому</a>
        <Workspace v-if="session" ref="workspace" :api="api" :research-api="researchApi" :demo="demo" :agent="session.agent.name"
            :capabilities="sessionCapabilities(session)" :busy="busy" :error="actionError"
            @expired="setSession(null)" @logout="handleSignOut" />
        <LoginView v-else :demo="demo" :loading-session="loadingSession" :session-error="sessionError"
            :action-error="actionError" :busy="busy" :agents="agents" :agent-url="agentUrl" :agent-error="agentError"
            @update:agent-url="setAgentUrl" @retry="checkSession" @sign-in="signIn" @sign-in-with-url="signInWithUrl" />
    </n-config-provider>
</template>
