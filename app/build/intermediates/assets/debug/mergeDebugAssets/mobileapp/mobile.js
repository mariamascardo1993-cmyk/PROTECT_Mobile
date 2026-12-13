'use strict';

const byId = id => document.getElementById(id);
const form = byId('visit-form');
const dialog = byId('add-dialog');
const otherPurpose = form.elements.otherPurpose;
const list = byId('visits');
const periods = {
    today: { length: 10, title: "Today's Walk-ins", count: 'count-today' },
    monthly: { length: 7, title: 'This Month’s Walk-ins', count: 'count-monthly' },
    yearly: { length: 4, title: 'This Year’s Walk-ins', count: 'count-yearly' }
};
let currentPeriod = 'today';

function renderWelcome() {
    const user = window.ProtectCurrentUser;
    const metadata = user?.user_metadata;
    const displayName = [metadata?.full_name, metadata?.name]
        .find(value => typeof value === 'string' && value.trim());
    const emailName = typeof user?.email === 'string' ? user.email.split('@')[0] : '';
    const name = displayName || emailName;
    const trimmedName = name.trim();
    const initials = trimmedName.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
    const greeting = byId('welcome-title');
    const given = [metadata?.given_name, metadata?.first_name].find(value => typeof value === 'string' && value.trim());
    const shortName = displayName
        ? displayName.trim().split(/\s+/).slice(0, 2).join(' ')
        : given?.trim() || trimmedName;
    greeting.textContent = shortName ? 'Good Day,' : 'Good Day!';
    if (shortName) {
        const nameLine = document.createElement('span');
        nameLine.textContent = shortName + '!';
        greeting.append(nameLine);
    }
    byId('profile-initial').textContent = initials || 'P';
}

window.addEventListener('protect-auth-ready', renderWelcome);

function element(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
}

function visitCard(visit) {
    const card = document.createElement('li');
    const initials = visit.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('');
    const badge = element('span', initials.toUpperCase(), 'initials');
    badge.setAttribute('aria-hidden', 'true');
    const details = document.createElement('div');
    const date = ProtectVisits.formatDate(visit.date);
    const when = visit.time ? date + ' · ' + ProtectVisits.formatTime(visit.time) : date;
    details.append(element('strong', visit.name), element('p', visit.purpose, 'visit-meta'),
        element('p', when, 'visit-meta'));
    if (visit.assigned_staff) {
        details.append(element('p', 'Assigned: ' + visit.assigned_staff, 'visit-meta visit-staff'));
    }
    if (visit.notes) details.append(element('p', visit.notes, 'visit-meta visit-notes'));
    if (visit.caseId) {
        const link = element('a', 'Open case', 'case-link');
        link.href = '../../record/recordnames/recordnames.html?case=' + encodeURIComponent(visit.caseId);
        details.append(link);
    }
    card.append(badge, details);
    return card;
}

function render() {
    const allVisits = ProtectVisits.load();
    const today = ProtectVisits.today();
    Object.values(periods).forEach(period => {
        const prefix = today.slice(0, period.length);
        byId(period.count).textContent =
            allVisits.filter(visit => visit.date.startsWith(prefix)).length;
    });

    const period = periods[currentPeriod];
    const prefix = today.slice(0, period.length);
    const visits = allVisits.filter(visit => visit.date.startsWith(prefix));
    document.querySelectorAll('.summary-period').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.period === currentPeriod));
    });
    byId('list-title').textContent = period.title;
    byId('empty').hidden = visits.length > 0;
    const cards = document.createDocumentFragment();
    visits.forEach(visit => cards.append(visitCard(visit)));
    list.replaceChildren(cards);
}

document.querySelectorAll('.summary-period').forEach(button => {
    button.addEventListener('click', () => {
        currentPeriod = button.dataset.period;
        render();
    });
});
function updatePurpose() {
    const isOther = form.elements.purpose.value === 'Other';
    byId('other-purpose').hidden = !isOther;
    otherPurpose.disabled = !isOther;
    otherPurpose.required = isOther;
}

form.elements.purpose.addEventListener('change', updatePurpose);
byId('add-visit').addEventListener('click', () => {
    form.reset();
    updatePurpose();
    form.elements.date.value = ProtectVisits.today();
    form.elements.date.dispatchEvent(new Event('change', { bubbles: true }));
    form.elements.time.value = '09:00';
    byId('save-error').hidden = true;
    dialog.scrollTop = 0;
    dialog.showModal();
});
byId('home-add').addEventListener('click', () => dialog.close());

form.addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(form);
    const visit = {
        name: data.get('name').trim(),
        purpose: (data.get('otherPurpose') ?? data.get('purpose')).trim(),
        date: data.get('date'), time: data.get('time'), notes: data.get('notes').trim()
    };
    const error = byId('save-error');
    if (!visit.name || !visit.purpose) {
        error.textContent = 'Enter a name and purpose.';
        error.hidden = false;
        return;
    }
    const submit = form.querySelector('[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    error.hidden = true;
    try {
        await ProtectVisits.add(visit);
    } catch (failure) {
        error.textContent = failure.code === '42501'
            ? 'Saving to the dashboard requires an active PROTECT staff profile.'
            : 'The walk-in could not be saved to the dashboard. Check your connection and sign-in, then try again.';
        error.hidden = false;
        return;
    } finally {
        submit.disabled = false;
    }
    const today = ProtectVisits.today();
    if (visit.date === today) currentPeriod = 'today';
    else if (visit.date.startsWith(today.slice(0, 7))) currentPeriod = 'monthly';
    else if (visit.date.startsWith(today.slice(0, 4))) currentPeriod = 'yearly';
    dialog.close();
    render();
});

ProtectVisits.watch(render, byId('walk-in-sync'));
