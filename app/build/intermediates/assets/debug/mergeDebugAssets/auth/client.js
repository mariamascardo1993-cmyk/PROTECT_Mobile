(function () {
    'use strict';
    const config = window.PROTECT_SUPABASE || {};
    let error = '';
    let client = null;
    let setRememberMe;
    let hasRememberedSession;
    if (!['http:', 'https:'].includes(location.protocol)) {
        error = 'Open this website using Live Server or a local HTTP server, not by double-clicking the HTML file.';
    } else if (!config.url || config.url.includes('PASTE_') || !config.publishableKey || config.publishableKey.includes('PASTE_')) {
        error = 'Supabase setup is incomplete. Add your Project URL and publishable key in auth/config.js.';
    } else if (!config.publishableKey.startsWith('sb_publishable_') && !config.publishableKey.startsWith('eyJ')) {
        error = 'Use a valid Supabase publishable or anon key. Never use a secret or service_role key.';
    } else if (!window.supabase) {
        error = 'The Supabase library could not load. Check your internet connection and reload.';
    } else {
        try {
            const url = new URL(config.url);
            if (url.protocol !== 'https:') throw new Error('Project URL must start with https://');
            const androidApp = location.hostname === 'appassets.androidplatform.net';
            const storageKey = androidApp
                ? 'protect-android-auth-v1'
                : `sb-${url.hostname.split('.')[0]}-auth-token`;
            let rememberMe;
            const storage = {
                getItem(key) {
                    return sessionStorage.getItem(key) ?? localStorage.getItem(key);
                },
                setItem(key, value) {
                    const persistent = rememberMe ?? (localStorage.getItem(storageKey) !== null
                        || (!androidApp && sessionStorage.getItem(storageKey) === null));
                    const target = persistent ? localStorage : sessionStorage;
                    const other = persistent ? sessionStorage : localStorage;
                    target.setItem(key, value);
                    other.removeItem(key);
                },
                removeItem(key) {
                    sessionStorage.removeItem(key);
                    localStorage.removeItem(key);
                }
            };
            setRememberMe = checked => { rememberMe = checked; };
            hasRememberedSession = () => localStorage.getItem(storageKey) !== null;
            client = window.supabase.createClient(config.url, config.publishableKey, {
                auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey, storage }
            });
        } catch (failure) {
            error = 'Check the Project URL and publishable key in auth/config.js.';
        }
    }
    window.ProtectAuth = { client, error, setRememberMe, hasRememberedSession };
})();
