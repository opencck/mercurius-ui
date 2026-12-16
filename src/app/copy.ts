// Copying a text for the person who pressed "copy": through the clipboard of the page, and where it refuses or is not
// there (a page without a secure context, a window that grants the page no permissions) through the copy command of
// the document on a field made for the moment. Both work only inside a gesture of the person.
// spec: brief/client-app.md#вид-чат (main repository) — копирование

/** Copies the text; false — nothing here could copy it. */
export async function copyText(text: string): Promise<boolean> {
  try {
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (clipboard !== undefined) {
      await clipboard.writeText(text);
      return true;
    }
  } catch {
    // refused: the command of the document is tried
  }
  return byCommand(text);
}

function byCommand(text: string): boolean {
  const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.setAttribute('aria-hidden', 'true');
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
  document.body.append(field);
  try {
    field.focus({ preventScroll: true });
    field.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    before?.focus({ preventScroll: true });
  }
}
