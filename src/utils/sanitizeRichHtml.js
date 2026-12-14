import DOMPurify from 'dompurify';

const color = /^(?:#[0-9a-f]{3,8}|[a-z]{1,24}|rgba?\([\d.,%\s]+\))$/i;
const formats = {
    color,
    'background-color': color,
    'font-size': /^(?:[89]|[12]\d|3[0-6])(?:\.\d{1,2})?px$/,
    'font-weight': /^(?:normal|bold|[1-9]00)$/,
    'font-style': /^(?:normal|italic|oblique)$/,
    'text-align': /^(?:start|end|left|center|right|justify)$/,
    'text-decoration-line': /^(?:none|underline|line-through|underline line-through|line-through underline)$/,
};

export function sanitizeRichHtml(value) {
    if (typeof value !== 'string') return '';
    const fragment = DOMPurify.sanitize(value, {
        USE_PROFILES: { html: true },
        FORBID_TAGS: ['style', 'iframe', 'form', 'input', 'button', 'textarea', 'select', 'video', 'audio'],
        FORBID_ATTR: ['srcset', 'target', 'contenteditable', 'autofocus', 'tabindex'],
        RETURN_DOM_FRAGMENT: true,
    });
    for (const element of fragment.querySelectorAll('[style]')) {
        const allowed = Object.entries(formats)
            .map(([property, pattern]) => [property, element.style?.getPropertyValue(property).trim(), pattern])
            .filter(([, current, pattern]) => current && pattern.test(current));
        element.removeAttribute('style');
        for (const [property, current] of allowed) element.style.setProperty(property, current);
    }
    const container = document.createElement('template');
    container.content.append(fragment);
    return container.innerHTML;
}
