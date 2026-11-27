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
    if (isHighSurrogate(code)) {
      if (!isLowSurrogate(value.charCodeAt(index + 1))) return true;
      index += 1;
    } else if (isXmlUnsafeCode(code)) return true;
  }
  return false;
}

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

/** A single code unit that is not the start of a surrogate pair and that Excel XML rejects. */
function isXmlUnsafeCode(code: number): boolean {
  if (code <= 0x1f) return code !== 0x09 && code !== 0x0a && code !== 0x0d;
  return code === 0xfffe || code === 0xffff || isLowSurrogate(code);
}
