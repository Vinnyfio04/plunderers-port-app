// Chat remains escaped text, never HTML. Normalize common model styling only
// for the displayed assistant answer; user input and factual tool audits stay raw.
export function plainChatText(text) {
  return String(text ?? '')
    .replace(/(^|[\s(])\*\*(\S(?:[^*\n]*?\S)?)\*\*(?=$|[\s.,!?;:)])/g, '$1$2')
    .replace(/(^|[\s(])__(\S(?:[^_\n]*?\S)?)__(?=$|[\s.,!?;:)])/g, '$1$2')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/(^|[\s(])\*(\S(?:[^*\n]*?\S)?)\*(?=$|[\s.,!?;:)])/g, '$1$2')
    .replace(/^(\s*)[-*] +(?=[A-Za-z])/gm, '$1• ')
}
