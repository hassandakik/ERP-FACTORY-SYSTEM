export function getKeywords(userMessage: string) {
  return [
    ...new Set(
      (
        (userMessage.match(
          /\b[A-Z][a-zA-Z]{3,}\b|\b[a-z]{4,}(?:Form|Page|Component|Hook|Route|Schema|Type|Service|Helper|Utils?)\b/g
        ) ?? []) as string[]
      ).concat(
        (userMessage.match(
          /\b(?:voucher|invoice|payment|receipt|stock|pos|purchase|sale|customer|supplier|company|user|auth|chat)\b/gi
        ) ?? []) as string[]
      )
    ),
  ].slice(0, 4);
}

export function getContentSection(contentBlocks: string[]) {
  return contentBlocks.length > 0 ? "\n\n" + contentBlocks.join("\n\n") : "";
}

export function appendFileContext(contentBlocks: string[], fp: string, codeReadFiles: string[]) {
  contentBlocks.push(`File \`${fp}\` does not exist yet — you will be creating it.`);
  if (!codeReadFiles.includes(fp)) codeReadFiles.push(fp);
}
