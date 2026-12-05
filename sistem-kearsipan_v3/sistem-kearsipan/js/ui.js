// Komponen UI: modal, konfirmasi, validasi form, status tombol
import { $, $$ } from './utils.js';

let lastFocused = null;

export function openModal(id) {
    lastFocused = document.activeElement;
    const modal = $('#' + id);
    modal.classList.add('open');
    const first = modal.querySelector('input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea, button:not(.close)');
    if (first) first.focus();
}

export function closeModal(modal) {
    if (typeof modal === 'string') modal = $('#' + modal);
    if (!modal || !modal.classList.contains('open')) return;
    modal.classList.remove('open');
    if (lastFocused && document.contains(lastFocused)) lastFocused.focus();
}

document.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closeModal(e.target.closest('.modal'));
    else if (e.target.classList.contains('modal')) closeModal(e.target); // klik backdrop
});

document.addEventListener('keydown', (e) => {
    const open = $$('.modal.open').pop(); // modal paling atas
    if (!open) return;
    if (e.key === 'Escape') {
        closeModal(open);
        return;
    }
    // Focus trap: Tab tidak boleh keluar dari modal yang sedang terbuka
    if (e.key === 'Tab') {
        const focusable = $$('button, input, select, textarea, [href]', open)
            .filter((el) => !el.disabled && el.offsetParent !== null);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!open.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
        } else if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    }
});

// Pengganti confirm() bawaan browser
export function confirmAction(message, yesLabel = 'Ya, lanjutkan') {
    return new Promise((resolve) => {
        $('#confirmText').textContent = message;
        const yes = $('#confirmYes');
        yes.textContent = yesLabel;
        const modal = $('#modal-confirm');
        openModal('modal-confirm');
        const cleanup = (result) => {
            yes.removeEventListener('click', onYes);
            modal.removeEventListener('click', onCancel);
            document.removeEventListener('keydown', onKey);
            closeModal(modal);
            resolve(result);
        };
        const onYes = () => cleanup(true);
        const onCancel = (e) => {
            if (e.target.closest('[data-close]') || e.target === modal) cleanup(false);
        };
        const onKey = (e) => { if (e.key === 'Escape') cleanup(false); };
        yes.addEventListener('click', onYes);
        modal.addEventListener('click', onCancel);
        document.addEventListener('keydown', onKey);
    });
}

// ---------- Validasi form ----------
export function setError(input, message) {
    const err = $(`[data-error-for="${input.id}"]`);
    if (err) err.textContent = message || '';
    input.classList.toggle('invalid', Boolean(message));
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
}

export function clearErrors(form) {
    $$('input, select, textarea', form).forEach((el) => setError(el, ''));
}

export function requireFields(form) {
    let ok = true;
    $$('[required]', form).forEach((el) => {
        if (!el.value.trim()) {
            setError(el, 'Wajib diisi.');
            ok = false;
        }
    });
    return ok;
}

// Tombol jadi nonaktif + teks loading selama proses async
export function setBusy(btn, busy, text = 'Menyimpan…') {
    if (!btn) return;
    if (busy) {
        btn.dataset.label = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `<span class="spinner" aria-hidden="true"></span>${text}`;
    } else {
        btn.disabled = false;
        if (btn.dataset.label) btn.innerHTML = btn.dataset.label;
    }
}
