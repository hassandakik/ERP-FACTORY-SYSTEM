/**
 * Character checks for text that is written into generated workbooks.
 * Implemented with code-unit comparisons rather than control-character regexes.
 */

/** True for C0 control characters (U+0000–U+001F). */
export function hasC0Control(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if (value.charCodeAt(index) <= 0x1f) return true;
  }
  return false;
}

/**
 * True when the text contains a character Excel XML cannot store: a C0 control
 * other than tab, line feed or carriage return, U+FFFE, U+FFFF or an unpaired
 * UTF-16 surrogate.
 */
export function hasXmlUnsafeCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f) {
      if (code !== 0x09 && code !== 0x0a && code !== 0x0d) return true;
      continue;
    }
    if (code === 0xfffe || code === 0xffff) return true;
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      index += 1;
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
}
