'use strict';

const startupStatus = document.getElementById('startup-status');
const auth = window.ProtectAuth;

async function openExistingSession() {
    if (!auth?.client || auth.error) {
        startupStatus.textContent = auth?.error || 'Authentication did not initialize. Reload this page and try again.';
        startupStatus.dataset.state = 'error';
        return;
    }

    try {
        if (new URLSearchParams(location.search).has('auth_error') || !auth.hasRememberedSession()) {
            startupStatus.textContent = 'Sign in with your official account to continue.';
            return;
        }
        const { data: sessionData, error: sessionError } = await auth.client.auth.getSession();
        if (sessionError) {
            startupStatus.textContent = 'Could not check your sign-in. You can sign in to continue.';
            startupStatus.dataset.state = 'error';
            return;
        }
        if (!sessionData.session) {
            startupStatus.textContent = 'Sign in with your official account to continue.';
            return;
        }

        const { data, error } = await auth.client.auth.getUser();
        if (error) {
            startupStatus.textContent = 'Could not check your sign-in. You can sign in to continue.';
            startupStatus.dataset.state = 'error';
            return;
        }
        if (data.user) {
            location.replace('mobile.html');
            return;
        }
        startupStatus.textContent = 'Sign in with your official account to continue.';
    } catch {
        startupStatus.textContent = 'Could not reach the sign-in service. Check your connection and try again.';
        startupStatus.dataset.state = 'error';
    }
}

openExistingSession();
