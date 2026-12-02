// Local ESLint plugin: forbids physical-direction Tailwind utilities (MS-00 §5, T108 RTL rules).
// Use ms-/me-, ps-/pe-, start-/end-, border-s/-e, rounded-s/-e, text-start/end instead.
const PHYSICAL = /(?:^|[\s"'`:!])(-?(?:ml|mr|pl|pr|left|right|scroll-ml|scroll-mr|scroll-pl|scroll-pr|border-l|border-r|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br|text-left|text-right|float-left|float-right|clear-left|clear-right)(?:-[\w./[\]%-]+)?)(?=$|[\s"'`])/g;

const LOGICAL_HINT = {
  ml: 'ms', mr: 'me', pl: 'ps', pr: 'pe', left: 'start', right: 'end', 'border-l': 'border-s', 'border-r': 'border-e',
  'rounded-l': 'rounded-s', 'rounded-r': 'rounded-e', 'text-left': 'text-start', 'text-right': 'text-end',
};

function check(context, node, text) {
  if (typeof text !== 'string' || text.length > 2000) return;
  for (const match of text.matchAll(PHYSICAL)) {
    const token = match[1];
    const base = token.replace(/^-/, '').split('-').slice(0, token.startsWith('border') || token.startsWith('rounded') || token.startsWith('text') ? 2 : 1).join('-');
    context.report({ node, messageId: 'physical', data: { token, hint: LOGICAL_HINT[base] ?? 'a logical equivalent' } });
  }
}

export default {
  meta: { name: 'eslint-plugin-logical', version: '1.0.0' },
  rules: {
    'no-physical-classes': {
      meta: {
        type: 'problem',
        docs: { description: 'Disallow physical-direction utility classes; use logical ones (RTL/LTR safe).' },
        messages: { physical: 'Physical utility "{{token}}" is forbidden; use {{hint}} (logical properties).' },
        schema: [],
      },
      create(context) {
        return {
          Literal(node) {
            check(context, node, node.value);
          },
          TemplateElement(node) {
            check(context, node, node.value.cooked);
          },
        };
      },
    },
  },
};
