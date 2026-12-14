// This is a resource URL guard, not a general HTML security sanitizer.
// A template element parses inertly: broken image URLs cannot be requested
// before their attributes are inspected. Escaped code samples stay text.
const unresolvedTemplate = /(?:\{|%7b)(?:\s|%20)*(?:%|%25|\{|%7b)/i;
const resourceAttributes = ['src', 'srcset', 'href', 'poster', 'action', 'formaction', 'data', 'xlink:href', 'background'];

export function prepareContentHtml(value) {
    const html = typeof value === 'string' ? value : '';
    if (!unresolvedTemplate.test(html) || typeof document === 'undefined') return html;
    const template = document.createElement('template');
    template.innerHTML = html;
    const cleanCss = css => css.replace(/url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)/gi,
        url => unresolvedTemplate.test(url) ? 'url("data:,")' : url);
    template.content.querySelectorAll('*').forEach(element => {
        resourceAttributes.forEach(name => {
            const url = element.getAttribute(name);
            if (url && unresolvedTemplate.test(url)) {
                element.removeAttribute(name);
                if (element.tagName === 'IMG' && !element.getAttribute('alt')) {
                    element.setAttribute('alt', 'Ảnh minh họa cần được chạy qua Django');
                }
            }
        });
        if (element.hasAttribute('style')) {
            element.setAttribute('style', cleanCss(element.getAttribute('style')));
        }
        if (element.tagName === 'STYLE') element.textContent = cleanCss(element.textContent);
    });
    return template.innerHTML;
}
