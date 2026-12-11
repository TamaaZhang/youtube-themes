// YouTube's CSP sets `require-trusted-types-for 'script'`, so plain strings
// assigned to innerHTML throw. Content scripts have their own DOM prototypes
// (isolated world), so wrapping the setter here only affects this
// extension's code, never YouTube's. Scraped text is still escaped with
// escapeHtml() before it is put into HTML.
(() => {
  'use strict';
  if (!window.trustedTypes?.createPolicy) return;
  let policy;
  try {
    policy = window.trustedTypes.createPolicy('to-outlook', { createHTML: (s) => s });
  } catch (_) {
    return;
  }
  const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  if (!desc?.set) return;
  Object.defineProperty(Element.prototype, 'innerHTML', {
    ...desc,
    set(value) {
      desc.set.call(this, typeof value === 'string' ? policy.createHTML(value) : value);
    }
  });
})();
