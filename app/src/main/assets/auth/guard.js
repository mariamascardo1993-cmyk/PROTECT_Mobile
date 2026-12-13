(function () {
    'use strict';
    const scriptUrl = document.currentScript.src;
    const startupUrl = new URL('../mobileapp/startup.html', scriptUrl);
    const signInUrl = new URL('../signin/sign-in.html', scriptUrl).href;
    const profileUrl = new URL('../profile/profile.html', scriptUrl).href;
    const mobileUrl = new URL('../mobileapp/mobile.html', scriptUrl);
    const inMobileApp = location.pathname.startsWith(new URL('./', mobileUrl).pathname);
    const auth = window.ProtectAuth;
    let accountControlsReady = false;
    let signingOut = false;

    function redirect(reason) {
        const destination = new URL(inMobileApp ? startupUrl : signInUrl);
        if (reason) destination.searchParams.set('auth_error', reason);
        location.replace(destination.href);
    }
    function bindSignOut(button, status) {
        const label = button.textContent;
        button.addEventListener('click', async () => {
            if (signingOut) return;
            signingOut = true;
            status.textContent = '';
            button.disabled = true;
            button.textContent = 'Logging out...';
            try {
                const { error } = await auth.client.auth.signOut({ scope: 'local' });
                if (error) throw error;
                try {
                    sessionStorage.removeItem('protect-demo-records-v1');
                    sessionStorage.removeItem('protect-records-v2');
                    sessionStorage.removeItem('protect-walk-ins-v1');
                } catch (error) { /* Browser storage is optional. */ }
                redirect();
            } catch (error) {
                status.textContent = 'Sign-out failed. Check your connection and try again.';
                signingOut = false;
                button.disabled = false;
                button.textContent = label;
            }
        });
    }

    function setupAccountControls() {
        if (accountControlsReady) return;
        accountControlsReady = true;
        const profileSignOut = document.querySelector('[data-profile-sign-out]');
        const footer = document.querySelector('.sidebar-footer');
        const account = footer?.querySelector('.officer');
        if (account) {
            const link = document.createElement('a');
            link.className = account.className;
            link.href = profileUrl;
            link.setAttribute('aria-label', 'My profile');
            if (profileSignOut) link.setAttribute('aria-current', 'page');
            link.append(...account.childNodes);
            account.replaceWith(link);
        }

        const navigation = document.querySelector('.navigation');
        if (navigation) {
            const link = document.createElement('a');
            const mobile = window.matchMedia('(max-width: 650px)');
            link.className = 'nav-link';
            link.href = profileUrl;
            link.textContent = 'My profile';
            if (profileSignOut) link.setAttribute('aria-current', 'page');
            const update = () => { link.style.display = mobile.matches ? '' : 'none'; };
            update();
            mobile.addEventListener('change', update);
            navigation.append(link);
        }

        if (profileSignOut) {
            bindSignOut(profileSignOut, document.querySelector('[data-sign-out-error]'));
        } else if (footer) {
            const status = document.createElement('p');
            status.setAttribute('role', 'alert');
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = 'Sign out';
            button.className = 'nav-link';
            bindSignOut(button, status);
            footer.append(button, status);
        }
    }

    async function verifyAccount() {
        const { data, error } = await auth.client.auth.getUser();
        if (error?.name === 'AuthSessionMissingError') return { reason: '' };
        if (error || !data.user) return { reason: 'session' };
        const { data: profile, error: profileError } = await auth.client
            .from('official_profiles').select('role,is_active').eq('id', data.user.id).maybeSingle();
        if (profileError) return { reason: 'connection' };
        return { user: data.user, profile };
    }

    async function check() {
        if (!auth || auth.error || !auth.client) { redirect('configuration'); return; }
        let startupTimer;
        try {
            const verification = verifyAccount();
            const { user, profile, reason } = inMobileApp
                ? await Promise.race([verification, new Promise(resolve => {
                    startupTimer = setTimeout(() => resolve({ reason: 'connection' }), 12000);
                })])
                : await verification;
            if (!user) { redirect(reason); return; }
            if (profile?.role === 'mobile_walk_ins' && !inMobileApp) {
                location.replace(mobileUrl.href);
                return;
            }
            window.ProtectCurrentUser = user;
            window.ProtectCurrentProfile = profile;
            const email = user.email || 'Signed-in account';
            document.querySelectorAll('.officer-name, [data-account-email]').forEach(name => {
                name.textContent = email;
            });
            const avatar = document.querySelector('.avatar');
            if (avatar) avatar.textContent = email.slice(0, 2).toUpperCase();
            setupAccountControls();
            if (!inMobileApp && window.ProtectStore) {
                await window.ProtectStore.refresh();
                if (window.ProtectStore.error) {
                    const message = document.createElement('p');
                    message.setAttribute('role', 'alert');
                    message.textContent = 'Could not load case data from Supabase. Check your connection and database setup, then reload.';
                    (document.querySelector('main') || document.body).prepend(message);
                }
            }
            window.dispatchEvent(new Event('protect-auth-ready'));
            document.documentElement.classList.remove('auth-pending');
        } catch (error) {
            redirect('connection');
        } finally {
            clearTimeout(startupTimer);
        }
    }
    if (auth && auth.client) {
        auth.client.auth.onAuthStateChange(event => {
            if (event === 'SIGNED_OUT') redirect();
        });
    }
    window.addEventListener('pageshow', event => {
        if (!event.persisted) return;
        document.documentElement.classList.add('auth-pending');
        if (window.ProtectStore && !inMobileApp) location.reload();
        else check();
    });
    check();
})();
