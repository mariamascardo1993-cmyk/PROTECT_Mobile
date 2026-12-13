'use strict';

const auth = window.ProtectAuth;
const form = document.getElementById('mobile-sign-in-form');
const status = document.getElementById('mobile-login-status');
const email = document.getElementById('mobile-email');
const remember = document.getElementById('mobile-remember');
const password = document.getElementById('mobile-password');
const submit = form.querySelector('[type="submit"]');
const forgotPassword = document.getElementById('forgot-mobile-password');
const togglePassword = document.getElementById('toggle-mobile-password');
let busy = false;

function message(text, state = '') {
    status.textContent = text;
    if (state) status.dataset.state = state;
    else delete status.dataset.state;
}

function ready() {
    if (!auth?.client || auth.error) {
        message(auth?.error || 'Authentication did not initialize. Reload this page and try again.', 'error');
        return false;
    }
    return true;
}

togglePassword.addEventListener('click', () => {
    const show = password.type === 'password';
    password.type = show ? 'text' : 'password';
    togglePassword.querySelector('.entry-sr-only').textContent = show ? 'Hide' : 'Show';
    togglePassword.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    togglePassword.setAttribute('aria-pressed', String(show));
});

form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !ready()) return;
    if (!email.value.trim() || !email.checkValidity()) {
        message('Enter a valid official email address.', 'error');
        email.focus();
        return;
    }
    if (!password.value) {
        message('Enter your password.', 'error');
        password.focus();
        return;
    }

    busy = true;
    submit.disabled = true;
    forgotPassword.disabled = true;
    remember.disabled = true;
    form.setAttribute('aria-busy', 'true');
    message('Signing in...');
    try {
        auth.setRememberMe(remember.checked);
        const { data, error } = await auth.client.auth.signInWithPassword({
            email: email.value.trim(),
            password: password.value
        });
        if (error) {
            if (error.code === 'email_not_confirmed') message('Confirm your email address before signing in.', 'error');
            else if (error.code === 'invalid_credentials') message('Email or password is incorrect. Check your details and try again.', 'error');
            else if (error.code === 'email_provider_disabled') message('Email and password sign-in is disabled. Contact your administrator.', 'error');
            else if (error.status === 429) message('Too many attempts. Wait a moment before trying again.', 'error');
            else message(`Could not sign in (${error.code || 'request_failed'}). Try again or contact your administrator.`, 'error');
            return;
        }
        if (!data.session) {
            message('No sign-in session was returned. Please try again.', 'error');
            return;
        }
        password.value = '';
        location.replace('mobile.html');
    } catch {
        message('Could not reach the sign-in service. Check your connection and try again.', 'error');
    } finally {
        busy = false;
        submit.disabled = false;
        forgotPassword.disabled = false;
        remember.disabled = false;
        form.removeAttribute('aria-busy');
    }
});

forgotPassword.addEventListener('click', async () => {
    if (busy || !ready()) return;
    if (!email.value.trim() || !email.checkValidity()) {
        message('Enter your official email address first, then select Forgot password.', 'error');
        email.focus();
        email.reportValidity();
        return;
    }

    busy = true;
    forgotPassword.disabled = true;
    submit.disabled = true;
    message('Requesting a password reset...');
    try {
        const redirectTo = new URL('../../signin/reset-password.html?app=mobile', location.href).href;
        const { error } = await auth.client.auth.resetPasswordForEmail(email.value.trim(), { redirectTo });
        if (error) message('Could not request a reset. Wait a moment and try again, or contact your administrator.', 'error');
        else message('If an eligible account exists, a reset email will be sent. Check your inbox and spam folder.', 'success');
    } catch {
        message('Could not reach the sign-in service. Check your connection and try again.', 'error');
    } finally {
        busy = false;
        forgotPassword.disabled = false;
        submit.disabled = false;
    }
});

if (auth?.error) message(auth.error, 'error');
else if (auth?.client) message('Ready to sign in with your PROTECT account.');
else message('Authentication did not initialize. Reload this page and try again.', 'error');
