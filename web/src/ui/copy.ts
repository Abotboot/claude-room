const DONE_MS = 1_500;

/** A button that copies `text` to the clipboard and says so for a moment. */
export function copyButton(label: string, text: string, className: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = label;
  b.title = text;
  b.addEventListener('click', () => {
    const done = (msg: string) => {
      b.textContent = msg;
      setTimeout(() => (b.textContent = label), DONE_MS);
    };
    navigator.clipboard
      .writeText(text)
      .then(() => done('Copied!'))
      .catch(() => done('Copy failed'));
  });
  return b;
}
