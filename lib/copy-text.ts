/** Put `text` on the visitor's clipboard; false when nothing on this page can. The browser's own way is there on https only,
 *  and the pages of a court's own computer are plain http on the club's Wi-Fi: there a field nobody sees and the old "copy"
 *  do it, inside the tap. (An iPhone needs setSelectionRange beside select(); read-only, so that no keyboard comes up.) */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // not there, or not allowed
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.setAttribute("aria-hidden", "true");
  // (16 px: an iPhone zooms the page in on a field with smaller letters)
  field.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px";
  // (while something fills the screen, only what is inside it can be selected)
  (document.fullscreenElement ?? document.body).append(field);
  field.focus({ preventScroll: true });
  field.select();
  field.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    // the browser's box is left
  }
  field.remove();
  return ok;
}
